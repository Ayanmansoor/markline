# Markline Creator Referral & Audience Coupon Integration Plan

## 1. Existing Architecture Inspected

### Referral Tracking (Already Implemented)
- **Client Listener:** [components/Common/ReferralTracker.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Common/ReferralTracker.tsx) (mounted in [app/layout.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/app/layout.tsx)) detects `?rt=<token>` and calls `/api/referrals/track`.
- **Track Proxy:** [app/api/referrals/track/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/referrals/track/route.ts) forwards `{ rt, landing_url, user_id }` to `${CMS_API_BASE_URL}/api/referrals/track` and sets the `HttpOnly` `mkl_ref_visitor` cookie on `shopmarkline.in`.
- **Order Attribution:** [lib/referrals.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/lib/referrals.ts) (`triggerCreatorOrderAttribution`) is called after Razorpay payment confirmation ([update-order](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/update-order/route.tsx), [bulk-update-orders](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/bulk-update-orders/route.ts), [razorpay-webhook](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/razorpay-webhook/route.ts)) and on COD creation ([bulk-place-order](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/bulk-place-order/route.ts), [place-my-order](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/place-my-order/route.ts)).

### Coupons, Discounts & Pricing (Already Implemented)
- **Coupon Validation:** [app/api/validate-coupon/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/validate-coupon/route.ts) validates `public.coupons` (and falls back to `public.discounts` where `discount_type = 'COUPON'`).
- **Pricing Engine:** [lib/pricing.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/lib/pricing.ts) centralizes `PROMOTIONAL`, `COUPON`, `ONLINE_PAYMENT` (`getBestOnlinePaymentDiscount`), `tax`, and `shipping` (`calculateShippingAndTax`).
- **Order Creation:** [bulk-place-order/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/bulk-place-order/route.ts) and [place-my-order/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/place-my-order/route.ts) recalculate all prices server-side and insert into `public.orders`.

---

## 2. Gaps to Bridge
1. **Short-Link Route (`/r/[code]`):** Currently only `?rt=<token>` is handled; `/r/[code]` does not exist yet.
2. **Reading Attributed Audience Coupon:** Storefront does not yet resolve `mkl_ref_visitor` → latest non-expired `creator_referral_clicks` → `creator_referral_links.audience_coupon_id` → `public.coupons`.
3. **`PUBLIC` vs `CREATOR` Coupon Separation:** `/api/validate-coupon` does not yet reject `coupon_type = 'CREATOR'` when entered manually.
4. **Auto-Applied Creator Coupon in Cart, Checkout & Order APIs:** `CartSection`, `Checkout`, `CheckoutAddressSelect`, `SelectAddress`, `bulk-place-order`, and `place-my-order` do not yet auto-apply the creator's `audience_coupon_id` or snapshot `coupon_id` / `creator_referral_link_id` on `public.orders`.

---

## 3. Implementation Plan (Phased)

### Phase 1: Schema Verification & Minimal Migrations
Before writing SQL migrations, verify in Supabase whether:
- `public.coupons.coupon_type` (`TEXT NOT NULL DEFAULT 'PUBLIC' CHECK (coupon_type IN ('PUBLIC', 'CREATOR'))`) exists.
- `public.creator_referral_links.audience_coupon_id` exists.
- `public.orders` has `coupon_id UUID NULL` and `creator_referral_link_id UUID NULL` (add only if missing, with `ON DELETE SET NULL` foreign keys).

### Phase 2: Referral Entry & Attribution Resolution
1. **Preserve `?rt=<token>`** in `ReferralTracker.tsx` + `/api/referrals/track`.
2. **Add `/r/[code]` (`app/r/[code]/route.ts`):**
   - Look up `creator_referral_links` by `referral_code` (`is_active = true`) + assignment.
   - Generate/reuse `mkl_ref_visitor` cookie (`HttpOnly`, `SameSite=Lax`, `maxAge = attribution_days * 86400`).
   - Insert click row in `creator_referral_clicks` with `SHA-256(mkl_ref_visitor)` and `expires_at = now + attribution_days`.
   - Redirect to `destination_url` (or `/` if invalid/inactive—never overwrite an existing valid attribution with an invalid link).
3. **Server Attribution Resolver (`resolveActiveCreatorAttribution()` in `lib/referrals.ts`):**
   - Reads `mkl_ref_visitor` cookie, hashes with `SHA-256`, queries latest non-expired `creator_referral_clicks` (`expires_at > now()`, ordered by `clicked_at desc`, `limit 1`) where `creator_referral_links.is_active = true`.
   - If `audience_coupon_id` is present, fetches and validates the `CREATOR` coupon (`coupon_type = 'CREATOR'`, `is_active = true`, `starts_at`/`expires_at`, `usage_limit`, `per_user_limit`).
   - **API Endpoint `GET /api/referrals/active-offer`:** Returns non-sensitive display metadata for the active creator offer (or `{ hasAttribution: false }`) so client components can display the badge/discount without exposing internal IDs.

### Phase 3: Coupon Separation & Backend Validation
1. **Update [app/api/validate-coupon/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/validate-coupon/route.ts):**
   - If `coupon.coupon_type === 'CREATOR'`, reject manual entry with:
     `{ valid: false, message: "This coupon is available through a creator referral link." }`
   - Preserve all existing `PUBLIC` coupon checks.
2. **Extend [lib/pricing.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/lib/pricing.ts):**
   - Support structured discount breakdown (`creatorDiscount`, `publicCouponDiscount`, `onlinePaymentDiscount`).
   - **Stacking Policy:**
     - **Creator Coupon vs Public Coupon:** Mutually exclusive (1 coupon per order; creator coupon takes precedence when valid, or public coupon cannot stack on top of creator coupon).
     - **Creator Coupon + Online Payment Discount:** Applied sequentially in the existing order:
       1. `Product Subtotal` (after `PROMOTIONAL`)
       2. `- Creator Coupon` (or `Public Coupon`)
       3. `- Online Payment Discount` (applied on `subtotal - couponDiscount`, **only** when `payment_method === 'Razorpay'`)
       4. `+ Tax` & `+ Shipping`

### Phase 4: Cart, Checkout & Product Detail UI
- **Product Detail ([ProductAbout.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Product/ProductAbout.tsx)):** When `activeOffer` is valid, show a subtle note (`Extra X% off with this creator offer`) — never shown to non-referred visitors.
- **Cart & Checkout ([CartSection.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Common/CartSection.tsx), [Checkout.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Common/Checkout.tsx), [CheckoutAddressSelect.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Common/CheckoutAddressSelect.tsx), [SelectAddress.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Common/SelectAddress.tsx)):**
  - Auto-apply the creator audience offer (`Creator Audience Offer · CODE · Automatically Applied`) and show `Creator Discount (-₹X)`.
  - Recalculate live on quantity, item, coupon, shipping, or payment-method (`Razorpay` vs `COD`) changes.
  - If the creator coupon expires or minimum order is not met, show a non-blocking message without blocking checkout.

### Phase 5: Order Creation, Razorpay & COD Snapshot
- **Update [bulk-place-order/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/bulk-place-order/route.ts) & [place-my-order/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/place-my-order/route.ts):**
  - Resolve `resolveActiveCreatorAttribution()` server-side from `mkl_ref_visitor`.
  - Validate the `CREATOR` coupon server-side (and reject any manually submitted `CREATOR` coupon code if no valid attribution matches it).
  - Compute authoritative `subtotal`, `discount_amount`, `shipping_charge`, `tax_amount`, `grand_total` using integer/rounded INR arithmetic.
  - Snapshot `coupon_code`, `coupon_id`, and `creator_referral_link_id` on `public.orders`.
  - Razorpay `/api/create-order` reads `orders.grand_total`, guaranteeing exact paise match; COD skips Razorpay and keeps `creator_referral_link_id` + attribution intact.

---

## 4. Questions / Confirmations Before Coding
1. **Supabase Schema:** Have `coupons.coupon_type`, `creator_referral_links.audience_coupon_id`, and `orders.coupon_id` / `orders.creator_referral_link_id` already been added in your Supabase database, or should I provide the exact SQL migration?
2. **Stacking Rule:** Confirm whether `Online Payment Discount (5%)` should be calculated **after** the Creator Coupon (e.g. `₹1,500 - ₹150 = ₹1,350`, then 5% = `₹68`), and whether Creator Coupon + Public Coupon should be mutually exclusive (1 coupon per order).

