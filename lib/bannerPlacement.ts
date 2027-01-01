// Where a HomeBanner row shows. Column "placement" (docs/sql/banner_placement.sql):
//   HOME        home page only (collection_id is only where the banner links to)
//   COLLECTION  only on its collection's page
//   BOTH        both
// Rows without the column (SQL not run yet) keep the old behaviour:
// home always, and the collection page when linked to a collection.

export type BannerPage = "HOME" | "COLLECTION";

export function bannerShowsOn(banner: { placement?: string | null; collection_id?: number | string | null } | null | undefined, page: BannerPage): boolean {
  if (!banner) return false;
  const placement = String(banner.placement || "").toUpperCase();
  const linked = banner.collection_id !== null && banner.collection_id !== undefined && banner.collection_id !== "";
  if (!placement) return page === "HOME" ? true : linked;
  if (page === "HOME") return placement === "HOME" || placement === "BOTH";
  return linked && (placement === "COLLECTION" || placement === "BOTH");
}

/** True when the banner is linked to a collection that is disabled in the CMS (is_show = false). Needs collection.is_show in the query. */
export function bannerCollectionHidden(banner: { collection?: { is_show?: boolean | null } | null } | null | undefined): boolean {
  return banner?.collection?.is_show === false;
}
