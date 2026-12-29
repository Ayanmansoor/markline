import crypto from "crypto";
import type { NextRequest } from "next/server";
import { mysupabase } from "@/Supabase/SupabaseConfig";

/**
 * Razorpay Magic Checkout: shared settings and helpers.
 * Plan: docs/plans/razorpay-magic-checkout.md
 */

/** Server switch. Magic routes refuse to run unless this is "true". */
export function isMagicCheckoutEnabled(): boolean {
  return process.env.MAGIC_CHECKOUT_ENABLED === "true";
}

/** payment_method of a Magic order until it is finalized (then COD or Razorpay). */
export const MAGIC_PAYMENT_METHOD = "MAGIC";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Receipt we write on the Razorpay order. Razorpay sends it back as `order_id` to our URLs.
 * Order ids are UUIDs (36 characters) and a Razorpay receipt holds at most 40, so the UUID is
 * written without its dashes: rcpt_ + 32 hex characters.
 */
export function toReceipt(orderId: string | number): string {
  const id = String(orderId).trim();
  if (UUID_RE.test(id)) return `rcpt_${id.replace(/-/g, "").toLowerCase()}`;
  return `rcpt_${id.slice(0, 30)}`;
}

/** Our order id from a receipt, or null when the value is not one of our receipts. */
export function orderIdFromReceipt(receipt: unknown): string | null {
  const value = String(receipt ?? "").trim();
  const hex = /^rcpt_([0-9a-f]{32})$/i.exec(value);
  if (hex) {
    const h = hex[1].toLowerCase();
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  const full = /^rcpt_([0-9a-f-]{36})$/i.exec(value);
  if (full && UUID_RE.test(full[1])) return full[1].toLowerCase();
  const digits = /^rcpt_(\d{1,30})$/.exec(value);
  return digits ? digits[1] : null;
}

/** Rupees to paise for one unit price; 0 or more. */
export function unitPaise(rupees: unknown): number {
  const paise = Math.round(Number(rupees) * 100);
  return Number.isSafeInteger(paise) && paise > 0 ? paise : 0;
}

// ---------------------------------------------------------------------------------
// Requests from Razorpay to our public Magic URLs (get/apply promotions, abandoned)
// ---------------------------------------------------------------------------------

/**
 * Reads the JSON body Razorpay sends. The docs show GET with a JSON body, so GET bodies,
 * POST bodies and query parameters are all accepted.
 */
export async function readMagicBody(req: NextRequest): Promise<Record<string, any>> {
  let body: Record<string, any> = {};
  try {
    const text = await req.text();
    if (text) body = JSON.parse(text);
  } catch {
    body = {};
  }
  req.nextUrl.searchParams.forEach((value, key) => {
    if (body[key] === undefined) body[key] = value;
  });
  return body;
}

const safeEqual = (a: string, b: string) => {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
};

/**
 * True when the request carries the secret set in the Razorpay Dashboard.
 * Razorpay does not document which header it uses, so any header whose value is the secret
 * (or "Bearer <secret>") is accepted. When it fails, only header NAMES are logged, never values,
 * so the first Test Mode call shows where the secret arrives.
 * With no secret configured the request is allowed (Dashboard toggle off).
 */
export function hasMagicSecret(req: NextRequest, secret: string | undefined, label: string): boolean {
  if (!secret) return true;
  let found = false;
  req.headers.forEach((value) => {
    const v = value.trim();
    if (safeEqual(v, secret) || safeEqual(v, `Bearer ${secret}`)) found = true;
  });
  if (!found) {
    const names: string[] = [];
    req.headers.forEach((_v, name) => names.push(name));
    console.warn(`[Magic] ${label}: secret not found. Header names: ${names.join(", ")}`);
  }
  return found;
}

export interface MagicDraft {
  id: string | number;
  user_id: string | null;
  subtotal: number;
  razorpay_order_id: string | null;
  checkout_details: Record<string, any> | null;
}

/**
 * The Magic draft order a Razorpay request is about, or null.
 * `order_id` in Razorpay's request is our receipt (see toReceipt). The draft must still be an
 * unfinished Magic order, and when Razorpay sends its own order id it must match ours.
 */
export async function loadMagicDraft(body: Record<string, any>): Promise<MagicDraft | null> {
  const orderId = orderIdFromReceipt(body.order_id ?? body.receipt);
  const sentRzpId = String(body.razorpay_order_id ?? "").trim();
  if (!orderId && !sentRzpId) return null;

  // By our receipt; otherwise (older drafts had a cut-off receipt) by Razorpay's own order id
  const columns = "id, user_id, subtotal, razorpay_order_id, payment_status, payment_method, checkout_details";
  const rzpFull = sentRzpId.startsWith("order_") ? sentRzpId : `order_${sentRzpId}`;
  const query = orderId
    ? mysupabase.from("orders").select(columns).eq("id", orderId)
    : mysupabase.from("orders").select(columns).in("razorpay_order_id", [sentRzpId, rzpFull]);
  const { data, error } = await query.maybeSingle();
  if (error) {
    console.error(`[Magic] Could not read draft ${orderId ?? sentRzpId}:`, error);
    return null;
  }
  if (!data || data.payment_method !== MAGIC_PAYMENT_METHOD || !["PENDING", "FAILED"].includes(String(data.payment_status).toUpperCase())) {
    return null;
  }

  if (sentRzpId && data.razorpay_order_id) {
    const ours = String(data.razorpay_order_id);
    if (ours !== sentRzpId && ours !== `order_${sentRzpId}`) return null;
  }

  return {
    id: data.id,
    user_id: data.user_id,
    subtotal: Number(data.subtotal || 0),
    razorpay_order_id: data.razorpay_order_id,
    checkout_details: data.checkout_details,
  };
}

/** The creator coupon this draft's customer is entitled to (came through a referral link), or null. */
export async function creatorCouponForDraft(draft: MagicDraft): Promise<any | null> {
  const token = draft.checkout_details?.visitor_token;
  if (!token) return null;
  const { resolveActiveCreatorAttribution } = await import("@/lib/referrals");
  const attribution = await resolveActiveCreatorAttribution(String(token), draft.user_id);
  return attribution?.isCouponValid && attribution.coupon ? attribution.coupon : null;
}
