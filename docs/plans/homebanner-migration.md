# Migration Plan: `collectionBanner` → `public."HomeBanner"`

## 1. Existing `collectionBanner` & `HomeBanner` Audit

### Current `collectionBanner` References Found
1. **[Supabase/SupabaseApi.ts](file:///c:/Users/Ayan/Documents/GitHub/markline/Supabase/SupabaseApi.ts)**
   - `getAllCollectionBanner()` (lines 285–301): `.from("collectionBanner").select("*").limit(3)`
   - `getPromotionalCollectionBanners()` (lines 303–319): `.from("collectionBanner").select("*").eq("home_promotional", true).eq("isEnable", true)`
   - `getCollectionBannerBaseOnGender(gender)` (lines 322–339): `.from("collectionBanner").select("*").eq("gender", gender).limit(3)`
2. **[app/page.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/app/page.tsx#L65-L73)**
   - Queries `HomeBanner` (`isEnable = true`) AND `collectionBanner` (`home_promotional = true`, `isEnable = true`).
3. **[app/(main)/collections/page.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/app/%28main%29/collections/page.tsx#L23-L26)** & **[components/Collections/Collection.page.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Collections/Collection.page.tsx#L60-L92)**
   - Queries `collectionBanner` (`.limit(3)`) and caches under `queryKey: ["collectionBanner"]`.
4. **[components/Pages/Trending.page.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Pages/Trending.page.tsx#L21-L48)**
   - Uses `useQuery({ queryKey: ["collectionBanner"], queryFn: getAllCollectionBanner })`.

### Collection-Specific Pages
- **[app/(main)/collections/[group]/[collection]/page.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/app/%28main%29/collections/%5Bgroup%5D/%5Bcollection%5D/page.tsx)** already fetches `collection.id` via `getCollectionData(slug)` (`cache()`), and renders [components/Collection/CollectionPage.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Collection/CollectionPage.tsx).

---

## 2. Target Schema (`public."HomeBanner"`)
Columns:
- `id`, `created_at`, `image_url`, `name`, `url`, `slug`
- `isMobile` (boolean | null)
- `isEnable` (boolean)
- `Is_multiple` (text | null — e.g. `'MULTIPLE'` / `'SINGLE'`)
- `is_promotion` (boolean | null)
- `collection_id` (nullable FK → `public.collection(id)`)

---

## 3. Implementation Plan

### A. TypeScript Types (`types/interfaces.ts`)
- Add `HomeBannerProps` interface with all `HomeBanner` columns plus optional `collection?: { id: number | string; name?: string; slug?: string; gender?: string } | null`.
- Add `resolveBannerHref(banner)` helper (in `lib/utils.ts`):
  - Returns `banner.url` if non-empty.
  - Otherwise, if `banner.collection?.slug`, returns `/collections/${(banner.collection.gender || "women").toLowerCase()}/${banner.collection.slug}`.
  - Otherwise returns `null` (renders image safely without broken links).

### B. Supabase Banner Service (`Supabase/SupabaseApi.ts`)
Replace `collectionBanner` queries with `HomeBanner` queries:
1. **`getAllBanner()`** — `.from("HomeBanner").select("*, collection:collection_id(id, name, slug, gender)").eq("isEnable", true)` (for Hero/general banners, filter `is_promotion !== true` so promotional-only banners don't duplicate in the top Hero).
2. **`getPromotionalBanners()`** (replacing `getPromotionalCollectionBanners()`) — `.from("HomeBanner").select("*, collection:collection_id(id, name, slug, gender)").eq("isEnable", true).eq("is_promotion", true)`.
3. **`getBannersByCollectionId(collectionId)`** — `.from("HomeBanner").select("*, collection:collection_id(id, name, slug, gender)").eq("isEnable", true).eq("collection_id", collectionId)` (strictly `collection_id = current collection ID`; `collection_id IS NULL` rows are never returned here).
4. **`getCollectionOverviewBanners()`** (replacing `getAllCollectionBanner()`) — `.from("HomeBanner").select("*, collection:collection_id(id, name, slug, gender)").eq("isEnable", true).not("collection_id", "is", null).limit(3)` (or general collection banners if none linked).
5. Remove obsolete `collectionBanner` functions (`getAllCollectionBanner`, `getPromotionalCollectionBanners`, `getCollectionBannerBaseOnGender`) once all callers are migrated.

### C. Homepage Integration (`app/page.tsx` & `components/Pages/Home.page.tsx`)
- In `app/page.tsx`: Fetch enabled `HomeBanner` rows **once** in `Promise.all` (selecting `*, collection:collection_id(id, name, slug, gender)` and `.eq("isEnable", true)`).
- Partition in `app/page.tsx` / `Home.page.tsx`:
  - **Top Hero (`<Hero />`) + Mobile Popup (`<OfferPopupDialog />`):** `HomeBanner` rows where `isEnable !== false` and `is_promotion !== true`.
  - **Middle of Home Page (`renderBannerSlot`):** **Only** `HomeBanner` rows where `isEnable !== false` and `is_promotion === true` (preserving `Is_multiple` 3-card grids and `isMobile` desktop/mobile pairing).
- Update React Query keys in `Home.page.tsx` from `["promotionalCollectionBanners"]` to `["homePromotionalBanners"]` hydrated with `initialPromotionalBanners`.

### D. Collection & Trending Pages
- **[app/(main)/collections/[group]/[collection]/page.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/app/%28main%29/collections/%5Bgroup%5D/%5Bcollection%5D/page.tsx) & [components/Collection/CollectionPage.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Collection/CollectionPage.tsx):**
  - Fetch `getBannersByCollectionId(collectionData.id)` on the server and pass `initialBanners` to `CollectionPage` (rendering `<Hero bannerImages={initialBanners} />` only when `initialBanners.length > 0`).
- **[app/(main)/collections/page.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/app/%28main%29/collections/page.tsx) & [components/Collections/Collection.page.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Collections/Collection.page.tsx):**
  - Switch from `collectionBanner` to `HomeBanner` (`queryKey: ["collectionHomeBanners"]`).
- **[components/Pages/Trending.page.tsx](file:///c:/Users/Ayan/Documents/GitHub/markline/components/Pages/Trending.page.tsx):**
  - Switch from `getAllCollectionBanner` / `["collectionBanner"]` to `getAllBanner` / `["homeBanners"]`.

### E. Mobile & Desktop Handling (`isMobile`) & Missing Images
- Preserve existing `isMobile = true` (mobile) and `isMobile = false` / `null` (desktop) behavior.
- Filter out any banner rows where `!banner.image_url` before rendering so missing image URLs never produce broken `<img>` elements.
- Use `resolveBannerHref(banner)` so external URLs open cleanly and missing `url` safely falls back to the linked collection route (or renders without a broken link).

