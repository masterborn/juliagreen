// Lighthouse (mobile, PageSpeed defaults) over every page of the local build.
//   node scripts/verify/lighthouse.mjs [--base http://localhost:4321] [--pages /,/pto] [--desktop]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const BASE = arg('base', 'http://localhost:4321');
const desktop = argv.includes('--desktop');
const ALL = Object.keys(JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../webflow-source/pages.json'), 'utf8')));
const pages = arg('pages', null)?.split(',') ?? ALL;
const OUT = path.resolve('.verify/lighthouse');
fs.mkdirSync(OUT, { recursive: true });
const chrome = chromium.executablePath();

const rows = [];
for (const route of pages) {
  const file = path.join(OUT, `${route === '/' ? 'home' : route.slice(1)}${desktop ? '-desktop' : ''}.json`);
  execFileSync('npx', ['-y', 'lighthouse@latest', BASE + route, '--quiet', '--output=json', `--output-path=${file}`,
    '--only-categories=performance,accessibility,best-practices,seo', '--chrome-flags=--headless=new',
    ...(desktop ? ['--preset=desktop'] : [])], { env: { ...process.env, CHROME_PATH: chrome }, stdio: 'ignore' });
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  const sc = Object.fromEntries(Object.values(r.categories).map((c) => [c.id, Math.round(c.score * 100)]));
  const failing = Object.values(r.audits)
    .filter((a) => a.score !== null && a.score < 1 && !['informative', 'notApplicable', 'manual'].includes(a.scoreDisplayMode) && a.id !== 'bf-cache')
    .map((a) => `${a.id}${a.displayValue ? ` (${a.displayValue})` : ''}`);
  const m = (id) => r.audits[id]?.displayValue;
  rows.push({ route, ...sc, lcp: m('largest-contentful-paint'), cls: m('cumulative-layout-shift'), tbt: m('total-blocking-time'), failing });
  console.log(`${route.padEnd(34)} perf ${sc.performance} a11y ${sc.accessibility} bp ${sc['best-practices']} seo ${sc.seo}  LCP ${m('largest-contentful-paint')} CLS ${m('cumulative-layout-shift')} TBT ${m('total-blocking-time')}\n    ${failing.join(', ')}`);
}
fs.writeFileSync(path.join(OUT, `summary${desktop ? '-desktop' : ''}.json`), JSON.stringify(rows, null, 2));
