import { test, expect, Journey, visible, nav } from './harness';

// Each journey performs one real user goal the way the current UI requires,
// and records what it cost. The scripts deliberately follow the shortest path
// the app offers today, so the numbers are a floor, not a worst case.

test.describe('Recipes', () => {
  test('create-recipe: new recipe with 3 ingredients', async ({ page, open }, info) => {
    await open('onboarded');
    const j = new Journey(page, info, 'create-recipe', 'onboarded',
      'Create a new batch recipe with name, servings and three ingredients with quantities.');
    await j.tap(nav(page, 'Recipes'), 'Recipes tab');
    await j.tap(visible(page.getByRole('button', { name: /^\+ New/ })), '+ New');
    await j.type(page.getByPlaceholder('Recipe name'), 'Turkey Chili', 'Recipe name');
    await j.tap(page.getByRole('button', { name: '+' }).first(), 'Servings +1');
    await j.tap(page.getByRole('button', { name: 'Create & Edit' }), 'Create & Edit');
    const where = await page.evaluate(() => window.scrollY);
    if (where > 50) j.note(`Editor opened scrolled ${where}px down; recipe name not in view.`);

    const ingredients: [string, string, string][] = [
      ['Ground turkey', '2', 'lb'], ['Kidney beans', '2', 'can'], ['Diced tomatoes', '28', 'oz'],
    ];
    for (const [name, qty, unit] of ingredients) {
      await j.tap(page.getByRole('button', { name: '+ Add ingredient' }), `+ Add ingredient (${name})`);
      await j.type(page.getByPlaceholder('Ingredient name'), name, `Name: ${name}`);
      await page.keyboard.press('Escape');
      await j.type(page.getByPlaceholder('Qty'), qty, `Qty: ${qty}`);
      const unitSelect = page.locator('select').filter({ has: page.locator(`option[value="${unit}"]`) }).first();
      if (await unitSelect.count()) await j.select(unitSelect, unit, `Unit: ${unit}`);
      else j.note(`Unit "${unit}" is not offered; left the default.`);
      await j.tap(page.getByRole('button', { name: 'Add', exact: true }).first(), `Add ${name}`);
      const dup = page.getByText('already exists in your ingredients');
      if (await dup.isVisible()) {
        j.note(`"${name}" triggered the duplicate-name warning and needed an extra choice.`);
        await j.tap(page.getByRole('button', { name: 'Use existing' }), 'Use existing');
        await j.tap(page.getByRole('button', { name: 'Add', exact: true }).first(), `Add ${name} (again)`);
      }
    }
    await expect(page.getByText('Diced tomatoes')).toBeVisible();
    j.note('No Save/Done control: changes autosave on blur with no saved confirmation.');
    await j.tap(page.getByRole('button', { name: /Recipes/ }).filter({ hasText: 'Recipes' }).first(), 'Back to Recipes');
    await j.finish();
  });

  test('edit-ingredient-quantity: change one quantity in an existing recipe', async ({ page, open }, info) => {
    await open('onboarded');
    const j = new Journey(page, info, 'edit-ingredient-quantity', 'onboarded',
      'In Lemon Chicken Orzo, change the quantity of the first ingredient.');
    await j.tap(nav(page, 'Recipes'), 'Recipes tab');
    await j.tap(visible(page.getByRole('button').filter({ hasText: 'Lemon Chicken Orzo' })), 'Open Lemon Chicken Orzo');
    // There is no edit control for name/quantity: the only path is delete and re-add.
    const firstRow = page.locator('div.divide-y').first().locator('> div').first();
    const name = (await firstRow.locator('span.text-sm').first().textContent())?.trim() ?? '';
    j.note(`No inline edit for ingredient name or quantity. Tapping "${name}" opens nutrition, so the only way is delete and re-add.`);
    await j.tap(firstRow.getByRole('button', { name: '×' }), `Delete ${name} (no confirm)`);
    await j.tap(page.getByRole('button', { name: '+ Add ingredient' }).first(), '+ Add ingredient');
    await j.type(page.getByPlaceholder('Ingredient name'), name, `Retype name: ${name}`);
    await page.keyboard.press('Escape');
    await j.type(page.getByPlaceholder('Qty'), '1.5', 'New qty');
    await j.tap(page.getByRole('button', { name: 'Add', exact: true }).first(), 'Add');
    if (await page.getByText('already exists in your ingredients').isVisible()) {
      j.note('Re-adding the same ingredient triggers the duplicate warning.');
      await j.tap(page.getByRole('button', { name: 'Use existing' }), 'Use existing (overwrites qty with old value)');
      await j.type(page.getByPlaceholder('Qty'), '1.5', 'Re-enter qty');
      await j.tap(page.getByRole('button', { name: 'Add', exact: true }).first(), 'Add again');
    }
    j.note('The ingredient moves to the bottom of the list and loses its nutrition link unless picked from suggestions.');
    await j.finish();
  });

  test('add-variant: add a flavor variant with one extra ingredient', async ({ page, open }, info) => {
    await open('onboarded');
    const j = new Journey(page, info, 'add-variant', 'onboarded',
      'Add a "Spicy" variant with one extra ingredient to Ground Turkey Bolognese.');
    await j.tap(nav(page, 'Recipes'), 'Recipes tab');
    await j.tap(visible(page.getByRole('button').filter({ hasText: 'Ground Turkey Bolognese' })), 'Open Bolognese');
    await j.type(page.getByPlaceholder('New variant name'), 'Spicy', 'Variant name');
    await j.tap(page.getByRole('button', { name: 'Add', exact: true }).last(), 'Add variant');
    const addIng = page.getByRole('button', { name: '+ Add ingredient' });
    await j.tap(addIng.nth((await addIng.count()) - 1), '+ Add ingredient (variant)');
    await j.type(page.getByPlaceholder('Ingredient name'), 'Red pepper flakes', 'Ingredient name');
    await page.keyboard.press('Escape');
    await j.type(page.getByPlaceholder('Qty'), '1', 'Qty');
    await j.tap(page.getByRole('button', { name: 'Add', exact: true }).first(), 'Add ingredient');
    await expect(page.getByText('Red pepper flakes')).toBeVisible();
    await j.finish();
  });

  test('manual-nutrition: enter nutrition by hand for one ingredient', async ({ page, open }, info) => {
    await open('onboarded');
    const j = new Journey(page, info, 'manual-nutrition', 'onboarded',
      'Give one ingredient calories and macros by hand (USDA search is blocked in the audit).');
    await j.tap(nav(page, 'Recipes'), 'Recipes tab');
    await j.tap(visible(page.getByRole('button').filter({ hasText: 'Breakfast Burrito' })), 'Open Breakfast Burrito');
    const unlinked = page.getByRole('button').filter({ hasText: '+ Nutrition' }).first();
    await j.tap(unlinked, 'Tap ingredient without nutrition');
    await j.tap(page.getByRole('button', { name: /manual/i }).first(), 'Switch to Manual');
    const nums = page.locator('input[type="number"]').filter({ visible: true });
    const count = await nums.count();
    const vals = ['100', '150', '10', '12', '6'];
    for (let i = 0; i < Math.min(count, vals.length); i++) await j.type(nums.nth(i), vals[i], `Field ${i + 1}`);
    await j.tap(visible(page.getByRole('button', { name: /^Save/ })), 'Save nutrition');
    await j.finish();
  });
});

test.describe('Weekly loop', () => {
  test('plan-shop-prep: plan two meals, shop, and mark prepped', async ({ page, open }, info) => {
    await open('onboarded');
    const j = new Journey(page, info, 'plan-shop-prep', 'onboarded',
      'Plan two recipes for the week, check off the shopping list, and mark both prepped.');
    await j.tap(nav(page, 'Plan'), 'Plan tab');
    for (const recipe of ['Ground Turkey Bolognese', 'Lemon Chicken Orzo']) {
      await j.tap(visible(page.getByRole('button', { name: /Add a meal/ })), `+ Add a meal (${recipe})`);
      await j.tap(visible(page.getByRole('button').filter({ hasText: recipe })), `Pick ${recipe}`);
    }
    await j.tap(visible(page.getByRole('button', { name: 'Shopping List' })), 'Shopping List tab');
    // Check every item on the list.
    const unchecked = page.locator('button:has(> div.w-5.h-5:not(.bg-brand-accent))').filter({ visible: true });
    for (let guard = 0; guard < 80 && (await unchecked.count()) > 0; guard++) {
      await j.check(unchecked.first(), `Check item ${guard + 1}`);
    }
    if (await page.locator('button:has(> div.w-5.h-5)').count()) {
      j.note('Checkboxes expose no checked state to assistive tech (no role="checkbox"/aria-checked).');
    }
    const finish = visible(page.getByRole('button', { name: /Finish Shopping|Send to/ }));
    if (await finish.isEnabled()) await j.tap(finish, 'Finish Shopping');
    else j.note('Finish Shopping stays disabled until every item is checked.');
    await j.finish();
  });

  test('schedule-and-eat: put a meal on today and mark it eaten', async ({ page, open }, info) => {
    await open('stocked');
    const j = new Journey(page, info, 'schedule-and-eat', 'stocked',
      'With food in inventory, schedule one serving for a meal today and mark it eaten.');
    await j.tap(nav(page, 'Schedule'), 'Schedule tab');
    const daily = visible(page.getByRole('button', { name: 'Daily' }));
    if (await daily.count()) await j.tap(daily, 'Daily view');
    await j.tap(visible(page.getByRole('button', { name: /Assign meal|Add meal/ })), '+ Assign meal');
    await j.tap(visible(page.getByRole('button').filter({ hasText: 'Rice Bowl' })), 'Pick Rice Bowl');
    const eat = visible(page.getByRole('button', { name: /Mark as Eaten/ }));
    if (await eat.count()) await j.tap(eat, 'Mark as Eaten');
    else j.note('Mark as Eaten is only in the Daily view.');
    await j.finish();
  });

  test('log-prep-manually: record a batch cooked outside a plan', async ({ page, open }, info) => {
    await open('onboarded');
    const j = new Journey(page, info, 'log-prep-manually', 'onboarded',
      'Record a batch of Lemon Chicken Orzo that was cooked without a plan.');
    await j.tap(nav(page, 'Prep'), 'Prep tab');
    const toggle = visible(page.getByRole('button').filter({ hasText: 'Log a different meal' }));
    if (await toggle.count()) await j.tap(toggle, 'Log a different meal');
    await j.select(visible(page.locator('select')), 'lemon-chicken-orzo', 'Recipe');
    await j.tap(visible(page.getByRole('button', { name: 'Log Prep Session' })), 'Log Prep Session');
    await expect(page.getByText(/meals? ready/).first()).toBeVisible();
    await j.finish();
  });
});
