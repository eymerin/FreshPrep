import { test as base, expect, Page, Locator, TestInfo } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RESULTS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'results');

// ── Seeded app states ───────────────────────────────────────────────────────
// Only the keys we set are stored; everything else (seed recipes, defaults)
// comes from the app's own initial state.

const fmt = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export type Persona = 'onboarded' | 'stocked';

export function seedState(persona: Persona) {
  const today = fmt(new Date());
  const state: Record<string, unknown> = {
    onboardingComplete: true,
    insightsTipSeen: true,
    userPrefs: { mealsPerWeek: 7, mealTypes: ['lunch', 'dinner'], prepFrequency: '1x' },
  };
  if (persona === 'stocked') {
    state.preparedMeals = [
      { id: 'pm-bowl', prepEventId: 'pe-1', recipeId: 'rice-bowl', recipeName: 'Rice Bowl', variantName: 'Greek',
        servingsTotal: 4, servingsRemaining: 4, prepDate: today, storage: 'refrigerated' },
      { id: 'pm-bolo', prepEventId: 'pe-2', recipeId: 'turkey-bolognese', recipeName: 'Ground Turkey Bolognese', variantName: '',
        servingsTotal: 6, servingsRemaining: 6, prepDate: today, storage: 'refrigerated' },
    ];
    state.prepSessionsLogged = 1;
  }
  return { state, version: 4 };
}

// ── Journey recorder ────────────────────────────────────────────────────────

interface Step {
  n: number;
  action: 'tap' | 'type' | 'select' | 'check';
  label: string;
  target?: { w: number; h: number };
  scrolledPx: number;
  screenshot: string;
}

export interface JourneyResult {
  journey: string;
  project: string;
  persona: Persona;
  goal: string;
  taps: number;
  fields: number;
  charsTyped: number;
  selects: number;
  scrollPx: number;
  steps: Step[];
  durationMs: number;
  smallTargetsTapped: { label: string; w: number; h: number }[];
  notes: string[];
  axeViolations: { id: string; impact: string | null; help: string; nodes: number }[];
}

export class Journey {
  private steps: Step[] = [];
  private taps = 0; private fields = 0; private chars = 0; private selects = 0; private scroll = 0;
  private notes: string[] = [];
  private started = Date.now();
  private dir: string;
  private small: { label: string; w: number; h: number }[] = [];

  constructor(private page: Page, private info: TestInfo, private name: string,
              private persona: Persona, private goal: string) {
    this.dir = path.join(RESULTS, 'screens', info.project.name, name);
    fs.rmSync(this.dir, { recursive: true, force: true });
    fs.mkdirSync(this.dir, { recursive: true });
  }

  note(text: string) { this.notes.push(text); }

  // Distance the user would have to scroll to bring the target on screen,
  // measured from where it sits relative to the viewport (works whichever
  // element is the scroller).
  private async prepare(target: Locator) {
    await target.waitFor({ state: 'visible' });
    const before = await target.boundingBox();
    const vh = this.page.viewportSize()?.height ?? 800;
    let scrolled = 0;
    if (before) {
      if (before.y < 0) scrolled = -before.y;
      else if (before.y + before.height > vh) scrolled = before.y + before.height - vh;
    }
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    return { scrolled, box };
  }

  private async record(action: Step['action'], label: string, scrolled: number, box: { width: number; height: number } | null) {
    const n = this.steps.length + 1;
    const file = `${String(n).padStart(2, '0')}-${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 40)}.png`;
    await this.page.waitForTimeout(150);
    await this.page.screenshot({ path: path.join(this.dir, file) });
    const target = box ? { w: Math.round(box.width), h: Math.round(box.height) } : undefined;
    if (target && (action === 'tap' || action === 'check') && (target.w < 24 || target.h < 24)) this.small.push({ label, ...target });
    this.scroll += scrolled;
    this.steps.push({ n, action, label, target, scrolledPx: scrolled, screenshot: file });
  }

  async tap(target: Locator, label: string) {
    const { scrolled, box } = await this.prepare(target);
    await target.click();
    this.taps++;
    await this.record('tap', label, scrolled, box);
  }

  async check(target: Locator, label: string) { // a list checkbox / toggle tap
    const { scrolled, box } = await this.prepare(target);
    await target.click();
    this.taps++;
    await this.record('check', label, scrolled, box);
  }

  // Focusing a field counts as a tap; typing counts characters.
  async type(target: Locator, text: string, label: string) {
    const { scrolled, box } = await this.prepare(target);
    await target.click();
    await target.fill(text);
    this.taps++; this.fields++; this.chars += text.length;
    await this.record('type', label, scrolled, box);
  }

  // Native select: open + choose = 2 taps on a phone.
  async select(target: Locator, value: string, label: string) {
    const { scrolled, box } = await this.prepare(target);
    await target.selectOption(value);
    this.taps += 2; this.selects++;
    await this.record('select', label, scrolled, box);
  }

  async finish() {
    const axe = await new AxeBuilder({ page: this.page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const result: JourneyResult = {
      journey: this.name, project: this.info.project.name, persona: this.persona, goal: this.goal,
      taps: this.taps, fields: this.fields, charsTyped: this.chars, selects: this.selects, scrollPx: Math.round(this.scroll),
      steps: this.steps, durationMs: Date.now() - this.started, smallTargetsTapped: this.small, notes: this.notes,
      axeViolations: axe.violations.map((v) => ({ id: v.id, impact: v.impact ?? null, help: v.help, nodes: v.nodes.length })),
    };
    const out = path.join(RESULTS, 'data');
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, `journey-${this.info.project.name}-${this.name}.json`), JSON.stringify(result, null, 2));
    return result;
  }
}

// ── Test fixture ────────────────────────────────────────────────────────────

export const test = base.extend<{ open: (persona: Persona) => Promise<void> }>({
  open: async ({ page }, use) => {
    // Keep the audit hermetic and private: no calls leave localhost (USDA search etc.).
    await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => r.abort());
    await use(async (persona) => {
      const seed = seedState(persona);
      await page.addInitScript((s) => {
        if (!sessionStorage.getItem('ux-seeded')) {
          localStorage.clear();
          localStorage.setItem('freshprep-store', JSON.stringify(s));
          sessionStorage.setItem('ux-seeded', '1');
        }
      }, seed);
      await page.goto('/');
      await expect(page.getByText('FreshPrep').filter({ visible: true }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Get Started' })).toHaveCount(0);
    });
  },
});

export { expect };

// Visible-only locator helper (mobile and desktop render different copies of some controls).
export const visible = (l: Locator) => l.filter({ visible: true }).first();

// Bottom nav on mobile, sidebar on desktop.
export function nav(page: Page, label: 'Plan' | 'Prep' | 'Schedule' | 'Ready' | 'Recipes') {
  return visible(page.locator('nav button, aside nav button').filter({ hasText: new RegExp(`^${label}$`) }));
}
