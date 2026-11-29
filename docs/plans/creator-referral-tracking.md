# Creator Referral Click Tracking & Order Attribution Plan

## Outcome
Integrate the CMS encrypted referral system (`?rt=<token>`) on the `shopmarkline.in` storefront in **two independent phases**:
1. **Phase 1 — Click Tracking:** Capture `?rt=` on any storefront landing page, proxy it through `shopmarkline.in`, and persist the first-party `HttpOnly` `mkl_ref_visitor` cookie while recording the click in `public.creator_referral_clicks`.
2. **Phase 2 — Order Attribution:** Read `mkl_ref_visitor` on the storefront server during order creation and notify the CMS to attribute the order in `public.creator_order_attributions` and create a pending `creator_commissions` row.

Phase 1 can be deployed and verified end-to-end before Phase 2 is implemented.

---

## Environment Variables
| Variable | Phase | Notes |
|---|---|---|
| `CMS_API_BASE_URL` | Phase 1 & 2 | Already referenced in [app/api/user/order/cancel/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/user/order/cancel/route.ts#L8). Ensure `.env` / hosting env sets `https://cms.shopmarkline.in` in production (and local CMS URL in dev). |
| `CREATOR_ATTRIBUTION_SECRET` | Phase 2 | Must match `CREATOR_ATTRIBUTION_SECRET` (or `AUTH_SECRET`) configured on the CMS. Server-only (never `NEXT_PUBLIC_`). |

---

## Phase 1: Click Tracking (`?rt=` Listener + Storefront Proxy)

### Approach
Keep `mkl_ref_visitor` as a first-party `HttpOnly` cookie on `shopmarkline.in` by proxying `/api/referrals/track` through the storefront Next.js server, and mount a lightweight client listener in the root layout.

### Files
1. **Create [app/api/referrals/track/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/referrals/track/route.ts)**
   - Export `POST(request: Request)`.
   - Read `process.env.CMS_API_BASE_URL`; return `500` JSON `{ success: false, error: 'CMS_API_BASE_URL not set' }` if missing.
   - Parse `{ rt, landing_url }` from `request.json()`.
   - Forward `cookie` header (so an existing `mkl_ref_visitor` is reused rather than regenerated) to `POST ${cmsUrl}/api/referrals/track` with `{ rt, landing_url }`.
   - Copy the `set-cookie` header from the CMS response onto the `NextResponse` so `mkl_ref_visitor` is set on `shopmarkline.in`.
   - Return the CMS JSON payload and status code; catch unexpected errors and return `500`.

2. **Create [components/Common/ReferralTracker.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Common/ReferralTracker.tsx)**
   - `'use client'` component using `useSearchParams()` from `next/navigation` and a `useRef<string | null>(null)` to avoid duplicate calls for the same `rt` token on re-renders.
   - When `rt` is present and differs from `trackedTokenRef.current`, update the ref and call:
     ```ts
     fetch('/api/referrals/track', {
       method: 'POST',
       credentials: 'include',
       headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({ rt, landing_url: window.location.href }),
     }).catch(() => {});
     ```
   - Never decrypt `rt` on the client; treat it as opaque. Render `null`.

3. **Edit [app/layout.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/app/layout.tsx)**
   - Import `Suspense` from `react` and `ReferralTracker` from `@/components/Common/ReferralTracker`.
   - Mount `<Suspense fallback={null}><ReferralTracker /></Suspense>` inside `<body>` (alongside `<FcmNotificationHandler />` / `<OrderConfirmed />`).

### Phase 1 Verification
- **Typecheck / Build:** Run `npm run build` (or `npx next typegen && npx tsc --noEmit`) to confirm `useSearchParams()` is properly wrapped in `<Suspense>` with no static-prerender errors.
- **Happy Path:** Open `https://shopmarkline.in/product/<slug>?rt=<valid_token>` (or localhost equivalent).
  - Network tab shows `POST /api/referrals/track` returning `201` with `{ success: true, attribution_days: ... }`.
  - Application -> Cookies shows `mkl_ref_visitor` (`HttpOnly`) set on the storefront domain.
  - Database `public.creator_referral_clicks` contains a new row with `visitor_token_hash = SHA-256(mkl_ref_visitor)` and `landing_url`.
- **Re-visit / Existing Cookie:** Reload or visit another `?rt=` link; confirm `cookie` header is forwarded and the existing `mkl_ref_visitor` is reused.
- **Failure Isolation:** Temporarily unset `CMS_API_BASE_URL` or pass an invalid `rt`; confirm `/api/referrals/track` returns `500`/`4xx` without breaking page rendering or console UX.

---

## Phase 2: Order Attribution (`creator_order_attributions` at Checkout)

### Approach
After Phase 1 is verified, add a server-side helper that reads `mkl_ref_visitor` and calls `POST ${CMS_API_BASE_URL}/api/referrals/attribute` with `x-internal-secret` and `x-visitor-token` right after an order is created.

### Files
1. **Create [lib/referrals.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/lib/referrals.ts)**
   - Export `async function triggerCreatorOrderAttribution(orderId: string): Promise<void>`.
   - Read `CMS_API_BASE_URL` and `CREATOR_ATTRIBUTION_SECRET`; return early if either or `orderId` is missing.
   - Read `mkl_ref_visitor` via `await cookies()` from `next/headers`; return early if absent.
   - `fetch(`${cmsUrl}/api/referrals/attribute`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-internal-secret': internalSecret, 'x-visitor-token': visitorToken }, body: JSON.stringify({ order_id: orderId }) })`.
   - Wrap in `try/catch` so attribution errors never fail checkout.

2. **Edit [app/api/place-my-order/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/place-my-order/route.ts)**
   - After `order_items` insertion succeeds (around line 201, before returning `200`), call:
     ```ts
     await triggerCreatorOrderAttribution(createdOrder.id);
     ```

3. **Edit [app/api/bulk-place-order/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/bulk-place-order/route.ts)**
   - After `order_items` insertion succeeds (around line 168, before returning `200`), call:
     ```ts
     await triggerCreatorOrderAttribution(createdOrder.id);
     ```

### Decision: Attribution Timing (Order Creation vs. Payment Confirmation)
- **Recommended (Default):** Call `triggerCreatorOrderAttribution(createdOrder.id)` in `place-my-order` and `bulk-place-order` right after `orders` + `order_items` are inserted. Both routes run synchronously on the user's request (so `mkl_ref_visitor` cookie is available), and `unique_creator_attribution_per_order` prevents duplicates.
- **Alternative (Paid-Only):** If `PENDING` (abandoned Razorpay) orders must not be attributed until `PAID`, we would instead store `mkl_ref_visitor` in Razorpay `notes` inside [app/api/create-order/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/create-order/route.ts) and trigger attribution in [app/api/update-order/route.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/update-order/route.tsx), [app/api/bulk-update-orders/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/bulk-update-orders/route.ts), and [app/api/razorpay-webhook/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/razorpay-webhook/route.ts).

### Phase 2 Verification
- **Single & Bulk Order Attribution:**
  1. Visit storefront with `?rt=<valid_token>` (confirm `mkl_ref_visitor` is set from Phase 1).
  2. Place a test order (non-creator user account) via single-product checkout (`/api/place-my-order`) and cart checkout (`/api/bulk-place-order`).
  3. Confirm CMS `/api/referrals/attribute` returns `{ success: true, attributed: true, attributionId, commissionId }`.
  4. Confirm a row exists in `public.creator_order_attributions` (`order_id`, `creator_id`, `referral_link_id`) and a pending row exists in `public.creator_commissions`.
- **Guardrails:**
  - **Self-referral:** Place an order logged in as the creator's own `user_id`; confirm attribution is rejected without failing checkout.
  - **No cookie:** Place an order without `mkl_ref_visitor`; confirm checkout succeeds normally and no attribution request is sent.
  - **CMS unreachable / invalid secret:** Confirm checkout still returns `200` and creates the order.

---

## Boundaries
- No CMS-side changes are included (CMS `/api/referrals/track` and `/api/referrals/attribute` already exist).
- No client-side decryption or parsing of `rt` is performed.

