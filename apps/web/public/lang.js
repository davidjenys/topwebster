// Zapamatuje volbu jazyka (nezbytná funkční cookie, ADR 0003).
document.querySelectorAll('[data-lang]').forEach(function (a) {
  a.addEventListener('click', function () {
    try { localStorage.setItem('lang', a.dataset.lang); } catch (e) {}
    document.cookie = 'lang=' + a.dataset.lang + '; Path=/; Max-Age=31536000; SameSite=Lax; Secure';
  });
});
