// FreshPrep UX audit harness, adapted from the /ux-audit skill template.
import { test as base, expect, Page, Locator, TestInfo } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEED_RECIPES } from '../src/data/seed';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const RESULTS = path.join(HERE, process.env.UX_RESULTS ?? 'results');
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

// ── Seeded app states ───────────────────────────────────────────────────────
// FreshPrep keeps everything in two zustand-persist localStorage keys:
// `freshprep-store` (v4) and `freshprep-activity` (v1). Keys not set here come
// from the app's own initial state (including the sample recipes).

export type Persona = 'new' | 'onboarded' | 'stocked' | 'heavy';

const DAY = 86_400_000;
const fmt = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysAgo = (n: number) => fmt(new Date(Date.now() - n * DAY));
const noonAgo = (n: number) => { const d = new Date(Date.now() - n * DAY); d.setHours(12, 0, 0, 0); return d.getTime(); };

const HEAVY_NAMES = [
  'Turkey Chili', 'Chicken Tikka Masala', 'Beef & Broccoli', 'Shrimp Fried Rice', 'Black Bean Enchiladas',
  'Greek Chicken Sheet Pan', 'Teriyaki Salmon', 'Pork Carnitas', 'Lentil Curry', 'Chicken Fajita Bowls',
  'Baked Ziti', 'Thai Peanut Noodles', 'Egg Muffins', 'Overnight Oats', 'Stuffed Peppers',
  'Chicken Pesto Pasta', 'Korean Beef Bowls', 'Minestrone', 'Buffalo Chicken Wraps', 'Sausage & Peppers',
  'Honey Garlic Chicken', 'Tuna Pasta Salad', 'Breakfast Hash', 'Cajun Shrimp & Rice', 'Chickpea Salad',
  'Meatball Subs', 'Chicken Burrito Bowls', 'Butter Chicken', 'Veggie Lasagna', 'Salmon Poke Bowls',
];

function heavyRecipes() {
  const extra = HEAVY_NAMES.map((name, i) => ({
    id: `heavy-${i}`, name, description: '', type: 'standard' as const, serves: 4 + (i % 3) * 2,
    tags: [i % 4 === 0 ? 'breakfast' : 'dinner'],
    coreIngredients: ['Chicken breast', 'Brown rice', 'Broccoli', 'Olive oil', 'Garlic'].slice(0, 3 + (i % 3))
      .map((n, k) => ({ id: `h${i}-c${k}`, name: n, quantity: `${k + 1} cup` })),
    variants: i % 3 === 0
      ? [{ id: `h${i}-v1`, name: 'Spicy', additionalIngredients: [{ id: `h${i}-v1a`, name: 'Chili flakes', quantity: '1 tsp' }] },
         { id: `h${i}-v2`, name: 'Mild', additionalIngredients: [] }]
      : [],
  }));
  return [...SEED_RECIPES, ...extra];
}

function storeState(persona: Persona) {
  if (persona === 'new') return null;
  const today = daysAgo(0);
  const state: Record<string, unknown> = {
    onboardingComplete: true,
    insightsTipSeen: true,
    userPrefs: { mealsPerWeek: 7, mealTypes: ['lunch', 'dinner'], prepFrequency: '1x' },
  };
  if (persona === 'stocked' || persona === 'heavy') {
    state.preparedMeals = [
      { id: 'pm-bowl', prepEventId: 'pe-1', recipeId: 'rice-bowl', recipeName: 'Rice Bowl', variantName: 'Greek',
        servingsTotal: 4, servingsRemaining: 4, prepDate: today, storage: 'refrigerated' },
      { id: 'pm-bolo', prepEventId: 'pe-2', recipeId: 'turkey-bolognese', recipeName: 'Ground Turkey Bolognese', variantName: '',
        servingsTotal: 6, servingsRemaining: 6, prepDate: today, storage: 'refrigerated' },
    ];
    state.prepSessionsLogged = 1;
  }
  if (persona === 'heavy') {
    state.recipes = heavyRecipes();
    (state.preparedMeals as unknown[]).push(
      { id: 'pm-exp-soon', prepEventId: 'pe-3', recipeId: 'heavy-0', recipeName: 'Turkey Chili', variantName: 'Spicy',
        servingsTotal: 6, servingsRemaining: 3, prepDate: daysAgo(3), storage: 'refrigerated' },
      { id: 'pm-expired', prepEventId: 'pe-4', recipeId: 'heavy-8', recipeName: 'Lentil Curry', variantName: '',
        servingsTotal: 4, servingsRemaining: 2, prepDate: daysAgo(6), storage: 'refrigerated' },
      { id: 'pm-frozen', prepEventId: 'pe-5', recipeId: 'heavy-27', recipeName: 'Butter Chicken', variantName: '',
        servingsTotal: 6, servingsRemaining: 5, prepDate: daysAgo(10), storage: 'frozen' },
    );
    // A week of slots: lunch and dinner for the next 7 days.
    const batches = ['pm-bowl', 'pm-bolo', 'pm-frozen'];
    state.scheduledMeals = Array.from({ length: 7 }).flatMap((_, d) =>
      (['lunch', 'dinner'] as const).map((mt, k) => ({
        id: `sm-${d}-${mt}`, date: daysAgo(-d), mealTime: mt, preparedMealId: batches[(d * 2 + k) % batches.length],
      })));
    // Plan with 4 recipes, so the shopping list is long (~25 items).
    state.planEntries = ['heavy-0', 'heavy-1', 'heavy-5', 'turkey-bolognese', 'heavy-12'].map((recipeId, i) => ({
      id: `pe-${i}`, recipeId, servings: 4, selectedVariantIds: [], slotPicks: {},
    }));
    state.prepSessionsLogged = 9;
    state.mealsEatenAllTime = 38;
    state.mealEatenDates = Array.from({ length: 28 }, (_, i) => daysAgo(i + 1)).filter((_, i) => i % 3 !== 2);
    state.prepEventDates = [3, 6, 10, 13, 17, 20, 24, 27].map(daysAgo);
  }
  return { state, version: 4 };
}

// Four weeks of activity, so Insights has data to show.
function activityState(persona: Persona) {
  if (persona !== 'heavy') return null;
  const events: Record<string, unknown>[] = [];
  let id = 0;
  const add = (t: number, e: Record<string, unknown>) => events.push({ id: `a${id++}`, t, ...e });
  const recipes: [string, string][] = [['heavy-0', 'Turkey Chili'], ['heavy-1', 'Chicken Tikka Masala'],
    ['turkey-bolognese', 'Ground Turkey Bolognese'], ['heavy-8', 'Lentil Curry']];
  for (let d = 28; d >= 1; d--) {
    add(noonAgo(d) - 3 * 3600_000, { k: 'app_open' });
    if ([27, 24, 20, 17, 13, 10, 6, 3].includes(d)) {
      const [recipeId, recipeName] = recipes[d % recipes.length];
      const batchId = `hist-${d}`;
      add(noonAgo(d), { k: 'prep_logged', batchId, recipeId, recipeName, servings: 6, storage: 'refrigerated', planned: d % 2 === 0 });
      add(noonAgo(d - 4 > 0 ? d - 4 : 0), { k: 'batch_closed', batchId, recipeId, recipeName,
        outcome: d % 4 === 0 ? 'tossed' : 'finished', servingsLeft: d % 4 === 0 ? 2 : 0 });
    }
    if (d % 3 !== 2) add(noonAgo(d) + 6 * 3600_000, { k: 'meal_eaten', source: 'app', date: daysAgo(d), mealTime: 'dinner' });
  }
  return { state: { events, dismissedTips: {}, trackingSince: noonAgo(28), backfilled: true }, version: 1 };
}

export function seedFor(persona: Persona): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const s = storeState(persona); if (s) out['freshprep-store'] = s;
  const a = activityState(persona); if (a) out['freshprep-activity'] = a;
  return out;
}

// ── Journey recorder ────────────────────────────────────────────────────────

export interface Step {
  n: number;
  action: 'tap' | 'type' | 'select' | 'check';
  label: string;
  target?: { w: number; h: number };
  scrolledPx: number;
  screenshot: string;
}

type Axe = { id: string; impact: string | null; help: string; nodes: number }[];

export interface JourneyResult {
  kind: 'journey';
  journey: string; project: string; persona: Persona; goal: string;
  minimumSteps: number | null;
  completed: boolean;
  taps: number; fields: number; charsTyped: number; selects: number; scrollPx: number;
  steps: Step[]; durationMs: number;
  smallTargetsTapped: { label: string; w: number; h: number }[];
  notes: string[];
  axeViolations: Axe;
}

const slug = (s: string) => s.replace(/[^a-z0-9]+/gi, '-').toLowerCase().replace(/^-|-$/g, '').slice(0, 40);

export class Journey {
  private steps: Step[] = [];
  private taps = 0; private fields = 0; private chars = 0; private selects = 0; private scroll = 0;
  private notes: string[] = [];
  private small: { label: string; w: number; h: number }[] = [];
  private started = Date.now();
  private dir: string;
  private done = false;

  constructor(private page: Page, private info: TestInfo, private name: string,
              private persona: Persona, private goal: string, private minimumSteps: number | null = null) {
    this.dir = path.join(RESULTS, 'screens', info.project.name, name);
    fs.rmSync(this.dir, { recursive: true, force: true });
    fs.mkdirSync(this.dir, { recursive: true });
  }

  note(text: string) { this.notes.push(text); }

  private async prepare(target: Locator) {
    await target.waitFor({ state: 'visible', timeout: 8000 });
    const before = await target.boundingBox();
    const vh = this.page.viewportSize()?.height ?? 800;
    let scrolled = 0;
    if (before) {
      if (before.y < 0) scrolled = -before.y;
      else if (before.y + before.height > vh) scrolled = before.y + before.height - vh;
    }
    await target.scrollIntoViewIfNeeded();
    return { scrolled, box: await target.boundingBox() };
  }

  private async record(action: Step['action'], label: string, scrolled: number, box: { width: number; height: number } | null) {
    const n = this.steps.length + 1;
    const file = `${String(n).padStart(2, '0')}-${slug(label)}.png`;
    await this.page.waitForTimeout(150);
    await this.page.screenshot({ path: path.join(this.dir, file) });
    const target = box ? { w: Math.round(box.width), h: Math.round(box.height) } : undefined;
    if (target && action !== 'type' && (target.w < 24 || target.h < 24)) this.small.push({ label, ...target });
    this.scroll += scrolled;
    this.steps.push({ n, action, label, target, scrolledPx: Math.round(scrolled), screenshot: file });
  }

  async tap(target: Locator, label: string) {
    const { scrolled, box } = await this.prepare(target);
    await target.click();
    this.taps++;
    await this.record('tap', label, scrolled, box);
  }

  async check(target: Locator, label: string) {
    const { scrolled, box } = await this.prepare(target);
    await target.click();
    this.taps++;
    await this.record('check', label, scrolled, box);
  }

  async type(target: Locator, text: string, label: string) {
    const { scrolled, box } = await this.prepare(target);
    await target.click();
    await target.fill(text);
    this.taps++; this.fields++; this.chars += text.length;
    await this.record('type', label, scrolled, box);
  }

  async select(target: Locator, value: string, label: string) {
    const { scrolled, box } = await this.prepare(target);
    await target.selectOption(value);
    this.taps += 2; this.selects++;
    await this.record('select', label, scrolled, box);
  }

  async finish(completed = true) {
    if (this.done) return;
    this.done = true;
    let axe: Axe = [];
    try {
      const r = await new AxeBuilder({ page: this.page }).withTags(AXE_TAGS).analyze();
      axe = r.violations.map((v) => ({ id: v.id, impact: v.impact ?? null, help: v.help, nodes: v.nodes.length }));
    } catch { /* page closed */ }
    const result: JourneyResult = {
      kind: 'journey',
      journey: this.name, project: this.info.project.name, persona: this.persona, goal: this.goal,
      minimumSteps: this.minimumSteps, completed,
      taps: this.taps, fields: this.fields, charsTyped: this.chars, selects: this.selects,
      scrollPx: Math.round(this.scroll), steps: this.steps, durationMs: Date.now() - this.started,
      smallTargetsTapped: this.small, notes: this.notes, axeViolations: axe,
    };
    writeResult(`journey-${this.info.project.name}-${this.name}.json`, result);
    return result;
  }

  /**
   * Run the scripted steps; if the UI blocks the path, record it as not completed instead of failing.
   * Returns whether it completed, for specs that should fail when it didn't.
   */
  async run(body: () => Promise<void>): Promise<boolean> {
    try {
      await body();
      await this.finish(true);
      return true;
    } catch (e) {
      this.note(`Could not complete: ${String((e as Error).message).split('\n')[0].slice(0, 200)}`);
      try { await this.page.screenshot({ path: path.join(this.dir, '99-blocked.png') }); } catch { /* */ }
      await this.finish(false);
      return false;
    }
  }
}

// ── Screen scan ─────────────────────────────────────────────────────────────

export interface ScreenResult {
  kind: 'screen';
  screen: string; project: string; persona: Persona; pageType: string;
  axeViolations: Axe;
  targetsUnder24: { name: string; w: number; h: number }[];
  targetsUnder44: number;
  interactiveCount: number;
  unnamedControls: number;
  horizontalOverflowPx: number;
  consoleErrors: string[];
  screenshot: string;
  /** Each failing node of the rules below, for tracing a violation back to its class. */
  details: { rule: string; html: string; message: string }[];
}

export async function scanScreen(page: Page, info: TestInfo, screen: string, persona: Persona,
                                 pageType: string, consoleErrors: string[] = []) {
  const dir = path.join(RESULTS, 'screens', info.project.name, '_scans');
  fs.mkdirSync(dir, { recursive: true });
  await page.waitForTimeout(250);
  const file = `${slug(screen)}.png`;
  await page.screenshot({ path: path.join(dir, file), fullPage: true });

  const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  const targets = await page.evaluate(() => {
    const sel = 'a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=checkbox], [role=tab], [tabindex]:not([tabindex="-1"])';
    const out: { name: string; w: number; h: number; named: boolean }[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || st.visibility === 'hidden' || st.display === 'none') continue;
      const labelledBy = el.getAttribute('aria-labelledby');
      const name = (el.getAttribute('aria-label') || (labelledBy && document.getElementById(labelledBy)?.textContent) ||
        el.textContent || (el as HTMLInputElement).placeholder || el.getAttribute('title') ||
        (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent) || '').trim().slice(0, 40);
      out.push({ name: name || `<${el.tagName.toLowerCase()}>`, w: Math.round(r.width), h: Math.round(r.height), named: !!name });
    }
    return out;
  });
  const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth));

  const result: ScreenResult = {
    kind: 'screen', screen, project: info.project.name, persona, pageType,
    axeViolations: axe.violations.map((v) => ({ id: v.id, impact: v.impact ?? null, help: v.help, nodes: v.nodes.length })),
    targetsUnder24: targets.filter((t) => t.w < 24 || t.h < 24).map(({ name, w, h }) => ({ name, w, h })),
    targetsUnder44: targets.filter((t) => t.w < 44 || t.h < 44).length,
    interactiveCount: targets.length,
    unnamedControls: targets.filter((t) => !t.named).length,
    horizontalOverflowPx: overflow,
    consoleErrors: [...consoleErrors],
    screenshot: path.join('_scans', file),
    details: axe.violations.flatMap((v) => v.nodes.map((n) => ({
      rule: v.id, html: n.html.slice(0, 240), message: (n.any[0]?.message ?? n.failureSummary ?? '').slice(0, 160),
    }))),
  };
  writeResult(`screen-${info.project.name}-${slug(screen)}.json`, result);
  return result;
}

function writeResult(name: string, data: unknown) {
  const out = path.join(RESULTS, 'data');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, name), JSON.stringify(data, null, 2));
}

// ── Fixtures ────────────────────────────────────────────────────────────────

export const test = base.extend<{
  /** `extra` adds localStorage keys to the persona's own, such as a Hub sign-in. */
  open: (persona: Persona, extra?: Record<string, unknown>) => Promise<void>;
  consoleErrors: string[];
}>({
  consoleErrors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
    await use(errors);
  },
  open: async ({ page }, use) => {
    // Hermetic and private: nothing leaves localhost (USDA search included).
    if (!process.env.UX_ALLOW_NETWORK) {
      await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1|\[::1\])/, (r) => r.abort());
    }
    await use(async (persona, extra = {}) => {
      await page.addInitScript((seed) => {
        if (sessionStorage.getItem('ux-seeded')) return;
        localStorage.clear();
        for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, JSON.stringify(v));
        sessionStorage.setItem('ux-seeded', '1');
      }, { ...seedFor(persona), ...extra });
      await page.goto('/');
      if (persona === 'new') {
        await expect(page.getByRole('button', { name: 'Get Started' })).toBeVisible();
      } else {
        await expect(page.getByText('FreshPrep').filter({ visible: true }).first()).toBeVisible();
        await expect(page.getByRole('button', { name: 'Get Started' })).toHaveCount(0);
      }
    });
  },
});

export { expect };

/** First visible match: FreshPrep renders separate mobile and desktop copies of some controls. */
export const visible = (l: Locator) => l.filter({ visible: true }).first();

export type NavLabel = 'Plan' | 'Prep' | 'Schedule' | 'Ready' | 'Recipes';
/** Bottom nav on mobile, sidebar on desktop. */
export function nav(page: Page, label: NavLabel) {
  return visible(page.locator('nav button, aside nav button').filter({ hasText: new RegExp(`^${label}$`) }));
}

/** Profile is a header avatar on mobile and a sidebar footer on desktop. */
export function profileEntry(page: Page) {
  return visible(page.getByRole('button', { name: /profile/i }).or(page.locator('aside button').last()));
}
