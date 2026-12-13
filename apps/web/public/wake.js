// Probudí free Render API hned při načtení stránky, aby chat a formuláře odpovídaly bez čekání (ADR 0002).
// no-cors: odpověď nepotřebujeme, jen probuzení; nevzniká chyba v konzoli.
(function () {
  var api = document.documentElement.dataset.api;
  if (!api) return;
  try { fetch(api + '/health', { mode: 'no-cors', keepalive: true }).catch(function () {}); } catch (e) {}
})();
