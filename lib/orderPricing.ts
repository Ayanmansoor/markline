import { mysupabase } from "@/Supabase/SupabaseConfig";
import { calculateVariantPrice } from "@/lib/pricing";
import { parseQuantity } from "@/lib/orderGuards";

/** One order_items row, priced from the database. */
export interface PricedOrderItem {
  product_id: any;
  variant_id: any;
  quantity: number;
  mrp: number;
  retail_price: number;
  discount_amount: number;
  unit_price: number;
  final_price: number;
  color: string;
  size: string;
  discount_id: any;
}

export interface PricedCart {
  items: PricedOrderItem[];
  /** Database variant rows, by variant id, for callers that need more fields (images, names). */
  variantsById: Map<any, any>;
  /** Sum of final_price (after product discounts, before coupons, shipping, tax). */
  subtotal: number;
  /** Sum of product (promo) discounts. */
  promoDiscount: number;
}

/**
 * Prices cart items from the database. Prices sent by the browser are never used.
 * Throws when a variant does not exist. Callers must check quantities with parseQuantity first.
 */
export async function priceCartItems(itemsList: any[]): Promise<PricedCart> {
  const variantIds = itemsList.map((item) => item.variant_id || item.variant?.id).filter(Boolean);
  let dbVariants: any[] = [];
  if (variantIds.length > 0) {
    const { data, error } = await mysupabase
      .from("product_variants")
      .select("*, discounts:discount_key(*)")
      .in("id", variantIds);
    if (error) {
      console.error("Error fetching db variants:", error);
      throw new PricingError("Failed to verify product variant pricing");
    }
    dbVariants = data || [];
  }

  let subtotal = 0;
  let promoDiscount = 0;
  const variantsById = new Map<any, any>();

  const items = itemsList.map((item) => {
    const variantId = item.variant_id || item.variant?.id;
    const dbVariant = dbVariants.find((v) => v.id === variantId);
    if (!dbVariant) {
      throw new Error(`Variant with ID ${variantId} not found in database.`);
    }
    variantsById.set(dbVariant.id, dbVariant);

    const priceDetails = calculateVariantPrice(dbVariant, dbVariant.discounts);
    const qty = parseQuantity(item.quantity)!; // checked by the caller

    subtotal += priceDetails.finalPrice * qty;
    promoDiscount += priceDetails.promoDiscount * qty;

    return {
      product_id: dbVariant.products_id,
      variant_id: dbVariant.id,
      quantity: qty,
      mrp: priceDetails.mrp,
      retail_price: priceDetails.retailPrice,
      discount_amount: priceDetails.promoDiscount,
      unit_price: priceDetails.finalPrice,
      final_price: priceDetails.finalPrice * qty,
      color:
        typeof item.color === "object"
          ? JSON.stringify(item.color)
          : item.color || JSON.stringify(item.variant?.selectedColor || dbVariant.colors),
      size:
        typeof item.size === "object"
          ? JSON.stringify(item.size)
          : item.size || JSON.stringify(item.variant?.selectedSize || dbVariant.sizes),
      discount_id: dbVariant.discounts?.discount_id || dbVariant.discount_key || null,
    };
  });

  return { items, variantsById, subtotal, promoDiscount };
}

/** A pricing failure the caller should answer with 400 (not 500). */
export class PricingError extends Error {}
