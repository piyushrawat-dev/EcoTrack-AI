import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { DataStoreError, type DataStore } from '../data/dataStore';
import {
  CATEGORIES,
  type ActivityEntry,
  type Category,
  type EntryFormValidationError,
  type ReportingPeriod,
} from '../domain';
import { useOptionalAppState } from '../state';
import { CATEGORY_META } from './categoryMeta';
import { CategoryIcon } from './CategoryIcon';
import { CheckIcon, PlusIcon } from './icons';
import { SelectField, TextField } from './EntryFormFields';
import {
  MODE_OPTIONS,
  PERIOD_OPTIONS,
  PRODUCT_OPTIONS,
  SOURCE_OPTIONS,
  WASTE_OPTIONS,
  defaultProductUnit,
  emptyFormState,
  productUnitOptions,
  stateFromEntry,
  validateForm,
  type EntryFormState,
} from './entryFormModel';
import './entryForm.css';

export interface EntryFormProps {
  /**
   * Persistence layer (Req 1.9, 1.10). Inside an AppStateProvider the form saves and deletes through
   * the app state instead (same store), so the dashboard updates at once.
   */
  store: DataStore;
  /** When set, the form edits this entry instead of creating a new one (Req 1.9). */
  entry?: ActivityEntry;
  onSaved?: (entry: ActivityEntry) => void;
  onDeleted?: (id: string) => void;
  onCancel?: () => void;
  /** Form title. Default: "Edit activity" when editing, else "Add an activity". */
  heading?: string;
  /** Level of the title element. Default 2. */
  headingLevel?: 2 | 3;
  /**
   * Records new entries with this reporting period and hides the period select (the signed-in daily
   * log uses 'day'). An edit keeps the entry's own period.
   */
  fixedPeriod?: ReportingPeriod;
  /** Usage date (`YYYY-MM-DD`) for new entries. An edit keeps the entry's own usage date. */
  usageDate?: string;
  /** Period preselected for new entries when there is no fixed period. */
  defaultPeriod?: ReportingPeriod;
}

const QUANTITY_HINT = 'Accepted range: a number greater than 0.';

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `entry-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function EntryForm({
  store,
  entry,
  onSaved,
  onDeleted,
  onCancel,
  heading,
  headingLevel = 2,
  fixedPeriod,
  usageDate,
  defaultPeriod,
}: EntryFormProps) {
  const app = useOptionalAppState();
  const baseId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, setState] = useState<EntryFormState>(() =>
    entry ? stateFromEntry(entry) : { ...emptyFormState(), reportingPeriod: fixedPeriod ?? defaultPeriod ?? '' },
  );
  const [errors, setErrors] = useState<EntryFormValidationError[]>([]);
  const [submitCount, setSubmitCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [status, setStatus] = useState('');

  const editing = entry !== undefined;
  const fieldId = (field: string) => `${baseId}-${field.replace('.', '-')}`;
  const errorFor = (field: string) => errors.find((e) => e.field === field)?.message;

  // After a failed submit, move focus to the first invalid field so screen readers read its error.
  useEffect(() => {
    if (submitCount === 0 || errors.length === 0) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    // Only re-run when a new submit produced errors.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitCount]);

  function patch(update: Partial<EntryFormState>, field?: string) {
    setState((s) => ({ ...s, ...update }));
    setStatus('');
    if (field) setErrors((list) => list.filter((e) => e.field !== field));
  }

  function selectCategory(category: Category) {
    if (category === state.category) return;
    setState({
      ...emptyFormState(category),
      reportingPeriod: state.reportingPeriod,
      unit: category === 'products' ? 'kg' : emptyFormState(category).unit,
    });
    setErrors([]);
    setSaveError(null);
    setStatus('');
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaveError(null);
    const now = new Date().toISOString();
    const result = validateForm(fixedPeriod && !entry ? { ...state, reportingPeriod: fixedPeriod } : state, {
      id: entry?.id ?? newId(),
      createdAt: entry?.createdAt ?? now,
      updatedAt: now,
      usageDate: entry ? entry.usageDate : usageDate,
    });
    if (!result.ok) {
      setErrors(result.errors);
      setSubmitCount((n) => n + 1);
      return;
    }
    setErrors([]);
    setBusy(true);
    try {
      if (app) await app.saveEntry(result.entry);
      else await store.saveEntry(result.entry);
      setStatus(`${editing ? 'Updated' : 'Saved'} ${CATEGORY_META[result.entry.category].label} entry.`);
      // Keep the chosen period, so the next entry for the same span needs one step less.
      if (!editing) setState({ ...emptyFormState(state.category), reportingPeriod: state.reportingPeriod });
      onSaved?.(result.entry);
    } catch (error) {
      setSaveError(describeFailure(error, 'save'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!entry) return;
    setSaveError(null);
    setBusy(true);
    try {
      if (app) await app.deleteEntry(entry.id);
      else await store.deleteEntry(entry.id);
      setStatus('Entry deleted.');
      onDeleted?.(entry.id);
    } catch (error) {
      setSaveError(describeFailure(error, 'delete'));
    } finally {
      setBusy(false);
    }
  }

  const meta = CATEGORY_META[state.category];
  const Title = headingLevel === 3 ? 'h3' : 'h2';
  const periodField = fixedPeriod ? null : (
    <SelectField
      id={fieldId('reportingPeriod')}
      label="Reporting period"
      required
      placeholder="Select a period"
      options={PERIOD_OPTIONS}
      value={state.reportingPeriod}
      onChange={(v) => patch({ reportingPeriod: v }, 'reportingPeriod')}
      error={errorFor('reportingPeriod')}
    />
  );

  return (
    <form
      ref={formRef}
      className="ef"
      onSubmit={handleSubmit}
      noValidate
      aria-labelledby={`${baseId}-title`}
      style={{ ['--ef-category' as string]: meta.colorVar }}
    >
      <Title className="ef-title" id={`${baseId}-title`}>
        {heading ?? (editing ? 'Edit activity' : 'Add an activity')}
      </Title>

      <fieldset className="ef-categories">
        <legend className="ef-label">Category</legend>
        <div className="ef-category-grid">
          {CATEGORIES.map((c) => (
            <label
              key={c}
              className="ef-category"
              style={{ ['--ef-cat' as string]: CATEGORY_META[c].colorVar }}
            >
              <input
                type="radio"
                name={`${baseId}-category`}
                value={c}
                checked={state.category === c}
                onChange={() => selectCategory(c)}
              />
              <span className="ef-category-face">
                <CategoryIcon category={c} />
                <span>{CATEGORY_META[c].label}</span>
                <CheckIcon className="ef-check" size={16} weight="regular" aria-hidden="true" focusable="false" />
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {/* Error summary: one polite-to-assertive announcement of every problem (Req 12.5). */}
      <div role="alert" className="ef-summary-region">
        {errors.length > 0 && (
          <div className="ef-summary">
            <p className="ef-summary-title">
              {errors.length === 1 ? 'Fix 1 problem to continue:' : `Fix ${errors.length} problems to continue:`}
            </p>
            <ul>
              {errors.map((e) => (
                <li key={e.field}>{e.message}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="ef-grid">
        {state.category === 'electricity' && (
          <>
            <TextField
              id={fieldId('quantity')}
              label="Electricity use"
              required
              suffix="kWh"
              hint={QUANTITY_HINT}
              value={state.quantity}
              onChange={(v) => patch({ quantity: v }, 'quantity')}
              error={errorFor('quantity')}
            />
            <SelectField
              id={fieldId('details.sourceType')}
              label="Energy source"
              required
              placeholder="Select a source"
              options={SOURCE_OPTIONS}
              value={state.sourceType}
              onChange={(v) => patch({ sourceType: v }, 'details.sourceType')}
              error={errorFor('details.sourceType')}
            />
            {periodField}
          </>
        )}

        {state.category === 'transportation' && (
          <>
            <SelectField
              id={fieldId('details.mode')}
              label="Transport mode"
              required
              placeholder="Select a mode"
              options={MODE_OPTIONS}
              value={state.mode}
              onChange={(v) => patch({ mode: v }, 'details.mode')}
              error={errorFor('details.mode')}
            />
            <TextField
              id={fieldId('details.distanceKm')}
              label="Distance per trip"
              required
              suffix="km"
              hint="Accepted range: a number greater than 0."
              value={state.distanceKm}
              onChange={(v) => patch({ distanceKm: v }, 'details.distanceKm')}
              error={errorFor('details.distanceKm')}
            />
            <TextField
              id={fieldId('details.tripCount')}
              label="Trip count"
              required
              inputMode="numeric"
              hint="Accepted range: a whole number of 1 or more."
              value={state.tripCount}
              onChange={(v) => patch({ tripCount: v }, 'details.tripCount')}
              error={errorFor('details.tripCount')}
            />
            {periodField}
          </>
        )}

        {state.category === 'products' && (
          <>
            <SelectField
              id={fieldId('details.productType')}
              label="Product type"
              required
              placeholder="Select a product"
              options={PRODUCT_OPTIONS}
              value={state.productType}
              onChange={(v) => patch({ productType: v, unit: defaultProductUnit(v) }, 'details.productType')}
              error={errorFor('details.productType')}
            />
            <TextField
              id={fieldId('quantity')}
              label="Quantity"
              required
              hint={QUANTITY_HINT}
              value={state.quantity}
              onChange={(v) => patch({ quantity: v }, 'quantity')}
              error={errorFor('quantity')}
            />
            <SelectField
              id={fieldId('unit')}
              label="Unit"
              required
              placeholder="Select a unit"
              options={productUnitOptions(state.productType)}
              value={state.unit}
              onChange={(v) => patch({ unit: v }, 'unit')}
              error={errorFor('unit')}
            />
            {periodField}
          </>
        )}

        {state.category === 'waste' && (
          <>
            <SelectField
              id={fieldId('details.wasteType')}
              label="Waste type"
              required
              placeholder="Select a waste type"
              options={WASTE_OPTIONS}
              value={state.wasteType}
              onChange={(v) => patch({ wasteType: v }, 'details.wasteType')}
              error={errorFor('details.wasteType')}
            />
            <TextField
              id={fieldId('quantity')}
              label="Weight"
              required
              suffix="kg"
              hint={QUANTITY_HINT}
              value={state.quantity}
              onChange={(v) => patch({ quantity: v }, 'quantity')}
              error={errorFor('quantity')}
            />
            {periodField}
          </>
        )}
      </div>

      {saveError && (
        <p role="alert" className="ef-save-error">
          {saveError}
        </p>
      )}
      <p role="status" className="ef-status">
        {status}
      </p>

      <div className="ef-actions">
        <button type="submit" className="ef-button ef-button--primary" disabled={busy}>
          {!editing && <PlusIcon size={18} weight="regular" aria-hidden="true" focusable="false" />}
          {editing ? 'Save changes' : 'Add entry'}
        </button>
        {onCancel && (
          <button type="button" className="ef-button" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        )}
        {editing && (
          <button type="button" className="ef-button ef-button--danger" onClick={handleDelete} disabled={busy}>
            Delete entry
          </button>
        )}
      </div>
    </form>
  );
}

function describeFailure(error: unknown, action: 'save' | 'delete'): string {
  const detail = error instanceof DataStoreError ? ` (${error.operation})` : '';
  return `Could not ${action} the entry${detail}. Your input is still here. Try again.`;
}
