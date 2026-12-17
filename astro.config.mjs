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
  compressHTML: true,
  integrations: [sitemap()],
});
