# server/

Minimal server-side layer. Hosts the AI explanation proxy (`/api/recommendations/explain`), which reads the AI provider key from server environment variables and receives only aggregated Category totals. The browser never holds the key.
