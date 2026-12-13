import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { LOCALES } from './src/i18n/locales.mjs';

const codes = LOCALES.map((l) => l.code);

export default defineConfig({
  site: 'https://bestweby.cz',
  trailingSlash: 'always',
  build: { inlineStylesheets: 'never' }, // CSP bez unsafe-inline
  i18n: {
    locales: codes,
    defaultLocale: 'en',
    routing: { prefixDefaultLocale: true, redirectToDefaultLocale: false }
  },
  integrations: [
    sitemap({
      i18n: { defaultLocale: 'en', locales: Object.fromEntries(LOCALES.map((l) => [l.code, l.hreflang])) }
    })
  ]
});
