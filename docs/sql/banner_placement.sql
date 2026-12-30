-- =====================================================================
-- Banner placement for public."HomeBanner"
--
-- Why: collection_id did two jobs. It is the link target of a home
-- banner AND it made the banner show on that collection page. So a home
-- banner linked to a collection also showed (cropped) on the collection
-- page. The new column says WHERE a banner shows:
--   HOME        home page only (collection_id is only the link)
--   COLLECTION  only on the page of its collection (collection_id)
--   BOTH        home page and its collection page (today's behaviour)
--
-- What it changes (nothing else):
--   A. new column "HomeBanner".placement (text, never empty)
--   B. existing rows keep today's behaviour:
--        linked to a collection  -> BOTH
--        not linked              -> HOME
--   C. a rule: only HOME / COLLECTION / BOTH are allowed.
--      (The CMS asks for a collection when COLLECTION or BOTH is chosen.
--      Not a database rule on purpose: deleting a collection empties the
--      banner link, and such a rule would block that delete.)
--
-- No banner is deleted. The website looks the same right after this.
-- Run in the Supabase SQL editor ONE STEP AT A TIME, in order.
-- =====================================================================


-- ---------------------------------------------------------------------
-- STEP 1: READ-ONLY CHECK. Write the numbers down.
-- ---------------------------------------------------------------------
  select count(*)                                   as banners,
         count(*) filter (where collection_id is not null) as linked_to_collection,
         count(*) filter (where collection_id is null)     as not_linked
  from public."HomeBanner";

  select column_name
  from information_schema.columns
  where table_schema = 'public' and table_name = 'HomeBanner' and column_name = 'placement';
  -- expect: no rows


-- ---------------------------------------------------------------------
-- STEP 2: BACKUP of the current banners (a copy table, kept until you
-- delete it). Expect the same count as "banners" in step 1.
-- ---------------------------------------------------------------------
  create table if not exists public."HomeBanner_backup_placement" as
    select * from public."HomeBanner";

  select count(*) as backup_rows from public."HomeBanner_backup_placement";


-- ---------------------------------------------------------------------
-- STEP 3: DRY RUN. Makes the change, shows the result, then UNDOES it
-- (ROLLBACK). Nothing is kept.
-- Expect: BOTH = linked_to_collection and HOME = not_linked from
-- step 1, COLLECTION = 0, and the notice "unknown placement refused as expected".
-- ---------------------------------------------------------------------
begin;
  alter table public."HomeBanner" add column if not exists placement text;

  update public."HomeBanner"
     set placement = case when collection_id is not null then 'BOTH' else 'HOME' end
   where placement is null;

  alter table public."HomeBanner" alter column placement set default 'HOME';
  alter table public."HomeBanner" alter column placement set not null;

  alter table public."HomeBanner" drop constraint if exists "HomeBanner_placement_check";
  alter table public."HomeBanner" add constraint "HomeBanner_placement_check"
    check (placement in ('HOME', 'COLLECTION', 'BOTH'));

  select placement, count(*) from public."HomeBanner" group by placement order by placement;

  -- one-record tests, still inside the dry run
  do $$
  begin
    begin
      insert into public."HomeBanner"(name, placement) values ('placement test', 'SIDEBAR');
      raise exception 'TEST FAILED: unknown placement was accepted';
    exception when check_violation then
      raise notice 'unknown placement refused as expected';
    end;
  end $$;
rollback;


-- ---------------------------------------------------------------------
-- STEP 4: RUN FOR REAL (same as step 3, with COMMIT).
-- ---------------------------------------------------------------------
begin;
  alter table public."HomeBanner" add column if not exists placement text;

  update public."HomeBanner"
     set placement = case when collection_id is not null then 'BOTH' else 'HOME' end
   where placement is null;

  alter table public."HomeBanner" alter column placement set default 'HOME';
  alter table public."HomeBanner" alter column placement set not null;

  alter table public."HomeBanner" drop constraint if exists "HomeBanner_placement_check";
  alter table public."HomeBanner" add constraint "HomeBanner_placement_check"
    check (placement in ('HOME', 'COLLECTION', 'BOTH'));

  comment on column public."HomeBanner".placement is
    'Where the banner shows: HOME, COLLECTION (its collection page) or BOTH.';
commit;


-- ---------------------------------------------------------------------
-- STEP 5: VERIFY. Expect the same numbers as step 3, and the banner
-- count unchanged from step 1.
-- ---------------------------------------------------------------------
  select placement, count(*) from public."HomeBanner" group by placement order by placement;

  select count(*) as banners from public."HomeBanner";

  select column_name, data_type, is_nullable, column_default
  from information_schema.columns
  where table_schema = 'public' and table_name = 'HomeBanner' and column_name = 'placement';


-- ---------------------------------------------------------------------
-- UNDO (only if needed). Removes the column; banners go back to the old
-- behaviour. The old website code ignores the column, so this is safe.
-- ---------------------------------------------------------------------
-- begin;
--   alter table public."HomeBanner" drop constraint if exists "HomeBanner_placement_check";
--   alter table public."HomeBanner" drop column if exists placement;
-- commit;
--
-- When everything works for a few days, delete the backup:
-- drop table if exists public."HomeBanner_backup_placement";
