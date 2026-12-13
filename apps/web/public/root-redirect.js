// Kořen „/“: uložená volba → jazyk prohlížeče → angličtina (ADR 0003).
(function () {
  var SUP = ['bg','cs','da','de','el','en','es','et','fi','fr','ga','hr','hu','it','lt','lv','mt','nl','pl','pt','ro','sk','sl','sv','uk'];
  var pick = null;
  try { pick = localStorage.getItem('lang'); } catch (e) {}
  if (!pick || SUP.indexOf(pick) < 0) {
    var list = navigator.languages || [navigator.language || 'en'];
    for (var i = 0; i < list.length && !pick; i++) {
      var c = String(list[i]).slice(0, 2).toLowerCase();
      if (SUP.indexOf(c) >= 0) pick = c;
    }
  }
  location.replace('/' + (pick || 'en') + '/');
})();
