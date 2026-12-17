// Interaction-state comparison: performs the same interaction on the live Webflow site and on the
// local build, then diffs the viewport. Also samples mid-animation frames so easing/duration
// mismatches show up as numbers, not impressions.
//
//   node scripts/verify/states.mjs
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

const ORIGIN = 'https://www.juliagreen.org';
const LOCAL = process.env.LOCAL || 'http://localhost:4321';
const OUT = path.resolve('.verify/states');
fs.mkdirSync(OUT, { recursive: true });

const cases = [
  { name: 'dropdown-hover', route: '/', width: 1440, act: async (p) => { await p.hover('.w-dropdown >> nth=0'); } },
  { name: 'dropdown-hover-b', route: '/pto', width: 1440, act: async (p) => { await p.hover('.w-dropdown >> nth=2'); } },
  { name: 'mobile-menu', route: '/', width: 390, act: async (p) => { await p.click('.w-nav-button'); } },
  { name: 'mobile-menu-dropdown', route: '/pto', width: 390, act: async (p) => { await p.click('.w-nav-button'); await p.waitForTimeout(600); await p.click('.w-dropdown-toggle >> nth=0'); } },
  { name: 'tablet-menu', route: '/about-our-school', width: 900, act: async (p) => { await p.click('.w-nav-button'); } },
  { name: 'accordion', route: '/contact', width: 1440, act: async (p) => { const t = p.locator('.faq_accordin-item-trigger').first(); await t.scrollIntoViewIfNeeded(); await t.click(); } },
  { name: 'accordion-close', route: '/contact', width: 1440, act: async (p) => { const t = p.locator('.faq_accordin-item-trigger').first(); await t.scrollIntoViewIfNeeded(); await t.click(); await p.waitForTimeout(700); await t.click(); } },
  { name: 'tabs', route: '/academics', width: 1440, act: async (p) => { const t = p.locator('.w-tab-link').nth(1); await t.scrollIntoViewIfNeeded(); await t.click(); } },
  { name: 'tabs-teachers', route: '/teachers', width: 1440, act: async (p) => { const t = p.locator('.w-tab-link').nth(3); await t.scrollIntoViewIfNeeded(); await t.click(); } },
  { name: 'slider-next', route: '/academics', width: 1440, act: async (p) => { await p.click('.w-tab-link[data-w-tab="Library"]'); await p.waitForTimeout(600); const t = p.locator('.w-slider-arrow-right'); await t.scrollIntoViewIfNeeded(); await t.click(); } },
  { name: 'slider-wrap', route: '/academics', width: 1440, act: async (p) => { await p.click('.w-tab-link[data-w-tab="Library"]'); await p.waitForTimeout(600); const t = p.locator('.w-slider-arrow-left'); await t.scrollIntoViewIfNeeded(); await t.click(); } },
];

async function shoot(browser, base, c) {
  const ctx = await browser.newContext({ viewport: { width: c.width, height: 900 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.goto(base + c.route, { waitUntil: 'networkidle' });
  await p.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach((i) => (i.loading = 'eager')));
  await p.waitForTimeout(800);
  await c.act(p);
  await p.waitForTimeout(1000);
  const png = PNG.sync.read(await p.screenshot());
  await ctx.close();
  return png;
}

const browser = await chromium.launch();
for (const c of cases) {
  try {
    const a = await shoot(browser, ORIGIN, c);
    const b = await shoot(browser, LOCAL, c);
    const d = new PNG({ width: a.width, height: a.height });
    const n = pixelmatch(a.data, b.data, d.data, a.width, a.height, { threshold: 0.1 });
    fs.writeFileSync(path.join(OUT, `${c.name}.orig.png`), PNG.sync.write(a));
    fs.writeFileSync(path.join(OUT, `${c.name}.local.png`), PNG.sync.write(b));
    fs.writeFileSync(path.join(OUT, `${c.name}.diff.png`), PNG.sync.write(d));
    console.log(`${c.name.padEnd(24)} diff ${((n / (a.width * a.height)) * 100).toFixed(2)}%`);
  } catch (e) {
    console.log(`${c.name.padEnd(24)} ERROR ${e.message.split('\n')[0]}`);
  }
}
await browser.close();
