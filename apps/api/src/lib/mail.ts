import { replyTo } from '../config.js';

// Transakční e-maily přes HTTP API poskytovatele (výchozí tvar = Resend). Doména ověřena SPF/DKIM (docs/domain-and-brand.md).
// V testech se zprávy jen ukládají do outboxu.
export const outbox: { to: string; subject: string; text: string }[] = [];

export async function sendMail(m: { to: string; subject: string; text: string; html?: string; replyTo?: string }): Promise<void> {
  if (/[\r\n]/.test(m.subject) || /[\r\n,;]/.test(m.to)) throw new Error('mail: neplatná hlavička');
  if (process.env.NODE_ENV === 'test') {
    outbox.push({ to: m.to, subject: m.subject, text: m.text });
    return;
  }
  const url = process.env.MAIL_API_URL ?? 'https://api.resend.com/emails';
  const key = process.env.MAIL_API_KEY;
  if (!key || !process.env.MAIL_FROM) {
    console.warn('[mail] není nakonfigurováno, e-mail neodeslán');
    return;
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.MAIL_FROM,
      to: [m.to],
      subject: m.subject,
      text: m.text,
      html: m.html,
      reply_to: m.replyTo ?? replyTo()
    }),
    signal: AbortSignal.timeout(10_000)
  });
  if (!res.ok) throw new Error(`mail ${res.status}`);
}
