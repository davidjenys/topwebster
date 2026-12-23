// Ceny v místní měně: měna podle jazyka prohlížeče (bez přepínače, rozhodnutí 23. 12. 2026), kurz ECB,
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
  // Přilepené záhlaví srovnávací tabulky: dokud je přilepené, nemá zaoblené rohy (jinak by v rozích prosvítal text pod ním).
  // Skript běží hned za úvodem, kdy tabulka ještě není v DOM – nastavíme to až po načtení stránky.
  var setupStuck = function () {
  var cmp = doc.querySelector('.compare');
  if (cmp && top) {
    var queued = false;
    var check = function () {
      queued = false;
      var r = cmp.getBoundingClientRect();
      cmp.classList.toggle('stuck', r.top < top.offsetHeight && r.bottom > top.offsetHeight + 80);
    };
    var onScroll = function () { if (!queued) { queued = true; root.requestAnimationFrame(check); } };
    root.addEventListener('scroll', onScroll, { passive: true });
    root.addEventListener('resize', onScroll, { passive: true });
    check();
  }
  };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', setupStuck); else setupStuck();
  var dataEl = doc.getElementById('fx-data');
  if (!dataEl) return;
  var cfg;
  try { cfg = JSON.parse(dataEl.textContent); } catch (e) { return; }
  var lang = doc.documentElement.lang || 'en';
  var fx = { date: cfg.date, rates: cfg.rates };
  // Měna se volí jen podle jazyka prohlížeče; ruční přepínání bylo zrušeno (šlo by jím „optimalizovat“ cenu).
  function valid(c) { return c === 'EUR' || !!fx.rates[c]; }
  var current = detect(root.navigator.languages || [root.navigator.language], fx.rates);
  try { root.localStorage.removeItem('tw-currency'); } catch (e) { /* úložiště nedostupné */ }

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
  }

  function init() { render(); }

  /** Pro chat a další skripty: částku v eurech vrátí v měně, kterou návštěvník vidí. */
  root.twMoney = function (v, isApprox) { return current === 'EUR' ? fmt(v, 'EUR') : fmt((isApprox ? approx : charm)(v * fx.rates[current]), current); };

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
