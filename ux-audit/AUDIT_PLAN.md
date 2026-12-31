# FreshPrep UX audit plan

Status: **approved 2026-12-15, running**.
Audited build: `origin/master` at 3310f22, merged into `ux/playwright-audit`. It includes PR #1 (the Insights section in Profile and the Eaten/Tossed prompt on remove) and the green restyle.
Prepared 2026-12-15; revised the same day after PR #1 merged.

## Scope and stance

- **Main focus:** recipe create, edit and save. The owner dislikes this flow, so it gets the deepest coverage: five journeys and both heavy and empty states.
- **Protected areas:** Plan, Prep, Shopping List and Schedule. The owner likes them. They are measured, but a change is recommended only with a strong cited case *and* measured evidence. Any such recommendation will be labelled "protected area".
- **How effort is judged:** by interaction cost against the minimum necessary path, not by a click limit ([NN/g, 3-click rule](https://www.nngroup.com/articles/3-click-rule/)).
  - Typing and precision taps weigh more than easy taps.
  - Acceptable overhead is ≤1.5× the minimum for frequent tasks and ≤2× for occasional ones.

## 1. Page inventory

| Page (nav label) | Type | Primary job (user goal) | Secondary jobs | Key states |
|---|---|---|---|---|
| Onboarding | Wizard | "Tell the app how I prep so its defaults fit me." | Skip | First run only |
| **Plan** (protected) | Planner + checklist | "Pick what I'll cook this week and get the shopping list." | Choose a variant; check off shopping items; adjust servings | Empty, typical, all checked |
| **Prep** (protected) | Checklist execution + log | "Record that I cooked a batch, so it counts as inventory." | Log an unplanned batch; streak; session history | Empty queue, queue, just prepped |
| **Schedule** (protected) | Scheduler/calendar | "Decide which meal I eat when this week." | Swap meal; mark eaten; daily vs. weekly view | No inventory, partly filled, full week |
| Ready (Meals) | List/browse + detail | "See what's in the fridge and what to use first." | Filter by freshness and storage; schedule; remove | Empty, fresh, expiring, expired |
| **Recipes** | List/search + create/edit object | "Find a recipe, or add or change one quickly and trust it's saved." | Filter; variants; Build-Your-Own slots; nutrition matching | Empty, the 3–5 built-in recipes, heavy (30+) |
| Recipe editor | Create/edit object (application-like form) | "Enter or correct ingredients, quantities, variants and nutrition with little typing." | Delete recipe; link saved foods | New, existing, with variants |
| Nutrition modal | Detail/edit sub-task | "Give an ingredient calories and macros." | USDA search (network; blocked in the audit), manual entry | No match, matched, manual |
| Profile | Settings | "Set goals and preferences once." | Notifications; units; prep frequency | Defaults, edited |
| Insights (in Profile, new in PR #1) | Dashboard | "See how my prep is going and what to change next week." | Act on a tip; snooze a tip; backfill past preps | No data, 1 week, several weeks |
| Notification center | Overlay list | "See alerts and jump to the right place." | Dismiss | Empty, several |

Doc drift: `PRODUCT_SUMMARY.md` still describes Calendar and Meals tabs and an Insights header icon. The nav now has Plan, Prep, Schedule, Ready and Recipes, plus Profile.

## 2. Workflow inventory and minimum paths

The minimum path counts only steps that carry user decisions or required input. On mobile, a select control counts as 2 taps.

| # | Workflow | Minimum necessary path | Min. steps |
|---|---|---|---|
| W1 | Create a recipe with 3 ingredients | Recipes → New → name → servings → (ingredient name + qty + unit) ×3 → Save | ~12 inputs/taps |
| W2 | Fix one ingredient quantity | Recipes → open recipe → tap qty → type → (autosave or Save) | 4–5 |
| W3 | Add a variant with one extra ingredient | Recipes → open → Add variant → name → add ingredient (name, qty) → Save | 7 |
| W4 | Enter nutrition by hand for an ingredient | open recipe → ingredient → enter kcal/P/C/F → Save | 7 |
| W5 | Delete a recipe or an ingredient and recover from a mistake | Delete → Undo (or a confirm for whole recipes) | 2 |
| W6 | Plan → shop → prep (protected) | Plan → add 2 recipes → open list → check items → Prep → mark both prepped | ~2 + n items + 2 |
| W7 | Schedule a meal and mark it eaten (protected) | Schedule → slot → pick meal → mark eaten | 4 |
| W8 | Log an unplanned batch | Prep → Log → recipe → servings → Save | 5–6 |
| W9 | Find a recipe among 30+ | Recipes → search (2–3 chars) → open | 3 |
| W10 | First run to first plan | Onboarding (3 questions) → Plan → add a recipe | ~6 |
| W11 | Remove a finished batch and record what happened | Ready → batch → Remove → Eaten/Tossed | 3–4 |
| W12 | Check Insights and act on one tip | Profile → Insights → tip action | 3 |

## 3. Guidelines applied

Sources were re-checked on 2026-12-15. The full set lives in the skill's `references/guidelines.md`.

### Create/edit object (Recipe editor): the focus area

1. **Edit things where they are shown.**
   - Any field that can be entered can be corrected in place.
   - Deleting and re-adding as the only way to edit violates *user control and freedom* ([NN/g heuristic #3](https://www.nngroup.com/articles/user-control-and-freedom/)).
2. **Repeated entry stays open.** Adding several rows in a row should not re-open a form each time, because that adds interaction cost per row ([NN/g, interaction cost](https://www.nngroup.com/articles/interaction-cost-definition/)).
3. **Make the save state visible.**
   - If saving is automatic, the system must show that it saved (*visibility of system status*, [NN/g heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)).
   - Users still expect an explicit Save or Done ([NN/g, efficiency vs. expectations](https://www.nngroup.com/articles/efficiency-vs-expectations/)).
4. **Use a full-screen editor on compact screens** ([M3 dialogs](https://m3.material.io/components/dialogs/guidelines)):
   - a labelled Save action
   - Close/Cancel to leave
   - a prompt to discard unsaved changes
   - the confirm button named for its outcome, not "Done" or "OK"
5. **Prefer undo for deletes.** Offer undo for routine deletes; use a confirmation only for serious, irreversible ones ([NN/g, confirmation dialogs](https://www.nngroup.com/articles/confirmation-dialog/)).
6. **Pick the right input controls.**
   - Units come from a short, complete list, with a listbox or chips when there are 5–15 options ([NN/g, listbox vs. dropdown](https://www.nngroup.com/articles/listbox-dropdown/); [NN/g, dropdowns, 2026](https://www.nngroup.com/articles/dropdown-list/)).
   - Numeric fields open a numeric keyboard ([NN/g, mobile input checklist](https://www.nngroup.com/articles/mobile-input-checklist/)).
7. **Validate inline, next to the field.** Warnings such as a duplicate name must not block simple entry ([NN/g, form errors](https://www.nngroup.com/articles/errors-forms-design-guidelines/)).
8. **Show the start of the content.** The editor opens at its top, with the primary content first.
9. **Group the form.** Use labels above fields and white space to group sections ([NN/g, form white space](https://www.nngroup.com/articles/form-design-white-space/)).

### List/search (Recipes list, Ready)

- Search must be visible when there are more than ~10 items.
- A list row shows enough to choose from without opening the item ([NN/g, list entries](https://www.nngroup.com/articles/list-entries/)).
- Each heading appears only once.

### Checklist execution (Shopping list, Prep): protected

- Each check is one tap on a target of at least 24 px (44 px is the comfortable size).
- State is exposed to assistive tech with `role="checkbox"` and `aria-checked` ([WCAG 2.2 4.1.2](https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html), [2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)).
- Progress is visible.

### Scheduler (Schedule): protected

- Assigning a meal to a slot should take ≤2 taps after reaching the slot.
- The current day is obvious.
- Conflicts and empty slots are visible at a glance.

### Dashboard (Insights)

- Lead with the few numbers that drive a decision, and pair each with what to do next.
- Empty and low-data states should say what unlocks each insight, not show zeros ([NN/g, empty states](https://www.nngroup.com/articles/empty-state-interface-design/)).

### Wizard (Onboarding)

- A short wizard is fine for a linear, first-time task ([NN/g, wizards](https://www.nngroup.com/articles/wizards/)).
- Show progress and allow skipping.

### Settings (Profile)

- Changes apply immediately, with feedback.
- Settings are grouped by task.

### All pages

- [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/): contrast, names, and 24 px targets.
- 44 px comfort targets ([Apple HIG](https://developer.apple.com/design/human-interface-guidelines/accessibility), [M3](https://m3.material.io/foundations/designing/structure)).
- No horizontal overflow at 360–412 px widths.

## 4. Personas (seeded states)

Seeding writes `localStorage['freshprep-store']` (`{state, version: 4}`) before load. The app's built-in sample recipes are kept.

| Persona | Seed | Used for |
|---|---|---|
| `new` | Empty storage (onboarding shows) | W10, empty-state scans |
| `onboarded` | Onboarded, prefs set, sample recipes, no inventory | W1–W6, W8 |
| `stocked` | `onboarded` plus 2 prepared batches (4 and 6 servings) | W7, Ready and Schedule scans |
| `heavy` | `stocked` plus 30 generated recipes (with variants and nutrition), a full week scheduled, an expiring and an expired batch, 25 shopping items, and 4 weeks of activity in `freshprep-activity` so Insights has data | W9, heavy-state scans, list performance and overflow |

## 5. Journeys

Each journey is scripted along the shortest path the *current* UI offers, so the results are a floor. All run on Pixel 7 (mobile) and 1280×800 (desktop).

| Journey | Workflow | Persona | Notes / known issues to confirm |
|---|---|---|---|
| create-recipe | W1 | onboarded | Duplicate-name warning; no "can" unit; no Save control; form closes after each Add |
| edit-ingredient-quantity | W2 | onboarded | Expected to be impossible in place; the script records the delete-and-re-add workaround |
| add-variant | W3 | onboarded | Fix selector (timed out on `.last()`) |
| manual-nutrition | W4 | onboarded | Fix selector (no `/^Save/` button); USDA blocked |
| delete-and-recover | W5 | onboarded | **New.** Delete an ingredient, then a variant, then a recipe; check for confirm or undo |
| find-recipe | W9 | heavy | **New.** Search among 30+ recipes |
| plan-shop-prep | W6 | onboarded | Protected; first full run |
| schedule-and-eat | W7 | stocked | Protected; first full run |
| log-prep-manually | W8 | onboarded | First full run |
| first-run | W10 | new | **New.** Onboarding to first planned recipe |
| remove-batch | W11 | stocked | **New.** Remove a batch through the Eaten/Tossed prompt |
| insights-tip | W12 | heavy | **New.** Reach Insights and act on the top tip |

## 6. Screen scans

Every nav page (Plan, Prep, Schedule, Ready, Recipes, Profile, including Insights), the recipe editor (new and existing), the nutrition modal, the shopping list and onboarding. Each is scanned for each relevant persona (`new`, `onboarded`, `stocked`, `heavy`) on mobile and desktop, about 44 scans in all.

## 7. Measurements

**Journeys:**
- taps, fields, characters typed and selects
- scroll distance to reach each target
- a screenshot of each step
- tapped targets under 24 px
- axe WCAG 2.2 AA results
- friction notes
- overhead ratio against the minimum path

**Screens:**
- axe results
- targets under 24 px and under 44 px
- unnamed controls
- horizontal overflow
- console errors
- a full-page screenshot

All results go to `ux-audit/results/REPORT.md`. Network requests that leave localhost are blocked.

## 8. After approval

1. Fix the two broken selectors and add the 5 new journeys, `screens.spec.ts`, the `heavy` seed and `report.mjs` (from the skill template).
2. Smoke-run one journey, then run the full suite in the background (estimate: 5–10 minutes).
3. Write `FINDINGS.md` with ranked recommendations, before/after effort and wireframes, then stop for you to choose what to implement.

## 9. Added 2026-12-30: Hub, received recipes, Mark eaten

`npm run ux:audit` now runs twice on the same port. The main audit runs with no Hub settings, like the public site, and checks that the Hub stays hidden. Then `hub.config.ts` starts a server with made-up Hub settings, and `fakeHub.ts` answers every Hub request inside the browser.

| Journey | Persona | Min. steps |
|---|---|---|
| connect-hub | onboarded | 5 |
| open-received-recipe | onboarded, connected | 2 |
| sync-take-back | onboarded, connected | 2 |
| disconnect-hub | onboarded, connected | 3 |
| eat-from-weekly (desktop only) | heavy | 2 |

These five fail the run when their path is blocked. The 12 older journeys only record it, so check the "Done" column in `REPORT.md`: a passing run alone doesn't prove they completed.
