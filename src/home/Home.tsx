import { useEffect, useRef, type ReactNode } from 'react';
import { motion, useMotionValue, useSpring } from 'framer-motion';
import { CategoryIcon } from '../components/CategoryIcon';
import { CATEGORY_META } from '../components/categoryMeta';
import { useMotionPreset, useReducedMotion, useReveal } from '../design-system/motion';
import { CATEGORIES, EMISSION_FACTOR_TABLE, GLOBAL_AVERAGE_REFERENCE, type Category } from '../domain';
import { HeroLedger, LiveCalculation } from './LiveCalculation';
import { factorFor } from './sampleEntries';
import { APP_HREF, HOME_HREF } from './useRoute';
import './home.css';

export interface HomeProps {
  /** Header controls such as the color scheme toggle. */
  headerControls?: ReactNode;
  /** Sign in / account controls, rendered next to the display settings. */
  authControls?: ReactNode;
}

const INPUTS: Record<Category, string> = {
  electricity: 'Kilowatt-hours used, from grid, solar or natural gas.',
  transportation: 'Mode, distance per trip and trip count. Ten modes from walking to flights.',
  products: 'Beef, poultry, vegetables, dairy, clothing or electronics, by weight or unit.',
  waste: 'Kilograms sent to landfill, recycled or composted.',
};

function Reveal({ children, className }: { children: ReactNode; className?: string }) {
  const props = useReveal('fadeUp');
  return (
    <motion.div className={className} {...props}>
      {children}
    </motion.div>
  );
}

function Flow() {
  const ref = useRef<HTMLOListElement>(null);
  const reduced = useReducedMotion();
  const scrollYProgress = useMotionValue(0);
  useEffect(() => {
    const update = () => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const start = window.innerHeight * 0.75;
      const end = window.innerHeight * 0.6;
      const p = (start - r.top) / (r.height + start - end);
      scrollYProgress.set(Math.min(1, Math.max(0, p)));
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [scrollYProgress]);
  const grow = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.4 });
  const item = useMotionPreset('fadeUp');
  const grid = factorFor('electricity.grid');
  const petrol = factorFor('transportation.car_petrol');
  const steps: Array<{ title: string; body: ReactNode }> = [
    {
      title: 'Log an activity',
      body: 'Choose a category and enter a quantity, a unit and the period it covers. Entries that fail validation are rejected with a message.',
    },
    {
      title: 'Match it to an emission factor',
      body: (
        <>
          Each activity is matched to a cited factor, for example {grid.value} kg CO2e per {grid.unit} of grid electricity or{' '}
          {petrol.value} kg CO2e per {petrol.unit} in a petrol car. An entry with no matching factor is left out of the total rather than guessed.
        </>
      ),
    },
    {
      title: 'Convert to your reporting period',
      body: 'Quantities are normalised with 7 days per week, 30 per month and 365 per year, so a weekly habit and a monthly bill add up on the same scale.',
    },
    {
      title: 'Total and break it down',
      body: 'The total and each category subtotal are summed at full precision and rounded once, to one decimal place, for display.',
    },
    {
      title: 'Rank contributors, get recommendations',
      body: 'The largest contributors are ranked. Three to eight suggestions follow, each with a saving computed from your own entries and never higher than the emissions it targets.',
    },
  ];
  return (
    <ol className="flow" ref={ref}>
      <motion.span className="flow-line" aria-hidden="true" style={{ scaleY: reduced ? 1 : grow }} />
      {steps.map((s, i) => (
        <motion.li
          key={s.title}
          className="flow-step"
          variants={item}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.4 }}
        >
          <span className="flow-num" aria-hidden="true">
            {i + 1}
          </span>
          <div>
            <h3>{s.title}</h3>
            <p>{s.body}</p>
          </div>
        </motion.li>
      ))}
    </ol>
  );
}

export function Home({ headerControls, authControls }: HomeProps) {
  const ref = GLOBAL_AVERAGE_REFERENCE;
  return (
    <div className="home">
      <a className="shell-skip" href="#home-main">
        Skip to main content
      </a>
      <header className="home-header">
        <a className="home-brand" href={HOME_HREF} aria-label="EcoTrack AI home">
          <span className="home-brand-mark" aria-hidden="true" />
          EcoTrack AI
        </a>
        <nav className="home-nav" aria-label="Page sections">
          <a href="#how-it-works">How it works</a>
          <a href="#try-it">Try it</a>
          <a href="#privacy">Privacy</a>
        </nav>
        <div className="home-header-end">
          {headerControls && <nav aria-label="Display settings">{headerControls}</nav>}
          {authControls}
          <a className="btn btn--primary" href={APP_HREF}>
            Open the app
          </a>
        </div>
      </header>

      <main id="home-main" tabIndex={-1}>
        <section className="hero" aria-labelledby="hero-title">
          <svg className="hero-contours" viewBox="0 0 600 600" aria-hidden="true" focusable="false">
            {[280, 230, 180, 130, 80].map((r, i) => (
              <ellipse key={r} cx="300" cy="300" rx={r * 1.1} ry={r} transform={`rotate(${i * 11 - 20} 300 300)`} />
            ))}
          </svg>
          <div className="hero-copy">
            <p className="eyebrow">Personal carbon footprint tracker</p>
            <h1 id="hero-title">See what your everyday life adds up to in CO2e.</h1>
            <p className="lead">
              Most of us use electricity, travel, buy things and throw things away without seeing how that turns into
              greenhouse gas. EcoTrack AI converts each activity into kilograms of CO2e, totals them, shows what contributes
              most and suggests where to cut first.
            </p>
            <div className="hero-actions">
              <a className="btn btn--primary btn--lg" href={APP_HREF}>
                Open the app
              </a>
              <a className="btn btn--ghost btn--lg" href="#how-it-works">
                See how it works
              </a>
            </div>
          </div>
          <div className="hero-visual">
            <HeroLedger />
          </div>
        </section>

        <section className="band" aria-labelledby="problem-title">
          <Reveal className="band-head">
            <h2 id="problem-title">You enter habits. It does the carbon maths.</h2>
            <p>
              Four categories cover the everyday sources. You provide quantities you already know, such as a power bill or a
              commute, and the app supplies the conversion.
            </p>
          </Reveal>
          <ul className="cats">
            {CATEGORIES.map((c) => (
              <li key={c} className="cat" style={{ ['--cat' as string]: CATEGORY_META[c].colorVar }}>
                <span className="cat-icon">
                  <CategoryIcon category={c} size={28} />
                </span>
                <h3>{CATEGORY_META[c].label}</h3>
                <p>{INPUTS[c]}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="how-it-works" className="section how" aria-labelledby="how-title">
          <Reveal className="section-head">
            <p className="eyebrow">How it works</p>
            <h2 id="how-title">From an entry to a CO2e result in five steps</h2>
            <p>
              The same steps run in the app every time you add or edit an entry. The line fills as you scroll through them.
            </p>
          </Reveal>
          <Flow />
        </section>

        <section id="try-it" className="section try" aria-labelledby="try-title">
          <Reveal className="section-head">
            <p className="eyebrow">Try the calculation</p>
            <h2 id="try-title">Run the real calculator on an example week</h2>
            <p>
              This is not a mock-up. The sliders feed the app&apos;s own emission calculator and factor table, so you can see
              how one change moves the total.
            </p>
          </Reveal>
          <LiveCalculation />
        </section>

        <section className="section features" aria-labelledby="features-title">
          <Reveal className="section-head">
            <p className="eyebrow">What you get</p>
            <h2 id="features-title">A dashboard built around the next action</h2>
          </Reveal>
          <div className="features-grid">
            <Reveal className="feature feature--lead">
              <h3>Recommendations ranked by saving</h3>
              <p>
                Suggestions are generated from your own entries and sorted by estimated kg CO2e saved per period. Adopt one to
                see your projected footprint and percentage reduction, or dismiss it. Optional AI-written explanations sit on
                top of the rule-based text, which always shows first and is used if the AI service is unavailable.
              </p>
            </Reveal>
            <Reveal className="feature">
              <h3>Interactive dashboard</h3>
              <p>
                Total footprint with its yearly equivalent, a category breakdown, a trend chart and your top contributors, for
                a day, week, month or year. Every chart has a text alternative table.
              </p>
            </Reveal>
            <Reveal className="feature">
              <h3>Context for the number</h3>
              <p>
                Your yearly figure is shown next to the global average of {ref.tonnesCo2ePerYear} tonnes CO2e per person ({ref.year},
                Our World in Data).
              </p>
            </Reveal>
            <Reveal className="feature">
              <h3>Export and import</h3>
              <p>Download your results as CSV, back up your entries as JSON, and restore them later.</p>
            </Reveal>
            <Reveal className="feature">
              <h3>Cited factors</h3>
              <p>
                {EMISSION_FACTOR_TABLE.factors.length} emission factors in table version {EMISSION_FACTOR_TABLE.version}, drawn from sources such as the IEA, US EPA, UK DEFRA and Our World in Data, with citations listed in the dashboard.
              </p>
            </Reveal>
            <Reveal className="feature">
              <h3>Comfortable to use</h3>
              <p>Light, dark or system colors, responsive layout, keyboard navigation and reduced-motion support.</p>
            </Reveal>
          </div>
        </section>

        <section id="privacy" className="privacy" aria-labelledby="privacy-title">
          <Reveal className="privacy-inner">
            <div>
              <p className="eyebrow">Privacy and data</p>
              <h2 id="privacy-title">Your data stays on your device</h2>
            </div>
            <ul className="privacy-list">
              <li>
                <strong>Stored locally.</strong> Entries and settings are kept in your browser (IndexedDB, with a localStorage
                fallback), not on an EcoTrack account.
              </li>
              <li>
                <strong>Minimal AI input.</strong> Only aggregated category totals, your top activity types and recommendation
                context go to the AI service, along with questions you type in Ask EcoTrack. Names and emails are never
                sent, and nothing is stored.
              </li>
              <li>
                <strong>No keys in the browser.</strong> AI runs on Amazon Bedrock from server-side code, so the browser
                holds no AI credentials.
              </li>
              <li>
                <strong>Exports stay with you.</strong> CSV and JSON files are created on your device and not sent to a third
                party.
              </li>
              <li>
                <strong>Delete anytime.</strong> One action, after confirmation, removes all entries and settings.
              </li>
            </ul>
          </Reveal>
        </section>

        <section className="closing" aria-labelledby="closing-title">
          <Reveal>
            <h2 id="closing-title">Start with one activity.</h2>
            <p>Your first entry gives you a number, and the number points to what to change.</p>
            <a className="btn btn--primary btn--lg" href={APP_HREF}>
              Open the app
            </a>
          </Reveal>
        </section>
      </main>

      <footer className="home-footer">
        <p>Your data stays on this device unless you export it.</p>
      </footer>
    </div>
  );
}



