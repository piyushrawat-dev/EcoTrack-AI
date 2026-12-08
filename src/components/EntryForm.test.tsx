// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryBackend } from '../data/backends';
import { createDataStore } from '../data/dataStore';
import { AppStateProvider, useAppState } from '../state';
import { EntryForm } from './EntryForm';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

/** Lets the store promises and the React updates they cause settle. */
const settle = () =>
  act(async () => {
    for (let i = 0; i < 10; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  });

async function mount(ui: ReactNode) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(ui));
  await settle();
  return host;
}

/** Shows how many entries the app state holds, the way a dashboard section would. */
function EntryCount() {
  const { entries } = useAppState();
  return <output data-testid="entry-count">{entries.length}</output>;
}

const entryCount = (el: HTMLElement) => el.querySelector('[data-testid="entry-count"]')?.textContent;

const labelTexts = (el: HTMLElement) => [...el.querySelectorAll('label')].map((l) => l.textContent ?? '');

/** The control whose label starts with `label`. */
function control<T extends HTMLElement>(el: HTMLElement, label: string): T {
  const found = [...el.querySelectorAll('label')].find((l) => l.textContent?.startsWith(label));
  const target = found ? document.getElementById(found.htmlFor) : null;
  if (!target) throw new Error(`No control labelled "${label}"`);
  return target as T;
}

function typeInto(el: HTMLElement, label: string, value: string) {
  const input = control<HTMLInputElement>(el, label);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function choose(el: HTMLElement, label: string, value: string) {
  const select = control<HTMLSelectElement>(el, label);
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

async function submit(el: HTMLElement) {
  await act(async () => {
    el.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await settle();
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

describe('EntryForm inside the app state', () => {
  it('saves through the app state, so the dashboard updates without a reload', async () => {
    const store = createDataStore(new MemoryBackend());
    const el = await mount(
      <AppStateProvider store={store}>
        <EntryForm store={store} />
        <EntryCount />
      </AppStateProvider>,
    );
    expect(entryCount(el)).toBe('0');

    typeInto(el, 'Electricity use', '120');
    choose(el, 'Energy source', 'grid');
    choose(el, 'Reporting period', 'month');
    await submit(el);

    expect(entryCount(el)).toBe('1');
    const [saved] = await store.getEntries();
    expect(saved).toMatchObject({ category: 'electricity', quantity: 120, reportingPeriod: 'month' });
    expect(saved!.usageDate).toBeUndefined();
    // The chosen period stays selected for the next entry.
    expect(control<HTMLSelectElement>(el, 'Reporting period').value).toBe('month');
    expect(control<HTMLInputElement>(el, 'Electricity use').value).toBe('');
  });

  it('with fixedPeriod="day" has no period field and saves day entries with the given usage date', async () => {
    const store = createDataStore(new MemoryBackend());
    const el = await mount(
      <AppStateProvider store={store}>
        <EntryForm store={store} heading="Add to today" fixedPeriod="day" usageDate="2025-03-04" />
        <EntryCount />
      </AppStateProvider>,
    );
    expect(el.querySelector('h2')?.textContent).toBe('Add to today');
    expect(labelTexts(el).some((t) => t.includes('Reporting period'))).toBe(false);
    expect(el.querySelector('[aria-label*="Reporting period"]')).toBeNull();

    typeInto(el, 'Electricity use', '8');
    choose(el, 'Energy source', 'grid');
    await submit(el);

    expect(entryCount(el)).toBe('1');
    const [saved] = await store.getEntries();
    expect(saved).toMatchObject({ reportingPeriod: 'day', usageDate: '2025-03-04', quantity: 8 });
  });

  it('keeps the usage date, creation time and period of an entry it edits', async () => {
    const store = createDataStore(new MemoryBackend());
    const original = {
      id: 'e1',
      category: 'electricity' as const,
      reportingPeriod: 'month' as const,
      quantity: 240,
      unit: 'kWh',
      details: { sourceType: 'grid' as const },
      createdAt: '2025-03-01T08:00:00.000Z',
      updatedAt: '2025-03-01T08:00:00.000Z',
      usageDate: '2025-03-01',
    };
    await store.saveEntry(original);
    const el = await mount(
      <AppStateProvider store={store}>
        <EntryForm store={store} entry={original} fixedPeriod="day" usageDate="2025-03-04" headingLevel={3} />
      </AppStateProvider>,
    );
    expect(el.querySelector('h3')?.textContent).toBe('Edit activity');
    typeInto(el, 'Electricity use', '250');
    await submit(el);

    const [saved] = await store.getEntries();
    expect(saved).toMatchObject({
      id: 'e1',
      quantity: 250,
      reportingPeriod: 'month',
      usageDate: '2025-03-01',
      createdAt: '2025-03-01T08:00:00.000Z',
    });
  });
});
