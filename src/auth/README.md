# Auth (Supabase)

Email and password accounts via Supabase. With no `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` the app runs in guest mode (local data only, no sign-in links).

- `authService.ts`: sign up, sign in, sign out, reset, session restore, lockout (5 failures / 10 min), cross-tab sign-out.
- `supabaseClient.ts`: env config and lazy client (PKCE flow).
- `routeGuard.ts`: pure route decisions; hash routes live in `src/home/useRoute.ts`.
- `src/data/remoteStore.ts`, `syncQueue.ts`, `migration.ts`: Supabase-backed DataStore, offline queue, guest-data migration.
- Database: run `supabase/migrations/0001_ecotrack_schema_rls.sql` in the Supabase SQL editor.
- Email confirmation is off: turn off **Confirm email** in the Supabase dashboard (Authentication > Providers > Email). Sign-up then returns a session and the user is signed in at once; a duplicate email shows an error that suggests signing in. If confirmation is still on, sign-up returns no session and the screen asks the user to confirm their email. Password reset still emails a link.
- Only the project URL and anon key belong in the client. Never use a service-role key here.
