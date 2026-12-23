import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { PACKAGES, type PackageId } from '../pricing.js';

// Smlouvu skládá API ze šablony docs/legal/smlouva-o-dilo.md (revize advokátem). Agent mění jen data, nikdy právní text.
// LEGAL_DIR jen pro testy (vyplněná kopie šablon).
const LEGAL = process.env.LEGAL_DIR ? pathToFileURL(process.env.LEGAL_DIR.replace(/\/?$/, '/')) : new URL('../../../../docs/legal/', import.meta.url);
const read = (f: string) => readFileSync(new URL(f, LEGAL), 'utf8');

export interface ContractData {
  orderId: string;
  client: { name: string; email: string; company?: string | null; ico?: string | null; country: string; billing: { street?: string; city?: string; zip?: string } };
  pkg: PackageId;
  languages: string[];
  weeks: [number, number];
  deadline?: string | null;
  totalEur: number;
  reverseCharge: boolean;
  specialTerms?: string;
}

const clean = (s: string) => s.replace(/[{}\r]/g, '').replace(/\n+/g, ' ').trim();

export function renderContract(d: ContractData): string {
  const tpl = read('smlouva-o-dilo.md');
  const termsVersion = read('vop.md').match(/Účinné od (\d{1,2}\.\s?\d{1,2}\.\s?\d{4})/)?.[1]?.trim() ?? '[DOPLNIT datum VOP]';
  const b = d.client.billing ?? {};
  const address = [b.street, [b.zip, b.city].filter(Boolean).join(' '), d.client.country].filter((x): x is string => Boolean(x)).map(clean).join(', ');
  const fmtDate = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('cs-CZ', { timeZone: 'UTC' });
  const vars: Record<string, string> = {
    'order.id': d.orderId,
    'client.name': clean(d.client.name),
    'client.company': clean(d.client.company ?? ''),
    'client.ico': clean(d.client.ico ?? ''),
    'client.address': address,
    'client.email': clean(d.client.email),
    'order.packageName': PACKAGES[d.pkg].name,
    'order.languages': d.languages.length ? d.languages.map((l) => l.toUpperCase()).join(', ') : 'CS',
    'order.weeks': `${d.weeks[0]}–${d.weeks[1]}`,
    'order.deadline': d.deadline ? fmtDate(d.deadline) : 'v termínu dle čl. 2 věty první',
    'order.price': d.totalEur.toLocaleString('cs-CZ'),
    'order.currency': 'EUR',
    'order.vatNote': d.reverseCharge ? 'daň odvede zákazník, reverse charge' : 'zhotovitel není plátcem DPH',
    'order.specialTerms': d.specialTerms?.trim() ? d.specialTerms.trim().replace(/[{}]/g, '') : 'Žádná zvláštní ujednání.',
    'terms.version': termsVersion,
    'contract.acceptedAt': 'potvrzení (čas je uložen v záznamu o uzavření smlouvy)',
    'contract.sha256': 'uveden na stránce nabídky a v potvrzení o uzavření'
  };
  let out = tpl.replace(/\{\{#client\.company\}\}([\s\S]*?)\{\{\/client\.company\}\}/g, (_, inner) => (d.client.company ? inner : ''));
  out = out.replace(/\{\{([\w.]+)\}\}/g, (m, k) => vars[k] ?? m);
  const left = out.match(/\{\{[^}]+\}\}/g);
  if (left) throw new Error(`contract_unfilled ${left.join(', ')}`);
  return out;
}
