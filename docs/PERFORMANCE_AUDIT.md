# Markline performance audit

Date: 17 December 2026. Code audited at commit `48772e3`. No application code was changed.

## Summary

The site is slow for three main reasons:

1. **Images are far too large.** The 12 homepage preload images that could be measured add up to about 55 MB. Single product photos are 5–7 MB PNGs.
2. **No page is cached.** One cookie read in the root layout forces every page to be rebuilt on the server for every visitor, including the privacy policy.
3. **Product content is missing from the server HTML.** Pages do run on the server, but product images, and on the product page the title, price and buy button, only appear after JavaScript loads.

Fix these three first. The other findings matter less.

## How this was measured

- Read the routes, layout, contexts, data layer and main storefront components.
- Requested public pages on shopmarkline.in three times each and inspected headers, HTML, JavaScript and a sample of images.
- Ran production builds in a separate copy with placeholder settings. `.env` was not read.

Not measured: Lighthouse scores, Core Web Vitals from real users, checkout, logged-in pages in a browser, and database query plans. Timings come from one machine and will vary.

## Measurements from the live site

| Page | Time to first byte (3 runs) | HTML, uncompressed | JavaScript, gzipped | Cache |
|---|---|---|---|---|
| `/` | 0.85–2.73 s | 533 KB | 376 KB | MISS, `no-store` |
| `/products/women` | 0.65–1.10 s | 413 KB | 400 KB | MISS, `no-store` |
| `/product/[slug]` | 0.87–3.10 s | 248 KB | 451 KB | MISS, `no-store` |
| `/collections/women` | 0.57–0.62 s | 417 KB | 399 KB | MISS, `no-store` |
| `/new-arrivals` | 0.75–0.95 s | 165 KB | not measured | MISS, `no-store` |
| `/privacy-policy` | 0.59–0.62 s | 167 KB | 362 KB | MISS, `no-store` |

JavaScript excludes Google Tag Manager, Meta Pixel and reCAPTCHA, which load on top.

The privacy policy is plain text, yet it ships 362 KB of JavaScript. That is the fixed cost the shared layout adds to every page.

## SSR and CSR: what each page really does

In Next.js, a `'use client'` component still renders on the server first. The problem is content that waits for `useEffect`, because that never reaches the server HTML.

"Now" is the build result today. "Without the cookie read" was tested by removing that one call and adding a 5-minute revalidate, then rebuilding.

| Route | Now | Without the cookie read | What is in the server HTML | What waits for the browser |
|---|---|---|---|---|
| `/` | SSR every request | Static, 5 min | Banners, text, prices | Product card images, correct mobile banner |
| `/product/[slug]` | SSR every request | Still dynamic, needs `generateStaticParams` | SEO text, structured data, related product names | **Images, title, price, sizes, buy button** |
| `/products/[slug]` | SSR every request | Still dynamic, uses `?page=` | Names, prices, links | All product images |
| `/collections/[group]` | SSR every request | Still dynamic, uses `?page=` | Names, prices, links | All product images |
| `/collections/[group]/[collection]` | SSR every request | Still dynamic, uses `?page=` | Same component pattern as above | All product images |
| `/shop-by/[occasion]` | SSR every request | Still dynamic, needs `generateStaticParams` | Same component pattern as above | All product images |
| `/search` | SSR every request | Dynamic, correct for search | Names, prices | Images, then searches again |
| `/collections` | SSR every request | Static, 5 min | Collections and banners | Correct mobile banner, where used |
| `/new-arrivals` | SSR every request | Static, 5 min | Hero and text; no product links found | Products |
| `/blogs` | SSR every request | Static, 5 min | Articles | Entrance animations |
| `/blogs/[slug]` | SSR every request | Still dynamic, needs `generateStaticParams` | Article | Product images |
| `/about-us` | SSR, `force-dynamic` | Still dynamic, remove the flag | Text | Product list (fetches the full catalogue) |
| Policies, contact, feedback | SSR every request | Static | Everything | Form behaviour |
| `/carts` | SSR every request | Static shell | Suggested products | Cart contents (correct) |
| `/wishlist`, `/user` | SSR every request | Static shell | Shell | User data (correct) |
| `/user/order/[id]` | SSR every request | Dynamic | Shell | User data (correct) |

Static routes went from 5 to 22 in that test build.

## Critical findings

### C1. Images are unoptimised originals

Product, banner and collection images use plain `<img>` tags pointing at full-size files. They get no resizing, no WebP or AVIF, and no `srcset`. A phone downloads the same file as a desktop.

| Image | Dimensions | Size |
|---|---|---|
| Homepage banner | 2752×1536 | 8.5 MB |
| Homepage banner | 3583×1184 | 8.4 MB |
| Wedding banner | 3200×1344 | 7.1 MB |
| Product photo (heels) | 1856×2304 | 6.9 MB |
| Product photo (heels) | 2048×2048 | 5.7 MB |
| A similar product photo, already JPEG | – | 38 KB |

- The homepage tells the browser to preload 13 images at once. The 12 that responded total about 55 MB; the other timed out after 20 seconds.
- Some of these are shown as 85-pixel thumbnails (`components/Pages/Home.page.tsx:351`).
- Image caching already works: the CDN returns HIT with a 30-day lifetime. Only file size is wrong.

**Fix**
1. Serve resized WebP/AVIF, using either `next/image` (the host is already allowed in `next.config.mjs`) or Cloudflare Image Resizing. Cloudflare suits the current CDN; check the cost of either at your traffic.
2. Set a correct `sizes` value for cards, gallery and banners.
3. Mark only the first banner, or the first product photo, as high priority. Lazy-load the rest.
4. Compress on upload in the admin, so new 6 MB PNGs stop arriving.

Places to change: `ProductCard.tsx`, `ProductMain.tsx`, `Hero.tsx`, `Home.page.tsx:228, 279, 351`, `CollectionCard.tsx`, `MiniCellectionCard.tsx`, `MegamanuCard.tsx`, `CummonMegaManu.tsx`, `ProductQuickViewDialog.tsx`.

### C2. One cookie read disables caching for the whole site

`app/layout.tsx:177` calls `getServerUserAddresses()`, which reads cookies (`lib/serverAddress.ts`). Reading cookies in the root layout makes every page below it dynamic.

It also runs for a small benefit. `UserAddressProvider` already fetches addresses in the browser when the server supplies none.

The layout waits for this call and four database queries before sending anything, so the `loading.tsx` screen cannot appear early. For logged-in users, the call adds an authentication request and an address query to every full page load.

**Fix**
1. Remove the call from the root layout. If checkout needs addresses immediately, load them there.
2. Add a revalidate time. **Do not skip this:** without it, pages become static but keep old prices until the next deploy.
3. Wrap header, collections, configuration and discounts in `unstable_cache` with tags, and have the admin call `revalidateTag` when data changes.
4. Add `generateStaticParams` to product, blog and occasion pages.
5. For `?page=` listings, cache the query. These pages can stay dynamic and still be fast.

### C3. The product page has no product in its server HTML

On the live product page tested, the server HTML had no `<h1>`, no product photo and no buy button.

The cause is state that starts empty and is filled in `useEffect`:

- `components/Pages/Product.page.tsx:51` sets the selected variant in an effect, and the buy panel renders only once it exists.
- `components/Product/ProductMain.tsx:39` then sets the images in a second effect.

Shoppers wait for 451 KB of JavaScript before the photo even starts downloading. Crawlers that do not run JavaScript miss the main content.

**Fix:** start with the first variant, `useState(product.product_variants[0])`, and calculate images with `useMemo`.

### C4. Product cards are sent as "No Image"

`components/Common/ProductCard.tsx:35, 68` has the same problem. On live `/products/women`, all 16 cards arrived with the text "No Image". The homepage had 18 of them and search had 13.

**Fix:** calculate images with `useMemo` instead of `useState` and `useEffect`.

## High-priority findings

### H1. The server may be far from your customers

Response headers show requests entering in Mumbai (`bom1`) and the page code running in Washington DC (`iad1`). The database region was not checked.

**Fix:** check the Supabase region first. If it is in India or Singapore, move Vercel functions to match. If it is in the US, keep functions there and rely on caching, because functions should sit next to the database.

### H2. 362 KB of shared JavaScript on every page

| Shared chunk | Gzipped |
|---|---|
| React and Next.js | 98 KB |
| Supabase | 48 KB |
| Swiper and React Query | 42 KB |
| Axios, Radix, toasts, class merging | 41 KB |
| Framer Motion | 38 KB |
| Firebase (two chunks, one shared with React Query) | 36 KB |
| Zod and React Hook Form | 28 KB |

**Fix**
- Load the login dialog on first click. It brings in Framer Motion and form code through `NavUser`.
- Load Firebase only after the user agrees to notifications.
- Replace the newsletter form's Zod and React Hook Form with a plain email input.
- Replace the Swiper header ticker with CSS.
- Use `fetch` instead of Axios in browser code.
- On the product page, load Fancybox (38 KB) when a photo is clicked, and remove the unused `razorpay` server import (`ProductAbout.tsx:16`).
- On the order page, load the PDF generator on click. It accounts for over 120 KB.

### H3. Too much data is sent to the page

Queries use `select("*")` with nested brands, collections, variants and discounts. The homepage embeds 388 KB of data in its HTML, and listings embed about 287 KB. Product groups are fetched in full, then cut to 10 in the browser.

**Fix:** select only the fields a card needs (id, name, slug, price, MRP, first two images, colours, discount), and limit groups in the query.

### H4. Repeated and one-after-another queries

| Where | Problem |
|---|---|
| `/` , `/collections`, `/products/[slug]`, `/shop-by` | Collections fetched in the layout and again in the page |
| `/collections/[group]/[collection]` | Four queries run in sequence; products, banners and collections could partly run together |
| `/collections/[group]`, `/products/[slug]` | Two independent queries run in sequence |
| `/blogs/[slug]` | `getblog` runs twice, with up to five sequential queries each time |
| `/shop-by/[occasion]` | Metadata loads every product in the occasion to read its title |
| `/search` | One typed search can run up to three full queries (`SearchPage.tsx:41, 42, 59`) |
| `/search` with no text | Loads 60 full products |

**Fix:** use `Promise.all`, wrap shared functions in React `cache()`, and let search use only the server result.

### H5. Listings can download the whole catalogue

Listing pages load 16 products from the server. If a shopper returns after 60 seconds, React Query refetches using functions that ignore paging (`Products.page.tsx:103`, `CollectionPage.tsx:88`, `GenderPage.tsx:101`). The full catalogue response is 238 KB today and grows with every product.

This is also a visible bug: the page can change from 16 products to all of them. In addition, colour, size and price filters only search the 16 products on the current page.

**Fix:** remove these client queries, and put filters in the URL so the database applies them.

### H6. The homepage loads every banner for both devices

`Hero.tsx:17` assumes desktop, then switches after JavaScript runs. Phones request the desktop banner first, then the mobile one. Every slide is set to load immediately.

**Fix:** use `<picture>` with media queries, and load only the first slide eagerly.

## Medium-priority findings

| # | Finding | Fix |
|---|---|---|
| M1 | `OrderConfirm.tsx:29` checks localStorage 10 times a second, on every page | Dispatch an event when the order completes |
| M2 | The desktop mega menu fetches best sellers on every page, including on phones where it is hidden (`MegaManu.tsx:80`) | Fetch on hover |
| M3 | A 7 MB video autoplays on the homepage (`LeatestCollection.tsx:53, 59`) | Compress, add a poster, play only when visible |
| M4 | `/about-us` uses a 10 MB image and a 3 MB video | Compress both |
| M5 | The notification permission prompt appears on page load (`lib/firebase/client.ts:47`) | Ask after a user action, such as placing an order |
| M6 | reCAPTCHA wraps the whole app (`app/Provider.tsx:30`) | Load it only with forms |
| M7 | Two unused Geist fonts (131 KB) are preloaded on every page | Remove them |
| M8 | Cart and wishlist contexts give every consumer a new value on each change, so all product cards re-render | Memoise the value; split actions from data |
| M9 | Each product card mounts its own Swiper and quick-view dialog | Share one dialog; use CSS scroll-snap |
| M10 | The sitemap is built only at deploy time, so new products are missing until then | Add `revalidate` to `app/sitemap.ts` |
| M11 | Search uses `ilike '%text%'` on five columns | Add a trigram or full-text index as the catalogue grows |

## Clean-up

- A debug `alert()` can appear to customers when a wishlist save fails (`Contexts/wishlist.tsx:186`), and `Hero.tsx` contains a red DEBUG banner.
- About 60 `console.log` lines remain, including one that prints the notification token.
- 17 component files appear to be unused.
- About 35 MB of large files in `public/` appear to be unused. They do not slow pages down, only deploys.

## Recommended order of work

| Phase | Work | Findings | Risk |
|---|---|---|---|
| 1 | Render product images and buy panel on the server | C3, C4 | Low |
| 2 | Resize and convert images; fix banner loading | C1, H6, M3, M4 | Low |
| 3 | Remove the cookie read; add caching and revalidation | C2, H1, M10 | Medium: check price and stock freshness |
| 4 | Trim queries and remove duplicate fetches | H3, H4, H5, M2 | Medium: test filters and paging |
| 5 | Reduce shared JavaScript | H2, M5, M6, M7 | Medium: test login, forms and notifications |
| 6 | Clean-up | M1, M8, M9, M11, unused files | Low |

After each phase, rerun the build and the live measurements, and compare them with the tables above.

## Suggested targets

| Measure | Now | Target |
|---|---|---|
| Homepage preloaded images | About 55 MB | Under 300 KB |
| Time to first byte, cached pages | 0.6–2.7 s | Under 0.2 s |
| Shared JavaScript | 362 KB | Under 200 KB |
| Homepage HTML | 533 KB | Under 150 KB |
| "No Image" cards in server HTML | 16 of 16 | 0 |
| Largest Contentful Paint | Not measured | Under 2.5 s |

## Decisions needed

1. How long may a price or banner be out of date: 5 minutes, or instant updates triggered from the admin?
2. Which image service: Cloudflare Image Resizing or Vercel's optimiser?
3. Which region is the Supabase database in?
