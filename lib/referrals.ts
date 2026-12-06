import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { mysupabase } from "@/Supabase/SupabaseConfig";

export function clearReferralVisitorCookie(response: NextResponse): void {
  response.cookies.set("mkl_ref_visitor", "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export interface ActiveCreatorOffer {
  code: string;
  title: string;
  description?: string | null;
  discount_type: string;
  discount_value: number;
  minimum_order_amount: number;
  maximum_discount_amount: number | null;
  valid: boolean;
  reason?: string;
}

export interface ResolvedCreatorAttribution {
  referralLinkId: string;
  creatorId: string;
  referralCode: string;
  expiresAt: string;
  coupon: any | null;
  isCouponValid: boolean;
  invalidReason?: string;
}

export function hashVisitorToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

/**
 * Resolves the latest non-expired creator referral click from mkl_ref_visitor
 * and validates its linked audience_coupon_id (if any) on the server.
 */
export async function resolveActiveCreatorAttribution(
  visitorTokenOverride?: string,
  userId?: string | null
): Promise<ResolvedCreatorAttribution | null> {
  try {
    let visitorToken = visitorTokenOverride;
    if (!visitorToken) {
      try {
        const cookieStore = await cookies();
        visitorToken = cookieStore.get("mkl_ref_visitor")?.value;
      } catch {
        return null;
      }
    }

    if (!visitorToken) return null;

    const tokenHash = hashVisitorToken(visitorToken);
    const nowIso = new Date().toISOString();

    const { data: click, error: clickErr } = await mysupabase
      .from("creator_referral_clicks")
      .select("id, creator_id, referral_link_id, expires_at, clicked_at")
      .eq("visitor_token_hash", tokenHash)
      .gt("expires_at", nowIso)
      .order("clicked_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (clickErr || !click) return null;

    const { data: link, error: linkErr } = await mysupabase
      .from("creator_referral_links")
      .select("id, referral_code, is_active, audience_coupon_id, assignment_id")
      .eq("id", click.referral_link_id)
      .maybeSingle();

    if (linkErr || !link || !link.is_active) return null;

    // Verify creator is still approved/active (if creator was removed or suspended, stop attribution)
    const { data: creator } = await mysupabase
      .from("creators")
      .select("id, status")
      .eq("id", click.creator_id)
      .maybeSingle();

    if (!creator || (creator.status && String(creator.status).toLowerCase() !== "approved")) {
      return null;
    }

    if (link.assignment_id) {
      const { data: assignment } = await mysupabase
        .from("creator_product_assignments")
        .select("id, is_active")
        .eq("id", link.assignment_id)
        .maybeSingle();

      if (!assignment || assignment.is_active === false) {
        return null;
      }
    }

    let coupon: any = null;
    let isCouponValid = false;
    let invalidReason: string | undefined;

    if (link.audience_coupon_id) {
      const { data: couponRow } = await mysupabase
        .from("coupons")
        .select("*")
        .eq("coupon_id", link.audience_coupon_id)
        .maybeSingle();

      if (!couponRow) {
        invalidReason = "Creator offer is no longer available.";
      } else {
        coupon = couponRow;
        const now = new Date();
        const couponType = String(couponRow.coupon_type || "PUBLIC").toUpperCase();

        if (!couponRow.is_active) {
          invalidReason = "Creator offer is no longer active.";
        } else if (couponType !== "CREATOR") {
          invalidReason = "Creator offer is not eligible.";
        } else if (couponRow.starts_at && new Date(couponRow.starts_at) > now) {
          invalidReason = "Creator offer has not started yet.";
        } else if (couponRow.expires_at && new Date(couponRow.expires_at) < now) {
          invalidReason = "Creator offer has expired.";
        } else {
          isCouponValid = true;
        }

        if (isCouponValid && couponRow.usage_limit !== null && couponRow.usage_limit !== undefined) {
          const { count } = await mysupabase
            .from("orders")
            .select("*", { count: "exact", head: true })
            .eq("coupon_code", couponRow.code)
            .neq("payment_status", "FAILED");

          if (count !== null && count >= Number(couponRow.usage_limit)) {
            isCouponValid = false;
            invalidReason = "Creator offer usage limit reached.";
          }
        }

        if (isCouponValid && userId && couponRow.per_user_limit !== null && couponRow.per_user_limit !== undefined) {
          const { count: userCount } = await mysupabase
            .from("orders")
            .select("*", { count: "exact", head: true })
            .eq("user_id", userId)
            .eq("coupon_code", couponRow.code)
            .neq("payment_status", "FAILED");

          if (userCount !== null && userCount >= Number(couponRow.per_user_limit)) {
            isCouponValid = false;
            invalidReason = "You have already used this creator offer.";
          }
        }
      }
    }

    return {
      referralLinkId: link.id,
      creatorId: click.creator_id,
      referralCode: link.referral_code,
      expiresAt: click.expires_at,
      coupon,
      isCouponValid,
      invalidReason,
    };
  } catch (err) {
    console.error("[resolveActiveCreatorAttribution] Error:", err);
    return null;
  }
}

/**
 * Attributes a confirmed (PAID) order to a creator via the CMS internal endpoint.
 * Never throws so payment confirmation / webhook processing is never blocked.
 */
export async function triggerCreatorOrderAttribution(
  orderId: string,
  visitorTokenOverride?: string
): Promise<void> {
  try {
    const cmsUrl = process.env.CMS_API_BASE_URL?.replace(/\/$/, "");
    const internalSecret = process.env.CREATOR_ATTRIBUTION_SECRET;
    if (!cmsUrl || !internalSecret || !orderId) return;

    let visitorToken = visitorTokenOverride;
    if (!visitorToken) {
      try {
        const cookieStore = await cookies();
        visitorToken = cookieStore.get("mkl_ref_visitor")?.value;
      } catch {
        // cookies() is unavailable outside a request/cookie context (e.g. webhook without override)
      }
    }

    if (!visitorToken) return;

    const res = await fetch(`${cmsUrl}/api/referrals/attribute`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret": internalSecret,
        "x-visitor-token": visitorToken,
      },
      body: JSON.stringify({ order_id: orderId }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => null);
      console.error("[triggerCreatorOrderAttribution] CMS returned error:", {
        status: res.status,
        orderId,
        data,
      });
    }
  } catch (err) {
    console.error("[triggerCreatorOrderAttribution] Failed:", err);
  }
}
