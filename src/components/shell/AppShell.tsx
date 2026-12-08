import { useCallback, useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { APP_HREF, HOME_HREF, useRoute } from '../../home/useRoute';
import { focusChat, requestFocus } from './focusRequest';
import { SiteFooter } from './SiteFooter';
import './appShell.css';

export interface AppShellProps {
  /** Controls rendered in the navbar, e.g. the color scheme toggle. */
  headerControls?: ReactNode;
  /** Sign in / account controls. */
  authControls?: ReactNode;
  /** Page title (the single h1). */
  title?: string;
  /** One line under the title that says what the page is for. */
  intro?: string;
  children: ReactNode;
}

/**
 * Page frame: skip link, a floating island navbar (brand, page links, display and account
 * controls; the links collapse into a Menu dropdown when the bar is narrower than 60rem), and
 * the single h1 (Req 12.3, 12.4). DOM order equals visual order, so keyboard focus order is
 * logical (Req 12.10).
 */
export function AppShell({
  headerControls,
  authControls,
  title = 'EcoTrack AI',
  intro = 'Measure your carbon footprint and find the biggest ways to cut it.',
  children,
}: AppShellProps) {
  const route = useRoute();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLDivElement>(null);

  const closeMenu = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    // A press anywhere outside the bar and its dropdown closes the menu.
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && navRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  // Ask EcoTrack: on the dashboard, focus the chat in place; elsewhere, ask the dashboard to.
  const askEcoTrack = (e: MouseEvent<HTMLAnchorElement>) => {
    setOpen(false);
    if (route === 'app') {
      e.preventDefault();
      focusChat();
    } else {
      requestFocus('chat');
    }
  };

  return (
    <div className="shell">
      <a className="shell-skip" href="#main-content">
        Skip to main content
      </a>
      <header className="shell-nav">
        <div className="shell-nav-inner" ref={navRef}>
          <a className="shell-brand" href={HOME_HREF}>
            <span className="shell-brand-mark" aria-hidden="true" />
            EcoTrack AI
          </a>
          <button
            ref={toggleRef}
            type="button"
            className="shell-menu-btn"
            aria-expanded={open}
            aria-controls={menuId}
            onClick={() => setOpen((o) => !o)}
          >
            <span className="shell-menu-icon" aria-hidden="true" />
            Menu
          </button>
          <div id={menuId} className="shell-menu" data-open={open}>
            <nav aria-label="Main" className="shell-links">
              <a href={HOME_HREF} aria-current={route === 'home' ? 'page' : undefined} onClick={closeMenu}>
                Home
              </a>
              <a href={APP_HREF} aria-current={route === 'app' ? 'page' : undefined} onClick={closeMenu}>
                Dashboard
              </a>
              <a href={APP_HREF} onClick={askEcoTrack}>
                Ask EcoTrack
              </a>
            </nav>
            <div className="shell-controls">
              {headerControls}
              {authControls}
            </div>
          </div>
        </div>
      </header>
      <main id="main-content" className="shell-main" tabIndex={-1}>
        <div className="shell-intro">
          <h1 className="shell-title">{title}</h1>
          <p className="shell-tagline">{intro}</p>
        </div>
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}

