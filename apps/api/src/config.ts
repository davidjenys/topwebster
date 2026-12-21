// Kontrola konfigurace při startu: v produkci API nenaběhne s chybějícími nebo slabými tajemstvími (fail fast).
export const isProd = () => process.env.NODE_ENV === 'production';

export function checkConfig(): string[] {
  const problems: string[] = [];
  const need = (k: string, minLen = 1) => {
    const v = process.env[k];
    if (!v || v.length < minLen) problems.push(minLen > 1 ? `${k} chybí nebo je kratší než ${minLen} znaků` : `${k} chybí`);
  };
  need('DATABASE_URL');
  need('SIGNING_SECRET', 32);
  need('ADMIN_TOKEN', 32);
  for (const k of ['SIGNING_SECRET', 'ADMIN_TOKEN']) if (/change-me/i.test(process.env[k] ?? '')) problems.push(`${k} má výchozí hodnotu`);
  if (process.env.SIGNING_SECRET && process.env.SIGNING_SECRET === process.env.ADMIN_TOKEN) problems.push('SIGNING_SECRET a ADMIN_TOKEN musí být různé');
  return problems;
}

/** Volitelné integrace: chybějící = funkce vypnutá + upozornění v reportu, ne pád. */
export function missingIntegrations(): string[] {
  const groups: Record<string, string[]> = {
    'Claude (chat)': ['ANTHROPIC_API_KEY'],
    'E-mail': ['MAIL_API_KEY', 'MAIL_FROM'],
    Fakturoid: ['FAKTUROID_SLUG', 'FAKTUROID_CLIENT_ID', 'FAKTUROID_CLIENT_SECRET'],
    'Alerty majiteli': ['OWNER_EMAIL']
  };
  return Object.entries(groups).filter(([, keys]) => keys.some((k) => !process.env[k])).map(([n]) => n);
}

export const webUrl = () => (process.env.PUBLIC_WEB_URL ?? 'https://topwebster.com').replace(/\/$/, '');
export const apiUrl = () => (process.env.PUBLIC_API_URL ?? 'https://api.topwebster.com').replace(/\/$/, '');
export const brand = () => process.env.BRAND_NAME ?? 'TopWebster';
export const replyTo = () => process.env.MAIL_REPLY_TO ?? 'info@topwebster.com';
