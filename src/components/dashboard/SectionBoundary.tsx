import { Component, type ErrorInfo, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { useReveal } from '../../design-system/motion';
import { useAppState } from '../../state';
import { WarningCircleIcon } from '../icons';
import './dashboard.css';

interface BoundaryProps {
  title: string;
  children: ReactNode;
}

interface BoundaryState {
  error: Error | null;
}

/** Catches render errors in one section so the rest of the Dashboard keeps working (Req 14.4). */
export class SectionBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`Dashboard section "${this.props.title}" failed`, error, info.componentStack);
  }

  private reset = () => this.setState({ error: null });

  render() {
    if (this.state.error) {
      return (
        <div className="dsb-message dsb-message--error" role="alert">
          <p>
            <WarningCircleIcon className="dsb-mark" size={20} weight="regular" aria-hidden="true" focusable="false" />
            The {this.props.title} section could not be displayed.
          </p>
          <button type="button" className="dsb-button" onClick={this.reset}>
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export interface DashboardSectionProps {
  /** Human-readable section name used in loading and error messages. */
  title: string;
  children: ReactNode;
}

/**
 * Wraps a Dashboard section with its own error boundary, a loading indicator while the Data_Store
 * is loading (Req 6.8), and a Data_Store failure message with a retry action (Req 6.9).
 */
export function DashboardSection({ title, children }: DashboardSectionProps) {
  const { loading, error, retry } = useAppState();
  const reveal = useReveal('fadeUp');

  let body: ReactNode;
  if (loading) {
    body = (
      <div className="dsb-skeleton">
        <span className="dsb-bar dsb-bar--short" aria-hidden="true" />
        <span className="dsb-bar" aria-hidden="true" />
        <span className="dsb-bar dsb-bar--mid" aria-hidden="true" />
        <p className="dsb-loading" role="status" aria-live="polite">
          Loading {title}...
        </p>
      </div>
    );
  } else if (error) {
    body = (
      <div className="dsb-message dsb-message--error" role="alert">
        <p>
          <WarningCircleIcon className="dsb-mark" size={20} weight="regular" aria-hidden="true" focusable="false" />
          Could not load your data for {title}: {error}
        </p>
        <button type="button" className="dsb-button" onClick={() => void retry()}>
          Retry
        </button>
      </div>
    );
  } else {
    body = children;
  }

  return (
    <motion.div className="dsb" data-section={title} {...reveal}>
      <SectionBoundary title={title}>{body}</SectionBoundary>
    </motion.div>
  );
}
