import { after } from "next/server";
import { mysupabase } from "@/Supabase/SupabaseConfig";
import { razorpay, deductOrderStock } from "@/lib/razorpay";
import { triggerCreatorOrderAttribution } from "@/lib/referrals";
import { fetchFullOrder, sendOrderEmails } from "@/lib/orderEmails";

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
