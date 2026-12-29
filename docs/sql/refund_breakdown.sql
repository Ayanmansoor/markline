-- =====================================================================
-- Refund breakdown columns for public.orders
--
-- Why: refunds are no longer always the full order total. For a customer
-- return, the real delivery cost, the real return pickup cost and the
-- Razorpay fee are deducted (our fault = full refund). The CMS saves what
-- was paid, each deduction and the amount sent back.
--
-- What it changes (nothing else):
--   A. refund_amount     numeric(10,2)  amount actually refunded (rupees)
--   B. refund_breakdown  jsonb          paid, each deduction, refund, who/when
--   C. refund_reference  text           Razorpay refund id, or UPI/bank ref (COD)
--   D. refunded_at       timestamptz    when the refund was made
--
-- All four are empty (NULL) on every existing order. No row is changed or
-- deleted. Run in the Supabase SQL editor ONE STEP AT A TIME, in order.
-- =====================================================================


-- ---------------------------------------------------------------------
-- STEP 1: READ-ONLY CHECK. Write the numbers down.
-- ---------------------------------------------------------------------
select count(*) as orders,
       count(*) filter (where refund_status = 'Processed') as refunded
from public.orders;

select column_name
from information_schema.columns
where table_schema = 'public' and table_name = 'orders'
  and column_name in ('refund_amount', 'refund_breakdown', 'refund_reference', 'refunded_at');
-- expect: no rows


-- ---------------------------------------------------------------------
-- STEP 2: DRY RUN. Makes the change, shows the result, then UNDOES it
-- (ROLLBACK). Nothing is kept.
-- Expect: same counts as step 1, the 4 columns listed, the test row
-- accepted, and two notices "refused as expected".
-- ---------------------------------------------------------------------
begin;
  alter table public.orders
    add column if not exists refund_amount numeric(10, 2),
    add column if not exists refund_breakdown jsonb,
    add column if not exists refund_reference text,
    add column if not exists refunded_at timestamptz;

  alter table public.orders drop constraint if exists orders_refund_amount_check;
  alter table public.orders add constraint orders_refund_amount_check
    check (refund_amount is null or refund_amount >= 0);

  alter table public.orders drop constraint if exists orders_refund_breakdown_check;
  alter table public.orders add constraint orders_refund_breakdown_check
    check (refund_breakdown is null or jsonb_typeof(refund_breakdown) = 'object');

  select count(*) as orders,
         count(*) filter (where refund_status = 'Processed') as refunded,
         count(refund_amount) as with_amount
  from public.orders;

  select column_name, data_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'orders'
    and column_name in ('refund_amount', 'refund_breakdown', 'refund_reference', 'refunded_at');

  -- one-record test, still inside the dry run
  update public.orders
     set refund_amount = 744.66,
         refund_breakdown = '{"paid":1068,"deductions":323.34,"refund":744.66}'::jsonb
   where id = (select id from public.orders order by created_at desc limit 1);
  select id, refund_amount, refund_breakdown from public.orders
   where refund_amount is not null;

  -- these two must be refused: expect two notices "refused as expected"
  do $$
  declare target public.orders.id%type := (select id from public.orders order by created_at desc limit 1);
  begin
    begin
      update public.orders set refund_amount = -1 where id = target;
      raise notice 'NEGATIVE AMOUNT WAS ACCEPTED: stop and report';
    exception when check_violation then raise notice 'negative amount: refused as expected';
    end;
    begin
      update public.orders set refund_breakdown = '[1,2]'::jsonb where id = target;
      raise notice 'LIST BREAKDOWN WAS ACCEPTED: stop and report';
    exception when check_violation then raise notice 'list breakdown: refused as expected';
    end;
  end $$;
rollback;


-- ---------------------------------------------------------------------
-- STEP 3: THE REAL CHANGE (same as the dry run, without the tests).
-- ---------------------------------------------------------------------
begin;
  alter table public.orders
    add column if not exists refund_amount numeric(10, 2),
    add column if not exists refund_breakdown jsonb,
    add column if not exists refund_reference text,
    add column if not exists refunded_at timestamptz;

  alter table public.orders drop constraint if exists orders_refund_amount_check;
  alter table public.orders add constraint orders_refund_amount_check
    check (refund_amount is null or refund_amount >= 0);

  alter table public.orders drop constraint if exists orders_refund_breakdown_check;
  alter table public.orders add constraint orders_refund_breakdown_check
    check (refund_breakdown is null or jsonb_typeof(refund_breakdown) = 'object');

  comment on column public.orders.refund_amount is 'Amount actually refunded, rupees (after deductions).';
  comment on column public.orders.refund_breakdown is 'Refund breakdown: paid, deductions (delivery, return pickup, payment fee), refund, who/when.';
  comment on column public.orders.refund_reference is 'Razorpay refund id, or UPI/bank reference for COD refunds.';
  comment on column public.orders.refunded_at is 'When the refund was made.';
commit;


-- ---------------------------------------------------------------------
-- STEP 4: VERIFY. Expect the same counts as step 1 and 4 columns, all empty.
-- ---------------------------------------------------------------------
select count(*) as orders,
       count(*) filter (where refund_status = 'Processed') as refunded,
       count(refund_amount) as with_amount
from public.orders;
-- expect: with_amount = 0

select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'orders'
  and column_name in ('refund_amount', 'refund_breakdown', 'refund_reference', 'refunded_at');
-- expect: 4 rows


-- ---------------------------------------------------------------------
-- UNDO (only if needed). Removes the 4 columns and their data.
-- Do NOT run after real refunds were recorded: that breakdown would be lost.
-- ---------------------------------------------------------------------
-- begin;
--   alter table public.orders drop constraint if exists orders_refund_amount_check;
--   alter table public.orders drop constraint if exists orders_refund_breakdown_check;
--   alter table public.orders
--     drop column if exists refund_amount,
--     drop column if exists refund_breakdown,
--     drop column if exists refund_reference,
--     drop column if exists refunded_at;
-- commit;
