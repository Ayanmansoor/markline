import { mysupabase } from "@/Supabase/SupabaseConfig";
import { computeCouponDiscount, isPromoActive } from "@/lib/pricing";

/**
 * Coupon rules for Razorpay Magic Checkout (get/apply promotions and finalize).
 * Same sources and order as /api/bulk-place-order: creator coupon, then public `coupons`,
 * then `discounts` rows of type COUPON. Adds the usage limits /api/validate-coupon checks.
 */

export type CouponFailureCode = "INVALID_PROMOTION" | "REQUIREMENT_NOT_MET" | "LOGIN_REQUIRED";

export type CouponResult =
  | { ok: true; code: string; amount: number; title: string; description: string }
  | { ok: false; failure_code: CouponFailureCode; reason: string };

const fail = (failure_code: CouponFailureCode, reason: string): CouponResult => ({ ok: false, failure_code, reason });

const sameCode = (a: unknown, b: unknown) =>
  String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/** Orders that count as a use of a coupon: anything except failed payments and unfinished Magic drafts. */
async function countUses(code: string, userId?: string | null): Promise<number | null> {
  let query = mysupabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("coupon_code", code)
    .neq("payment_status", "FAILED")
    .neq("payment_method", "MAGIC");
  if (userId) query = query.eq("user_id", userId);
  const { count, error } = await query;
  if (error) {
    console.error(`[Coupons] Could not count uses of ${code}:`, error);
    return null;
  }
  return count ?? 0;
}

function describe(coupon: any, fallback: string): { title: string; description: string } {
  const title = String(coupon?.title || coupon?.name || fallback).slice(0, 80);
  const description = String(coupon?.description || title).slice(0, 200);
  return { title, description };
}

/**
 * Checks one code for this customer and order subtotal (rupees, after product discounts).
 * `creatorCoupon` is the coupon of the creator whose referral link this customer used, if any.
 */
export async function evaluateCoupon({
  code,
  subtotal,
  userId,
  creatorCoupon,
}: {
  code: string;
  subtotal: number;
  userId?: string | null;
  creatorCoupon?: any | null;
}): Promise<CouponResult> {
  const cleanCode = String(code || "").trim();
  if (!cleanCode) return fail("INVALID_PROMOTION", "Please enter a coupon code.");
  const now = new Date();

  // 1. Creator coupon: only for the customer who came through that creator's link
  if (creatorCoupon && sameCode(creatorCoupon.code, cleanCode)) {
    const amount = computeCouponDiscount(subtotal, creatorCoupon);
    if (amount <= 0) return fail("REQUIREMENT_NOT_MET", "Your cart does not meet this coupon's conditions.");
    return { ok: true, code: String(creatorCoupon.code), amount, ...describe(creatorCoupon, "Creator offer") };
  }

  // 2. Public coupons
  const { data: coupon } = await mysupabase
    .from("coupons")
    .select("*")
    .ilike("code", cleanCode)
    .maybeSingle();

  if (coupon) {
    if (String(coupon.coupon_type || "PUBLIC").toUpperCase() === "CREATOR") {
      return fail("INVALID_PROMOTION", "This coupon is available through a creator referral link.");
    }
    if (!coupon.is_active) return fail("INVALID_PROMOTION", "This coupon is not active.");
    if (coupon.starts_at && new Date(coupon.starts_at) > now) return fail("INVALID_PROMOTION", "This coupon is not active yet.");
    if (coupon.expires_at && new Date(coupon.expires_at) < now) return fail("INVALID_PROMOTION", "This coupon has expired.");
    if (coupon.minimum_order_amount && subtotal < Number(coupon.minimum_order_amount)) {
      return fail("REQUIREMENT_NOT_MET", `Add items worth ₹${coupon.minimum_order_amount} or more to use this coupon.`);
    }
    if (coupon.usage_limit !== null && coupon.usage_limit !== undefined) {
      const used = await countUses(coupon.code);
      if (used !== null && used >= Number(coupon.usage_limit)) return fail("INVALID_PROMOTION", "This coupon has been fully used.");
    }
    if (coupon.per_user_limit !== null && coupon.per_user_limit !== undefined && userId) {
      const used = await countUses(coupon.code, userId);
      if (used !== null && used >= Number(coupon.per_user_limit)) return fail("INVALID_PROMOTION", "You have already used this coupon.");
    }
    const amount = computeCouponDiscount(subtotal, coupon);
    if (amount <= 0) return fail("REQUIREMENT_NOT_MET", "Your cart does not meet this coupon's conditions.");
    return { ok: true, code: String(coupon.code), amount, ...describe(coupon, String(coupon.code)) };
  }

  // 3. Coupons kept in the discounts table
  const { data: discount } = await mysupabase
    .from("discounts")
    .select("*")
    .ilike("code", cleanCode)
    .maybeSingle();

  if (
    discount &&
    isPromoActive(discount) &&
    (!discount.discount_type || String(discount.discount_type).toUpperCase() === "COUPON")
  ) {
    if (discount.isMinimumRequirement && discount.purchase_amount && subtotal < Number(discount.purchase_amount)) {
      return fail("REQUIREMENT_NOT_MET", `Add items worth ₹${discount.purchase_amount} or more to use this coupon.`);
    }
    if (discount.limit_per_customer && userId) {
      const used = await countUses(discount.code, userId);
      if (used !== null && used >= Number(discount.limit_per_customer)) return fail("INVALID_PROMOTION", "You have already used this coupon.");
    }
    const amount = computeCouponDiscount(subtotal, {
      code: discount.code,
      discount_value: discount.discount_persent,
      discount_type: discount.inPercent !== false ? "PERCENTAGE" : "FLAT",
      minimum_order_amount: discount.isMinimumRequirement ? discount.purchase_amount : 0,
    });
    if (amount <= 0) return fail("REQUIREMENT_NOT_MET", "Your cart does not meet this coupon's conditions.");
    return { ok: true, code: String(discount.code), amount, ...describe(discount, String(discount.code)) };
  }

  return fail("INVALID_PROMOTION", "This coupon code is not valid.");
}

/** Coupons to show in the popup: the creator coupon, then active public coupons this order qualifies for. */
export async function listCouponsFor({
  subtotal,
  userId,
  creatorCoupon,
}: {
  subtotal: number;
  userId?: string | null;
  creatorCoupon?: any | null;
}): Promise<{ code: string; summary: string; description: string }[]> {
  const out: { code: string; summary: string; description: string }[] = [];
  const seen = new Set<string>();

  if (creatorCoupon?.code) {
    const result = await evaluateCoupon({ code: creatorCoupon.code, subtotal, userId, creatorCoupon });
    if (result.ok) {
      out.push({ code: result.code, summary: result.title, description: result.description });
      seen.add(result.code.toLowerCase());
    }
  }

  const { data: coupons, error } = await mysupabase
    .from("coupons")
    .select("code")
    .eq("is_active", true)
    .limit(50);
  if (error) {
    console.error("[Coupons] Could not list coupons:", error);
    return out;
  }

  for (const row of coupons || []) {
    if (!row?.code || seen.has(String(row.code).toLowerCase())) continue;
    const result = await evaluateCoupon({ code: row.code, subtotal, userId });
    if (result.ok) {
      out.push({ code: result.code, summary: result.title, description: result.description });
      seen.add(result.code.toLowerCase());
    }
    if (out.length >= 10) break;
  }
  return out;
}
