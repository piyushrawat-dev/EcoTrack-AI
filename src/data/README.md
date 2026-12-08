# src/data

Local persistence (`Data_Store`): IndexedDB via `idb` with a localStorage fallback. Signed-in data syncs to Supabase through `remoteStore.ts` and the offline queue in `syncQueue.ts`.
