/**
 * Moves focus to the dashboard's Entry_Form (#entry-form): to its checked category radio, so the
 * first key press picks a category or tabs to the first field. Used by the empty-state buttons
 * instead of a hash link, which would change the route.
 */
export function focusEntryForm(): void {
  const form = document.getElementById('entry-form');
  const target =
    form?.querySelector<HTMLElement>('input[type="radio"]:checked') ??
    form?.querySelector<HTMLElement>('input, select, button');
  target?.focus();
}
