-- EcoTrack AI: RLS performance fix (Supabase advisor 0003_auth_rls_initplan).
-- Wraps auth.uid() in a subselect so it is evaluated once per query instead of per row,
-- and scopes every policy to the authenticated role. Run after 0001.

alter policy "select own entries" on public.activity_entries to authenticated using (account_id = (select auth.uid()));
alter policy "insert own entries" on public.activity_entries to authenticated with check (account_id = (select auth.uid()));
alter policy "update own entries" on public.activity_entries to authenticated using (account_id = (select auth.uid())) with check (account_id = (select auth.uid()));
alter policy "delete own entries" on public.activity_entries to authenticated using (account_id = (select auth.uid()));
alter policy "select own settings" on public.user_settings to authenticated using (account_id = (select auth.uid()));
alter policy "insert own settings" on public.user_settings to authenticated with check (account_id = (select auth.uid()));
alter policy "update own settings" on public.user_settings to authenticated using (account_id = (select auth.uid())) with check (account_id = (select auth.uid()));
alter policy "delete own settings" on public.user_settings to authenticated using (account_id = (select auth.uid()));
