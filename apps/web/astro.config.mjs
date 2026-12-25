import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { LOCALES } from './src/i18n/locales.mjs';
import { SITE } from './src/site.mjs';
import { readdirSync } from 'node:fs';
import { keepShortHyphens } from './src/keep-hyphens.mjs';

// Do sitemap jen jazyky s hotovým překladem (nepřeložené verze jsou noindex, ADR 0003).
const translated = readdirSync(new URL('./src/i18n/strings/', import.meta.url)).map((f) => f.replace('.json', ''));

const codes = LOCALES.map((l) => l.code);

export default defineConfig({
  site: SITE.url,
  trailingSlash: 'always',
  build: { inlineStylesheets: 'never' }, // CSP bez unsafe-inline
  vite: { build: { assetsInlineLimit: 0 } }, // malé fonty nevkládat do CSS jako data:, CSP je blokuje
  i18n: {
    locales: codes,
    defaultLocale: 'en',
    routing: { prefixDefaultLocale: true, redirectToDefaultLocale: false }
  },
  integrations: [
    keepShortHyphens(),
    sitemap({
      filter: (page) => {
        const m = new URL(page).pathname.match(/^\/([a-z]{2})\//);
        return Boolean(m && translated.includes(m[1])) && !/\/nabidka\//.test(page);
      },
      i18n: { defaultLocale: 'en', locales: Object.fromEntries(LOCALES.map((l) => [l.code, l.hreflang])) }
    })
  ]
});
