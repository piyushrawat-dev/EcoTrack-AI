import { useId } from 'react';
import { useAppState } from '../../state';
import type { ColorSchemeSetting } from '../../state/AppStateContext';
import { DesktopIcon, MoonIcon, SunIcon } from '../icons';

const OPTIONS = [
  { value: 'light', label: 'Light', Icon: SunIcon },
  { value: 'dark', label: 'Dark', Icon: MoonIcon },
  { value: 'system', label: 'System', Icon: DesktopIcon },
] as const satisfies ReadonlyArray<{ value: ColorSchemeSetting; label: string; Icon: unknown }>;

/**
 * Light / dark / system selector; the choice is persisted by the app state (Req 13.7).
 * Each option is an icon radio; its text stays the accessible name and is shown only inside
 * the open navbar dropdown. The title gives mouse users the same label.
 */
export function ColorSchemeToggle() {
  const { colorScheme, setColorScheme } = useAppState();
  const name = useId();

  return (
    <fieldset className="scheme-toggle">
      <legend className="scheme-toggle-legend">Color scheme</legend>
      <div className="scheme-toggle-options">
        {OPTIONS.map(({ value, label, Icon }) => (
          <label key={value} className="scheme-toggle-option" title={label}>
            <input
              type="radio"
              name={name}
              value={value}
              checked={colorScheme === value}
              onChange={() => setColorScheme(value)}
            />
            <span className="scheme-toggle-face">
              <Icon size={20} weight="regular" aria-hidden="true" focusable="false" />
              <span className="scheme-toggle-text">{label}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
