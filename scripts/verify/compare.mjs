// 1:1 verification harness: live Webflow site vs local build.
//
//   npm run build && npx astro preview --port 4321 &
//   node scripts/verify/compare.mjs [--pages /,/pto] [--widths 1440,390] [--control]
//
// Per page x width it reports:
//   - pixel diff % of the full page (after both pages are fully loaded, lazy images forced)
//   - clustered dirty regions (catches image/decoration differences that have no text)
//   - text-keyed geometry diff: every element with its own text, matched by text, dx/dy/dw/dh
//   - page height difference
// --control diffs the ORIGINAL against itself to measure the noise floor.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => (a.startsWith('--') ? [a.slice(2), all[i + 1]?.startsWith('--') ? true : all[i + 1] ?? true] : null)).filter(Boolean));
const ORIGIN = args.origin || 'https://www.juliagreen.org';
const LOCAL = args.local || 'http://localhost:4321';
const OUT = path.resolve(args.out || '.verify');
const ALL = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../webflow-source/pages.json'), 'utf8'));
const pages = args.pages ? String(args.pages).split(',') : Object.keys(ALL);
const widths = (args.widths ? String(args.widths) : '1920,1440,1280,900,700,390').split(',').map(Number);
const control = !!args.control;
fs.mkdirSync(OUT, { recursive: true });

const FREEZE = `*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}`;

async function prepare(page, url, width) {
  await page.setViewportSize({ width, height: 900 });
  for (let i = 0; ; i++) {
    try {
      await page.goto(url, { waitUntil: 'load', timeout: 45000 });
      break;
    } catch (e) {
      if (i >= 2) throw e;
    }
  }
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await page.addStyleTag({ content: FREEZE });
  await page.evaluate(async () => {
    document.querySelectorAll('img[loading="lazy"]').forEach((i) => (i.loading = 'eager'));
    // Webflow embeds are iframes; ours are facades. Hide both video boxes' contents from the diff.
    document.querySelectorAll('.w-video').forEach((v) => (v.style.visibility = 'hidden'));
    for (let y = 0; y < document.body.scrollHeight; y += 600) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 30));
    }
    window.scrollTo(0, 0);
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => ((i.onload = r), (i.onerror = r))))));
  });
  await page.waitForTimeout(300);
}

async function textGeometry(page) {
  return page.evaluate(() => {
    const out = {};
    const seen = {};
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
    for (let el = walker.currentNode; el; el = walker.nextNode()) {
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim();
      if (!own || own.length < 2) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const k = own.slice(0, 60);
      seen[k] = (seen[k] || 0) + 1;
      out[`${k}#${seen[k]}`] = { x: r.x, y: r.y + scrollY, w: r.width, h: r.height, font: `${cs.fontWeight} ${cs.fontSize}/${cs.lineHeight}`, color: cs.color };
    }
    return out;
  });
}

function clusters(diff, w, h, cell = 16) {
  const cw = Math.ceil(w / cell), ch = Math.ceil(h / cell);
  const grid = new Uint8Array(cw * ch);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (diff[i] === 255 && diff[i + 1] === 0) grid[Math.floor(y / cell) * cw + Math.floor(x / cell)] = 1;
  }
  const seen = new Uint8Array(cw * ch);
  const boxes = [];
  for (let s = 0; s < grid.length; s++) {
    if (!grid[s] || seen[s]) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1, n = 0;
    const st = [s];
    seen[s] = 1;
    while (st.length) {
      const c = st.pop();
      const cx = c % cw, cy = (c / cw) | 0;
      n++;
      x0 = Math.min(x0, cx); y0 = Math.min(y0, cy); x1 = Math.max(x1, cx); y1 = Math.max(y1, cy);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
        const ni = ny * cw + nx;
        if (grid[ni] && !seen[ni]) { seen[ni] = 1; st.push(ni); }
      }
    }
    boxes.push({ x: x0 * cell, y: y0 * cell, w: (x1 - x0 + 1) * cell, h: (y1 - y0 + 1) * cell, cells: n });
  }
  return boxes.sort((a, b) => b.cells - a.cells).slice(0, 12);
}

const browser = await chromium.launch();
const report = [];
for (const route of pages) {
  for (const width of widths) {
    try {
    const ctx = await browser.newContext({ deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const a = await ctx.newPage();
    const b = await ctx.newPage();
    await prepare(a, ORIGIN + route, width);
    await prepare(b, (control ? ORIGIN : LOCAL) + route, width);
    const [ta, tb] = [await textGeometry(a), await textGeometry(b)];
    const [sa, sb] = [PNG.sync.read(await a.screenshot({ fullPage: true })), PNG.sync.read(await b.screenshot({ fullPage: true }))];
    await ctx.close();
    const w = Math.min(sa.width, sb.width), h = Math.min(sa.height, sb.height);
    const crop = (img) => {
      const o = new PNG({ width: w, height: h });
      PNG.bitblt(img, o, 0, 0, w, h, 0, 0);
      return o;
    };
    const ca = crop(sa), cb = crop(sb);
    const diff = new PNG({ width: w, height: h });
    const n = pixelmatch(ca.data, cb.data, diff.data, w, h, { threshold: 0.1, includeAA: false, diffMask: false });
    const geo = [];
    for (const k of Object.keys(ta)) {
      const p = ta[k], q = tb[k];
      if (!q) { geo.push({ k, missing: 'local' }); continue; }
      const d = { dx: q.x - p.x, dy: q.y - p.y, dw: q.w - p.w, dh: q.h - p.h };
      const style = p.font !== q.font || p.color !== q.color ? { orig: `${p.font} ${p.color}`, local: `${q.font} ${q.color}` } : null;
      if (Object.values(d).some((v) => Math.abs(v) > 1.5) || style) geo.push({ k, ...Object.fromEntries(Object.entries(d).map(([kk, v]) => [kk, Math.round(v * 10) / 10])), ...(style ? { style } : {}) });
    }
    for (const k of Object.keys(tb)) if (!ta[k]) geo.push({ k, missing: 'original' });
    const slug = (route === '/' ? 'home' : route.slice(1)) + '-' + width;
    fs.writeFileSync(path.join(OUT, slug + '.diff.png'), PNG.sync.write(diff));
    fs.writeFileSync(path.join(OUT, slug + '.orig.png'), PNG.sync.write(sa));
    fs.writeFileSync(path.join(OUT, slug + '.local.png'), PNG.sync.write(sb));
    const row = {
      route, width,
      heightOrig: sa.height, heightLocal: sb.height,
      diffPct: Math.round((n / (w * h)) * 10000) / 100,
      regions: clusters(diff.data, w, h),
      geometry: geo.slice(0, 40),
      geometryCount: geo.length,
    };
    report.push(row);
    console.log(`${route.padEnd(34)} ${String(width).padStart(5)}  diff ${String(row.diffPct).padStart(6)}%  h ${sa.height}/${sb.height}  textGeoIssues ${geo.length}  regions ${row.regions.length}`);
    } catch (e) {
      console.log(`${route.padEnd(34)} ${String(width).padStart(5)}  ERROR ${e.message.split('\n')[0]}`);
      report.push({ route, width, error: e.message.split('\n')[0] });
    }
  }
}
await browser.close();
fs.writeFileSync(path.join(OUT, args.name ? `report-${args.name}.json` : control ? 'control.json' : 'report.json'), JSON.stringify(report, null, 2));
