import { NextRequest, NextResponse } from "next/server";
import axios from "axios";
import { mysupabase } from "@/Supabase/SupabaseConfig";
import { razorpay } from "@/lib/razorpay";
import { getAuthenticatedUser } from "@/lib/authHelper";
import { parseQuantity } from "@/lib/orderGuards";
import { priceCartItems, PricingError } from "@/lib/orderPricing";
import { getStoreConfiguration } from "@/Supabase/SupabaseApi";
import { isTaxIncluded } from "@/lib/pricing";
import { extractVariantImages } from "@/lib/geo";
import { resolveActiveCreatorAttribution } from "@/lib/referrals";
import { isMagicCheckoutEnabled, MAGIC_PAYMENT_METHOD, toReceipt, unitPaise } from "@/lib/magicCheckout";

const SITE_URL = "https://shopmarkline.in";

/**
 * Starts a Magic Checkout: saves a draft order (items only) and creates the Razorpay order
 * with line items. Address, coupon, shipping and COD are chosen later inside the popup and
 * written onto the draft by the finalize step.
 */
export async function POST(req: NextRequest) {
  if (!isMagicCheckoutEnabled()) {
    return NextResponse.json({ error: "Magic Checkout is not enabled." }, { status: 404 });
  }

  let draftId: string | number | null = null;
  try {
    const { products, recaptchaToken } = await req.json();

    // The order always belongs to the logged-in customer (decision D1: login is kept)
    const { user } = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Please log in again to continue to checkout." }, { status: 401 });
    }

    const recaptchaSecret = process.env.RECAPTCHA_SECRET_KEY;
    if (recaptchaSecret && recaptchaToken) {
      const { data: verify } = await axios.post(
        "https://www.google.com/recaptcha/api/siteverify",
        new URLSearchParams({ secret: recaptchaSecret, response: recaptchaToken }),
        { headers: { "Content-Type": "application/x-www-form-urlencoded" } }
      );
      if (!verify?.success) {
        return NextResponse.json({ error: "reCAPTCHA verification failed" }, { status: 403 });
      }
    }

    const itemsList = Array.isArray(products) ? products : [];
    if (itemsList.length === 0) {
      return NextResponse.json({ error: "Your cart is empty." }, { status: 400 });
    }
    if (itemsList.some((item: any) => parseQuantity(item?.quantity) === null)) {
      return NextResponse.json({ error: "Quantity must be a whole number of 1 or more." }, { status: 400 });
    }

    // Razorpay's line_items_total is the post-tax price. Tax added on top is not supported here.
    const storeConfig = await getStoreConfiguration();
    if (storeConfig?.tax_enabled && !isTaxIncluded(storeConfig)) {
      console.error("[Magic] Refused: store adds tax on top of prices, which Magic line items cannot show.");
      return NextResponse.json({ error: "Express checkout is not available. Please use the regular checkout." }, { status: 409 });
    }

    let priced;
    try {
      priced = await priceCartItems(itemsList);
    } catch (err) {
      if (err instanceof PricingError) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
      throw err;
    }

    // Totals in paise, from per-unit paise, so line items always add up exactly
    const lineItemsTotal = priced.items.reduce((sum, it) => sum + unitPaise(it.unit_price) * it.quantity, 0);
    if (!Number.isSafeInteger(lineItemsTotal) || lineItemsTotal <= 0) {
      return NextResponse.json({ error: "Your cart total is not valid." }, { status: 400 });
    }

    // Product names for the popup
    const productIds = Array.from(new Set(priced.items.map((it) => it.product_id).filter(Boolean)));
    const { data: productRows } = await mysupabase
      .from("product")
      .select("id, name, slug, description")
      .in("id", productIds);
    const productsById = new Map((productRows || []).map((p: any) => [p.id, p]));

    // Razorpay's calls to our coupon URLs carry no cookies, so the referral token is kept on the draft
    const visitorToken = req.cookies.get("mkl_ref_visitor")?.value;

    // 1. Draft order: items only. No address, coupon or shipping yet.
    const { data: draft, error: draftError } = await mysupabase
      .from("orders")
      .insert({
        user_id: user.id,
        address_id: null,
        payment_status: "PENDING",
        payment_method: MAGIC_PAYMENT_METHOD,
        order_mode: "ONLINE",
        subtotal: priced.subtotal,
        discount_amount: priced.promoDiscount,
        shipping_charge: 0,
        tax_amount: 0,
        grand_total: lineItemsTotal / 100,
        fulfillment_status: "Pending",
        return_status: "None",
        coupon_code: null,
        checkout_details: {
          flow: "magic",
          stage: "started",
          started_at: new Date().toISOString(),
          line_items_total: lineItemsTotal,
          ...(visitorToken ? { visitor_token: visitorToken } : {}),
        },
      })
      .select("id")
      .single();

    if (draftError || !draft) {
      console.error("[Magic] Could not save draft order:", draftError);
      return NextResponse.json({ error: "Could not start checkout. Please try again." }, { status: 500 });
    }
    draftId = draft.id;

    const { error: itemsError } = await mysupabase
      .from("order_items")
      .insert(priced.items.map((it) => ({ ...it, order_id: draft.id })));
    if (itemsError) {
      console.error(`[Magic] Could not save items for draft ${draft.id}:`, itemsError);
      await mysupabase.from("orders").delete().eq("id", draft.id);
      draftId = null;
      return NextResponse.json({ error: "Could not start checkout. Please try again." }, { status: 500 });
    }

    // 2. Razorpay order with line items: line_items_total is what makes it a Magic order
    const lineItems = priced.items.map((it) => {
      const variant = priced.variantsById.get(it.variant_id);
      const product = productsById.get(it.product_id);
      const name = String(product?.name || "Markline product").slice(0, 250);
      return {
        sku: String(it.product_id),
        variant_id: String(it.variant_id),
        price: Math.max(unitPaise(it.mrp), unitPaise(it.unit_price)),
        offer_price: unitPaise(it.unit_price),
        quantity: it.quantity,
        name,
        description: String(product?.description || name).replace(/<[^>]*>/g, " ").slice(0, 250),
        image_url: extractVariantImages(variant?.image_url)[0] || undefined,
        product_url: product?.slug ? `${SITE_URL}/product/${product.slug}` : undefined,
      };
    });

    // Same notes as /api/create-order: confirmPaidOrder() reads them back
    const notes: Record<string, string> = { order_id: String(draft.id), flow: "magic" };
    if (visitorToken) notes.visitor_token = visitorToken;
    if (user.email) notes.customer_email = user.email;

    const razorpayOrder: any = await razorpay.orders.create({
      amount: lineItemsTotal,
      currency: "INR",
      receipt: toReceipt(draft.id),
      notes,
      line_items_total: lineItemsTotal,
      line_items: lineItems,
    } as any);

    const { error: saveError } = await mysupabase
      .from("orders")
      .update({ razorpay_order_id: razorpayOrder.id })
      .eq("id", draft.id);
    if (saveError) {
      console.error(`[Magic] Could not save razorpay_order_id on draft ${draft.id}:`, saveError);
    }

    // A creator coupon is applied automatically inside the popup (prefill.coupon_code)
    const creator = await resolveActiveCreatorAttribution(visitorToken, user.id);
    const couponCode = creator?.isCouponValid && creator.coupon?.code ? String(creator.coupon.code) : null;

    return NextResponse.json(
      {
        razorpay_order_id: razorpayOrder.id,
        order_id: draft.id,
        amount: lineItemsTotal,
        currency: "INR",
        coupon_code: couponCode,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    console.error("POST /api/magic/start failed:", error);
    // Do not leave a half-made draft behind when Razorpay refused the order
    if (draftId !== null) {
      await mysupabase.from("order_items").delete().eq("order_id", draftId);
      await mysupabase.from("orders").delete().eq("id", draftId);
    }
    return NextResponse.json({ error: "Could not start checkout. Please try again." }, { status: 500 });
  }
}
