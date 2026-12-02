# Markline Unified Discount System Plan

## 1. Current State (Inspected from Codebase)
- **Existing Tables & Queries:**
  - `public.coupons`: Queried by [app/api/validate-coupon/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/validate-coupon/route.ts), [app/api/bulk-place-order/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/bulk-place-order/route.ts), and [app/api/place-my-order/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/place-my-order/route.ts).
  - `public.discounts`: Joined via `product_variants.discount_key` (`discounts:discount_key (*)`) in [SupabaseApi.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/Supabase/SupabaseApi.ts) and evaluated by `calculateVariantPrice()` in [lib/pricing.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/lib/pricing.ts).
- **Current Gaps:**
  - `isPromoActive()` in `lib/pricing.ts` only checks `discount_start`/`discount_end`; it does not check `is_active`, `discount_type`, `show_on_product_card`, `payment_method`, `purchase_amount`, `quantity`, or `limit_per_customer`.
  - No `ONLINE_PAYMENT` discount support exists yet.
  - `validate-coupon` only queries `public.coupons` (not `public.discounts` where `discount_type = 'COUPON'`).

---

## 2. Discount Types & Stacking Policy

### A. `PROMOTIONAL` (Product / Variant Level)
- Applied automatically at the product/variant level (via `product_variants.discount_key` or active promotional rules).
- Reduces the displayed selling price (`finalPrice`) from `retailPrice`.
- Respects `is_active !== false` and `discount_start`..`discount_end`.

### B. `COUPON` (Code-Based)
- Preserves all existing `public.coupons` behavior.
- Also supports `public.discounts` rows where `discount_type = 'COUPON'` (if not found in `public.coupons`), validating `is_active`, `discount_start`/`discount_end`, `isMinimumRequirement` + `purchase_amount`, `quantity`, and `limit_per_customer` (via `orders` count).
- Applied **after** product-level `PROMOTIONAL` discounts.

### C. `ONLINE_PAYMENT` (Payment-Method Based)
- Automatically applied when the customer chooses **Pay Online** (`Razorpay` / `ONLINE`).
- **Never** applied when the customer chooses **Cash on Delivery** (`COD` / `CASH`).
- **Never** applied to shipping charges or tax.
- **Stacking Policy (Safe Default):**
  - Calculated on `netAfterCoupon = Math.max(0, subtotal - couponDiscount)` (so it does not double-discount the coupon amount, and total discount never exceeds `subtotal`).
  - If multiple `ONLINE_PAYMENT` discounts are active, only the single best eligible discount (highest rupee savings) is applied—no stacking multiple online-payment offers.

### Calculation Order
1. `Product Subtotal` (sum of `finalPrice * qty` after `PROMOTIONAL` discounts)
2. `- Coupon Discount`
3. `- Online Payment Discount` (only if `payment_method === 'Razorpay'`, applied on `subtotal - couponDiscount`)
4. `+ Tax` (from `public.configuration` when `tax_enabled === true`, applied on `netAfterDiscounts`)
5. `+ Shipping` (from `public.configuration` when `shipping_enabled === true` and `netAfterDiscounts < free_delivery_min_amount`)
6. `= Grand Total`

---

## 3. UI Design (Minimal, Non-AI, Native to Markline)

1. **Product Card ([ProductCard.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Common/ProductCard.tsx)):**
   - Keep the existing image, swatches, title, and `₹price (X% OFF)` row untouched.
   - When an active `ONLINE_PAYMENT` discount has `show_on_product_card === true`, render one clean, understated line directly beneath the price:
     - `Extra 5% off on online payment` (`text-[11px] font-semibold text-[#006663]`)
   - Never show `COUPON`-only, expired, or inactive discounts on product cards.

2. **Product Detail Page ([ProductAbout.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Product/ProductAbout.tsx)):**
   - Show the same clean line (`Extra X% off on online payment`) below the retail price when an active `ONLINE_PAYMENT` discount applies.
   - Update the existing Price Breakdown `Dialog` (`!` icon) to show Online Payment Discount (for Pay Online vs. COD).

3. **Cart & Checkout ([CartSection.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Common/CartSection.tsx), [Checkout.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Common/Checkout.tsx), [CheckoutAddressSelect.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Common/CheckoutAddressSelect.tsx), [SelectAddress.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Common/SelectAddress.tsx)):**
   - Display a clean breakdown:
     - `Product Subtotal`
     - `Coupon Discount` (`-₹...`)
     - `Online Payment Discount (X%)` (`-₹...`, shown when Online Payment is active/selected; omitted when COD is selected)
     - `Tax` & `Shipping Charge`
     - `Total Payable`
   - Recalculates live on quantity change, coupon apply/remove, or switching between **Pay Online** and **Cash on Delivery**.

---

## 4. Architecture & Caching

1. **Global Active Discounts Fetch + Cache:**
   - Add `getActiveDiscounts()` in [SupabaseApi.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/Supabase/SupabaseApi.ts) querying `public.discounts` (safely handling optional new columns).
   - Fetch in [app/layout.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/app/layout.tsx) `Promise.all` and expose via `useDiscounts()` (cached with React Query, `refetchOnWindowFocus: false`) so `ProductCard`, `ProductAbout`, and `Checkout` make **0 extra client requests**.
2. **Authoritative Backend Validation:**
   - [app/api/validate-coupon/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/validate-coupon/route.ts): Validates `public.coupons` first, then `public.discounts` (`discount_type = 'COUPON'`).
   - [app/api/bulk-place-order/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/bulk-place-order/route.ts) & [app/api/place-my-order/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/place-my-order/route.ts):
     - Re-fetch variant prices, coupons/discounts, active `ONLINE_PAYMENT` discounts, and `configuration` from Supabase.
     - Determine `payment_method` (`Razorpay` vs `COD`).
     - Apply `ONLINE_PAYMENT` discount **only** for `Razorpay` (`ONLINE`).
     - Store `subtotal`, `discount_amount` (combined product + coupon + online payment discount), `shipping_charge`, `tax_amount`, and `grand_total` in `public.orders`.
   - [app/api/create-order/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/create-order/route.ts): Already reads `dbOrder.grand_total` from Supabase and converts to paise, ensuring Razorpay always charges the exact server-validated total.

---

## 5. Implementation Phases
1. **Phase 1 — Pricing Engine & Data Layer:** Extend `lib/pricing.ts`, add `getActiveDiscounts()` in `SupabaseApi.ts`, and wire React Query context/hydration.
2. **Phase 2 — Product Card & Detail UI:** Update `ProductCard.tsx` and `ProductAbout.tsx` for `show_on_product_card` and `ONLINE_PAYMENT` display.
3. **Phase 3 — Cart, Checkout & Backend APIs:** Update `Checkout.tsx`, `CartSection.tsx`, `CheckoutAddressSelect.tsx`, `SelectAddress.tsx`, `validate-coupon`, `bulk-place-order`, and `place-my-order`.

