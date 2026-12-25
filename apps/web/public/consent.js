// Měření jen se souhlasem (docs/analytics.md). Dokud návštěvník nesouhlasí, nenačte se od Googlu ani Microsoftu nic.
// Souhlas platí 12 měsíců, na odmítnutí se znovu zeptáme nejdřív po 6 měsících. Změnit jde kdykoli odkazem v patičce.
(() => {
  const bar = document.getElementById('consent');
  if (!bar) return;
  const { ga, clarity } = bar.dataset;
  const KEY = 'consent';
  const MONTH = 30 * 86400e3;
  let running = false;

  const read = () => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY));
      return v && Date.now() - v.at < (v.ok ? 12 : 6) * MONTH ? v : null;
    } catch { return null; }
  };
  const load = (src) => { const s = document.createElement('script'); s.async = true; s.src = src; document.head.appendChild(s); };

  const start = () => {
    if (running) return;
    running = true;
    if (ga) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { window.dataLayer.push(arguments); };
      window.gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
      window.gtag('js', new Date());
      window.gtag('config', ga, { allow_google_signals: false, allow_ad_personalization_signals: false });
      load('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(ga));
    }
    if (clarity) {
      window.clarity = window.clarity || function () { (window.clarity.q = window.clarity.q || []).push(arguments); };
      window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
      load('https://www.clarity.ms/tag/' + encodeURIComponent(clarity));
    }
  };
  const stop = () => {
    if (window.clarity) window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'denied' });
    const host = location.hostname;
    const domains = ['', host, '.' + host, '.' + host.split('.').slice(-2).join('.')];
    for (const c of document.cookie.split('; ')) {
      const name = c.split('=')[0];
      if (!/^(_ga|_gid|_clck|_clsk)/.test(name)) continue;
      for (const d of domains) document.cookie = `${name}=; Path=/; Max-Age=0${d ? '; Domain=' + d : ''}`;
    }
    if (running) location.reload(); // spuštěné skripty jinak zastavit nejde
  };
  const show = (on) => { bar.hidden = !on; document.documentElement.classList.toggle('consent-open', on); };

  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-consent]');
    if (!b) return;
    const ok = b.dataset.consent === 'yes';
    try { localStorage.setItem(KEY, JSON.stringify({ ok, at: Date.now() })); } catch { /* bez úložiště se zeptáme příště */ }
    show(false);
    if (ok) start(); else stop();
  });
  document.getElementById('consent-open')?.addEventListener('click', () => { show(true); bar.querySelector('button').focus(); });

  // Co nás zajímá: otevření asistenta, klik na poptávku a odeslaná poptávka. Nikdy obsah ani kontakt.
  const track = (name, params) => {
    if (!running) return;
    if (window.gtag) window.gtag('event', name, params || {});
    if (window.clarity) window.clarity('event', name);
  };
  document.addEventListener('tw:lead', (e) => track('generate_lead', { method: e.detail }));
  document.addEventListener('click', (e) => {
    if (e.target.closest('#bw-chat-toggle')) track('chat_open');
    else if (e.target.closest('a[href$="#poptavka"]')) track('quote_click');
  });

  const v = read();
  if (v) { if (v.ok) start(); } else show(true);
})();
