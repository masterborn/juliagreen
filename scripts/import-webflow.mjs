// One-off importer: Webflow export (webflow-source/*.html + webflow.css) -> Astro pages/components.
// Keeps markup 1:1, self-hosts every asset, converts raster images to WebP at the same
// srcset widths Webflow used (so intrinsic sizes and layout don't change).
//
//   node scripts/import-webflow.mjs            (re-run safe; downloads are cached)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'webflow-source');
const CACHE = path.join(SRC, '.cache');
const PUB = path.join(ROOT, 'public');
const CDN = /https:\/\/(?:cdn\.prod\.website-files\.com|uploads-ssl\.webflow\.com)\/[^"'\s,)]+/g;
const WIDTHS = [500, 800, 1080, 1600, 2000, 2600, 3200];
const RASTER = /\.(png|jpe?g|webp|gif)$/i;

fs.mkdirSync(CACHE, { recursive: true });
for (const d of ['img', 'files']) fs.mkdirSync(path.join(PUB, d), { recursive: true });

// ---------- asset naming / download ----------
const names = new Map(); // original url -> base name (no ext)
const used = new Set();
function baseName(url) {
  if (names.has(url)) return names.get(url);
  const file = decodeURIComponent(url.split('/').pop().split('?')[0]);
  const m = file.match(/^([0-9a-f]{24})_(.+)$/);
  const id = m ? m[1] : crypto.createHash('md5').update(url).digest('hex');
  let stem = (m ? m[2] : file).replace(/\.[^.]+$/, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'asset';
  let name = stem;
  if (used.has(name) || /^(vectors-wrapper|group-\d+|\d+|img|screenshot.*)$/.test(stem)) name = `${stem}-${id.slice(-6)}`;
  used.add(name);
  names.set(url, name);
  return name;
}
async function download(url) {
  const f = path.join(CACHE, crypto.createHash('md5').update(url).digest('hex'));
  if (!fs.existsSync(f)) {
    let err;
    for (let i = 0; i < 4; i++) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error(`${r.status} ${url}`);
        fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
        err = null;
        break;
      } catch (e) { err = e; if (String(e).includes(' 404 ')) break; }
    }
    if (err) throw err;
    console.log('  dl', decodeURIComponent(url.split('/').pop()));
  }
  return f;
}
const origUrl = (u) => u.replace(/-p-(\d+)(\.[a-z]+)$/i, (_, w, ext) => ext); // strip Webflow size suffix
// Webflow sometimes keeps the original ext with different case than variants; resolve by trying.

const processed = new Map(); // orig url -> {kind, file, width, variants:{w:file}}
async function processAsset(url) {
  if (processed.has(url)) return processed.get(url);
  const p = (async () => {
    const ext = path.extname(decodeURIComponent(url)).toLowerCase();
    const name = baseName(url);
    const src = await download(url);
    if (RASTER.test(ext) && ext !== '.gif') {
      // honour EXIF orientation (phone photos), like browsers do with the original JPG
      const meta = await sharp(src).metadata();
      const rotated = (meta.orientation || 1) >= 5;
      if (rotated) [meta.width, meta.height] = [meta.height, meta.width];
      const W = meta.width;
      const variants = {};
      const out = async (w) => {
        const file = `/img/${name}${w === W ? '' : `-${w}`}.webp`;
        const dest = path.join(PUB, file);
        if (!fs.existsSync(dest)) {
          await sharp(src).rotate().resize({ width: w, withoutEnlargement: true })
            .webp({ quality: 82, effort: 6, smartSubsample: true }).toFile(dest);
        }
        variants[w] = file;
      };
      for (const w of WIDTHS.filter((w) => w < W)) await out(w);
      await out(W);
      return { kind: 'raster', width: W, height: meta.height, file: variants[W], variants, src };
    }
    const dir = ext === '.pdf' ? 'files' : 'img';
    const keep = ext === '.pdf' ? decodeURIComponent(url.split('/').pop()).replace(/^[0-9a-f]{24}_/, '').replace(/[^\w.-]+/g, '-') : name + ext;
    const file = `/${dir}/${keep}`;
    let buf = fs.readFileSync(src);
    if (ext === '.svg') {
      let s = buf.toString('utf8');
      if (!/xmlns=/.test(s)) s = s.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      buf = Buffer.from(s);
    }
    fs.writeFileSync(path.join(PUB, file), buf);
    let dims = null;
    if (ext === '.svg') {
      try { const m = await sharp(buf).metadata(); dims = { width: m.width, height: m.height }; } catch {}
    }
    return { kind: 'file', file, ...dims };
  })();
  processed.set(url, p);
  return p;
}

// ---------- CSS ----------
let css = fs.readFileSync(path.join(SRC, 'webflow.css'), 'utf8');
for (const u of new Set(css.match(CDN) || [])) {
  const a = await processAsset(u.replace(/["']$/, ''));
  css = css.split(u).join(a.file);
}
css = css.replace(/font-family: Montserrat, sans-serif/g, "font-family: Montserrat, 'Montserrat Fallback', sans-serif");
// Webflow ships Montserrat via Google WebFont loader; we self-host the variable font in the layout.
fs.mkdirSync(path.join(ROOT, 'src/styles'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'src/styles/webflow.css'), css);
const cssBgImages = [...processed.values()];

// ---------- HTML helpers ----------
// Escape braces, and pin whitespace-only text nodes as expressions: Astro drops them otherwise
// (e.g. the space in "Made with ❤ by").
const esc = (s) =>
  s.replace(/[{}]/g, (c) => (c === '{' ? '&#123;' : '&#125;'))
    .replace(/>(\s+)</g, (_m, ws) => `>{${JSON.stringify(ws)}}<`);

async function rewriteImages($, scope) {
  for (const el of $(scope).find('img').toArray()) {
    const $el = $(el);
    const srcAttr = $el.attr('src');
    if (!srcAttr || !srcAttr.match(CDN)) continue;
    const url = origUrl(srcAttr);
    let a;
    try { a = await processAsset(url); } catch { a = await processAsset(srcAttr); }
    // Reserve space for images Webflow left unsized (no CLS). aspect-ratio alone doesn't change the
    // rendered size: width still comes from CSS or the intrinsic size, height follows the same ratio.
    const reserve = (w, h) => {
      if (!$el.attr('width') && !$el.attr('height') && w && h && !/aspect-ratio/.test($el.attr('style') || '')) {
        $el.attr('style', `${$el.attr('style') ? $el.attr('style') + ';' : ''}aspect-ratio:auto ${w}/${h}`);
      }
    };
    if (a.kind !== 'raster') { $el.attr('src', a.file); $el.removeAttr('srcset'); reserve(a.width, a.height); continue; }
    reserve(a.width, a.height);
    $el.attr('src', a.file);
    if ($el.attr('srcset')) {
      // Same width descriptors as Webflow -> same intrinsic size resolution.
      $el.attr('srcset', Object.entries(a.variants).map(([w, f]) => `${f} ${w}w`).join(', '));
    }
    // (no density srcset for width-only images: CSS often renders them larger than the width attr)
    // explicit intrinsic dimensions -> no CLS (css `img{height:auto}` keeps rendering identical)
    if (!$el.attr('width') && !$el.attr('height')) {
      // leave as-is: adding width would change how the browser resolves natural size
    } else if ($el.attr('width') && !$el.attr('height')) {
      // exact (unrounded) ratio, like Webflow writes it; data-auto-h -> height:auto in site.css
      $el.attr('height', String(+((a.height / a.width) * parseFloat($el.attr('width'))).toFixed(4)));
      $el.attr('data-auto-h', '');
    }
  }
  // any other CDN references (links to PDFs, etc.)
  for (const el of $(scope).find('[href]').toArray()) {
    const h = $(el).attr('href');
    if (h && h.match(CDN)) $(el).attr('href', (await processAsset(h)).file);
  }
}

async function clean($, scope) {
  $(scope).find('script').remove();
  // Embedly/Vimeo iframes -> click-to-play facade (no third-party JS until the user asks for it)
  $(scope).find('.w-video.w-embed').each((_, el) => {
    const $el = $(el);
    const iframe = $el.find('iframe');
    const src = iframe.attr('src') || '';
    const q = new URLSearchParams(src.split('?')[1] || '');
    const player = q.get('src') || '';
    const vimeoId = (player.match(/video\/(\d+)/) || [])[1];
    const poster = q.get('image') || '';
    $el.attr('data-video', vimeoId);
    $el.attr('data-poster-remote', poster);
    const t = (iframe.attr('title') || 'Video').trim();
    const half = t.slice(0, t.length / 2);
    $el.attr('data-title', t.length % 2 === 0 && half + half === t ? half : t);
    iframe.remove();
  });
  for (const el of $(scope).find('.w-video[data-video]').toArray()) {
    const $el = $(el);
    const remote = $el.attr('data-poster-remote');
    $el.removeAttr('data-poster-remote');
    let img = '';
    if (remote) {
      const name = `video-poster-${$el.attr('data-video')}`;
      // Embedly's poster URL is stale; ask Vimeo oEmbed for the current thumbnail.
      const o = await fetch(`https://vimeo.com/api/oembed.json?url=https://vimeo.com/${$el.attr('data-video')}&width=1280`).then((r) => r.json()).catch(() => ({}));
      const u = (o.thumbnail_url || remote).replace(/\?.*$/, '') + '.jpg';
      names.set(u, name);
      used.add(name);
      const a = await processAsset(u);
      img = `<img src="${a.file}" srcset="${Object.entries(a.variants || {}).map(([w, f]) => `${f} ${w}w`).join(', ')}" sizes="(max-width: 991px) 100vw, 800px" alt="" loading="lazy" decoding="async">`;
    }
    $el.html(`<button type="button" class="video-facade" aria-label="Play video: ${$el.attr('data-title')}">${img}</button>`);
  }
}

// Turn static nav/footer HTML into an Astro template that marks the current page.
function templatize(html) {
  html = html.replace(/ w--current/g, '').replace(/ aria-current="page"/g, '');
  html = esc(html);
  return html.replace(/<a ([^>]*?)href="(\/[^"]*)"([^>]*?)class="([^"]*)"/g,
    (_m, pre, href, mid, cls) => `<a ${pre}href="${href}"${mid}class={c("${cls}", "${href}")} aria-current={a("${href}")}`);
}
const componentHead = `---
const { path = '/' } = Astro.props;
const c = (cls: string, href: string) => (href === path ? cls + ' w--current' : cls);
const a = (href: string) => (href === path ? 'page' : undefined);
---
`;

// ---------- accessibility / performance touches (invisible) ----------
const sourceTitles = Object.fromEntries(
  fs.readdirSync(SRC).filter((f) => f.endsWith('.html')).map((f) => {
    const t = (fs.readFileSync(path.join(SRC, f), 'utf8').match(/<title>(.*?)<\/title>/) || [])[1] || '';
    return ['/' + (f === 'index.html' ? '' : f.replace(/\.html$/, '')), t];
  }),
);
sourceTitles['/'] = 'Julia Green Elementary';
sourceTitles['/enrollment-process'] = 'Enrollment Process';
const ICON_LABELS = [
  [/facebook\.com/, 'Julia Green PTO on Facebook'],
  [/instagram\.com/, 'Julia Green on Instagram'],
  [/twitter\.com|x\.com/, 'Julia Green on X (Twitter)'],
  [/masterborn\.com/, 'MasterBorn'],
];
const VAGUE = /^(read more|learn more|more|click here|here|see more|details|link|this)$/i;
function describe(href) {
  if (href.startsWith('/files/')) return `(${decodeURIComponent(href.slice(7)).replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ')} PDF)`;
  if (href.startsWith('/') && sourceTitles[href.split('#')[0]]) return `about ${sourceTitles[href.split('#')[0]]}`;
  if (/youtube\.com|youtu\.be/.test(href)) return '(video on YouTube)';
  if (/jotform\.com/.test(href)) return `(${/sponsor/.test(href) ? 'sponsorship ' : ''}form)`;
  if (/mealviewer/.test(href)) return '(lunch menu)';
  if (/e2ma\.net/.test(href)) return '(newsletter sign-up)';
  if (/find_my_bus_stop/.test(href)) return '(find my bus stop)';
  if (/juliagreen\.org\/?$/.test(href)) return '(Julia Green home page)';
  try { return `(${new URL(href).hostname.replace(/^www\./, '')})`; } catch { return null; }
}

function a11y($) {
  $('a').each((_, el) => {
    const $a = $(el);
    const href = $a.attr('href') || '';
    const text = $a.text().replace(/\s+/g, ' ').trim();
    if (!text && !$a.attr('aria-label')) {
      const alt = $a.find('img[alt]').toArray().map((i) => $(i).attr('alt')).find(Boolean);
      if (alt) return;
      let label = ICON_LABELS.find(([re]) => re.test(href))?.[1];
      if (!label && href.startsWith('mailto:')) label = `Email ${href.slice(7)}`;
      if (!label && href.startsWith('tel:')) label = `Call ${href.slice(4)}`;
      if (!label && /^https?:/.test(href) && $a.find('img').length) label = new URL(href).hostname.replace(/^www\./, '');
      if (!label && !$a.find('img').length) {
        // empty, zero-size anchors left over in the Webflow markup: hide them from assistive tech
        $a.attr('aria-hidden', 'true').attr('tabindex', '-1');
        return;
      }
      if (!label && $a.hasClass('w-nav-brand')) label = 'Julia Green Elementary home';
      if (!label && href.startsWith('/')) label = sourceTitles[href.split('#')[0]] || null;
      if (label) $a.attr('aria-label', label);
    } else if ((VAGUE.test(text) || /^https?:\/\//.test(text)) && describe(href)) {
      // keeps the visible label, gives search engines and screen readers the destination
      const target = $a.find('div,span').filter((_, e) => $(e).children().length === 0 && $(e).text().trim()).last();
      (target.length ? target : $a).append(`<span class="sr-only"> ${describe(href)}</span>`);
    }
  });
  // External links opened in a new tab: no window.opener (Webflow omitted rel)
  $('a[target="_blank"]').each((_, el) => {
    if (!$(el).attr('rel')) $(el).attr('rel', 'noopener');
  });
}

// Hero sections painted with a CSS background: preload that image (it's the LCP element).
function heroBackground($) {
  const first = $('body > section, body > div').filter((_, e) => !$(e).is('.w-nav')).first();
  for (const cls of (first.attr('class') || '').split(/\s+/).filter(Boolean)) {
    const re = new RegExp(`(?:^|[}\\s,])\\.${cls.replace(/[-]/g, '\\-')}\\s*\\{([^}]*)\\}`, 'm');
    const m = css.match(re);
    const u = m && [...m[1].matchAll(/url\(["']?(\/img\/[^"')]+)/g)].pop();
    if (u) return u[1];
  }
  return null;
}

function loadingHints($) {
  // Images in the nav and in the first section are above the fold: load them eagerly.
  $('.w-nav img').attr('loading', 'eager');
  const first = $('body > section, body > div').filter((_, e) => !$(e).is('.w-nav')).first();
  const imgs = first.find('img').not('.w-nav img');
  imgs.attr('loading', 'eager');
  // The largest hero image gets fetchpriority=high (likely LCP)
  let best = null;
  let bestScore = 0;
  imgs.each((_, el) => {
    const sc = /\s(\d+)w/.test($(el).attr('srcset') || '') ? 2 : parseInt($(el).attr('width') || '0', 10) > 200 ? 1 : 0;
    if (sc > bestScore) { best = el; bestScore = sc; }
  });
  if (best) $(best).attr('fetchpriority', 'high');
}

// ---------- pages ----------
const pages = fs.readdirSync(SRC).filter((f) => f.endsWith('.html'));
const navVariants = new Map(); // normalized html -> component name
let footerTpl = null;
const meta = {};

for (const f of pages) {
  const raw = fs.readFileSync(path.join(SRC, f), 'utf8');
  const $ = cheerio.load(raw, { decodeEntities: false });
  const slug = f === 'index.html' ? '' : f.replace(/\.html$/, '');
  const route = '/' + slug;
  await clean($, 'body');
  await rewriteImages($, 'body');
  a11y($);
  loadingHints($);
  const heroBg = heroBackground($);

  // nav
  const nav = $('.w-nav.navigation').first();
  if (nav.length) {
    const tpl = templatize($.html(nav));
    if (!navVariants.has(tpl)) navVariants.set(tpl, `Nav${String.fromCharCode(65 + navVariants.size)}`);
    nav.replaceWith(`<!--COMP:${navVariants.get(tpl)}-->`);
  }
  const footer = $('body > section.footer');
  if (footer.length) {
    footerTpl ??= templatize($.html(footer));
    footer.replaceWith('<!--COMP:Footer-->');
  }

  // <main> landmark around everything but a top-level nav and the footer (body is display:block,
  // so this changes nothing visually; margins collapse through it the same way)
  const main = $('<main></main>');
  const kids = $('body').contents().toArray();
  const inside = kids.filter((n) => !(n.type === 'comment' && /^COMP:/.test(n.data)) && !(n.type === 'tag' && n.name === 'script'));
  $(inside[0]).before(main);
  main.append(inside);

  const title = $('title').text();
  const bodyClass = $('body').attr('class') || '';
  meta[route] = { title, bodyClass, file: f };
  let body = $('body').html();
  // escape braces in content but not in our component tags
  body = esc(body).replace(/<!--COMP:(\w+)-->/g, '<$1 path={path} />');
  const comps = [...new Set(body.match(/<(Nav[A-Z]|Footer)/g) || [])].map((s) => s.slice(1));
  const out = `---
import Base from '../layouts/Base.astro';
${comps.map((c) => `import ${c} from '../components/${c}.astro';`).join('\n')}
import { pages } from '../data/seo';
const path = '${route}';
const seo = pages[path];
---
<Base path={path} title={seo.title} description={seo.description} bodyClass="${bodyClass}"${heroBg ? ` preloadImage="${heroBg}"` : ''}>
${body.trim()}
</Base>
`;
  fs.mkdirSync(path.join(ROOT, 'src/pages'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'src/pages', (slug || 'index') + '.astro'), out);
  console.log('page', route);
}

fs.mkdirSync(path.join(ROOT, 'src/components'), { recursive: true });
for (const [tpl, name] of navVariants) fs.writeFileSync(path.join(ROOT, 'src/components', name + '.astro'), componentHead + tpl + '\n');
fs.writeFileSync(path.join(ROOT, 'src/components/Footer.astro'), componentHead + footerTpl + '\n');
fs.mkdirSync(path.join(ROOT, 'src/data'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'webflow-source/pages.json'), JSON.stringify(meta, null, 2));

// video posters (self-hosted)
console.log('assets', processed.size, 'nav variants', navVariants.size);
