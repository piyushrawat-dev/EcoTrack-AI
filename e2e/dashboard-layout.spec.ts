/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/qna', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ answer: 'Mocked answer.' }) }),
  );
  await page.route('**/api/recommendations**', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'not configured' }) }),
  );
  await page.route(/https?:\/\/[^/]*\.supabase\.(co|com|in)\//, (route) => route.abort());
});

const WIDTHS = [320, 640, 1024, 1440, 2560] as const;
const TOLERANCE = 1; // px, for sub-pixel rounding

/** Saves one entry through the real Entry_Form. */
async function addEntry(page: Page, category: string, fill: Record<string, string>, selects: string[]) {
  const form = page.locator('form.ef');
  await form.getByRole('radio', { name: category }).check({ force: true });
  for (const [label, value] of Object.entries(fill)) {
    await form.getByLabel(new RegExp(`^${label}`)).fill(value);
  }
  for (const label of selects) {
    await form.getByLabel(new RegExp(`^${label}`)).selectOption({ index: 1 });
  }
  await form.getByRole('button', { name: 'Add entry' }).click();
  await expect(form.getByRole('status')).toContainText('Saved');
}

async function seed(page: Page) {
  await addEntry(page, 'Electricity', { 'Electricity use': '300' }, ['Energy source', 'Reporting period']);
  await addEntry(page, 'Transportation', { 'Distance per trip': '12', 'Trip count': '5' }, [
    'Transport mode',
    'Reporting period',
  ]);
  await addEntry(page, 'Waste', { Weight: '8' }, ['Waste type', 'Reporting period']);
}

async function openDashboard(page: Page, width: number, withData: boolean) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/#/app');
  await expect(page.locator('form.ef')).toBeVisible();
  if (withData) {
    await seed(page);
    // Let layout settle after data-driven renders.
    await expect(page.locator('.chart-svg').first()).toBeVisible();
  }
}

async function pageOverflow(page: Page) {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
}

async function openAllTables(page: Page) {
  const details = page.locator('details.chart-details');
  const count = await details.count();
  expect(count).toBeGreaterThanOrEqual(1);
  for (let i = 0; i < count; i++) {
    await details.nth(i).locator('summary').click();
    await expect(details.nth(i)).toHaveJSProperty('open', true);
  }
}

for (const withData of [true, false]) {
  test.describe(withData ? 'with data' : 'no data', () => {
    for (const width of withData ? WIDTHS : []) {
      test(`chart tables stay inside their cards at ${width}px`, async ({ page }) => {
        await openDashboard(page, width, withData);

        const svgWidthsBefore = await page.$$eval('.chart-svg', (els) =>
          els.map((e) => e.getBoundingClientRect().width),
        );
        expect(svgWidthsBefore.length).toBeGreaterThanOrEqual(1);
        const before = await pageOverflow(page);
        expect(before.scrollWidth).toBeLessThanOrEqual(before.clientWidth);

        await openAllTables(page);

        const after = await pageOverflow(page);
        expect(after.scrollWidth, 'page scrolls horizontally with tables open').toBeLessThanOrEqual(
          after.clientWidth,
        );

        const svgWidthsAfter = await page.$$eval('.chart-svg', (els) =>
          els.map((e) => e.getBoundingClientRect().width),
        );
        expect(svgWidthsAfter, 'chart SVG resized when table opened').toEqual(svgWidthsBefore);

        const geometry = await page.$$eval('.chart', (cards) =>
          cards.map((card) => {
            const c = card.getBoundingClientRect();
            const col = card.parentElement!.getBoundingClientRect();
            const wrap = card.querySelector('.chart-table-wrap')?.getBoundingClientRect();
            const table = card.querySelector('.chart-table');
            return {
              title: card.querySelector('.chart-title')?.textContent ?? '',
              cardLeft: c.left,
              cardRight: c.right,
              colLeft: col.left,
              colRight: col.right,
              wrapRight: wrap?.right ?? null,
              tableDisplay: table ? getComputedStyle(table).display : null,
              viewport: document.documentElement.clientWidth,
            };
          }),
        );
        expect(geometry.length).toBeGreaterThanOrEqual(1);
        for (const g of geometry) {
          const name = g.title;
          expect(g.cardRight, `${name}: card right edge vs column`).toBeLessThanOrEqual(g.colRight + TOLERANCE);
          expect(g.cardLeft, `${name}: card left edge vs column`).toBeGreaterThanOrEqual(g.colLeft - TOLERANCE);
          expect(g.cardRight, `${name}: card right edge vs viewport`).toBeLessThanOrEqual(g.viewport + TOLERANCE);
          expect(g.wrapRight, `${name}: table wrapper present`).not.toBeNull();
          expect(g.wrapRight!, `${name}: table wrapper right edge vs card`).toBeLessThanOrEqual(
            g.cardRight + TOLERANCE,
          );
          expect(g.tableDisplay, `${name}: table layout`).toBe('table');
        }
      });
    }

    test('no element extends past the viewport and controls are tappable at 320px', async ({ page }) => {
      await openDashboard(page, 320, withData);
      if (withData) await openAllTables(page);

      const offenders = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const describe = (el: Element) =>
          `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${
            typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).join('.') : ''
          }`;
        const insideScroller = (el: Element) => {
          for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
            const o = getComputedStyle(p).overflowX;
            if ((o === 'auto' || o === 'scroll') && p.getBoundingClientRect().right <= vw + 1) return true;
          }
          return false;
        };
        return Array.from(document.body.querySelectorAll('*'))
          .filter((el) => {
            if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') return false; // judged via the <svg>
            const r = el.getBoundingClientRect();
            if (r.width <= 1 || r.height <= 1) return false; // visually hidden / collapsed
            if (getComputedStyle(el).visibility === 'hidden') return false;
            return r.right > vw + 1 && !insideScroller(el);
          })
          .map((el) => `${describe(el)} right=${Math.round(el.getBoundingClientRect().right)} vw=${vw}`);
      });
      expect(offenders, 'elements beyond viewport').toEqual([]);

      const small = await page.evaluate(() => {
        const describe = (el: Element) =>
          `${el.tagName.toLowerCase()}${
            typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).join('.') : ''
          }`;
        const controls = Array.from(
          document.querySelectorAll<HTMLElement>('a[href], button, select, summary, input, textarea'),
        );
        const out: string[] = [];
        for (const el of controls) {
          let target: HTMLElement = el;
          if (el instanceof HTMLInputElement) {
            if (el.type === 'hidden') continue;
            // Visually hidden radios/checkboxes are operated through their wrapping label.
            const label = el.closest('label');
            if ((el.type === 'radio' || el.type === 'checkbox') && label) target = label;
          }
          const r = target.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue; // not rendered
          if (r.width < 43.5 || r.height < 43.5) {
            out.push(`${describe(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
          }
        }
        return out;
      });
      expect(small, 'controls smaller than 44x44').toEqual([]);
    });
  });
}
