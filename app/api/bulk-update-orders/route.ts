import { NextRequest, NextResponse } from "next/server";
import { verifyPaymentSignature } from "@/lib/razorpay";
import { confirmPaidOrder } from "@/lib/payments";
import { clearReferralVisitorCookie } from "@/lib/referrals";

// Confirms a cart order. A cart is saved as one order, so one payment confirms exactly one order.
// No login check on purpose: see /api/update-order.
export async function POST(req: NextRequest) {
    try {
        const { OrderedProducts, razorpay_payment_id, razorpay_order_id, razorpay_signature } = await req.json();

        const ordersList = Array.isArray(OrderedProducts) ? OrderedProducts : [OrderedProducts];
        const targetOrderId = ordersList[0]?.id || ordersList[0];

        if (
            ordersList.length !== 1 ||
            !targetOrderId ||
            !razorpay_order_id ||
            !razorpay_payment_id ||
            !razorpay_signature
        ) {
            return NextResponse.json(
                { error: "Missing required payment verification details" },
                { status: 400 }
            );
        }

        const isValidSignature = verifyPaymentSignature({
            orderId: razorpay_order_id,
            paymentId: razorpay_payment_id,
            signature: razorpay_signature,
        });

        if (!isValidSignature) {
            console.error("Invalid signature in bulk-update-orders. Possible tampering.");
            return NextResponse.json(
                { error: "Payment verification failed. Invalid signature." },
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
            return NextResponse.json({ error: result.error }, { status: result.status });
        }

        const response = NextResponse.json(
            { success: true, updated: result.order, data: result.order ? [result.order] : [] },
            { status: 200 }
        );
        clearReferralVisitorCookie(response);
        return response;
    } catch (error) {
        console.error("Server error in bulk-update-orders:", error);
        return NextResponse.json({ error: "Server error" }, { status: 500 });
    }
}
