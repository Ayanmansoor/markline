import { NextRequest, NextResponse } from "next/server";
import { razorpay } from "@/lib/razorpay";
import { getAuthenticatedUser } from "@/lib/authHelper";
import { isPayableStatus, normalizeStatus, toPaise } from "@/lib/payments";
import { mysupabase } from "@/Supabase/SupabaseConfig";

// Starts a Razorpay payment for a saved order. The amount always comes from the database.
export async function POST(req: NextRequest) {
  try {
    const { orderId } = await req.json();
    if (!orderId) {
      return NextResponse.json({ error: "orderId is required." }, { status: 400 });
    }

    const { user } = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: "Please log in again to continue to payment." }, { status: 401 });
    }

    const { data: dbOrder, error: dbError } = await mysupabase
      .from("orders")
      .select("id, user_id, grand_total, payment_status, order_mode, fulfillment_status")
      .eq("id", orderId)
      .maybeSingle();

    // Same answer for "missing" and "not yours", so order IDs cannot be probed
    if (dbError || !dbOrder || dbOrder.user_id !== user.id) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    if (normalizeStatus(dbOrder.payment_status) === "PAID") {
      return NextResponse.json({ error: "Order is already marked as PAID." }, { status: 400 });
    }

    if (
      !isPayableStatus(dbOrder.payment_status) ||
      normalizeStatus(dbOrder.order_mode) === "CASH" ||
      normalizeStatus(dbOrder.fulfillment_status) === "CANCELLED"
    ) {
      return NextResponse.json({ error: "This order cannot be paid online." }, { status: 400 });
    }

    const amountInPaise = toPaise(dbOrder.grand_total);
    if (amountInPaise === null) {
      return NextResponse.json({ error: "Order has an invalid total amount." }, { status: 400 });
    }

    // confirmPaidOrder() reads these notes back to know which order was paid
    const notes: Record<string, string> = { order_id: String(dbOrder.id) };
    const visitorToken = req.cookies.get("mkl_ref_visitor")?.value;
    if (visitorToken) {
      notes.visitor_token = visitorToken;
    }

    // Account email, so the confirmation reaches the customer even if they change it at checkout
    if (user.email) {
      notes.customer_email = user.email;
    }

    const razorpayOrder = await razorpay.orders.create({
      amount: amountInPaise,
      currency: "INR",
      receipt: `rcpt_${String(dbOrder.id).slice(0, 30)}`,
      notes,
    });

    const { error: saveError } = await mysupabase
      .from("orders")
      .update({ razorpay_order_id: razorpayOrder.id })
      .eq("id", dbOrder.id);
    if (saveError) {
      console.error(`Could not save razorpay_order_id on order ${dbOrder.id}:`, saveError);
    }

    return NextResponse.json(razorpayOrder, { status: 200 });
  } catch (error: unknown) {
    console.error("POST /api/create-order - Error occurred:", error);
    return NextResponse.json({ error: "Could not start the payment. Please try again." }, { status: 500 });
  }
}
