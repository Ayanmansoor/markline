import { cache } from "react";
import { bannerCollectionHidden, bannerShowsOn } from "@/lib/bannerPlacement";
import { ProductsProps, ReviewProps } from "@/types/interfaces";
import { mysupabase } from "./SupabaseConfig";
import axios from "axios";

async function getAllBlogs() {
  try {
    const { data: blogs, error } = await mysupabase
      .from("blogs")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      console.error("Error fetching blogs:", error.message);
      return [];
    }
    return blogs || [];
  } catch (error) {
    console.error("Exception in getAllBlogs:", error);
    return [];
  }
}

async function getblog(slug: string) {
  try {
    if (!slug) return null;
    const { data: blog, error } = await mysupabase
      .from("blogs")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();

    if (error || !blog) {
      if (error) console.error("Error fetching blog by slug:", error.message);
      return null;
    }

    let products: any[] = [];
    let relatedBlogs: any[] = [];

    // 1. Fetch only products associated with this blog in blog_products
    try {
      const { data: bpRows, error: bpError } = await mysupabase
        .from("blog_products")
        .select("product_id")
        .eq("blog_id", blog.id);

      if (bpRows && bpRows.length > 0) {
        const productIds = bpRows.map((r: any) => r.product_id);
        const { data: productData, error: prodError } = await mysupabase
          .from("product")
          .select("*,brands(*),collection(*),product_variants(*,discounts:discount_key(*))")
          .in("id", productIds);

        if (prodError) {
          console.error("Error fetching associated products:", prodError.message);
        }
        products = productData || [];
      }
    } catch (err) {
      console.error("Error fetching blog products:", err);
    }

    // 2. Fetch only related blogs associated with this blog in related_blogs
    try {
      const { data: rbRows, error: rbError } = await mysupabase
        .from("related_blogs")
        .select("related_blog_id, tags")
        .eq("blog_id", blog.id);

      if (rbRows && rbRows.length > 0) {
        const relatedIds = rbRows.map((r: any) => r.related_blog_id);
        const { data: relBlogs, error: relBlogError } = await mysupabase
          .from("blogs")
          .select("*")
          .in("id", relatedIds);

        if (relBlogError) {
          console.error("Error fetching associated related blogs:", relBlogError.message);
        }
        relatedBlogs = relBlogs || [];
      }
    } catch (err) {
      console.error("Error fetching related blogs:", err);
    }

    return {
      ...blog,
      products,
      relatedBlogs,
    };
  } catch (error) {
    console.error("Exception in getblog:", error);
    return null;
  }
}

async function getSingleBlogWithDetails(slug: string) {
  return await getblog(slug);
}

async function getAllCollectionsBaseOnType(type: string) {
  const { data: collections, error } = await mysupabase
    .from("collection")
    .select("*")
    .eq("type", type)
    .not("is_show", "is", false);
  if (collections) {
    return collections;
  } else {
    return new Error(error.message);
  }
}

async function getAllCollectionsBaseOnTypeForSeo(type: string) {
  const { data: collections, error } = await mysupabase
    .from("collection")
    .select("*")
    .eq("type", type)
    .not("is_show", "is", false);
  if (collections) {
    return collections;
  } else {
    return new Error(error.message);
  }
}

async function getAllCollectionsBaseOnGender(gender: string) {
  const { data: collections, error } = await mysupabase
    .from("collection")
    .select("*")
    .eq("gender", gender.toUpperCase())
    .not("is_show", "is", false);
  if (collections) {
    return collections;
  } else {
    return new Error(error.message);
  }
}

async function getHighlighteProducts() {
  const { data, error } = await mysupabase.from("productsHighlighter").select(`
      *,
      product (
        *,
        product_variants (*)
      )
    `);

  if (error) throw error;
  return data;
}

async function getCollectionBaseOnTypeAndOccuation(type: string, slug: string) {
  const { data, error } = await mysupabase
    .from("collection")
    .select(
      `
      *,
      product (
        *,
        product_variants (*)
      )
    `
    )
    .eq("type", type)
    .not("is_show", "is", false)
    .eq("slug", slug);

  if (error) {
    console.error("Error fetching collections:", error);
    return [];
  }

  return data;
}

async function getAllCollectionOccuation() {
  const { data, error } = await mysupabase
    .from("collection")
    .select(
      `
      *,
      product (
        *,
        product_variants (*)
      )
    `
    )
    .eq("type", "occasion")
    .not("is_show", "is", false);

  if (error) {
    console.error("Error fetching collections:", error);
    return [];
  }

  return data;
}

async function getAllBanner() {
  try {
    const { data: homebanner, error } = await mysupabase
      .from("HomeBanner")
      .select("*, collection:collection_id(id, name, slug, gender, is_show)")
      .eq("isEnable", true);

    if (error) {
      console.error("Error fetching HomeBanner:", error.message);
      return [];
    }
    return (homebanner || []).filter((b: any) => b.is_promotion !== true && Boolean(b.image_url) && !bannerCollectionHidden(b) && bannerShowsOn(b, "HOME"));
  } catch (error) {
    console.error("Error in getAllBanner:", error);
    return [];
  }
}

async function getBannerBaseonSlug(slug: string) {
  const { data: banner, error } = await mysupabase
    .from("HomeBanner")
    .select("*")
    .eq("slug", slug);

  if (banner) {
    return banner;
  } else {
    return new Error(error.message);
  }
}

async function getAllTrendingProducts() {
  const { data: trendings, error } = await mysupabase
    .from("trendings")
    .select("*,product(* , product_variants(*))");
  if (trendings) {
    return trendings;
  } else {
    return new Error(error.message);
  }
}

async function getAllNewArrivalProducts() {
  const { data: newArrivals, error } = await mysupabase
    .from("product")
    .select("*,brands(*),collection(*),product_variants(*,discounts:discount_key(*))")
    .eq("is_new_arrival", true)
    .order("created_at", { ascending: false });
  if (newArrivals) {
    return { data: newArrivals };
  } else {
    return { data: [] };
  }
}

async function getAllNewCollections() {
  const { data: newCollections, error } = await mysupabase
    .from("collection")
    .select("*")
    .eq("is_new_collection", true)
    .not("is_show", "is", false);
  if (newCollections) {
    return newCollections;
  } else {
    return new Error(error.message);
  }
}

const getProductData = cache(async function getProductData(slug: string) {
  try {
    const { data: product, error } = await mysupabase
      .from("product")
      .select(
        `
    *,
    brand:brands(*),
    product_variants (
      *,
      discounts:discount_key (*)
    )
    `
      )
      .eq("slug", slug)
      .single();

    if (error) {
      console.error("Supabase error:", error.message);
      return null;
    }

    return product;
  } catch (error) {
    console.error("Error fetching product:", error);
    return null;
  }
});

async function getPromotionalBanners() {
  try {
    const { data, error } = await mysupabase
      .from("HomeBanner")
      .select("*, collection:collection_id(id, name, slug, gender, is_show)")
      .eq("isEnable", true)
      .eq("is_promotion", true);

    if (error) {
      throw new Error(error.message);
    }
    return (data || []).filter((b: any) => Boolean(b.image_url) && !bannerCollectionHidden(b));
  } catch (error) {
    console.error("Error fetching promotional banners:", error);
    return [];
  }
}

async function getBannersByCollectionId(collectionId: number | string) {
  try {
    if (!collectionId) return [];
    const { data, error } = await mysupabase
      .from("HomeBanner")
      .select("*, collection:collection_id(id, name, slug, gender, is_show)")
      .eq("isEnable", true)
      .eq("collection_id", collectionId);

    if (error) {
      throw new Error(error.message);
    }
    return (data || []).filter((b: any) => Boolean(b.image_url) && !bannerCollectionHidden(b) && bannerShowsOn(b, "COLLECTION"));
  } catch (error) {
    console.error("Error fetching banners for collection:", error);
    return [];
  }
}

async function getCollectionOverviewBanners() {
  try {
    const { data, error } = await mysupabase
      .from("HomeBanner")
      .select("*, collection:collection_id(id, name, slug, gender, is_show)")
      .eq("isEnable", true)
      .not("collection_id", "is", null)
      .limit(50);

    if (error) {
      throw new Error(error.message);
    }
    return (data || []).filter((b: any) => Boolean(b.image_url) && !bannerCollectionHidden(b) && bannerShowsOn(b, "COLLECTION")).slice(0, 3);
  } catch (error) {
    console.error("Error fetching collection overview banners:", error);
    return [];
  }
}
async function getProductBaseOnCollection(slug: string) {
  try {
    if (!slug) return null;

    const isGender = ["MEN", "WOMEN", "KIDS"].includes(slug);

    if (isGender) {
      const { data, error } = await mysupabase
        .from("product")
        .select(
          `
          *,
          brands(*),
          collection(*),
          product_variants (
              *,
              discounts:discount_key (*)
          )
        `
        )
        .eq("gender", slug);

      if (error) throw new Error(error.message);
      return data;
    }

    // First fetch collection ID based on slug
    const { data: collectionData, error: collectionError } = await mysupabase
      .from("collection")
      .select("id")
      .eq("slug", slug)
      .single();

    if (collectionError) throw new Error(collectionError.message);
    if (!collectionData) return [];

    // Now fetch products using collection_key
    const { data: products, error: productError } = await mysupabase
      .from("product")
      .select(
        `
        *,
        brands(*),
        collection(*),
        product_variants (
              *,
              discounts:discount_key (*)
          )
      `
      )
      .eq("collection_key", collectionData.id);

    if (productError) throw new Error(productError.message);
    return products;
  } catch (error) {
    console.error("Error fetching collection-based product:", error);
    return null;
  }
}

async function getRelatedProducts(product: ProductsProps, slug: string) {
  if (!product) return [];

  const { data: relatedProducts, error } = await mysupabase
    .from("product")
    .select(
      `
      *,
      product_variants(
        *,
          discounts:discount_key (*)
      )
    `
    )
    .or(
      `brand_key.eq.${product?.brand_key},collection_key.eq.${product?.collection_key}`
    )
    .neq("slug", slug)
    .limit(6);

  if (error) {
    console.error("Error fetching related products:", error.message);
    return [];
  }

  return relatedProducts;
}

async function getcollection(slug: string) {
  if (!slug) {
    return null;
  }
  const { data: collection, error } = await mysupabase
    .from("collection")
    .select("*")
    .eq("slug", slug)
    .single();

  if (error) {
    return new Error(error.message);
  }
  return collection;
}

// post request

async function getCurrentUserOrders(userId: string) {
  try {
    const [ordersResult, addressResult] = await Promise.all([
      mysupabase
        .from("orders")
        .select(`
          *,
          address:address_id(*),
          order_items(
            *,
            product:product_id(id, name, image_url, image_urls, slug),
            variant:variant_id(id, image_url)
          )
        `)
        .eq("user_id", userId)
        // Unfinished Magic Checkout drafts (popup closed without paying) are not orders yet
        .or("payment_method.is.null,payment_method.neq.MAGIC")
        .order("created_at", { ascending: false }),
      mysupabase
        .from("address")
        .select("*")
        .eq("user_id", userId)
    ]);

    if (ordersResult.error) {
      console.error('Supabase error fetching user orders:', ordersResult.error);
    }
    if (addressResult.error) {
      console.error('Supabase error fetching user addresses:', addressResult.error);
    }

    return {
      orders: ordersResult.data || [],
      address: addressResult.data || [],
    };
  } catch (error) {
    console.error('Error fetching user orders:', error);
    return { orders: [], address: [] };
  }
}

async function getCurrentUserSingleOrder(userId: string, orderId: string) {
  try {
    const { data: orderData, error } = await mysupabase
      .from("orders")
      .select(`
        *,
        address:address_id(*),
        order_items(
          *,
          product:product_id(*),
          variant:variant_id(*)
        ),
        shipments(*)
      `)
      .eq("user_id", userId)
      .eq("id", orderId)
      .maybeSingle();

    if (error) {
      console.error('Supabase error fetching single order:', error);
      return new Error(error.message);
    }
    return {
      order: orderData,
      orders: orderData ? [orderData] : [],
    };
  } catch (error) {
    console.error('Error fetching single order:', error);
  }
}

async function getSelectedAddress(userId: string | undefined) {
  const { data: address, error } = await mysupabase
    .from("address")
    .select("*")
    .eq("user_id", userId)
    .eq("is_selected", true)
    .maybeSingle();

  if (error) {
    return new Error(error.message);
  }
  return address;
}

async function updateCurrentUserAddress(userId: string, updatedAddress: any) {
  try {
    const { data, error } = await mysupabase
      .from("address")
      .update(updatedAddress)
      .eq("user_id", userId)
      .select();

    if (error) {
      return new Error(error.message);
    }
    return data;
  } catch (error) {
    console.error('Error updating address:', error);
  }
}

// new

async function getAllCollectionWithProducts(gender: string) {
  try {
    const { data, error } = await mysupabase
      .from("collection")
      .select(
        `
    *,
    product:product(
      *,
      product_variants(*)
    )
  `
      )
      .eq("gender", gender)
      .eq("is_show", true);

    if (error) {
      return new Error(error.message);
    }
    return data;
  } catch (error) {
    console.error('Error fetching collection with products:', error);
  }
}
async function getaudience(audience: string) {
  try {
    const { data, error } = await mysupabase
      .from("audience")
      .select("*")
      .eq("name", audience);

    if (error) {
      return new Error(error.message);
    }
    return data[0];
  } catch (error) {
    console.error('Error fetching audience:', error);
  }
}

async function getAllAudience() {
  try {
    const { data, error } = await mysupabase.from("audience").select("*");

    if (error) {
      return new Error(error.message);
    }
    return data;
  } catch (error) {
    console.error('Error fetching all audience:', error);
  }
}

async function getsearchProducts(query: string) {
  let data, error;

  if (query.trim()) {
    // If search query exists, filter products
    ({ data, error } = await mysupabase
      .from("product")
      .select(
        `
        *,
       product_variants (
          *,
          discounts:discount_key (*)
        )
      `
      )
      .or(
        `name.ilike.%${query}%,description.ilike.%${query}%,materials_used.ilike.%${query}%,seoTitle.ilike.%${query}%,seoDescription.ilike.%${query}%`
      )
      .order("created_at", { ascending: false }));
  } else {
    ({ data, error } = await mysupabase
      .from("product")
      .select(
        `
        *,
        product_variants (
          *,
          discounts:discount_key (*)
        )
      `
      )
      .order("created_at", { ascending: false })
      .limit(60));
  }

  if (error) {
    console.error("query error:", error);
    return [];
  }

  return data ?? [];
}

const fetchGroupOfProducts = async (type?: string) => {
  try {
    const response = await axios.get(
      `/api/main/group-of-products?type=${type}`
    );

    return response.data;
  } catch (error) {
    console.error('Error fetching group of products:', error);
    throw new Error("Failed to fetch groups of products");
  }
};

const fetchGroupOfPRoductss = async () => {
  try {
    let query = mysupabase
      .from("group")
      .select(`
                id,
                heading,
                type,
                discription,
                url,
                urlText,
                products:product (
                    *,
                    product_variants (
                        *,
                    discounts:discount_key (*)
                    ) 
                )

            `);
    const { data, error } = await query;
    return data;
  } catch (error) {
    console.error('Error fetching group products:', error);
    throw new Error("Failed to fetch groups of products");
  }
}

async function getActiveDiscounts() {
  try {
    const { data, error } = await mysupabase
      .from("discounts")
      .select("*");

    if (error) {
      console.error("Error fetching discounts:", error.message);
      return [];
    }
    return data || [];
  } catch (error) {
    console.error("Error in getActiveDiscounts:", error);
    return [];
  }
}

async function getStoreConfiguration() {
  try {
    const { data, error } = await mysupabase
      .from("configuration")
      .select("*")
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error("Error fetching configuration:", error.message);
      return null;
    }

    console.log(data, "this is configuraion data ")
    return data;
  } catch (error) {
    console.error("Error in getStoreConfiguration:", error);
    return null;
  }
}

async function getSuggestedProducts(limit: number = 10) {
  try {
    const { data, error } = await mysupabase
      .from("product")
      .select(`
        *,
        product_variants (
          *,
          discounts:discount_key (*)
        )
      `)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      console.error("Error fetching suggested products:", error.message);
      return [];
    }
    return data || [];
  } catch (error) {
    console.error("Error in getSuggestedProducts:", error);
    return [];
  }
}

async function getAllProductsWithVariants() {
  try {
    if (typeof window === "undefined") {
      const { data, error } = await mysupabase
        .from("product")
        .select(`
          *,
          product_variants (
            *,
            discounts:discount_key (*)
          )
        `);
      if (error) {
        console.error("Supabase error fetching products on server:", error);
        return { valid: false, data: [] };
      }
      return { valid: true, data: data || [] };
    }

    const response = await axios.get("/api/main/getProducts");
    return response.data;
  } catch (error) {
    console.error('Error fetching group of products:', error);
    throw new Error("Failed to fetch groups of products");
  }
}

async function getAllCollections(type: string) {
  try {
    const response = await axios.get(`/api/main/collections?type=${type}`);

    return response.data;
  } catch (error) {
    console.error('Error fetching group of products:', error);
    throw new Error("Failed to fetch groups of products");
  }
}

async function getAllProductsbygender(gender: string) {
  try {
    const response = await axios.get(`/api/main/getProducts/${gender}`);

    return response.data;
  } catch (error) {
    console.error('Error fetching group of products:', error);
    throw new Error("Failed to fetch groups of products");
  }
}

async function getCollectionBaseOnGender(gender: string) {
  try {
    const response = await axios.get(`/api/main/collections/${gender}`);

    return response.data;
  } catch (error) {
    console.error('Error fetching group of products:', error);
    throw new Error("Failed to fetch groups of products");
  }
}
async function getProductDataSitemap() {
  try {
    const { data: product, error } = await mysupabase.from("product").select(
      `
    *,
    brand:brands(*),
    product_variants(*)
    `
    );

    if (error) {
      console.error("Supabase error:", error.message);
      return null;
    }

    return product;
  } catch (error) {
    console.error("Error fetching product:", error);
    return null;
  }
}



async function getAllHeader() {
  try {
    const { data, error } = await mysupabase.from("header").select("*").eq("isActive", true);

    if (error) {
      return new Error(error.message);
    }

    return data;
  } catch (error) {
    console.error('Error fetching header:', error);
  }
}

async function getReviews(productId: number) {
  try {
    const { data, error } = await mysupabase
      .from("reviews")
      .select(`*`)
      .eq("product_id", productId)
      .order("created_at", { ascending: false });

    if (error) throw error;

    // Hidden in the CMS (is_published = false) are left out. Rows from before the
    // column existed have no is_published and stay shown.
    return (data || [])
      .filter((review: any) => review.is_published !== false)
      .map((review: any) => ({
        ...review,
        user: {
          // Name typed in the CMS, otherwise the placeholder (auth.users cannot be joined here).
          name: (typeof review.reviewer_name === "string" && review.reviewer_name.trim()) || "Verified Customer",
          avatar_url: null
        }
      })) as unknown as ReviewProps[];
  } catch (error) {
    console.error("Error fetching reviews:", error);
    return [];
  }
}

async function addReview(reviewData: Partial<ReviewProps>) {
  try {
    const { data, error } = await mysupabase
      .from("reviews")
      .insert(reviewData)
      .select()
      .single();

    if (error) throw error;
    return data;
  } catch (error) {
    console.error("Error adding review:", error);
    throw error;
  }
}

async function uploadReviewImage(file: File) {
  try {
    const fileExt = file.name.split('.').pop();
    const fileName = `${Math.random()}-${Date.now()}.${fileExt}`;
    const filePath = `reviews/${fileName}`;

    const { data, error } = await mysupabase.storage
      .from('product-reviews')
      .upload(filePath, file);

    if (error) throw error;

    const { data: { publicUrl } } = mysupabase.storage
      .from('product-reviews')
      .getPublicUrl(filePath);

    return publicUrl;
  } catch (error) {
    console.error("Error uploading review image:", error);
    throw error;
  }
}

// ─────────────────────────────────────────────────────
// CART API
// ─────────────────────────────────────────────────────

async function getCartByUser(userId: string) {
  const { data, error } = await mysupabase
    .from('cart')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Error fetching cart:', error);
    return [];
  }
  return data || [];
}

async function upsertCartItem(row: {
  user_id: string;
  product_id: number;
  product_name: string;
  slug: string;
  gender?: string;
  variant_id: number;
  variant_sku?: string;
  variant_price: number;
  selected_color_name: string;
  selected_color_hex?: string;
  selected_size: string;
  selected_size_unit?: string;
  quantity: number;
  image_url?: string | null;
}) {
  const { data, error } = await mysupabase
    .from('cart')
    .upsert(row, { onConflict: 'user_id,variant_id,selected_color_name,selected_size' })
    .select()
    .single();

  if (error) {
    console.error('Error upserting cart item:', error);
    return null;
  }
  return data;
}

async function removeCartItem(userId: string, productId: number, colorName: string, size: string) {
  const { error } = await mysupabase
    .from('cart')
    .delete()
    .eq('user_id', userId)
    .eq('product_id', productId)
    .eq('selected_color_name', colorName)
    .eq('selected_size', size);

  if (error) {
    console.error('Error removing cart item:', error);
    return false;
  }
  return true;
}

async function updateCartItemQuantity(
  userId: string,
  productId: number,
  colorName: string,
  size: string,
  quantity: number
) {
  const { error } = await mysupabase
    .from('cart')
    .update({ quantity, updated_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('product_id', productId)
    .eq('selected_color_name', colorName)
    .eq('selected_size', size);

  if (error) {
    console.error('Error updating cart quantity:', error);
    return false;
  }
  return true;
}

async function clearCartByUser(userId: string) {
  const { error } = await mysupabase
    .from('cart')
    .delete()
    .eq('user_id', userId);

  if (error) {
    console.error('Error clearing cart:', error);
    return false;
  }
  return true;
}

// ─────────────────────────────────────────────────────
// WISHLIST API
// ─────────────────────────────────────────────────────

async function getWishlistByUser(userId: string) {
  const { data, error } = await mysupabase
    .from('wishlist')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Error fetching wishlist:', error);
    return [];
  }
  return data || [];
}

async function upsertWishlistItem(row: {
  user_id: string;
  product_id: number;
  name: string;
  slug: string;
  price?: number;
  discount_key?: string | null;
  discount_percent?: number | null;
  image_url?: string | null;
}) {
  const { data, error } = await mysupabase
    .from('wishlist')
    .upsert(row, { onConflict: 'user_id,product_id' })
    .select()
    .single();

  if (error) {
    console.error('Error upserting wishlist item:', error);
    return null;
  }
  return data;
}

async function removeWishlistItem(userId: string, productId: number) {
  const { error } = await mysupabase
    .from('wishlist')
    .delete()
    .eq('user_id', userId)
    .eq('product_id', productId);

  if (error) {
    console.error('Error removing wishlist item:', error);
    return false;
  }
  return true;
}

async function clearWishlistByUser(userId: string) {
  const { error } = await mysupabase
    .from('wishlist')
    .delete()
    .eq('user_id', userId);

  if (error) {
    console.error('Error clearing wishlist:', error);
    return false;
  }
  return true;
}

export {
  getAllBanner,
  getAllTrendingProducts,
  getAllNewArrivalProducts,
  getAllNewCollections,
  getProductData,
  getRelatedProducts,
  getPromotionalBanners,
  getBannersByCollectionId,
  getCollectionOverviewBanners,
  getProductBaseOnCollection,
  getAllBlogs,
  getblog,
  getSingleBlogWithDetails,
  getHighlighteProducts,
  getcollection,
  getCollectionBaseOnGender,
  getBannerBaseonSlug,
  getAllCollectionsBaseOnGender,
  getCurrentUserOrders,
  updateCurrentUserAddress,
  getSelectedAddress,
  getAllCollectionWithProducts,
  getAllCollectionsBaseOnType,
  getCollectionBaseOnTypeAndOccuation,
  getAllCollectionOccuation,
  getaudience,
  getAllCollectionsBaseOnTypeForSeo,
  getsearchProducts,
  getAllAudience,
  getCurrentUserSingleOrder,

  // actuall api code
  getAllProductsbygender,
  getAllCollections,
  getAllProductsWithVariants,
  getSuggestedProducts,
  getStoreConfiguration,
  getActiveDiscounts,
  fetchGroupOfProducts,
  getProductDataSitemap,

  fetchGroupOfPRoductss,

  getAllHeader,
  getReviews,
  addReview,
  uploadReviewImage,

  // Cart API
  getCartByUser,
  upsertCartItem,
  removeCartItem,
  updateCartItemQuantity,
  clearCartByUser,

  // Wishlist API
  getWishlistByUser,
  upsertWishlistItem,
  removeWishlistItem,
  clearWishlistByUser,
};
