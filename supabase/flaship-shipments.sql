-- Courier bookings through Flaship. Each order keeps the consignment number (CN) it was booked under,
-- the latest courier status and its tracking history, so the admin can follow it and the order's own
-- status moves on by itself. Run once in the Supabase SQL editor. Safe to run again.

alter table levish.orders
  add column if not exists courier_tracking text,
  add column if not exists courier_code text,
  add column if not exists courier_status text,
  add column if not exists courier_live_status text,
  add column if not exists courier_events jsonb not null default '[]'::jsonb,
  add column if not exists courier_booked_at timestamptz,
  add column if not exists courier_checked_at timestamptz;

create index if not exists orders_courier_tracking_idx on levish.orders (courier_tracking);

notify pgrst, 'reload schema';
