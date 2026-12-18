// After `astro build`: base.css is large and each page uses a small part of it.
// Purge it per page against that page's HTML and inline the result, so every page renders
// from a single HTML response (no render-blocking CSS request).
import fs from 'node:fs';
import path from 'node:path';
import { PurgeCSS } from 'purgecss';

const DIST = path.resolve(import.meta.dirname, '../dist');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const htmlFiles = walk(DIST).filter((f) => f.endsWith('.html'));
const jsFiles = walk(DIST).filter((f) => f.endsWith('.js'));

// Classes/attributes added at runtime by src/scripts/site.ts
const safelist = {
  standard: ['is-open', 'is-current', 'is-tab-active', 'ui-nav-overlay', 'is-expanded', 'ui-mod-js', 'ui-mod-touch', 'video-facade'],
  deep: [/ui-nav-overlay/, /data-nav-menu-open/],
  greedy: [/is-nav-/, /is-open/, /is-current/, /is-tab-active/, /data-nav-menu-open/, /is-expanded/, /ui-mod-touch/, /aria-/],
};

let before = 0;
let after = 0;
for (const file of htmlFiles) {
  let html = fs.readFileSync(file, 'utf8');
  const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"[^>]*>/g)];
  if (!links.length) continue;
  let css = '';
  for (const [, href] of links) css += fs.readFileSync(path.join(DIST, href), 'utf8');
  before += css.length;
  const [res] = await new PurgeCSS().purge({
    content: [{ raw: html, extension: 'html' }, ...jsFiles],
    css: [{ raw: css }],
    safelist,
    fontFace: true,
    keyframes: true,
    variables: true,
  });
  const out = res.css.replace(/\n\s*/g, '').replace(/\s*([{};:,>])\s*/g, '$1').replace(/;}/g, '}');
  after += out.length;
  links.forEach(([tag], i) => {
    html = html.replace(tag, i === 0 ? `<style>${out}</style>` : '');
  });
  fs.writeFileSync(file, html);
}
// The full stylesheet is no longer referenced.
for (const f of walk(DIST).filter((f) => f.endsWith('.css'))) fs.rmSync(f);
console.log(`postbuild: ${htmlFiles.length} pages, CSS ${(before / htmlFiles.length / 1024).toFixed(0)} KB -> avg ${(after / htmlFiles.length / 1024).toFixed(1)} KB inline`);
