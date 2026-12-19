// TopWebster chat widget (vanilla, bez závislostí). Všechny texty se vkládají přes textContent, nikdy jako HTML.
(() => {
  const root = document.getElementById('bw-chat');
  if (!root) return;
  const cfg = JSON.parse(root.dataset.config);
  const pow = window.twPow ? window.twPow(cfg.api, 'chat') : null; // úloha proti robotům při založení konverzace
  const $ = (id) => document.getElementById(id);
  const panel = $('bw-chat-panel'), log = $('bw-chat-log'), opts = $('bw-chat-opts'), form = $('bw-chat-form'), input = $('bw-chat-input'), toggle = $('bw-chat-toggle');
  const quick = [];
  let sessionId;
  let started = false;
  let busy = false;

  const say = (text, who = 'bot') => {
    const li = document.createElement('li');
    li.className = who;
    li.textContent = text;
    log.appendChild(li);
    log.scrollTop = log.scrollHeight;
    return li;
  };

  const fallback = () => {
    say(cfg.fallback);
    form.hidden = true;
    const lead = document.getElementById('poptavka');
    if (lead) lead.scrollIntoView({ behavior: 'smooth' });
  };

  const showOptions = () => {
    opts.replaceChildren();
    const step = quick.length;
    if (step >= cfg.q.length) { say(cfg.next); form.hidden = false; input.focus(); return; }
    for (const label of cfg.q[step]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', () => { quick.push(label); say(label, 'me'); showOptions(); });
      opts.appendChild(b);
    }
  };

  toggle.addEventListener('click', () => {
    const open = panel.hidden;
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open && !sessionId && pow) pow.start();
    if (open && !started) {
      started = true;
      say(cfg.hello);
      showOptions();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) { panel.hidden = true; toggle.setAttribute('aria-expanded', 'false'); toggle.focus(); }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = input.value.trim();
    if (!message || busy) return;
    busy = true;
    input.value = '';
    say(message, 'me');
    const typing = say('…');
    try {
      const proof = !sessionId && pow ? await pow.get() : undefined;
      const res = await fetch(cfg.api + '/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, lang: cfg.lang, message, quick: sessionId ? undefined : quick, pow: proof })
      });
      const data = await res.json().catch(() => ({}));
      typing.remove();
      if (data.mode === 'form' || !res.ok) return fallback();
      sessionId = data.sessionId;
      if (data.reply) say(data.reply);
      if (data.done) form.hidden = true;
    } catch {
      typing.remove();
      fallback();
    } finally {
      busy = false;
    }
  });
})();
