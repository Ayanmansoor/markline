import { NextRequest, NextResponse } from "next/server";
import { listCouponsFor } from "@/lib/coupons";
import { creatorCouponForDraft, hasMagicSecret, isMagicCheckoutEnabled, loadMagicDraft, readMagicBody } from "@/lib/magicCheckout";

/**
 * Razorpay Magic Checkout "URL for get promotions".
 * Public (Razorpay calls it, not the customer). Lists the coupons this Magic order qualifies for.
 * Never trusts amounts in the request: the draft order in our database is the source.
 */
async function handle(req: NextRequest) {
  const empty = NextResponse.json({ promotions: [] }, { status: 200 });
  try {
    if (!isMagicCheckoutEnabled()) return empty;
    if (!hasMagicSecret(req, process.env.RAZORPAY_MAGIC_GET_PROMO_SECRET, "get-promotions")) {
      return NextResponse.json({ promotions: [] }, { status: 401 });
    }

    const body = await readMagicBody(req);
    const draft = await loadMagicDraft(body);
    if (!draft) return empty;

    const promotions = await listCouponsFor({
      subtotal: draft.subtotal,
      userId: draft.user_id,
      creatorCoupon: await creatorCouponForDraft(draft),
    });
    return NextResponse.json({ promotions }, { status: 200 });
  } catch (error) {
    console.error("[Magic] get-promotions failed:", error);
    return empty;
  }
}

export const GET = handle;
export const POST = handle;
