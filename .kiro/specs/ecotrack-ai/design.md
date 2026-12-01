# Design Document

## Overview

EcoTrack AI is a client-centric single-page web application (with a thin server-side layer for secret-protected AI calls) that turns everyday lifestyle data into a carbon footprint, ranks the biggest contributors, and generates personalized reduction recommendations inside a visually distinctive, animated dashboard.

The system is organized as four cooperating layers:

1. **Entry layer** — `Entry_Form` components that capture `Activity_Entry` records per `Category` (Electricity, Transportation, Products, Waste).
2. **Calculation layer** — a pure, deterministic `Emission_Calculator` that applies a versioned `Emission_Factor_Table` to entries, normalizes periods, and produces a `Footprint`.
3. **Insight layer** — ranking logic (`Contributor` ordering) and a `Recommendation_Engine` that combines rule-based logic with an optional AI language model call (routed through a server-side proxy so secrets never reach the client).
4. **Presentation layer** — the `Dashboard`, built on a documented `Design_System` (color tokens, type scale, spacing/radius/elevation scales, motion tokens) that drives every visual and animated element.

The calculation and ranking logic is implemented as pure functions operating on plain data (`Activity_Entry[]` → `Footprint`), which makes them independently testable and reusable for CSV/JSON export, import validation, and offline mode (Requirement 14.5).

### Design Direction (Visual Identity)

To satisfy Requirements 9–11 (distinctive, non-generic visuals, strong typography, polished motion), the product adopts one concrete visual concept rather than a generic dashboard template:

**Concept: "Field Notes for the Planet."** The UI reads like a scientist's annotated field journal crossed with a modern data instrument: warm paper-toned surfaces, ink-dark text, a single saturated "signal" accent color for the total footprint, and four muted, desaturated category colors reminiscent of topographic map tints (not default chart-library hues). Numbers are treated as the hero typographic element — large, tabular, and confidently scaled — rather than tucked into small chart labels. Motion is used to express *change in the data* (counting, morphing chart segments, rank reordering) rather than decoration.

- **Color tokens** (dark mode shown; light mode is a paper-toned inversion, not a naive invert):
  - `--color-bg`: `#0E1210` (near-black moss)
  - `--color-surface`: `#171D1A`
  - `--color-surface-raised`: `#1F2621`
  - `--color-text-primary`: `#EDEAE0` (warm bone white)
  - `--color-text-secondary`: `#A8A89C`
  - `--color-accent`: `#E8FF5B` (signal lime — used only for the total footprint figure and primary actions)
  - `--color-category-electricity`: `#F2A65A` (amber)
  - `--color-category-transportation`: `#5AA9E6` (slate blue)
  - `--color-category-products`: `#D97A7A` (clay red)
  - `--color-category-waste`: `#7FB069` (moss green)
  - Light mode swaps `bg`/`surface` for warm paper tones (`#F7F4EC`, `#FFFFFF`) and darkens text, keeping the same accent and category hues (adjusted for contrast) so Category identity (Req 9.7) is preserved across themes.
- **Why not the default**: no purple-to-blue gradient, no default Tailwind/Material palette, no stock-photo hero — the palette and type pairing are unique to this product and documented centrally in `src/design-system/tokens.ts` (single source of truth, satisfying 9.2–9.3).

This direction, including rationale, was settled directly with the user in place of external research, since it is a product/brand decision rather than a technical unknown. The remaining research for this feature is technical: emission factor sourcing (addressed in Data Models) and the AI-explanation integration pattern (addressed in Components and Interfaces).

## Architecture

### High-Level Structure

```mermaid
graph TB
    subgraph Client["Browser (SPA)"]
        EF[Entry_Form]
        EC[Emission_Calculator<br/>pure functions]
        RANK[Contributor Ranking<br/>pure functions]
        RE[Recommendation_Engine<br/>rule-based core]
        DASH[Dashboard]
        DS[Design_System tokens]
        LS[(Local Data_Store<br/>IndexedDB/localStorage)]
    end

    subgraph Server["Server (minimal API)"]
        PROXY[/AI Explanation Proxy/]
    end

    subgraph External["External"]
        LLM[AI Language Model Service]
    end

    EF -->|Activity_Entry| LS
    LS -->|Activity_Entry[]| EC
    EC -->|Footprint| RANK
    EC -->|Footprint| RE
    RANK -->|Contributors| DASH
    RE -->|Recommendations| DASH
    EC -->|Footprint| DASH
    DS --> EF
    DS --> DASH
    RE -.aggregated totals only.-> PROXY
    PROXY -.-> LLM
    LLM -.explanation text.-> PROXY
    PROXY -.-> RE
```

### Why this architecture

- **Pure calculation core**: `Emission_Calculator`, ranking, and the rule-based part of `Recommendation_Engine` are pure functions of `(Activity_Entry[], Emission_Factor_Table, Reporting_Period)`. This satisfies Requirement 2.8 (determinism) directly and makes property-based testing practical without mocking the DOM.
- **Local-first persistence**: `Data_Store` is a local persistence abstraction (IndexedDB primary, localStorage fallback) so the app keeps working offline (Requirement 14.5) and never needs to send raw personal data anywhere (Requirement 7.3/7.5).
- **Server proxy isolates secrets**: the AI language model API key lives only in server environment configuration. The browser calls a same-origin `/api/recommendations/explain` endpoint with aggregated Category totals; the server attaches the secret key and calls the LLM. This satisfies Requirement 7.3–7.4 without the client ever holding a credential.
- **Design_System as a single token module**: all components import color/typography/spacing/motion tokens from one module instead of hard-coded values, satisfying Requirement 9.2 and 9.4 and making theme switching (13.6–13.7) a token swap rather than a rewrite.

### Technology Choices

- **Framework**: React + TypeScript (component model fits the Entry_Form/Dashboard split; wide ecosystem for accessibility and animation libraries).
- **Animation**: Framer Motion for entrance/transition/stagger animations (declarative, respects `prefers-reduced-motion` via a shared hook, animates transform/opacity cleanly) plus a small custom count-up hook for the headline figure.
- **Charts**: custom SVG components (not a default chart library's default theme) so category colors, shapes, and labels are fully controlled per Requirement 9.6.
- **State**: React context + hooks for app state; no server session state is required since all personal data stays local.
- **Persistence**: IndexedDB via a small wrapper (e.g. `idb`), falling back to `localStorage` if IndexedDB is unavailable.
- **Validation**: a schema library (e.g. Zod) defines the `Activity_Entry` and backup-file schemas once, used for both form validation and import validation, which keeps Requirement 1.7–1.8 and Requirement 8.3 consistent.

## Components and Interfaces

### Entry_Form

Responsibilities: render category-specific fields, validate input, create/edit/delete `Activity_Entry` records, persist via `Data_Store`.

```typescript
interface ActivityEntry {
  id: string;
  category: 'electricity' | 'transportation' | 'products' | 'waste';
  reportingPeriod: 'day' | 'week' | 'month' | 'year';
  quantity: number;          // > 0
  unit: string;
  createdAt: string;         // ISO timestamp
  updatedAt: string;
  details: ElectricityDetails | TransportationDetails | ProductsDetails | WasteDetails;
}

interface ElectricityDetails { sourceType: 'grid' | 'solar' | 'natural_gas' }
interface TransportationDetails {
  mode: 'car_petrol' | 'car_diesel' | 'car_electric' | 'motorcycle' | 'bus'
      | 'train' | 'metro' | 'bicycle' | 'walking' | 'flight';
  distanceKm: number;
  tripCount: number;
}
interface ProductsDetails {
  productType: 'beef' | 'poultry' | 'vegetables' | 'dairy' | 'clothing' | 'electronics';
}
interface WasteDetails { wasteType: 'landfill' | 'recycled' | 'composted' }

interface EntryFormValidationError { field: string; message: string }

function validateActivityEntry(input: unknown): 
  { ok: true; entry: ActivityEntry } | { ok: false; errors: EntryFormValidationError[] };
```

- Field-level errors render next to the offending field (Req 1.7); quantity errors state the accepted range, e.g. "Enter a number greater than 0" (Req 1.8).
- Edit/delete operate on the same validated shape; deletion requires no confirmation (not specified as destructive in requirements) but triggers an immediate recalculation (Req 3.3).

### Emission_Calculator

Pure, deterministic module — no I/O, no randomness, no mutation of inputs.

```typescript
interface EmissionFactor {
  id: string;
  category: ActivityEntry['category'];
  matchKey: string;       // e.g. "transportation.car_petrol", "electricity.grid"
  value: number;           // kg CO2e per unit
  unit: string;
  source: string;          // citation
}

interface EmissionFactorTable {
  version: string;
  factors: EmissionFactor[];
}

interface EntryEmissionResult {
  entryId: string;
  category: ActivityEntry['category'];
  kgCo2e: number;           // rounded to 1 decimal for display
  kgCo2ePrecise: number;    // full precision, used internally
  excluded: boolean;        // true if no matching factor
}

interface Footprint {
  reportingPeriod: ActivityEntry['reportingPeriod'];
  totalKgCo2e: number;
  categorySubtotals: Record<ActivityEntry['category'], number>;
  entryResults: EntryEmissionResult[];
  excludedEntryIds: string[];
  factorTableVersion: string;
}

function calculateFootprint(
  entries: ActivityEntry[],
  factorTable: EmissionFactorTable,
  targetPeriod: ActivityEntry['reportingPeriod']
): Footprint;

function normalizePeriod(
  quantity: number,
  fromPeriod: ActivityEntry['reportingPeriod'],
  toPeriod: ActivityEntry['reportingPeriod']
): number; // uses 7/30/365 day conversion factors
```

- Zero-emission types (walking, bicycle, solar) are represented by an `EmissionFactor` with `value: 0`, so the "zero-emission" rule (Req 2.6) falls out of normal lookup rather than a special case, reducing branching.
- Unmatched entries are marked `excluded: true` and surfaced by the Dashboard as a notice (Req 2.5), while still being included in the `entryResults` array for transparency.
- Rounding to 1 decimal (Req 2.7) happens only in `kgCo2e` (display); `kgCo2ePrecise` and all summation internally use full precision, then the total/subtotals are rounded once at the end to avoid compounding rounding error.

### Contributor Ranking

```typescript
interface Contributor {
  kind: 'category' | 'entry';
  id: string;
  label: string;
  kgCo2e: number;
  percentOfTotal: number;
}

function rankContributors(footprint: Footprint, entries: ActivityEntry[]): {
  categories: Contributor[]; // descending by kgCo2e, ties broken alphabetically
  topEntries: Contributor[]; // descending by kgCo2e, ties broken alphabetically
};
```

- Percentage shares are computed from `kgCo2ePrecise` sums and only rounded for display, then adjusted so category percentages sum to exactly 100% within 0.1 point tolerance (largest-remainder rounding), satisfying Req 4.4.

### Recommendation_Engine

```typescript
interface Recommendation {
  id: string;
  title: string;
  explanation: string;
  category: ActivityEntry['category'];
  estimatedSavingKgCo2e: number;
  targetEntryIds: string[];
  dismissed: boolean;
}

function generateRecommendations(
  footprint: Footprint,
  entries: ActivityEntry[],
  factorTable: EmissionFactorTable,
  dismissedIds: string[]
): Recommendation[]; // rule-based core, deterministic, no network call

async function explainRecommendation(
  draft: { title: string; category: string; estimatedSavingKgCo2e: number },
  aggregatedTotals: Record<string, number>
): Promise<{ explanation: string; source: 'ai' | 'rule_based' }>;
```

- `generateRecommendations` is pure and produces a title/category/saving/target-entries for 3–8 candidate actions per Category-priority order (Req 5.2, 5.6), always including rule-based explanation text as a fallback baseline.
- `explainRecommendation` is the only network-touching piece of this subsystem. It POSTs only `aggregatedTotals` (Category sums) and the recommendation draft — never raw entries, names, or notes — to the server proxy (Req 7.3). On non-2xx response, timeout, or thrown error, the caller keeps the rule-based explanation already computed, satisfying Req 5.8 without blocking rendering.
- Dismissal (Req 5.10) is tracked as a `dismissedIds` list in `Data_Store`, filtered out before candidate generation on every call so dismissed recommendations never reappear for that user.
- Adoption projection (Req 5.9) is a pure derived calculation: `projectedFootprint = totalKgCo2e - estimatedSavingKgCo2e`, with the percentage reduction computed from the same precise totals.

**Server proxy** (`/api/recommendations/explain`): a minimal serverless/Node handler that reads the AI provider key from server environment variables, forwards the aggregated payload to the LLM, and returns plain explanation text. It performs no persistence and logs no request bodies containing personal data, since none are ever sent to it.

### Dashboard

Composed of independently-erroring sections (Req 14.4), each subscribing to the same `Footprint`/`Contributor`/`Recommendation` state:

- `FootprintHeadline` — the count-up total figure (Req 3.6, 9.5, 11.1).
- `CategoryBreakdownChart` — custom SVG donut/bar using category tokens, with a `TextAlternativeTable` sibling (Req 6.5, 9.6).
- `TrendChart` — custom SVG line/area chart across Reporting_Period buckets, with a text/table alternative.
- `ContributorList` — top 3 Contributors, filterable by Category selection (Req 6.3–6.4).
- `RecommendationList` — cards with adopt/dismiss actions and projected-impact display.
- `ExportControl` — triggers CSV generation client-side (Req 6.6) and JSON backup export (Req 8.1).
- `FactorTableNotice` — displays `factorTableVersion` and source citations (Req 6.7), plus excluded-entry and skipped-record notices (Req 2.5, 7.7).

Each section wraps its content in a React error boundary so a runtime error in one section shows a retry message without taking down the rest of the Dashboard (Req 14.4).

### Data_Store

```typescript
interface DataStore {
  getEntries(): Promise<ActivityEntry[]>;
  saveEntry(entry: ActivityEntry): Promise<void>;
  deleteEntry(id: string): Promise<void>;
  getSettings(): Promise<UserSettings>;
  saveSettings(settings: UserSettings): Promise<void>;
  deleteAllData(): Promise<void>;
  exportBackup(): Promise<BackupFile>;
  importBackup(file: BackupFile): Promise<{ imported: number; skipped: number; errors: string[] }>;
}

interface UserSettings {
  reportingPeriod: ActivityEntry['reportingPeriod'];
  colorScheme: 'light' | 'dark' | 'system';
  dismissedRecommendationIds: string[];
  aiExplanationsEnabled: boolean;
}

interface BackupFile {
  schemaVersion: number;
  exportedAt: string;
  entries: ActivityEntry[];
}
```

- Implemented with IndexedDB as primary backend; records failing schema validation on load are skipped and counted, not thrown (Req 7.7).
- `importBackup` runs every record through the same `validateActivityEntry` schema used by the Entry_Form, so import and manual entry share one validation path.

## Data Models

### Emission_Factor_Table (research finding)

Representative emission factor sourcing, to seed the versioned table (values are illustrative starting points; the table is versioned so factors can be corrected without a schema change):

- Electricity (grid, per kWh): regional grid intensity figures are published by the IEA and national energy agencies (e.g. [IEA Electricity CO2 intensity data](https://www.iea.org/data-and-statistics)); solar/self-generated = 0 kg CO2e direct operational emissions.
- Transportation (per passenger-km): figures consistent with published UK DEFRA/BEIS conversion factors and US EPA emission factors for passenger vehicles (e.g. [EPA GHG Emission Factors Hub](https://www.epa.gov/climateleadership/ghg-emission-factors-hub)) are used as the default factor set; walking/bicycle = 0.
- Products (food, clothing, electronics): lifecycle-based per-kg/per-unit figures consistent with published lifecycle-assessment literature (e.g. Our World in Data's food emissions dataset, [ourworldindata.org/environmental-impacts-of-food](https://ourworldindata.org/environmental-impacts-of-food)).
- Waste (per kg, by disposal method): landfill vs. recycled vs. composted factors consistent with EPA WARM model outputs (e.g. [EPA WARM model](https://www.epa.gov/warm)).

Each `EmissionFactor.source` field stores the specific citation string shown in the Dashboard's factor-table notice (Req 6.7), and `EmissionFactorTable.version` is bumped whenever factor values change, so Requirement 2.8 (same input + same table version ⇒ same output) is well-defined even as factors are corrected over time.

### Global average reference (research finding)

For Requirement 3.6 (annualized footprint vs. global average), a commonly cited reference is the global average per-person carbon footprint of roughly 4–5 tonnes CO2e per year, as tracked by sources such as [Our World in Data's per-capita CO2 emissions data](https://ourworldindata.org/co2-emissions). The design stores this as a configurable reference value with an explicit source and year string (not hard-coded in a component), so it can be updated as newer data is published without a code change:

```typescript
interface GlobalAverageReference {
  tonnesCo2ePerYear: number;
  source: string;
  year: number;
}
```

### Entity Relationship

```mermaid
erDiagram
    ActivityEntry }o--|| Category : "belongs to"
    ActivityEntry ||--o| EmissionFactor : "matched by"
    EmissionFactor }o--|| EmissionFactorTable : "versioned in"
    Footprint ||--|{ EntryEmissionResult : contains
    Footprint ||--o{ Recommendation : generates
    Recommendation }o--|| Category : "applies to"
    ActivityEntry {
        string id
        string category
        string reportingPeriod
        number quantity
        string unit
    }
    EmissionFactor {
        string id
        string matchKey
        number value
        string unit
        string source
    }
    Footprint {
        string reportingPeriod
        number totalKgCo2e
        string factorTableVersion
    }
    Recommendation {
        string id
        string title
        number estimatedSavingKgCo2e
    }
```

### Design_System Token Schema

```typescript
interface DesignTokens {
  color: {
    bg: string; surface: string; surfaceRaised: string;
    textPrimary: string; textSecondary: string; accent: string;
    category: Record<ActivityEntry['category'], string>;
  };
  spacing: number[];       // e.g. [4, 8, 12, 16, 24, 32, 48, 64]
  radius: number[];        // e.g. [2, 4, 8, 16, 9999]
  elevation: string[];     // named box-shadow values, low to high
  typography: {
    displayFont: string; textFont: string;
    scale: { size: number; lineHeight: number; weight: number }[]; // >= 6 entries
  };
  motion: {
    duration: { fast: number; base: number; slow: number; countUp: number };
    easing: Record<string, string>; // named cubic-bezier curves
  };
}
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The pure calculation, ranking, recommendation, filtering, serialization, and storage-adapter logic in this feature is well suited to property-based testing: these are deterministic functions over structured data with large input spaces (arbitrary entry sets, factor tables, periods). Visual design, typography, motion timing, accessibility, and responsive layout requirements (Requirements 9–13) are not amenable to PBT and are instead covered by design-token audits, visual/snapshot tests, animation-timing assertions, and accessibility audits, as described in the Testing Strategy below.

The properties below were consolidated during reflection: the total/category-subtotal sum rules (3.1, 3.2) were merged into one sum-invariant property; the two ranking-order rules (4.1, 4.2) and their tie-break rule (4.5) were merged into one generic ranking property; the category-filter and clear-filter rules (6.3, 6.4) were merged into one filtering property; and the backup-file structural rules (8.1, 8.4) were folded into the single parse-print-parse round-trip property (8.5), since that round trip cannot pass unless serialization includes the schema version and printing is correctly formatted.

### Property 1: Entry validation rejects incomplete or invalid entries

For any candidate entry object, if it is missing `category`, `quantity`, `unit`, or `reportingPeriod`, or if `quantity` is not a positive number, then `validateActivityEntry` SHALL return `ok: false` with an error identifying the specific invalid or missing field.

**Validates: Requirements 1.6, 1.7, 1.8**

### Property 2: Entry CRUD round trip

For any valid entry, saving it and then reading it back from the Data_Store SHALL return an equivalent entry; after editing an entry, reading it back SHALL reflect the edited fields; after deleting an entry, it SHALL no longer appear in the Data_Store's entries.

**Validates: Requirements 1.9, 1.10, 7.1**

### Property 3: Emission calculation is multiplicative and deterministic

For any entry and any matching emission factor, the calculated emission SHALL equal the entry's quantity multiplied by the factor's value, expressed in kg CO2e; for any fixed set of entries and a fixed factor table version, calling `calculateFootprint` repeatedly SHALL always return the same result.

**Validates: Requirements 2.1, 2.2, 2.6, 2.8**

### Property 4: Period normalization follows the fixed-day-count formula

For any positive quantity and any pair of reporting periods, `normalizePeriod` SHALL convert the quantity using exactly 7 days per week, 30 days per month, and 365 days per year, such that normalizing from period A to period B and then back from B to A SHALL return a value equal to the original quantity within floating-point tolerance.

**Validates: Requirements 2.4**

### Property 5: Unmatched entries are excluded and flagged

For any entry whose category/match key has no corresponding emission factor in the table, `calculateFootprint` SHALL exclude that entry's emissions from the total and category subtotals and SHALL include its id in `excludedEntryIds`.

**Validates: Requirements 2.5**

### Property 6: Display rounding does not distort the underlying total

For any set of entry emission values, the displayed total (rounded to 1 decimal place) SHALL be within 0.1 kg CO2e of the sum of the full-precision per-entry values, and no intermediate sum used to produce category subtotals or the total SHALL lose precision before the final rounding step.

**Validates: Requirements 2.7**

### Property 7: Category subtotals and total are consistent sums

For any set of included entry results, the sum of all category subtotals SHALL equal the total Footprint, and the total Footprint SHALL equal the sum of the (non-excluded) entry results, in both cases within a 0.1 kg CO2e tolerance.

**Validates: Requirements 3.1, 3.2**

### Property 8: Ranking is descending with alphabetical tie-break

For any set of Contributors (Categories or entries) with associated kg CO2e values, `rankContributors` SHALL return them ordered so that each Contributor's value is greater than or equal to the next, and any Contributors with equal values SHALL appear in alphabetical order by label.

**Validates: Requirements 4.1, 4.2, 4.5**

### Property 9: Category percentage shares sum to 100

For any set of non-zero category subtotals, the computed percentage shares SHALL each be non-negative, and their sum SHALL be within 0.1 percentage points of 100.

**Validates: Requirements 4.4**

### Property 10: Recommendations are prioritized by category emissions

For any Footprint with two or more Categories having distinct subtotals, Recommendations targeting a higher-subtotal Category SHALL be prioritized ahead of Recommendations targeting a lower-subtotal Category.

**Validates: Requirements 5.2**

### Property 11: Every recommendation has complete, bounded content

For any generated Recommendation, its `title`, `explanation`, and `category` SHALL be non-empty, and its `estimatedSavingKgCo2e` SHALL be greater than 0 and SHALL NOT exceed the sum of the emissions of the Activity_Entry records identified in `targetEntryIds`.

**Validates: Requirements 5.3, 5.4**

### Property 12: Recommendations are ordered by descending saving and bounded in count

For any entry set that produces at least one Activity_Entry with emissions greater than 0 kg CO2e, `generateRecommendations` SHALL return between 3 and 8 Recommendations, ordered so each Recommendation's `estimatedSavingKgCo2e` is greater than or equal to the next.

**Validates: Requirements 5.5, 5.6**

### Property 13: AI failure falls back to rule-based explanation without blocking recommendations

For any simulated AI service failure (timeout, thrown error, or non-2xx response), `explainRecommendation` SHALL return the previously computed rule-based explanation text, and the Recommendation list SHALL still be returned to the Dashboard in full.

**Validates: Requirements 5.8**

### Property 14: Adoption projection is a correct derived value

For any Footprint with a positive total and any adopted Recommendation, the projected Footprint SHALL equal the total minus the Recommendation's `estimatedSavingKgCo2e`, and the projected percentage reduction SHALL equal that saving divided by the original total, expressed as a percentage.

**Validates: Requirements 5.9**

### Property 15: Dismissed recommendations never reappear

For any Recommendation id added to the dismissed set, subsequent calls to `generateRecommendations` for the same user and data SHALL NOT include that id in their results.

**Validates: Requirements 5.10**

### Property 16: Category filtering is correct and reversible

For any selected Category, the filtered Contributor list and Recommendation list SHALL contain only items belonging to that Category; clearing the selection SHALL restore a view identical to the original unfiltered list.

**Validates: Requirements 6.3, 6.4**

### Property 17: Chart and text-alternative renderings agree

For any chart dataset (Category breakdown or trend), the values present in the accompanying text/table alternative SHALL be identical to the values rendered in the chart, for every data point.

**Validates: Requirements 6.5**

### Property 18: CSV export contains all source values

For any Footprint, set of category subtotals, and list of Recommendations, the generated CSV content SHALL contain every value present in the Footprint totals, category subtotals, and Recommendations.

**Validates: Requirements 6.6**

### Property 19: Delete-all empties the store

For any Data_Store populated with an arbitrary number of entries and settings, invoking `deleteAllData` SHALL result in a subsequent `getEntries` call returning an empty list.

**Validates: Requirements 7.2**

### Property 20: AI payload contains only aggregated data

For any set of Activity_Entry records (including ones that happen to contain name-like or free-text-like values in their fields), the payload constructed for the AI explanation request SHALL contain only aggregated Category totals and the Recommendation draft fields, and SHALL NOT contain any raw entry id, raw entry details, user name, email address, or free-text note.

**Validates: Requirements 7.3**

### Property 21: Activity_Entry JSON round trip

For any valid Activity_Entry, serializing it to JSON and then deserializing that JSON SHALL produce a record equivalent to the original.

**Validates: Requirements 7.6**

### Property 22: Invalid stored records are skipped and counted

For any list of stored records where some pass and some fail schema validation, loading SHALL return only the valid records and SHALL report a skipped count equal to the number of invalid records.

**Validates: Requirements 7.7**

### Property 23: Backup file parse-print-parse round trip

For any valid set of Activity_Entry records, serializing them into a backup file, printing that backup file, and parsing the printed output again SHALL produce a set of records equivalent to the original, and the backup file SHALL include a schema version number.

**Validates: Requirements 8.1, 8.4, 8.5**

### Property 24: Malformed import is rejected with the first failure named

For any import payload that is not valid JSON or does not match the backup schema, the import SHALL be rejected and the resulting error message SHALL name the first validation failure encountered.

**Validates: Requirements 8.3**

## Error Handling

| Scenario | Handling |
|---|---|
| Missing/invalid Entry_Form field | `validateActivityEntry` returns field-level errors; Entry_Form renders each message next to its field and does not call `saveEntry` (Req 1.7, 1.8). |
| No matching Emission_Factor for an entry | `calculateFootprint` marks the entry `excluded: true`, omits it from totals, and returns it in `excludedEntryIds`; `FactorTableNotice` renders a notice naming the excluded entry (Req 2.5). |
| AI explanation service unavailable, times out, or errors | `explainRecommendation` catches the failure, keeps the rule-based explanation already computed for that draft, and tags the result `source: 'rule_based'`; the Recommendation list renders unchanged (Req 5.8). |
| Data_Store read/write failure (e.g. IndexedDB quota or unavailable) | The failing operation surfaces a typed error; the affected Dashboard section displays an error message describing the failure with a retry action that re-invokes the same operation (Req 6.9). |
| Record fails schema validation on load | The loader skips the record, increments a skipped count, and continues loading the remaining records; the Dashboard shows a notice with the skipped count (Req 7.7). |
| Import file is not valid JSON or fails schema validation | `importBackup` stops at the first validation failure, rejects the whole file, and returns an error naming that failure; no partial import occurs (Req 8.3). |
| Runtime error thrown inside one Dashboard section | A React error boundary wrapping that section catches the error, renders a retry control scoped to that section, and leaves sibling sections (and their own state/subscriptions) unaffected (Req 14.4). |
| Device is offline | `Data_Store` operations and the pure calculation/rule-based recommendation path continue to work against local data; only `explainRecommendation`'s network call is skipped, falling back to rule-based text immediately rather than waiting for a timeout (Req 14.5). |
| User requests deletion of all data | `deleteAllData` only executes after an explicit confirmation step in the UI; on success it clears entries and settings and the Dashboard returns to the empty state (Req 7.2). |

## Testing Strategy

### Unit and Integration Tests

Unit tests cover specific examples, edge cases, and integration points — kept deliberately small in number since property tests handle broad input coverage:

- Entry_Form field sets per Category (electricity, transportation, products, waste) match the schema (Req 1.2–1.5).
- Empty-state rendering when there are no entries (Req 3.5) and when total is 0 (Req 4.6).
- Dashboard reflects the selected Reporting_Period (Req 3.4) and displays the annualized footprint with the cited global-average reference (Req 3.6).
- Tooltip content on chart hover/focus (Req 6.2); factor-table version and citations rendering (Req 6.7); loading indicators per section (Req 6.8).
- Data_Store failure renders an error with a working retry action (Req 6.9).
- AI explanation call sends only the aggregated payload and uses the returned text when the call succeeds (Req 5.7) — mocked HTTP layer, not a live LLM call.
- No network request occurs during a local CSV/JSON export (Req 7.5) — asserted via a mocked network layer.
- Error boundary isolates a thrown error to one section (Req 14.4); offline mode still allows entry, calculation, and rule-based recommendations (Req 14.5).
- Design-token audit: a lint/test step asserts components import colors from the token module rather than hard-coded hex values (supports Req 9.2–9.4, enforced structurally rather than visually).

Visual, typographic, motion, accessibility, and responsive-layout requirements (Requirements 9–13) are verified with dedicated techniques rather than unit/property tests of data transformations:
- Visual/snapshot review against the documented Design_System for palette, type scale, spacing/radius/elevation usage, and chart styling (Req 9.1–9.8, 10.1–10.3).
- Automated Lighthouse/axe accessibility audits plus manual keyboard-navigation and screen-reader pass (Req 12.1–12.10, 14.3).
- Performance profiling (Lighthouse LCP, bundle size, frame-rate capture during animation) for Req 11.9, 14.1–14.2, and CLS measurement for font loading (Req 10.6).
- Responsive viewport testing at 320px, 640px, 1024px, and 2560px breakpoints (Req 13.1–13.5) and color-scheme persistence across reload (Req 13.6–13.7).
- Reduced-motion verification: simulate `prefers-reduced-motion: reduce` and assert animations fall back to a ≤150ms opacity fade with counters showing final values immediately (Req 11.7).

### Property-Based Tests

Property-based tests use **fast-check** (TypeScript/JavaScript), configured for a minimum of 100 iterations per property. Each test is tagged with a comment referencing its design property, in the format:

`// Feature: ecotrack-ai, Property {number}: {property_text}`

Each of the 24 correctness properties above is implemented as a single property-based test:

1. Entry validation rejects incomplete or invalid entries — generators produce entries with randomly omitted fields and randomly invalid quantities (NaN, 0, negative, non-numeric).
2. Entry CRUD round trip — uses an in-memory fake implementing the `DataStore` interface to keep iterations fast; generators produce arbitrary valid entries and edit payloads.
3. Emission calculation is multiplicative and deterministic — generators produce arbitrary entries and factor tables with a matching factor.
4. Period normalization follows the fixed-day-count formula — generators produce arbitrary positive quantities and period pairs.
5. Unmatched entries are excluded and flagged — generators produce entries with match keys deliberately absent from the factor table.
6. Display rounding does not distort the underlying total — generators produce arbitrary lists of raw per-entry emission values.
7. Category subtotals and total are consistent sums — generators produce arbitrary entry sets spanning all four categories.
8. Ranking is descending with alphabetical tie-break — generators produce Contributors with duplicate and distinct values.
9. Category percentage shares sum to 100 — generators produce arbitrary non-zero category subtotal combinations.
10. Recommendations are prioritized by category emissions — generators produce Footprints with randomized, distinct category subtotals.
11. Every recommendation has complete, bounded content — generators produce arbitrary entry sets with varied emissions per category.
12. Recommendations are ordered by descending saving and bounded in count — generators produce entry sets guaranteed to have at least one positive-emission entry.
13. AI failure falls back to rule-based explanation without blocking recommendations — generators produce arbitrary failure modes (timeout, thrown error, non-2xx status) via a mocked AI client.
14. Adoption projection is a correct derived value — generators produce arbitrary positive totals and savings not exceeding the total.
15. Dismissed recommendations never reappear — generators produce arbitrary dismissed-id sets and entry sets.
16. Category filtering is correct and reversible — generators produce arbitrary Contributor/Recommendation lists spanning categories and a random selected category.
17. Chart and text-alternative renderings agree — generators produce arbitrary chart datasets.
18. CSV export contains all source values — generators produce arbitrary Footprint/Recommendation combinations.
19. Delete-all empties the store — generators produce arbitrarily sized populated stores (in-memory fake).
20. AI payload contains only aggregated data — generators produce entries with randomized, occasionally name-like or note-like string content in free-text-shaped fields.
21. Activity_Entry JSON round trip — generators produce arbitrary valid entries across all four categories.
22. Invalid stored records are skipped and counted — generators produce mixed lists of schema-valid and schema-invalid raw records.
23. Backup file parse-print-parse round trip — generators produce arbitrary valid entry sets of varying size.
24. Malformed import is rejected with the first failure named — generators produce malformed JSON strings and schema-violating JSON structures.
