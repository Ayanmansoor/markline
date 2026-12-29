import { NextRequest, NextResponse } from "next/server";
import { evaluateCoupon } from "@/lib/coupons";
import { creatorCouponForDraft, hasMagicSecret, isMagicCheckoutEnabled, loadMagicDraft, readMagicBody } from "@/lib/magicCheckout";

/**
 * Razorpay Magic Checkout "URL for apply promotions".
 * Public (Razorpay calls it). Checks one coupon code against the Magic draft order and
 * returns the discount in paise. The finalize step checks the same code again before an
 * order is confirmed, so a wrong answer here can never change what is charged.
 */
const failure = (failure_code: string, failure_reason: string, status = 200) =>
  NextResponse.json({ failure_code, failure_reason }, { status });

async function handle(req: NextRequest) {
  try {
    if (!isMagicCheckoutEnabled()) return failure("INVALID_PROMOTION", "Promotions are not available.");
    if (!hasMagicSecret(req, process.env.RAZORPAY_MAGIC_APPLY_PROMO_SECRET, "apply-promotion")) {
      return failure("INVALID_PROMOTION", "Not allowed.", 401);
    }

    const body = await readMagicBody(req);
    const draft = await loadMagicDraft(body);
    if (!draft) return failure("INVALID_PROMOTION", "This order cannot take a coupon.");

    const code = String(body.code ?? body.promo_code ?? "").trim();
    const result = await evaluateCoupon({
      code,
      subtotal: draft.subtotal,
      userId: draft.user_id,
      creatorCoupon: await creatorCouponForDraft(draft),
    });

    if (!result.ok) return failure(result.failure_code, result.reason);

    return NextResponse.json(
      {
        promotion: {
          reference_id: result.code,
          type: "coupon",
          code: result.code,
          value: Math.round(result.amount * 100),
          value_type: "fixed_amount",
          description: result.description,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[Magic] apply-promotion failed:", error);
    return failure("INVALID_PROMOTION", "Could not check this coupon. Please try again.");
  }
}

export const GET = handle;
export const POST = handle;
