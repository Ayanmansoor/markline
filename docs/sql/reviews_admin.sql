-- =====================================================================
-- Reviews managed from the CMS (add / edit / hide / delete)
--
-- Why: reviews added by the admin are not tied to a customer account,
-- so they need their own reviewer name, and the admin needs a way to
-- hide a review without deleting it.
--
-- What it changes (nothing else):
--   A. new column reviews.reviewer_name (text, up to 60 characters)
--      -> the name shown on the website. Empty = "Verified Customer".
--   B. new column reviews.is_published (true / false, default true)
--      -> false hides the review on the website.
--   C. reviews.user_id may be empty (admin reviews have no customer).
--
-- No review is changed or deleted: every existing review stays shown
-- (is_published = true) with the same text and rating.
-- Run in the Supabase SQL editor ONE STEP AT A TIME, in order.
-- =====================================================================


-- ---------------------------------------------------------------------
-- STEP 1: READ-ONLY CHECK. Write the numbers down.
-- ---------------------------------------------------------------------
  select count(*) as reviews from public.reviews;

  select column_name, data_type, is_nullable
  from information_schema.columns
  where table_schema = 'public' and table_name = 'reviews'
  order by ordinal_position;
  -- expect: no reviewer_name and no is_published yet


-- ---------------------------------------------------------------------
-- STEP 2: BACKUP (a copy table, kept until you delete it).
-- Expect the same count as step 1.
-- ---------------------------------------------------------------------
  create table if not exists public.reviews_backup_admin as
    select * from public.reviews;

  select count(*) as backup_rows from public.reviews_backup_admin;


-- ---------------------------------------------------------------------
-- STEP 3: DRY RUN. Makes the change, shows the result, then UNDOES it
-- (ROLLBACK). Nothing is kept.
-- Expect: same review count as step 1, all of them is_published = true,
-- user_id is_nullable = YES, and the notice "long name refused as expected".
-- ---------------------------------------------------------------------
begin;
  alter table public.reviews add column if not exists reviewer_name text;
  alter table public.reviews add column if not exists is_published boolean not null default true;
  alter table public.reviews alter column user_id drop not null;

  alter table public.reviews drop constraint if exists reviews_reviewer_name_check;
  alter table public.reviews add constraint reviews_reviewer_name_check
    check (reviewer_name is null or char_length(reviewer_name) <= 60);

  select count(*) as reviews,
         count(*) filter (where is_published) as shown
  from public.reviews;

  select column_name, is_nullable from information_schema.columns
  where table_schema = 'public' and table_name = 'reviews'
    and column_name in ('user_id', 'reviewer_name', 'is_published');

  do $$
  begin
    begin
      update public.reviews set reviewer_name = repeat('x', 61)
      where id = (select id from public.reviews limit 1);
      if found then
        raise exception 'TEST FAILED: a 61-character name was accepted';
      end if;
      raise notice 'no reviews yet, long-name test skipped';
    exception when check_violation then
      raise notice 'long name refused as expected';
    end;
  end $$;
rollback;


-- ---------------------------------------------------------------------
-- STEP 4: RUN FOR REAL (same as step 3, with COMMIT).
-- ---------------------------------------------------------------------
begin;
  alter table public.reviews add column if not exists reviewer_name text;
  alter table public.reviews add column if not exists is_published boolean not null default true;
  alter table public.reviews alter column user_id drop not null;

  alter table public.reviews drop constraint if exists reviews_reviewer_name_check;
  alter table public.reviews add constraint reviews_reviewer_name_check
    check (reviewer_name is null or char_length(reviewer_name) <= 60);

  comment on column public.reviews.reviewer_name is 'Name shown on the website. Empty = "Verified Customer".';
  comment on column public.reviews.is_published is 'false = hidden on the website (set in the CMS).';
commit;


-- ---------------------------------------------------------------------
-- STEP 5: VERIFY. Expect the same review count as step 1, all shown.
-- ---------------------------------------------------------------------
  select count(*) as reviews,
         count(*) filter (where is_published) as shown
  from public.reviews;

  select column_name, data_type, is_nullable, column_default
  from information_schema.columns
  where table_schema = 'public' and table_name = 'reviews'
    and column_name in ('user_id', 'reviewer_name', 'is_published');


-- ---------------------------------------------------------------------
-- UNDO (only if needed). Removes the two new columns.
-- Run only while there are NO admin reviews without a customer
-- (user_id empty); otherwise delete those first.
-- ---------------------------------------------------------------------
-- begin;
--   alter table public.reviews drop constraint if exists reviews_reviewer_name_check;
--   alter table public.reviews drop column if exists reviewer_name;
--   alter table public.reviews drop column if exists is_published;
--   alter table public.reviews alter column user_id set not null;
-- commit;
--
-- When everything works for a few days, delete the backup:
-- drop table if exists public.reviews_backup_admin;
