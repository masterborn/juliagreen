// After `astro build`: base.css is large and each page uses a small part of it.
// Purge it per page against that page's HTML and inline the result, so every page renders
// from a single HTML response (no render-blocking CSS request).
import fs from 'node:fs';
import path from 'node:path';
import { PurgeCSS } from 'purgecss';
import * as cheerio from 'cheerio';

const DIST = path.resolve(import.meta.dirname, '../dist');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const htmlFiles = walk(DIST).filter((f) => f.endsWith('.html'));
const jsFiles = walk(DIST).filter((f) => f.endsWith('.js'));

// Classes/attributes added at runtime by src/scripts/site.ts
const safelist = {
  standard: ['is-open', 'is-current', 'is-tab-active', 'ui-nav-overlay', 'is-expanded', 'ui-mod-js', 'ui-mod-touch', 'video-facade'],
  deep: [/ui-nav-overlay/, /data-nav-menu-open/],
  greedy: [/data-reveal/, /reveal-on/, /is-nav-/, /is-open/, /is-current/, /is-tab-active/, /data-nav-menu-open/, /is-expanded/, /ui-mod-touch/, /aria-/],
};

// ---------- scroll reveal: mark the blocks of each section ----------
// "Surface" classes paint a box (background, shadow or border): a small box like that is a card
// and is revealed as one piece; long content is revealed block by block.
const baseCss = fs.readFileSync(path.resolve(import.meta.dirname, '../src/styles/base.css'), 'utf8');
const surface = new Set();
for (const m of baseCss.matchAll(/(?:^|\})\s*\.([\w-]+)\s*\{([^}]*)\}/g)) {
  const body = m[2];
  const bg = /background-color:\s*(?!transparent|#0000\b|rgba\(\d+,\s*\d+,\s*\d+,\s*0\))[^;]+/.test(body) || /background-image:\s*url/.test(body);
  if (bg || /box-shadow:\s*(?!none)/.test(body) || /border(?:-\w+)?:\s*\d*\.?\d+px\s+solid/.test(body)) surface.add(m[1]);
}
const INLINE = new Set(['span', 'strong', 'em', 'b', 'i', 'u', 'small', 'br', 'sup', 'sub', 'code', 'label', 'a']);
const SKIP = '.ui-nav, .ui-dropdown-list, .faq_accordin-item-content, .ui-slider, .sr-only, script, style, noscript';
function markReveal($) {
  const sections = $('main > section, main > div, main > article, main > aside, body > section').toArray();
  for (const sec of sections) {
    const $sec = $(sec);
    let items = [];
    $sec.find('*').each((_, el) => {
      const $el = $(el);
      if ($el.closest(SKIP).length) return;
      const tag = el.tagName;
      const ownText = $el.contents().toArray().some((n) => n.type === 'text' && n.data.trim());
      const isBlockLink = tag === 'a' && /\bui-(button|inline-block)\b/.test($el.attr('class') || '');
      if (!(ownText || isBlockLink || tag === 'img' || $el.hasClass('ui-video'))) return;
      if (tag === 'img' && $el.attr('fetchpriority') === 'high') return; // LCP: never delay it
      let t = el;
      while (t.parent !== sec && INLINE.has(t.tagName) && !(t.tagName === 'a' && /\bui-(button|inline-block)\b/.test($(t).attr('class') || ''))) t = t.parent;
      if (t !== sec) items.push(t);
    });
    items = [...new Set(items)];
    // cards: nearest small surface ancestor becomes the unit
    items = items.map((el) => {
      let a = el.parent;
      while (a && a !== sec) {
        if ((($(a).attr('class') || '').split(/\s+/)).some((c) => surface.has(c))) {
          const n = items.filter((x) => $(a).find(x).length).length;
          return n > 0 && n <= 6 ? a : el;
        }
        a = a.parent;
      }
      return el;
    });
    items = [...new Set(items)];
    // drop anything inside another item
    items = items.filter((el) => !items.some((o) => o !== el && $(o).find(el).length));
    // The first section is on screen at load: it animates in pure CSS straight from the first
    // paint (no wait for JS, so LCP isn't delayed); everything below waits for the viewport.
    const first = sec === sections[0];
    items.forEach((el, i) => {
      $(el).attr('data-reveal', first ? 'load' : '');
      if (first) $(el).attr('style', `${$(el).attr('style') ? $(el).attr('style') + ';' : ''}--i:${Math.min(i, 8)}`);
    });
  }
}

// ---------- base path ----------
// On GitHub Pages without a custom domain the site lives under /<repo>/ (BASE_PATH=/juliagreen,
// set by the deploy workflow). Prefix every root-relative URL then, and keep that preview out of
// search engines. With the custom domain BASE_PATH is empty and nothing changes.
const BASE = (process.env.BASE_PATH || '').replace(/\/$/, '');
function withBase(html) {
  if (!BASE) return html;
  const fix = (u) => (u.startsWith('/') && !u.startsWith('//') && !u.startsWith(BASE + '/') ? BASE + u : u);
  return html
    .replace(/\b(href|src|action|poster)="([^"]*)"/g, (_m, a, u) => `${a}="${fix(u)}"`)
    .replace(/\bsrcset="([^"]*)"/g, (_m, v) => `srcset="${v.split(',').map((p) => p.trim().replace(/^\S+/, fix)).join(', ')}"`)
    .replace(/url\((["']?)(\/[^"')]+)\1\)/g, (_m, q, u) => `url(${q}${fix(u)}${q})`)
    .replace('<head>', '<head><meta name="robots" content="noindex">');
}

let before = 0;
let after = 0;
for (const file of htmlFiles) {
  let html = fs.readFileSync(file, 'utf8');
  {
    const $ = cheerio.load(html, { decodeEntities: false });
    markReveal($);
    html = $.html();
  }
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
  fs.writeFileSync(file, withBase(html));
}
// The full stylesheet is no longer referenced.
for (const f of walk(DIST).filter((f) => f.endsWith('.css'))) fs.rmSync(f);
console.log(`postbuild: ${htmlFiles.length} pages, CSS ${(before / htmlFiles.length / 1024).toFixed(0)} KB -> avg ${(after / htmlFiles.length / 1024).toFixed(1)} KB inline`);
