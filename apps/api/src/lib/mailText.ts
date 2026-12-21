/**
 * Společné části e-mailů klientům v jejich jazyce (cs, sk, ostatní en).
 * Česky a slovensky oslovujeme bez jména: jméno ve 1. pádě („Dobrý den, Jan Novák“) je chyba a 5. pád
 * nejde spolehlivě vytvořit automaticky. Anglicky jméno použít jde.
 */
import { brand } from '../config.js';

export type MailLang = 'cs' | 'sk' | 'en';
export const mailLang = (l: string | null | undefined): MailLang => (l === 'cs' || l === 'sk' ? l : 'en');
const locale = (l: MailLang) => (l === 'en' ? 'en-GB' : l);

export const greeting = (l: MailLang, name?: string | null) =>
  l === 'cs' ? 'Dobrý den,' : l === 'sk' ? 'Dobrý deň,' : name ? `Hello ${name},` : 'Hello,';

export const eur = (n: number, l: MailLang) =>
  new Intl.NumberFormat(locale(l), { style: 'currency', currency: 'EUR', maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);

/** 31. 12. 2026 / 31. 12. 2026 / 31 December 2026 */
export const date = (d: string | Date, l: MailLang) =>
  new Intl.DateTimeFormat(locale(l), l === 'en' ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'numeric', year: 'numeric' }).format(new Date(d));

/** „3–6 týdnů“, „1–2 týdny“, „2–3 týždne“ – tvar podle horní meze. */
export function weeks(a: number, b: number, l: MailLang): string {
  const r = new Intl.PluralRules(locale(l)).select(b);
  const w = {
    cs: { one: 'týden', few: 'týdny', other: 'týdnů' },
    sk: { one: 'týždeň', few: 'týždne', other: 'týždňov' },
    en: { one: 'week', few: 'weeks', other: 'weeks' }
  }[l] as Record<string, string>;
  return `${a}–${b} ${w[r] ?? w.other}`;
}

/** Podpis; ai = zprávu připravil AI asistent (CLAUDE.md), auto = automatická zpráva. */
export function signature(l: MailLang, kind: 'ai' | 'auto' | 'plain' = 'plain'): string {
  const team = l === 'cs' ? `Tým ${brand()}` : l === 'sk' ? `Tím ${brand()}` : `The ${brand()} team`;
  const note = {
    ai: { cs: 'Zprávu připravil AI asistent, kontroluje ji člověk.', sk: 'Správu pripravil AI asistent, kontroluje ju človek.', en: 'Prepared by an AI assistant and reviewed by a person.' },
    auto: { cs: 'Tuto zprávu jsme poslali automaticky, každou poptávku kontroluje člověk.', sk: 'Túto správu sme poslali automaticky, každý dopyt kontroluje človek.', en: 'This message was sent automatically; every enquiry is reviewed by a person.' },
    plain: null
  }[kind];
  return note ? `${team}\n(${note[l]})` : team;
}
