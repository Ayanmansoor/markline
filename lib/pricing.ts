export interface PricingResult {
  mrp: number;
  retailPrice: number;
  baseDiscount: number;
  baseDiscountPercent: number;
  promoDiscount: number;
  finalPrice: number;
  totalSavings: number;
  totalSavingsPercent: number;
}

export interface PricingConfiguration {
  shipping_enabled?: boolean;
  free_delivery_enabled?: boolean;
  free_delivery_min_amount?: number;
  shipping_charge?: number;
  shipping_charge_mode?: string;
  tax_enabled?: boolean;
  tax_rate?: number;
  prices_include_tax?: boolean;
}

export interface DiscountRecord {
  discount_id?: string | number;
  name?: string;
  discount_persent?: number;
  discount_start?: string;
  discount_end?: string;
  starts_at?: string;
  expires_at?: string;
  usage?: number;
  inPercent?: boolean;
  code?: string;
  purchase_amount?: number;
  quantity?: number;
  isMinimumRequirement?: boolean;
  user?: string;
  limit_per_customer?: number;
  discount_type?: 'COUPON' | 'ONLINE_PAYMENT' | 'PROMOTIONAL' | string;
  show_on_product_card?: boolean;
  payment_method?: string;
  is_active?: boolean;
}

export interface OrderTotals {
  totalMrp: number;
  subtotal: number;
  productDiscount: number;
  couponDiscount: number;
  onlinePaymentDiscount: number;
  onlinePaymentDiscountPercent: number;
  shipping: number;
  tax: number;
  grandTotal: number;
}

/**
 * Checks if a promotional discount is currently active based on its start/end dates.
 */
export function isPromoActive(discount: any): boolean {
  if (!discount) return false;
  if (discount.is_active === false) return false;
  const now = new Date();
  
  // Format dates: handle discount_start/discount_end or starts_at/expires_at
  const start = discount.discount_start || discount.starts_at;
  const end = discount.discount_end || discount.expires_at;

  if (start && new Date(start) > now) {
    return false;
  }
  if (end && new Date(end) < now) {
    return false;
  }
  return true;
}

/**
 * Calculates pricing details for a single variant based on its MRP, Retail Price, and active promotional discount.
 */
export function calculateVariantPrice(variant: any, discount: any): PricingResult {
  const v = variant || {};
  const rawMrp = Number(v.mrp || v.mrp_price || v.originalPrice || 0);
  const rawRetail = Number(v.retail_price || v.retailPrice || v.price || v.variant_price || 0);

  const retailPrice = rawRetail > 0 ? rawRetail : rawMrp;
  const mrp = rawMrp > 0 ? rawMrp : retailPrice;

  // Base Discount: Difference between MRP and normal selling price
  const baseDiscount = Math.max(0, mrp - retailPrice);
  const baseDiscountPercent = mrp > 0 ? (baseDiscount / mrp) * 100 : 0;

  // Additional Promotional Discount (applied on top of the retail price)
  // COUPON and ONLINE_PAYMENT discounts are applied at cart/checkout, not baked into product retail price.
  let promoDiscount = 0;
  const promo = discount || v.discounts || v.discount;
  const promoType = String(promo?.discount_type || '').toUpperCase();
  if (promo && promoType !== 'COUPON' && promoType !== 'ONLINE_PAYMENT' && isPromoActive(promo)) {
    const inPercent = promo.inPercent !== undefined ? promo.inPercent : (promo.discount_type === 'PERCENTAGE' || promo.discount_type === 'PERCENT');
    const discountVal = Number(promo.discount_persent || promo.discount_value || promo.discountAmount || 0);

    if (inPercent) {
      promoDiscount = retailPrice * (discountVal / 100);
    } else {
      promoDiscount = discountVal;
    }

    promoDiscount = Math.min(promoDiscount, retailPrice);
  }

  // Final Product price per unit
  const finalPrice = Math.max(0, retailPrice - promoDiscount);
  const totalSavings = Math.max(0, mrp - finalPrice);
  const totalSavingsPercent = mrp > 0 ? (totalSavings / mrp) * 100 : 0;

  return {
    mrp,
    retailPrice,
    baseDiscount,
    baseDiscountPercent,
    promoDiscount,
    finalPrice,
    totalSavings,
    totalSavingsPercent
  };
}

/** True when displayed prices already contain GST (the store default, also used by the CMS). */
export function isTaxIncluded(config?: PricingConfiguration | null): boolean {
  return config?.prices_include_tax !== false;
}

/** Label for a tax row. Included tax must never look like an extra charge. */
export function getTaxLabel(taxRate: number, taxIncluded: boolean): string {
  return taxIncluded ? `GST (${taxRate}%), included in price` : `Tax (${taxRate}% GST)`;
}

/**
 * Splits a saved order into rows that add up to its grand total.
 *
 * In `orders`, subtotal already has product discounts removed while discount_amount contains them
 * again, so only the rest (coupon + online offer) may be subtracted. Older orders had tax added on
 * top; which of the two applies is worked out from the saved total.
 */
export function getOrderBreakdown(order: any): {
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  taxIncluded: boolean;
  grandTotal: number;
} {
  const items: any[] = Array.isArray(order?.order_items) ? order.order_items : [];
  const num = (value: unknown) => Number(value) || 0;

  const subtotal =
    num(order?.subtotal) ||
    items.reduce((sum, i) => sum + num(i.unit_price || i.final_price) * (num(i.quantity) || 1), 0);
  const productDiscount = items.reduce((sum, i) => sum + num(i.discount_amount) * (num(i.quantity) || 1), 0);
  const discount = Math.max(0, num(order?.discount_amount) - productDiscount);
  const shipping = num(order?.shipping_charge);
  const tax = num(order?.tax_amount);

  const withoutTax = subtotal - discount + shipping;
  const grandTotal = num(order?.grand_total) || withoutTax + tax;
  const taxIncluded = Math.abs(withoutTax - grandTotal) < Math.abs(withoutTax + tax - grandTotal);

  return { subtotal, discount, shipping, tax, taxIncluded, grandTotal };
}

/**
 * Calculates tax and shipping charges from store configuration.
 *
 * When the store setting `prices_include_tax` is on, GST is already inside the price: `tax` is
 * the GST part of netSubtotal and is NOT added to grandTotal. Otherwise tax is added on top.
 *
 * Free delivery is decided on `freeDeliveryBase` (the amount before the online-payment offer),
 * so choosing Pay Online can never take away free delivery.
 */
export function calculateShippingAndTax(
  netSubtotal: number,
  config?: PricingConfiguration | null,
  freeDeliveryBase: number = netSubtotal
): {
  shipping: number;
  tax: number;
  grandTotal: number;
  taxEnabled: boolean;
  taxIncluded: boolean;
  taxRate: number;
  shippingEnabled: boolean;
  freeDeliveryEnabled: boolean;
  freeDeliveryMinAmount: number;
} {
  const safeNet = Math.max(0, netSubtotal);

  const taxEnabled = config ? Boolean(config.tax_enabled) : false;
  const taxRate = taxEnabled ? Math.max(0, Number(config?.tax_rate || 0)) : 0;
  const taxIncluded = isTaxIncluded(config);
  const tax = Math.round(
    taxIncluded ? safeNet * (taxRate / (100 + taxRate)) : safeNet * (taxRate / 100)
  );

  const shippingEnabled = config ? Boolean(config.shipping_enabled) : false;
  const freeDeliveryEnabled = config ? Boolean(config.free_delivery_enabled) : false;
  const freeDeliveryMinAmount = Number(config?.free_delivery_min_amount || 0);
  const configuredShipping = Number(config?.shipping_charge || 0);

  let shipping = 0;
  if (shippingEnabled && safeNet > 0) {
    if (freeDeliveryEnabled && freeDeliveryBase >= freeDeliveryMinAmount) {
      shipping = 0;
    } else {
      shipping = Math.max(0, configuredShipping);
    }
  }

  const grandTotal = Math.max(0, Math.round(safeNet + (taxIncluded ? 0 : tax) + shipping));

  return {
    shipping,
    tax,
    grandTotal,
    taxEnabled,
    taxIncluded,
    taxRate,
    shippingEnabled,
    freeDeliveryEnabled,
    freeDeliveryMinAmount,
  };
}

/**
 * Returns the best active ONLINE_PAYMENT discount eligible for product card / detail display.
 */
export function getProductCardOnlineDiscount(
  discounts: DiscountRecord[] = []
): DiscountRecord | null {
  if (!Array.isArray(discounts)) return null;
  const eligible = discounts.filter((d) => {
    if (!isPromoActive(d)) return false;
    if (String(d.discount_type || '').toUpperCase() !== 'ONLINE_PAYMENT') return false;
    if (d.show_on_product_card !== true) return false;
    const pm = String(d.payment_method || 'ONLINE').toUpperCase();
    return pm === 'ONLINE' || pm === 'RAZORPAY' || pm === 'ALL';
  });
  if (eligible.length === 0) return null;
  return eligible.sort((a, b) => Number(b.discount_persent || 0) - Number(a.discount_persent || 0))[0];
}

/**
 * Flat online-payment discount tiers based on net order amount:
 * - Below ₹800: ₹20 flat off
 * - ₹800 to ₹1,999 (up to ₹1,200+): ₹30 flat off
 * - ₹2,000 and above (₹2,000–₹3,000+): ₹100 flat off
 */
export function getOnlinePaymentFlatDiscount(netAfterCoupon: number): number {
  const safeNet = Math.max(0, netAfterCoupon);
  if (safeNet <= 0) return 0;
  if (safeNet < 800) return Math.min(safeNet, 20);
  if (safeNet < 2000) return Math.min(safeNet, 30);
  return Math.min(safeNet, 100);
}

/**
 * Calculates the automatic online payment flat discount when paying online (never for COD).
 * Applied on netAfterCoupon (after product & coupon discounts, before tax & shipping).
 */
export function getBestOnlinePaymentDiscount(
  _discounts: DiscountRecord[] = [],
  netAfterCoupon: number,
  paymentMethod?: string | null,
  _totalQuantity: number = 1
): { discount: DiscountRecord | null; amount: number; percent: number } {
  const safeNet = Math.max(0, netAfterCoupon);
  const method = String(paymentMethod || '').toUpperCase();
  if (safeNet <= 0 || !method || method === 'COD' || method === 'CASH') {
    return { discount: null, amount: 0, percent: 0 };
  }

  return {
    discount: null,
    amount: getOnlinePaymentFlatDiscount(safeNet),
    percent: 0,
  };
}

/**
 * Computes the rupee discount for a coupon against a given subtotal.
 */
export function computeCouponDiscount(subtotal: number, coupon: any): number {
  const safeSub = Math.max(0, subtotal);
  if (!coupon || safeSub <= 0) return 0;

  const minAmt = Number(coupon.minimum_order_amount ?? (coupon.isMinimumRequirement ? coupon.purchase_amount : 0) ?? 0);
  if (minAmt > 0 && safeSub < minAmt) return 0;

  const couponVal = Number(coupon.discount_value ?? coupon.discount_persent ?? 0);
  if (couponVal <= 0) return 0;

  const type = String(coupon.discount_type || '').toUpperCase();
  const isPercent =
    coupon.inPercent !== undefined
      ? Boolean(coupon.inPercent)
      : type === 'PERCENTAGE' || type === 'PERCENT';

  let discountAmount = isPercent ? safeSub * (couponVal / 100) : couponVal;
  const maxDiscount = Number(coupon.maximum_discount_amount || 0);
  if (isPercent && maxDiscount > 0 && discountAmount > maxDiscount) {
    discountAmount = maxDiscount;
  }

  return Math.min(safeSub, Math.round(discountAmount));
}

/**
 * Calculates the overall order totals based on items in the cart and any applied coupons.
 */
export function calculateOrderTotals(
  cartItems: any[],
  appliedCoupon: any | null,
  config?: PricingConfiguration | null,
  paymentMethod?: string | null,
  activeDiscounts: DiscountRecord[] = []
): OrderTotals {
  let totalMrp = 0;
  let subtotal = 0;
  let productDiscount = 0;
  let totalQty = 0;

  (cartItems || []).map(item => {
    const variant = item?.variant || item;
    const discount = variant?.discounts || variant?.discount || item?.discounts || item?.discount;
    const qty = Number(item?.quantity || 1);
    totalQty += qty;

    const priceDetails = calculateVariantPrice(variant, discount);

    totalMrp += (priceDetails.mrp || priceDetails.finalPrice) * qty;
    subtotal += priceDetails.finalPrice * qty;
    productDiscount += (priceDetails.baseDiscount + priceDetails.promoDiscount) * qty;

    return {
      ...item,
      priceDetails
    };
  });

  // Calculate Coupon Discount: Applied AFTER variant promotional discounts
  let couponDiscount = 0;
  if (appliedCoupon) {
    const couponVal = Number(appliedCoupon.discount_value || appliedCoupon.discountAmount || 0);
    const type = String(appliedCoupon.discount_type || '').toUpperCase();
    const isPercent = type === 'PERCENTAGE' || type === 'PERCENT';

    if (isPercent) {
      couponDiscount = subtotal * (couponVal / 100);
      const maxDiscount = Number(appliedCoupon.maximum_discount_amount || 0);
      if (maxDiscount > 0 && couponDiscount > maxDiscount) {
        couponDiscount = maxDiscount;
      }
    } else {
      couponDiscount = couponVal;
    }

    // Coupon discount cannot exceed subtotal
    couponDiscount = Math.min(couponDiscount, subtotal);
  }

  const netAfterCoupon = Math.max(0, subtotal - couponDiscount);
  const { amount: onlinePaymentDiscount, percent: onlinePaymentDiscountPercent } =
    getBestOnlinePaymentDiscount(activeDiscounts, netAfterCoupon, paymentMethod, totalQty);

  const netAfterDiscounts = Math.max(0, netAfterCoupon - onlinePaymentDiscount);
  const { shipping, tax, grandTotal } = calculateShippingAndTax(netAfterDiscounts, config, netAfterCoupon);

  return {
    totalMrp,
    subtotal, // This is order subtotal (sum of unit final prices before coupon)
    productDiscount,
    couponDiscount,
    onlinePaymentDiscount,
    onlinePaymentDiscountPercent,
    shipping,
    tax,
    grandTotal
  };
}
