import { calculateVariantPrice } from "@/lib/pricing";
import { getCloudflareImageUrl, safeJsonParse } from "@/lib/utils";

/**
 * One video for the "Shop By Videos" section.
 * Built from a `shop_videos` row (internal_url, sort_order, is_active, optional product_id)
 * with its product joined in by lib/shopVideos.ts.
 */
export interface ShopVideo {
  id: number;
  video_url: string;
  product?: any | null;
}

// ---------------------------------------------------------------------------
// Cloudinary helpers: the CMS uploads videos to Cloudinary, which can resize the
// video and make a poster image just by changing the URL. Other URLs are used as-is.
// ---------------------------------------------------------------------------

const CLOUDINARY_VIDEO = /^(https?:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\/)(.+)$/i;
// A Cloudinary transformation segment, e.g. "f_auto,q_auto" or "w_480"
const TRANSFORM_SEGMENT = /^[a-z]{1,3}_[^/,]*(,[a-z]{1,3}_[^/,]*)*$/i;

function splitCloudinary(url: string): { base: string; rest: string } | null {
  const m = url.match(CLOUDINARY_VIDEO);
  if (!m) return null;
  // Drop the transformations already in the URL, keep version + public id.
  const parts = m[2].split("/");
  while (parts.length > 1 && TRANSFORM_SEGMENT.test(parts[0])) parts.shift();
  return { base: m[1], rest: parts.join("/") };
}

/** Video URL at a given width (Cloudinary only; other URLs unchanged). */
export function getVideoUrl(url: string, width: number): string {
  const c = splitCloudinary(url);
  if (!c) return getCloudflareImageUrl(url);
  return `${c.base}f_auto,q_auto,w_${width}/${c.rest}`;
}

/** First-frame poster image for a Cloudinary video; undefined for other URLs. */
export function getVideoPoster(url: string, width: number): string | undefined {
  const c = splitCloudinary(url);
  if (!c) return undefined;
  const rest = /\.[a-z0-9]+$/i.test(c.rest) ? c.rest.replace(/\.[a-z0-9]+$/i, ".jpg") : `${c.rest}.jpg`;
  return `${c.base}so_0,q_auto,w_${width}/${rest}`;
}

// ---------------------------------------------------------------------------
// Product info shown under / on top of a video
// ---------------------------------------------------------------------------

export interface VideoProductInfo {
  name: string;
  slug: string;
  url: string;
  thumbnail: string;
  finalPrice: number;
  mrp: number;
  savingsPercent: number;
  variant: any;
  images: any[];
}

/** Name, link, first image and price of the product under a video (null if no product). */
export function getVideoProductInfo(product: any): VideoProductInfo | null {
  if (!product?.slug) return null;
  const variant = product.product_variants?.[0];
  const images: any[] = Array.isArray(variant?.image_url)
    ? variant.image_url
        .map((item: any) => (typeof item === "string" ? safeJsonParse(item) : item))
        .filter(Boolean)
    : [];
  const price = calculateVariantPrice(variant || {}, variant?.discounts);
  return {
    name: product.name || "",
    slug: product.slug,
    url: `/product/${product.slug}`,
    thumbnail: images[0]?.image_url ? getCloudflareImageUrl(images[0].image_url) : "",
    finalPrice: price.finalPrice,
    mrp: price.mrp,
    savingsPercent: Math.round(price.totalSavingsPercent),
    variant,
    images,
  };
}

export const formatINR = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
