-- EcoTrack AI: usage date on activity entries (signed-in daily usage log).
-- Run after 0001, 0002 and 0003. Backward compatible: the column is nullable; rows created before this
-- migration keep null and the app dates them by created_at in the user's local time.
-- Row level security on activity_entries is row-based, so the existing policies (0001, scoped to
-- authenticated with (select auth.uid()) in 0002) cover the new column. No grants change, and anon still
-- has none. Rows are still removed with the auth user (on delete cascade from 0001).
-- footprint_snapshots needs no change: from this release each signed-in snapshot describes one usage
-- date (reporting_period 'day', snapshot_date = usage date). Its "delete own snapshots" policy (0003)
-- already allows the "Remove my usage data" action to delete them.

alter table public.activity_entries
  add column usage_date date;

comment on column public.activity_entries.usage_date is
  'Calendar date the usage was logged for (the user''s local date). Null for rows created before 0004.';

create index activity_entries_account_usage_date_idx
  on public.activity_entries (account_id, usage_date desc);

comment on column public.footprint_snapshots.snapshot_date is
  'Usage date this daily snapshot describes (reporting_period ''day'' since 0004).';
