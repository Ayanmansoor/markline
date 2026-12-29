-- =====================================================================
-- Razorpay Magic Checkout: database changes for public.orders
-- Plan: docs/plans/razorpay-magic-checkout.md
--
-- What it changes (nothing else):
--   A. adds one empty column  orders.checkout_details (jsonb)
--      -> phone/address typed in the Razorpay popup, Razorpay fees,
--         abandoned-checkout info. Existing rows get NULL.
--   B. lets orders.address_id be empty
--      -> a Magic draft order is saved before the customer picks an
--         address in the popup. Existing rows keep their address.
--
-- No row is updated or deleted. Both changes are instant (no table rewrite).
-- Run in the Supabase SQL editor ONE STEP AT A TIME, in order.
-- =====================================================================


-- ---------------------------------------------------------------------
-- STEP 1: READ-ONLY CHECK. Write the numbers down.
-- ---------------------------------------------------------------------
select
  (select count(*) from public.orders)                        as total_orders,
  (select count(*) from public.orders where address_id is null) as orders_without_address,  -- expect 0
  (select is_nullable from information_schema.columns
    where table_schema = 'public' and table_name = 'orders' and column_name = 'address_id') as address_id_nullable,  -- expect NO
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'orders' and column_name = 'checkout_details') as checkout_details_exists;  -- expect 0

-- Fixed-value rules on orders (CHECK constraints). Expect none that mention payment_method.
select conname, pg_get_constraintdef(oid) as rule
from pg_constraint
where conrelid = 'public.orders'::regclass and contype = 'c';

-- Allowed values of the two status types (for the record).
select enum_range(null::payment_status) as payment_status_values,
       enum_range(null::order_mode)     as order_mode_values;


-- ---------------------------------------------------------------------
-- STEP 2: DRY RUN. Makes the change, shows the result, then UNDOES it
-- (ROLLBACK). Nothing is kept. Expect: checkout_details_exists = 1,
-- address_id_nullable = YES, total_orders = same as step 1.
-- ---------------------------------------------------------------------
begin;
  alter table public.orders add column if not exists checkout_details jsonb;
  alter table public.orders alter column address_id drop not null;

  select
    (select count(*) from public.orders) as total_orders,
    (select is_nullable from information_schema.columns
      where table_schema = 'public' and table_name = 'orders' and column_name = 'address_id') as address_id_nullable,
    (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'orders' and column_name = 'checkout_details') as checkout_details_exists;
rollback;


-- ---------------------------------------------------------------------
-- STEP 3: THE REAL CHANGE. Same as step 2 but kept (COMMIT).
-- All or nothing: if any line fails, nothing is changed.
-- Safe to run twice.
-- ---------------------------------------------------------------------
begin;
  alter table public.orders add column if not exists checkout_details jsonb;
  comment on column public.orders.checkout_details is
    'Razorpay Magic Checkout data: popup contact/address, shipping and COD fee, promotions, abandoned info. NULL for Standard Checkout orders.';
  alter table public.orders alter column address_id drop not null;
commit;


-- ---------------------------------------------------------------------
-- STEP 4: VERIFY (read-only). total_orders must equal step 1;
-- orders_without_address must still be 0; nullable = YES; exists = 1.
-- ---------------------------------------------------------------------
select
  (select count(*) from public.orders)                          as total_orders,
  (select count(*) from public.orders where address_id is null) as orders_without_address,
  (select count(*) from public.orders where checkout_details is not null) as rows_with_details,  -- expect 0
  (select is_nullable from information_schema.columns
    where table_schema = 'public' and table_name = 'orders' and column_name = 'address_id') as address_id_nullable,
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'orders' and column_name = 'checkout_details') as checkout_details_exists;


-- =====================================================================
-- UNDO (only if you want to go back). Run U1 first and read it.
-- =====================================================================

-- U1 (read-only): orders that have no address. Before Magic goes live
-- this is 0. Afterwards these are Magic drafts / abandoned checkouts.
select id, user_id, payment_method, payment_status, created_at
from public.orders
where address_id is null
order by created_at desc;

-- U2: put things back. Fails safely (changes nothing) if U1 showed any
-- rows, because address_id cannot be required while some rows are empty.
-- In that case turn Magic off first and talk to Claude before deleting anything.
begin;
  alter table public.orders alter column address_id set not null;
  alter table public.orders drop column if exists checkout_details;
commit;
