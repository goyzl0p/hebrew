(function () {
  'use strict';

  var LS_STATS = 'hebrew_verbs_v1_stats';
  var LS_LANG = 'hebrew_verbs_v1_lang';
  var LS_WORDS_LEARNED = 'hebrew_v3_learned';

  var VERBS = VOCABULARY.filter(function (w) { return w.pos === 'verb'; }).map(function (w) {
    var inf = VERB_INF[w.hebrew];
    return {
      key: w.hebrew,
      present: w.hebrew,
      presentNikud: w.hebrewNikud,
      presentTr: w.translit,
      presentTrEn: w.translitEn,
      ru: w.ru,
      en: w.en,
      level: w.level,
      inf: inf.inf,
      infNikud: inf.nikud,
      infTr: inf.tr,
      infTrEn: inf.trEn,
      fromWords: false
    };
  });

  var I18N = {
    ru: {
      appTitle: 'Иврит · инфинитивы',
      allVerbs: 'Все глаголы',
      fromWords: 'Выученные в словах',
      learnedBadge: '✓ выучен в словах',
      packBadge: 'Глагол из пака',
      question: 'Выбери инфинитив',
      mastered: 'Выучено',
      streak: 'Серия',
      accuracy: 'Точность',
      correct: 'Верно!',
      wrong: 'Неверно',
      inWords: 'В словах',
      next: 'Дальше',
      reset: 'Сбросить прогресс инфинитивов',
      resetConfirm: 'Сбросить прогресс инфинитивов? Слова в разделе «Слова» не изменятся.',
      themeDark: 'Тёмная тема',
      themeLight: 'Светлая тема'
    },
    en: {
      appTitle: 'Hebrew · infinitives',
      allVerbs: 'All verbs',
      fromWords: 'Learned in Words',
      learnedBadge: '✓ learned in Words',
      packBadge: 'Verb from the pack',
      question: 'Choose the infinitive',
      mastered: 'Mastered',
      streak: 'Streak',
      accuracy: 'Accuracy',
      correct: 'Correct!',
      wrong: 'Not quite',
      inWords: 'In Words',
      next: 'Next',
      reset: 'Reset infinitive progress',
      resetConfirm: 'Reset infinitive progress? Words progress stays untouched.',
      themeDark: 'Dark theme',
      themeLight: 'Light theme'
    }
  };

  var currentLang = 'ru';
  var stats = {};
  var poolMode = 'all';
  var current = null;
  var answered = false;
  var chosenKey = null;
  var session = { ok: 0, total: 0, streak: 0 };

  var sourceBar = document.getElementById('source-bar');
  var statsRow = document.getElementById('stats-row');
  var optionsBox = document.getElementById('options');
  var feedbackBox = document.getElementById('feedback');
  var themeBtn = document.getElementById('btn-theme');

  function t(key) {
    var dict = I18N[currentLang] || I18N.ru;
    return dict[key] !== undefined ? dict[key] : I18N.ru[key];
  }

  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var val = JSON.parse(raw);
      return val === null || val === undefined ? fallback : val;
    } catch (e) { return fallback; }
  }

  function readString(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw === null ? fallback : raw;
    } catch (e) { return fallback; }
  }

  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  function writeString(key, value) {
    try { localStorage.setItem(key, value); } catch (e) {}
  }

  function loadSettings() {
    currentLang = readString(LS_LANG, 'ru') === 'en' ? 'en' : 'ru';
    var saved = readJSON(LS_STATS, {});
    stats = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    var learned = readJSON(LS_WORDS_LEARNED, []);
    var learnedSet = {};
    if (Array.isArray(learned)) {
      learned.forEach(function (k) { learnedSet[k] = true; });
    }
    VERBS.forEach(function (v) {
      v.fromWords = !!learnedSet[v.key + '|verb'];
    });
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

  function wordsCount() {
    return VERBS.filter(function (v) { return v.fromWords; }).length;
  }

  function pool() {
    if (poolMode === 'words') {
      var picked = VERBS.filter(function (v) { return v.fromWords; });
      if (picked.length) return picked;
    }
    return VERBS;
  }

  function weightFor(v) {
    var s = stats[v.key] || {};
    var w = 1;
    if ((s.streak || 0) < 2) w += 2;
    w += (s.bad || 0) * 0.8;
    if (v.fromWords) w *= 1.3;
    return w;
  }

  function pickVerb() {
    var p = pool();
    var candidates = p.length > 1 && current ? p.filter(function (v) { return v.key !== current.verb.key; }) : p;
    if (!candidates.length) candidates = p;
    var total = 0;
    candidates.forEach(function (v) { total += weightFor(v); });
    var r = Math.random() * total;
    for (var i = 0; i < candidates.length; i++) {
      r -= weightFor(candidates[i]);
      if (r <= 0) return candidates[i];
    }
    return candidates[candidates.length - 1];
  }

  function buildOptions(verb) {
    var base = pool().filter(function (v) { return v.key !== verb.key; });
    var sameLevel = shuffle(base.filter(function (v) { return v.level === verb.level; }));
    var otherLevels = shuffle(base.filter(function (v) { return v.level !== verb.level; }));
    var candidates = sameLevel.concat(otherLevels);
    if (candidates.length < 3) {
      // A small "learned in Words" pool still needs three distractors.
      var used = {};
      candidates.forEach(function (v) { used[v.key] = true; });
      var rest = shuffle(VERBS.filter(function (v) { return v.key !== verb.key && !used[v.key]; }));
      candidates = candidates.concat(rest);
    }
    var out = [verb].concat(candidates.slice(0, 3));
    return shuffle(out);
  }

  function newQuestion() {
    var verb = pickVerb();
    current = { verb: verb, options: buildOptions(verb) };
    answered = false;
    chosenKey = null;
  }

  function totals() {
    var ok = 0, bad = 0, mastered = 0;
    VERBS.forEach(function (v) {
      var s = stats[v.key];
      if (!s) return;
      ok += s.ok || 0;
      bad += s.bad || 0;
      if ((s.streak || 0) >= 2) mastered++;
    });
    return {
      ok: ok,
      bad: bad,
      mastered: mastered,
      accuracy: ok + bad ? Math.round(ok / (ok + bad) * 100) : 0
    };
  }

  function glossOf(v) {
    return currentLang === 'en' ? v.en : v.ru;
  }

  function translitOf(v) {
    return currentLang === 'en' ? v.infTrEn : v.infTr;
  }

  function presentTranslitOf(v) {
    return currentLang === 'en' ? v.presentTrEn : v.presentTr;
  }

  function renderChrome() {
    var words = wordsCount();
    sourceBar.innerHTML =
      '<button class="chip' + (poolMode === 'all' ? ' active' : '') + '" type="button" data-source="all">' + t('allVerbs') + ' (' + VERBS.length + ')</button>' +
      '<button class="chip' + (poolMode === 'words' ? ' active' : '') + '" type="button" data-source="words"' + (words ? '' : ' disabled') + '>' + t('fromWords') + ' (' + words + ')</button>';

    var tot = totals();
    statsRow.innerHTML =
      '<div class="stat-pill">' + t('mastered') + ': <b>' + tot.mastered + ' / ' + VERBS.length + '</b></div>' +
      '<div class="stat-pill">' + t('streak') + ': <b>' + session.streak + '</b></div>' +
      '<div class="stat-pill">' + t('accuracy') + ': <b>' + tot.accuracy + '%</b></div>';

    document.getElementById('progress-fill').style.width = (tot.mastered / VERBS.length * 100) + '%';
    document.getElementById('progress-text').textContent = tot.mastered + ' / ' + VERBS.length;
    document.getElementById('btn-reset').textContent = t('reset');
    document.title = t('appTitle');
    document.getElementById('app-title').textContent = t('appTitle');
  }

  function renderPrompt() {
    var v = current.verb;
    document.getElementById('prompt-tag').textContent = v.fromWords ? t('learnedBadge') : t('packBadge');
    document.getElementById('prompt-hebrew').textContent = v.presentNikud;
    document.getElementById('prompt-translit').textContent = presentTranslitOf(v);
    document.getElementById('prompt-gloss').textContent = glossOf(v);
    document.getElementById('question-label').textContent = t('question');
  }

  function renderOptions() {
    var v = current.verb;
    optionsBox.innerHTML = '';
    current.options.forEach(function (opt) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option heb';
      btn.dir = 'rtl';
      btn.lang = 'he';
      btn.dataset.key = opt.key;
      btn.textContent = opt.infNikud;
      if (answered) {
        btn.disabled = true;
        if (opt.key === v.key) btn.classList.add('correct');
        else if (opt.key === chosenKey) btn.classList.add('wrong');
      }
      optionsBox.appendChild(btn);
    });
  }

  function renderFeedback() {
    if (!answered) {
      feedbackBox.hidden = true;
      feedbackBox.className = 'feedback';
      return;
    }
    var v = current.verb;
    var ok = chosenKey === v.key;
    feedbackBox.hidden = false;
    feedbackBox.className = 'feedback ' + (ok ? 'ok' : 'bad');
    document.getElementById('feedback-title').textContent = ok ? t('correct') : t('wrong');
    document.getElementById('feedback-answer').textContent = v.infNikud;
    document.getElementById('feedback-tr').textContent = translitOf(v);
    document.getElementById('feedback-pair').textContent =
      t('inWords') + ': ' + v.presentNikud + ' · ' + presentTranslitOf(v) + ' · ' + glossOf(v);
    document.getElementById('btn-next').textContent = t('next');
  }

  function renderAll() {
    renderChrome();
    renderPrompt();
    renderOptions();
    renderFeedback();
  }

  function choose(key) {
    if (answered) return;
    answered = true;
    chosenKey = key;
    var v = current.verb;
    var ok = key === v.key;
    var s = stats[v.key] || { ok: 0, bad: 0, streak: 0 };
    if (ok) {
      s.ok = (s.ok || 0) + 1;
      s.streak = (s.streak || 0) + 1;
      session.ok++;
      session.streak++;
    } else {
      s.bad = (s.bad || 0) + 1;
      s.streak = 0;
      session.streak = 0;
    }
    session.total++;
    stats[v.key] = s;
    writeJSON(LS_STATS, stats);
    renderChrome();
    renderOptions();
    renderFeedback();
  }

  function nextQuestion() {
    newQuestion();
    renderPrompt();
    renderOptions();
    renderFeedback();
  }

  function applyTheme(theme, persist) {
    var dark = theme === 'dark';
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#16120f' : '#f5ede0');
    themeBtn.textContent = dark ? '☀️' : '🌙';
    var label = t(dark ? 'themeLight' : 'themeDark');
    themeBtn.title = label;
    themeBtn.setAttribute('aria-label', label);
    if (persist) writeString('hebrew_theme_v1', dark ? 'dark' : 'light');
  }

  function applyLanguage() {
    document.documentElement.lang = currentLang;
    document.querySelectorAll('.flag-btn').forEach(function (b) {
      var active = b.dataset.lang === currentLang;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function setLang(code) {
    if (code !== 'ru' && code !== 'en') return;
    if (code === currentLang) return;
    currentLang = code;
    writeString(LS_LANG, code);
    applyLanguage();
    renderAll();
  }

  function bindEvents() {
    document.getElementById('lang-switch').addEventListener('click', function (e) {
      var b = e.target.closest('.flag-btn');
      if (b) setLang(b.dataset.lang);
    });
    themeBtn.addEventListener('click', function () {
      applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', true);
    });
    sourceBar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-source]');
      if (!b || b.disabled) return;
      poolMode = b.dataset.source === 'words' ? 'words' : 'all';
      current = null;
      newQuestion();
      renderAll();
    });
    optionsBox.addEventListener('click', function (e) {
      var b = e.target.closest('.option');
      if (b) choose(b.dataset.key);
    });
    document.getElementById('btn-next').addEventListener('click', nextQuestion);
    document.getElementById('btn-reset').addEventListener('click', function () {
      if (!window.confirm(t('resetConfirm'))) return;
      stats = {};
      session = { ok: 0, total: 0, streak: 0 };
      writeJSON(LS_STATS, stats);
      newQuestion();
      renderAll();
    });
  }

  loadSettings();
  applyLanguage();
  applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light', false);
  bindEvents();
  newQuestion();
  renderAll();
})();
