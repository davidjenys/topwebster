// Ověřené recenze (ADR 0007): načtení zveřejněných + formulář pro klienty. Vše přes textContent.
(() => {
  const box = document.getElementById('reviews');
  if (!box) return;
  const api = box.dataset.api, lang = box.dataset.lang, msgs = JSON.parse(box.dataset.msgs);
  const list = document.getElementById('reviews-list');
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium' });
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  const load = () => fetch(api + '/public/reviews').then((r) => (r.ok ? r.json() : [])).then((rows) => {
    if (!Array.isArray(rows) || !rows.length) return;
    document.getElementById('reviews-empty').hidden = true;
    for (const r of rows) {
      const li = el('li', 'review');
      const stars = el('p', 'stars-view', '★'.repeat(r.rating) + '☆'.repeat(5 - r.rating));
      stars.setAttribute('aria-label', r.rating + '/5');
      li.append(stars, el('p', null, r.body));
      const meta = el('p', 'muted', [r.display_name, r.published_at && date.format(new Date(r.published_at))].filter(Boolean).join(' · '));
      meta.append(' ', el('span', 'badge', msgs.verified));
      li.append(meta);
      if (r.reply) li.append(el('p', 'reply', r.reply));
      list.append(li);
    }
  }).catch(() => {});
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { io.disconnect(); load(); } }, { rootMargin: '400px' });
    io.observe(box);
  } else load();

  const f = document.getElementById('review-form');
  const status = document.getElementById('review-status');
  const pow = window.twPow ? window.twPow(api, 'review') : null;
  f.addEventListener('focusin', () => pow && pow.start(), { once: true });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!f.reportValidity()) return;
    const d = new FormData(f);
    const body = { orderCode: String(d.get('orderCode')).trim().toUpperCase(), email: String(d.get('email')).trim(), rating: Number(d.get('rating')),
      body: String(d.get('body')).trim(), displayName: String(d.get('displayName') || '').trim() || undefined, lang };
    try {
      body.pow = pow ? await pow.get() : undefined;
      const res = await fetch(api + '/public/reviews', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error();
      status.textContent = msgs.ok; status.className = 'ok'; f.reset();
    } catch { if (pow) pow.reset(); status.textContent = msgs.err; status.className = 'err'; }
  });
})();
