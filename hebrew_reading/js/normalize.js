/* Transliteration comparison: normalisation, scoring and error type. */
(function () {
  'use strict';

  var VOWELS = 'aeiou';

  function norm(s) {
    s = String(s || '').toLowerCase();
    s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    s = s.replace(/[^a-z ]+/g, ' ');
    s = s.replace(/\s+/g, ' ').trim();
    s = s
      .replace(/kh/g, 'ch')
      .replace(/ts/g, 'tz')
      .replace(/th/g, 't')
      .replace(/ph/g, 'f')
      .replace(/q/g, 'k')
      .replace(/w/g, 'v')
      .replace(/ee/g, 'i')
      .replace(/oo/g, 'u')
      .replace(/ey/g, 'ei')
      .replace(/ay/g, 'ai')
      .replace(/oy/g, 'oi');
    s = s.replace(/(.)\1+/g, '$1');
    s = s.replace(/([aeiou])h\b/g, '$1');
    return s;
  }

  // Damerau-Levenshtein distance, so one swapped pair of letters costs 1.
  function lev(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    var prev2 = new Array(b.length + 1);
    var prev = new Array(b.length + 1);
    var cur = new Array(b.length + 1);
    var i, j;
    for (j = 0; j <= b.length; j++) {
      prev[j] = j;
      prev2[j] = j;
    }
    for (i = 1; i <= a.length; i++) {
      cur[0] = i;
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(
          prev[j] + 1,
          cur[j - 1] + 1,
          prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1)
        );
        if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) {
          cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
        }
      }
      var t = prev2;
      prev2 = prev;
      prev = cur;
      cur = t;
    }
    return prev[b.length];
  }

  function limit(len) {
    if (len <= 3) return 0;
    if (len <= 6) return 1;
    return 2;
  }

  function isOneEdit(a, b) {
    if (Math.abs(a.length - b.length) !== 1) return false;
    var long = a.length > b.length ? a : b;
    var short = a.length > b.length ? b : a;
    var i = 0;
    var j = 0;
    var skipped = false;
    while (i < long.length && j < short.length) {
      if (long.charAt(i) === short.charAt(j)) {
        i++;
        j++;
      } else if (skipped) {
        return false;
      } else {
        skipped = true;
        i++;
      }
    }
    return true;
  }

  function classify(ref, ans) {
    if (ref === ans) return '';
    if (ref.length === ans.length) {
      var sorted = function (s) { return s.split('').sort().join(''); };
      if (sorted(ref) === sorted(ans)) return 'typo';
      var diffs = [];
      for (var i = 0; i < ref.length; i++) {
        if (ref.charAt(i) !== ans.charAt(i)) diffs.push([ref.charAt(i), ans.charAt(i)]);
      }
      if (diffs.length === 1) {
        var pair = diffs[0];
        if (VOWELS.indexOf(pair[0]) !== -1 && VOWELS.indexOf(pair[1]) !== -1) return 'vowel';
        return 'consonant';
      }
      return 'word';
    }
    if (isOneEdit(ref, ans)) return 'typo';
    return 'word';
  }

  function worst(list) {
    var order = ['word', 'consonant', 'vowel', 'typo'];
    for (var i = 0; i < order.length; i++) {
      if (list.indexOf(order[i]) !== -1) return order[i];
    }
    return '';
  }

  function diffPair(ref, ans) {
    var n = Math.min(ref.length, ans.length);
    var refOut = [];
    var ansOut = [];
    for (var i = 0; i < n; i++) {
      var same = ref.charAt(i) === ans.charAt(i);
      refOut.push({ t: ref.charAt(i), c: !same });
      ansOut.push({ t: ans.charAt(i), c: !same });
    }
    if (ref.length > n) refOut.push({ t: ref.slice(n), c: true });
    if (ans.length > n) ansOut.push({ t: ans.slice(n), c: true });
    return { ref: refOut, ans: ansOut };
  }

  function score(reference, answer) {
    var raw = String(answer || '').trim();
    if (!raw) return { status: 'empty', reason: '', words: [] };
    if (/[\u0400-\u04ff]/.test(raw)) return { status: 'script', reason: '', words: [] };

    var ref = norm(reference);
    var ans = norm(raw);
    if (!ans) return { status: 'empty', reason: '', words: [] };

    var rw = ref.split(' ');
    var aw = ans.split(' ');
    var words = [];
    var statuses = [];
    var reasons = [];

    if (rw.length !== aw.length) {
      var joined = lev(ref.replace(/ /g, ''), ans.replace(/ /g, ''));
      var ok = joined === 0;
      var close = !ok && joined <= Math.min(2, limit(ref.replace(/ /g, '').length));
      words.push({ ref: ref, ans: ans, ok: ok, close: close, diff: diffPair(ref, ans) });
      statuses.push(ok ? 'clean' : close ? 'close' : 'fail');
      if (!ok) reasons.push('word');
    } else {
      for (var i = 0; i < rw.length; i++) {
        var d = lev(rw[i], aw[i]);
        var lim = limit(rw[i].length);
        var wOk = d === 0;
        var wClose = !wOk && d <= lim;
        words.push({ ref: rw[i], ans: aw[i], ok: wOk, close: wClose, diff: diffPair(rw[i], aw[i]) });
        statuses.push(wOk ? 'clean' : wClose ? 'close' : 'fail');
        if (!wOk) reasons.push(classify(rw[i], aw[i]));
      }
    }

    var status;
    if (statuses.every(function (s) { return s === 'clean'; })) status = 'clean';
    else if (statuses.every(function (s) { return s === 'clean' || s === 'close'; })) status = 'close';
    else status = 'fail';

    return { status: status, reason: worst(reasons), words: words };
  }

  window.NORM = {
    norm: norm,
    lev: lev,
    score: score,
    classify: classify,
    diffPair: diffPair
  };
})();
