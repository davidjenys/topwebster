// Ukázka „jeden web, tři čtenáři“: přepínání Člověk / Vyhledávač / AI (ARIA tabs). Jednou automaticky projde všechny pohledy,
// jakmile je vidět; první interakce automatiku zastaví. Bez automatiky při prefers-reduced-motion.
(() => {
  const demo = document.getElementById('demo');
  if (!demo) return;
  const tabs = [...demo.querySelectorAll('[role="tab"]')];
  const panes = tabs.map((t) => document.getElementById(t.getAttribute('aria-controls')));
  let timer = null;

  const select = (i, focus) => {
    tabs.forEach((t, j) => {
      const on = i === j;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      panes[j].hidden = !on;
    });
    if (focus) tabs[i].focus();
  };
  const stop = () => { if (timer) { clearInterval(timer); timer = null; } };

  tabs.forEach((t, i) => {
    t.addEventListener('click', () => { stop(); select(i); });
    t.addEventListener('keydown', (e) => {
      const k = { ArrowRight: 1, ArrowLeft: -1, Home: -i, End: tabs.length - 1 - i }[e.key];
      if (k === undefined) return;
      e.preventDefault(); stop();
      select((i + k + tabs.length) % tabs.length, true);
    });
  });
  demo.addEventListener('pointerenter', stop, { once: true });

  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    let i = 0;
    timer = setInterval(() => {
      i += 1;
      if (i >= tabs.length) { stop(); select(0); return; }
      select(i);
    }, 3200);
  }, { threshold: 0.6 });
  io.observe(demo);
})();
