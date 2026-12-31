import type { Page } from '@playwright/test';
import { test as base, expect, Journey, visible, nav, profileEntry, scanScreen } from './harness';
import { FakeHub, connected, EMAIL, SENT_NAME } from './fakeHub';

// Settings -> Hub and recipes received from Recipe Swipe, against a fake Hub (AUDIT_PLAN.md §9).
// Unlike the older journeys, these fail the run when a path is blocked.

const test = base.extend<{ hub: FakeHub }>({
  // Depends on `open` so its routes are added after, and win over, the block on all other hosts.
  hub: async ({ page, open }, use) => {
    void open;
    const hub = new FakeHub();
    await hub.attach(page);
    await use(hub);
    expect(hub.strays, 'requests that tried to leave localhost').toEqual([]);
  },
});
test.skip(!!process.env.UX_BASE_URL, 'These need the audit\'s own server, which has made-up Hub settings.');

// Only the Hub's own sync line: other pages have status lines too.
const status = (page: Page) => page.getByRole('status').filter({ visible: true, hasText: /sync/i });

/** The taps to Settings -> Hub: desktop has one more, for its Hub section tab. */
async function goToHub(page: Page, tap: (l: ReturnType<typeof visible>, label: string) => Promise<void>) {
  await tap(profileEntry(page), 'Profile');
  // Desktop always shows the settings list, so there is nothing to open.
  const settings = page.getByRole('button', { name: /^settings\b/i }).filter({ visible: true });
  if (await settings.count()) await tap(settings.first(), 'Settings');
  const section = page.getByRole('button', { name: 'Hub', exact: true }).filter({ visible: true });
  if (await section.count()) await tap(section.first(), 'Hub section');
}
/** Profile covers the bottom nav on phones, so go back first. */
async function goToRecipes(page: Page) {
  const back = page.getByRole('button', { name: 'Back', exact: true }).filter({ visible: true });
  for (let i = 0; i < 4 && await back.count(); i++) await back.first().click();
  await nav(page, 'Recipes').click();
}
/** For the scans: go there without counting taps, and bring the section into view (phones scroll to it). */
async function showHub(page: Page) {
  await goToHub(page, async (l) => { await l.click(); });
  await page.getByRole('button', { name: /^(Connect to Hub|Disconnect)$/ }).scrollIntoViewIfNeeded();
}

test.describe('Hub journeys', () => {
  test('connect-hub', async ({ page, open, hub }, info) => {
    hub.send();
    await open('onboarded');
    const j = new Journey(page, info, 'connect-hub', 'onboarded',
      'Connect FreshPrep to a Hub account and see that a recipe sent earlier arrived.', 5);
    const done = await j.run(async () => {
      await goToHub(page, (l, label) => j.tap(l, label));
      await j.type(page.getByLabel('Email'), EMAIL, 'Email');
      await j.type(page.getByLabel('Password'), 'not-a-real-password', 'Password');
      await j.tap(page.getByRole('button', { name: 'Connect to Hub' }), 'Connect to Hub');
      await expect(status(page)).toContainText('1 recipe added');
      await expect(page.getByText(`Connected as ${EMAIL}`)).toBeVisible();
      expect(hub.acks).toEqual([expect.objectContaining({ id: 'handoff-1', outcome: 'imported' })]);
    });
    expect(done).toBe(true);
  });

  test('open-received-recipe', async ({ page, open, hub }, info) => {
    hub.send();
    await open('onboarded', connected());
    const j = new Journey(page, info, 'open-received-recipe', 'onboarded',
      'While connected, open FreshPrep and find the recipe just sent from Recipe Swipe.', 2);
    const done = await j.run(async () => {
      await j.tap(nav(page, 'Recipes'), 'Recipes tab');
      const card = visible(page.getByRole('button').filter({ hasText: SENT_NAME }));
      await expect(card).toContainText('New');
      await expect(card).toContainText(/est\./);
      await j.tap(card, `Open ${SENT_NAME}`);
      await expect(visible(page.getByRole('button', { name: /^soy sauce/i }))).toBeVisible();
    });
    expect(done).toBe(true);
  });

  test('sync-take-back', async ({ page, open, hub }, info) => {
    hub.send();
    await open('onboarded', connected());
    await expect.poll(() => hub.acks.length).toBe(1);
    hub.undos.push({ id: 'handoff-1', originId: '52772', kind: 'recipe', importedRef: hub.acks[0].ref });
    const j = new Journey(page, info, 'sync-take-back', 'onboarded',
      'Come back to FreshPrep after taking a recipe back in Recipe Swipe, and see that it is gone here.', 2);
    const done = await j.run(async () => {
      await goToHub(page, (l, label) => j.tap(l, label));
      await expect(page.getByText('Syncs by itself')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
      await returnToApp(page);
      await expect(status(page)).toContainText('1 removed');
      expect(hub.undoAcks).toEqual([{ id: 'handoff-1', outcome: 'removed' }]);
    });
    expect(done).toBe(true);
    await goToRecipes(page);
    await expect(page.getByText('Ground Turkey Bolognese').filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText(SENT_NAME)).toHaveCount(0);
  });

  test('disconnect-hub', async ({ page, open, hub }, info) => {
    hub.send();
    await open('onboarded', connected());
    await expect.poll(() => hub.acks.length).toBe(1);
    const j = new Journey(page, info, 'disconnect-hub', 'onboarded',
      'Disconnect from the Hub and keep the recipes that already arrived.', 3);
    const done = await j.run(async () => {
      await goToHub(page, (l, label) => j.tap(l, label));
      await j.tap(page.getByRole('button', { name: 'Disconnect' }), 'Disconnect');
      await expect(page.getByRole('button', { name: 'Connect to Hub' })).toBeVisible();
      expect(await page.evaluate(() => localStorage.getItem('hub-session:freshprep'))).toBe('');
    });
    expect(done).toBe(true);
    await goToRecipes(page);
    await expect(visible(page.getByRole('button').filter({ hasText: SENT_NAME }))).toBeVisible();
  });
});

test('hub sign-in screens', async ({ page, open, hub, consoleErrors }, info) => {
  await open('onboarded');
  await showHub(page);
  await scanScreen(page, info, 'Hub sign-in', 'onboarded', 'settings (sign-in form)', consoleErrors);
  const connect = page.getByRole('button', { name: 'Connect to Hub' });
  await connect.click();
  await expect(page.getByRole('alert')).toHaveText('Enter the email of your Hub account');
  const scan = await scanScreen(page, info, 'Hub sign-in (missing email)', 'onboarded', 'settings (form error)', consoleErrors);
  expect(scan.details.filter((d) => d.html.includes('role="alert"')), 'the error text is readable').toEqual([]);
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password').fill('not-a-real-password');
  hub.mode = 'wrong-password';
  await connect.click();
  await expect(page.getByRole('alert')).toContainText('don’t match your Hub account');
  hub.mode = 'down';
  await connect.click();
  await expect(page.getByRole('alert')).toContainText('Couldn’t reach the Hub');
});

test('hub connected screens', async ({ page, open, hub, consoleErrors }, info) => {
  hub.send();
  await open('heavy', connected('a.rather.long.address.for.a.home.cook@mail.example.com'));
  await showHub(page);
  await expect(status(page)).toContainText('1 recipe added');
  expect(hub.eventsReceived).toBeGreaterThan(0);
  await scanScreen(page, info, 'Hub connected', 'heavy', 'settings', consoleErrors);
  await goToRecipes(page);
  await scanScreen(page, info, 'Recipes with a received recipe', 'heavy', 'list/search', consoleErrors);
  await visible(page.getByRole('button').filter({ hasText: SENT_NAME })).click();
  await scanScreen(page, info, 'Received recipe', 'heavy', 'create/edit', consoleErrors);
  await showHub(page);
  hub.mode = 'down';
  await returnToApp(page);
  await expect(status(page)).toContainText('Last sync failed: Couldn’t reach the Hub');
  await scanScreen(page, info, 'Hub sync failed', 'heavy', 'settings (error)', consoleErrors);
  hub.mode = 'ok';
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(status(page)).toContainText('Last synced');
});

test('hub sign-in expired', async ({ page, open, hub, consoleErrors }, info) => {
  hub.mode = 'expired';
  await open('onboarded', connected());
  await showHub(page);
  await expect(page.getByRole('button', { name: 'Connect to Hub' })).toBeVisible();
  await scanScreen(page, info, 'Hub sign-in expired', 'onboarded', 'settings (sign-in form)', consoleErrors);
  await expect(page.getByRole('alert')).toContainText('Your Hub sign-in expired. Sign in again.');
});

// ── New recipes notice, and undoing Mark eaten ──────────────────────────────

/** Phones here are as narrow as common Android ones get. */
async function narrow(page: Page, mobile: boolean) {
  if (mobile) await page.setViewportSize({ width: 360, height: 740 });
}
/** What Android does when the app comes back to the front: it syncs. */
const returnToApp = (page: Page) => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
async function expectTouchSize(l: ReturnType<typeof visible>) {
  const box = (await l.boundingBox())!;
  expect(Math.min(Math.round(box.width), Math.round(box.height))).toBeGreaterThanOrEqual(44);
}
async function scanBoth(page: Page, info: Parameters<typeof scanScreen>[1], name: string, errors: string[], own: RegExp) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const scan = await scanScreen(page, info, `${name} ${colorScheme}`, 'heavy', 'notice', errors);
    expect(scan.horizontalOverflowPx).toBe(0);
    expect(scan.details.filter((d) => own.test(d.html)), `${name} ${colorScheme}`).toEqual([]);
  }
}

const bell = (page: Page) => page.getByRole('button', { name: /Alerts/ }).filter({ visible: true });

test('new recipes alert', async ({ page, open, hub, consoleErrors }, info) => {
  await narrow(page, info.project.name === 'mobile');
  hub.send(5);
  await open('heavy', connected());
  await expect(page.getByRole('status').filter({ hasText: '5 new recipes from Recipe Swipe' }), 'said to screen readers').toHaveCount(1);
  await expect(page.locator('main').getByRole('button', { name: /new recipes/ }), 'no banner on the page').toHaveCount(0);
  await expect(bell(page)).toHaveAccessibleName(/\d/);
  await page.reload();
  await bell(page).click();
  const alert = page.getByRole('button', { name: /5 new recipes from Recipe Swipe/ });
  await expect(alert, 'it survives a restart').toBeVisible();
  await expectTouchSize(alert);
  await expectTouchSize(page.getByRole('button', { name: 'Close', exact: true }));
  await scanBoth(page, info, 'New recipes alert', consoleErrors, /new recipe/);

  await alert.click();
  const cards = page.locator('main button:has(p)').filter({ visible: true });
  const marked = cards.filter({ has: page.getByText('New', { exact: true }) });
  await expect(marked).toHaveCount(5);
  await expect(cards.first(), 'new recipes come first').toContainText(SENT_NAME);
  await scanBoth(page, info, 'Recipes marked New', consoleErrors, />New</);

  await cards.first().click();
  await page.locator('main').getByRole('button', { name: 'Recipes', exact: true }).click(); // back
  await expect(marked, 'opening one clears its mark').toHaveCount(4);
  await page.reload();
  await expect(page.getByRole('status').filter({ hasText: 'new recipes' }), 'a read alert stays read').toHaveCount(0);
  await nav(page, 'Recipes').click();
  await expect(marked).toHaveCount(4);
});

test('clearing alerts keeps them away', async ({ page, open, hub }) => {
  hub.send(2);
  await open('onboarded', connected());
  await expect(page.getByRole('status').filter({ hasText: '2 new recipes' })).toHaveCount(1);
  await bell(page).click();
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.reload();
  await expect(visible(page.getByText('FreshPrep'))).toBeVisible();
  await bell(page).click();
  await expect(page.getByText('No alerts yet')).toBeVisible();
});

test('undo mark eaten', async ({ page, open, hub, consoleErrors }, info) => {
  await narrow(page, info.project.name === 'mobile');
  await open('heavy', connected());
  await expect.poll(() => hub.eventTypes).toContain('goal.synced');
  const saved = () => page.evaluate(() => {
    const { preparedMeals, eatenScheduledIds, mealsEatenAllTime, mealEatenDates } = JSON.parse(localStorage.getItem('freshprep-store')!).state;
    const eaten = JSON.parse(localStorage.getItem('freshprep-activity')!).state.events.filter((e: { k: string }) => e.k === 'meal_eaten').length;
    return { preparedMeals, eatenScheduledIds: eatenScheduledIds ?? [], mealsEatenAllTime, mealEatenDates, eaten };
  });
  const before = await saved();
  const eatenEvents = () => hub.eventTypes.filter((t) => t === 'meal.eaten').length;
  const sentBefore = eatenEvents();
  const mark = visible(page.getByRole('button', { name: /^mark .*eaten$/i }));
  const undo = page.getByRole('button', { name: 'Undo', exact: true });

  await mark.click();
  await expect(page.getByRole('status').getByText(/^Marked .+ eaten$/)).toBeVisible();
  await expectTouchSize(undo);
  expect(await saved()).not.toEqual(before);
  await undo.hover(); // holds it open while the scans run
  await scanBoth(page, info, 'Undo mark eaten', consoleErrors, /Marked|Undo/);
  await returnToApp(page); // a sync while it can still be undone
  await page.waitForTimeout(500);
  await undo.click();
  await expect(undo).toHaveCount(0);
  await expect(page.locator('main')).toBeFocused();
  expect(await saved()).toEqual(before);
  await returnToApp(page);
  await page.waitForTimeout(500);
  expect(eatenEvents(), 'the Hub never hears of it').toBe(sentBefore);

  await page.mouse.move(0, 0);
  await mark.click();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(5000);
  await expect(undo).toBeVisible();
  await expect(undo).toHaveCount(0, { timeout: 2500 });
  await returnToApp(page);
  await expect.poll(eatenEvents).toBe(sentBefore + 1);
});
