// Neviditelná ochrana formulářů proti robotům (proof-of-work, protějšek apps/api/src/lib/pow.ts).
// Úloha se začne počítat při prvním kliknutí do formuláře; při odeslání bývá hotová.
// Bez cookies a bez třetích stran. Použití: const p = twPow(api, 'lead'); p.start(); … body.pow = await p.get();
(function (root) {
  'use strict';
  if (root.twPow) return; // skript může být na stránce víckrát (formulář, chat, recenze)
  var MIN_AGE_MS = 2100;      // server odmítne řešení starší úlohy méně než 2 s (časová past)
  var MAX_AGE_MS = 8 * 60000; // úloha platí 10 min, raději vezmeme čerstvou

  function hexToBytes(h) {
    var a = new Uint8Array(h.length / 2);
    for (var i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16);
    return a;
  }
  function equal(buf, target) {
    var v = new Uint8Array(buf);
    for (var i = 0; i < target.length; i++) if (v[i] !== target[i]) return false;
    return true;
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  async function solve(ch) {
    var enc = new TextEncoder();
    var target = hexToBytes(ch.challenge);
    var BATCH = 500;
    for (var start = 0; start <= ch.maxnumber; start += BATCH) {
      var jobs = [];
      for (var n = start; n < Math.min(start + BATCH, ch.maxnumber + 1); n++) jobs.push(root.crypto.subtle.digest('SHA-256', enc.encode(ch.salt + n)));
      var res = await Promise.all(jobs);
      for (var j = 0; j < res.length; j++) if (equal(res[j], target)) return start + j;
    }
    throw new Error('pow_unsolved');
  }

  root.twPow = function (api, scope) {
    var task = null;
    var fetchedAt = 0;
    function run() {
      fetchedAt = Date.now();
      return fetch(api + '/public/challenge?scope=' + scope, { credentials: 'omit' })
        .then(function (r) { if (!r.ok) throw new Error('pow_challenge'); return r.json(); })
        .then(function (ch) {
          return solve(ch).then(function (number) {
            return { algorithm: ch.algorithm, challenge: ch.challenge, salt: ch.salt, signature: ch.signature, number: number };
          });
        });
    }
    return {
      start: function () { if (!task || Date.now() - fetchedAt > MAX_AGE_MS) { task = run(); task.catch(function () { task = null; }); } },
      get: async function () {
        this.start();
        var sol = await task;
        var wait = MIN_AGE_MS - (Date.now() - fetchedAt);
        if (wait > 0) await sleep(wait);
        task = null; // každé řešení jde použít jen jednou
        return sol;
      },
      reset: function () { task = null; }
    };
  };
})(window);
