// After `astro build`: the Webflow stylesheet is ~300 KB, of which each page uses a small part.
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
  standard: ['w--open', 'w--current', 'w--tab-active', 'w-nav-overlay', 'is-open', 'w-mod-js', 'w-mod-touch', 'video-facade'],
  deep: [/w-nav-overlay/, /data-nav-menu-open/],
  greedy: [/w--nav-/, /w--open/, /w--current/, /w--tab-active/, /data-nav-menu-open/, /is-open/, /w-mod-touch/, /aria-/],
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
