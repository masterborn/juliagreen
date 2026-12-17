// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://www.juliagreen.org',
  // Same URLs as the Webflow site: /about-our-school (no trailing slash)
  trailingSlash: 'never',
  build: {
    format: 'file',
    // scripts/postbuild.mjs purges the Webflow stylesheet per page and inlines it
    inlineStylesheets: 'never',
  },
  // Webflow markup is already minified and relies on single-space text nodes (e.g. "Made with ❤ by")
  compressHTML: false,
  integrations: [sitemap()],
});
