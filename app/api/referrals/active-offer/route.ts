import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/authHelper";
import { resolveActiveCreatorAttribution, ActiveCreatorOffer } from "@/lib/referrals";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { user } = await getAuthenticatedUser(request);
    const visitorToken = request.cookies.get("mkl_ref_visitor")?.value;
    const attribution = await resolveActiveCreatorAttribution(visitorToken, user?.id ?? null);

    if (!attribution) {
      return NextResponse.json({ hasAttribution: false, creatorOffer: null }, { status: 200 });
    }

    if (!attribution.coupon) {
      return NextResponse.json({ hasAttribution: true, creatorOffer: null }, { status: 200 });
    }

    const c = attribution.coupon;
    const creatorOffer: ActiveCreatorOffer = {
      code: c.code,
      title: c.title || "Creator Audience Offer",
      description: c.description || null,
      discount_type: c.discount_type || "PERCENTAGE",
      discount_value: Number(c.discount_value || 0),
      minimum_order_amount: Number(c.minimum_order_amount || 0),
      maximum_discount_amount: c.maximum_discount_amount !== null && c.maximum_discount_amount !== undefined
        ? Number(c.maximum_discount_amount)
        : null,
      valid: attribution.isCouponValid,
      ...(attribution.invalidReason ? { reason: attribution.invalidReason } : {}),
    };

    return NextResponse.json({ hasAttribution: true, creatorOffer }, { status: 200 });
  } catch (err) {
    console.error("[GET /api/referrals/active-offer] Error:", err);
    return NextResponse.json({ hasAttribution: false, creatorOffer: null }, { status: 200 });
  }
}

