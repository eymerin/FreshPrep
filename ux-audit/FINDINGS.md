# FreshPrep UX audit: findings and recommendations

- **Run:** 2026-12-15, on `ux/playwright-audit` (master at 3310f22, PR #1 included).
- **Coverage:** 12 journeys × 2 viewports (Pixel 7 phone, 1280×800 desktop), all 24 completed, plus 69 screen scans.
- **Measured data:** `results/REPORT.md`. Screenshots: `results/screens/<viewport>/<journey>/`.
- **Method:** see AUDIT_PLAN.md. Guidelines were re-checked against NN/g, Material 3 and WCAG 2.2 on 2026-12-15.

**Status: awaiting your choice of what to implement.** No app code has been changed.

## Summary

The weekly loop you like is efficient, and the numbers back that up. **Plan → Shop → Prep, Schedule, Ready and Insights all run at 1.0–1.1× their minimum path.** I recommend no layout changes there, only accessibility fixes.

The recipe editor is where the effort goes:

| Journey (mobile) | Taps now | Minimum | Overhead | Expected after fixes |
|---|---|---|---|---|
| Change one ingredient quantity | **10** (delete and re-add) | 4 | **2.5×** | 4 |
| Create recipe with 3 ingredients | **26** + 7 fields, 55 chars | 12 | **2.2×** | ~18 |
| Add variant with 1 ingredient | 10, 392 px of scrolling | 7 | 1.4× | 8, no scrolling |
| Enter nutrition by hand | 10 | 8 | 1.3× | 10 (fine as is) |
| Recover a mistaken ingredient delete | impossible: retype ~5 inputs + relink nutrition | 1 (Undo) | — | 1 |
| Find a recipe among 39 | 4 (phone), 3 (desktop) | 4 | 1.0× | — |
| Plan 2 → shop 15 items → prep (protected) | 25 / 23 desktop | 23 | 1.09× / 1.0× | no change |
| Schedule today's lunch and eat (protected) | 4 / 5 desktop | 4 | 1.0× / 1.25× | optional: 4 on desktop |
| Remove batch, Eaten/Tossed | 3 | 3 | 1.0× | — |
| Insights → act on top tip | 3 | 3 | 1.0× | — |
| First run → first plan | 8 | 6 | 1.3× | — |
| Log an unplanned prep | 4 | 4 | 1.0× | — |

Accessibility affects every page:

- **2,873** contrast failures across 69 scans: muted text at 30–50% opacity on the dark surfaces.
- **41** unlabeled form controls (26 selects and 15 inputs) and **9** unnamed buttons.
- Every recipe-editor control is under 24 px tall: the tag chips (16 px), "+ Add ingredient" (91×16), "Add" (26×20) and the delete "×" (12×18).

## Ranked recommendations (impact ÷ effort)

### 1. Fix: "Use existing" replaces the quantity you typed (bug, data integrity)

- **Evidence.** In `edit-ingredient-quantity` (step 9) I typed 1.5 and tapped *Use existing*. The row saved as **"Ground turkey 6 oz, 252 cal"**: the quantity was copied from another recipe's Ground turkey (screenshot `08-add.png` → `10-add-again.png`). `RecipesScreen.tsx:1071` calls `pickSuggestion(match)`, which overwrites the quantity.
- **Principle.** Error prevention ([NN/g heuristic #5](https://www.nngroup.com/articles/ten-usability-heuristics/)). Never silently change what the user entered.
- **Change.** "Use existing" should link the saved food's nutrition and keep the typed quantity and unit.
- **Effort.** Tiny. **Risk to liked areas:** none.

### 2. Edit ingredients where they are shown (the core complaint)

- **Evidence.**
  - Tapping an ingredient row opens the nutrition panel (`03-tap-ground-turkey-1-lb-row.png`). There is no way to change a name or quantity.
  - The workaround takes 10 taps. It loses the row's position, triggers the duplicate warning, and hit bug #1.
  - `updateCoreIngredient` exists in the store but no UI calls it.
- **Principle.** User control and freedom ([NN/g #3](https://www.nngroup.com/articles/user-control-and-freedom/)). Keep interaction cost down by editing in place ([NN/g](https://www.nngroup.com/articles/interaction-cost-definition/)).
- **Change.**
  - Tap the row to expand it into an inline editor: Name, Qty, Unit and Nutrition in one place.
  - Tap outside or press Enter to save.
  - Nutrition becomes a labelled button inside the expanded row, not the row's main action.
- **Expected effort.** 10 → **4** taps, with no retyping.
- **Wireframe (mobile):**

```
 CORE INGREDIENTS
 ┌──────────────────────────────────────────────┐
 │ Ground turkey                1 lb   671 cal  │ ← tap row
 ├──────────────────────────────────────────────┤
 │ Name  [Ground turkey                      ]  │
 │ Qty   [1.5   ]  Unit [lb ▾]                  │
 │ Nutrition: ● Turkey, ground, raw  [Change]   │
 │ [Delete]                          [Done ✓]   │  ← 44 px targets
 └──────────────────────────────────────────────┘
 │ Pasta                    12 oz dry 1255 cal  │
```

### 3. Faster entry: autocomplete instead of a duplicate warning, and keep the add row open

- **Evidence.** In `create-recipe`:
  - Two of three common ingredients (Ground turkey, Diced tomatoes) triggered *"already exists in your ingredients"*, costing 2 extra taps and a decision each time. Reusing a known ingredient is the normal case, but the form treats it as an error.
  - The add form closes after every ingredient, so "+ Add ingredient" is tapped again each time.
  - The unit is a native select: 2 taps, and it has no accessible name.
  - "can" is missing from the units.
- **Principles.**
  - Recognition rather than recall ([NN/g #6](https://www.nngroup.com/articles/ten-usability-heuristics/)).
  - Inline validation that doesn't block entry ([NN/g, form errors](https://www.nngroup.com/articles/errors-forms-design-guidelines/)).
  - Short option sets work best shown directly ([NN/g, listbox vs dropdown](https://www.nngroup.com/articles/listbox-dropdown/); [NN/g, dropdowns, 2026](https://www.nngroup.com/articles/dropdown-list/)).
- **Change.**
  - As you type a name, show matches from your saved ingredients (with the nutrition dot). Picking one links nutrition and keeps your quantity. Typing a new name just adds it, with no warning.
  - After Add, clear the row and refocus Name, so the next ingredient needs no extra tap. Enter submits.
  - Show the 6 most-used units as chips (oz, lb, cup, tbsp, tsp, can), with "more…" for the full list. Add *can*, *jar*, *package*, *each* and *clove*.
- **Expected effort.** create-recipe goes from 26 → **~18** taps: −4 from the duplicate prompts, −2 from reopening the form, −2 from units.

### 4. Undo for deletes, and a usable delete target

- **Evidence.**
  - The ingredient "×" measures **12×18 px**, below the 24 px WCAG 2.2 minimum ([2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)).
  - The ingredient and variant "×" delete instantly with no undo. Recovery means retyping the row and relinking its nutrition.
  - Whole-recipe delete correctly asks for confirmation.
- **Principle.** Prefer undo over confirmation for routine deletes ([NN/g, confirmation dialogs](https://www.nngroup.com/articles/confirmation-dialog/)). Show it as a snackbar ([M3](https://m3.material.io/components/snackbar/guidelines)).
- **Change.**
  - Show an "Ingredient removed · Undo" snackbar for about 5 s. Keep the recipe-level confirmation.
  - Move Delete into the expanded row from #2, with a 44 px hit area.
- **Expected effort.** Recovery drops to 1 tap.

### 5. Show that it saved, and give a clear way out

- **Evidence.** The editor has no Save or Done control and no "Saved" feedback. Changes save on blur with nothing to say so.
- **Principles.**
  - Visibility of system status ([NN/g #1](https://www.nngroup.com/articles/ten-usability-heuristics/)).
  - People still expect an explicit Save or Done even when saving is automatic ([NN/g, efficiency vs. expectations](https://www.nngroup.com/articles/efficiency-vs-expectations/)).
  - On compact screens, the editor's action is named for its outcome ([M3 dialogs](https://m3.material.io/components/dialogs/guidelines)).
- **Change.** Keep autosave. Add a "Saved ✓" status by the back link and a **Done** button in the editor header that returns to the list.
- **Effort.** Small.

### 6. Reorder the editor so ingredients come first

- **Evidence.**
  - The Bolognese editor is about 1.75 phone screens tall; Rice Bowl (8 variants) is about 2.1.
  - The variant name field sits 362–392 px below the fold, so it always needs a scroll.
  - Tags take a full block of 15 chips, each 16 px tall.
  - The description wraps onto the card (`Recipe editor` scans).
- **Principle.** Progressive disclosure; group with white space ([NN/g, form white space](https://www.nngroup.com/articles/form-design-white-space/)).
- **Change.**
  - Order the sections Name & servings → Ingredients → Variants → Nutrition summary.
  - Collapse Description and Tags into a "More details" section, and show only the tags already chosen.
  - Put "+ Variant" in the Variants header, at least 44 px tall.
- **Expected effort.** add-variant drops from 392 px of scrolling to 0, and taps go from 10 → 8.

### 7. Accessibility fixes across the app (low effort, wide reach)

- **Contrast (2,873 nodes):** raise the muted text tokens (`text-brand-muted/30–/50`) to at least 4.5:1 on `brand-surface` ([WCAG 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)). This is a token change, not a redesign.
- **Labels:**
  - The add-ingredient Qty, unit and category selects (the "Auto" select), and the Prep recipe select, have no accessible name.
  - The nutrition sheet's labels are `<p>` elements, not `<label>`.
  - Profile settings has 3 unnamed buttons.
  - Reference: [WCAG 4.1.2](https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html).
- **Shopping list (protected area; semantics only, no layout change):** items are plain buttons. Add `role="checkbox"` and `aria-checked` so screen readers announce what has been grabbed.
- **Desktop plan cards:** buttons are nested inside buttons, which is invalid HTML and unpredictable for assistive tech. Make the card header a separate button.
- **Targets:** bring the editor's tag chips, "Add", "+ Add ingredient" and "Not now" (Insights) up to at least 24 px, ideally 44 px.

### 8. Privacy: USDA is called without an explicit search

- **Evidence.** Opening the nutrition sheet and the Rice Bowl and Build-Your-Own editors fired requests to the USDA API. They were blocked in the audit and showed up as `ERR_FAILED` console errors. Insights says "Nothing is uploaded or shared."
- **Change.**
  - Only call USDA when the user searches.
  - Cache portion data for foods that are already linked.
  - Add one line to "Your data": "Nutrition search sends the ingredient name to the USDA database."

### 9. Check: the nutrition panel label may not match its numbers

The Ground turkey panel shows **"1 oz"** next to **671 cal**, which is the value for 1 lb (`03-tap-ground-turkey-1-lb-row.png`). This looks like the portion label rather than the recipe quantity. Verify, then label it "for 1 lb (recipe amount)".

### 10. Protected areas: optional, low priority

- **Schedule (desktop):** the weekly grid can't mark a meal eaten, so you have to switch to Daily (+1 tap, 1.25×). The case for change is weak. A small "✓ Eaten" on today's filled cells would fix it without touching the layout.
- **Plan → Shop → Prep:** no change recommended. It runs at 1.0–1.09×: one tap per shopping item is the minimum, and "Mark all as prepped" already collapses the prep step.

## Not changed and why

- **Insights, Ready (remove with Eaten/Tossed), Log Prep, onboarding:** at or near their minimum paths, with no guideline conflicts beyond the app-wide contrast issue.
- **Recipe search:** 1.0×. On desktop the search box is always visible, which is better than the phone's icon, but at this list size the icon is fine.

## Suggested implementation order

1. Fix #1 (the bug).
2. Then #2, #3, #4 and #5 together as one "recipe editor" change. They share the expanded-row component.
3. #7 (contrast tokens and labels) as its own change.
4. #6 and #8.
5. #9 is a quick check.
6. #10 only if you want it.

After each change, `npm run ux:audit` re-measures the same journeys, so the before/after numbers above are verified, not estimated.

## Results after fixes 1–5 (PR eymerin/FreshPrep#2, measured 2026-12-15)

Same scripted journeys, run against `fix/recipe-editor` with `UX_BASE_URL`. Mobile and desktop match.

| Journey | Before | After |
|---|---|---|
| create-recipe | 26 taps, 2 selects, 8 small targets | **19 taps**, 0 selects, 0 small |
| edit-ingredient-quantity | 10 taps, saved the wrong quantity | **5 taps**, row keeps its place |
| add-variant | 10 taps | **8 taps** (still 421 px scroll to the variant field: item 6) |
| delete-and-recover | no way back | **Undo restores in place**, 44×44 target |
| manual-nutrition | 10 | 10 |

- **Editor targets.** Visible targets under 24 px on the editor screens went from 28–31 to 16, all of them tag chips (item 6).
- **New accessibility issues.** None beyond the app's existing white-on-green primary buttons (item 7).
- **Found during re-measuring.** The row's "Done" and the editor's "Done" shared a label, so the script tapped the wrong one and left the recipe. The row button is now "Save".

## Rerun on master with the Hub and Mark eaten (2026-12-30, 5f5d04e)

- All 24 older journey runs completed. Taps, fields, scrolling and accessibility counts match the 2026-12-16 run. The only screen differences are the new Mark eaten buttons.
- With Mark eaten, `schedule-and-eat` on desktop drops from 5 taps to 4, its minimum (item 10).

| New journey | Minimum | Phone | Desktop |
|---|---|---|---|
| connect-hub | 5 | 5 | 6 |
| open-received-recipe | 2 | 2, 443 px of scrolling | 2 |
| sync-take-back | 3 | 3 | 4 |
| disconnect-hub | 3 | 3 | 4 |
| eat-from-weekly | 2 | not on phones | 2 |

**Fixed**

- Taking a recipe back in Recipe Swipe deleted it here even when it was waiting in the prep queue, so it could no longer be marked as prepped.
- "New" was the last tag, and cards show three, so 16 of the 20 test recipes hid it.
- When the Hub sign-in expired, the sign-in form came back with no reason given.
- The sign-in error text was below 4.5:1 contrast.

**Open, needs a decision**

- Received recipes go to the end of the list, which is a scroll on phones and longer with more recipes. Nothing outside Settings says one arrived.
- The list marks estimated servings "(est.)", but the recipe editor shows the number alone.
- Mark eaten has no undo, in Weekly or Daily.
- White text on the green buttons is 3.15:1 in dark mode. This is a known color choice.

**Reading the numbers**

- The two "unnamed" controls on the sign-in form are a counting error: the script misses labels wrapped around a field. axe finds no missing label there.
- The phone "target-size" results on Hub screens are controls partly scrolled under a bar.
