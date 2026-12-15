// Builds ux-audit/results/REPORT.md from the JSON the harness writes.
// Usage: node ux-audit/report.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RESULTS = path.join(HERE, 'results');
const DATA = path.join(RESULTS, 'data');

if (!fs.existsSync(DATA)) {
  console.error('No results yet: run the Playwright audit first.');
  process.exit(1);
}

const all = fs.readdirSync(DATA).filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')));
const journeys = all.filter((r) => r.kind === 'journey');
const screens = all.filter((r) => r.kind === 'screen');
const projects = [...new Set(all.map((r) => r.project))];

const esc = (s) => String(s).replace(/\|/g, '\\|');
const lines = [];
const push = (...l) => lines.push(...l);

push('# UX audit results', '', `Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')}.`,
  'Numbers are what the scripted shortest path cost; screenshots are in `results/screens/`.', '');

for (const project of projects) {
  const js = journeys.filter((j) => j.project === project).sort((a, b) => a.journey.localeCompare(b.journey));
  if (js.length) {
    push(`## Journeys (${project})`, '',
      '| Journey | Done | Taps | Min path | Overhead | Fields | Chars | Selects | Scroll px | Small targets | Axe issues |',
      '|---|---|---|---|---|---|---|---|---|---|---|');
    for (const j of js) {
      const overhead = j.minimumSteps ? `${(j.taps / j.minimumSteps).toFixed(1)}×` : '—';
      push(`| ${esc(j.journey)} | ${j.completed ? 'yes' : '**no**'} | ${j.taps} | ${j.minimumSteps ?? '—'} | ${overhead} | ${j.fields} | ${j.charsTyped} | ${j.selects} | ${j.scrollPx} | ${j.smallTargetsTapped.length} | ${j.axeViolations.length} |`);
    }
    push('');
    for (const j of js) {
      push(`### ${j.journey} (${project})`, '', `**Goal:** ${j.goal}`, '');
      if (j.notes.length) push('**Friction noted:**', ...j.notes.map((n) => `- ${n}`), '');
      if (j.smallTargetsTapped.length) push('**Tapped targets under 24 px:** ' +
        j.smallTargetsTapped.map((t) => `${esc(t.label)} (${t.w}×${t.h})`).join(', '), '');
      if (j.axeViolations.length) push('**Accessibility (end state):** ' +
        j.axeViolations.map((v) => `${v.id} ×${v.nodes} (${v.impact})`).join(', '), '');
      push('<details><summary>Steps</summary>', '', '| # | Action | Step | Target | Scroll |', '|---|---|---|---|---|',
        ...j.steps.map((s) => `| ${s.n} | ${s.action} | ${esc(s.label)} | ${s.target ? `${s.target.w}×${s.target.h}` : ''} | ${s.scrolledPx || ''} |`),
        '', '</details>', '');
    }
  }

  const ss = screens.filter((s) => s.project === project).sort((a, b) => a.screen.localeCompare(b.screen));
  if (ss.length) {
    push(`## Screens (${project})`, '',
      '| Screen | Type | Controls | <24 px | <44 px | Unnamed | Overflow px | Console errors | Axe issues |',
      '|---|---|---|---|---|---|---|---|---|');
    for (const s of ss) {
      push(`| ${esc(s.screen)} | ${esc(s.pageType)} | ${s.interactiveCount} | ${s.targetsUnder24.length} | ${s.targetsUnder44} | ${s.unnamedControls} | ${s.horizontalOverflowPx} | ${s.consoleErrors.length} | ${s.axeViolations.map((v) => v.id).join(', ') || '0'} |`);
    }
    push('');
  }
}

fs.writeFileSync(path.join(RESULTS, 'REPORT.md'), lines.join('\n'));
console.log(`Wrote ${path.join(RESULTS, 'REPORT.md')} (${journeys.length} journeys, ${screens.length} screens).`);
