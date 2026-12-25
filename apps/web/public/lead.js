// Poptávkový formulář (fallback bez AI) → POST /public/leads s řešením úlohy proti robotům (pow.js).
// Číslo poptávky se na stránce neukazuje, přijde jen v potvrzovacím e-mailu. Texty přes textContent.
(() => {
  const f = document.getElementById('lead-form');
  if (!f) return;
  const status = document.getElementById('lead-status');
  const msgs = JSON.parse(f.dataset.msgs);
  const pow = window.twPow ? window.twPow(f.dataset.api, 'lead') : null;
  f.addEventListener('focusin', () => pow && pow.start(), { once: true });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!f.reportValidity()) return;
    const d = new FormData(f);
    const body = {
      kind: d.get('kind'), purpose: String(d.get('purpose') || '').trim(), name: String(d.get('name') || '').trim(),
      email: String(d.get('email') || '').trim(), company: String(d.get('company') || '').trim() || undefined,
      country: d.get('country'), consent: d.get('consent') === 'on', lang: f.dataset.lang, website: d.get('website') || undefined
    };
    const btn = f.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      if (!body.website) body.pow = pow ? await pow.get() : undefined;
      const res = await fetch(f.dataset.api + '/public/leads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error('fail');
      status.textContent = msgs.ok;
      status.className = 'ok';
      f.reset();
      document.dispatchEvent(new CustomEvent('tw:lead', { detail: 'form' }));
    } catch {
      if (pow) pow.reset();
      status.textContent = msgs.err;
      status.className = 'err';
    } finally {
      btn.disabled = false;
    }
  });
})();
