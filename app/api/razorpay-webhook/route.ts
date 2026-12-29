import { NextRequest, NextResponse } from "next/server";
import { verifyWebhookSignature } from "@/lib/razorpay";
import { confirmPaidOrder, finalizeMagicOrder } from "@/lib/payments";
import { mysupabase } from "@/Supabase/SupabaseConfig";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-razorpay-signature");

    if (!signature) {
      console.warn("[Razorpay Webhook] Missing x-razorpay-signature header");
      return NextResponse.json({ error: "Missing x-razorpay-signature header" }, { status: 400 });
    }

    const isValid = verifyWebhookSignature(rawBody, signature);
    if (!isValid) {
      console.error("[Razorpay Webhook] Invalid signature received. Potential unauthorized payload.");
      return NextResponse.json({ error: "Invalid webhook signature" }, { status: 400 });
    }

    const event = JSON.parse(rawBody);
    console.log(`[Razorpay Webhook] Verified event: ${event.event}`);

    // 1. Process Successful Payment Events
    if (event.event === "payment.captured" || event.event === "order.paid") {
      const paymentEntity = event.payload?.payment?.entity;
      const orderEntity = event.payload?.order?.entity;

      const razorpayPaymentId = paymentEntity?.id;
      const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id;

      if (!razorpayPaymentId || !razorpayOrderId) {
        console.warn("[Razorpay Webhook] No identifiable order reference in webhook payload");
        return NextResponse.json({ status: "skipped", reason: "no_order_id" }, { status: 200 });
      }

      const result = await confirmPaidOrder({ razorpayOrderId, razorpayPaymentId });

      if (!result.ok) {
        // A non-2xx answer makes Razorpay send the event again, so use it only when that can help
        return result.retryable
          ? NextResponse.json({ error: result.error }, { status: 500 })
          : NextResponse.json({ status: "skipped", reason: result.error }, { status: 200 });
      }

      if (result.alreadyPaid) {
        return NextResponse.json({ status: "already_paid" }, { status: 200 });
      }

      return NextResponse.json({ status: "success", order_id: result.orderId }, { status: 200 });
    }

    // 2. Magic Checkout cash-on-delivery orders: no online payment, so Razorpay reports them
    //    with these events. finalizeMagicOrder() checks the amounts and completes the order.
    if (event.event === "order.placed" || event.event === "payment.pending") {
      const paymentEntity = event.payload?.payment?.entity;
      const orderEntity = event.payload?.order?.entity;
      const razorpayOrderId = orderEntity?.id || paymentEntity?.order_id;

      if (!razorpayOrderId) {
        console.warn(`[Razorpay Webhook] ${event.event} without an order id`);
        return NextResponse.json({ status: "skipped", reason: "no_order_id" }, { status: 200 });
      }

      const result = await finalizeMagicOrder({ razorpayOrderId, razorpayPaymentId: paymentEntity?.id });

      if (!result.ok) {
        return result.retryable
          ? NextResponse.json({ error: result.error }, { status: 500 })
          : NextResponse.json({ status: "skipped", reason: result.error }, { status: 200 });
      }
      return NextResponse.json(
        { status: result.alreadyPaid ? "already_done" : "success", order_id: result.orderId },
        { status: 200 }
      );
    }

    // 3. Process Failed Payment Events
    if (event.event === "payment.failed") {
      const razorpayOrderId = event.payload?.payment?.entity?.order_id;

      // Match on the ID our server saved. Payment notes can be set by the browser.
      if (razorpayOrderId) {
        // Only mark FAILED if still PENDING. A Magic order completed as cash on delivery is also
        // PENDING (until the courier collects), and events can arrive out of order, so COD is skipped.
        const { error } = await mysupabase
          .from("orders")
          .update({ payment_status: "FAILED" })
          .eq("razorpay_order_id", razorpayOrderId)
          .eq("payment_status", "PENDING")
          .or("payment_method.is.null,payment_method.neq.COD");
        if (error) {
          console.error(`[Razorpay Webhook] Could not record failure for ${razorpayOrderId}:`, error);
        }
      }
      return NextResponse.json({ status: "failure_recorded" }, { status: 200 });
    }

    return NextResponse.json({ status: "ignored_event" }, { status: 200 });
  } catch (error: any) {
    console.error("[Razorpay Webhook Error]:", error);
    return NextResponse.json({ error: error?.message || "Webhook processing error" }, { status: 500 });
  }
}
