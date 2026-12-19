import { NextRequest, NextResponse } from "next/server";
import { verifyPaymentSignature } from "@/lib/razorpay";
import { confirmPaidOrder } from "@/lib/payments";
import { clearReferralVisitorCookie } from "@/lib/referrals";

interface ApiOrderProps {
  SavedOrders: any;
  razorpay_order_id: string;
  razorpay_signature: string;
  razorpay_payment_id: string;
}

// No login check here on purpose: the signed payment is the proof, and a customer whose
// session expired while paying must still get their order confirmed.
export async function POST(req: NextRequest) {
  try {
    const {
      SavedOrders,
      razorpay_order_id,
      razorpay_signature,
      razorpay_payment_id,
    }: ApiOrderProps = await req.json();

    const targetOrderId = SavedOrders?.id || SavedOrders;

    if (!targetOrderId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return NextResponse.json(
        { success: false, error: "Missing required payment verification details" },
        { status: 400 }
      );
    }

    const isValidSignature = verifyPaymentSignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
    });

    if (!isValidSignature) {
      console.error(`Invalid Razorpay signature for order ${targetOrderId}. Possible tampering.`);
      return NextResponse.json(
        { success: false, error: "Payment verification failed. Invalid signature." },
        { status: 400 }
      );
    }

    const result = await confirmPaidOrder({
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
      expectedOrderId: String(targetOrderId),
    });

    if (!result.ok) {
      return NextResponse.json({ success: false, error: result.error }, { status: result.status });
    }

    const response = NextResponse.json(
      { success: true, updated: result.order, ...(result.alreadyPaid ? { alreadyPaid: true } : {}) },
      { status: 200 }
    );
    clearReferralVisitorCookie(response);
    return response;
  } catch (error) {
    console.error("Server error updating order:", error);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
}
