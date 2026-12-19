// Ceny v místní měně: měna podle jazyka prohlížeče (nebo volby návštěvníka), kurz ECB,
// cenové zaokrouhlení jako u eurových cen (590, 990, 1 490 → 14 990 Kč, 24 990 Kč, 36 990 Kč).
// Bez JavaScriptu zůstávají ceny v eurech. Kurzy z buildu se hned použijí, čerstvé se doptají z API.
(function (root) {
  'use strict';

  /** Zaokrouhlí nahoru na „pěkný“ řád a odečte jednotku nižšího řádu: 14 455 → 14 990, 215 763 → 219 900. */
  function charm(x) {
    if (!(x > 0)) return 0;
    var steps = [[100, 10, 1], [10000, 100, 10], [100000, 1000, 10], [1000000, 10000, 100], [Infinity, 100000, 1000]];
    for (var i = 0; i < steps.length; i++) {
      if (x < steps[i][0]) return Math.ceil(x / steps[i][1]) * steps[i][1] - steps[i][2];
    }
  }

  var LANG_COUNTRY = { cs: 'CZ', sk: 'SK', pl: 'PL', hu: 'HU', ro: 'RO', bg: 'BG', sv: 'SE', da: 'DK', nb: 'NO', nn: 'NO', no: 'NO', is: 'IS', ja: 'JP', tr: 'TR' };
  var COUNTRY_CUR = { CZ: 'CZK', PL: 'PLN', HU: 'HUF', RO: 'RON', SE: 'SEK', DK: 'DKK', NO: 'NOK', IS: 'ISK', CH: 'CHF', LI: 'CHF', GB: 'GBP', US: 'USD', CA: 'CAD', AU: 'AUD', NZ: 'NZD', JP: 'JPY', TR: 'TRY' };

  /** Přibližná částka („kolem 1 000 €“): obyčejné zaokrouhlení na dvě platné číslice, 24 500 → 25 000. */
  function approx(x) {
    if (!(x > 0)) return 0;
    var step = Math.pow(10, Math.max(0, Math.floor(Math.log10(x)) - 1));
    return Math.round(x / step) * step;
  }

  /** Měna podle prvního jazyka prohlížeče: region (en-GB → GBP), jinak výchozí země jazyka (cs → CZK), jinak EUR. */
  function detect(languages, rates) {
    var tag = String((languages && languages[0]) || '');
    var parts = tag.split(/[-_]/);
    var region = null;
    for (var i = 1; i < parts.length; i++) if (/^[a-zA-Z]{2}$/.test(parts[i])) { region = parts[i].toUpperCase(); break; }
    var country = region || LANG_COUNTRY[parts[0].toLowerCase()];
    var cur = (country && COUNTRY_CUR[country]) || 'EUR';
    return cur === 'EUR' || (rates && rates[cur]) ? cur : 'EUR';
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { charm: charm, approx: approx, detect: detect }; return; }

  var doc = root.document;
  // Lepivé záhlaví srovnávací tabulky začíná pod lepivou hlavičkou webu (její výška se liší podle šířky).
  var top = doc.querySelector('.top');
  if (top) {
    var setTop = function () { doc.documentElement.style.setProperty('--top-h', top.offsetHeight + 'px'); };
    setTop();
    root.addEventListener('resize', setTop, { passive: true });
  }
  var dataEl = doc.getElementById('fx-data');
  if (!dataEl) return;
  var cfg;
  try { cfg = JSON.parse(dataEl.textContent); } catch (e) { return; }
  var lang = doc.documentElement.lang || 'en';
  var fx = { date: cfg.date, rates: cfg.rates };
  var KEY = 'tw-currency';
  var stored = null;
  try { stored = root.localStorage.getItem(KEY); } catch (e) { /* úložiště nedostupné */ }

  var select = null;
  var note = null;
  var dateEl = null;

  function valid(c) { return c === 'EUR' || !!fx.rates[c]; }
  var current = stored && valid(stored) ? stored : detect(root.navigator.languages || [root.navigator.language], fx.rates);

  function fmt(amount, cur) {
    return new Intl.NumberFormat(lang, { style: 'currency', currency: cur, maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(amount);
  }

  function render() {
    var eur = current === 'EUR';
    var els = doc.querySelectorAll('[data-eur]');
    for (var i = 0; i < els.length; i++) {
      var v = Number(els[i].getAttribute('data-eur'));
      var round = els[i].hasAttribute('data-eur-approx') ? approx : charm;
      els[i].textContent = eur ? fmt(v, 'EUR') : fmt(round(v * fx.rates[current]), current);
    }
    var refs = doc.querySelectorAll('[data-eur-ref]');
    for (var j = 0; j < refs.length; j++) refs[j].hidden = eur;
    if (note) note.hidden = eur;
    if (dateEl) dateEl.textContent = new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }).format(new Date(fx.date + 'T12:00:00Z'));
    if (select) select.value = current;
  }

  function init() {
    select = doc.getElementById('fx-currency');
    note = doc.getElementById('fx-note');
    dateEl = doc.getElementById('fx-date');
    if (select) {
      var list = ['EUR', 'CZK', 'PLN', 'HUF', 'RON', 'SEK', 'DKK', 'NOK', 'CHF', 'GBP', 'USD'];
      if (list.indexOf(current) < 0) list.push(current);
      for (var k = 0; k < list.length; k++) {
        if (!valid(list[k])) continue;
        var o = doc.createElement('option');
        o.value = list[k];
        o.textContent = list[k];
        select.appendChild(o);
      }
      select.addEventListener('change', function () {
        current = select.value;
        try { root.localStorage.setItem(KEY, current); } catch (e) { /* bez uložení */ }
        render();
      });
      var box = select.closest('[hidden]');
      if (box) box.hidden = false;
    }
    render();
  }

  // Skript je vložený synchronně hned za úvodní větou s cenou: ta se přepíše dřív, než se poprvé vykreslí (bez poskočení).
  render();
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();

  // Čerstvé kurzy z API (ECB se aktualizuje jednou denně); při chybě zůstanou kurzy z buildu.
  if (cfg.api && root.fetch) {
    root.fetch(cfg.api + '/public/fx', { credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && d.rates && d.date && d.date > fx.date) { fx = d; if (!valid(current)) current = 'EUR'; render(); }
      })
      .catch(function () { /* offline nebo API spí */ });
  }
})(typeof window !== 'undefined' ? window : globalThis);
