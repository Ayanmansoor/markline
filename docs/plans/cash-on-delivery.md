# Cash on Delivery (COD) Implementation Plan

## Confirmation of Design
Yes — your understanding is exact:
- The frontend sends `payment_method: 'Razorpay' | 'COD'` (and/or `order_mode: 'ONLINE' | 'CASH'`) when creating an order.
- The backend create-order APIs (`/api/bulk-place-order` and `/api/place-my-order`) read `payment_method`, derive and store:
  - `order_mode`: `'CASH'` when `payment_method === 'COD'`, otherwise `'ONLINE'`
  - `payment_method`: `'COD'` or `'Razorpay'`
  - `payment_status`: `'PENDING'`

This plan splits implementation into **Part 1 (Frontend)** followed by **Part 2 (Backend / API)**.

---

## Part 1: Frontend Implementation

### Goal
Allow customers to choose between **Pay Online (Razorpay)** and **Cash on Delivery (COD)** in the checkout flows, pass `payment_method` (`'Razorpay' | 'COD'`) to the create-order APIs, and branch cleanly after order creation (skip Razorpay for COD).

### 1. Shared Payment Method Selector UI (Optional Reusable Component)
- Create a small reusable selector component (e.g., [components/Common/PaymentMethodSelector.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Common/PaymentMethodSelector.tsx)) with two options:
  - **Pay Online (UPI / Cards / NetBanking)** → `'Razorpay'`
  - **Cash on Delivery (Pay on Delivery)** → `'COD'`
- Props: `value: 'Razorpay' | 'COD'`, `onChange: (mode: 'Razorpay' | 'COD') => void`, `totalAmount: number`.

### 2. Cart Checkout Flows (`/api/bulk-place-order`)
1. **[components/Common/CheckoutAddressSelect.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Common/CheckoutAddressSelect.tsx)** (Primary Cart Page checkout)
   - Add `const [paymentMethod, setPaymentMethod] = useState<'Razorpay' | 'COD'>('Razorpay');`.
   - Render `<PaymentMethodSelector>` above the bottom action bar.
   - Update button label: `Pay ₹${totalAmount}` when `'Razorpay'`, `Place COD Order (₹${totalAmount})` when `'COD'`.
   - In `saveBeforePayment()`:
     - Include `payment_method: paymentMethod` in `orderHeader`.
     - After `axios.post("/api/bulk-place-order", ...)`:
       - If `paymentMethod === 'Razorpay'`: call `await initiateRazorpayPayment(data.data)`.
       - If `paymentMethod === 'COD'`: skip Razorpay, close dialog (`closeDialog?.()`), call `await UpdateLocalstorageForOrder()`, open `setIsConfirmedModalOpen(true)` with `{ orderId: data.data.id, totalAmount, address: selectedAddress }`, call `await SendMail({ data: [data.data], user: currentuser, address: selectedAddress })`, and call `clearCart()`.

2. **[components/Common/CartSheet.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Common/CartSheet.tsx)** & **[components/Common/SheetCartForm.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Common/SheetCartForm.tsx)** (Drawer / Sheet cart checkouts)
   - Add the same `paymentMethod` state (`'Razorpay' | 'COD'`), `<PaymentMethodSelector>`, `payment_method: paymentMethod` in `order_header`, and skip Razorpay on `'COD'` (confirm order, send email, clear cart).

### 3. Single-Product "Buy Now" Flows (`/api/place-my-order`)
1. **[components/Common/SelectAddress.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Common/SelectAddress.tsx)** (Primary Buy Now dialog)
   - Add `const [paymentMethod, setPaymentMethod] = useState<'Razorpay' | 'COD'>('Razorpay');` and `<PaymentMethodSelector>`.
   - Include `payment_method: paymentMethod` in `orderPayload.order_header`.
   - After `axios.post("/api/place-my-order", ...)`:
     - If `paymentMethod === 'Razorpay'`: call `await initiateRazorpayPayment(data.data)`.
     - If `paymentMethod === 'COD'`: close dialog (`closeDialog?.()`), call `await UpdateLocalstorageForOrder()`, open `setIsConfirmedModalOpen(true)` with `{ orderId: data.data.id, totalAmount: totalOrderAmount, address: selectedAddress }`, and call `await SendMail({ data: [data.data], user, address: selectedAddress })`.

2. **[components/Product/AddressForm.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Product/AddressForm.tsx)**
   - Same `paymentMethod` state, `payment_method: paymentMethod` in payload, and COD confirmation branch skipping Razorpay.

### 4. Order Details Display Check
- Check [app/(auth)/user/order/[id]/page.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/app/%28auth%29/user/order/%5Bid%5D/page.tsx) and invoice component to ensure `order_mode === 'CASH'` / `payment_method === 'COD'` displays `"Cash on Delivery"` clearly.

---

## Part 2: Backend / API Implementation

### Goal
Make `/api/bulk-place-order` and `/api/place-my-order` accept `payment_method`, store `order_mode` (`'ONLINE' | 'CASH'`), and immediately deduct stock + attribute creator referrals for `'CASH'` orders.

### 1. [app/api/bulk-place-order/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/bulk-place-order/route.ts)
- Read `rawMethod = order_header?.payment_method` (normalize case-insensitively).
- Derive:
  ```ts
  const isCash = String(rawMethod || "").toUpperCase() === "COD" || String(rawMethod || "").toUpperCase() === "CASH";
  const orderMode = isCash ? "CASH" : "ONLINE";
  const paymentMethod = isCash ? "COD" : "Razorpay";
  ```
- Include `order_mode: orderMode` and `payment_method: paymentMethod` in `headerPayload` (with `payment_status: 'PENDING'`).
- Right after `order_items` insertion succeeds:
  ```ts
  if (orderMode === "CASH") {
    await deductOrderStock(createdOrder.id);
    await triggerCreatorOrderAttribution(createdOrder.id);
  }
  ```

### 2. [app/api/place-my-order/route.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/app/api/place-my-order/route.ts)
- Apply the exact same `payment_method` → `order_mode` (`'CASH' | 'ONLINE'`) mapping on `orderHeader` (handling both `orderdata.order_header` and the legacy flattened payload).
- Right after `order_items` insertion succeeds:
  ```ts
  if (orderHeader.order_mode === "CASH") {
    await deductOrderStock(createdOrder.id);
    await triggerCreatorOrderAttribution(createdOrder.id);
  }
  ```

### 3. Verification
- **Typecheck:** `npx tsc --noEmit` passes with exit code `0`.
- **ONLINE Flow:** Select **Pay Online**, place order → `orders.order_mode = 'ONLINE'`, `payment_method = 'Razorpay'`, Razorpay modal opens, and stock/attribution only run after payment is `PAID`.
- **CASH (COD) Flow:** Select **Cash on Delivery**, place order → `orders.order_mode = 'CASH'`, `payment_method = 'COD'`, `payment_status = 'PENDING'`, Razorpay is skipped, confirmation modal & email fire, cart clears, stock is deducted, and creator attribution runs if `mkl_ref_visitor` is present.

