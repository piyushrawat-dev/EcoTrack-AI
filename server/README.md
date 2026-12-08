# server/

Minimal server-side layer. Hosts the AI explanation proxy (`/api/recommendations/explain`), which reads the AI provider key from server environment variables and receives only aggregated Category totals. The browser never holds the key.

## `POST /api/recommendations`

AI-written ways to cut the user's footprint (`recommendHandler.ts`, Amazon Bedrock through `bedrock.ts`). Rate limit: 20 per minute and 200 per day per client.

- Request: `{ profile: { totalKgCo2e, categorySubtotals, activities: [{ key, kgCo2e, amount, unit }] }, avoid?: string[] }`. Aggregated per-day values only: 1 to 10 activities whose `key` is one of the 22 known activity keys (for example `transportation.car_petrol`), `kgCo2e` above 0, `unit` one of kWh, km, kg, unit; up to 12 `avoid` hints of up to 80 characters. Anything else is a 400 and the model is not called. Unknown fields are dropped before the prompt is built.
- The model answers in JSON. Every item is validated (title, category equal to the target activity's category, target from the request, share between 0.01 and 0.95, then clamped to 0.05 to 0.8, explanation). The server computes `estimatedSavingKgCo2e = activity.kgCo2e x share`, so a saving never exceeds the targeted emissions, sorts by saving and keeps up to 6.
- Responses: 200 `{ recommendations: [{ id, title, category, target, reductionShare, estimatedSavingKgCo2e, explanation }], basis: 'day' }`; 502 `{ error: 'AI output invalid' }` when no item is valid; 503 `{ error: 'AI service not configured' }`; 502 `{ error: 'AI service unavailable' }` on other failures. Bodies are never logged.
