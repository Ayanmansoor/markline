-- =====================================================================
-- Product story column for public.product
--
-- Why: the product page gets a "story" area under Details (highlight
-- with features, every-angle photos, wear-it-with, ...). Its content is
-- written per product in the CMS "Story" tab and kept in ONE column.
--
-- What it changes (nothing else):
--   A. new column product.story (jsonb), empty (NULL) on every product
--   B. a rule: when filled, it must be a JSON object and under 100 KB
--
-- No product row is changed or deleted. A product with an empty story
-- looks exactly as today. Run in the Supabase SQL editor ONE STEP AT A
-- TIME, in order.
--
-- Shape the CMS will save (for reference; the database only checks the
-- two rules above):
--   {
--     "enabled": true,
--     "sections": [
--       { "id": "...", "type": "highlight", "enabled": true, "eyebrow": "...",
--         "title": "...", "image": "...", "features": [{ "title": "...", "text": "..." }] },
--       { "id": "...", "type": "gallery", ... },
--       { "id": "...", "type": "pairs_with", ... }
--     ]
--   }
-- =====================================================================


-- ---------------------------------------------------------------------
-- STEP 1: READ-ONLY CHECK. Write the numbers down.
-- ---------------------------------------------------------------------
  select count(*) as products from public.product;

  select column_name
  from information_schema.columns
  where table_schema = 'public' and table_name = 'product' and column_name = 'story';
  -- expect: no rows


-- ---------------------------------------------------------------------
-- STEP 2: DRY RUN. Makes the change, shows the result, then UNDOES it
-- (ROLLBACK). Nothing is kept.
-- Expect: same product count as step 1, the column listed, the test
-- story accepted, and two notices "refused as expected".
-- ---------------------------------------------------------------------
begin;
  alter table public.product add column if not exists story jsonb;

  alter table public.product drop constraint if exists product_story_check;
  alter table public.product add constraint product_story_check
    check (story is null or (jsonb_typeof(story) = 'object' and octet_length(story::text) <= 100000));

  select count(*) as products, count(story) as with_story from public.product;

  select column_name, data_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'product' and column_name = 'story';

  -- one-record test, still inside the dry run
  update public.product
     set story = '{"enabled":true,"sections":[{"id":"t1","type":"highlight","enabled":true,"title":"Test"}]}'::jsonb
   where id = (select id from public.product order by id limit 1);
  select id, name, story from public.product where story is not null;

  -- these two must be refused: expect two notices "refused as expected"
  do $$
  declare target public.product.id%type := (select id from public.product order by id limit 1);
  begin
    begin
      update public.product set story = '[1,2]'::jsonb where id = target;
      raise notice 'LIST STORY WAS ACCEPTED: stop and report';
    exception when check_violation then raise notice 'list story: refused as expected';
    end;
    begin
      update public.product set story = jsonb_build_object('t', repeat('x', 120000)) where id = target;
      raise notice 'OVERSIZED STORY WAS ACCEPTED: stop and report';
    exception when check_violation then raise notice 'oversized story: refused as expected';
    end;
  end $$;
rollback;


-- ---------------------------------------------------------------------
-- STEP 3: THE REAL CHANGE (same as the dry run, without the tests).
-- ---------------------------------------------------------------------
begin;
  alter table public.product add column if not exists story jsonb;

  alter table public.product drop constraint if exists product_story_check;
  alter table public.product add constraint product_story_check
    check (story is null or (jsonb_typeof(story) = 'object' and octet_length(story::text) <= 100000));

  comment on column public.product.story is 'Product page story (CMS Story tab): {enabled, sections[]}. NULL = no story.';
commit;


-- ---------------------------------------------------------------------
-- STEP 4: VERIFY. Expect the same product count as step 1, with_story = 0.
-- ---------------------------------------------------------------------
select count(*) as products, count(story) as with_story from public.product;

select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'product' and column_name = 'story';
-- expect: 1 row, jsonb


-- ---------------------------------------------------------------------
-- UNDO (only if needed). Removes the column and every story in it.
-- Do NOT run after stories were written: they would be lost.
-- ---------------------------------------------------------------------
-- begin;
--   alter table public.product drop constraint if exists product_story_check;
--   alter table public.product drop column if exists story;
-- commit;
