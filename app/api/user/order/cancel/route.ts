import { NextRequest, NextResponse } from "next/server";
import { after } from "next/server";
import axios from "axios";
import { mysupabase } from "@/Supabase/SupabaseConfig";
import { sendCancellationEmails } from "@/lib/email";
import { getAuthenticatedUser } from "@/lib/authHelper";

const CMS_API_BASE_URL = (process.env.CMS_API_BASE_URL || process.env.NEXT_PUBLIC_CMS_API_BASE_URL || 'http://192.168.0.107:3000').replace(/\/$/, "");
const CANCEL_UNAVAILABLE = "We could not cancel your order right now. Please try again or contact support.";

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { orderId, reason } = body;

        if (!orderId) {
            return NextResponse.json(
                { success: false, error: "Order ID is required" },
                { status: 400 }
            );
        }

        // 1. Authenticate user from session cookie or Authorization header
        const { user, error: authError } = await getAuthenticatedUser(req);
        if (authError || !user) {
            return NextResponse.json(
                { success: false, error: "Unauthorized: Please log in to cancel an order" },
                { status: 401 }
            );
        }

        // 2. Prevent IDOR: Verify that the caller actually owns this order
        const { data: orderRecord, error: orderCheckErr } = await mysupabase
            .from("orders")
            .select("id, user_id, fulfillment_status")
            .eq("id", orderId)
            .maybeSingle();

        if (orderCheckErr || !orderRecord) {
            return NextResponse.json(
                { success: false, error: "Order not found" },
                { status: 404 }
            );
        }

        if (orderRecord.user_id !== user.id) {
            return NextResponse.json(
                { success: false, error: "Forbidden: You do not have permission to cancel this order" },
                { status: 403 }
            );
        }

        if (String(orderRecord.fulfillment_status || "").toUpperCase() === "CANCELLED") {
            return NextResponse.json(
                { success: true, message: "Order is already cancelled" },
                { status: 200 }
            );
        }

        // The CMS trusts this secret as proof that the checks above were done.
        // It must stay on the server and never be sent to the browser.
        const internalSecret = process.env.CREATOR_ATTRIBUTION_SECRET;
        if (!internalSecret) {
            console.error("[Cancel Order Proxy] CREATOR_ATTRIBUTION_SECRET is not set");
            return NextResponse.json(
                { success: false, error: CANCEL_UNAVAILABLE },
                { status: 503 }
            );
        }

        const cmsRequest = {
            headers: {
                "Content-Type": "application/json",
                "x-internal-secret": internalSecret,
            },
            timeout: 8000,
        };
        const cancelReasonText = reason || body.cancel_reason || body.cancellation_reason || body.cancelReason || "Cancelled by customer";
        const targetUrl = `${CMS_API_BASE_URL}/api/orders/${orderId}/cancel`;

        console.log(`[Cancel Order Proxy] Forwarding reason "${cancelReasonText}" to CMS API: ${targetUrl}`);

        const payload = {
            orderId,
            reason: cancelReasonText,
            cancel_reason: cancelReasonText,
            cancellation_reason: cancelReasonText,
            cancelReason: cancelReasonText,
            cancellationReason: cancelReasonText,
            remarks: cancelReasonText,
            note: cancelReasonText,
            customer_note: cancelReasonText,
        };

        let cmsResponse: any = null;
        try {
            cmsResponse = await axios.post(targetUrl, payload, cmsRequest);
        } catch (postErr: any) {
            if (postErr?.response?.status === 405) {
                console.log(`[Cancel Order Proxy] POST returned 405, retrying with PUT to ${targetUrl}`);
                cmsResponse = await axios.put(targetUrl, payload, cmsRequest);
            } else {
                throw postErr;
            }
        }

        const responseData = cmsResponse.data || {};
        // Anything without success (such as a login page after a redirect) was not a real cancellation.
        if (responseData.success !== true) {
            throw new Error("CMS did not confirm the cancellation");
        }
        const successMessage = responseData.message || responseData.msg || responseData.status || "Order cancelled successfully";

        // Save the customer's cancellation reason. The CMS has already cancelled the order, so
        // customer_note (the customer's own order note) is left alone, and the status is only
        // written if the CMS did not already set it.
        try {
            const { data: current } = await mysupabase
                .from("orders")
                .select("fulfillment_status")
                .eq("id", orderId)
                .maybeSingle();

            const reasonUpdate: Record<string, string> = {
                cancel_reason: cancelReasonText,
                cancellation_reason: cancelReasonText,
            };
            if (String(current?.fulfillment_status || "").toUpperCase() !== "CANCELLED") {
                reasonUpdate.fulfillment_status = "Cancelled"; // exact spelling used by the CMS for refunds and filters
            }

            const { error: reasonErr } = await mysupabase
                .from("orders")
                .update(reasonUpdate)
                .eq("id", orderId);
            if (reasonErr) {
                console.warn("[Cancel Order Proxy] Could not save cancel reason in Supabase:", reasonErr.message);
            }
        } catch (dbUpdateErr) {
            console.warn("[Cancel Order Proxy] Error updating order cancel_reason in Supabase:", dbUpdateErr);
        }

        // Dispatch email notifications in background using Next.js after()
        after(async () => {
            try {
                // Everything comes from the saved order and the logged-in customer, never from the
                // request body, so nobody can send this email to another address.
                // The customer's email is the login email of the account that owns the order (checked above).
                const email: string | undefined = user.email || undefined;
                let name: string | undefined;
                let phone: string | undefined;
                let grandTotal: number | undefined;

                const { data: fullOrder } = await mysupabase
                    .from("orders")
                    .select("grand_total, address:address_id(*)")
                    .eq("id", orderId)
                    .maybeSingle();

                if (fullOrder) {
                    const addr: any = Array.isArray(fullOrder.address) ? fullOrder.address[0] : fullOrder.address;
                    const realName = addr?.recipientName || addr?.full_name || addr?.recipient_name;
                    if (realName && !["Home", "Office", "Work"].includes(realName)) name = realName;
                    phone = addr?.recipientPhone || addr?.phone_number || addr?.phone || undefined;
                    grandTotal = fullOrder.grand_total ?? undefined;
                }

                name = name || "Valued Customer";

                if (email) {
                    console.log(`[Background Email] Sending cancellation emails for order #${orderId}`);
                } else {
                    console.warn(`[Background Email] No user email found for order #${orderId}. Skipping customer cancellation email.`);
                }

                await sendCancellationEmails({
                    orderId,
                    reason: cancelReasonText,
                    userEmail: email || undefined,
                    userName: name,
                    userPhone: phone || "N/A",
                    grandTotal,
                });
            } catch (bgEmailErr: any) {
                console.error("[Background Email Task Error]:", bgEmailErr?.message || bgEmailErr);
            }
        });

        return NextResponse.json({
            success: true,
            message: successMessage,
            data: responseData,
            orderId,
        });

    } catch (error: any) {
        console.error("[Cancel Order Proxy Error]:", error?.response?.data || error?.message || error);

        const cmsStatus = error?.response?.status;
        const errData = error?.response?.data;

        // Show the customer a CMS message only when it is about the order (for example "already shipped").
        // 401/403 means the secret differs between the two apps, which is not the customer's problem.
        const isOrderProblem = cmsStatus >= 400 && cmsStatus < 500 && cmsStatus !== 401 && cmsStatus !== 403;
        const status = isOrderProblem ? cmsStatus : 502;
        const errorMessage = (isOrderProblem && (errData?.error || errData?.message || errData?.msg)) || CANCEL_UNAVAILABLE;

        return NextResponse.json(
            { success: false, error: errorMessage },
            { status }
        );
    }
}

export async function PUT(req: NextRequest) {
    return POST(req);
}
