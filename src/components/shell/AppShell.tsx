import type { ReactNode } from 'react';
import './appShell.css';

export interface AppShellProps {
  /** Controls rendered in the header, e.g. the color scheme toggle. */
  headerControls?: ReactNode;
  children: ReactNode;
}

/**
 * Page frame with semantic landmarks and the single h1 for the screen
 * (Req 12.3, 12.4). DOM order equals visual order, so keyboard focus order
 * is logical: skip link, header controls, main content (Req 12.10).
 */
export function AppShell({ headerControls, children }: AppShellProps) {
  return (
    <div className="shell">
      <a className="shell-skip" href="#main-content">
        Skip to main content
      </a>
      <header className="shell-header">
        <div className="shell-header-text">
          <h1 className="shell-title">EcoTrack AI</h1>
          <p className="shell-tagline">Measure your carbon footprint and find the biggest ways to cut it.</p>
        </div>
        {headerControls && <nav aria-label="Display settings">{headerControls}</nav>}
      </header>
      <main id="main-content" className="shell-main" tabIndex={-1}>
        {children}
      </main>
      <footer className="shell-footer">
        <p>Your data stays on this device unless you export it.</p>
      </footer>
    </div>
  );
}
