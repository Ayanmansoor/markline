import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { calculateShippingAndTax, getCodFee, isCodEnabled } from "@/lib/pricing";
import { getStoreConfiguration } from "@/Supabase/SupabaseApi";
import { hasMagicSecret, isMagicCheckoutEnabled, loadMagicDraft, readMagicBody } from "@/lib/magicCheckout";
import { checkPincodeServiceability, type ServiceabilityResult } from "@/lib/shiprocketServiceability";

// Shiprocket is asked for at most this many addresses per request (the rest: delivery allowed, COD off)
const MAX_SHIPROCKET_CHECKS = 10;

/**
 * Razorpay Magic Checkout "URL for shipping info".
 * Razorpay calls it with the customer's addresses; we answer with the delivery charge from the
 * CMS store settings (the same rule the cart page uses), so the popup and the website always agree.
 *
 * - Amount: the draft order's item total (after product discounts) from our database, never the request.
 * - Delivery charge: the CMS rule (fixed charge with a free-delivery minimum, or slabs).
 * - COD: offered when switched on in the CMS, with the CMS COD fee.
 * - Pincode: Shiprocket decides (same check as the product page). Not deliverable -> not serviceable;
 *   no COD courier -> online payment only. If Shiprocket does not answer in time, delivery is allowed
 *   but COD is turned off, so no sale is lost and no unreachable COD order is placed.
 * - Unknown order or a non-Indian / invalid pincode: not serviceable (never free delivery by mistake).
 *
 * Test mode (scripts/check-magic-shipping.mjs): a request with header x-magic-test-token equal to
 * MAGIC_SHIPPING_TEST_TOKEN (at least 16 characters) and a body field test_subtotal (rupees) gets the
 * real answer for that item total, without an order and even while Magic Checkout is switched off.
 *
 * Plan: docs/plans/razorpay-magic-checkout.md (step 2)
 */

/** True when the request carries the shipping test token. */
function isTestRequest(req: NextRequest): boolean {
  const expected = process.env.MAGIC_SHIPPING_TEST_TOKEN || "";
  const sent = req.headers.get("x-magic-test-token") || "";
  if (expected.length < 16 || !sent) return false;
  const a = Buffer.from(sent);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

type InAddress = { id?: unknown; zipcode?: unknown; state_code?: unknown; country?: unknown };

const PINCODE = /^[1-9]\d{5}$/;

function notServiceable(addr: InAddress) {
  return {
    id: String(addr.id ?? "0"),
    zipcode: String(addr.zipcode ?? ""),
    state_code: String(addr.state_code ?? ""),
    country: String(addr.country ?? "IN"),
    shipping_methods: [
      {
        id: "standard",
        name: "Standard Delivery",
        description: "Delivery not available to this pincode",
        serviceable: false,
        shipping_fee: 0,
        cod: false,
        cod_fee: 0,
      },
    ],
  };
}

async function handle(req: NextRequest) {
  let addresses: InAddress[] = [];
  try {
    const isTest = isTestRequest(req);
    if (!isMagicCheckoutEnabled() && !isTest) {
      return NextResponse.json({ addresses: [] }, { status: 404 });
    }
    // Optional: only checked when RAZORPAY_MAGIC_SHIPPING_SECRET is set
    if (!isTest && !hasMagicSecret(req, process.env.RAZORPAY_MAGIC_SHIPPING_SECRET, "shipping-info")) {
      return NextResponse.json({ addresses: [] }, { status: 401 });
    }

    const body = await readMagicBody(req);
    addresses = Array.isArray(body.addresses) ? body.addresses.slice(0, 50) : [];

    let draft: { subtotal: number } | null;
    if (isTest) {
      const testSubtotal = Number(body.test_subtotal);
      if (!Number.isFinite(testSubtotal) || testSubtotal < 0 || testSubtotal > 10_000_000) {
        return NextResponse.json({ error: "test_subtotal must be a number of rupees" }, { status: 400 });
      }
      draft = { subtotal: testSubtotal };
    } else {
      draft = await loadMagicDraft(body);
    }
    if (!draft) {
      console.warn(`[Magic] shipping-info: no open draft for order_id ${String(body.order_id ?? "").slice(0, 40)}`);
      return NextResponse.json({ addresses: addresses.map(notServiceable) }, { status: 200 });
    }

    const config = await getStoreConfiguration();
    const { shipping } = calculateShippingAndTax(draft.subtotal, config);
    const shippingPaise = Math.max(0, Math.round(shipping * 100));
    const isFree = shippingPaise === 0;
    const codOn = isCodEnabled(config);
    const codFeePaise = codOn ? Math.round(getCodFee(config) * 100) : 0;

    // Shiprocket checks run in parallel; each has its own short timeout and never throws
    const checks: (ServiceabilityResult | null)[] = await Promise.all(
      addresses.map((addr, i) => {
        const zipcode = String(addr.zipcode ?? "").trim();
        const country = String(addr.country ?? "IN").trim().toUpperCase();
        if (country !== "IN" || !PINCODE.test(zipcode)) return Promise.resolve(null);
        if (i >= MAX_SHIPROCKET_CHECKS) {
          return Promise.resolve<ServiceabilityResult>({ status: "unknown", reason: "too many addresses" });
        }
        return checkPincodeServiceability(zipcode);
      })
    );

    const result = addresses.map((addr, i) => {
      const zipcode = String(addr.zipcode ?? "").trim();
      const check = checks[i];
      if (!check) return notServiceable(addr);
      if (check.status === "ok" && !check.serviceable) return notServiceable(addr);
      if (check.status === "unknown") {
        console.warn(`[Magic] shipping-info: Shiprocket check skipped for ${zipcode} (${check.reason}); delivery allowed, COD off`);
      }
      // COD only when the CMS allows it AND Shiprocket confirmed a COD courier for this pincode
      const codHere = codOn && check.status === "ok" && check.codAvailable;
      return {
        id: String(addr.id ?? "0"),
        zipcode,
        state_code: String(addr.state_code ?? ""),
        country: "IN",
        shipping_methods: [
          {
            id: "standard",
            name: "Standard Delivery",
            // Razorpay adds the COD fee into its "Delivery charge" line, so say it here
            description:
              (isFree ? "Free delivery" : `Delivery ₹${shippingPaise / 100}`) +
              (codHere && codFeePaise > 0 ? ` · ₹${codFeePaise / 100} COD fee if you pay cash` : ""),
            serviceable: true,
            shipping_fee: shippingPaise,
            cod: codHere,
            cod_fee: codHere ? codFeePaise : 0,
          },
        ],
      };
    });

    // One line per call, so we can see that Razorpay really uses this URL and what it was told
    console.log(
      `[Magic] shipping-info ${isTest ? "TEST" : "called"}: order ${String(body.order_id ?? "").slice(0, 40)}, items ₹${draft.subtotal}, ` +
      `sent delivery ₹${shippingPaise / 100}, ` +
      result
        .map(a => {
          const m = "shipping_methods" in a ? a.shipping_methods?.[0] : undefined;
          return `${a.zipcode}: ${m?.serviceable ? `ok, COD ${m.cod ? `₹${(m.cod_fee ?? 0) / 100}` : "off"}` : "not serviceable"}`;
        })
        .join("; ")
    );
    return NextResponse.json({ addresses: result }, { status: 200, headers: isTest ? { "x-magic-test": "1" } : undefined });
  } catch (error) {
    console.error("[Magic] shipping-info failed:", error);
    return NextResponse.json({ addresses: addresses.map(notServiceable) }, { status: 200 });
  }
}

export const GET = handle;
export const POST = handle;
