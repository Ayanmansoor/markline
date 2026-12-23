import { NextRequest, NextResponse, after } from "next/server";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { v2 as cloudinary } from "cloudinary";
import { getAuthenticatedUser } from "@/lib/authHelper";
import {
    RETURN_DESCRIPTION_MAX,
    RETURN_DESCRIPTION_MIN,
    RETURN_REASONS,
    returnRequestEligibility,
    sortClaimsNewestFirst,
} from "@/lib/returnRules";
import { RETURN_PHOTOS_MAX, RETURN_REQUEST_MAX_BYTES, ServerPhoto, validateServerPhotos } from "@/lib/returnPhotos";
import { sendReturnRequestEmails } from "@/lib/returnEmails";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLAIMS_TABLE = "claim-products";
const CLAIM_FIELDS = "claim_id, status, created_at, updated_at, reason, claim_type, rejected_reason";
const PRODUCT_NAMES_MAX = 500;

function fail(status: number, error: string, extra: Record<string, unknown> = {}) {
    return NextResponse.json({ success: false, error, ...extra }, { status });
}

// Same server client setup as /api/user/orders.
function serverSupabase(): SupabaseClient | null {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return null;
    return createClient(url, key, { auth: { persistSession: false } });
}

// Loads the order (with shipments) and its claims. The caller checks ownership via the rules.
async function loadOrderAndClaims(supabase: SupabaseClient, orderId: string) {
    const { data: order, error: orderErr } = await supabase
        .from("orders")
        .select(`
            id, user_id, fulfillment_status, address_id,
            address:address_id(*),
            order_items(*, product:product_id(name)),
            shipments(*)
        `)
        .eq("id", orderId)
        .maybeSingle();
    if (orderErr) throw new Error(`order lookup failed: ${orderErr.message}`);
    if (!order) return { order: null, claims: [] as any[] };

    const { data: claims, error: claimsErr } = await supabase
        .from(CLAIMS_TABLE)
        .select(CLAIM_FIELDS)
        .eq("order_id", orderId);
    if (claimsErr) throw new Error(`claims lookup failed: ${claimsErr.message}`);

    return { order: order as any, claims: sortClaimsNewestFirst(claims || []) };
}

function publicClaim(c: any) {
    return {
        claim_id: c.claim_id,
        status: c.status,
        created_at: c.created_at,
        updated_at: c.updated_at,
        reason: c.reason,
        rejected_reason: c.rejected_reason || null,
    };
}

function publicEligibility(e: ReturnType<typeof returnRequestEligibility>) {
    return { allowed: e.allowed, code: e.code, reason: e.reason, deadline: e.deadline, deliveredAt: e.deliveredAt };
}

// GET /api/user/order/return?orderId=<uuid>
// Returns whether the logged-in owner can request a return, and the order's return requests.
export async function GET(req: NextRequest) {
    try {
        const { user, error: authError } = await getAuthenticatedUser(req);
        if (authError || !user) return fail(401, "Please log in to view return details");

        const orderId = (req.nextUrl.searchParams.get("orderId") || "").trim();
        if (!UUID_RE.test(orderId)) return fail(400, "A valid order ID is required");

        const supabase = serverSupabase();
        if (!supabase) return fail(500, "Something went wrong. Please try again later.");

        const { order, claims } = await loadOrderAndClaims(supabase, orderId);
        if (!order) return fail(404, "Order not found");
        if (order.user_id !== user.id) return fail(403, "You do not have permission to view this order");

        const eligibility = returnRequestEligibility({
            order,
            shipments: order.shipments,
            existingClaims: claims,
            userId: user.id,
        });

        return NextResponse.json({
            success: true,
            eligibility: publicEligibility(eligibility),
            claims: claims.map(publicClaim),
            latestClaim: claims[0] ? publicClaim(claims[0]) : null,
        });
    } catch (err: any) {
        console.error("[Return Request GET]", err?.message || err);
        return fail(500, "Could not load return details. Please try again.");
    }
}

function uploadPhoto(bytes: Uint8Array, orderId: string, index: number): Promise<{ url: string; publicId: string }> {
    return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
            {
                resource_type: "image",
                folder: "return-requests",
                public_id: `order_${orderId.slice(0, 8)}_${Date.now()}_${index + 1}`,
                overwrite: false,
            },
            (error, result) => {
                if (error || !result?.secure_url) reject(error || new Error("No URL returned"));
                else resolve({ url: result.secure_url, publicId: result.public_id });
            }
        );
        stream.end(Buffer.from(bytes));
    });
}

async function removeUploaded(publicIds: string[]) {
    await Promise.allSettled(publicIds.map((id) => cloudinary.uploader.destroy(id, { resource_type: "image" })));
}

function customerName(user: any, address: any): string {
    const fromAddress = address?.recipientName || address?.full_name || address?.recipient_name ||
        (address?.name && !["Home", "Office", "Work"].includes(address.name) ? address.name : "");
    const name = String(user?.user_metadata?.full_name || user?.user_metadata?.name || fromAddress || "").trim();
    return name || "Valued Customer";
}

// POST /api/user/order/return  (multipart/form-data: orderId, reason, description, photos x2–5)
export async function POST(req: NextRequest) {
    // 1. Reject very large bodies before reading them.
    const declaredLength = Number(req.headers.get("content-length") || 0);
    if (declaredLength > RETURN_REQUEST_MAX_BYTES + 256 * 1024) { // room for the form fields
        return fail(413, "Your photos are too large to send. Please remove a photo or choose smaller ones.");
    }

    // 2. Logged in?
    const { user, error: authError } = await getAuthenticatedUser(req);
    if (authError || !user) return fail(401, "Please log in to request a return");

    // 3. Read and check the form.
    let form: FormData;
    try {
        form = await req.formData();
    } catch {
        return fail(400, "Invalid request. Please try again.");
    }

    const orderId = String(form.get("orderId") || "").trim();
    const reason = String(form.get("reason") || "").trim();
    const description = String(form.get("description") || "").trim();

    if (!UUID_RE.test(orderId)) return fail(400, "A valid order ID is required");
    if (!(RETURN_REASONS as readonly string[]).includes(reason)) return fail(400, "Please choose a reason for the return");
    if (description.length < RETURN_DESCRIPTION_MIN || description.length > RETURN_DESCRIPTION_MAX) {
        return fail(400, `Please describe the problem in ${RETURN_DESCRIPTION_MIN} to ${RETURN_DESCRIPTION_MAX} characters`);
    }

    const rawFiles = form.getAll("photos").filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f);
    if (rawFiles.length > RETURN_PHOTOS_MAX) {
        return fail(400, `Please add no more than ${RETURN_PHOTOS_MAX} photos.`, { errors: [`Please add no more than ${RETURN_PHOTOS_MAX} photos.`] });
    }
    const totalSize = rawFiles.reduce((sum, f) => sum + (f.size || 0), 0);
    if (totalSize > RETURN_REQUEST_MAX_BYTES) {
        return fail(413, "Your photos are too large to send. Please remove a photo or choose smaller ones.");
    }

    const photos: ServerPhoto[] = [];
    for (const f of rawFiles) {
        photos.push({ name: f.name, type: f.type, size: f.size, bytes: new Uint8Array(await f.arrayBuffer()) });
    }
    const photoCheck = validateServerPhotos(photos);
    if (!photoCheck.ok) return fail(400, photoCheck.errors[0], { errors: photoCheck.errors });

    const supabase = serverSupabase();
    if (!supabase) return fail(500, "Something went wrong. Please try again later.");

    // 4. Ownership and return rules (same function as the order page).
    let order: any;
    let claims: any[];
    try {
        ({ order, claims } = await loadOrderAndClaims(supabase, orderId));
    } catch (err: any) {
        console.error("[Return Request POST] load failed:", err?.message || err);
        return fail(500, "Could not check your order. Please try again.");
    }
    if (!order) return fail(404, "Order not found");
    if (order.user_id !== user.id) return fail(403, "You do not have permission to return this order");

    const eligibility = returnRequestEligibility({ order, shipments: order.shipments, existingClaims: claims, userId: user.id });
    if (!eligibility.allowed) {
        const status = eligibility.code === "CLAIM_EXISTS" ? 409 : 422;
        return fail(status, eligibility.reason, { code: eligibility.code });
    }

    // 5. Upload photos. If any upload fails, nothing is saved.
    if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
        console.error("[Return Request POST] Cloudinary env vars are not set");
        return fail(503, "Photo upload is not available right now. Please try again later.");
    }
    cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
        secure: true,
    });

    const settled = await Promise.allSettled(photos.map((p, i) => uploadPhoto(p.bytes, orderId, i)));
    const uploaded = settled.filter((s): s is PromiseFulfilledResult<{ url: string; publicId: string }> => s.status === "fulfilled").map((s) => s.value);
    if (uploaded.length !== photos.length) {
        console.error("[Return Request POST] photo upload failed for order", orderId);
        await removeUploaded(uploaded.map((u) => u.publicId));
        return fail(502, "We could not upload your photos. Please try again.");
    }
    const mediaUrls = uploaded.map((u) => u.url);

    // 6. Save the request.
    const address: any = Array.isArray(order.address) ? order.address[0] : order.address;
    const items: any[] = Array.isArray(order.order_items) ? order.order_items : [];
    let productNames = items
        .map((it) => String(it?.product?.name || it?.name || it?.product_name || "").trim())
        .filter(Boolean)
        .join(", ");
    if (productNames.length > PRODUCT_NAMES_MAX) productNames = `${productNames.slice(0, PRODUCT_NAMES_MAX - 1)}…`;

    const name = customerName(user, address);
    const email = user.email || null;
    const phone = String(user.user_metadata?.phone || user.phone || address?.recipientPhone || address?.phone_number || address?.phone || "").trim() || null;
    const requestedAt = new Date().toISOString();

    const { data: inserted, error: insertErr } = await supabase
        .from(CLAIMS_TABLE)
        .insert({
            name,
            email,
            orderID: orderId,
            order_id: orderId,
            user: user.id,
            productname: productNames || null,
            product_id: null,
            variant_id: null,
            address_id: order.address_id ?? null,
            claim_type: "Return",
            reason,
            description,
            media_urls: mediaUrls,
            status: "PENDING",
        })
        .select("id, claim_id")
        .single();

    if (insertErr || !inserted?.claim_id) {
        await removeUploaded(uploaded.map((u) => u.publicId));
        // 23505 = the database rule "one open return request per order" refused a second request
        // (two requests sent at the same moment).
        if ((insertErr as any)?.code === "23505") {
            return fail(409, "A return request already exists for this order.", { code: "CLAIM_EXISTS" });
        }
        console.error("[Return Request POST] insert failed:", insertErr?.message || "no claim id");
        return fail(500, "We could not save your return request. Please try again.");
    }
    const claimId: string = inserted.claim_id;

    // 7. Mark the order (best effort; the claim row is the source of truth).
    try {
        const { error: orderUpdateErr } = await supabase.from("orders").update({ return_status: "Requested" }).eq("id", orderId);
        if (orderUpdateErr) console.warn("[Return Request POST] could not set orders.return_status:", orderUpdateErr.message);
    } catch (err: any) {
        console.warn("[Return Request POST] could not set orders.return_status:", err?.message || err);
    }

    // 8. Emails after the response (best effort).
    after(async () => {
        try {
            const { customerSent } = await sendReturnRequestEmails({
                claimId,
                orderId,
                customerName: name,
                customerEmail: email,
                customerPhone: phone,
                items: productNames || "N/A",
                reason,
                description,
                requestedAt,
                photoUrls: mediaUrls,
            });
            if (customerSent) {
                const { error } = await supabase
                    .from(CLAIMS_TABLE)
                    .update({ customer_notified: true, customer_notified_at: new Date().toISOString() })
                    .eq("claim_id", claimId);
                if (error) console.warn("[Return Request POST] could not set customer_notified:", error.message);
            }
        } catch (err: any) {
            console.error("[Return Request POST] email task failed:", err?.message || err);
        }
    });

    return NextResponse.json(
        { success: true, claimId, message: "Your return request has been submitted." },
        { status: 201 }
    );
}
