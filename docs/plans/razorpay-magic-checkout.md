# Razorpay Magic Checkout Migration Plan

Status: **built, not yet tested with Razorpay** (2026-12-25). Steps 1, 3, 5, 6, 7 and 8 are in code behind the switches; step 2 needs no code; the database change has been run by the owner. Next: Test Mode testing on a preview deployment (step 9).

Environment variables: `MAGIC_CHECKOUT_ENABLED`, `NEXT_PUBLIC_MAGIC_CHECKOUT` (both `true` to switch on), `RAZORPAY_MAGIC_GET_PROMO_SECRET`, `RAZORPAY_MAGIC_APPLY_PROMO_SECRET`, `RAZORPAY_MAGIC_ABANDONED_TOKEN`, plus the existing Razorpay keys and `RAZORPAY_WEBHOOK_SECRET`.

Written 2026-12-24.
Source: Razorpay doc "Integrate Magic Checkout on Website" (pasted by the owner on 2026-12-24) and the current checkout code in this repository.

---

## 1. Outcome

**Problem.** The site uses Razorpay Standard Checkout. The customer must log in, choose a saved address on our site, apply a coupon on our site and choose online or cash on delivery (COD) on our site. Razorpay only collects the money. Magic Checkout does the address, coupon, shipping fee and COD choice inside Razorpay's popup, with phone OTP and addresses saved across Razorpay stores, which usually gives more completed orders.

**Intended behaviour.** When the customer clicks Checkout, the Magic Checkout popup opens. It shows the cart, offers our coupons, shows the shipping and COD fee for the chosen address, and takes payment or places a COD order. Our database ends with a complete order (items, address, coupon, fees, payment state), and stock, emails, creator attribution and Shiprocket work as they do now.

**Acceptance criteria**

| # | Criterion | Done means |
|---|---|---|
| A1 | A prepaid Magic order is marked `PAID` with the address, coupon, shipping fee and total that Razorpay charged | Tested in Razorpay Test Mode |
| A2 | A COD Magic order is saved as `CASH` / `PENDING` with the COD fee, and stock is reduced once | Tested in Test Mode |
| A3 | A coupon offered in the popup gives the same discount our rules give today (public, creator and discount-table coupons) | Tested in Test Mode for each coupon type |
| A4 | Amounts are never trusted from the browser or from the request Razorpay sends us; every amount is recomputed from our database | Code review + tampered-request test |
| A5 | With the switch off, checkout behaves exactly as today (Standard Checkout) | Tested in Test Mode |
| A6 | Live: the first 20 real Magic orders match Razorpay Dashboard amounts and appear in the CMS correctly | Checked by the owner after go-live |

---

## 2. How the flow changes

**Today**

1. `CheckOutButton` → login → `CheckoutAddressSelect` (saved address, coupon, COD or online).
2. `POST /api/bulk-place-order` (cart) or `/api/place-my-order` (buy now) saves the order with the final `grand_total`. COD orders stop here (stock reduced, emails sent).
3. `POST /api/create-order` creates the Razorpay order for `grand_total` with `notes.order_id`.
4. Standard popup → `handler` → `confirmPaidOrder()` in `lib/payments.ts` (also called by `/api/razorpay-webhook`).

**With Magic**

1. Click Checkout → `POST /api/magic/start` saves a **draft order**: items and item prices only; no address, no coupon, no shipping fee yet.
2. Same request creates the Razorpay order with `line_items` and `line_items_total` (this is what makes it a Magic order).
3. The popup opens. While the customer is in it, Razorpay calls three public URLs on our server:
   - **shipping info**: is this pincode serviceable, is COD allowed, shipping fee, COD fee
   - **get promotions**: list of coupons to show
   - **apply promotion**: check one code and return the discount
4. Customer pays (prepaid) or places a COD order.
5. `handler` in the browser, and the webhook as a backup, call **finalize**. It fetches the Razorpay order (address, promotions, fees, amount), re-checks every number against our own rules, saves the address and totals onto the draft order, then marks it `PAID` (prepaid) or `CASH`/`PENDING` (COD), reduces stock, sends emails and records creator attribution.

The main change in thinking: **the order total is no longer known when the Razorpay order is created.** It is known only after the popup closes. `confirmPaidOrder()` currently rejects any payment whose Razorpay order amount differs from `grand_total` (`lib/payments.ts`, step 4); that check must change for Magic orders. See step 5.

---

## 3. Decisions

| # | Question | Proposed choice | Why | What would flip it | Status |
|---|---|---|---|---|---|
| D1 | Keep login, or allow guest checkout (phone OTP only)? | **Keep login for v1.** Magic still collects the address and payment. | Orders, order history, returns and RLS are all keyed on `user_id` (`bulk-place-order` refuses without a user). Guest checkout needs account matching by phone and a change to every user-facing order page. | Data showing many carts abandoned at the login step | **Decided by owner, 2026-12-24** |
| D2 | Where are coupons applied? | **Changed 2026-12-25 while building:** the cart-page coupon box **stays**. Its code is passed to the popup as `prefill.coupon_code`; the popup applies it through our `apply-promotion` URL (same rules), so the price cannot differ. A creator coupon from the server takes precedence (one coupon per order). | Keeps the cart page familiar; there is still only one set of coupon rules. | — | Built |
| D3 | Online-payment discount (`getOnlinePaymentFlatDiscount` in `lib/pricing.ts`) | **Recreate it as a Razorpay payment-method offer in the Dashboard**, or drop it. It cannot stay in our code, because the payment method is chosen inside the popup after the price is fixed. | `confirmPaidOrder()` already accepts `rzpOrder.status === "paid"` when an offer reduces the payment. | — | **Decided by owner, 2026-12-24: move to Razorpay Offers** (₹20 below ₹800, ₹30 for ₹800–₹1,999, ₹100 from ₹2,000; online methods only). Our code applies no online discount to Magic orders. |
| D4 | Rollout | Behind a switch (`MAGIC_CHECKOUT_ENABLED` on the server, `NEXT_PUBLIC_MAGIC_CHECKOUT` in the browser). Standard Checkout stays as the fallback. | Lets us turn it off in one deploy if something goes wrong. | — | Proposed |
| D5 | Where the saved address goes | The finalize step inserts the Magic address into the user's address table and sets `orders.address_id` to it. Shiprocket and the CMS keep working unchanged. | Every existing reader uses `address_id`. | — | Proposed |
| D6 | Razorpay MCP | Not needed to build. Useful in Test Mode to inspect real Magic order JSON. **Test keys only.** | — | — | Optional |

**Unverified assumptions (check before or during step 1)**

- U1: **Checked 2026-12-24:** `orders.address_id` is `bigint NOT NULL`; `payment_method` is free text (so `'MAGIC'` fits); `payment_status` and `order_mode` are enum types; `checkout_details` did not exist. The fix is [docs/sql/magic_checkout.sql](../sql/magic_checkout.sql): add `checkout_details jsonb` and drop NOT NULL on `address_id`, with a check, a dry run, verify and undo. Tested on a local Postgres 17 copy: existing rows unchanged, safe to run twice, undo refuses safely once drafts exist. The owner runs it.
- U2: Whether the browser `handler` is called for COD Magic orders, and what it receives. Check in Test Mode. The webhook `order.placed` is the safe path either way.
- U3: The exact body Razorpay sends to the three URLs, POST or GET (the doc shows `GET` with a JSON body). Accept both and log the first real calls in Test Mode.
- U4: Whether the Razorpay order `amount` is updated to the final charged amount after Magic. The doc's fetch example suggests yes: amount = line items total − promotion + shipping fee + COD fee. Confirm in Test Mode.
- U5: Whether Razorpay signs requests to the three URLs. The doc mentions no signature, so they are treated as untrusted. See step 3.

---

## 4. Approach: steps in order

Each step can be merged on its own with the switch off.

### Step 0: Razorpay account (owner)
- Ask the Razorpay SPOC to enable Magic Checkout. Ask Support to enable COD for Magic.
- In **Test Mode** only, for now: Magic Checkout → Platform Setup → *Custom E-Commerce Platform*.
- The three URLs are entered in step 4, once they exist.

### Step 1: Draft order + Magic Razorpay order
- **New** `app/api/magic/start/route.ts` (logged-in user, reCAPTCHA as today):
  - Reuse the item pricing from `bulk-place-order`: move the variant price loop (`calculateVariantPrice`) into `lib/orderPricing.ts` so both routes share one copy.
  - Insert the order and its items with `payment_status: 'PENDING'`, `payment_method: 'MAGIC'`, `address_id: null` (see U1), `coupon_code: null`, `shipping_charge: 0`, and `grand_total` = items total.
  - Create the Razorpay order:
    - `amount` and `line_items_total` = items total in paise (`toPaise`).
    - `line_items[]`: `sku` = product id, `variant_id` = variant id, `price` = MRP in paise, `offer_price` = final unit price in paise, plus `quantity`, `name`, `description`, `image_url`, `product_url`.
    - `receipt: rcpt_<orderId>`.
    - Notes as today: `order_id`, `visitor_token`, `customer_email`.
  - Save `razorpay_order_id` on the order.
  - Return the Razorpay order id plus the creator coupon code, if any (`resolveActiveCreatorAttribution`), for `prefill.coupon_code`.
- The existing `/api/create-order` stays for Standard Checkout.

### Step 2: Shipping (no code: decided 2026-12-24)
- **Decided by the owner, 2026-12-24:** Shiprocket is linked directly in Razorpay (Magic Checkout → Shipping Setup → Shiprocket, Test Mode). Razorpay checks pincode serviceability and COD with Shiprocket itself (warehouse pincode 400024, COD available).
- Fees are set in the Dashboard: currently a **flat ₹79 shipping fee on all orders** and **free COD** (COD fee 0).
- ~~So no shipping info URL is built.~~ **Changed by the owner, 2026-12-25:** in Test Mode the popup showed FREE delivery on a ₹989 cart (CMS rule: ₹79 below ₹1,200), so the Shiprocket slab was not applied. A **shipping info URL is now built**: `app/api/magic/shipping-info/route.ts`. It answers with the CMS rule (`calculateShippingAndTax` on the draft item total, after product discounts, before coupon), COD available, COD fee 0. Unknown orders and invalid or non-Indian pincodes get `serviceable: false`. The CMS is the only place to change the delivery charge. The finalize step still reads `shipping_fee` and `cod_fee` from the Razorpay order, and logs `[Magic] CHECK order` if Razorpay charged less than the CMS rule. Dashboard: Shipping Setup → **API** → `https://<site>/api/magic/shipping-info`; the Shiprocket ₹79 slab is removed. Optional secret: `RAZORPAY_MAGIC_SHIPPING_SECRET`.
- **Done by owner, 2026-12-24:** the Dashboard fee was set to match the CMS free-delivery rule. Earlier note: today's site rule (`calculateShippingAndTax()` with the store configuration's free-delivery minimum) may differ from a flat ₹79. Set the Dashboard fee as a slab that matches the CMS shipping settings (for example ₹79 below the free-delivery minimum, ₹0 above it), or accept that Magic orders follow the Dashboard fee.

### Step 3: Promotions URLs
- Replace the empty stubs `app/api/get-promotions/route.ts` and `app/api/apply-promotion/route.ts`.
- **Move the coupon rules** from `bulk-place-order` and `place-my-order` (public `coupons`, then `discounts` coupons, then creator coupons) into `lib/coupons.ts`. All four routes use the same function, so a coupon can't be worth different amounts in different places.
- **get-promotions:** active public coupons whose minimum amount the draft order meets, plus the creator coupon for this order's `visitor_token`.
- **apply-promotion:** recompute with `computeCouponDiscount()` on the draft order's items total. Return `value` in paise, or `failure_code` `INVALID_PROMOTION` / `REQUIREMENT_NOT_MET`. Creator coupons only for the order whose `visitor_token` belongs to that creator.
- **Request checks for all three URLs** (U5):
  - Parse the order id from `order_id` (our receipt).
  - The draft order must exist, be `payment_method = 'MAGIC'` and `PENDING`, and (when sent) its `razorpay_order_id` must match.
  - Otherwise answer "not serviceable" / "invalid promotion".
  - Never read prices from the request. Add a basic rate limit.

### Step 4: Dashboard URLs (owner, Test Mode)
- Coupon Settings: get promotions → `https://<site>/api/get-promotions`; apply promotion → `https://<site>/api/apply-promotion`.
- Shipping Setup: **API**, URL `https://<site>/api/magic/shipping-info` (step 2, changed 2026-12-25).
- **2026-12-27, confirmed by Razorpay:** for a custom website the Shiprocket "serviceability" slabs are used only for RTO protection and reports, never for the customer's delivery charge. The charge comes only from our Shipping Info URL. The owner chose to keep the rule in the CMS: `configuration` gets `shipping_charge_mode = 'SLABS'` + `shipping_slabs` (`[{up_to, charge}]`, above the last slab free), `cod_enabled`, `cod_charge` (SQL: `docs/sql/shipping_slabs_cod.sql`). The website cart, the standard checkout, the shipping policy page and the Magic shipping URL all use `lib/pricing.ts`. The short-lived "Calculated at checkout" cart change was removed.
- Use a preview or test deployment URL for Test Mode. **The owner must supply it**; Razorpay cannot reach localhost.

### Step 5: Finalize (the money step)
- **New** `finalizeMagicOrder({ razorpayOrderId, razorpayPaymentId? })` in `lib/payments.ts`, next to `confirmPaidOrder()`. It:
  1. Fetches the Razorpay order and payment and finds our order from `notes.order_id`, as today.
  2. Checks that `line_items_total` equals our saved items total.
  3. Recomputes the coupon from `promotions[].code` with `lib/coupons.ts`. It must equal the promotion `value`.
  4. Takes `shipping_fee` and `cod_fee` from the Razorpay order (set in the Dashboard, step 2). They must not be negative.
  5. Checks that our total = items − coupon + shipping + COD fee = the Razorpay order `amount` (U4).
  6. Inserts the address and fills `address_id`, `coupon_code`, `discount_amount`, `shipping_charge`, `tax_amount` and `grand_total` on the order.
  7. Prepaid (payment `captured`): run the existing PAID path from `confirmPaidOrder()` (status update with the one-winner filter, `deductOrderStock`, `triggerCreatorOrderAttribution`, `sendOrderEmails`).
  8. COD (order status `placed`, payment method `cod`): set `order_mode: 'CASH'`, `payment_method: 'COD'`, keep `PENDING`, reduce stock once, send emails, record attribution.
  9. On any mismatch in checks 2–5: do **not** mark the order paid. Log it with both amounts and flag the order for review in the CMS. A prepaid mismatch needs a manual refund decision.
- `confirmPaidOrder()` sends `payment_method = 'MAGIC'` orders to this function, so the existing website and webhook callers keep one entry point.

### Step 6: Webhook
- `app/api/razorpay-webhook/route.ts`:
  - Add `order.placed` and `payment.pending` (COD) → `finalizeMagicOrder`.
  - `order.paid` / `payment.captured` already route through `confirmPaidOrder()`.
  - `payment.failed` unchanged.
- Dashboard (owner): subscribe to `order.paid`, `order.placed`, `payment.captured`, `payment.pending`, `payment.failed`.

### Step 7: Browser
- `utils/loadrazorpay.ts` already loads `magic-checkout.js`. No change.
- `CheckOutButton.tsx`: when `NEXT_PUBLIC_MAGIC_CHECKOUT` is on and the user is logged in (D1), skip the address dialog and call `/api/magic/start`. Then open Razorpay with `one_click_checkout: true`, `order_id`, `show_coupons: true`, and `prefill` (name, email, `contact` from the profile, `coupon_code`).
- `handler` → `POST /api/verify-payment` (unchanged) → finalize → the existing order confirmed modal and `clearCart()`.
- `modal.ondismiss` → leave the draft; it is cleaned up in step 8.
- Same switch in `CartSheet.tsx` and `SheetCartForm.tsx` (they call `/api/create-order` directly), and hide the cart coupon box (D2).
- Delete the dead `components/Product/BuyProduct.tsx`. It is imported but not rendered in `ProductAbout.tsx`, and it calls `/api/create-order` with an `amount` the route no longer accepts.

### Step 8: Abandoned checkouts (customer closes the popup without paying)
- **Requirement (owner, 2026-12-24):** keep the customer's details so the team can contact them, as happens today.
  - Today, an unpaid online order already has the address (chosen on our site before Razorpay opens), and the cart stays in the cart table (CMS → Customers "Abandoned Cart").
- **With Magic, what we have without extra work:**
  - the draft order (logged-in `user_id`, so account email and profile phone, plus items and amount)
  - the cart row (unchanged)
  - but **not** the address or phone typed into the Razorpay popup.
- **To also get those:** use Razorpay's **Abandoned webhook** (Dashboard → Checkout Setup → "Enable the Abandoned webhook to track", seen in the owner's screenshot on 2026-12-24).
  - **New** `app/api/magic/abandoned/route.ts` saves the contact and address it sends onto the matching draft order (matched by receipt / `razorpay_order_id`). It does not mark the order paid or reduce stock.
  - The payload format is **not in the public docs**: log the first Test Mode call (field names only), then map it.
  - Also listen to the browser `mx-analytics` `checkout_abandoned` event as a fallback that records the time the popup was closed.
- **CMS:** show `payment_method = 'MAGIC'` + `PENDING` orders under an **"Abandoned checkouts"** filter (customer, phone, address if captured, items, amount, time). Hide them from the normal order list and from the customer's "My Orders".
- Drafts reduce no stock, so no cleanup job is required for v1.

### Step 9: Go live
- Run every verification row below in Test Mode.
- Repeat the Dashboard setup in **Live Mode** with Live keys (the doc's go-live note).
- Turn the switch on. Watch the first 20 orders (A6). Turn it off if any mismatch is logged.

---

## 5. Boundaries
- No guest checkout in v1 (D1).
- No change to Shiprocket order creation, the CMS order pages (other than hiding drafts), returns or refunds.
- Magic analytics events (`mx-analytics`) are a later, optional step.
- Buy Now: **changed 2026-12-25 at the owner's request.** `components/Product/BuyDailog.tsx` opens Magic (same `/api/magic/start`, one-item cart, cart untouched) when the switches are on. With the switches off it still uses `/api/place-my-order` and Standard Checkout.
- Online-payment discount removed from the site on 2026-12-25 (`getOnlinePaymentFlatDiscount` returns 0, product-card online badge off, cart/product labels removed). It is recreated as Razorpay Offers (D3).

## 6. Verification (Razorpay Test Mode, preview deployment)

| Criterion | Scenario | Expected |
|---|---|---|
| A1 | Cart of 2 items, UPI test payment, no coupon | Order `PAID`; address filled; `grand_total` = Razorpay amount; one stock reduction; email sent |
| A1 | Same with shipping fee (below free-delivery minimum) | `shipping_charge` matches the popup |
| A2 | COD order | `CASH` / `PENDING`; COD fee saved; stock reduced once even when both the webhook and the handler arrive |
| A3 | Public %, public flat, `discounts`-table and creator coupon (via referral link) | Popup discount = our computed discount; a creator coupon is refused on an order without that creator's visitor token |
| A3 | Coupon below its minimum | `REQUIREMENT_NOT_MET` shown in the popup |
| A4 | Call `apply-promotion` by hand with another order's receipt or a fake `razorpay_order_id` | Refused |
| A4 | Finalize with an altered Razorpay amount (simulated in a unit test of `finalizeMagicOrder`) | Order not marked paid; mismatch logged |
| A5 | Switch off | Today's Standard flow unchanged, including COD |
| U2–U4 | Log the first real request and order JSON (Razorpay MCP or Dashboard) | Fields match what steps 2–5 read |

## 7. Recovery
- **Code:** turn off `NEXT_PUBLIC_MAGIC_CHECKOUT` / `MAGIC_CHECKOUT_ENABLED`, and Standard Checkout is back. Magic orders already finalized stay valid normal orders.
- **Data:** any schema change (U1) is prepared as SQL with a read-only check, a one-row test, a preview, a backup and an undo, and the owner runs it.
- **Money:** a prepaid order that fails the finalize checks keeps its payment in Razorpay. Refund from the Dashboard after review. Nothing is refunded automatically.

## 8. Owner to supply
- Magic Checkout and Magic COD enabled on the Razorpay account (SPOC / Support).
- A public preview URL for Test Mode.
- Answers to D1 (login) and D3 (online-payment discount).
- The COD fee amount, if any.
- Optional: Razorpay MCP connected with **Test Mode** keys only.
