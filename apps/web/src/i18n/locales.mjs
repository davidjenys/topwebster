// 24 úředních jazyků EU + ukrajinština (ADR 0003). flag = kód země pro SVG vlajku (vlajka ≠ jazyk, proto vždy i název).
export const LOCALES = [
  { code: 'bg', hreflang: 'bg', name: 'Български', flag: 'bg' },
  { code: 'cs', hreflang: 'cs', name: 'Čeština', flag: 'cz' },
  { code: 'da', hreflang: 'da', name: 'Dansk', flag: 'dk' },
  { code: 'de', hreflang: 'de', name: 'Deutsch', flag: 'de' },
  { code: 'el', hreflang: 'el', name: 'Ελληνικά', flag: 'gr' },
  { code: 'en', hreflang: 'en', name: 'English', flag: 'gb' },
  { code: 'es', hreflang: 'es', name: 'Español', flag: 'es' },
  { code: 'et', hreflang: 'et', name: 'Eesti', flag: 'ee' },
  { code: 'fi', hreflang: 'fi', name: 'Suomi', flag: 'fi' },
  { code: 'fr', hreflang: 'fr', name: 'Français', flag: 'fr' },
  { code: 'ga', hreflang: 'ga', name: 'Gaeilge', flag: 'ie' },
  { code: 'hr', hreflang: 'hr', name: 'Hrvatski', flag: 'hr' },
  { code: 'hu', hreflang: 'hu', name: 'Magyar', flag: 'hu' },
  { code: 'it', hreflang: 'it', name: 'Italiano', flag: 'it' },
  { code: 'lt', hreflang: 'lt', name: 'Lietuvių', flag: 'lt' },
  { code: 'lv', hreflang: 'lv', name: 'Latviešu', flag: 'lv' },
  { code: 'mt', hreflang: 'mt', name: 'Malti', flag: 'mt' },
  { code: 'nl', hreflang: 'nl', name: 'Nederlands', flag: 'nl' },
  { code: 'pl', hreflang: 'pl', name: 'Polski', flag: 'pl' },
  { code: 'pt', hreflang: 'pt', name: 'Português', flag: 'pt' },
  { code: 'ro', hreflang: 'ro', name: 'Română', flag: 'ro' },
  { code: 'sk', hreflang: 'sk', name: 'Slovenčina', flag: 'sk' },
  { code: 'sl', hreflang: 'sl', name: 'Slovenščina', flag: 'si' },
  { code: 'sv', hreflang: 'sv', name: 'Svenska', flag: 'se' },
  { code: 'uk', hreflang: 'uk', name: 'Українська', flag: 'ua' }
];
export const FALLBACK = 'en';
/** Jazyky s lidskou kontrolou překladu (OQ-15). Ostatní zobrazí štítek „Strojový překlad“ (v jazyce stránky). */
// de a pl přeložila AI (23. 12. 2026); po kontrole rodilým mluvčím je sem přidat.
export const HUMAN_REVIEWED = ['cs', 'sk', 'en'];
