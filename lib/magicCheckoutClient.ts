"use client";

import axios from "axios";
import LoadRazorpay from "@/utils/loadrazorpay";
import { getAuthHeaders } from "@/lib/authHeaders";

/**
 * Browser side of Razorpay Magic Checkout.
 * Plan: docs/plans/razorpay-magic-checkout.md (step 7)
 */

/** Browser switch. When off, checkout works exactly as before (Standard Checkout). */
export function isMagicCheckoutOn(): boolean {
  return process.env.NEXT_PUBLIC_MAGIC_CHECKOUT === "true";
}

const CHECKOUT_LOGO =
  "https://res.cloudinary.com/demhgityh/image/upload/v1750353291/markline-checkout-logo_ukrvoi.png";

const asText = (value: unknown) => (typeof value === "object" && value !== null ? JSON.stringify(value) : (value as any));

export interface MagicCheckoutResult {
  /** Our order id (for /user/order/<id>). */
  orderId: string | number;
  /** true when the order is confirmed by our server; false when Razorpay placed it and our webhook completes it. */
  confirmed: boolean;
}

/**
 * Starts a Magic Checkout for the cart and opens the Razorpay popup.
 * Resolves when the popup is open. The callbacks report the outcome.
 */
export async function openMagicCheckout({
  cart,
  user,
  couponCode,
  recaptchaToken,
  onSuccess,
  onClose,
  onError,
}: {
  cart: any[];
  user: any;
  /** Coupon the customer applied on the cart page. A creator coupon from the server takes precedence. */
  couponCode?: string | null;
  recaptchaToken?: string;
  onSuccess: (result: MagicCheckoutResult) => void;
  onClose: () => void;
  onError: (message: string) => void;
}): Promise<void> {
  const products = cart.map((item: any) => ({
    variant_id: item.variant?.id || null,
    quantity: item.quantity,
    color: asText(item.variant?.selectedColor),
    size: asText(item.variant?.selectedSize),
  }));

  let start: any;
  try {
    const { data } = await axios.post(
      "/api/magic/start",
      { products, recaptchaToken },
      { headers: await getAuthHeaders() }
    );
    start = data;
  } catch (error: any) {
    onError(error?.response?.data?.error || "Could not start checkout. Please try again.");
    return;
  }

  const loaded = await LoadRazorpay();
  if (!loaded || typeof window === "undefined" || !(window as any).Razorpay) {
    onError("Could not load the payment window. Please check your connection and try again.");
    return;
  }

  const phone = String(user?.phone || user?.user_metadata?.phone || "").replace(/\D/g, "").slice(-10);
  const prefillCoupon = start.coupon_code || couponCode || undefined;

  const options: any = {
    key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
    one_click_checkout: true,
    name: "Markline",
    image: CHECKOUT_LOGO,
    order_id: start.razorpay_order_id,
    show_coupons: true,
    prefill: {
      name: user?.user_metadata?.full_name || user?.user_metadata?.name || "",
      email: user?.email || "",
      contact: phone ? `+91${phone}` : "",
      ...(prefillCoupon ? { coupon_code: prefillCoupon } : {}),
    },
    theme: { color: "#000000" },
    handler: async (response: any) => {
      // Cash on delivery may come back without a payment signature: Razorpay placed the order and
      // our webhook (order.placed) completes it on the server.
      if (!response?.razorpay_payment_id || !response?.razorpay_signature) {
        onSuccess({ orderId: start.order_id, confirmed: false });
        return;
      }
      try {
        await axios.post("/api/bulk-update-orders", {
          OrderedProducts: [{ id: start.order_id }],
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_order_id: response.razorpay_order_id,
          razorpay_signature: response.razorpay_signature,
        });
        onSuccess({ orderId: start.order_id, confirmed: true });
      } catch (error) {
        console.error("Magic checkout confirm failed:", error);
        // The webhook confirms it on the server too, so the customer's payment is not lost
        onSuccess({ orderId: start.order_id, confirmed: false });
      }
    },
    modal: {
      ondismiss: () => onClose(),
    },
  };

  const checkout = new (window as any).Razorpay(options);
  checkout.open();
}
