import { useId } from 'react';
import { useAppState } from '../../state';
import type { ColorSchemeSetting } from '../../state/AppStateContext';

const OPTIONS: ReadonlyArray<{ value: ColorSchemeSetting; label: string }> = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

/** Light / dark / system selector; the choice is persisted by the app state (Req 13.7). */
export function ColorSchemeToggle() {
  const { colorScheme, setColorScheme } = useAppState();
  const name = useId();

  return (
    <fieldset className="scheme-toggle">
      <legend className="scheme-toggle-legend">Color scheme</legend>
      <div className="scheme-toggle-options">
        {OPTIONS.map((o) => (
          <label key={o.value} className="scheme-toggle-option">
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={colorScheme === o.value}
              onChange={() => setColorScheme(o.value)}
            />
            <span className="scheme-toggle-face">{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
