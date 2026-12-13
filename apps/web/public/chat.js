// BestWeby chat widget (vanilla, bez závislostí). Všechny texty se vkládají přes textContent, nikdy jako HTML.
(() => {
  const root = document.getElementById('bw-chat');
  if (!root) return;
  const cfg = JSON.parse(root.dataset.config);
  const panel = document.getElementById('bw-chat-panel');
  const log = document.getElementById('bw-chat-log');
  const opts = document.getElementById('bw-chat-opts');
  const form = document.getElementById('bw-chat-form');
  const input = document.getElementById('bw-chat-input');
  const toggle = document.getElementById('bw-chat-toggle');
  const quick = [];
  let sessionId;
  let started = false;

  const say = (text, who = 'bot') => {
    const li = document.createElement('li');
    li.className = who;
    li.textContent = text;
    log.appendChild(li);
    log.scrollTop = log.scrollHeight;
  };

  const showOptions = () => {
    opts.replaceChildren();
    const step = quick.length;
    if (step >= cfg.q.length) { form.hidden = false; input.focus(); return; }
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
    if (open && !started) {
      started = true;
      form.hidden = true;
      say(cfg.hello);
      showOptions();
      fetch(cfg.api + '/health', { mode: 'cors' }).catch(() => {}); // probudit free API (ADR 0002)
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = input.value.trim();
    if (!message) return;
    input.value = '';
    say(message, 'me');
    try {
      const res = await fetch(cfg.api + '/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, lang: cfg.lang, message, quick: sessionId ? undefined : quick })
      });
      const data = await res.json();
      if (data.mode === 'form' || !res.ok) { say(cfg.fallback); return; }
      sessionId = data.sessionId;
      say(data.reply);
    } catch {
      say(cfg.fallback);
    }
  });
})();
