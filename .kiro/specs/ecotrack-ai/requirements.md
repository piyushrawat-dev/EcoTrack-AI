# Requirements Document

## Introduction

EcoTrack AI is an AI-powered web application that estimates an individual's personal carbon footprint and recommends ways to reduce it. People consume electricity, travel, buy products, and generate waste every day, but most cannot see how these activities add up to greenhouse gas emissions. EcoTrack AI collects lifestyle and consumption data, converts each activity into CO2-equivalent (CO2e) emissions, totals them, identifies the largest contributors, generates personalized reduction recommendations, and presents everything in an interactive dashboard.

The interface is a core part of the product. It must have a distinctive visual identity (custom palette, strong typography, purposeful animation) and must remain accessible, responsive, and respectful of reduced-motion preferences.

## Glossary

- **EcoTrack_AI**: The complete application, including the user interface, calculation logic, and recommendation generation.
- **User**: A person who enters lifestyle data and views results.
- **Activity_Entry**: A single record of a User's consumption or behavior in one category, with a quantity, a unit, and a period.
- **Category**: A group of Activity_Entry records. The categories are Electricity, Transportation, Products, and Waste.
- **Emission_Factor**: A documented coefficient that converts one unit of an activity into kilograms of CO2e (kg CO2e).
- **Emission_Factor_Table**: The versioned data set of Emission_Factor values, each with a unit and a source citation.
- **Emission_Calculator**: The component that applies Emission_Factor values to Activity_Entry records.
- **CO2e**: Carbon dioxide equivalent, the common unit for greenhouse gas emissions, expressed in kilograms (kg CO2e).
- **Footprint**: The set of calculated emissions for a User over a Reporting_Period, including per-entry, per-Category, and total values.
- **Reporting_Period**: The time span a Footprint covers. The supported periods are day, week, month, and year.
- **Contributor**: A Category or an individual Activity_Entry that adds to the Footprint.
- **Recommendation_Engine**: The component that produces personalized suggestions for reducing emissions.
- **Recommendation**: A suggested action with a title, explanation, estimated saving in kg CO2e per Reporting_Period, and the Category it applies to.
- **Dashboard**: The interactive screen that shows the Footprint, charts, top Contributors, and Recommendations.
- **Data_Store**: The persistence layer that saves User profile data and Activity_Entry records.
- **Design_System**: The defined set of color tokens, typography, spacing, and motion rules used by the user interface.
- **Reduced_Motion_Preference**: The operating system or browser setting (prefers-reduced-motion: reduce) indicating that the User wants minimal animation.
- **Entry_Form**: The user interface used to enter and edit Activity_Entry records.

## Requirements

### Requirement 1: Collect Lifestyle and Consumption Data

**User Story:** As a user, I want to enter my daily habits and consumption, so that the system can estimate my carbon footprint.

#### Acceptance Criteria

1. THE Entry_Form SHALL accept Activity_Entry records in the Electricity, Transportation, Products, and Waste Categories.
2. WHEN a User selects the Electricity Category, THE Entry_Form SHALL accept electricity use in kilowatt-hours and an energy source type of grid, solar, or natural gas.
3. WHEN a User selects the Transportation Category, THE Entry_Form SHALL accept a transport mode, a distance in kilometers, and a trip count. The transport modes are car (petrol), car (diesel), car (electric), motorcycle, bus, train, metro, bicycle, walking, and flight.
4. WHEN a User selects the Products Category, THE Entry_Form SHALL accept a product type, a quantity, and a unit. The product types include food items (beef, poultry, vegetables, dairy), clothing, and electronics.
5. WHEN a User selects the Waste Category, THE Entry_Form SHALL accept a waste type of landfill, recycled, or composted, and a weight in kilograms.
6. THE Entry_Form SHALL require each Activity_Entry to include a Category, a quantity greater than zero, a unit, and a Reporting_Period.
7. IF a User submits an Activity_Entry with a missing required field, THEN THE Entry_Form SHALL display an error message naming the missing field next to that field.
8. IF a User submits an Activity_Entry with a quantity that is not a number or is less than or equal to zero, THEN THE Entry_Form SHALL reject the entry and display an error message that states the accepted range.
9. THE Entry_Form SHALL allow a User to edit and delete saved Activity_Entry records.
10. WHEN a User saves an Activity_Entry, THE Data_Store SHALL persist the record so that the record is present after the page is reloaded.

### Requirement 2: Estimate Emissions per Activity

**User Story:** As a user, I want each activity converted into CO2e, so that I can see how much each habit contributes.

#### Acceptance Criteria

1. WHEN an Activity_Entry is saved, THE Emission_Calculator SHALL calculate its emissions as the entry quantity multiplied by the matching Emission_Factor.
2. THE Emission_Calculator SHALL express every emission result in kg CO2e.
3. THE Emission_Factor_Table SHALL store, for each Emission_Factor, a numeric value, a unit, and a source citation.
4. WHEN an Activity_Entry uses a Reporting_Period different from the Footprint Reporting_Period, THE Emission_Calculator SHALL normalize the emissions to the Footprint Reporting_Period using 7 days per week, 30 days per month, and 365 days per year.
5. IF no Emission_Factor matches an Activity_Entry, THEN THE Emission_Calculator SHALL exclude that entry from the total and THE Dashboard SHALL display a notice identifying the excluded entry.
6. WHEN an Activity_Entry has a zero-emission type such as walking, bicycle, or solar electricity, THE Emission_Calculator SHALL return 0 kg CO2e for that entry.
7. THE Emission_Calculator SHALL round displayed emission values to one decimal place and SHALL retain full precision in intermediate calculations.
8. THE Emission_Calculator SHALL produce the same output for the same Activity_Entry records and the same Emission_Factor_Table version.

### Requirement 3: Calculate Total Footprint

**User Story:** As a user, I want a single total of my emissions, so that I can understand my overall impact.

#### Acceptance Criteria

1. THE Emission_Calculator SHALL calculate the total Footprint as the sum of the emissions of all included Activity_Entry records for the selected Reporting_Period.
2. THE Emission_Calculator SHALL calculate a subtotal for each Category, and the Category subtotals SHALL sum to the total Footprint.
3. WHEN a User adds, edits, or deletes an Activity_Entry, THE Emission_Calculator SHALL recalculate the Footprint and THE Dashboard SHALL display the updated values within 500 milliseconds.
4. WHEN a User changes the Reporting_Period selection, THE Dashboard SHALL display the Footprint for the selected period.
5. WHILE no Activity_Entry records exist, THE Dashboard SHALL display a total of 0.0 kg CO2e and an empty-state prompt that links to the Entry_Form.
6. THE Dashboard SHALL display the annualized Footprint in tonnes CO2e alongside a reference value for the global average per-person footprint, with the reference source and year cited.

### Requirement 4: Identify Largest Emission Contributors

**User Story:** As a user, I want to know which activities produce the most emissions, so that I can focus my efforts where they matter most.

#### Acceptance Criteria

1. THE EcoTrack_AI SHALL rank Categories by their share of the total Footprint in descending order.
2. THE EcoTrack_AI SHALL rank individual Activity_Entry records by emissions in descending order.
3. THE Dashboard SHALL display the top three Contributors with their kg CO2e values and their percentage of the total Footprint.
4. THE EcoTrack_AI SHALL calculate percentage shares so that the Category percentages sum to 100 percent, within a rounding tolerance of 0.1 percentage points.
5. IF two Contributors have equal emissions, THEN THE EcoTrack_AI SHALL order them alphabetically by name.
6. WHILE the total Footprint is 0.0 kg CO2e, THE Dashboard SHALL hide the Contributor ranking and display the empty-state prompt.

### Requirement 5: Generate Personalized Recommendations

**User Story:** As a user, I want suggestions tailored to my habits, so that I can reduce my emissions with realistic actions.

#### Acceptance Criteria

1. WHEN a Footprint is calculated, THE Recommendation_Engine SHALL generate Recommendations based on the User's Activity_Entry records and Category subtotals.
2. THE Recommendation_Engine SHALL prioritize Recommendations for the Categories with the highest emissions.
3. THE Recommendation_Engine SHALL include in each Recommendation a title, an explanation, the applicable Category, and an estimated saving in kg CO2e per Reporting_Period.
4. THE Recommendation_Engine SHALL compute each estimated saving from the User's own data and the Emission_Factor_Table, and the saving SHALL NOT exceed the emissions of the Activity_Entry records the Recommendation targets.
5. THE Recommendation_Engine SHALL order Recommendations by estimated saving in descending order.
6. THE Recommendation_Engine SHALL return between 3 and 8 Recommendations when at least one Activity_Entry has emissions greater than 0 kg CO2e.
7. WHERE the AI language model service is enabled, THE Recommendation_Engine SHALL use the service to write the explanation text for each Recommendation.
8. IF the AI language model service is unavailable or returns an error, THEN THE Recommendation_Engine SHALL use rule-based explanation text and THE Dashboard SHALL continue to display Recommendations.
9. WHEN a User marks a Recommendation as adopted, THE Dashboard SHALL display the projected Footprint after applying the saving and the projected percentage reduction.
10. WHEN a User dismisses a Recommendation, THE Recommendation_Engine SHALL exclude that Recommendation from subsequent results for that User.

### Requirement 6: Interactive Dashboard

**User Story:** As a user, I want an interactive dashboard, so that I can explore my footprint visually.

#### Acceptance Criteria

1. THE Dashboard SHALL display the total Footprint, a Category breakdown chart, a trend chart across Reporting_Period intervals, the top Contributors, and the Recommendations.
2. WHEN a User hovers over or focuses a chart segment, THE Dashboard SHALL display a tooltip with the segment name, kg CO2e value, and percentage share.
3. WHEN a User selects a Category in the breakdown chart, THE Dashboard SHALL filter the Contributor list and Recommendations to that Category.
4. WHEN a User clears the Category selection, THE Dashboard SHALL restore the unfiltered view.
5. THE Dashboard SHALL provide a text or table alternative for every chart that lists the same values as the chart.
6. WHEN a User requests an export, THE Dashboard SHALL download the Footprint, Category subtotals, and Recommendations as a CSV file.
7. THE Dashboard SHALL display the Emission_Factor_Table version and the source citations used for the current Footprint.
8. WHILE data is loading, THE Dashboard SHALL display a loading indicator in place of each pending section.
9. IF the Data_Store fails to load or save data, THEN THE Dashboard SHALL display an error message that describes the failure and offers a retry action.

### Requirement 7: Data Persistence and Privacy

**User Story:** As a user, I want my data saved and kept private, so that I can return to track progress without exposing personal information.

#### Acceptance Criteria

1. THE Data_Store SHALL persist Activity_Entry records and User settings between sessions.
2. WHEN a User requests deletion of all data, THE Data_Store SHALL remove all of that User's Activity_Entry records and settings after the User confirms the action.
3. THE EcoTrack_AI SHALL transmit to the AI language model service only aggregated Category totals and Recommendation context, and SHALL exclude names, email addresses, and free-text notes.
4. THE EcoTrack_AI SHALL store secret keys for external services in server-side environment configuration and SHALL exclude them from client-delivered code.
5. WHEN a User exports data, THE EcoTrack_AI SHALL produce the export as a file on the User's device without sending the data to a third party.
6. FOR ALL valid Activity_Entry records, serializing the record to JSON and then deserializing the JSON SHALL produce an equivalent record (round-trip property).
7. IF the Data_Store contains a record that fails schema validation on load, THEN THE EcoTrack_AI SHALL skip that record and THE Dashboard SHALL display a notice that states the number of skipped records.

### Requirement 8: Import and Export Serialization

**User Story:** As a user, I want to back up and restore my activity data, so that I can move between devices.

#### Acceptance Criteria

1. WHEN a User requests a data backup, THE EcoTrack_AI SHALL serialize all Activity_Entry records into a JSON file that includes a schema version number.
2. WHEN a User imports a JSON backup file, THE EcoTrack_AI SHALL parse the file into Activity_Entry records and add them to the Data_Store.
3. IF an imported file is not valid JSON or does not match the schema, THEN THE EcoTrack_AI SHALL reject the file and display an error message that names the first validation failure.
4. THE Pretty_Printer SHALL format Activity_Entry records back into the backup JSON format.
5. FOR ALL valid sets of Activity_Entry records, parsing then printing then parsing the backup file SHALL produce an equivalent set of records (round-trip property).

### Requirement 9: Distinctive Visual Design Quality

**User Story:** As a user, I want an interface with its own identity, so that the product feels crafted and memorable instead of generic.

#### Acceptance Criteria

1. THE Design_System SHALL define a single documented visual concept that ties together color, typography, imagery, and motion across all screens.
2. THE Design_System SHALL define color tokens for background, surface, primary text, secondary text, accent, and one color per Category, and the user interface SHALL reference these tokens instead of hard-coded color values.
3. THE Design_System SHALL use a distinctive palette that excludes the default purple-to-blue gradient on white, default framework theme colors, and generic stock illustration styles.
4. THE Design_System SHALL define a spacing scale, a corner radius scale, and an elevation scale, and every screen SHALL use values from these scales.
5. THE Dashboard SHALL display the total Footprint as the most visually prominent element on the screen.
6. THE EcoTrack_AI SHALL use custom data visualizations whose shapes, colors, and labels represent the Category data directly, instead of unstyled default chart components.
7. THE EcoTrack_AI SHALL display consistent visual treatment for each Category across the Entry_Form, charts, Contributor list, and Recommendations.
8. THE EcoTrack_AI SHALL use real content and units in every screen state and SHALL exclude placeholder text such as "Lorem ipsum" from delivered screens.

### Requirement 10: Typography

**User Story:** As a user, I want clear and characterful typography, so that numbers and guidance are easy to read and the product has a strong voice.

#### Acceptance Criteria

1. THE Design_System SHALL define a display typeface for headings and key figures and a separate text typeface for body copy, and neither typeface SHALL be a system default font stack alone.
2. THE Design_System SHALL define a type scale with at least six sizes and assign a weight and line height to each size.
3. THE Dashboard SHALL render numeric emission values with tabular figures so that digits align in columns.
4. THE EcoTrack_AI SHALL set body text to a size of at least 16 CSS pixels and a line height of at least 1.5.
5. THE EcoTrack_AI SHALL limit body text line length to between 45 and 85 characters.
6. WHEN web fonts are loading, THE EcoTrack_AI SHALL display text using a fallback font with a size-adjusted metric match, and the layout shift caused by the font swap SHALL stay below a Cumulative Layout Shift score of 0.1.
7. THE EcoTrack_AI SHALL load typefaces from files served with the application, without a request to a third-party font host at runtime.

### Requirement 11: Motion and Animation

**User Story:** As a user, I want polished, meaningful animation, so that the interface feels alive and helps me understand changes in my data.

#### Acceptance Criteria

1. WHEN the Dashboard first renders, THE Dashboard SHALL play an entrance sequence in which the total Footprint value counts up from 0.0 to the calculated value in 1.2 seconds or less.
2. WHEN the Footprint changes, THE Dashboard SHALL animate the transition of the total value, chart segments, and Contributor ranks from their previous state to the new state in 600 milliseconds or less.
3. WHEN a User scrolls a Dashboard section into view, THE Dashboard SHALL reveal that section with a staggered entrance animation with a delay of no more than 80 milliseconds between items.
4. WHEN a User hovers over or focuses an interactive element, THE EcoTrack_AI SHALL provide visual feedback within 100 milliseconds.
5. THE EcoTrack_AI SHALL animate only transform and opacity properties for continuous and entrance animations.
6. THE EcoTrack_AI SHALL define motion durations and easing curves as named tokens in the Design_System.
7. WHILE the Reduced_Motion_Preference is active, THE EcoTrack_AI SHALL replace movement-based animation with an opacity fade of 150 milliseconds or less, and SHALL display counted values at their final value without counting.
8. WHILE the Dashboard is animating, THE EcoTrack_AI SHALL keep interaction input responsive so that the response to a click or key press begins within 100 milliseconds.
9. THE EcoTrack_AI SHALL sustain a frame rate of at least 50 frames per second during Dashboard animations on a device with the minimum specification of a mid-range smartphone released within the last four years.
10. THE EcoTrack_AI SHALL exclude auto-playing animations that run for longer than 5 seconds unless the User can pause them.

### Requirement 12: Accessibility

**User Story:** As a user with diverse abilities, I want the application to be usable with my assistive tools, so that I can understand my footprint independently.

#### Acceptance Criteria

1. THE EcoTrack_AI SHALL conform to WCAG 2.2 Level AA.
2. THE EcoTrack_AI SHALL provide a text contrast ratio of at least 4.5:1 for body text and at least 3:1 for large text and user interface component boundaries.
3. THE EcoTrack_AI SHALL allow every interactive element to be operated using only a keyboard, in a logical focus order.
4. THE EcoTrack_AI SHALL display a visible focus indicator with a contrast ratio of at least 3:1 on every focusable element.
5. THE Entry_Form SHALL associate each input with a visible label and SHALL announce validation errors to screen readers.
6. THE EcoTrack_AI SHALL convey Category and status information using text or icons in addition to color.
7. WHEN the Footprint updates, THE Dashboard SHALL announce the new total to screen readers through a polite live region.
8. THE EcoTrack_AI SHALL size every touch target to at least 44 by 44 CSS pixels.
9. THE EcoTrack_AI SHALL remain usable when the browser text size is increased to 200 percent.
10. THE EcoTrack_AI SHALL use semantic landmarks and a single level-one heading on each screen.

### Requirement 13: Responsive Layout

**User Story:** As a user, I want the application to work well on my phone, tablet, or desktop, so that I can track my footprint anywhere.

#### Acceptance Criteria

1. THE EcoTrack_AI SHALL render without horizontal scrolling at viewport widths from 320 CSS pixels to 2560 CSS pixels.
2. WHILE the viewport width is less than 640 CSS pixels, THE Dashboard SHALL arrange sections in a single column.
3. WHILE the viewport width is 1024 CSS pixels or greater, THE Dashboard SHALL arrange the total Footprint, charts, and Recommendations in a multi-column layout.
4. WHILE the viewport width is less than 640 CSS pixels, THE Entry_Form SHALL display one field per row.
5. THE EcoTrack_AI SHALL scale charts to the width of their container and keep labels legible at 320 CSS pixels.
6. THE EcoTrack_AI SHALL support light and dark color schemes, defaulting to the User's operating system preference.
7. WHEN a User changes the color scheme, THE EcoTrack_AI SHALL apply the new scheme to all screens and persist the selection.

### Requirement 14: Performance and Reliability

**User Story:** As a user, I want the application to load fast and keep working, so that tracking my footprint is not a chore.

#### Acceptance Criteria

1. WHEN a User opens the application on a 4G connection, THE EcoTrack_AI SHALL display the Largest Contentful Paint element within 2.5 seconds.
2. THE EcoTrack_AI SHALL deliver an initial JavaScript payload of no more than 200 kilobytes compressed.
3. THE EcoTrack_AI SHALL achieve a Lighthouse accessibility score of at least 95 on the Dashboard and Entry_Form screens.
4. IF an unexpected runtime error occurs in one Dashboard section, THEN THE EcoTrack_AI SHALL contain the error to that section and display a message with a retry action while the other sections continue to function.
5. WHEN the device has no network connection, THE EcoTrack_AI SHALL continue to support data entry, emission calculation, and rule-based Recommendations using locally stored data.
