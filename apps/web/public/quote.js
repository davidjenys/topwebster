// Přijetí nabídky: načtení detailu, souhlas → OTP e-mailem → potvrzení kódem (ADR 0005). Vše přes textContent.
(() => {
  const box = document.getElementById('quote');
  if (!box) return;
  const api = box.dataset.api, lang = box.dataset.lang, m = JSON.parse(box.dataset.msgs);
  let token = decodeURIComponent(location.hash.slice(1));
  try { if (token) sessionStorage.setItem('bw-quote', token); else token = sessionStorage.getItem('bw-quote') || ''; } catch (e) {}
  const $ = (id) => document.getElementById(id);
  const status = $('q-status');
  const eur = new Intl.NumberFormat(lang, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const show = (text, cls) => { status.textContent = text; status.className = cls || ''; status.hidden = false; };
  const post = (path, body) => fetch(api + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(async (r) => ({ ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) }));
  const fill = (s, vars) => Object.entries(vars).reduce((a, [k, v]) => a.split('{' + k + '}').join(String(v)), s);

  // Bezpečné vykreslení Markdownu smlouvy: jen nadpisy, odrážky a odstavce, vše jako text.
  const renderContract = (md, target) => {
    target.replaceChildren();
    let ul = null;
    for (const raw of String(md || '').split('\n')) {
      const line = raw.replace(/\*\*(.+?)\*\*/g, '$1').trimEnd();
      const h = line.match(/^(#{1,4})\s+(.*)$/);
      const li = line.match(/^\s*[-*]\s+(.*)$/);
      if (li) { if (!ul) { ul = document.createElement('ul'); target.append(ul); } const e = document.createElement('li'); e.textContent = li[1]; ul.append(e); continue; }
      ul = null;
      if (!line.trim() || /^---+$/.test(line)) continue;
      const e = document.createElement(h ? 'h' + Math.min(h[1].length + 2, 6) : 'p');
      e.textContent = h ? h[2] : line;
      target.append(e);
    }
  };

  if (!token || token.length > 2048) return show(m.invalid, 'err');
  history.replaceState(null, '', location.pathname); // token pryč z adresního řádku a historie
  post('/public/quotes/view', { token }).then(({ ok, data }) => {
    if (!ok) return show(m.invalid, 'err');
    if (data.accepted) return show(m.accepted, 'ok');
    const q = data.quote || {};
    $('q-for').textContent = fill(m.for, { id: data.orderId, name: data.clientName || '' });
    const tbody = $('q-lines');
    for (const l of q.lines || []) {
      const tr = document.createElement('tr');
      for (const v of [m.names[l.name] || l.name, l.qty, eur.format(l.totalEur)]) { const td = document.createElement('td'); td.textContent = v; tr.append(td); }
      tbody.append(tr);
    }
    $('q-total').textContent = eur.format(q.totalEur);
    $('q-deposit').textContent = eur.format(q.depositEur);
    if (q.weeks) $('q-weeks').textContent = fill(m.weeks, { a: q.weeks[0], b: q.weeks[1] });
    $('q-valid').textContent = fill(m.validUntil, { date: new Intl.DateTimeFormat(lang, { dateStyle: 'long' }).format(new Date(data.expiresAt)) });
    renderContract(data.contractMarkdown, $('q-contract'));
    $('q-hash').textContent = data.contractSha256 || '';
    $('q-body').hidden = false;
    status.hidden = true;
    if (!data.acceptable) { $('q-accept').hidden = true; show(m.notAcceptable, 'err'); }
  }).catch(() => show(m.error, 'err'));

  $('q-accept').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    if (!f.reportValidity()) return;
    const r = await post('/public/quotes/accept', { token, agreeTerms: true, agreeContract: true, allowReference: f.elements.allowReference?.checked === true }).catch(() => ({ ok: false }));
    if (!r.ok) return show(r.status === 410 ? m.invalid : m.error, 'err');
    show(m.codeSent, 'ok');
    $('q-confirm').hidden = false;
    $('q-confirm').querySelector('input').focus();
  });

  $('q-confirm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = new FormData(e.currentTarget).get('code');
    const r = await post('/public/quotes/confirm', { token, code: String(code).trim() }).catch(() => ({ ok: false }));
    if (r.ok) { $('q-accept').hidden = true; $('q-confirm').hidden = true; return show(m.accepted, 'ok'); }
    show(r.status === 400 ? m.wrong : r.status === 410 ? m.invalid : m.error, 'err');
  });
})();
