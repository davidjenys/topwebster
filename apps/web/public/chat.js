// TopWebster: průvodce poptávkou v chatu (ADR 0004). Vanilla JS bez závislostí, texty jen přes textContent.
// Strom otázek, shrnutí a odeslání běží v prohlížeči a fungují i bez AI. Když je AI k dispozici, doptá se
// na popis webu (nejvýš 3 otázky, POST /chat). Poptávku odešle klient ze shrnutí přes POST /public/leads;
// shrnutí mu přijde e-mailem, takže nic nepíše znovu.
(() => {
  const root = document.getElementById('bw-chat');
  if (!root) return;
  const cfg = JSON.parse(root.dataset.config);
  const T = cfg.t;
  const $ = (id) => document.getElementById(id);
  const panel = $('bw-chat-panel'), log = $('bw-chat-log'), opts = $('bw-chat-opts'), toggle = $('bw-chat-toggle');
  const powChat = window.twPow ? window.twPow(cfg.api, 'chat') : null;
  const powLead = window.twPow ? window.twPow(cfg.api, 'lead') : null;
  const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
  const money = (eur) => (window.twMoney ? window.twMoney(eur) : new Intl.NumberFormat(cfg.lang, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(eur));
  const split = (k) => T[k].split('|');

  // Kroky průvodce v pořadí. ids = hodnoty voleb (popořadě k textům chat.o.*), when = kdy se krok ptá.
  const BRANCH = ['pages', 'products', 'payments', 'booking', 'prepay', 'portal'];
  const STEPS = [
    { id: 'type', ids: ['presentation', 'company', 'eshop', 'booking', 'portal', 'other', 'ask'] },
    { id: 'pages', ids: ['s', 'm', 'l', 'unknown'], when: (a) => a.type?.v === 'presentation' || a.type?.v === 'company' },
    { id: 'products', ids: ['s', 'm', 'l', 'unknown'], when: (a) => a.type?.v === 'eshop' },
    { id: 'payments', ids: ['card', 'transfer', 'cod', 'advise'], when: (a) => a.type?.v === 'eshop' },
    { id: 'booking', text: true, when: (a) => a.type?.v === 'booking' },
    { id: 'prepay', ids: ['yes', 'no', 'unknown'], when: (a) => a.type?.v === 'booking' },
    { id: 'portal', text: true, when: (a) => a.type?.v === 'portal' },
    { id: 'langs', ids: ['1', '2', '3'] },
    { id: 'current', ids: ['yes', 'no'] },
    { id: 'currentUrl', text: true, when: (a) => a.current?.v === 'yes' },
    { id: 'assets', ids: ['both', 'domain', 'none'] },
    { id: 'deadline', ids: ['asap', 'month', 'quarter', 'none'] },
    { id: 'details', text: true, long: true },
    { id: 'ai', ai: true },
    { id: 'contact', contact: true }
  ];
  const answers = {}; // id → { v, label }
  const order = []; // pořadí zodpovězených kroků (pro Zpět)
  let contact = null;
  let notes = '';
  let chatSession = null;
  let returnToSummary = false;
  let aiStatus = null; // Promise<boolean>
  let sent = false;

  // Posun konverzace: vždy ukázat nejnovější bublinu celou (u dlouhé její začátek), shrnutí od začátku.
  // Spouští se i při změně výšky (volby pod konverzací, klávesnice na mobilu), aby otázka nezmizela z dohledu.
  let pinTop = null;
  const pin = () => requestAnimationFrame(() => {
    const last = log.lastElementChild;
    if (!last) return;
    if (pinTop && pinTop.isConnected) { log.scrollTop = pinTop.offsetTop - 8; return; }
    log.scrollTop = last.offsetHeight + 16 <= log.clientHeight ? log.scrollHeight : last.offsetTop - 8;
  });
  if (window.ResizeObserver) new ResizeObserver(pin).observe(log);
  new MutationObserver(pin).observe(opts, { childList: true });

  const say = (text, who = 'bot') => {
    const li = document.createElement('li');
    li.className = who;
    li.textContent = String(text).replace(/(^|[\s(„"])(\p{L})-(?=\p{L})/gu, '$1$2\u2060-\u2060'); // „e-shop“ se nesmí zalomit
    log.appendChild(li);
    pinTop = null;
    pin();
    return li;
  };
  const clear = () => opts.replaceChildren();
  const button = (label, onClick, cls) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (cls) b.className = cls;
    b.addEventListener('click', onClick);
    opts.appendChild(b);
    return b;
  };
  const focusFirst = () => { const el = opts.querySelector('input, textarea, button'); if (el) el.focus({ preventScroll: true }); };

  const active = () => STEPS.filter((s) => !s.when || s.when(answers));
  const nextStep = () => active().find((s) => !(s.id in answers) && !(s.contact && contact));

  function set(step, v, label) {
    answers[step.id] = { v, label };
    order.push(step.id);
    const li = say('', 'me');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'me-edit';
    b.textContent = label;
    b.setAttribute('aria-label', `${T['chat.change']}: ${label}`);
    b.title = T['chat.change'];
    b.addEventListener('click', () => rewind(step.id, li));
    li.appendChild(b);
    advance();
  }

  // Klepnutí na vlastní odpověď: vrátí průvodce k té otázce (náhrada tlačítka Zpět).
  // Po zobrazení shrnutí funguje stejně jako úprava řádku ve shrnutí.
  function rewind(id, li) {
    if (sent) return;
    if (returnToSummary) return edit(id);
    const i = order.indexOf(id);
    if (i < 0) return;
    for (const k of order.splice(i)) {
      if (k === 'contact') contact = null;
      delete answers[k];
      if (k === 'details') { delete answers.ai; notes = ''; chatSession = null; }
    }
    const q = li.previousElementSibling;
    const start = q && !q.classList.contains('me') ? q : li;
    while (log.lastElementChild && log.lastElementChild !== start) log.lastElementChild.remove();
    start.remove();
    advance();
  }

  function advance() {
    clear();
    if (answers.type?.v === 'ask') return faq();
    if (returnToSummary && !nextStep()) return summary();
    const step = nextStep();
    if (!step) return summary();
    if (step.ai) return clarify(step);
    if (step.contact) return contactForm();
    say(T[`chat.q.${step.id}`]);
    if (step.id === 'details') {
      if (!aiStatus) aiStatus = fetch(cfg.api + '/chat/status', { credentials: 'omit' }).then((r) => r.json()).then((d) => d.ai === true).catch(() => false);
      aiStatus.then((ai) => { if (ai && powChat) powChat.start(); });
    }
    if (step.text) return textInput(step);
    split(`chat.o.${step.id}`).forEach((label, i) => button(label, () => set(step, step.ids[i], label)));
    focusFirst();
  }

  function textInput(step, onSubmit) {
    const f = document.createElement('form');
    f.className = 'chat-input';
    const field = document.createElement(step.long ? 'textarea' : 'input');
    field.maxLength = step.long ? 2000 : step.id === 'currentUrl' ? 200 : 300;
    if (step.long) field.rows = 4;
    field.placeholder = T[`chat.p.${step.id}`] || T['chat.placeholder'];
    field.setAttribute('aria-label', field.placeholder);
    field.required = true;
    const send = document.createElement('button');
    send.type = 'submit';
    send.textContent = T['chat.send'];
    f.append(field, send);
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = field.value.trim();
      const min = step.id === 'details' ? 10 : 2;
      if (v.length < min) { field.setCustomValidity(T['chat.tooShort']); field.reportValidity(); return; }
      if (onSubmit) return onSubmit(v);
      set(step, v, v);
    });
    field.addEventListener('input', () => field.setCustomValidity(''));
    if (step.long) field.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) f.requestSubmit(); });
    opts.appendChild(f);
    if (onSubmit && step.skip) button(T['chat.ai.skip'], step.skip, 'ghost');
    field.focus({ preventScroll: true });
  }

  // Volitelné upřesnění popisu modelem Claude. Bez AI (nebo při chybě) se tiše pokračuje.
  async function clarify(step) {
    const finish = (n) => { notes = (n || '').trim(); answers.ai = { v: 'done', label: '' }; advance(); };
    const ai = await (aiStatus || Promise.resolve(false));
    if (!ai) return finish('');
    const wait = say(T['chat.ai.wait']);
    const context = { answers: summaryRows(false).filter((r) => r.id !== 'details').map((r) => ({ q: r.q, a: r.a })), details: answers.details.v };
    const call = async (body) => {
      const r = await fetch(cfg.api + '/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', body: JSON.stringify({ lang: cfg.lang, ...body }) });
      return r.json().catch(() => ({}));
    };
    const handle = (d) => {
      if (!d || d.mode === 'skip' || d.error) return finish('');
      if (d.sessionId) chatSession = d.sessionId;
      if (d.done) return finish(d.notes);
      say(d.reply);
      textInput({ id: 'ai', skip: () => finish(notes) }, async (msg) => {
        say(msg, 'me');
        clear();
        const typing = say('…');
        try { handle(await call({ sessionId: chatSession, message: msg })); } catch { finish(''); } finally { typing.remove(); }
      });
    };
    try {
      const proof = powChat ? await powChat.get() : undefined;
      const d = await call({ context, pow: proof });
      wait.remove();
      handle(d);
    } catch { wait.remove(); finish(''); }
  }

  function contactForm() {
    say(T['chat.q.contact']);
    if (powLead) powLead.start();
    const f = document.createElement('form');
    f.className = 'chat-contact';
    const field = (name, label, type = 'text', required = true, value = '') => {
      const l = document.createElement('label');
      l.textContent = label;
      const i = document.createElement('input');
      i.name = name; i.type = type; i.required = required; i.value = value; i.maxLength = name === 'email' ? 254 : 160;
      if (name === 'email') i.autocomplete = 'email';
      if (name === 'name') i.autocomplete = 'name';
      if (name === 'company') i.autocomplete = 'organization';
      l.appendChild(i);
      f.appendChild(l);
      return i;
    };
    const c = contact || {};
    field('name', T['lead.name'], 'text', true, c.name || '');
    field('email', T['lead.email'], 'email', true, c.email || '');
    field('company', T['lead.company'], 'text', false, c.company || '');
    const cl = document.createElement('label');
    cl.textContent = T['lead.country'];
    const sel = document.createElement('select');
    sel.name = 'country';
    for (const { c: code, n } of cfg.countries) { const o = document.createElement('option'); o.value = code; o.textContent = n; sel.appendChild(o); }
    // Země podle regionu jazyka prohlížeče (cs-CZ → CZ), jinak podle jazyka stránky.
    const region = ((navigator.languages || [navigator.language])[0] || '').split('-')[1];
    const guess = region && cfg.countries.some((x) => x.c === region.toUpperCase()) ? region.toUpperCase() : cfg.defaultCountry;
    sel.value = c.country || guess;
    cl.appendChild(sel);
    f.appendChild(cl);
    const consent = document.createElement('label');
    consent.className = 'check';
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.name = 'consent'; cb.required = true; cb.checked = Boolean(c.consent);
    const span = document.createElement('span');
    span.append(T['lead.consent'] + ' ');
    const a = document.createElement('a');
    a.href = cfg.privacyUrl; a.textContent = T['lead.privacy']; a.target = '_blank'; a.rel = 'noopener';
    span.appendChild(a);
    consent.append(cb, span);
    const go = document.createElement('button');
    go.type = 'submit';
    go.textContent = T['chat.toSummary'];
    // Souhlas a tlačítko drží spodní lišta, aby byly vidět i při otevřené klávesnici na mobilu.
    const foot = document.createElement('div');
    foot.className = 'chat-foot';
    foot.append(consent, go);
    f.appendChild(foot);
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!f.reportValidity()) return;
      const fd = new FormData(f);
      contact = { name: String(fd.get('name')).trim(), email: String(fd.get('email')).trim(), company: String(fd.get('company') || '').trim(), country: String(fd.get('country')), consent: true };
      order.push('contact');
      advance();
    });
    opts.appendChild(f);
    f.querySelector('input').focus({ preventScroll: true });
  }

  /** Orientační balíček podle odpovědí (z veřejného ceníku). */
  function estimate() {
    const t = answers.type?.v, p = answers.pages?.v;
    const pkg = t === 'presentation' ? (p === 'm' || p === 'l' ? 'firemni' : 'vizitka') : t === 'company' ? 'firemni' : ['eshop', 'booking', 'portal'].includes(t) ? 'system' : null;
    if (!pkg) return null;
    return fill(T[pkg === 'system' ? 'chat.estimateFrom' : 'chat.estimate'], { pkg: cfg.pkgNames[pkg], price: money(cfg.prices[pkg]) });
  }

  function summaryRows(withContact = true) {
    const rows = [];
    for (const s of active()) {
      if (s.ai || s.contact || !(s.id in answers)) continue;
      const a = s.id === 'current' && answers.currentUrl ? null : answers[s.id].label;
      if (s.id === 'currentUrl') rows.push({ id: 'current', q: T['chat.s.current'], a: answers.currentUrl.label });
      else if (a) rows.push({ id: s.id, q: T[`chat.s.${s.id}`], a });
    }
    if (notes) rows.push({ id: 'details', q: T['chat.s.notes'], a: notes });
    if (withContact && contact) rows.push({ id: 'contact', q: T['chat.s.contact'], a: [contact.name, contact.company, contact.email].filter(Boolean).join(', ') });
    return rows;
  }

  function edit(id) {
    if (sent) return;
    returnToSummary = true;
    const drop = (k) => { delete answers[k]; const i = order.indexOf(k); if (i >= 0) order.splice(i, 1); };
    if (id === 'type') BRANCH.forEach(drop);
    if (id === 'current') drop('currentUrl');
    if (id === 'details') { drop('ai'); notes = ''; }
    if (id === 'contact') { contact = null; drop('contact'); } else drop(id);
    clear();
    advance();
  }

  function summary() {
    returnToSummary = true;
    log.querySelectorAll('.summary .sum-row').forEach((b) => { b.disabled = true; }); // starší shrnutí už nejde upravovat
    say(T['chat.summary']);
    const li = document.createElement('li');
    li.className = 'summary';
    const dl = document.createElement('dl');
    const est = estimate();
    for (const r of summaryRows()) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sum-row';
      const dt = document.createElement('dt'); dt.textContent = r.q;
      const dd = document.createElement('dd'); dd.textContent = r.a;
      b.append(dt, dd);
      b.addEventListener('click', () => edit(r.id));
      dl.appendChild(b);
    }
    if (est) {
      const div = document.createElement('div');
      div.className = 'sum-row est';
      const dt = document.createElement('dt'); dt.textContent = T['chat.s.estimate'];
      const dd = document.createElement('dd'); dd.textContent = est;
      div.append(dt, dd);
      dl.appendChild(div);
    }
    li.appendChild(dl);
    log.appendChild(li);
    pinTop = li;
    pin();
    clear();
    button(T['chat.submit'], submit, 'primary');
    button(T['chat.restart'], restart, 'ghost');
  }

  async function submit() {
    clear();
    const status = say(T['chat.sending']);
    const rows = summaryRows(false);
    const kind = { presentation: 'presentation', company: 'presentation', eshop: 'eshop', booking: 'system', portal: 'system' }[answers.type?.v] || 'other';
    const pages = { s: 3, m: 8, l: 12 }[answers.pages?.v];
    const body = {
      channel: 'chat',
      kind,
      purpose: answers.details.v,
      pages,
      assets: answers.assets?.label,
      deadline: answers.deadline?.label,
      answers: rows.filter((r) => r.id !== 'details').map((r) => ({ q: r.q, a: r.a.slice(0, 300) })), // popis a upřesnění jdou zvlášť
      notes: notes || undefined,
      chatSession: chatSession || undefined,
      name: contact.name,
      email: contact.email,
      company: contact.company || undefined,
      country: contact.country,
      consent: true,
      lang: cfg.lang // jazyk stránky = jazyk potvrzovacího e-mailu
    };
    try {
      body.pow = powLead ? await powLead.get() : undefined;
      const res = await fetch(cfg.api + '/public/leads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', body: JSON.stringify(body) });
      status.remove();
      if (!res.ok) throw new Error('lead');
      sent = true;
      document.dispatchEvent(new CustomEvent('tw:lead', { detail: 'chat' }));
      say(fill(T['chat.sent'], { email: contact.email }));
      log.querySelectorAll('.summary .sum-row').forEach((b) => { b.disabled = true; });
    } catch {
      status.remove();
      if (powLead) powLead.reset();
      say(fill(T['chat.err'], { email: cfg.email }));
      button(T['chat.submit'], submit, 'primary');
    }
  }

  function faq() {
    say(T['chat.faq.q']);
    const answersFaq = [
      () => fill(T['faq.a1'], { vizitka: money(cfg.prices.vizitka), firemni: money(cfg.prices.firemni), system: money(cfg.prices.system) }),
      () => T['faq.a2'], () => T['faq.a3'], () => T['faq.a4']
    ];
    split('chat.faq.o').forEach((label, i) => button(label, () => {
      say(label, 'me');
      clear();
      if (i === answersFaq.length) { delete answers.type; order.splice(order.indexOf('type'), 1); return advance(); }
      say(answersFaq[i]());
      faq();
    }));
    focusFirst();
  }

  function restart() {
    for (const k of Object.keys(answers)) delete answers[k];
    order.length = 0; contact = null; notes = ''; chatSession = null; returnToSummary = false; sent = false;
    log.replaceChildren();
    say(T['chat.hello']);
    advance();
  }

  // Klávesnice na iPhonu nezmenší stránku, jen viditelnou část (visualViewport). Panel se proto drží přesně jí.
  const vv = window.visualViewport;
  const small = window.matchMedia('(max-width: 600px)');
  const fit = () => {
    const on = !!vv && !panel.hidden && small.matches && vv.scale <= 1.01; // při přiblížení prsty panel neměníme
    panel.style.height = on ? `${vv.height}px` : '';
    panel.style.top = on ? `${vv.offsetTop}px` : '';
    panel.style.bottom = on ? 'auto' : '';
    // Klávesnice je otevřená, když z okna zbývá výrazně méně, než je jeho výška.
    panel.classList.toggle('kb', on && vv.height < innerHeight * 0.8);
    if (!on) return;
    pin();
    const field = document.activeElement;
    if (opts.contains(field) && field.matches('input, textarea, select')) {
      const f = field.getBoundingClientRect(); const o = opts.getBoundingClientRect();
      if (f.bottom > o.bottom - 8) opts.scrollTop += f.bottom - o.bottom + 8;
      else if (f.top < o.top + 28) opts.scrollTop -= o.top + 28 - f.top; // i s popiskem nad polem
    }
  };
  if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); }
  small.addEventListener('change', fit);

  // Na mobilu je panel přes celou obrazovku a stránka pod ním se nesmí posouvat (třída na <html>, viz CSS).
  const show = (open) => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    document.documentElement.classList.toggle('chat-open', open);
    if (open && !log.children.length) restart();
    fit();
    if (open) pin();
  };
  toggle.addEventListener('click', () => show(panel.hidden));
  $('bw-chat-close').addEventListener('click', () => { show(false); toggle.focus(); });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) { show(false); toggle.focus(); }
  });
})();
