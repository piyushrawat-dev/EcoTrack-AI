import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { MAX_QUESTION_CHARS, askEcoTrack, buildQnaContext, type ChatTurn } from '../../domain';
import { useMotionPreset } from '../../design-system/motion';
import { useOptionalAppState } from '../../state';
import { InfoIcon, WarningCircleIcon } from '../icons';
import { NOT_CONFIGURED_TEXT, chatErrorKind } from './chatErrorKind';
import './askEcoTrack.css';

const SUGGESTIONS_WITH_DATA = [
  'What contributes most to my footprint?',
  'How can I reduce my footprint this month?',
  'Which recommendation should I start with?',
];
const SUGGESTIONS_WITHOUT_DATA = [
  'How do I add my first activity?',
  'What is CO2e?',
  'What are easy ways to cut household emissions?',
];

export interface AskEcoTrackProps {
  /**
   * 'floating' (default): a launcher button that opens a panel. 'inline': a dashboard section
   * (#ask-ecotrack) that is always open, with no launcher, close button or dialog role, and no
   * focus on mount.
   */
  variant?: 'floating' | 'inline';
}

/**
 * "Ask EcoTrack": a Q&A assistant backed by Amazon Bedrock through /api/qna.
 * With app state available it sends the user's aggregated footprint summary for personalised answers.
 */
export function AskEcoTrack({ variant = 'floating' }: AskEcoTrackProps = {}) {
  const inline = variant === 'inline';
  const titleId = useId();
  const inputId = useId();
  const app = useOptionalAppState();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const panelVariants = useMotionPreset('scaleIn');

  const context = useMemo(
    () => (app ? buildQnaContext(app.footprint, app.ranking, app.recommendations) : null),
    [app],
  );
  const suggestions = context ? SUGGESTIONS_WITH_DATA : SUGGESTIONS_WITHOUT_DATA;

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [turns, busy]);

  const close = () => {
    setOpen(false);
    launcherRef.current?.focus();
  };

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    const history: ChatTurn[] = [...turns, { role: 'user', content: q.slice(0, MAX_QUESTION_CHARS) }];
    setTurns(history);
    setDraft('');
    setError(null);
    setBusy(true);
    const result = await askEcoTrack(history, context);
    setBusy(false);
    if (result.ok) {
      setTurns([...history, { role: 'assistant', content: result.answer }]);
    } else {
      // Drop the unanswered question from history so a retry doesn't send it twice.
      setTurns(turns);
      setDraft(q);
      setError(result.message);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(draft);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void ask(draft);
    }
  };

  const errorKind = error ? chatErrorKind(error) : null;

  // The panel content is the same in both variants; only the floating one has a close button.
  const content = (
    <>
      <header className="aet-header">
        <div>
          <h2 id={titleId} className="aet-title">
            Ask EcoTrack
          </h2>
          <p className="aet-sub">Your footprint, this site, and ecology</p>
        </div>
        {!inline && (
          <button type="button" className="aet-icon-btn" onClick={close} aria-label="Close Ask EcoTrack">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </header>

      <div className="aet-log" ref={logRef} aria-live="polite" aria-busy={busy}>
        {turns.length === 0 && (
          <div className="aet-empty">
            <p>
              {context
                ? 'Ask about your footprint and how to bring it down, how to use EcoTrack, or anything about ecology.'
                : 'Ask how EcoTrack works or anything about ecology. Add activities to get answers about your own footprint.'}
            </p>
            <ul className="aet-suggestions">
              {suggestions.map((s) => (
                <li key={s}>
                  <button type="button" className="aet-chip" onClick={() => void ask(s)}>
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className={`aet-msg aet-msg--${t.role}`}>
            <span className="aet-sr">{t.role === 'user' ? 'You said:' : 'EcoTrack answered:'}</span>
            {t.content}
          </div>
        ))}
        {busy && (
          <div className="aet-msg aet-msg--assistant aet-typing" role="status">
            <span className="aet-sr">EcoTrack is answering</span>
            <span aria-hidden="true" />
            <span aria-hidden="true" />
            <span aria-hidden="true" />
          </div>
        )}
      </div>

      {error && errorKind && (
        <p className={`aet-error aet-error--${errorKind}`} role="alert">
          {errorKind === 'not-configured' ? (
            <InfoIcon className="aet-error-icon" size={18} weight="regular" aria-hidden="true" focusable="false" />
          ) : (
            <WarningCircleIcon className="aet-error-icon" size={18} weight="regular" aria-hidden="true" focusable="false" />
          )}
          <span>{errorKind === 'not-configured' ? NOT_CONFIGURED_TEXT : error}</span>
        </p>
      )}

      <form className="aet-form" onSubmit={onSubmit}>
        <label htmlFor={inputId} className="aet-sr">
          Your question
        </label>
        <textarea
          id={inputId}
          ref={inputRef}
          className="aet-input"
          rows={2}
          maxLength={MAX_QUESTION_CHARS}
          placeholder="Ask a question…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <button type="submit" className="aet-send" disabled={busy || draft.trim() === ''}>
          Send
        </button>
      </form>
      <p className="aet-note">
        {context
          ? 'Answers use your category totals and top activity types. AI can make mistakes.'
          : 'AI answers can make mistakes.'}
      </p>
    </>
  );

  if (inline) {
    return (
      <div className="aet aet--inline" id="ask-ecotrack">
        <section className="aet-panel" aria-labelledby={titleId}>
          {content}
        </section>
      </div>
    );
  }

  return (
    <div className="aet">
      <AnimatePresence>
        {open && (
          <motion.section
            className="aet-panel"
            role="dialog"
            aria-modal="false"
            aria-labelledby={titleId}
            variants={panelVariants}
            initial="hidden"
            animate="visible"
            exit="hidden"
            onKeyDown={(e) => {
              if (e.key === 'Escape') close();
            }}
          >
            {content}
          </motion.section>
        )}
      </AnimatePresence>

      <button
        type="button"
        ref={launcherRef}
        className="aet-launcher"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path
            d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
        <span>{open ? 'Close' : 'Ask EcoTrack'}</span>
      </button>
    </div>
  );
}
