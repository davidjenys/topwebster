// Transakční e-maily přes HTTP API poskytovatele (výchozí tvar = Resend). Doména ověřena SPF/DKIM (docs/domain-and-brand.md).
export async function sendMail(m: { to: string; subject: string; text: string; html?: string; replyTo?: string }): Promise<void> {
  const url = process.env.MAIL_API_URL;
  const key = process.env.MAIL_API_KEY;
  if (!url || !key) {
    console.warn('[mail] není nakonfigurováno, e-mail neodeslán:', m.subject);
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
      reply_to: m.replyTo ?? 'info@bestweby.cz'
    })
  });
  if (!res.ok) throw new Error(`mail ${res.status}`);
}
