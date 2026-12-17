# Julia Green website

Source of [juliagreen.org](https://www.juliagreen.org): the Julia Green Elementary PTO website.
It is a 1:1 rebuild of the former Webflow site as a static [Astro](https://astro.build) site:
same markup, same styles, same URLs, with no Webflow runtime and every asset self-hosted.

## Run it

```bash
npm install
npm run dev        # http://localhost:4321
npm run build      # static site in dist/
npm run preview    # serve dist/
```

Node 20+.

## How it is put together

| Path | What |
| --- | --- |
| `src/pages/*.astro` | One file per page. Content is the original Webflow markup, so the Webflow class names still apply. Edit text here. |
| `src/components/NavA.astro`, `NavB.astro` | The two navigation variants the Webflow site used (dark text on light heroes, light text on photo heroes). |
| `src/components/Footer.astro` | Footer, shared by every page. |
| `src/layouts/Base.astro` | `<head>`: SEO tags, Open Graph, JSON-LD, font preload, Google Analytics. |
| `src/data/seo.ts` | Title and meta description for every page. Add an entry when you add a page. |
| `src/styles/webflow.css` | The Webflow stylesheet, with asset URLs pointing at `public/`. |
| `src/styles/site.css` | Self-hosted font, accordion and video-facade styles. |
| `src/scripts/site.ts` | All interactivity (~4 KB): mobile menu, dropdowns, tabs, FAQ accordion, slider, video play. Replaces jQuery + webflow.js. |
| `public/img`, `public/files` | Images (WebP, in the same responsive widths Webflow used) and PDFs. |
| `scripts/postbuild.mjs` | Purges the Webflow stylesheet per page and inlines it into the HTML. |
| `scripts/import-webflow.mjs` | The one-off importer that produced the pages from the Webflow site (kept for reference). |
| `scripts/verify/compare.mjs` | Pixel and geometry comparison against the live Webflow site. |

### Adding a PDF or image

Put it in `public/files/` or `public/img/` and link it as `/files/name.pdf`.
Use WebP for photos (`npx sharp-cli` or any image tool).

## Analytics and Search Console

Copy `.env.example` to `.env` (and set the same variables in Cloudflare Pages):

- `PUBLIC_GA_ID`: GA4 measurement ID (`G-XXXXXXX`). GA loads on the visitor's first
  interaction or once the page is idle, so it does not affect PageSpeed.
- `PUBLIC_GSC_VERIFICATION`: only needed if you verify Search Console with an HTML tag.
  DNS verification (a TXT record in Cloudflare) is simpler and covers every subdomain.

`sitemap-index.xml` is generated at build; `robots.txt` points to it. Submit the sitemap
in Search Console after the domain is switched.

## Deploy (Cloudflare Pages)

- Build command `npm run build`, output directory `dist`, Node 20+.
- `public/_headers` sets long cache lifetimes for hashed assets and images.
- URLs match Webflow exactly (`/about-our-school`, no trailing slash), so no redirects are needed.

There are no forms on the site, so no server code is needed. If one is added later,
a Cloudflare Pages Function in `functions/` is the place for it.
