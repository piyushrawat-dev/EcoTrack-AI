-- EcoTrack AI: Remote_Store schema and Row_Level_Security policies.
-- Run by hand: Supabase dashboard > SQL Editor > New query > paste this file > Run.
-- Run once, on an empty project. Source: .kiro/specs/ecotrack-ai/design.md.
-- No privileges are granted to the `anon` role and no policy exists for it, so
-- unauthenticated requests match no rows. Every policy is anchored to auth.uid().

-- Activity entries
create table public.activity_entries (
  id uuid primary key,
  account_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('electricity', 'transportation', 'products', 'waste')),
  reporting_period text not null check (reporting_period in ('day', 'week', 'month', 'year')),
  quantity numeric not null check (quantity > 0),
  unit text not null,
  details jsonb not null,
  factor_table_version text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.activity_entries enable row level security;

create policy "select own entries"
  on public.activity_entries for select
  using (account_id = auth.uid());

create policy "insert own entries"
  on public.activity_entries for insert
  with check (account_id = auth.uid());

create policy "update own entries"
  on public.activity_entries for update
  using (account_id = auth.uid())
  with check (account_id = auth.uid());

create policy "delete own entries"
  on public.activity_entries for delete
  using (account_id = auth.uid());

-- User settings (one row per account)
create table public.user_settings (
  account_id uuid primary key references auth.users(id) on delete cascade,
  reporting_period text not null default 'month',
  color_scheme text not null default 'system' check (color_scheme in ('light', 'dark', 'system')),
  dismissed_recommendation_ids text[] not null default '{}',
  ai_explanations_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

create policy "select own settings"
  on public.user_settings for select using (account_id = auth.uid());

create policy "insert own settings"
  on public.user_settings for insert with check (account_id = auth.uid());

create policy "update own settings"
  on public.user_settings for update
  using (account_id = auth.uid()) with check (account_id = auth.uid());

create policy "delete own settings"
  on public.user_settings for delete using (account_id = auth.uid());

create index activity_entries_account_id_idx on public.activity_entries (account_id);

-- Grants: only the signed-in role may touch these tables (RLS still applies).
revoke all on public.activity_entries from anon;
revoke all on public.user_settings from anon;
grant select, insert, update, delete on public.activity_entries to authenticated;
grant select, insert, update, delete on public.user_settings to authenticated;
