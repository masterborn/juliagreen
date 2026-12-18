// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://www.juliagreen.org',
  // Clean URLs: /about-our-school (no trailing slash)
  trailingSlash: 'never',
  build: {
    format: 'file',
    // scripts/postbuild.mjs purges the base stylesheet per page and inlines it
    inlineStylesheets: 'never',
  },
  // The markup is already compact and relies on single-space text nodes (e.g. "Made with ❤ by")
  compressHTML: false,
  integrations: [sitemap({ filter: (page) => !page.includes('/404') })],
});
