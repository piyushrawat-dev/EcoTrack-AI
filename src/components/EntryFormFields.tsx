import type { ChangeEvent, ReactNode } from 'react';
import type { Option } from './entryFormModel';

interface BaseFieldProps {
  id: string;
  label: string;
  /** Short help text, e.g. the accepted range. Linked to the input with aria-describedby. */
  hint?: string;
  /** Inline error message shown next to the field and announced by screen readers (Req 1.7, 12.5). */
  error?: string;
  required?: boolean;
  /** Spans both columns on wide viewports. */
  wide?: boolean;
}

function describedBy(id: string, hint?: string, error?: string): string | undefined {
  const ids = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean);
  return ids.length > 0 ? ids.join(' ') : undefined;
}

function FieldShell({
  id,
  label,
  hint,
  error,
  required,
  wide,
  children,
}: BaseFieldProps & { children: ReactNode }) {
  return (
    <div className={`ef-field${wide ? ' ef-field--wide' : ''}${error ? ' ef-field--invalid' : ''}`}>
      <label className="ef-label" htmlFor={id}>
        {label}
        {required && <span className="ef-required"> (required)</span>}
      </label>
      {children}
      {hint && (
        <p className="ef-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {error && (
        <p className="ef-error" id={`${id}-error`}>
          <span aria-hidden="true" className="ef-error-mark">
            !
          </span>
          {error}
        </p>
      )}
    </div>
  );
}

interface TextFieldProps extends BaseFieldProps {
  value: string;
  onChange: (value: string) => void;
  inputMode?: 'decimal' | 'numeric' | 'text';
  /** Fixed unit shown beside the input, e.g. "kWh". */
  suffix?: string;
}

export function TextField({ value, onChange, inputMode = 'decimal', suffix, ...shell }: TextFieldProps) {
  const { id, hint, error } = shell;
  return (
    <FieldShell {...shell}>
      <div className="ef-input-wrap">
        <input
          id={id}
          className="ef-control"
          type="text"
          inputMode={inputMode}
          autoComplete="off"
          value={value}
          onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-required={shell.required ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
        />
        {suffix && (
          <span className="ef-suffix" aria-hidden="true">
            {suffix}
          </span>
        )}
      </div>
    </FieldShell>
  );
}

interface SelectFieldProps extends BaseFieldProps {
  value: string;
  options: Option[];
  placeholder: string;
  onChange: (value: string) => void;
}

export function SelectField({ value, options, placeholder, onChange, ...shell }: SelectFieldProps) {
  const { id, hint, error } = shell;
  return (
    <FieldShell {...shell}>
      <select
        id={id}
        className="ef-control ef-select"
        value={value}
        onChange={(e: ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-required={shell.required ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
      >
        <option value="">{placeholder}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}
