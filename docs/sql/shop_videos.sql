-- =====================================================================
-- "Shop By Videos": link each video to a product
-- For the EXISTING table public.shop_videos (managed in the CMS).
--
-- What this does:
--   * adds ONE optional column, product_id (empty for all current rows)
--   * adds a read rule so the website can read ACTIVE videos
-- What this does NOT do:
--   * it does not change or delete any existing row or column
--   * it does not change RLS on/off, and does not affect the CMS saving videos
--
-- Run each STEP separately in the Supabase SQL editor, in order.
-- =====================================================================


-- ---------------------------------------------------------------------
-- STEP 1 - Read-only check (changes nothing). Note down the results.
-- Expected:
--   total_rows / active_rows  = your current numbers (write them down)
--   has_product_id            = false
--   product_id_type           = bigint or integer  (if uuid: STOP, tell Claude)
--   rls_enabled               = true or false (either is fine)
-- ---------------------------------------------------------------------
select
  (select count(*) from public.shop_videos)                        as total_rows,
  (select count(*) from public.shop_videos where is_active)         as active_rows,
  exists (select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'shop_videos'
             and column_name = 'product_id')                        as has_product_id,
  (select data_type from information_schema.columns
    where table_schema = 'public' and table_name = 'product'
      and column_name = 'id')                                       as product_id_type,
  (select relrowsecurity from pg_class
    where oid = 'public.shop_videos'::regclass)                     as rls_enabled;

-- Existing rules on the table (read-only). Just for reference.
select policyname, cmd, roles from pg_policies
 where schemaname = 'public' and tablename = 'shop_videos';


-- ---------------------------------------------------------------------
-- STEP 2 - Add the column and the read rule (one transaction: all or nothing)
-- ---------------------------------------------------------------------
begin;

alter table public.shop_videos
  add column if not exists product_id bigint
  references public.product(id) on delete set null;   -- if a product is deleted, the video stays, just unlinked

create index if not exists shop_videos_active_sort_idx
  on public.shop_videos (is_active, sort_order);

-- Website (public key) may READ active videos. This only allows reading;
-- it never blocks anything. (If RLS is off, it simply has no effect.)
drop policy if exists "Public can read active shop videos" on public.shop_videos;
create policy "Public can read active shop videos"
  on public.shop_videos
  for select
  to anon, authenticated
  using (is_active = true);

commit;


-- ---------------------------------------------------------------------
-- STEP 3 - Verify (read-only)
-- total_rows and active_rows must be EXACTLY the same as in STEP 1.
-- linked_rows is 0 until you link products.
-- ---------------------------------------------------------------------
select
  (select count(*) from public.shop_videos)                         as total_rows,
  (select count(*) from public.shop_videos where is_active)          as active_rows,
  (select count(*) from public.shop_videos where product_id is not null) as linked_rows;


-- ---------------------------------------------------------------------
-- STEP 4 - Link ONE video to a product (test)
-- Replace 1 with the video id (from the CMS or the preview below)
-- and the slug with the product's slug. A wrong slug changes 0 rows (safe).
-- Expected result: "UPDATE 1"
-- ---------------------------------------------------------------------
update public.shop_videos
   set product_id = (select id from public.product where slug = 'REPLACE-WITH-PRODUCT-SLUG')
 where id = 1
   and exists (select 1 from public.product where slug = 'REPLACE-WITH-PRODUCT-SLUG');


-- ---------------------------------------------------------------------
-- STEP 5 - Preview what the website will show (read-only)
-- Active videos in order, with the linked product (empty = no product card).
-- ---------------------------------------------------------------------
select v.id, v.sort_order, v.is_active, v.internal_url,
       p.name as product_name, p.slug as product_slug
  from public.shop_videos v
  left join public.product p on p.id = v.product_id
 order by v.sort_order, v.id;


-- ---------------------------------------------------------------------
-- UNDO (only if you want to remove this completely)
-- Removes the read rule, the index and the product links.
-- The videos themselves (internal_url, sort_order, is_active) are NOT touched.
-- ---------------------------------------------------------------------
-- begin;
-- drop policy if exists "Public can read active shop videos" on public.shop_videos;
-- drop index if exists public.shop_videos_active_sort_idx;
-- alter table public.shop_videos drop column if exists product_id;
-- commit;
