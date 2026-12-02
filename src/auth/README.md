# Auth (Supabase)

Email and password accounts via Supabase. With no `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` the app runs in guest mode (local data only, no sign-in links).

- `authService.ts`: sign up, sign in, sign out, reset, session restore, lockout (5 failures / 10 min), cross-tab sign-out.
- `supabaseClient.ts`: env config and lazy client (PKCE flow).
- `routeGuard.ts`: pure route decisions; hash routes live in `src/home/useRoute.ts`.
- `src/data/remoteStore.ts`, `syncQueue.ts`, `migration.ts`: Supabase-backed DataStore, offline queue, guest-data migration.
- Database: run `supabase/migrations/0001_ecotrack_schema_rls.sql` in the Supabase SQL editor.
- Only the project URL and anon key belong in the client. Never use a service-role key here.
