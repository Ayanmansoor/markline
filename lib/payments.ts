import { after } from "next/server";
import { mysupabase } from "@/Supabase/SupabaseConfig";
import { razorpay, deductOrderStock } from "@/lib/razorpay";
import { triggerCreatorOrderAttribution } from "@/lib/referrals";
import { fetchFullOrder, sendOrderEmails } from "@/lib/orderEmails";
import { evaluateCoupon } from "@/lib/coupons";
import { calculateShippingAndTax, getCodFee } from "@/lib/pricing";
import { getStoreConfiguration } from "@/Supabase/SupabaseApi";
import { creatorCouponForDraft, MAGIC_PAYMENT_METHOD } from "@/lib/magicCheckout";

// Only these may become PAID. Anything else (e.g. REFUNDED) is left for a person to review.
const PAYABLE_STATUSES = ["", "PENDING", "FAILED"];

export const normalizeStatus = (status: unknown) => String(status ?? "").trim().toUpperCase();

export const isPayableStatus = (status: unknown) => PAYABLE_STATUSES.includes(normalizeStatus(status));

/** Order total in paise, or null when the total cannot be charged. */
export function toPaise(grandTotal: unknown): number | null {
  const paise = Math.round(Number(grandTotal) * 100);
  return Number.isSafeInteger(paise) && paise > 0 ? paise : null;
}

export type ConfirmPaymentResult =
  | { ok: true; alreadyPaid: boolean; orderId: string; order: any }
  | {
      ok: false;
      /** HTTP status for the website */
      status: number;
      error: string;
      /** true when trying again later can succeed, so the webhook should ask Razorpay to retry */
      retryable: boolean;
    };

const reject = (status: number, error: string, retryable = false): ConfirmPaymentResult => ({
  ok: false,
  status,
  error,
  retryable,
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The only place an online order becomes PAID. Used by the website and by the Razorpay webhook.
 *
 * Which order was paid, and how much, is read from Razorpay itself. The order ID comes from the
 * notes our server wrote on the Razorpay order in /api/create-order. Payment notes are never
 * used, because the browser can set them.
 *
 * Callers must verify the Razorpay signature first.
 */
export async function confirmPaidOrder({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  expectedOrderId,
}: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature?: string;
  /** Order the caller believes was paid. Rejected if Razorpay disagrees. */
  expectedOrderId?: string;
}): Promise<ConfirmPaymentResult> {
  // 1. Ask Razorpay what was really paid
  let payment: any;
  let rzpOrder: any;
  try {
    payment = await razorpay.payments.fetch(razorpayPaymentId);
    // Auto-capture can take a moment after checkout closes
    for (let i = 0; i < 3 && payment?.status === "authorized"; i++) {
      await sleep(1000);
      payment = await razorpay.payments.fetch(razorpayPaymentId);
    }
    rzpOrder = await razorpay.orders.fetch(razorpayOrderId);
  } catch (err: any) {
    console.error(`[Payments] Razorpay lookup failed for ${razorpayPaymentId} / ${razorpayOrderId}:`, err?.error || err);
    return err?.statusCode === 400
      ? reject(400, "Payment not found")
      : reject(502, "Could not reach Razorpay to confirm the payment", true);
  }

  if (!payment || !rzpOrder || payment.order_id !== razorpayOrderId || rzpOrder.id !== razorpayOrderId) {
    console.error(`[Payments] Payment ${razorpayPaymentId} does not belong to ${razorpayOrderId}`);
    return reject(400, "Payment does not match this order");
  }

  // Magic Checkout orders: the total is only known after the popup, so they are checked
  // and completed by finalizeMagicOrder() instead of the fixed-amount check below
  if (rzpOrder.notes?.flow === "magic") {
    return finalizeMagicOrder({ razorpayOrderId, razorpaySignature, expectedOrderId, prefetched: { payment, rzpOrder } });
  }

  // 2. Work out which of our orders this payment is for
  const orderId = rzpOrder.notes?.order_id ? String(rzpOrder.notes.order_id) : "";
  if (!orderId) {
    console.warn(`[Payments] ${razorpayOrderId} has no order_id note. Not a website order.`);
    return reject(400, "Payment is not linked to an order");
  }
  if (expectedOrderId !== undefined && String(expectedOrderId) !== orderId) {
    console.error(`[Payments] ${razorpayPaymentId} paid for order ${orderId} but was sent for order ${expectedOrderId}`);
    return reject(400, "Payment does not match this order");
  }

  // 3. The money must be captured and still with us
  if (payment.status === "created" || payment.status === "authorized") {
    return reject(409, "Payment is not captured yet", true);
  }
  if (payment.status !== "captured" || Number(payment.amount_refunded || 0) > 0) {
    console.error(`[Payments] ${razorpayPaymentId} for order ${orderId} is ${payment.status}, refunded ${payment.amount_refunded || 0}`);
    return reject(409, "Payment was not completed");
  }

  // 4. Move the order to PAID. The status filter lets exactly one caller win, so stock is
  //    reduced once even when the website and the webhook arrive together.
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: current, error: readError } = await mysupabase
      .from("orders")
      .select("id, payment_status, grand_total, razorpay_payment_id")
      .eq("id", orderId)
      .maybeSingle();

    if (readError) {
      console.error(`[Payments] Could not read order ${orderId}:`, readError);
      return reject(500, "Could not read the order", true);
    }
    if (!current) {
      console.error(`[Payments] ${razorpayPaymentId} is paid but order ${orderId} does not exist`);
      return reject(404, "Order not found");
    }

    const expectedPaise = toPaise(current.grand_total);
    // order.status "paid" covers Razorpay offers, where the payment is less than the order amount
    const fullyPaid = rzpOrder.status === "paid" || Number(payment.amount) >= Number(rzpOrder.amount);
    if (
      payment.currency !== "INR" ||
      rzpOrder.currency !== "INR" ||
      expectedPaise === null ||
      Number(rzpOrder.amount) !== expectedPaise ||
      !fullyPaid
    ) {
      console.error(
        `[Payments] Amount mismatch on order ${orderId}: total ${expectedPaise}, Razorpay order ${rzpOrder.amount}, payment ${payment.amount} ${payment.currency}`
      );
      return reject(400, "Paid amount does not match the order total");
    }

    if (normalizeStatus(current.payment_status) === "PAID") {
      if (current.razorpay_payment_id && current.razorpay_payment_id !== razorpayPaymentId) {
        console.error(
          `[Payments] Order ${orderId} was paid twice: ${current.razorpay_payment_id} and ${razorpayPaymentId}. Refund one.`
        );
      }
      return { ok: true, alreadyPaid: true, orderId, order: await fetchFullOrder(orderId) };
    }

    if (!isPayableStatus(current.payment_status)) {
      console.error(`[Payments] ${razorpayPaymentId} is paid but order ${orderId} is ${current.payment_status}`);
      return reject(409, "Order can no longer be paid");
    }

    const update = mysupabase
      .from("orders")
      .update({
        payment_status: "PAID",
        razorpay_payment_id: razorpayPaymentId,
        razorpay_order_id: razorpayOrderId,
        ...(razorpaySignature ? { razorpay_signature: razorpaySignature } : {}),
      })
      .eq("id", orderId);

    const { data: won, error: updateError } = await (current.payment_status === null
      ? update.is("payment_status", null)
      : update.eq("payment_status", current.payment_status)
    ).select("id, fulfillment_status");

    if (updateError) {
      console.error(`[Payments] Could not mark order ${orderId} as PAID:`, updateError);
      return reject(500, "Could not update the order", true);
    }
    if (!won || won.length === 0) continue; // Someone else changed the status first: look again

    // The payment is recorded so it can be refunded, but a cancelled order must not use stock
    if (normalizeStatus(won[0].fulfillment_status) === "CANCELLED") {
      console.error(`[Payments] Order ${orderId} was paid (${razorpayPaymentId}) after it was cancelled. Refund needed.`);
      return reject(409, "Order was cancelled before the payment arrived");
    }

    const stock = await deductOrderStock(orderId);
    if (!stock.success) {
      console.error(`[Payments] Order ${orderId} is PAID but stock was not reduced:`, stock.error);
    }

    const visitorToken = rzpOrder.notes?.visitor_token;
    await triggerCreatorOrderAttribution(orderId, visitorToken ? String(visitorToken) : undefined);

    // Runs after the response, so the customer does not wait for the mail server
    // void@razorpay.com is Razorpay's placeholder for "no email given"
    const paymentEmail = payment.email === "void@razorpay.com" ? undefined : payment.email;
    const customerEmail = rzpOrder.notes?.customer_email || paymentEmail;
    after(() => sendOrderEmails(orderId, customerEmail ? String(customerEmail) : undefined));

    return { ok: true, alreadyPaid: false, orderId, order: await fetchFullOrder(orderId) };
  }

  console.error(`[Payments] Order ${orderId} kept changing while confirming ${razorpayPaymentId}`);
  return reject(500, "Could not update the order", true);
}

// =====================================================================================
// Razorpay Magic Checkout: finalize
// Plan: docs/plans/razorpay-magic-checkout.md (step 5)
// =====================================================================================

/** Indian mobile number as 10 digits, or "" when it is not one. */
function tenDigitPhone(raw: unknown): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  const ten = digits.length > 10 ? digits.slice(-10) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : "";
}

const paiseInt = (value: unknown): number | null => {
  const n = Number(value ?? 0);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
};

/**
 * Completes a Magic Checkout order. Used by confirmPaidOrder() (website + webhook) and by the
 * webhook's COD events.
 *
 * Everything comes from Razorpay's own records, fetched by our server. Before anything is
 * written it checks that:
 *  - the items total Razorpay used equals the one we sent when the checkout started,
 *  - every coupon code still gives exactly the discount Razorpay applied (our own rules),
 *  - items - coupons + shipping fee + COD fee equals the Razorpay order amount.
 * On any mismatch the order is NOT confirmed and the problem is logged for a person to review.
 *
 * Callers must verify the Razorpay signature first when one is available.
 */
export async function finalizeMagicOrder({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  expectedOrderId,
  prefetched,
}: {
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  expectedOrderId?: string;
  prefetched?: { payment: any; rzpOrder: any };
}): Promise<ConfirmPaymentResult> {
  // 1. Razorpay's records
  let rzpOrder: any = prefetched?.rzpOrder;
  let payment: any = prefetched?.payment;
  try {
    if (!rzpOrder) rzpOrder = await razorpay.orders.fetch(razorpayOrderId);
    if (!payment && razorpayPaymentId) {
      payment = await razorpay.payments.fetch(razorpayPaymentId);
      for (let i = 0; i < 3 && payment?.status === "authorized"; i++) {
        await sleep(1000);
        payment = await razorpay.payments.fetch(razorpayPaymentId);
      }
    }
    if (!payment) {
      // COD webhook events may not name a payment: take the order's own payments
      const list: any = await razorpay.orders.fetchPayments(razorpayOrderId);
      const items: any[] = list?.items || [];
      payment =
        items.find((p) => p.status === "captured") ||
        items.find((p) => p.method === "cod" && p.status === "pending") ||
        null;
    }
  } catch (err: any) {
    console.error(`[Magic] Razorpay lookup failed for ${razorpayOrderId}:`, err?.error || err);
    return err?.statusCode === 400
      ? reject(400, "Order not found")
      : reject(502, "Could not reach Razorpay to confirm the order", true);
  }

  if (!rzpOrder || rzpOrder.id !== razorpayOrderId) return reject(400, "Order not found");
  if (payment && payment.order_id !== razorpayOrderId) {
    console.error(`[Magic] Payment ${payment.id} does not belong to ${razorpayOrderId}`);
    return reject(400, "Payment does not match this order");
  }

  const orderId = rzpOrder.notes?.order_id ? String(rzpOrder.notes.order_id) : "";
  if (!orderId) return reject(400, "Payment is not linked to an order");
  if (expectedOrderId !== undefined && String(expectedOrderId) !== orderId) {
    console.error(`[Magic] ${razorpayOrderId} is order ${orderId} but was sent for order ${expectedOrderId}`);
    return reject(400, "Payment does not match this order");
  }

  // 2. Prepaid or cash on delivery?
  const isCod = payment?.method === "cod" || normalizeStatus(rzpOrder.status) === "PLACED";
  const isPrepaid = !isCod && payment?.status === "captured" && Number(payment.amount_refunded || 0) === 0;
  if (!isCod && !isPrepaid) {
    if (!payment || payment.status === "created" || payment.status === "authorized") {
      return reject(409, "Payment is not captured yet", true);
    }
    console.error(`[Magic] ${razorpayOrderId} for order ${orderId}: payment ${payment.id} is ${payment.status}`);
    return reject(409, "Payment was not completed");
  }

  // 3. Our draft
  const { data: draft, error: readError } = await mysupabase
    .from("orders")
    .select("id, user_id, subtotal, discount_amount, grand_total, payment_status, payment_method, fulfillment_status, razorpay_payment_id, checkout_details")
    .eq("id", orderId)
    .maybeSingle();
  if (readError) {
    console.error(`[Magic] Could not read order ${orderId}:`, readError);
    return reject(500, "Could not read the order", true);
  }
  if (!draft) return reject(404, "Order not found");

  if (draft.payment_method !== MAGIC_PAYMENT_METHOD) {
    // Already finalized by the other caller (website or webhook)
    const done = draft.checkout_details?.stage === "finalized";
    if (done) return { ok: true, alreadyPaid: true, orderId, order: await fetchFullOrder(orderId) };
    console.error(`[Magic] Order ${orderId} is not a Magic draft (${draft.payment_method})`);
    return reject(409, "Order can no longer be paid");
  }
  // FAILED is allowed: a failed first attempt can be followed by a successful one in the same popup
  if (!["PENDING", "FAILED"].includes(normalizeStatus(draft.payment_status))) {
    console.error(`[Magic] Draft ${orderId} is ${draft.payment_status}, expected PENDING or FAILED`);
    return reject(409, "Order can no longer be paid");
  }

  // 4. Money checks (all in paise)
  const details = draft.checkout_details || {};
  const sentItemsTotal = paiseInt(details.line_items_total) ?? toPaise(draft.grand_total);
  const lineItemsTotal = paiseInt(rzpOrder.line_items_total);
  const shippingFee = paiseInt(rzpOrder.shipping_fee);
  const codFee = paiseInt(rzpOrder.cod_fee);
  const orderAmount = paiseInt(rzpOrder.amount);
  const mismatch = (what: string) => {
    console.error(`[Magic] REVIEW order ${orderId} (${razorpayOrderId}): ${what}`);
    return reject(400, "Order amounts do not match. Our team will review it.");
  };

  if (lineItemsTotal === null || sentItemsTotal === null || lineItemsTotal !== sentItemsTotal) {
    return mismatch(`items total ${rzpOrder.line_items_total} != ${sentItemsTotal}`);
  }
  if (shippingFee === null || codFee === null || orderAmount === null) {
    return mismatch(`bad fees or amount: shipping ${rzpOrder.shipping_fee}, cod ${rzpOrder.cod_fee}, amount ${rzpOrder.amount}`);
  }
  if (rzpOrder.currency !== "INR" || (payment && payment.currency !== "INR")) {
    return mismatch(`currency ${rzpOrder.currency}/${payment?.currency}`);
  }

  // Coupons: one per order, re-checked with our own rules
  const promotions: any[] = Array.isArray(rzpOrder.promotions) ? rzpOrder.promotions : [];
  const couponPromos = promotions.filter((p) => p?.code);
  if (couponPromos.length > 1) return mismatch(`${couponPromos.length} coupons applied, only 1 allowed`);

  let couponCode: string | null = null;
  let couponPaise = 0;
  if (couponPromos.length === 1) {
    const promo = couponPromos[0];
    const check = await evaluateCoupon({
      code: String(promo.code),
      subtotal: Number(draft.subtotal || 0),
      userId: draft.user_id,
      creatorCoupon: await creatorCouponForDraft({
        id: draft.id,
        user_id: draft.user_id,
        subtotal: Number(draft.subtotal || 0),
        razorpay_order_id: razorpayOrderId,
        checkout_details: details,
      }),
    });
    const ourPaise = check.ok ? Math.round(check.amount * 100) : -1;
    if (!check.ok || ourPaise !== Number(promo.value)) {
      return mismatch(`coupon ${promo.code}: Razorpay ${promo.value}, ours ${check.ok ? ourPaise : check.reason}`);
    }
    couponCode = check.code;
    couponPaise = ourPaise;
  }

  const expectedAmount = lineItemsTotal - couponPaise + shippingFee + codFee;
  if (expectedAmount !== orderAmount) {
    return mismatch(`items ${lineItemsTotal} - coupon ${couponPaise} + shipping ${shippingFee} + cod ${codFee} = ${expectedAmount}, Razorpay amount ${orderAmount}`);
  }
  if (isPrepaid) {
    // Razorpay payment offers (e.g. the online-payment discount) can make the payment smaller;
    // then the order itself is marked paid by Razorpay.
    const fullyPaid = normalizeStatus(rzpOrder.status) === "PAID" || Number(payment.amount) >= orderAmount;
    if (!fullyPaid) return mismatch(`payment ${payment.amount} < amount ${orderAmount} and order is ${rzpOrder.status}`);
  }

  // 5. Delivery address from the popup, saved in the format the CMS and Shiprocket use
  const customer = rzpOrder.customer_details || {};
  const ship = customer.shipping_address || {};
  const phone = tenDigitPhone(ship.contact || customer.contact);
  const fullAddress = [ship.line1, ship.line2].filter(Boolean).join(", ").trim();
  if (!fullAddress || !ship.zipcode) {
    return mismatch("no delivery address on the Razorpay order");
  }

  const { data: addressRow, error: addressError } = await mysupabase
    .from("address")
    .insert({
      user_id: draft.user_id,
      name: String(ship.tag || "Home").slice(0, 40),
      recipientName: String(ship.name || "").slice(0, 120) || null,
      recipientPhone: phone || null,
      full_address: fullAddress,
      city: ship.city || null,
      state_name: ship.state || null,
      pin_code: String(ship.zipcode),
      landmark: null,
      is_selected: false,
    })
    .select("id")
    .single();
  if (addressError || !addressRow) {
    console.error(`[Magic] Could not save the address for order ${orderId}:`, addressError);
    return reject(500, "Could not save the delivery address", true);
  }

  // 6. Totals in rupees, in the same columns a normal order uses
  const couponRupees = couponPaise / 100;
  const storeConfig = await getStoreConfiguration();
  const netAfterCoupon = Math.max(0, Number(draft.subtotal || 0) - couponRupees);
  const { tax } = calculateShippingAndTax(netAfterCoupon, storeConfig, netAfterCoupon);

  // The delivery charge comes from our shipping-info URL (CMS rule on the item total). If Razorpay
  // charged a different amount, the Dashboard shipping setup is not using that URL (for example the
  // Shiprocket slab is still active): the order is kept (the customer has paid or chosen COD) but
  // flagged in the log so the team can check it.
  const ruleShippingPaise = Math.round(calculateShippingAndTax(Number(draft.subtotal || 0), storeConfig).shipping * 100);
  if (shippingFee !== ruleShippingPaise) {
    console.warn(
      `[Magic] CHECK order ${orderId}: Razorpay delivery ${shippingFee} paise differs from the CMS rule ${ruleShippingPaise} paise. ` +
      `Razorpay is not using our shipping URL (Dashboard > Magic Checkout > Shipping Setup must be API).`
    );
  }
  const ruleCodPaise = Math.round(getCodFee(storeConfig) * 100);
  if (isCod && codFee < ruleCodPaise) {
    console.warn(`[Magic] CHECK order ${orderId}: Razorpay COD fee ${codFee} paise is below the CMS COD fee ${ruleCodPaise} paise`);
  }

  const finalDetails = {
    ...details,
    stage: "finalized",
    finalized_at: new Date().toISOString(),
    kind: isCod ? "cod" : "prepaid",
    shipping_fee: shippingFee,
    cod_fee: codFee,
    promotions,
    contact: customer.contact || null,
    email: customer.email && customer.email !== "void@razorpay.com" ? customer.email : null,
    shipping_address: ship,
  };

  // Only the caller that moves the draft out of MAGIC wins; the other sees it already done
  const { data: won, error: updateError } = await mysupabase
    .from("orders")
    .update({
      address_id: addressRow.id,
      coupon_code: couponCode,
      discount_amount: Number(draft.discount_amount || 0) + couponRupees,
      // COD fee is part of what the courier collects, so it sits with shipping
      shipping_charge: (shippingFee + codFee) / 100,
      tax_amount: tax,
      grand_total: orderAmount / 100,
      payment_method: isCod ? "COD" : "Razorpay",
      order_mode: isCod ? "CASH" : "ONLINE",
      payment_status: isCod ? "PENDING" : "PAID",
      razorpay_order_id: razorpayOrderId,
      ...(payment?.id ? { razorpay_payment_id: payment.id } : {}),
      ...(razorpaySignature ? { razorpay_signature: razorpaySignature } : {}),
      checkout_details: finalDetails,
    })
    .eq("id", orderId)
    .eq("payment_method", MAGIC_PAYMENT_METHOD)
    .eq("payment_status", draft.payment_status)
    .select("id, fulfillment_status");

  if (updateError) {
    await mysupabase.from("address").delete().eq("id", addressRow.id);
    console.error(`[Magic] Could not finalize order ${orderId}:`, updateError);
    return reject(500, "Could not update the order", true);
  }
  if (!won || won.length === 0) {
    // The other caller finished first: remove our copy of the address
    await mysupabase.from("address").delete().eq("id", addressRow.id);
    return { ok: true, alreadyPaid: true, orderId, order: await fetchFullOrder(orderId) };
  }

  if (normalizeStatus(won[0].fulfillment_status) === "CANCELLED") {
    console.error(`[Magic] Order ${orderId} was completed (${payment?.id}) after it was cancelled. Review/refund needed.`);
    return reject(409, "Order was cancelled before the payment arrived");
  }

  // 7. Same follow-ups as a normal order
  const stock = await deductOrderStock(orderId);
  if (!stock.success) {
    console.error(`[Magic] Order ${orderId} is confirmed but stock was not reduced:`, stock.error);
  }

  const visitorToken = rzpOrder.notes?.visitor_token || details.visitor_token;
  await triggerCreatorOrderAttribution(orderId, visitorToken ? String(visitorToken) : undefined);

  const customerEmail = rzpOrder.notes?.customer_email || finalDetails.email ||
    (payment?.email && payment.email !== "void@razorpay.com" ? payment.email : undefined);
  after(() => sendOrderEmails(orderId, customerEmail ? String(customerEmail) : undefined));

  return { ok: true, alreadyPaid: false, orderId, order: await fetchFullOrder(orderId) };
}
