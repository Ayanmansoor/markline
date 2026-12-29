import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { mysupabase } from "@/Supabase/SupabaseConfig";
import { verifyWebhookSignature } from "@/lib/razorpay";
import { isMagicCheckoutEnabled, loadMagicDraft, toReceipt } from "@/lib/magicCheckout";

/**
 * Razorpay Magic Checkout "Abandoned webhook" (Dashboard -> Checkout Setup).
 * Called when a customer closes the popup without paying. Saves the phone, email and address
 * they typed onto the draft order so the team can contact them (CMS -> Orders -> Abandoned).
 * Never marks anything paid and never touches stock.
 *
 * Razorpay does not document whether this call is signed, so it is accepted when EITHER
 *  - the URL has ?token=<RAZORPAY_MAGIC_ABANDONED_TOKEN> (put this full URL in the Dashboard), or
 *  - it carries a valid x-razorpay-signature made with RAZORPAY_WEBHOOK_SECRET.
 *
 * The payload format is not documented either: the first calls log their field NAMES (no values),
 * and the code below looks for the usual Magic field names.
 */

const safeEqual = (a: string, b: string) => {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
};

/** Field names of an object, two levels deep, for the log. */
function shape(value: any, depth = 0): any {
  if (!value || typeof value !== "object" || depth > 2) return typeof value;
  if (Array.isArray(value)) return [shape(value[0], depth + 1)];
  return Object.fromEntries(Object.keys(value).map((k) => [k, shape(value[k], depth + 1)]));
}

export async function POST(req: NextRequest) {
  try {
    if (!isMagicCheckoutEnabled()) return NextResponse.json({ status: "disabled" }, { status: 200 });

    const rawBody = await req.text();
    const token = req.nextUrl.searchParams.get("token") || "";
    const expected = process.env.RAZORPAY_MAGIC_ABANDONED_TOKEN || "";
    const signature = req.headers.get("x-razorpay-signature");
    const allowed =
      (expected && token && safeEqual(token, expected)) ||
      (signature ? verifyWebhookSignature(rawBody, signature) : false);
    if (!allowed) {
      console.warn("[Magic] abandoned: rejected (no valid token or signature)");
      return NextResponse.json({ error: "Not allowed" }, { status: 401 });
    }

    let body: any = {};
    try {
      body = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    console.log("[Magic] abandoned payload fields:", JSON.stringify(shape(body)));

    // Find the order: our receipt, or Razorpay's order id, wherever the payload keeps them
    const orderEntity = body?.payload?.order?.entity || body?.order || body;
    const receipt = orderEntity?.receipt ?? body?.receipt ?? body?.order_id;
    const rzpId = orderEntity?.id ?? body?.razorpay_order_id;
    let draft = await loadMagicDraft({ order_id: receipt, razorpay_order_id: rzpId });
    if (!draft && rzpId) {
      const { data } = await mysupabase
        .from("orders")
        .select("id")
        .eq("razorpay_order_id", String(rzpId).startsWith("order_") ? rzpId : `order_${rzpId}`)
        .maybeSingle();
      if (data?.id) draft = await loadMagicDraft({ order_id: toReceipt(data.id) });
    }
    if (!draft) {
      // Not one of our unfinished drafts (already paid, or not a website order): nothing to do
      return NextResponse.json({ status: "skipped" }, { status: 200 });
    }

    const customer = orderEntity?.customer_details || body?.customer_details || body?.customer || {};
    const address = customer?.shipping_address || body?.shipping_address || null;
    const contact = customer?.contact || body?.contact || null;
    const email = customer?.email && customer.email !== "void@razorpay.com" ? customer.email : body?.email || null;

    const { error } = await mysupabase
      .from("orders")
      .update({
        checkout_details: {
          ...(draft.checkout_details || {}),
          stage: "abandoned",
          abandoned_at: new Date().toISOString(),
          abandoned: { contact, email, shipping_address: address },
        },
      })
      .eq("id", draft.id)
      .eq("payment_method", "MAGIC");
    if (error) {
      console.error(`[Magic] abandoned: could not update draft ${draft.id}:`, error);
      return NextResponse.json({ error: "Could not save" }, { status: 500 });
    }
    return NextResponse.json({ status: "saved" }, { status: 200 });
  } catch (error) {
    console.error("[Magic] abandoned failed:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
