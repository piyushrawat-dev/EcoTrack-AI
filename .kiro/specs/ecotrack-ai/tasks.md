# Implementation Plan: EcoTrack AI

## Overview

Implementation uses React + TypeScript (per the design). The pure calculation, ranking, recommendation, and serialization logic is built first and tested with fast-check. The data store, Entry_Form, and Dashboard follow, and the final tasks wire everything together with responsive layout, offline support, and accessibility checks.

## Tasks

- [x] 1. Set up project structure and Design_System
  - [x] 1.1 Scaffold the project and tooling
    - Create a Vite + React + TypeScript app with Vitest, fast-check, Zod, idb, Framer Motion, and an ESLint setup
    - Create the folders `src/design-system`, `src/domain`, `src/data`, `src/components`, and `server/`
    - Self-host the display and text typefaces as font files with size-adjusted fallback `@font-face` rules and no third-party font host
    - _Requirements: 10.1, 10.6, 10.7, 14.2_

  - [x] 1.2 Implement the Design_System token module and global styles
    - Create `src/design-system/tokens.ts` with color tokens (including one per Category), spacing, radius, and elevation scales, a type scale of at least six sizes, and named motion duration and easing tokens
    - Generate CSS variables for the light and dark schemes, defaulting to the OS preference
    - Add a `useReducedMotion` hook and shared motion presets that fall back to a 150 ms opacity fade
    - Set body text to at least 16px with a line height of at least 1.5, a 45-85 character measure, and tabular figures for numerals
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 10.1, 10.2, 10.3, 10.4, 10.5, 11.6, 11.7, 13.6_

  - [ ]* 1.3 Write a design-token audit test
    - Add a lint/test step that fails when components use hard-coded hex colors instead of tokens
    - _Requirements: 9.2, 9.4_

- [x] 2. Implement domain types and validation
  - [x] 2.1 Define domain types, Zod schemas, and `validateActivityEntry`
    - Define `ActivityEntry` and the per-Category details types, the Reporting_Period and Category enums, and `BackupFile`
    - Implement `validateActivityEntry` returning field-level errors that name the missing field and state the accepted range for quantity
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8_

  - [ ]* 2.2 Write property test for entry validation
    - **Property 1: Entry validation rejects incomplete or invalid entries**
    - **Validates: Requirements 1.6, 1.7, 1.8**

  - [ ]* 2.3 Write property test for Activity_Entry JSON round trip
    - **Property 21: Activity_Entry JSON round trip**
    - **Validates: Requirements 7.6**

- [x] 3. Implement the Emission_Calculator
  - [x] 3.1 Create the Emission_Factor_Table and global average reference
    - Add a versioned factor table covering every transport mode, electricity source, product type, and waste type, with a value, unit, and source citation each
    - Use factor value 0 for walking, bicycle, and solar
    - Add the configurable `GlobalAverageReference` with source and year
    - _Requirements: 2.3, 2.6, 3.6, 6.7_

  - [x] 3.2 Implement `normalizePeriod` and `calculateFootprint`
    - Convert periods using 7, 30, and 365 days
    - Multiply quantity by the matching factor, mark unmatched entries as excluded, and compute category subtotals and the total at full precision, rounding once for display
    - _Requirements: 2.1, 2.2, 2.4, 2.5, 2.6, 2.7, 2.8, 3.1, 3.2_

  - [ ]* 3.3 Write property test for multiplication and determinism
    - **Property 3: Emission calculation is multiplicative and deterministic**
    - **Validates: Requirements 2.1, 2.2, 2.6, 2.8**

  - [ ]* 3.4 Write property test for period normalization
    - **Property 4: Period normalization follows the fixed-day-count formula**
    - **Validates: Requirements 2.4**

  - [ ]* 3.5 Write property test for unmatched entries
    - **Property 5: Unmatched entries are excluded and flagged**
    - **Validates: Requirements 2.5**

  - [ ]* 3.6 Write property test for display rounding
    - **Property 6: Display rounding does not distort the underlying total**
    - **Validates: Requirements 2.7**

  - [ ]* 3.7 Write property test for consistent sums
    - **Property 7: Category subtotals and total are consistent sums**
    - **Validates: Requirements 3.1, 3.2**

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Implement ranking and the Recommendation_Engine
  - [x] 5.1 Implement `rankContributors`
    - Rank Categories and entries by emissions descending with an alphabetical tie-break
    - Compute percentage shares using largest-remainder rounding so Category shares sum to 100 within 0.1
    - Return no ranking when the total is 0
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

  - [ ]* 5.2 Write property test for ranking order
    - **Property 8: Ranking is descending with alphabetical tie-break**
    - **Validates: Requirements 4.1, 4.2, 4.5**

  - [ ]* 5.3 Write property test for percentage shares
    - **Property 9: Category percentage shares sum to 100**
    - **Validates: Requirements 4.4**

  - [x] 5.4 Implement `generateRecommendations`, adoption projection, and dismissal filtering
    - Build rule-based candidates from the user's entries and factors, with savings capped at the targeted entries' emissions
    - Prioritize higher-emission Categories, sort by saving descending, and return 3 to 8 results when any entry has emissions above 0
    - Filter out dismissed ids and compute the projected footprint and percentage reduction for adopted items
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.9, 5.10_

  - [ ]* 5.5 Write property test for category prioritization
    - **Property 10: Recommendations are prioritized by category emissions**
    - **Validates: Requirements 5.2**

  - [ ]* 5.6 Write property test for recommendation content and bounds
    - **Property 11: Every recommendation has complete, bounded content**
    - **Validates: Requirements 5.3, 5.4**

  - [ ]* 5.7 Write property test for ordering and count
    - **Property 12: Recommendations are ordered by descending saving and bounded in count**
    - **Validates: Requirements 5.5, 5.6**

  - [ ]* 5.8 Write property test for adoption projection
    - **Property 14: Adoption projection is a correct derived value**
    - **Validates: Requirements 5.9**

  - [ ]* 5.9 Write property test for dismissal
    - **Property 15: Dismissed recommendations never reappear**
    - **Validates: Requirements 5.10**

  - [x] 5.10 Implement `explainRecommendation`, the aggregated payload builder, and the server proxy
    - Build a payload containing only Category totals and the recommendation draft
    - Call `/api/recommendations/explain` and fall back to rule-based text on error, timeout, non-2xx, or when offline
    - Add the server handler that reads the AI key from environment variables and forwards the payload, without persisting or logging bodies
    - Add `.env.example` and keep secrets out of client bundles
    - _Requirements: 5.7, 5.8, 7.3, 7.4, 14.5_

  - [ ]* 5.11 Write property test for AI failure fallback
    - **Property 13: AI failure falls back to rule-based explanation without blocking recommendations**
    - **Validates: Requirements 5.8**

  - [ ]* 5.12 Write property test for the AI payload
    - **Property 20: AI payload contains only aggregated data**
    - **Validates: Requirements 7.3**

- [x] 6. Implement the Data_Store and backup serialization
  - [x] 6.1 Implement the `DataStore` over IndexedDB with a localStorage fallback
    - Implement entry CRUD, settings, `deleteAllData`, and load-time schema validation that skips and counts invalid records
    - _Requirements: 1.9, 1.10, 7.1, 7.2, 7.7_

  - [ ]* 6.2 Write property test for entry CRUD round trip
    - **Property 2: Entry CRUD round trip**
    - **Validates: Requirements 1.9, 1.10, 7.1**

  - [ ]* 6.3 Write property test for delete-all
    - **Property 19: Delete-all empties the store**
    - **Validates: Requirements 7.2**

  - [ ]* 6.4 Write property test for skipped invalid records
    - **Property 22: Invalid stored records are skipped and counted**
    - **Validates: Requirements 7.7**

  - [x] 6.5 Implement JSON backup export, the pretty-printer, and import
    - Include a schema version in the backup, validate with the shared schema, reject malformed files naming the first failure, and apply no partial import
    - Generate the file on the device without any network request
    - _Requirements: 7.5, 8.1, 8.2, 8.3, 8.4, 8.5_

  - [ ]* 6.6 Write property test for the backup round trip
    - **Property 23: Backup file parse-print-parse round trip**
    - **Validates: Requirements 8.1, 8.4, 8.5**

  - [ ]* 6.7 Write property test for malformed imports
    - **Property 24: Malformed import is rejected with the first failure named**
    - **Validates: Requirements 8.3**

- [x] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Build the Entry_Form
  - [x] 8.1 Build the Entry_Form components
    - Add Category-specific fields with visible labels, inline error messages next to fields, and screen-reader announcements of errors
    - Keep one field per row below 640px and touch targets of at least 44x44px
    - Use Category colors and icons consistently
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 9.7, 12.5, 12.6, 12.8, 13.4_

  - [ ]* 8.2 Write unit tests for the Entry_Form
    - Test the field set per Category, inline errors, and range messages
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.7, 1.8_

- [x] 9. Build the Dashboard
  - [x] 9.1 Implement app state and recalculation
    - Add context and hooks that load entries and settings, recalculate the Footprint on any change within 500 ms, and handle the selected period, Category filter, adoption, and dismissal
    - Persist the color scheme selection
    - _Requirements: 3.3, 3.4, 5.9, 5.10, 13.7_

  - [x] 9.2 Build `FootprintHeadline`
    - Show the total as the most prominent element with a count-up of 1.2 s or less, final value shown under reduced motion, and a polite live region announcing updates
    - Show the annualized tonnes figure with the cited global-average reference, and the empty state linking to the Entry_Form
    - _Requirements: 3.5, 3.6, 9.5, 11.1, 11.7, 12.7_

  - [ ] 9.3 Build the custom SVG charts with text alternatives
    - Add `CategoryBreakdownChart` and `TrendChart` using Category tokens, with tooltips on hover and focus, selection to filter, and a table alternative for each chart
    - _Requirements: 6.1, 6.2, 6.3, 6.5, 9.6, 9.7, 12.6, 13.5_

  - [ ]* 9.4 Write property test for chart and table agreement
    - **Property 17: Chart and text-alternative renderings agree**
    - **Validates: Requirements 6.5**

  - [x] 9.5 Build `ContributorList` with Category filtering
    - Show the top three Contributors with kg CO2e and percentage, hide the ranking when the total is 0, and restore the unfiltered view when the selection is cleared
    - _Requirements: 4.3, 4.6, 6.3, 6.4_

  - [ ]* 9.6 Write property test for category filtering
    - **Property 16: Category filtering is correct and reversible**
    - **Validates: Requirements 6.3, 6.4**

  - [x] 9.7 Build `RecommendationList`
    - Render recommendation cards with adopt and dismiss actions and the projected footprint and reduction after adoption
    - _Requirements: 5.3, 5.9, 5.10, 6.1, 6.3_

  - [x] 9.8 Build `ExportControl` and `FactorTableNotice`
    - Generate the CSV client-side with the Footprint, subtotals, and Recommendations, and add JSON backup export and import controls and a delete-all control with confirmation
    - Show the factor table version and citations, the excluded-entry notice, and the skipped-record notice
    - _Requirements: 2.5, 6.6, 6.7, 7.2, 7.5, 7.7, 8.1, 8.2, 8.3_

  - [ ]* 9.9 Write property test for CSV export
    - **Property 18: CSV export contains all source values**
    - **Validates: Requirements 6.6**

  - [x] 9.10 Add section error boundaries, loading, and error states
    - Wrap each Dashboard section in an error boundary with a retry action, show loading indicators per pending section, and show Data_Store failure messages with retry
    - _Requirements: 6.8, 6.9, 14.4_

  - [x] 9.11 Add motion to the Dashboard
    - Animate value, chart segment, and rank transitions in 600 ms or less, with scroll-reveal stagger of 80 ms or less between items
    - Provide hover and focus feedback within 100 ms, animate only transform and opacity, and honor reduced motion
    - _Requirements: 11.2, 11.3, 11.4, 11.5, 11.7, 11.8, 11.10_

  - [ ]* 9.12 Write unit tests for the Dashboard
    - Test empty states, period switching, tooltips, loading indicators, the retry flow, and section error isolation
    - _Requirements: 3.4, 3.5, 4.6, 6.2, 6.8, 6.9, 14.4_

- [x] 10. Integration, responsive layout, and offline support
  - [x] 10.1 Wire the app shell and responsive layout
    - Compose the Entry_Form and Dashboard in a shell with semantic landmarks and a single h1 per screen
    - Add a single-column layout below 640px, a multi-column layout from 1024px, no horizontal scroll from 320 to 2560px, and a color scheme toggle
    - Provide logical keyboard focus order and visible focus indicators
    - _Requirements: 12.3, 12.4, 12.9, 12.10, 13.1, 13.2, 13.3, 13.6, 13.7_

  - [x] 10.2 Add offline support and performance tuning
    - Add a service worker or equivalent so entry, calculation, and rule-based recommendations work offline
    - Add code splitting to keep the initial JS under 200 KB compressed
    - _Requirements: 14.1, 14.2, 14.5_

  - [ ]* 10.3 Write integration tests
    - Run axe checks on the Dashboard and Entry_Form, reduced-motion behavior, offline flow, and a check that no network request is made on local export
    - _Requirements: 7.5, 11.7, 12.1, 14.3, 14.5_

- [x] 11. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests use fast-check with at least 100 iterations and a tag comment `// Feature: ecotrack-ai, Property {number}: {text}`
- Unit tests validate specific examples and edge cases

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3", "2.1"] },
    { "id": 3, "tasks": ["2.2", "2.3", "3.1"] },
    { "id": 4, "tasks": ["3.2"] },
    { "id": 5, "tasks": ["3.3", "3.4", "3.5", "3.6", "3.7"] },
    { "id": 6, "tasks": ["4"] },
    { "id": 7, "tasks": ["5.1", "5.4", "6.1"] },
    { "id": 8, "tasks": ["5.2", "5.3", "5.5", "5.6", "5.7", "5.8", "5.9", "5.10", "6.2", "6.3", "6.4", "6.5"] },
    { "id": 9, "tasks": ["5.11", "5.12", "6.6", "6.7"] },
    { "id": 10, "tasks": ["7"] },
    { "id": 11, "tasks": ["8.1"] },
    { "id": 12, "tasks": ["8.2", "9.1"] },
    { "id": 13, "tasks": ["9.2", "9.3", "9.5", "9.7", "9.8"] },
    { "id": 14, "tasks": ["9.4", "9.6", "9.9", "9.10", "9.11"] },
    { "id": 15, "tasks": ["9.12", "10.1", "10.2"] },
    { "id": 16, "tasks": ["10.3"] },
    { "id": 17, "tasks": ["11"] }
  ]
}
```
