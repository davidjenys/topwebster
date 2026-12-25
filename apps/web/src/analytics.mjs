// Měření návštěvnosti (docs/analytics.md). ID nejsou tajná. Prázdné = nástroj je vypnutý: žádná lišta, žádný skript
// a právní texty říkají, že neměříme. Přepsat jde při sestavení (testy): PUBLIC_GA_ID, PUBLIC_CLARITY_ID.
const env = (k) => (typeof process !== 'undefined' && process.env[k]) || '';
export const ANALYTICS = {
  ga: env('PUBLIC_GA_ID') || '',           // Google Analytics 4, tvar G-XXXXXXXXXX
  clarity: env('PUBLIC_CLARITY_ID') || ''  // Microsoft Clarity, ID projektu
};
export const analyticsOn = Boolean(ANALYTICS.ga || ANALYTICS.clarity);
/** V právních textech nechá jen úsek, který odpovídá skutečnosti: [[měření]] … [[/měření]] a [[bez měření]] … [[/bez měření]]. */
export const legalText = (md) => md
  .replace(/\[\[měření\]\]\n([\s\S]*?)\[\[\/měření\]\]\n/g, analyticsOn ? '$1' : '')
  .replace(/\[\[bez měření\]\]\n([\s\S]*?)\[\[\/bez měření\]\]\n/g, analyticsOn ? '' : '$1');
