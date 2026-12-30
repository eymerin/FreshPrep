import type { Page } from '@playwright/test';
import { test, expect, Journey, visible, nav, profileEntry } from './harness';

// Each journey performs one user goal along the shortest path the current UI
// offers, so the numbers are a floor. Minimum steps come from AUDIT_PLAN.md §2.
// When the UI blocks a path, Journey.run records it as not completed.

const DUP = 'already exists in your ingredients';

/** Add one ingredient along the shortest path the current editor offers (old or new UI). */
async function addIngredient(j: Journey, page: Page, name: string, qty: string, unit: string, scope: 'first' | 'last' = 'first') {
  const nameField = page.getByPlaceholder('Ingredient name').filter({ visible: true });
  if (!(await nameField.count())) {
    const open = page.getByRole('button', { name: '+ Add ingredient' });
    await j.tap(scope === 'last' ? open.last() : open.first(), `+ Add ingredient (${name})`);
  }
  await j.type(page.getByPlaceholder('Ingredient name').filter({ visible: true }).first(), name, `Name: ${name}`);
  await page.keyboard.press('Escape');
  await j.type(page.getByPlaceholder('Qty').filter({ visible: true }).first(), qty, `Qty: ${qty}`);
  const chip = page.getByRole('radio', { name: unit, exact: true }).filter({ visible: true });
  const select = page.locator('select').filter({ has: page.locator(`option[value="${unit}"]`) }).filter({ visible: true });
  if (await chip.count()) {
    if ((await chip.first().getAttribute('aria-checked')) !== 'true') await j.tap(chip.first(), `Unit: ${unit}`);
  } else if (await select.count()) await j.select(select.first(), unit, `Unit: ${unit}`);
  else j.note(`Unit "${unit}" is not offered; left the default.`);
  const add = page.getByRole('button', { name: /^Add( ingredient)?$/ }).filter({ visible: true });
  await j.tap(add.first(), `Add ${name}`);
  if (await page.getByText(DUP).isVisible()) {
    j.note(`"${name}" triggered the duplicate-name warning and needed an extra decision.`);
    await j.tap(page.getByRole('button', { name: 'Use existing' }), 'Use existing');
    const again = page.getByRole('button', { name: 'Add', exact: true }).first();
    if (await again.isVisible()) await j.tap(again, `Add ${name} (again)`);
  }
}

async function noteSaveState(j: Journey, page: Page) {
  const done = page.getByRole('button', { name: 'Done', exact: true }).filter({ visible: true });
  const status = page.getByRole('status').filter({ hasText: /Saved/ });
  if (!(await done.count())) j.note('No Save or Done control; changes autosave with no "Saved" confirmation.');
  else if (!(await status.count())) j.note('Done exists, but no "Saved" status was shown after the change.');
  return done;
}

test.describe('Recipes', () => {
  test('create-recipe', async ({ page, open }, info) => {
    await open('onboarded');
    const j = new Journey(page, info, 'create-recipe', 'onboarded',
      'Create a recipe with a name, servings and three ingredients with quantities and units.', 12);
    await j.run(async () => {
      await j.tap(nav(page, 'Recipes'), 'Recipes tab');
      await j.tap(visible(page.getByRole('button', { name: /^\+ New/ })), '+ New');
      await j.type(page.getByPlaceholder('Recipe name'), 'Turkey Chili', 'Recipe name');
      await j.tap(page.getByRole('button', { name: '+', exact: true }).first(), 'Meals per batch +1');
      await j.tap(page.getByRole('button', { name: 'Create & Edit' }), 'Create & Edit');
      await page.waitForTimeout(300);
      const where = await page.evaluate(() => window.scrollY || document.querySelector('main')?.scrollTop || 0);
      if (where > 50) j.note(`Editor opened scrolled ${where}px down; the recipe name is out of view.`);
      for (const [name, qty, unit] of [['Ground turkey', '2', 'lb'], ['Kidney beans', '2', 'can'], ['Diced tomatoes', '28', 'oz']])
        await addIngredient(j, page, name, qty, unit);
      await expect(page.getByText('Diced tomatoes').first()).toBeVisible();
      const turkey = await page.getByRole('button', { name: /^Ground turkey/ }).first().textContent({ timeout: 3000 });
      if (!/2\s*lb/.test(turkey ?? '')) j.note(`Ground turkey saved as "${turkey?.replace(/\s+/g, ' ').trim()}", not 2 lb.`);
      const done = await noteSaveState(j, page);
      if (await done.count()) await j.tap(done.first(), 'Done');
      else await j.tap(visible(page.locator('main').getByRole('button', { name: 'Recipes', exact: true })), 'Back to Recipes');
    });
  });

  test('edit-ingredient-quantity', async ({ page, open }, info) => {
    await open('onboarded');
    const j = new Journey(page, info, 'edit-ingredient-quantity', 'onboarded',
      'In Ground Turkey Bolognese, change the first ingredient from 1 lb to 1.5 lb.', 4);
    await j.run(async () => {
      await j.tap(nav(page, 'Recipes'), 'Recipes tab');
      await j.tap(visible(page.getByRole('button').filter({ hasText: 'Ground Turkey Bolognese' })), 'Open Bolognese');
      await j.tap(page.getByRole('button', { name: /^Ground turkey 1 lb/ }), 'Tap "Ground turkey 1 lb" row');
      const qty = page.getByRole('textbox', { name: 'Quantity', exact: true }).filter({ visible: true });
      if (await qty.count()) {
        await j.type(qty.first(), '1.5 lb', 'Quantity: 1.5 lb');
        await j.tap(visible(page.getByRole('button', { name: 'Save', exact: true })), 'Save (row)');
        const row = await page.getByRole('button', { name: /^Ground turkey/ }).first().textContent({ timeout: 3000 });
        if (!/1\.5 lb/.test(row ?? '')) j.note(`Row reads "${row?.replace(/\s+/g, ' ').trim()}" after the edit.`);
        const idx = await page.getByRole('button', { name: /^(Ground turkey|Pasta) / }).allTextContents();
        if (!idx[0]?.startsWith('Ground turkey')) j.note('The edited row moved from its position.');
        await noteSaveState(j, page);
        return;
      }
      j.note('Tapping the ingredient row opens the nutrition sheet, not an editor: name and quantity cannot be edited in place.');
      await page.mouse.click(5, 5);
      await page.waitForTimeout(200);
      await j.tap(page.getByRole('button', { name: /^Ground turkey 1 lb/ }).locator('xpath=following-sibling::button[1]'),
        'Delete Ground turkey (workaround)');
      if (await page.getByText(/undo/i).isVisible()) j.note('Undo was offered after delete.');
      else j.note('Delete happened immediately with no confirm or undo.');
      await addIngredient(j, page, 'Ground turkey', '1.5', 'lb');
      const rows = await page.getByRole('button', { name: /^Ground turkey/ }).allTextContents();
      j.note(`After the workaround the row reads "${rows[0]?.replace(/\s+/g, ' ').slice(0, 60)}" and sits at the bottom of the list (order lost).`);
    });
  });

  test('add-variant', async ({ page, open }, info) => {
    await open('onboarded');
    const j = new Journey(page, info, 'add-variant', 'onboarded',
      'Add a "Spicy" variant with one extra ingredient (1 tsp red pepper flakes) to Ground Turkey Bolognese.', 7);
    await j.run(async () => {
      await j.tap(nav(page, 'Recipes'), 'Recipes tab');
      await j.tap(visible(page.getByRole('button').filter({ hasText: 'Ground Turkey Bolognese' })), 'Open Bolognese');
      const vname = page.getByRole('textbox', { name: 'New variant name' });
      await j.type(vname, 'Spicy', 'Variant name');
      await j.tap(vname.locator('xpath=following-sibling::button[1] | ../button').filter({ hasText: 'Add' }).first(), 'Add variant');
      await addIngredient(j, page, 'Red pepper flakes', '1', 'tsp', 'last');
      await expect(page.getByText('Red pepper flakes').first()).toBeVisible();
    });
  });

  test('manual-nutrition', async ({ page, open }, info) => {
    await open('onboarded');
    const j = new Journey(page, info, 'manual-nutrition', 'onboarded',
      'Give "Italian seasoning" in Bolognese calories and macros from its label (serving 2 g; 5 kcal, 0 P, 1 C, 0 F).', 8);
    await j.run(async () => {
      await j.tap(nav(page, 'Recipes'), 'Recipes tab');
      await j.tap(visible(page.getByRole('button').filter({ hasText: 'Ground Turkey Bolognese' })), 'Open Bolognese');
      await j.tap(page.getByRole('button', { name: /Italian seasoning.*Nutrition|nutrition for Italian seasoning/i }).first(),
        'Italian seasoning (+ Nutrition)');
      const manualTab = page.getByRole('button', { name: 'Enter manually' });
      if (await manualTab.isVisible()) await j.tap(manualTab, 'Enter manually tab');
      const nums = page.locator('input[type="number"]').filter({ visible: true });
      const vals = ['2', '5', '0', '1', '0'];
      const labels = ['Serving size', 'Calories', 'Protein', 'Carbs', 'Fat'];
      const n = await nums.count();
      for (let i = 0; i < Math.min(n, vals.length); i++) await j.type(nums.nth(i), vals[i], labels[i]);
      await j.tap(visible(page.getByRole('button', { name: 'Use this nutrition' })), 'Use this nutrition');
      await expect(page.getByRole('button', { name: /Italian seasoning.*cal/ })).toBeVisible();
    });
  });

  test('delete-and-recover', async ({ page, open }, info) => {
    await open('onboarded');
    const j = new Journey(page, info, 'delete-and-recover', 'onboarded',
      'Delete an ingredient by mistake and get it back; then delete a whole recipe (should ask or offer undo).', 4);
    await j.run(async () => {
      await j.tap(nav(page, 'Recipes'), 'Recipes tab');
      await j.tap(visible(page.getByRole('button').filter({ hasText: 'Lemon Chicken Orzo' })), 'Open Lemon Chicken Orzo');
      const firstDel = page.getByRole('button', { name: /^(×|Remove .+)$/ }).first();
      const before = await page.getByRole('button', { name: /^Chicken breast/ }).count();
      const box = await firstDel.boundingBox();
      if (box) j.note(`Ingredient delete target is ${Math.round(box.width)}×${Math.round(box.height)} px.`);
      await j.tap(firstDel, 'Delete first ingredient');
      const undo = page.getByRole('button', { name: /undo/i });
      if (await undo.isVisible()) {
        await j.tap(undo, 'Undo');
        const after = await page.getByRole('button', { name: /^Chicken breast/ }).count();
        j.note(after === before ? 'Undo restored the ingredient in place.' : 'Undo did not restore the ingredient.');
      } else j.note('Ingredient deleted instantly: no confirm, no undo. Recovery means retyping it and re-linking nutrition.');
      await j.tap(page.getByRole('button', { name: 'Delete recipe' }), 'Delete recipe');
      const confirm = page.getByText('Delete recipe?');
      if (await confirm.isVisible()) {
        j.note('Whole-recipe delete asks for confirmation (appropriate for an irreversible action).');
        await j.tap(visible(page.getByRole('button', { name: 'Cancel' })), 'Cancel delete');
      } else j.note('Whole-recipe delete happened with no confirmation.');
    });
  });

  test('find-recipe', async ({ page, open }, info) => {
    await open('heavy');
    const j = new Journey(page, info, 'find-recipe', 'heavy',
      'With 39 recipes, find and open "Korean Beef Bowls".', 4);
    await j.run(async () => {
      await j.tap(nav(page, 'Recipes'), 'Recipes tab');
      const box = page.getByRole('textbox', { name: /Search recipes/ }).or(page.getByPlaceholder(/Search recipes/)).filter({ visible: true });
      if (!(await box.count())) await j.tap(page.getByRole('button', { name: 'Search recipes' }), 'Open search');
      await j.type(visible(page.getByPlaceholder(/Search recipes/)), 'kor', 'Type "kor"');
      await j.tap(visible(page.getByRole('button').filter({ hasText: 'Korean Beef Bowls' })), 'Open Korean Beef Bowls');
    });
  });
});

test.describe('Weekly loop (protected areas)', () => {
  test('plan-shop-prep', async ({ page, open }, info) => {
    await open('onboarded');
    const j = new Journey(page, info, 'plan-shop-prep', 'onboarded',
      'Plan two recipes for the week, check off the shopping list, finish shopping, and mark both prepped.', null);
    await j.run(async () => {
      await j.tap(nav(page, 'Plan'), 'Plan tab');
      for (const recipe of ['Ground Turkey Bolognese', 'Lemon Chicken Orzo']) {
        await j.tap(visible(page.getByRole('button', { name: /Add a meal/ })), `+ Add a meal (${recipe})`);
        await j.tap(visible(page.getByRole('button').filter({ hasText: recipe })), `Pick ${recipe}`);
      }
      const shopTab = page.getByRole('button', { name: 'Shopping List' }).filter({ visible: true });
      if (await shopTab.count()) await j.tap(shopTab.first(), 'Shopping List tab');
      const unchecked = page.locator('button:has(> div.w-5.h-5:not(.bg-brand-accent))').filter({ visible: true });
      let items = 0;
      for (; items < 80 && (await unchecked.count()) > 0; items++) await j.check(unchecked.first(), `Check item ${items + 1}`);
      j.note(`Shopping list had ${items} items; checking each is one tap (minimum path = 2 + 2 picks + 1 + ${items} + finish + 2 prepped = ${items + 8}).`);
      if (await page.locator('button:has(> div.w-5.h-5)').count())
        j.note('Shopping checkboxes are plain buttons: no role="checkbox" or aria-checked, so screen readers cannot tell what is checked.');
      await j.tap(visible(page.getByRole('button', { name: 'Finish Shopping' })), 'Finish Shopping');
      await j.tap(nav(page, 'Prep'), 'Prep tab');
      const mark = page.getByRole('button', { name: /Mark all as prepped/ }).filter({ visible: true });
      if (await mark.count()) await j.tap(mark.first(), 'Mark all as prepped');
      else for (let k = 0; k < 2; k++) await j.tap(visible(page.getByRole('button', { name: /Mark as Prepped/ })), `Mark prepped ${k + 1}`);
      await expect(page.getByRole('button', { name: /Mark (all )?as prepped/i })).toHaveCount(0);
    });
  });

  test('schedule-and-eat', async ({ page, open }, info) => {
    await open('stocked');
    const j = new Journey(page, info, 'schedule-and-eat', 'stocked',
      'With food in inventory, put Rice Bowl on today\'s lunch and mark it eaten.', 4);
    await j.run(async () => {
      await j.tap(nav(page, 'Schedule'), 'Schedule tab');
      const daily = page.getByRole('button', { name: '+ Assign meal' }).filter({ visible: true });
      if (await daily.count()) await j.tap(daily.nth(1), '+ Assign meal (Lunch)');
      else {
        // Weekly grid (desktop default): Mon..Sun columns x 4 slots; lunch is slot 2.
        const dow = (new Date().getDay() + 6) % 7;
        await j.tap(page.getByRole('button', { name: /Add meal/ }).nth(dow * 4 + 1), '+ Add meal (today, Lunch)');
      }
      await j.tap(visible(page.getByRole('button').filter({ hasText: 'Rice Bowl' })), 'Pick Rice Bowl');
      // Daily says "Mark as Eaten"; today's cells in the weekly grid are named after the meal.
      const eat = page.getByRole('button', { name: /^Mark (as eaten|Rice Bowl as eaten)$/i }).filter({ visible: true });
      if (!(await eat.count())) {
        j.note('Mark as Eaten is not available in the Weekly view; switched to Daily.');
        await j.tap(visible(page.getByRole('button', { name: 'Daily', exact: true })), 'Daily view');
      }
      await j.tap(eat.first(), 'Mark as Eaten');
    });
  });

  test('eat-from-weekly', async ({ page, open }, info) => {
    test.skip(info.project.name !== 'desktop', 'The weekly grid with Mark eaten is desktop only.');
    await open('heavy');
    const j = new Journey(page, info, 'eat-from-weekly', 'heavy',
      'With a full week scheduled, mark today\'s lunch eaten without leaving the weekly view.', 2);
    const left = () => page.evaluate(() => {
      const { state } = JSON.parse(localStorage.getItem('freshprep-store')!);
      return { eaten: state.eatenScheduledIds ?? [],
        servings: Object.fromEntries(state.preparedMeals.map((m: { id: string; servingsRemaining: number }) => [m.id, m.servingsRemaining])) };
    });
    const done = await j.run(async () => {
      await j.tap(nav(page, 'Schedule'), 'Schedule tab');
      const buttons = page.getByRole('button', { name: /^Mark .+ as eaten$/ }).filter({ visible: true });
      await expect(buttons).toHaveCount(2); // today's lunch and dinner; no other day
      const before = await left();
      await j.tap(buttons.first(), 'Mark eaten (today, Lunch)');
      await expect(buttons).toHaveCount(1);
      await expect(page.getByText('✓ Eaten').filter({ visible: true })).toHaveCount(1);
      const after = await left();
      expect(after.eaten).toEqual(['sm-0-lunch']);
      expect(after.servings).toEqual({ ...before.servings, 'pm-bowl': before.servings['pm-bowl'] - 1 });
    });
    expect(done).toBe(true);
  });

  test('log-prep-manually', async ({ page, open }, info) => {
    await open('onboarded');
    const j = new Journey(page, info, 'log-prep-manually', 'onboarded',
      'Record a batch of Lemon Chicken Orzo cooked without a plan.', 4);
    await j.run(async () => {
      await j.tap(nav(page, 'Prep'), 'Prep tab');
      const toggle = page.getByRole('button').filter({ hasText: 'Log a different meal' }).filter({ visible: true });
      if (await toggle.count()) await j.tap(toggle.first(), 'Log a different meal');
      await j.select(visible(page.locator('select')), 'lemon-chicken-orzo', 'Recipe');
      await j.tap(visible(page.getByRole('button', { name: 'Log Prep Session' })), 'Log Prep Session');
    });
  });

  test('remove-batch', async ({ page, open }, info) => {
    await open('stocked');
    const j = new Journey(page, info, 'remove-batch', 'stocked',
      'Remove the Rice Bowl batch and record that the rest was eaten.', 3);
    await j.run(async () => {
      await j.tap(nav(page, 'Ready'), 'Ready tab');
      await j.tap(visible(page.getByRole('button', { name: 'Remove meal' })), 'Remove meal');
      await j.tap(visible(page.getByRole('button', { name: 'Eaten', exact: true })), 'Eaten');
    });
  });
});

test.describe('Onboarding and Insights', () => {
  test('first-run', async ({ page, open }, info) => {
    await open('new');
    const j = new Journey(page, info, 'first-run', 'new',
      'From first launch, answer setup (defaults are fine) and put one recipe on this week\'s plan.', 6);
    await j.run(async () => {
      await j.tap(page.getByRole('button', { name: 'Get Started' }), 'Get Started');
      await j.tap(page.getByRole('button', { name: '7', exact: true }), '7 meals a week');
      await j.tap(page.getByRole('button', { name: /^Once a week/ }), 'Once a week');
      for (let k = 0; k < 5; k++) {
        if (await nav(page, 'Plan').isVisible().catch(() => false)) break;
        const next = page.getByRole('button', { name: /^(Continue|Next|Let's go|Get started|Start|Done|Go to Plan)/i }).filter({ visible: true });
        if (!(await next.count())) break;
        await j.tap(next.first(), `Onboarding: ${(await next.first().textContent())?.trim().slice(0, 30)}`);
      }
      await j.tap(nav(page, 'Plan'), 'Plan tab');
      await j.tap(visible(page.getByRole('button', { name: /Add a meal/ })), '+ Add a meal');
      await j.tap(visible(page.getByRole('button').filter({ hasText: 'Lemon Chicken Orzo' })), 'Pick Lemon Chicken Orzo');
    });
  });

  test('insights-tip', async ({ page, open }, info) => {
    await open('heavy');
    const j = new Journey(page, info, 'insights-tip', 'heavy',
      'Open Insights and act on the top coaching tip.', 3);
    await j.run(async () => {
      await j.tap(profileEntry(page), 'Profile');
      const tab = page.getByRole('button', { name: /^insights$/i }).filter({ visible: true });
      if (await tab.count()) await j.tap(tab.first(), 'Insights tab');
      await j.tap(visible(page.getByRole('button', { name: /→$/ })), 'Top tip action');
      j.note(`Tip action landed on: ${(await page.locator('main h2, main [class*="font-semibold"]').first().textContent())?.trim().slice(0, 40)}`);
    });
  });
});
