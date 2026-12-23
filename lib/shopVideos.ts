import { mysupabase } from "@/Supabase/SupabaseConfig";
import type { ShopVideo } from "@/components/ShopVideos/shopVideoUtils";

/**
 * Active "Shop By Videos" rows from the `shop_videos` table (managed in the CMS),
 * in sort_order, each with its product (if `product_id` is set).
 *
 * Works whether or not the optional `product_id` column exists yet.
 * Any error returns [] so the home page never breaks; the section is then hidden.
 */
export async function getShopVideos(limit = 20): Promise<ShopVideo[]> {
  try {
    const { data: rows, error } = await mysupabase
      .from("shop_videos")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true })
      .limit(limit);

    if (error) {
      console.error("[getShopVideos]", error.message);
      return [];
    }

    const videos = (rows || []).filter((r: any) => typeof r?.internal_url === "string" && r.internal_url.trim());

    const productIds = Array.from(
      new Set(videos.map((r: any) => r.product_id).filter((id: any) => id !== null && id !== undefined))
    );

    const productsById = new Map<string, any>();
    if (productIds.length > 0) {
      const { data: products, error: productError } = await mysupabase
        .from("product")
        .select("*, product_variants (*, discounts:discount_key (*))")
        .in("id", productIds);
      if (productError) {
        console.error("[getShopVideos] products:", productError.message);
      }
      (products || []).forEach((p: any) => productsById.set(String(p.id), p));
    }

    return videos.map((r: any) => ({
      id: r.id,
      video_url: r.internal_url.trim(),
      product: r.product_id != null ? productsById.get(String(r.product_id)) ?? null : null,
    }));
  } catch (err: any) {
    console.error("[getShopVideos]", err?.message || err);
    return [];
  }
}
