-- EcoTrack AI: user profiles (name) and per-user carbon footprint history.
-- Run after 0001 and 0002. Conventions follow 0002: RLS on, policies `to authenticated`
-- using (select auth.uid()), no privileges for `anon`, cascade from auth.users.

-- Profiles (one row per account). The sign-up form sends the name as auth user metadata
-- (`display_name`); the trigger below copies it here, so the row exists even before a session does.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create policy "select own profile"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy "insert own profile"
  on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy "update own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
-- No delete policy: the row is removed with the auth user (on delete cascade).

revoke all on public.profiles from anon;
grant select, insert, update on public.profiles to authenticated;

-- Creates the profile when an auth user is created. security definer runs as the function owner
-- so the insert is not blocked by RLS; search_path is pinned so the function cannot be hijacked.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 80), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Accounts created before this migration get an empty profile (name unknown).
insert into public.profiles (id)
select id from auth.users
on conflict (id) do nothing;

-- Footprint history. One row per account, reporting period and UTC day, replaced as the user's
-- entries change that day. The primary key makes a client upsert idempotent, so replaying the
-- offline sync queue never creates duplicates.
create table public.footprint_snapshots (
  account_id uuid not null references auth.users(id) on delete cascade,
  reporting_period text not null check (reporting_period in ('day', 'week', 'month', 'year')),
  snapshot_date date not null,
  total_kg_co2e numeric not null check (total_kg_co2e >= 0),
  -- {"electricity": 0, "transportation": 0, "products": 0, "waste": 0}
  category_subtotals jsonb not null,
  -- {"categories": [{id,label,kgCo2e,percentOfTotal}], "entries": [... top 5 ...]}
  top_contributors jsonb not null,
  entry_count integer not null default 0 check (entry_count >= 0),
  excluded_entry_count integer not null default 0 check (excluded_entry_count >= 0),
  factor_table_version text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (account_id, reporting_period, snapshot_date)
);
alter table public.footprint_snapshots enable row level security;

create policy "select own snapshots"
  on public.footprint_snapshots for select to authenticated
  using (account_id = (select auth.uid()));
create policy "insert own snapshots"
  on public.footprint_snapshots for insert to authenticated
  with check (account_id = (select auth.uid()));
create policy "update own snapshots"
  on public.footprint_snapshots for update to authenticated
  using (account_id = (select auth.uid()))
  with check (account_id = (select auth.uid()));
create policy "delete own snapshots"
  on public.footprint_snapshots for delete to authenticated
  using (account_id = (select auth.uid()));

create index footprint_snapshots_account_id_idx
  on public.footprint_snapshots (account_id, snapshot_date desc);

revoke all on public.footprint_snapshots from anon;
grant select, insert, update, delete on public.footprint_snapshots to authenticated;
