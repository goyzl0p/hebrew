/* UI, session engine and boot. */
(function () {
  'use strict';

  var DATA = window.APP_DATA;
  var N = window.NORM;
  var S = window.STORE;

  var lang = S.settings().lang === 'en' ? 'en' : 'ru';
  var screen = 'read';
  var subtab = 'mistakes';
  var sessions = { read: null, train: null };
  var translateState = { s: null, options: [], picked: -1 };
  var modalOpen = false;
  var toastTimer = null;

  var corpus = [];
  var byId = {};

  /* ---------- corpus ---------- */

  function buildCorpus() {
    DATA.levels.forEach(function (level) {
      var arr = window['SENTENCES_' + level.toUpperCase()];
      if (!Array.isArray(arr)) return;
      arr.forEach(function (s) {
        if (!s || !s.id || !s.he || !s.tr || !Array.isArray(s.words) || !s.words.length) return;
        if (byId[s.id]) return;
        corpus.push(s);
        byId[s.id] = s;
      });
    });
  }

  function poolFor(mode) {
    if (mode === 'train') return corpus.filter(function (s) { return S.passed(s.id, 'read'); });
    return corpus.slice();
  }

  /* ---------- text ---------- */

  function t(key) {
    var dict = DATA.i18n[lang] || DATA.i18n.ru;
    return dict[key] !== undefined ? dict[key] : (DATA.i18n.ru[key] || key);
  }

  function tf(key, vars) {
    var out = t(key);
    Object.keys(vars || {}).forEach(function (k) {
      out = out.split('{' + k + '}').join(vars[k]);
    });
    return out;
  }

  function gloss(s) {
    return lang === 'en' ? s.en : s.ru;
  }

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function stripNikud(s) {
    return String(s).replace(/[\u0591-\u05c7]/g, '');
  }

  function showNikud(mode) {
    return mode === 'read';
  }

  function fmtSec(ms) {
    return (Math.round(ms / 100) / 10).toFixed(1);
  }

  function shuffle(list) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    return list;
  }

  /* ---------- theme, language ---------- */

  function applyStatic() {
    document.documentElement.lang = lang;
    document.title = t('appTitle');
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.dataset.i18n);
    });
    var theme = S.getTheme();
    var btn = document.getElementById('btn-theme');
    btn.textContent = theme === 'dark' ? '☀️' : '🌙';
    var label = t(theme === 'dark' ? 'themeLight' : 'themeDark');
    btn.title = label;
    btn.setAttribute('aria-label', label);
    document.querySelectorAll('.flag-btn').forEach(function (b) {
      var active = b.dataset.lang === lang;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function setLang(code) {
    if (code !== 'ru' && code !== 'en') return;
    if (code === lang) return;
    lang = code;
    S.setSetting('lang', code);
    applyStatic();
    render();
    if (modalOpen) renderSettings();
  }

  function setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#16120f' : '#f5ede0');
    S.setTheme(theme);
    applyStatic();
  }

  function toast(msg) {
    var el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }

  /* ---------- speech ---------- */

  var voices = [];

  function loadVoices() {
    try {
      voices = window.speechSynthesis.getVoices() || [];
    } catch (e) {
      voices = [];
    }
  }

  function speak(text) {
    if (!('speechSynthesis' in window)) {
      toast(t('toastNoVoice'));
      return;
    }
    loadVoices();
    try {
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'he-IL';
      u.rate = 0.85;
      var voice = voices.filter(function (v) { return /^he/i.test(v.lang); })[0];
      if (voice) u.voice = voice;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (e) {
      toast(t('toastNoVoice'));
    }
  }

  /* ---------- session ---------- */

  function newSession(mode, ids) {
    var size = Math.max(1, Math.min(50, Number(S.settings().sessionSize) || 10));
    var pool = poolFor(mode);
    var chosen = [];
    var used = {};
    var review = false;

    function add(id) {
      if (!byId[id] || used[id]) return;
      used[id] = true;
      chosen.push(id);
    }

    if (ids && ids.length) {
      ids.forEach(add);
      chosen = chosen.slice(0, size);
    } else {
      if (S.settings().startWithMistakes) {
        S.mistakes(mode).slice(0, 3).forEach(function (m) { add(m.id); });
      }
      var fresh = pool.filter(function (s) {
        return !used[s.id] && !S.passed(s.id, mode);
      });
      fresh.forEach(function (s) {
        if (chosen.length < size) add(s.id);
      });
      if (chosen.length < size) {
        var done = pool.filter(function (s) { return !used[s.id]; });
        review = done.length > 0 && fresh.length === 0;
        shuffle(done).forEach(function (s) {
          if (chosen.length < size) add(s.id);
        });
      }
    }

    if (!chosen.length) return null;

    return {
      mode: mode,
      queue: chosen.slice(),
      origin: chosen.slice(),
      done: 0,
      submissions: {},
      failCounts: {},
      results: [],
      firstMs: [],
      failed: [],
      current: null,
      pending: null,
      review: review
    };
  }

  function startSession(mode, ids) {
    var sess = newSession(mode, ids);
    sessions[mode] = sess;
    if (sess) nextCard(sess);
    render();
  }

  function nextCard(sess) {
    if (!sess.queue.length) {
      sess.current = null;
      sess.pending = null;
      return;
    }
    sess.pending = null;
    sess.current = {
      s: byId[sess.queue[0]],
      startedAt: performance.now()
    };
  }

  function requeue(sess, id) {
    var idx = sess.queue.indexOf(id);
    if (idx !== -1) sess.queue.splice(idx, 1);
    sess.failCounts[id] = (sess.failCounts[id] || 0) + 1;
    if (sess.failCounts[id] >= 3) {
      if (sess.failed.indexOf(id) === -1) sess.failed.push(id);
      return;
    }
    var at = Math.min(sess.queue.length, 2 + Math.floor(Math.random() * 3));
    sess.queue.splice(at, 0, id);
  }

  function onCheck() {
    var sess = sessions[screen];
    if (!sess || !sess.current || sess.pending) return;
    var input = document.getElementById('answer');
    if (!input) return;
    var raw = input.value;
    var res = N.score(sess.current.s.tr, raw);

    if (res.status === 'empty') {
      toast(t('toastEmpty'));
      input.focus();
      return;
    }
    if (res.status === 'script') {
      toast(t('toastLatin'));
      input.focus();
      return;
    }

    var id = sess.current.s.id;
    var ms = performance.now() - sess.current.startedAt;
    sess.submissions[id] = (sess.submissions[id] || 0) + 1;
    var first = sess.submissions[id] === 1;

    sess.pending = { res: res, ms: ms, first: first, raw: raw, recorded: false };

    if (res.status === 'clean') {
      var out = S.record(id, sess.mode, 'clean', ms, '', first);
      if (out.closed) toast(t('toastMistakeClosed'));
      sess.results.push({ id: id, ms: ms, clean: true, first: first });
      if (first) sess.firstMs.push(ms);
      sess.pending.recorded = true;
    } else if (res.status === 'fail') {
      S.record(id, sess.mode, 'fail', ms, res.reason, first);
      sess.results.push({ id: id, ms: ms, clean: false, first: first });
      requeue(sess, id);
      sess.pending.recorded = true;
    }

    render();
  }

  function onNext() {
    var sess = sessions[screen];
    if (!sess || !sess.pending) return;
    var p = sess.pending;
    if (p.res.status === 'clean' || p.res.status === 'close') {
      sess.queue.shift();
      sess.done++;
    }
    nextCard(sess);
    render();
  }

  function onAccept() {
    var sess = sessions[screen];
    if (!sess || !sess.pending) return;
    var p = sess.pending;
    if (p.res.status !== 'close') return;
    S.record(sess.current.s.id, sess.mode, 'close', p.ms, '', p.first);
    sess.results.push({ id: sess.current.s.id, ms: p.ms, clean: false, first: p.first });
    toast(t('toastAccepted'));
    sess.queue.shift();
    sess.done++;
    nextCard(sess);
    render();
  }

  function onRepeat() {
    var sess = sessions[screen];
    if (!sess || !sess.pending) return;
    var p = sess.pending;
    if (p.res.status !== 'close') return;
    var id = sess.current.s.id;
    S.record(id, sess.mode, 'fail', p.ms, p.res.reason, p.first);
    sess.results.push({ id: id, ms: p.ms, clean: false, first: p.first });
    requeue(sess, id);
    nextCard(sess);
    render();
  }

  function primaryAction() {
    var sess = sessions[screen];
    if (!sess || !sess.pending) return;
    if (sess.pending.res.status === 'close') onAccept();
    else onNext();
  }

  /* ---------- views ---------- */

  function fontClass() {
    return S.settings().font === 'cursive' ? ' cursive' : '';
  }

  function chipsView() {
    var font = S.settings().font;
    return '<div class="chips">' +
      '<button class="chip' + (font === 'plain' ? ' active' : '') + '" type="button" data-act="font" data-v="plain">' + esc(t('fontPlain')) + '</button>' +
      '<button class="chip' + (font === 'cursive' ? ' active' : '') + '" type="button" data-act="font" data-v="cursive">' + esc(t('fontCursive')) + '</button>' +
      '</div>';
  }

  function startView(mode) {
    var pool = poolFor(mode);
    var tot = S.totals();
    var size = Math.max(1, Math.min(50, Number(S.settings().sessionSize) || 10));
    var mistakes = S.mistakes(mode).length;
    var note = '';
    if (mode === 'train') {
      note = '<div class="panel-meta">' + esc(tf('counter', { i: tot.train, n: tot.read })) + '</div>';
    } else {
      note = '<div class="panel-meta">' + esc(t('readLabel')) + ': ' + tot.read + ' / ' + corpus.length + '</div>';
    }
    if (mistakes) {
      note += '<div class="panel-note">' + esc(tf('startMistakes', { n: Math.min(3, mistakes) })) + '</div>';
    }
    return '<div class="panel">' +
      '<div class="panel-title">' + esc(t(mode === 'train' ? 'startTrainTitle' : 'startReadTitle')) + '</div>' +
      '<div class="panel-intro">' + esc(t(mode === 'train' ? 'startTrainIntro' : 'startReadIntro')) + '</div>' +
      note +
      '<div class="panel-meta">' + esc(t('sessionSize')) + ': ' + size + '</div>' +
      '<button class="btn primary" type="button" data-act="start" data-mode="' + mode + '">' + esc(t('startBtn')) + '</button>' +
      '</div>';
  }

  function emptyView(mode) {
    return '<div class="panel">' +
      '<div class="panel-title">' + esc(t('startTrainTitle')) + '</div>' +
      '<div class="panel-intro">' + esc(t('trainEmpty')) + '</div>' +
      '</div>';
  }

  function sentenceView(s, withNikud) {
    var text = withNikud ? s.he : stripNikud(s.he);
    return '<div class="sentence he' + fontClass() + '" dir="rtl" lang="he">' + esc(text) + '</div>';
  }

  function cardView(sess) {
    var s = sess.current.s;
    var total = sess.origin.length;
    var idx = Math.min(total, sess.done + 1);
    return chipsView() +
      '<div class="card">' +
      '<div class="card-top">' +
      '<span class="counter">' + esc(tf('counter', { i: idx, n: total })) + '</span>' +
      '<button class="icon-btn" type="button" data-act="speak" data-say="' + esc(s.he) + '" title="' + esc(t('listen')) + '">🔊</button>' +
      '</div>' +
      sentenceView(s, showNikud(sess.mode)) +
      '<div class="hint">' + esc(t('inputHint')) + '</div>' +
      '<div class="answer-row">' +
      '<input id="answer" type="text" dir="ltr" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="shalom">' +
      '<button class="btn primary" type="button" data-act="check">' + esc(t('check')) + '</button>' +
      '</div>' +
      '</div>';
  }

  function segs(list) {
    return list.map(function (p) {
      return p.c ? '<span class="mark">' + esc(p.t) + '</span>' : esc(p.t);
    }).join('');
  }

  function pairsView(res) {
    var out = '<div class="pairs">';
    res.words.forEach(function (w) {
      if (w.ok) {
        out += '<div class="pair"><div class="pair-line"><span class="lbl">' + esc(t('youTyped')) + '</span><span class="val">' + esc(w.ans) + '</span></div></div>';
        return;
      }
      out += '<div class="pair">' +
        '<div class="pair-line"><span class="lbl">' + esc(t('youTyped')) + '</span><span class="val bad">' + segs(w.diff.ans) + '</span></div>' +
        '<div class="pair-line"><span class="lbl">' + esc(t('answerWas')) + '</span><span class="val">' + segs(w.diff.ref) + '</span></div>' +
        '</div>';
    });
    return out + '</div>';
  }

  function glossView(s) {
    var out = '<div class="gloss-title">' + esc(t('glossary')) + '</div><div class="gloss">';
    s.words.forEach(function (w) {
      out += '<button class="gloss-chip" type="button" data-act="speak" data-say="' + esc(w.he) + '">' +
        '<span class="he" dir="rtl" lang="he">' + esc(w.he) + '</span>' +
        '<span class="gloss-tr">' + esc(w.tr) + '</span>' +
        '<span class="gloss-mean">' + esc(gloss(w)) + '</span>' +
        '</button>';
    });
    return out + '</div>';
  }

  function resultView(sess) {
    var p = sess.pending;
    var res = p.res;
    var s = sess.current.s;
    var ok = res.status === 'clean';
    var cls = ok ? 'ok' : res.status === 'close' ? 'close' : 'bad';
    var title = ok ? t('correctTitle') : res.status === 'close' ? t('closeTitle') : t('wrongTitle');
    var mark = ok ? '✅' : res.status === 'close' ? '🤏' : '❌';

    var html = '<div class="card result ' + cls + '">' +
      '<div class="res-head"><span class="res-title">' + mark + ' ' + esc(title) + '</span>' +
      (ok ? '<span class="res-time">' + esc(tf('seconds', { s: fmtSec(p.ms) })) + '</span>' : '') +
      '</div>' +
      sentenceView(s, true);

    if (ok) {
      html += '<div class="res-answer">' + esc(s.tr) + '</div>';
    } else {
      html += '<div class="res-raw">' + esc(t('youTyped')) + ': <b>' + esc(p.raw) + '</b></div>' + pairsView(res);
    }

    html += '<div class="trans"><div class="trans-lbl">' + esc(t('translation')) + '</div><div class="trans-text">' + esc(gloss(s)) + '</div></div>';
    html += glossView(s);

    html += '<div class="actions">';
    if (res.status === 'close') {
      html += '<button class="btn primary" type="button" data-act="accept">' + esc(t('accept')) + '</button>' +
        '<button class="btn" type="button" data-act="repeat">' + esc(t('repeat')) + '</button>';
    } else {
      html += '<button class="btn primary" type="button" data-act="next">' + esc(t('next')) + '</button>';
      html += '<span class="kbd-hint">' + esc(t('enterNext')) + '</span>';
    }
    html += '</div></div>';
    return html;
  }

  function summaryView(sess) {
    var n = sess.origin.length;
    var ok = sess.results.filter(function (r) { return r.clean && r.first; }).length;
    var repeats = Math.max(0, sess.results.length - n);
    var avg = sess.firstMs.length ? sess.firstMs.reduce(function (a, b) { return a + b; }, 0) / sess.firstMs.length : 0;
    var best = sess.firstMs.length ? Math.min.apply(null, sess.firstMs) : 0;

    var html = '<div class="panel">' +
      '<div class="panel-title">' + esc(t('sessionDone')) + '</div>' +
      '<div class="rows">' +
      '<div class="row"><span>' + esc(t('cleanFirst')) + '</span><b>' + ok + ' / ' + n + '</b></div>' +
      '<div class="row"><span>' + esc(t('repeatsLabel')) + '</span><b>' + repeats + '</b></div>' +
      (avg ? '<div class="row"><span>' + esc(t('avgTime')) + '</span><b>' + esc(tf('seconds', { s: fmtSec(avg) })) + '</b></div>' : '') +
      (best ? '<div class="row"><span>' + esc(t('bestTime')) + '</span><b>' + esc(tf('seconds', { s: fmtSec(best) })) + '</b></div>' : '') +
      '</div>';

    if (sess.failed.length) {
      html += '<div class="failed-title">' + esc(t('failedTitle')) + '</div><div class="failed">';
      sess.failed.forEach(function (id) {
        var s = byId[id];
        if (!s) return;
        html += '<div class="failed-row"><span class="he" dir="rtl" lang="he">' + esc(s.he) + '</span><span class="muted">' + esc(s.tr) + '</span></div>';
      });
      html += '</div>';
    }

    html += '<div class="actions">' +
      '<button class="btn primary" type="button" data-act="start" data-mode="' + sess.mode + '">' + esc(t('startAgain')) + '</button>' +
      '<button class="btn" type="button" data-act="go-mistakes">' + esc(t('goMistakes')) + '</button>' +
      '</div></div>';
    return html;
  }

  function renderSessionScreen(mode) {
    var root = document.getElementById('screen-' + mode);
    var pool = poolFor(mode);
    var sess = sessions[mode];

    if (mode === 'train' && !pool.length) {
      root.innerHTML = emptyView(mode);
      return;
    }
    if (!sess) {
      root.innerHTML = startView(mode);
      return;
    }
    if (sess.pending) {
      root.innerHTML = resultView(sess);
      return;
    }
    if (!sess.queue.length) {
      root.innerHTML = summaryView(sess);
      return;
    }
    root.innerHTML = cardView(sess);
    var input = document.getElementById('answer');
    if (input) input.focus();
  }

  /* ---------- translate ---------- */

  function newTranslate() {
    if (!corpus.length) return;
    var s = corpus[Math.floor(Math.random() * corpus.length)];
    var options = [s];
    var seen = {};
    seen[gloss(s)] = true;
    function addOption(x) {
      if (options.length >= 4 || options.indexOf(x) !== -1) return;
      var g = gloss(x);
      if (seen[g]) return;
      seen[g] = true;
      options.push(x);
    }
    var same = corpus.filter(function (x) { return x.level === s.level && x.id !== s.id; });
    shuffle(same).forEach(addOption);
    if (options.length < 4) {
      var any = corpus.filter(function (x) { return x.id !== s.id; });
      shuffle(any).forEach(addOption);
    }
    shuffle(options);
    translateState = { s: s, options: options, picked: -1 };
  }

  function renderTranslate() {
    var root = document.getElementById('screen-translate');
    if (!corpus.length) {
      root.innerHTML = '<div class="panel"><div class="panel-intro">' + esc(t('translateEmpty')) + '</div></div>';
      return;
    }
    if (!translateState.s) newTranslate();
    var st = translateState;
    var tot = S.translateTotals();

    var html = '<div class="card">' +
      '<div class="card-top"><span class="counter">' + esc(t('translateTitle')) + '</span>' +
      '<button class="icon-btn" type="button" data-act="speak" data-say="' + esc(st.s.he) + '">🔊</button></div>' +
      sentenceView(st.s, true) +
      '<div class="hint">' + esc(t('translateIntro')) + '</div>' +
      '<div class="options">';

    st.options.forEach(function (o, i) {
      var cls = 'opt';
      if (st.picked !== -1) {
        if (o.id === st.s.id) cls += ' ok';
        else if (i === st.picked) cls += ' bad';
      }
      html += '<button class="' + cls + '" type="button" data-act="pick" data-i="' + i + '"' +
        (st.picked !== -1 ? ' disabled' : '') + '>' + esc(gloss(o)) + '</button>';
    });

    html += '</div>';

    if (st.picked !== -1) {
      var good = st.options[st.picked].id === st.s.id;
      html += '<div class="res-head"><span class="res-title">' + (good ? '✅ ' + esc(t('translateDone')) : '❌ ' + esc(t('translateFail'))) + '</span></div>';
      html += '<div class="res-answer">' + esc(st.s.tr) + '</div>';
      html += glossView(st.s);
      html += '<div class="actions"><button class="btn primary" type="button" data-act="translate-next">' + esc(t('next')) + '</button></div>';
    } else if (tot.ok + tot.bad) {
      html += '<div class="panel-meta">' + esc(tf('translateStats', { ok: tot.ok, n: tot.ok + tot.bad })) + '</div>';
    }

    html += '</div>';
    root.innerHTML = html;
  }

  /* ---------- progress ---------- */

  function mistakeRow(m) {
    var s = byId[m.id];
    if (!s) return '';
    return '<div class="mistake-row">' +
      '<div class="mistake-main">' +
      '<div class="he' + fontClass() + '" dir="rtl" lang="he">' + esc(s.he) + '</div>' +
      '<div class="muted">' + esc(s.tr) + '</div>' +
      '<div class="mistake-meta">' + esc(t('failsCount').replace('{n}', m.fails)) + ' · ' + esc(t(m.mode === 'train' ? 'modeTrain' : 'modeRead')) + '</div>' +
      '</div>' +
      '<div class="mistake-actions">' +
      '<button class="btn small" type="button" data-act="repeat-one" data-id="' + esc(m.id) + '" data-mode="' + esc(m.mode) + '">' + esc(t('repeat')) + '</button>' +
      '<button class="btn small ghost" type="button" data-act="remove-mistake" data-id="' + esc(m.id) + '" data-mode="' + esc(m.mode) + '">' + esc(t('remove')) + '</button>' +
      '</div></div>';
  }

  function renderMistakes() {
    var list = S.mistakes();
    var html = '<div class="section-title">' + esc(t('mistakesTitle')) + '</div>' +
      '<div class="section-intro">' + esc(t('mistakesIntro')) + '</div>';

    if (!list.length) {
      return html + '<div class="empty">' + esc(t('mistakesEmpty')) + '</div>';
    }

    html += '<button class="btn primary" type="button" data-act="repeat-all">' + esc(t('repeatAll')) + '</button>';
    html += '<div class="mistake-list">';
    list.forEach(function (m) { html += mistakeRow(m); });
    return html + '</div>';
  }

  function chartView() {
    var rows = S.series(30);
    if (!rows.length) {
      return '<div class="section-title small">' + esc(t('chartTitle')) + '</div>' +
        '<div class="empty">' + esc(t('chartNoData')) + '</div>';
    }

    var W = 320;
    var H = 152;
    var L = 30;
    var R = 8;
    var T = 8;
    var B = 20;
    var innerW = W - L - R;
    var innerH = H - T - B;
    var max = 1;
    rows.forEach(function (r) {
      if (r.read > max) max = r.read;
      if (r.train > max) max = r.train;
    });
    var top = Math.ceil(max / 1000);
    if (top < 1) top = 1;

    function x(i) {
      return rows.length === 1 ? L + innerW / 2 : L + (i * innerW) / (rows.length - 1);
    }
    function y(ms) {
      return T + innerH - (ms / 1000 / top) * innerH;
    }
    function line(field) {
      var pts = [];
      rows.forEach(function (r, i) {
        if (r[field] > 0) pts.push(x(i).toFixed(1) + ',' + y(r[field]).toFixed(1));
      });
      return pts.length > 1 ? '<polyline class="chart-line ' + field + '" points="' + pts.join(' ') + '"/>' : '';
    }
    function dots(field) {
      var out = '';
      rows.forEach(function (r, i) {
        if (r[field] > 0) {
          out += '<circle class="chart-dot ' + field + '" cx="' + x(i).toFixed(1) + '" cy="' + y(r[field]).toFixed(1) + '" r="2.6"/>';
        }
      });
      return out;
    }

    var grid = '';
    [0, 0.5, 1].forEach(function (k) {
      var gy = T + innerH - k * innerH;
      grid += '<line class="chart-grid" x1="' + L + '" y1="' + gy.toFixed(1) + '" x2="' + (W - R) + '" y2="' + gy.toFixed(1) + '"/>';
      grid += '<text class="chart-lbl" x="' + (L - 4) + '" y="' + (gy + 2.5).toFixed(1) + '" text-anchor="end">' +
        esc(tf('seconds', { s: (top * k).toFixed(top * k % 1 ? 1 : 0) })) + '</text>';
    });

    function dayLabel(d) {
      return ('0' + d.getDate()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2);
    }

    var first = dayLabel(rows[0].date);
    var last = dayLabel(rows[rows.length - 1].date);

    return '<div class="chart-head">' +
      '<div class="section-title small">' + esc(t('chartTitle')) + '</div>' +
      '<div class="chart-legend">' +
      '<span><i class="read"></i>' + esc(t('tabRead')) + '</span>' +
      '<span><i class="train"></i>' + esc(t('tabTrain')) + '</span>' +
      '</div></div>' +
      '<div class="chart-intro">' + esc(t('chartIntro')) + '</div>' +
      '<div class="chart-wrap"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(t('chartAria')) + '">' +
      grid + line('read') + line('train') + dots('read') + dots('train') +
      '<text class="chart-lbl" x="' + L + '" y="' + (H - 5) + '" text-anchor="start">' + first + '</text>' +
      (rows.length > 1 ? '<text class="chart-lbl" x="' + (W - R) + '" y="' + (H - 5) + '" text-anchor="end">' + last + '</text>' : '') +
      '</svg></div>';
  }

  function renderStats() {
    var tot = S.totals();
    var tr = S.translateTotals();
    var problems = S.topProblems(5);
    var reasons = [
      ['vowel', t('errVowel')],
      ['consonant', t('errConsonant')],
      ['typo', t('errTypo')],
      ['word', t('errWord')]
    ];
    var maxReason = 1;
    reasons.forEach(function (r) { if ((tot.reasons[r[0]] || 0) > maxReason) maxReason = tot.reasons[r[0]]; });

    var html = '<div class="section-title">' + esc(t('statsTitle')) + '</div>';

    if (!tot.read && !tot.fails) {
      return html + '<div class="empty">' + esc(t('statsEmpty')) + '</div>';
    }

    html += chartView();

    html += '<div class="rows">' +
      '<div class="row"><span>' + esc(t('totalRead')) + '</span><b>' + tot.read + ' / ' + corpus.length + '</b></div>' +
      '<div class="row"><span>' + esc(t('totalTrain')) + '</span><b>' + tot.train + '</b></div>' +
      '<div class="row"><span>' + esc(t('accuracy')) + '</span><b>' + tot.accuracy + '%</b></div>' +
      (tot.avg ? '<div class="row"><span>' + esc(t('avgAll')) + '</span><b>' + esc(tf('seconds', { s: fmtSec(tot.avg) })) + '</b></div>' : '') +
      (tot.best ? '<div class="row"><span>' + esc(t('bestAll')) + '</span><b>' + esc(tf('seconds', { s: fmtSec(tot.best) })) + '</b></div>' : '') +
      (tr.ok + tr.bad ? '<div class="row"><span>' + esc(t('tabTranslate')) + '</span><b>' + tr.ok + ' / ' + (tr.ok + tr.bad) + '</b></div>' : '') +
      '</div>';

    html += '<div class="section-title small">' + esc(t('errorTypes')) + '</div><div class="bars">';
    reasons.forEach(function (r) {
      var n = tot.reasons[r[0]] || 0;
      html += '<div class="bar-row"><span class="bar-lbl">' + esc(r[1]) + '</span>' +
        '<span class="bar"><span style="width:' + Math.round((n / maxReason) * 100) + '%"></span></span>' +
        '<span class="bar-num">' + n + '</span></div>';
    });
    html += '</div>';

    if (problems.length) {
      html += '<div class="section-title small">' + esc(t('topProblems')) + '</div><div class="mistake-list">';
      problems.forEach(function (p) {
        var s = byId[p.id];
        if (!s) return;
        html += '<div class="problem-row"><span class="he" dir="rtl" lang="he">' + esc(s.he) + '</span>' +
          '<span class="muted">' + esc(s.tr) + '</span>' +
          '<span class="pill">' + p.fails + '</span></div>';
      });
      html += '</div>';
    }

    return html;
  }

  function renderProgress() {
    var body = document.getElementById('progress-body');
    document.querySelectorAll('#progress-subtabs .subtab').forEach(function (el) {
      el.classList.toggle('active', el.dataset.sub === subtab);
    });
    body.innerHTML = subtab === 'stats' ? renderStats() : renderMistakes();
  }

  /* ---------- settings ---------- */

  function renderSettings() {
    var st = S.settings();
    var sizes = [5, 10, 15, 20, 25, 30];
    var html = '<label class="field"><span class="field-lbl">' + esc(t('sessionSize')) + '</span>' +
      '<select id="set-size" class="select">';
    sizes.forEach(function (n) {
      html += '<option value="' + n + '"' + (Number(st.sessionSize) === n ? ' selected' : '') + '>' + n + '</option>';
    });
    html += '</select></label>';

    html += '<label class="switch-row"><span>' + esc(t('startWithMistakes')) + '</span>' +
      '<input type="checkbox" id="set-mistakes"' + (st.startWithMistakes ? ' checked' : '') + '></label>';

    html += '<div class="field"><span class="field-lbl">' + esc(t('fontLabel')) + '</span>' +
      '<div class="chips">' +
      '<button class="chip' + (st.font === 'plain' ? ' active' : '') + '" type="button" data-act="font" data-v="plain">' + esc(t('fontPlain')) + '</button>' +
      '<button class="chip' + (st.font === 'cursive' ? ' active' : '') + '" type="button" data-act="font" data-v="cursive">' + esc(t('fontCursive')) + '</button>' +
      '</div></div>';

    html += '<div class="actions vertical">' +
      '<button class="btn" type="button" data-act="clear-mistakes">' + esc(t('clearMistakes')) + '</button>' +
      '<button class="btn danger" type="button" data-act="reset">' + esc(t('resetProgress')) + '</button>' +
      '</div>';

    document.getElementById('modal-body').innerHTML = html;
  }

  function openSettings() {
    modalOpen = true;
    renderSettings();
    document.getElementById('modal').classList.add('open');
    document.getElementById('modal').setAttribute('aria-hidden', 'false');
  }

  function closeSettings() {
    modalOpen = false;
    document.getElementById('modal').classList.remove('open');
    document.getElementById('modal').setAttribute('aria-hidden', 'true');
  }

  /* ---------- render ---------- */

  function updateHeader() {
    var tot = S.totals();
    var total = corpus.length;
    var fill = total ? Math.round((tot.read / total) * 100) : 0;
    document.getElementById('progress-fill').style.width = fill + '%';
    document.getElementById('progress-text').textContent = tot.read + ' / ' + total;
    document.getElementById('train-badge').textContent = '🎓 ' + tot.train;
  }

  function render() {
    updateHeader();
    document.querySelectorAll('.screen').forEach(function (el) {
      el.classList.toggle('active', el.id === 'screen-' + screen);
    });
    document.querySelectorAll('.tab').forEach(function (el) {
      el.classList.toggle('active', el.dataset.tab === screen);
    });
    if (screen === 'read' || screen === 'train') renderSessionScreen(screen);
    else if (screen === 'translate') renderTranslate();
    else renderProgress();
  }

  /* ---------- events ---------- */

  function setFont(value) {
    if (value !== 'plain' && value !== 'cursive') return;
    S.setSetting('font', value);
    render();
    if (modalOpen) renderSettings();
  }

  function onAction(act, el) {
    if (act === 'start') return startSession(el.dataset.mode || 'read');
    if (act === 'check') return onCheck();
    if (act === 'next') return onNext();
    if (act === 'accept') return onAccept();
    if (act === 'repeat') return onRepeat();
    if (act === 'font') return setFont(el.dataset.v);
    if (act === 'speak') return speak(el.dataset.say);
    if (act === 'go-mistakes') {
      screen = 'progress';
      subtab = 'mistakes';
      return render();
    }
    if (act === 'repeat-all') {
      var list = S.mistakes();
      if (!list.length) return;
      var mode = list[0].mode;
      var ids = list.filter(function (m) { return m.mode === mode; }).map(function (m) { return m.id; });
      screen = mode === 'train' ? 'train' : 'read';
      return startSession(mode, ids);
    }
    if (act === 'repeat-one') {
      screen = el.dataset.mode === 'train' ? 'train' : 'read';
      return startSession(el.dataset.mode, [el.dataset.id]);
    }
    if (act === 'remove-mistake') {
      S.resolve(el.dataset.id, el.dataset.mode);
      return render();
    }
    if (act === 'pick') {
      var i = Number(el.dataset.i);
      if (translateState.picked !== -1) return;
      translateState.picked = i;
      S.translatePick(translateState.s.id, translateState.options[i].id === translateState.s.id);
      return renderTranslate();
    }
    if (act === 'translate-next') {
      translateState = { s: null, options: [], picked: -1 };
      newTranslate();
      return renderTranslate();
    }
    if (act === 'reset') {
      if (!window.confirm(t('resetConfirm'))) return;
      S.reset();
      sessions = { read: null, train: null };
      translateState = { s: null, options: [], picked: -1 };
      closeSettings();
      return render();
    }
    if (act === 'clear-mistakes') {
      if (!window.confirm(t('clearMistakesConfirm'))) return;
      S.clearMistakes();
      closeSettings();
      return render();
    }
  }

  function bind() {
    document.getElementById('tabs').addEventListener('click', function (e) {
      var tab = e.target.closest('.tab');
      if (!tab) return;
      screen = tab.dataset.tab;
      render();
    });

    document.getElementById('progress-subtabs').addEventListener('click', function (e) {
      var st = e.target.closest('.subtab');
      if (!st) return;
      subtab = st.dataset.sub;
      renderProgress();
    });

    document.querySelectorAll('.screen').forEach(function (root) {
      root.addEventListener('click', function (e) {
        var el = e.target.closest('[data-act]');
        if (!el) return;
        onAction(el.dataset.act, el);
      });
      root.addEventListener('keydown', function (e) {
        if (e.target.id === 'answer' && e.key === 'Enter') {
          e.preventDefault();
          onCheck();
        }
      });
    });

    document.getElementById('modal-body').addEventListener('click', function (e) {
      var el = e.target.closest('[data-act]');
      if (el) onAction(el.dataset.act, el);
    });
    document.getElementById('modal-body').addEventListener('change', function (e) {
      if (e.target.id === 'set-size') {
        S.setSetting('sessionSize', Number(e.target.value) || 10);
        render();
      }
      if (e.target.id === 'set-mistakes') {
        S.setSetting('startWithMistakes', e.target.checked);
      }
    });

    document.getElementById('btn-settings').addEventListener('click', openSettings);
    document.getElementById('modal-close').addEventListener('click', closeSettings);
    document.getElementById('modal').addEventListener('click', function (e) {
      if (e.target.id === 'modal') closeSettings();
    });

    document.getElementById('btn-theme').addEventListener('click', function () {
      setTheme(S.getTheme() === 'dark' ? 'light' : 'dark');
    });

    document.getElementById('lang-switch').addEventListener('click', function (e) {
      var b = e.target.closest('.flag-btn');
      if (b) setLang(b.dataset.lang);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modalOpen) return closeSettings();
      if (e.key !== 'Enter' || modalOpen || e.defaultPrevented) return;
      if (screen !== 'read' && screen !== 'train') return;
      var sess = sessions[screen];
      if (!sess || !sess.pending) return;
      e.preventDefault();
      primaryAction();
    });

    document.addEventListener('visibilitychange', function () {
      var sess = sessions[screen];
      if (!sess || !sess.current || sess.pending) return;
      if (document.hidden) {
        sess.current.hiddenAt = performance.now();
      } else if (sess.current.hiddenAt) {
        sess.current.startedAt += performance.now() - sess.current.hiddenAt;
        sess.current.hiddenAt = 0;
      }
    });

    if ('speechSynthesis' in window) {
      loadVoices();
      window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    }
  }

  /* ---------- boot ---------- */

  buildCorpus();
  S.prune(Object.keys(byId));
  applyStatic();
  bind();
  newTranslate();
  render();
})();
