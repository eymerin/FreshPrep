import { test, expect, visible, nav, profileEntry, scanScreen, Persona, NavLabel } from './harness';
import type { Page } from '@playwright/test';

// Scan every page in its key states (AUDIT_PLAN.md §6).

const NAV: [NavLabel, string][] = [
  ['Plan', 'planner'], ['Prep', 'checklist/log'], ['Schedule', 'scheduler'], ['Ready', 'list/browse'], ['Recipes', 'list/search'],
];

for (const persona of ['onboarded', 'stocked', 'heavy'] as Persona[]) {
  test(`nav pages: ${persona}`, async ({ page, open, consoleErrors }, info) => {
    await open(persona);
    for (const [label, type] of NAV) {
      await nav(page, label).click();
      await scanScreen(page, info, `${label} (${persona})`, persona, type, consoleErrors);
    }
    await profileEntry(page).click();
    await scanScreen(page, info, `Profile (${persona})`, persona, 'settings/dashboard', consoleErrors);
    const settings = page.getByRole('button', { name: /^settings$/i }).filter({ visible: true });
    if (await settings.count()) {
      await settings.first().click(); // phones: a page of its own; desktop shows the list already
      await scanScreen(page, info, `Profile settings (${persona})`, persona, 'settings', consoleErrors);
    }
    for (const name of ['Daily goals', 'Meals and prep', 'Alerts', 'Your data']) {
      await visible(page.locator('[data-opens]').filter({ hasText: name })).click();
      await scanScreen(page, info, `Settings, ${name} (${persona})`, persona, 'settings', consoleErrors);
      const back = page.getByRole('button', { name: 'Back', exact: true }).filter({ visible: true });
      if (await back.count()) await back.first().click();
    }
  });
}

async function openRecipe(page: Page, name: string) {
  const back = page.locator('main').getByRole('button', { name: 'Recipes', exact: true });
  if (await back.count()) await back.first().click();
  else await nav(page, 'Recipes').click();
  await visible(page.getByRole('button').filter({ hasText: name })).click();
  await page.waitForTimeout(200);
}

test('recipe screens', async ({ page, open, consoleErrors }, info) => {
  await open('onboarded');
  await nav(page, 'Recipes').click();
  await visible(page.getByRole('button', { name: /^\+ New/ })).click();
  await scanScreen(page, info, 'New recipe form', 'onboarded', 'create (inline form)', consoleErrors);
  await page.getByPlaceholder('Recipe name').fill('Audit Recipe');
  await page.getByRole('button', { name: 'Create & Edit' }).click();
  await scanScreen(page, info, 'Recipe editor (new, empty)', 'onboarded', 'create/edit', consoleErrors);
  await page.getByRole('button', { name: '+ Add ingredient' }).first().click();
  await scanScreen(page, info, 'Add-ingredient form', 'onboarded', 'create/edit', consoleErrors);

  await openRecipe(page, 'Ground Turkey Bolognese');
  await scanScreen(page, info, 'Recipe editor (Bolognese)', 'onboarded', 'create/edit', consoleErrors);
  await page.getByRole('button', { name: /Italian seasoning.*Nutrition|nutrition for Italian seasoning/i }).first().click();
  await scanScreen(page, info, 'Nutrition sheet (manual)', 'onboarded', 'edit sub-task (sheet)', consoleErrors);
  await page.mouse.click(5, 5);

  await openRecipe(page, 'Rice Bowl');
  await scanScreen(page, info, 'Recipe editor (Rice Bowl, 8 variants)', 'onboarded', 'create/edit', consoleErrors);
  await openRecipe(page, 'Protein Plate');
  await scanScreen(page, info, 'Recipe editor (Build-Your-Own)', 'onboarded', 'create/edit', consoleErrors);
});

test('plan, shopping and overlays', async ({ page, open, consoleErrors }, info) => {
  await open('heavy');
  await nav(page, 'Plan').click();
  await scanScreen(page, info, 'Plan with 5 entries (heavy)', 'heavy', 'planner', consoleErrors);
  const shopTab = page.getByRole('button', { name: 'Shopping List' }).filter({ visible: true });
  if (await shopTab.count()) {
    await shopTab.first().click();
    await scanScreen(page, info, 'Shopping list (heavy)', 'heavy', 'checklist', consoleErrors);
    await visible(page.getByRole('button', { name: 'What to Prep' })).click();
  }
  await visible(page.getByRole('button', { name: /Add a meal/ })).click();
  await scanScreen(page, info, 'Add to Plan picker (39 recipes)', 'heavy', 'picker (dialog)', consoleErrors);
  await page.mouse.click(5, 5);
  await nav(page, 'Schedule').click();
  const weekly = page.getByRole('button', { name: 'Weekly' }).filter({ visible: true });
  if (await weekly.count()) {
    await weekly.first().click();
    await scanScreen(page, info, 'Schedule weekly (heavy)', 'heavy', 'scheduler', consoleErrors);
  }
  const alerts = page.getByRole('button', { name: /Notifications|Alerts/ }).filter({ visible: true });
  if (await alerts.count()) {
    await alerts.first().click();
    await scanScreen(page, info, 'Notification center', 'heavy', 'overlay list', consoleErrors);
  }
});

test('hub stays hidden without Hub settings', async ({ page, open }) => {
  test.skip(!!process.env.UX_BASE_URL, 'Only the audit\'s own server is known to have no Hub settings.');
  await open('onboarded');
  await profileEntry(page).click();
  const settings = page.getByRole('button', { name: 'Settings', exact: true }).filter({ visible: true });
  if (await settings.count()) await settings.first().click(); // desktop shows the list already
  await expect(visible(page.getByText('Daily goals'))).toBeVisible();
  await expect(page.getByText('Hub', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Connect to Hub' })).toHaveCount(0);
});

test('onboarding', async ({ page, open, consoleErrors }, info) => {
  await open('new');
  await scanScreen(page, info, 'Onboarding welcome', 'new', 'wizard', consoleErrors);
  await page.getByRole('button', { name: 'Get Started' }).click();
  await scanScreen(page, info, 'Onboarding questions', 'new', 'wizard', consoleErrors);
});
