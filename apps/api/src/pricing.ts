// Zdroj pravdy pro ceny. Chatbot ani agenti si ceny nevymýšlejí, berou je odsud (ADR 0004, OQ-05).
export type PackageId = 'vizitka' | 'firemni' | 'system';

export const PACKAGES: Record<PackageId, { name: string; priceEur: number; weeks: [number, number]; pages: number; langs: number }> = {
  vizitka: { name: 'Vizitka', priceEur: 590, weeks: [1, 2], pages: 3, langs: 1 },
  firemni: { name: 'Firemní web', priceEur: 990, weeks: [2, 3], pages: 8, langs: 2 },
  system: { name: 'Webový systém', priceEur: 1490, weeks: [3, 6], pages: 10, langs: 2 }
};

export const EXTRAS = {
  extraLanguage: 90,
  extraPage: 60,
  maintenanceMonthly: 29,
  rushSurchargePct: 20 // termín kratší než dolní hranice balíčku
} as const;

export interface QuoteInput {
  pkg: PackageId;
  pages: number;
  langs: number;
  rush: boolean;
  extras?: { name: string; priceEur: number }[]; // jen se schválením G1
}

export interface QuoteLine { name: string; qty: number; unitEur: number; totalEur: number }

export function quote(input: QuoteInput): { lines: QuoteLine[]; totalEur: number; depositEur: number; weeks: [number, number]; standard: boolean } {
  const p = PACKAGES[input.pkg];
  const lines: QuoteLine[] = [{ name: p.name, qty: 1, unitEur: p.priceEur, totalEur: p.priceEur }];
  const extraPages = Math.max(0, input.pages - p.pages);
  const extraLangs = Math.max(0, input.langs - p.langs);
  if (extraPages) lines.push({ name: 'Stránka navíc', qty: extraPages, unitEur: EXTRAS.extraPage, totalEur: extraPages * EXTRAS.extraPage });
  if (extraLangs) lines.push({ name: 'Jazyková verze navíc', qty: extraLangs, unitEur: EXTRAS.extraLanguage, totalEur: extraLangs * EXTRAS.extraLanguage });
  for (const e of input.extras ?? []) lines.push({ name: e.name, qty: 1, unitEur: e.priceEur, totalEur: e.priceEur });
  let total = lines.reduce((s, l) => s + l.totalEur, 0);
  if (input.rush) {
    const surcharge = Math.round((total * EXTRAS.rushSurchargePct) / 100);
    lines.push({ name: 'Expresní termín', qty: 1, unitEur: surcharge, totalEur: surcharge });
    total += surcharge;
  }
  const standard = !input.rush && !(input.extras && input.extras.length) && extraPages <= 2 && extraLangs <= 1;
  return { lines, totalEur: total, depositEur: Math.round(total / 2), weeks: p.weeks, standard };
}

/** Pravidla auto-schválení brány G1 (ADR 0008, OQ-08). */
export function autoApproveG1(q: ReturnType<typeof quote>, country: string): boolean {
  return q.standard && ['CZ', 'SK'].includes(country.toUpperCase());
}
