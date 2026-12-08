import { EMISSION_FACTOR_TABLE } from '../../domain';
import { APP_HREF, HOME_HREF } from '../../home/useRoute';
import { listDataSources } from './dataSources';
import './siteFooter.css';

const SOURCES = listDataSources(EMISSION_FACTOR_TABLE);

/** Minimal site footer: brand, essential links, emission factor sources (Req 6.7) and copyright. */
export function SiteFooter() {
  return (
    <footer className="sf">
      <div className="sf-row">
        <p className="sf-name">
          <span className="sf-mark" aria-hidden="true" />
          EcoTrack AI
        </p>
        <nav className="sf-links" aria-label="Footer">
          <a href={HOME_HREF}>Home</a>
          <a href={APP_HREF}>Dashboard</a>
        </nav>
        <details className="sf-sources">
          <summary>Data sources</summary>
          <div className="sf-panel">
            <p className="sf-text">
              Emission factor table version <strong>{EMISSION_FACTOR_TABLE.version}</strong>
            </p>
            <ul className="sf-list">
              {SOURCES.map((s) => (
                <li key={s.name}>
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noopener noreferrer">
                      {s.name}
                      <span className="sf-sr"> (opens in a new tab)</span>
                    </a>
                  ) : (
                    <span className="sf-plain">{s.name}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </details>
        <p className="sf-copy">&copy; {new Date().getFullYear()} EcoTrack AI</p>
      </div>
    </footer>
  );
}
