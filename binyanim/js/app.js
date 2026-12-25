(function () {
  'use strict';

  var LS_STATS = 'hebrew_binyanim_v1_stats';
  var LS_LANG = 'hebrew_binyanim_v1_lang';
  var LS_SETTINGS = 'hebrew_binyanim_v1_settings';
  var LS_WORDS_LEARNED = 'hebrew_v3_learned';
  var TIMER_SECONDS = 10;

  var BINYAN_BY_ID = {};
  BINYANS.forEach(function (b) { BINYAN_BY_ID[b.id] = b; });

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
      binyan: VERB_BINYAN[w.hebrew],
      fromWords: false
    };
  });

  var I18N = {
    ru: {
      appTitle: 'Иврит · биньяны',
      allVerbs: 'Все глаголы',
      fromWords: 'Выученные в словах',
      learnedBadge: '✓ выучен в словах',
      packBadge: 'Глагол из пака',
      question: 'Какой биньян?',
      mastered: 'Выучено',
      streak: 'Серия',
      accuracy: 'Точность',
      correct: 'Верно!',
      wrong: 'Неверно',
      timeUp: 'Время вышло',
      inWords: 'В словах',
      next: 'Дальше',
      reset: 'Сбросить прогресс биньянов',
      resetConfirm: 'Сбросить прогресс биньянов? Слова и инфинитивы не изменятся.',
      settingsTitle: 'Настройки режима',
      settingTimer: 'Таймер на вопрос (10 с)',
      settingNikud: 'Никкуд',
      settingTranslit: 'Транслитерация',
      close: 'Закрыть',
      settings: 'Настройки',
      secondsShort: 'с',
      themeDark: 'Тёмная тема',
      themeLight: 'Светлая тема'
    },
    en: {
      appTitle: 'Hebrew · binyanim',
      allVerbs: 'All verbs',
      fromWords: 'Learned in Words',
      learnedBadge: '✓ learned in Words',
      packBadge: 'Verb from the pack',
      question: 'Which binyan?',
      mastered: 'Mastered',
      streak: 'Streak',
      accuracy: 'Accuracy',
      correct: 'Correct!',
      wrong: 'Not quite',
      timeUp: 'Time is up',
      inWords: 'In Words',
      next: 'Next',
      reset: 'Reset binyan progress',
      resetConfirm: 'Reset binyan progress? Words and Infinitives progress stay untouched.',
      settingsTitle: 'Mode settings',
      settingTimer: 'Timer per question (10 s)',
      settingNikud: 'Niqqud',
      settingTranslit: 'Transliteration',
      close: 'Close',
      settings: 'Settings',
      secondsShort: 's',
      themeDark: 'Dark theme',
      themeLight: 'Light theme'
    }
  };

  var currentLang = 'ru';
  var settings = { timer: false, nikud: true, translit: true };
  var stats = {};
  var poolMode = 'all';
  var current = null;
  var answered = false;
  var chosenKey = null;
  var timedOut = false;
  var session = { ok: 0, total: 0, streak: 0 };
  var timerId = null;
  var timerDeadline = 0;
  var timeLeft = TIMER_SECONDS;

  var sourceBar = document.getElementById('source-bar');
  var statsRow = document.getElementById('stats-row');
  var optionsBox = document.getElementById('options');
  var feedbackBox = document.getElementById('feedback');
  var themeBtn = document.getElementById('btn-theme');
  var settingsBtn = document.getElementById('btn-settings');
  var settingsSheet = document.getElementById('settings-sheet');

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
    var ownLang = readString(LS_LANG, '');
    if (ownLang !== 'en' && ownLang !== 'ru') {
      var sharedLang = readString('hebrew_verbs_v1_lang', '');
      if (sharedLang !== 'en' && sharedLang !== 'ru') sharedLang = readString('hebrew_v3_lang', '');
      if (sharedLang !== 'en' && sharedLang !== 'ru') sharedLang = readString('hebrew_index_lang_v1', '');
      ownLang = (sharedLang === 'en' || sharedLang === 'ru') ? sharedLang : 'ru';
    }
    currentLang = ownLang === 'en' ? 'en' : 'ru';

    var savedSettings = readJSON(LS_SETTINGS, {});
    if (!savedSettings || typeof savedSettings !== 'object') savedSettings = {};
    settings = {
      timer: !!savedSettings.timer,
      nikud: savedSettings.nikud !== false,
      translit: savedSettings.translit !== false
    };

    var savedStats = readJSON(LS_STATS, {});
    stats = savedStats && typeof savedStats === 'object' && !Array.isArray(savedStats) ? savedStats : {};

    var learned = readJSON(LS_WORDS_LEARNED, []);
    var learnedSet = {};
    if (Array.isArray(learned)) {
      learned.forEach(function (k) { learnedSet[k] = true; });
    }
    VERBS.forEach(function (v) {
      v.fromWords = !!learnedSet[v.key + '|verb'];
    });
  }

  function saveSettings() {
    writeJSON(LS_SETTINGS, settings);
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

  function buildOptions(verb) {
    var others = shuffle(BINYANS.filter(function (b) {
      return b.id !== verb.binyan;
    }).map(function (b) { return b.id; }));
    return shuffle([verb.binyan].concat(others.slice(0, 3)));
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

  function newQuestion() {
    var verb = pickVerb();
    current = { verb: verb, options: buildOptions(verb) };
    answered = false;
    chosenKey = null;
    timedOut = false;
    timeLeft = TIMER_SECONDS;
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

  function displayPresent(v) {
    return settings.nikud ? v.presentNikud : v.present;
  }

  function displayInf(v) {
    return settings.nikud ? v.infNikud : v.inf;
  }

  function stopTimer() {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function renderTimer() {
    var box = document.getElementById('timer-box');
    if (!settings.timer || answered) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    document.getElementById('timer-text').textContent = Math.ceil(timeLeft) + ' ' + t('secondsShort');
    document.getElementById('timer-fill').style.width = Math.max(0, Math.min(100, timeLeft / TIMER_SECONDS * 100)) + '%';
  }

  function startTimer() {
    stopTimer();
    if (!settings.timer || answered) {
      renderTimer();
      return;
    }
    timeLeft = TIMER_SECONDS;
    timerDeadline = Date.now() + TIMER_SECONDS * 1000;
    renderTimer();
    timerId = setInterval(function () {
      if (answered) {
        stopTimer();
        renderTimer();
        return;
      }
      timeLeft = Math.max(0, (timerDeadline - Date.now()) / 1000);
      if (timeLeft <= 0) {
        renderTimer();
        onTimeout();
        return;
      }
      renderTimer();
    }, 100);
  }

  function noteWrong(v) {
    var s = stats[v.key] || { ok: 0, bad: 0, streak: 0 };
    s.bad = (s.bad || 0) + 1;
    s.streak = 0;
    session.total++;
    session.streak = 0;
    stats[v.key] = s;
    writeJSON(LS_STATS, stats);
  }

  function onTimeout() {
    if (answered) return;
    stopTimer();
    answered = true;
    chosenKey = null;
    timedOut = true;
    noteWrong(current.verb);
    renderChrome();
    renderOptions();
    renderFeedback();
    renderTimer();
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
    document.getElementById('prompt-hebrew').textContent = displayPresent(v);
    var translit = document.getElementById('prompt-translit');
    translit.hidden = !settings.translit;
    translit.textContent = settings.translit ? presentTranslitOf(v) : '';
    document.getElementById('prompt-gloss').textContent = glossOf(v);
    document.getElementById('question-label').textContent = t('question');
  }

  function renderOptions() {
    optionsBox.innerHTML = '';
    current.options.forEach(function (id) {
      var b = BINYAN_BY_ID[id];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option';
      btn.dataset.key = id;
      btn.textContent = b ? b.name : id;
      if (answered) {
        btn.disabled = true;
        if (id === current.verb.binyan) btn.classList.add('correct');
        else if (id === chosenKey) btn.classList.add('wrong');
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
    var ok = chosenKey === v.binyan;
    var b = BINYAN_BY_ID[v.binyan];
    feedbackBox.hidden = false;
    feedbackBox.className = 'feedback ' + (ok ? 'ok' : 'bad');
    document.getElementById('feedback-title').textContent = timedOut ? t('timeUp') : (ok ? t('correct') : t('wrong'));
    document.getElementById('feedback-answer').textContent = b ? b.name : v.binyan;
    document.getElementById('feedback-rule').innerHTML =
      '<span class="heb" dir="rtl" lang="he">' + displayPresent(v) + '</span>' +
      '<span class="arr">→</span>' +
      '<span class="heb" dir="rtl" lang="he">' + displayInf(v) + '</span>';
    var tr = document.getElementById('feedback-tr');
    tr.hidden = !settings.translit;
    tr.textContent = settings.translit ? translitOf(v) : '';
    var pair = t('inWords') + ': ' + displayPresent(v);
    if (settings.translit) pair += ' · ' + presentTranslitOf(v);
    pair += ' · ' + glossOf(v);
    document.getElementById('feedback-pair').textContent = pair;
    document.getElementById('btn-next').textContent = t('next');
  }

  function renderAll() {
    renderChrome();
    renderPrompt();
    renderOptions();
    renderFeedback();
    renderTimer();
  }

  function choose(key) {
    if (answered) return;
    if (!BINYAN_BY_ID[key]) return;
    stopTimer();
    answered = true;
    chosenKey = key;
    timedOut = false;
    var v = current.verb;
    if (key === v.binyan) {
      var s = stats[v.key] || { ok: 0, bad: 0, streak: 0 };
      s.ok = (s.ok || 0) + 1;
      s.streak = (s.streak || 0) + 1;
      session.ok++;
      session.streak++;
      session.total++;
      stats[v.key] = s;
      writeJSON(LS_STATS, stats);
    } else {
      noteWrong(v);
    }
    renderChrome();
    renderOptions();
    renderFeedback();
    renderTimer();
  }

  function showNewQuestion() {
    stopTimer();
    newQuestion();
    renderPrompt();
    renderOptions();
    renderFeedback();
    renderTimer();
    startTimer();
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
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var value = t(el.dataset.i18n);
      if (value !== undefined) el.textContent = value;
    });
    document.querySelectorAll('.flag-btn').forEach(function (b) {
      var active = b.dataset.lang === currentLang;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    settingsBtn.title = t('settings');
    settingsBtn.setAttribute('aria-label', t('settings'));
    document.getElementById('settings-close').setAttribute('aria-label', t('close'));
  }

  function setLang(code) {
    if (code !== 'ru' && code !== 'en') return;
    if (code === currentLang) return;
    currentLang = code;
    writeString(LS_LANG, code);
    applyLanguage();
    applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light', false);
    renderAll();
  }

  function syncSettingsUI() {
    document.getElementById('set-timer').checked = !!settings.timer;
    document.getElementById('set-nikud').checked = !!settings.nikud;
    document.getElementById('set-translit').checked = !!settings.translit;
  }

  function openSettings() {
    syncSettingsUI();
    settingsSheet.hidden = false;
  }

  function closeSettings() {
    settingsSheet.hidden = true;
  }

  function onSettingChange() {
    saveSettings();
    if (!settings.timer) stopTimer();
    if (settings.timer && !answered && timerId === null) {
      startTimer();
    }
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
    settingsBtn.addEventListener('click', openSettings);
    document.getElementById('settings-close').addEventListener('click', closeSettings);
    settingsSheet.addEventListener('click', function (e) {
      if (e.target === settingsSheet) closeSettings();
    });
    document.getElementById('set-timer').addEventListener('change', function (e) {
      settings.timer = e.target.checked;
      onSettingChange();
    });
    document.getElementById('set-nikud').addEventListener('change', function (e) {
      settings.nikud = e.target.checked;
      onSettingChange();
    });
    document.getElementById('set-translit').addEventListener('change', function (e) {
      settings.translit = e.target.checked;
      onSettingChange();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !settingsSheet.hidden) closeSettings();
    });
    sourceBar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-source]');
      if (!b || b.disabled) return;
      stopTimer();
      poolMode = b.dataset.source === 'words' ? 'words' : 'all';
      current = null;
      newQuestion();
      renderAll();
      startTimer();
    });
    optionsBox.addEventListener('click', function (e) {
      var b = e.target.closest('.option');
      if (b) choose(b.dataset.key);
    });
    document.getElementById('btn-next').addEventListener('click', showNewQuestion);
    document.getElementById('btn-reset').addEventListener('click', function () {
      if (!window.confirm(t('resetConfirm'))) return;
      stopTimer();
      stats = {};
      session = { ok: 0, total: 0, streak: 0 };
      writeJSON(LS_STATS, stats);
      newQuestion();
      renderAll();
      startTimer();
    });
  }

  loadSettings();
  applyLanguage();
  applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light', false);
  bindEvents();
  newQuestion();
  renderAll();
  startTimer();
})();
