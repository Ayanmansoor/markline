-- =====================================================================
-- Delivery slabs + Cash on Delivery settings for public.configuration
--
-- Why: Razorpay Magic Checkout takes the delivery charge from OUR shipping
-- URL (custom websites cannot use the Shiprocket slab). So the CMS must hold
-- the full rule: several delivery slabs, COD on/off and a COD fee.
--
-- What it changes (nothing else):
--   A. new column shipping_slabs (jsonb list), default []  -> empty
--   B. new column cod_enabled (true/false),     default true -> COD stays on
--   C. new column cod_charge (rupees),          default 0    -> no COD fee
--   D. shipping_charge_mode may now also be 'SLABS'
--
-- The existing row keeps working exactly as today: its mode stays 'FIXED',
-- COD stays on, COD fee 0. Slabs are used only after you choose "Slabs" in
-- the CMS. No row is deleted. Run in the Supabase SQL editor ONE STEP AT A
-- TIME, in order.
--
-- Slab format (one entry per slab, sorted by up_to):
--   [{"up_to": 1200, "charge": 79}, {"up_to": 2000, "charge": 70}]
--   = order value up to ₹1,200 -> ₹79; up to ₹2,000 -> ₹70; above -> FREE.
--   A last slab with "up_to": null means "and above" (no free delivery).
-- =====================================================================


-- ---------------------------------------------------------------------
-- STEP 1: READ-ONLY CHECK. Write the numbers down.
-- ---------------------------------------------------------------------
select id, shipping_enabled, free_delivery_enabled, free_delivery_min_amount,
       shipping_charge, shipping_charge_mode
from public.configuration
order by id;
-- expect: one row (id 3), mode FIXED

select column_name
from information_schema.columns
where table_schema = 'public' and table_name = 'configuration'
  and column_name in ('shipping_slabs', 'cod_enabled', 'cod_charge');
-- expect: no rows

select conname, pg_get_constraintdef(oid) as rule
from pg_constraint
where conrelid = 'public.configuration'::regclass and contype = 'c';
-- expect: configuration_shipping_mode_check (FIXED, DISTANCE) and configuration_tax_rate_check


-- ---------------------------------------------------------------------
-- STEP 2: DRY RUN. Makes the change, shows the result, then UNDOES it
-- (ROLLBACK). Nothing is kept.
-- Expect: same rows as step 1, plus shipping_slabs = [], cod_enabled = true,
-- cod_charge = 0, and the test row below accepted.
-- ---------------------------------------------------------------------
begin;
  alter table public.configuration
    add column if not exists shipping_slabs jsonb not null default '[]'::jsonb,
    add column if not exists cod_enabled boolean not null default true,
    add column if not exists cod_charge numeric(10, 2) not null default 0;

  alter table public.configuration drop constraint if exists configuration_shipping_slabs_check;
  alter table public.configuration add constraint configuration_shipping_slabs_check
    check (jsonb_typeof(shipping_slabs) = 'array');

  alter table public.configuration drop constraint if exists configuration_cod_charge_check;
  alter table public.configuration add constraint configuration_cod_charge_check
    check (cod_charge >= 0);

  alter table public.configuration drop constraint if exists configuration_shipping_mode_check;
  alter table public.configuration add constraint configuration_shipping_mode_check
    check (shipping_charge_mode = any (array['FIXED'::text, 'DISTANCE'::text, 'SLABS'::text]));

  select id, shipping_charge_mode, shipping_slabs, cod_enabled, cod_charge
  from public.configuration order by id;

  -- one-record test on a copy of the values, still inside the dry run
  update public.configuration
     set shipping_slabs = '[{"up_to":1200,"charge":79},{"up_to":2000,"charge":70}]'::jsonb,
         shipping_charge_mode = 'SLABS', cod_charge = 70
   where id = (select min(id) from public.configuration);
  select id, shipping_charge_mode, shipping_slabs, cod_charge from public.configuration order by id;
rollback;


-- ---------------------------------------------------------------------
-- STEP 3: THE REAL CHANGE. Same as step 2 without the test update (COMMIT).
-- All or nothing: if any line fails, nothing is changed. Safe to run twice.
-- ---------------------------------------------------------------------
begin;
  alter table public.configuration
    add column if not exists shipping_slabs jsonb not null default '[]'::jsonb,
    add column if not exists cod_enabled boolean not null default true,
    add column if not exists cod_charge numeric(10, 2) not null default 0;

  alter table public.configuration drop constraint if exists configuration_shipping_slabs_check;
  alter table public.configuration add constraint configuration_shipping_slabs_check
    check (jsonb_typeof(shipping_slabs) = 'array');

  alter table public.configuration drop constraint if exists configuration_cod_charge_check;
  alter table public.configuration add constraint configuration_cod_charge_check
    check (cod_charge >= 0);

  alter table public.configuration drop constraint if exists configuration_shipping_mode_check;
  alter table public.configuration add constraint configuration_shipping_mode_check
    check (shipping_charge_mode = any (array['FIXED'::text, 'DISTANCE'::text, 'SLABS'::text]));

  comment on column public.configuration.shipping_slabs is
    'Delivery slabs, used when shipping_charge_mode = SLABS. [{"up_to": rupees or null, "charge": rupees}], sorted by up_to. Above the last up_to: free.';
  comment on column public.configuration.cod_enabled is 'Cash on Delivery offered (website and Magic Checkout).';
  comment on column public.configuration.cod_charge is 'Extra fee in rupees for Cash on Delivery orders. 0 = no fee.';
commit;


-- ---------------------------------------------------------------------
-- STEP 4: VERIFY (read-only). Expect: mode unchanged (FIXED), slabs [],
-- cod_enabled true, cod_charge 0.
-- ---------------------------------------------------------------------
select id, shipping_charge_mode, shipping_charge, free_delivery_min_amount,
       shipping_slabs, cod_enabled, cod_charge
from public.configuration order by id;


-- =====================================================================
-- UNDO (only if needed). First set the mode back to FIXED in the CMS (or
-- the update below), because the old rule does not allow 'SLABS'.
-- =====================================================================
-- begin;
--   update public.configuration set shipping_charge_mode = 'FIXED' where shipping_charge_mode = 'SLABS';
--   alter table public.configuration drop constraint if exists configuration_shipping_mode_check;
--   alter table public.configuration add constraint configuration_shipping_mode_check
--     check (shipping_charge_mode = any (array['FIXED'::text, 'DISTANCE'::text]));
--   alter table public.configuration drop constraint if exists configuration_shipping_slabs_check;
--   alter table public.configuration drop constraint if exists configuration_cod_charge_check;
--   alter table public.configuration
--     drop column if exists shipping_slabs,
--     drop column if exists cod_enabled,
--     drop column if exists cod_charge;
-- commit;
