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
  /** Used when shipping_charge_mode = SLABS. Sorted by up_to; above the last up_to delivery is free. */
  shipping_slabs?: ShippingSlab[] | null;
  /** Cash on Delivery offered. Missing = true (older rows). */
  cod_enabled?: boolean | null;
  /** Extra fee in rupees for Cash on Delivery orders. */
  cod_charge?: number | null;
}

/** One delivery slab: order value up to `up_to` rupees costs `charge`. up_to null = "and above". */
export interface ShippingSlab {
  up_to: number | null;
  charge: number;
}

/** Valid slabs only, sorted by up_to (null last). Bad entries are dropped. */
export function normalizeShippingSlabs(raw: unknown): ShippingSlab[] {
  if (!Array.isArray(raw)) return [];
  const slabs = raw
    .map((s: any) => ({
      up_to: s?.up_to === null || s?.up_to === undefined || s?.up_to === "" ? null : Number(s.up_to),
      charge: Number(s?.charge),
    }))
    .filter((s) => Number.isFinite(s.charge) && s.charge >= 0 && (s.up_to === null || (Number.isFinite(s.up_to) && s.up_to > 0)));
  slabs.sort((a, b) => (a.up_to === null ? 1 : b.up_to === null ? -1 : a.up_to - b.up_to));
  // Only one "and above" slab, and it must be last
  const firstOpen = slabs.findIndex((s) => s.up_to === null);
  return firstOpen === -1 ? slabs : slabs.slice(0, firstOpen + 1);
}

/** Delivery charge for an order value under the slab rule. Above the last slab: free. */
export function slabShippingCharge(amount: number, slabs: ShippingSlab[]): number {
  for (const slab of slabs) {
    if (slab.up_to === null || amount <= slab.up_to) return Math.max(0, slab.charge);
  }
  return 0;
}

/** The smallest order value that makes delivery free under the slab rule, or null if it never is. */
export function slabFreeDeliveryFrom(slabs: ShippingSlab[]): number | null {
  if (slabs.length === 0) return null;
  const last = slabs[slabs.length - 1];
  if (last.up_to === null) return null;
  return last.up_to + 0.01;
}

/** Free-delivery rule for display: is there one, and from which order value. Works for both modes. */
export function getFreeDeliveryRule(config?: PricingConfiguration | null): { enabled: boolean; minAmount: number } {
  const { freeDeliveryEnabled, freeDeliveryMinAmount, shippingEnabled } = calculateShippingAndTax(1, config);
  return { enabled: shippingEnabled && freeDeliveryEnabled, minAmount: freeDeliveryMinAmount };
}

/**
 * The delivery rule as rows for display (shipping policy, badges), for either mode.
 * e.g. [{ label: "Orders up to ₹1,200", fee: 79 }, { label: "Orders above ₹2,000", fee: 0 }]
 */
export function getDeliveryRuleRows(config?: PricingConfiguration | null): { label: string; fee: number }[] {
  const inr = (n: number) => `₹${Number(n).toLocaleString("en-IN")}`;
  if (!config?.shipping_enabled) return [{ label: "All orders", fee: 0 }];
  const slabs = String(config.shipping_charge_mode || "").toUpperCase() === "SLABS" ? normalizeShippingSlabs(config.shipping_slabs) : [];
  if (slabs.length > 0) {
    const rows: { label: string; fee: number }[] = [];
    let from: number | null = null;
    for (const slab of slabs) {
      if (slab.up_to === null) {
        rows.push({ label: from === null ? "All orders" : `Orders above ${inr(from)}`, fee: slab.charge });
      } else {
        rows.push({ label: from === null ? `Orders up to ${inr(slab.up_to)}` : `Orders above ${inr(from)} up to ${inr(slab.up_to)}`, fee: slab.charge });
      }
      from = slab.up_to;
    }
    if (from !== null) rows.push({ label: `Orders above ${inr(from)}`, fee: 0 });
    return rows;
  }
  const charge = Number(config.shipping_charge || 0);
  const min = Number(config.free_delivery_min_amount || 0);
  if (config.free_delivery_enabled && min > 0) {
    return [
      { label: `Orders below ${inr(min)}`, fee: charge },
      { label: `Orders ${inr(min)} and above`, fee: 0 },
    ];
  }
  return [{ label: "All orders", fee: charge }];
}

/** One line, e.g. "₹79 up to ₹1,200 · ₹70 up to ₹2,000 · Free above ₹2,000". */
export function describeDeliveryRule(config?: PricingConfiguration | null): string {
  const rows = getDeliveryRuleRows(config);
  if (rows.length === 1) return rows[0].fee === 0 ? "Free delivery on all orders" : `Delivery ₹${rows[0].fee.toLocaleString("en-IN")}`;
  return rows
    .map((r) => `${r.fee === 0 ? "Free" : `₹${r.fee.toLocaleString("en-IN")}`} ${r.label.replace(/^Orders /, "").toLowerCase()}`)
    .join(" · ");
}

/** True when Cash on Delivery is offered. */
export function isCodEnabled(config?: PricingConfiguration | null): boolean {
  return config?.cod_enabled !== false;
}

/** COD fee in rupees (0 when COD is off or has no fee). */
export function getCodFee(config?: PricingConfiguration | null): number {
  if (!isCodEnabled(config)) return 0;
  const fee = Number(config?.cod_charge || 0);
  return Number.isFinite(fee) && fee > 0 ? Math.round(fee * 100) / 100 : 0;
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
  /** COD fee, only when the payment method is COD */
  codFee: number;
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
  const slabs = String(config?.shipping_charge_mode || '').toUpperCase() === 'SLABS' ? normalizeShippingSlabs(config?.shipping_slabs) : [];
  const slabFreeFrom = slabs.length > 0 ? slabFreeDeliveryFrom(slabs) : null;
  // For the "Add ₹X more for free delivery" bars: with slabs, free delivery starts above the last slab
  const freeDeliveryEnabled = slabs.length > 0 ? slabFreeFrom !== null : config ? Boolean(config.free_delivery_enabled) : false;
  const freeDeliveryMinAmount = slabs.length > 0 ? slabFreeFrom ?? 0 : Number(config?.free_delivery_min_amount || 0);
  const configuredShipping = Number(config?.shipping_charge || 0);

  let shipping = 0;
  if (shippingEnabled && safeNet > 0 && slabs.length > 0) {
    // Slab rule: the slab for the order value; above the last slab delivery is free
    shipping = slabShippingCharge(freeDeliveryBase, slabs);
  } else if (shippingEnabled && safeNet > 0) {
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
  _discounts: DiscountRecord[] = []
): DiscountRecord | null {
  // Online-payment discounts were removed on 2026-12-25 (see getOnlinePaymentFlatDiscount):
  // no "extra % off on online payment" badge on product cards or pages.
  return null;
}

/**
 * Online-payment discount: REMOVED on 2026-12-25 (owner decision).
 * It moves to Razorpay Offers (Dashboard), applied inside the Razorpay popup, so the site
 * itself gives no extra discount for paying online. Always 0, for the server and every page.
 * Old tiers, for reference: below ₹800 ₹20, ₹800–₹1,999 ₹30, ₹2,000+ ₹100.
 */
export function getOnlinePaymentFlatDiscount(_netAfterCoupon: number): number {
  return 0;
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
  const { shipping, tax, grandTotal: totalBeforeCod } = calculateShippingAndTax(netAfterDiscounts, config, netAfterCoupon);
  const method = String(paymentMethod || '').toUpperCase();
  const codFee = method === 'COD' || method === 'CASH' ? getCodFee(config) : 0;
  const grandTotal = Math.round(totalBeforeCod + codFee);

  return {
    totalMrp,
    subtotal, // This is order subtotal (sum of unit final prices before coupon)
    productDiscount,
    couponDiscount,
    onlinePaymentDiscount,
    onlinePaymentDiscountPercent,
    shipping,
    codFee,
    tax,
    grandTotal
  };
}
