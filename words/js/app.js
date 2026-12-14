const POS_ORDER = ['noun', 'verb', 'adj', 'adv', 'num', 'pron', 'part', 'prep', 'interj', 'conj'];
const LEVELS = [1, 2, 3, 4, 5];
const SOFIYOT = { 'מ': 'ם', 'כ': 'ך', 'פ': 'ף', 'נ': 'ן', 'צ': 'ץ' };
const NIKUD_RE = /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/g;

VOCABULARY.forEach(function (w) { w.key = w.hebrew + '|' + w.pos; });
const WORD_BY_KEY = {};
VOCABULARY.forEach(function (w) { WORD_BY_KEY[w.key] = w; });


const LS = {
  learned: 'hebrew_v3_learned',
  stats: 'hebrew_v3_stats',
  selected: 'hebrew_v3_selected',
  sort: 'hebrew_v3_sort',
  pos: 'hebrew_v3_pos',
  level: 'hebrew_v3_level',
  history: 'hebrew_v3_history',
  lang: 'hebrew_v3_lang',
  kb: 'hebrew_v3_keyboard',
  theme: 'hebrew_theme_v1',
  emoji: 'hebrew_v3_emoji',
  translit: 'hebrew_v3_translit',
  rev: 'hebrew_v3_reverse',
  script: 'hebrew_v3_script'
};

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const val = JSON.parse(raw);
    return val === null || val === undefined ? fallback : val;
  } catch (e) { return fallback; }
}
function readString(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : raw;
  } catch (e) { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(key, value); } catch (e) {}
}
function writeJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
}
function loadSet(key) {
  const arr = readJSON(key, []);
  return new Set(Array.isArray(arr) ? arr : []);
}
function saveSet(key, set) {
  writeJSON(key, [...set]);
}

let learned = new Set([...loadSet(LS.learned)].filter(function (k) { return WORD_BY_KEY[k]; }));
let selected = new Set([...loadSet(LS.selected)].filter(function (k) { return WORD_BY_KEY[k]; }));
let stats = readJSON(LS.stats, {});
if (!stats || typeof stats !== 'object') stats = {};
let history = readJSON(LS.history, {});
if (!history || typeof history !== 'object') history = {};

let dictSort = readString(LS.sort, 'default');
function loadFilter(key, allowed) {
  let raw = null;
  try { raw = localStorage.getItem(key); } catch (e) {}
  if (raw === null || raw === '') return new Set();
  let val;
  try { val = JSON.parse(raw); } catch (e) { val = raw; }
  if (val === 'all' || val === null) return new Set();
  const list = Array.isArray(val) ? val : [val];
  return new Set(list.filter(function (v) { return allowed.indexOf(v) !== -1; }));
}
let posFilter = loadFilter(LS.pos, POS_ORDER);
let levelFilter = loadFilter(LS.level, LEVELS);

let currentLang = readString(LS.lang, 'ru') === 'en' ? 'en' : 'ru';
let themeMode = readString(LS.theme, 'system');
if (themeMode !== 'light' && themeMode !== 'dark' && themeMode !== 'system') themeMode = 'system';
let currentTheme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
let translitOn = readString(LS.translit, '0') === '1';
let currentSubTab = 'train';
let activeFilterContext = 'learn';
let keyboardOpen = loadKeyboard();
let showEmoji = readString(LS.emoji, '1') !== '0';
let reverseMode = readString(LS.rev, '0') === '1';
let reverseScript = (function () {
  const v = readString(LS.script, 'plain');
  return v === 'nikud' || v === 'cursive' ? v : 'plain';
})();
let toastTimer = null;
let reviewLocked = false;

let currentLearnWord = null;
let currentCells = [];
let correctionMode = false;
let reviewQueue = [];
let currentReviewWord = null;
let wordSearch = '';

const dirty = { learn: true, words: true, progress: true, review: true };
function markAllDirty() {
  dirty.learn = dirty.words = dirty.progress = dirty.review = true;
}

function loadKeyboard() {
  const raw = readString(LS.kb, '');
  if (raw === '1') return true;
  if (raw === '0') return false;
  return !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches);
}


const I18N = {
  ru: {
    appTitle: 'Иврит · {n} слов',
    tabLearn: 'Обучение',
    tabReview: 'Проверка',
    subtabTrain: 'Тренировка',
    subtabWords: 'Слова',
    subtabProgress: 'Прогресс',
    learnSubtitle: 'Введи слово по буквам справа налево',
    check: 'Проверить',
    emptyReviewTitle: 'Пока нечего проверять',
    emptyReviewText: 'Сначала выучи хотя бы одно слово в режиме «Обучение». Затем здесь можно будет проверить свою память.',
    emptyWordsTitle: 'Ничего не найдено',
    emptyWordsText: 'Измени фильтр или поисковый запрос.',
    reset: 'Сбросить прогресс',
    resetConfirm: 'Сбросить весь прогресс? Выученные слова, статистика и история будут удалены.',
    learnError: 'Красные клетки — ошибки. Исправь только их.',
    trainSelectedNew: 'Выбрано: {n}, из них новых: {k}',
    trainAll: 'Тренируем выученные: {n}',
    noSelectedTitle: 'Нет выбранных слов',
    noSelectedText: 'Выбранные слова не подходят под текущий фильтр. Сбрось фильтр или выбери другие слова.',
    allLearned: 'Все {n} слов выучены!',
    allLearnedTitle: 'Все слова выучены!',
    allLearnedText: 'Отличная работа! Можно повторить слова в разделе «Проверка» или сбросить прогресс.',
    greatRepeat: 'Отлично! Повтори вслух:',
    ttsUnavailable: 'Озвучка недоступна в этом браузере',
    playSound: 'Озвучить',
    keyboardTitle: 'Клавиатура',
    keyboardHide: 'Скрыть клавиатуру',
    resetFilter: 'Сбросить фильтр',
    emptyFilterTitle: 'В этой категории пока нет слов',
    emptyFilterText: 'Выучите слова этой категории или сбросьте фильтр.',
    allCategoryTitle: 'Категория выучена',
    allCategoryText: 'Все слова этой категории выучены. Смените фильтр или сбросьте его.',
    allCategoryLearned: 'Все слова этой категории выучены',
    dirNormal: 'Перевод → Иврит',
    dirReverse: 'Иврит → Перевод',
    scriptPlain: 'Обычный',
    scriptNikud: 'Никуд',
    scriptCursive: 'Прописной',
    modeTitle: 'Режим',
    modeBtn: 'Режим',
    directionTitle: 'Направление',
    scriptTitle: 'Шрифт',
    showAnswer: 'Показать ответ',
    searchPlaceholder: 'Поиск по слову или переводу',
    sortDefault: 'По порядку',
    sortWorst: 'Сложные сначала',
    sortBest: 'Лёгкие сначала',
    progressMapTitle: 'Карта по категориям',
    progressHistoryTitle: 'История',
    chartNew: 'Новые слова по дням',
    chartAccuracy: 'Точность по дням',
    statLearned: 'Выучено',
    statStreak: 'Серия',
    statAccuracy: 'Точность',
    daysShort: 'дн.',
    noData: 'Пока нет данных',
    total: 'всего',
    newBadge: 'новое',
    modalCorrect: 'Отлично!',
    legendGood: '≥ 80%',
    legendMid: '50–79%',
    legendBad: '< 50%',
    filtersBtn: 'Фильтры',
    filtersTitle: 'Фильтры',
    posTitle: 'Часть речи',
    levelTitle: 'Уровень',
    allPos: 'Все части речи',
    allLevels: 'Все уровни',
    showN: 'Показать {n}',
    settingsTitle: 'Настройки',
    themeTitle: 'Тема',
    themeLightShort: 'Светлая',
    themeDarkShort: 'Тёмная',
    themeSystem: 'Системная',
    displayTitle: 'Отображение',
    settingEmoji: 'Эмодзи',
    settingTranslit: 'Транслитерация',
    langTitle: 'Язык интерфейса',
    close: 'Закрыть',
    selectAll: '✓ Выбрать всё',
    clearAll: '✕ Снять',
    level: 'Уровень',
    posAll: 'Все'
  },
  en: {
    appTitle: 'Hebrew · {n} words',
    tabLearn: 'Learn',
    tabReview: 'Review',
    subtabTrain: 'Practice',
    subtabWords: 'Words',
    subtabProgress: 'Progress',
    learnSubtitle: 'Type the word letter by letter from right to left',
    check: 'Check',
    emptyReviewTitle: 'Nothing to review yet',
    emptyReviewText: 'Learn at least one word in the “Learn” section first, then come back to test your memory.',
    emptyWordsTitle: 'Nothing found',
    emptyWordsText: 'Change the filter or the search query.',
    reset: 'Reset progress',
    resetConfirm: 'Reset all progress? Learned words, statistics and history will be deleted.',
    learnError: 'Red cells are mistakes. Fix only those.',
    trainSelectedNew: 'Selected: {n}, new: {k}',
    trainAll: 'Practicing learned words: {n}',
    noSelectedTitle: 'No selected words',
    noSelectedText: 'The selected words do not match the current filter. Reset the filter or select other words.',
    allLearned: 'All {n} words learned!',
    allLearnedTitle: 'All words learned!',
    allLearnedText: 'Great job! Review the words in the “Review” section or reset your progress.',
    greatRepeat: 'Correct! Say it out loud:',
    ttsUnavailable: 'Speech is not available in this browser',
    playSound: 'Play sound',
    keyboardTitle: 'Keyboard',
    keyboardHide: 'Hide keyboard',
    resetFilter: 'Reset filter',
    emptyFilterTitle: 'No words in this category yet',
    emptyFilterText: 'Learn words in this category or reset the filter.',
    allCategoryTitle: 'Category complete',
    allCategoryText: 'All words in this category are learned. Change or reset the filter.',
    allCategoryLearned: 'All words in this category are learned',
    dirNormal: 'Translation → Hebrew',
    dirReverse: 'Hebrew → Translation',
    scriptPlain: 'Print',
    scriptNikud: 'Niqqud',
    scriptCursive: 'Cursive',
    modeTitle: 'Mode',
    modeBtn: 'Mode',
    directionTitle: 'Direction',
    scriptTitle: 'Script',
    showAnswer: 'Show answer',
    searchPlaceholder: 'Search by word or meaning',
    sortDefault: 'In order',
    sortWorst: 'Hardest first',
    sortBest: 'Easiest first',
    progressMapTitle: 'Category map',
    progressHistoryTitle: 'History',
    chartNew: 'New words per day',
    chartAccuracy: 'Accuracy per day',
    statLearned: 'Learned',
    statStreak: 'Streak',
    statAccuracy: 'Accuracy',
    daysShort: 'd',
    noData: 'No data yet',
    total: 'total',
    newBadge: 'new',
    modalCorrect: 'Correct!',
    legendGood: '≥ 80%',
    legendMid: '50–79%',
    legendBad: '< 50%',
    filtersBtn: 'Filters',
    filtersTitle: 'Filters',
    posTitle: 'Part of speech',
    levelTitle: 'Level',
    allPos: 'All parts of speech',
    allLevels: 'All levels',
    showN: 'Show {n}',
    settingsTitle: 'Settings',
    themeTitle: 'Theme',
    themeLightShort: 'Light',
    themeDarkShort: 'Dark',
    themeSystem: 'System',
    displayTitle: 'Display',
    settingEmoji: 'Emoji',
    settingTranslit: 'Transliteration',
    langTitle: 'Interface language',
    close: 'Close',
    selectAll: '✓ Select all',
    clearAll: '✕ Clear',
    level: 'Level',
    posAll: 'All'
  }
};

const POS_FULL = {
  ru: {
    noun: 'Существительные', verb: 'Глаголы', adj: 'Прилагательные',
    adv: 'Наречия', num: 'Числительные', pron: 'Местоимения',
    part: 'Частицы', prep: 'Предлоги', interj: 'Междометия', conj: 'Союзы'
  },
  en: {
    noun: 'Nouns', verb: 'Verbs', adj: 'Adjectives',
    adv: 'Adverbs', num: 'Numerals', pron: 'Pronouns',
    part: 'Particles', prep: 'Prepositions', interj: 'Interjections', conj: 'Conjunctions'
  }
};

const LEVEL_NAME = {
  ru: { 1: 'База', 2: 'Простое', 3: 'Среднее', 4: 'Сложное', 5: 'Редкое' },
  en: { 1: 'Basics', 2: 'Simple', 3: 'Medium', 4: 'Hard', 5: 'Rare' }
};

function t(key, vars) {
  const dict = I18N[currentLang] || I18N.ru;
  let out = dict[key] !== undefined ? dict[key] : I18N.ru[key];
  if (out === undefined) out = key;
  if (vars) {
    Object.keys(vars).forEach(function (k) {
      out = out.split('{' + k + '}').join(String(vars[k]));
    });
  }
  return out;
}
function posFull(pos) {
  return (POS_FULL[currentLang] || POS_FULL.ru)[pos] || pos;
}
function levelName(level) {
  return (LEVEL_NAME[currentLang] || LEVEL_NAME.ru)[level] || String(level);
}
function meaningFor(word) {
  return currentLang === 'ru' ? word.ru : word.en;
}
function translitFor(word) {
  return currentLang === 'ru' ? word.translit : word.translitEn;
}
function wordsLabel(n) {
  if (currentLang === 'en') return n + (n === 1 ? ' word' : ' words');
  const m10 = n % 10, m100 = n % 100;
  let w = 'слов';
  if (m10 === 1 && m100 !== 11) w = 'слово';
  else if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) w = 'слова';
  return n + ' ' + w;
}


function getWordStats(key) {
  const s = stats[key] || { c: 0, w: 0 };
  const total = s.c + s.w;
  const rate = total > 0 ? Math.round(s.c / total * 100) : null;
  return { c: s.c, w: s.w, total: total, rate: rate };
}
function recordResult(key, correct) {
  if (!stats[key]) stats[key] = { c: 0, w: 0 };
  if (correct) stats[key].c++;
  else stats[key].w++;
  writeJSON(LS.stats, stats);
  bumpHistory(correct ? 'c' : 'w');
  dirty.words = true;
  dirty.progress = true;
}
function rateColor(rate) {
  if (rate === null || rate === undefined) return 'var(--muted)';
  if (rate >= 80) return 'var(--olive)';
  if (rate >= 50) return 'var(--acc-mid)';
  return 'var(--danger)';
}
function accuracyClass(rate) {
  if (rate === null) return '';
  if (rate >= 80) return 'ok';
  if (rate >= 50) return 'mid';
  return 'bad';
}


function todayKey() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function bumpHistory(field) {
  const k = todayKey();
  if (!history[k]) history[k] = { n: 0, c: 0, w: 0 };
  history[k][field] = (history[k][field] || 0) + 1;
  writeJSON(LS.history, history);
}
function lastDates(count) {
  const out = [];
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  for (let i = count - 1; i >= 0; i--) {
    const x = new Date(d);
    x.setDate(d.getDate() - i);
    out.push(x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'));
  }
  return out;
}
function historyStreak() {
  const active = function (k) {
    const h = history[k];
    return !!h && ((h.n || 0) + (h.c || 0) + (h.w || 0) > 0);
  };
  const dates = lastDates(400);
  let i = dates.length - 1;
  if (!active(dates[i])) i--;
  let streak = 0;
  while (i >= 0 && active(dates[i])) { streak++; i--; }
  return streak;
}
function historyAccuracy(days) {
  const dates = lastDates(days);
  let c = 0, w = 0;
  dates.forEach(function (k) {
    const h = history[k];
    if (h) { c += h.c || 0; w += h.w || 0; }
  });
  const total = c + w;
  return total > 0 ? Math.round(c / total * 100) : null;
}


function posMatches(word) {
  return posFilter.size === 0 || posFilter.has(word.pos);
}
function levelMatches(word) {
  return levelFilter.size === 0 || levelFilter.has(word.level);
}
function filteredWords() {
  return VOCABULARY.filter(function (w) { return posMatches(w) && levelMatches(w); });
}
function filteredLearnedWords() {
  return filteredWords().filter(function (w) { return learned.has(w.key); });
}
function trainPool() {
  const pool = filteredWords();
  if (selected.size > 0) return pool.filter(function (w) { return selected.has(w.key); });
  return pool.filter(function (w) { return learned.has(w.key); });
}
function hasActiveFilter() {
  return posFilter.size > 0 || levelFilter.size > 0;
}
function countPos(pos) {
  return VOCABULARY.filter(function (w) {
    return levelMatches(w) && (pos === null || w.pos === pos);
  }).length;
}
function countLevel(level) {
  return VOCABULARY.filter(function (w) {
    return posMatches(w) && (level === null || w.level === level);
  }).length;
}


let voices = [];
let heVoice = null;
let ruVoice = null;
let enVoice = null;
let anyVoice = null;
let pendingSpeak = null;
let currentAudio = null;

function findVoice(langRe, nameRe) {
  return voices.find(function (v) { return langRe.test(v.lang || ''); }) ||
         voices.find(function (v) { return nameRe.test(v.name || ''); }) || null;
}
function refreshVoices() {
  if (!('speechSynthesis' in window)) return;
  try { voices = speechSynthesis.getVoices() || []; }
  catch (e) { voices = []; }
  heVoice = findVoice(/^he([-_]|$)/i, /hebrew/i);
  ruVoice = findVoice(/^ru([-_]|$)/i, /russian/i);
  enVoice = findVoice(/^en[-_]?us/i, /english/i) || findVoice(/^en([-_]|$)/i, /english/i);
  anyVoice = voices.find(function (v) { return v.default; }) || voices[0] || null;
}
if ('speechSynthesis' in window) {
  refreshVoices();
  if (typeof speechSynthesis.addEventListener === 'function') {
    speechSynthesis.addEventListener('voiceschanged', refreshVoices);
  } else {
    speechSynthesis.onvoiceschanged = refreshVoices;
  }
  const unlockTTS = function () {
    try { speechSynthesis.resume(); } catch (e) {}
    refreshVoices();
    document.removeEventListener('pointerdown', unlockTTS);
    document.removeEventListener('touchstart', unlockTTS);
    document.removeEventListener('keydown', unlockTTS);
  };
  document.addEventListener('pointerdown', unlockTTS, { passive: true });
  document.addEventListener('touchstart', unlockTTS, { passive: true });
  document.addEventListener('keydown', unlockTTS);
}

function showToast(text) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1900);
}

function speakText(text, lang, voice, rate) {
  if (!('speechSynthesis' in window)) return false;
  try {
    speechSynthesis.cancel();
    if (speechSynthesis.paused) speechSynthesis.resume();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    if (voice) u.voice = voice;
    u.rate = rate;
    u.pitch = 1;
    speechSynthesis.speak(u);
    return true;
  } catch (e) { return false; }
}

function speakWithVoice(word, slow, isRetry) {
  if (!word) return;
  if (!('speechSynthesis' in window)) {
    showToast(t('ttsUnavailable'));
    return;
  }
  refreshVoices();
  if (!voices.length) {
    if (isRetry) { showToast(t('ttsUnavailable')); return; }
    pendingSpeak = { word: word, slow: slow };
    setTimeout(function () {
      const p = pendingSpeak;
      pendingSpeak = null;
      if (p) speakWithVoice(p.word, p.slow, true);
    }, 350);
    return;
  }
  const rate = slow ? 0.75 : 1;
  let text, lang, voice;
  if (heVoice) {
    text = word.hebrew;
    lang = 'he-IL';
    voice = heVoice;
  } else if (currentLang === 'ru' && ruVoice) {
    text = word.translit;
    lang = 'ru-RU';
    voice = ruVoice;
  } else if (enVoice) {
    text = word.translitEn;
    lang = 'en-US';
    voice = enVoice;
  } else if (ruVoice) {
    text = word.translit;
    lang = 'ru-RU';
    voice = ruVoice;
  } else {
    text = word.translitEn;
    lang = (anyVoice && anyVoice.lang) ? anyVoice.lang : 'en-US';
    voice = anyVoice;
  }
  speakText(text, lang, voice, rate);
}

function stopAudio() {
  if (currentAudio) {
    try { currentAudio.pause(); currentAudio.currentTime = 0; } catch (e) {}
    currentAudio = null;
  }
  if ('speechSynthesis' in window) {
    try { speechSynthesis.cancel(); } catch (e) {}
  }
}

function playWord(word, slow) {
  if (!word) return;
  stopAudio();
  if (word.audio) {
    try {
      const audio = new Audio(word.audio);
      audio.playbackRate = slow ? 0.75 : 1;
      currentAudio = audio;
      const started = audio.play();
      if (started && started.catch) {
        started.catch(function () { speakWithVoice(word, slow); });
      }
      return;
    } catch (e) {}
  }
  speakWithVoice(word, slow);
}


function updateProgress() {
  const total = VOCABULARY.length;
  const learnedCount = learned.size;
  document.getElementById('progress-fill').style.width = (learnedCount / total * 100) + '%';
  document.getElementById('progress-text').textContent = learnedCount + ' / ' + total;
  document.getElementById('review-count').textContent = learnedCount;
  document.title = t('appTitle', { n: total });
  const title = document.getElementById('app-title');
  if (title) title.textContent = t('appTitle', { n: total });
}

function setI18nText(el, key) {
  if (!el) return;
  el.dataset.i18n = key;
  el.textContent = t(key);
}


function openSheet(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('show');
  el.setAttribute('aria-hidden', 'false');
  document.body.classList.add('sheet-open');
}
function closeSheet(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('show');
  el.setAttribute('aria-hidden', 'true');
  if (!document.querySelector('.sheet.show')) document.body.classList.remove('sheet-open');
}
function closeAllSheets() {
  document.querySelectorAll('.sheet.show').forEach(function (el) {
    el.classList.remove('show');
    el.setAttribute('aria-hidden', 'true');
  });
  document.body.classList.remove('sheet-open');
}

function applyTheme(mode, persist) {
  themeMode = (mode === 'light' || mode === 'dark') ? mode : 'system';
  const resolved = themeMode === 'system'
    ? ((window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light')
    : themeMode;
  currentTheme = resolved;
  document.documentElement.setAttribute('data-theme', resolved);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#16120f' : '#f5ede0');
  if (persist) write(LS.theme, themeMode);
  updateThemeSeg();
}
function updateThemeSeg() {
  document.querySelectorAll('#theme-seg [data-theme-mode]').forEach(function (b) {
    b.classList.toggle('active', b.dataset.themeMode === themeMode);
  });
}
function updateLangSeg() {
  document.querySelectorAll('#lang-seg [data-lang]').forEach(function (b) {
    b.classList.toggle('active', b.dataset.lang === currentLang);
  });
}
function applyEmojiSetting() {
  document.documentElement.classList.toggle('hide-emoji', !showEmoji);
  const cb = document.getElementById('set-emoji');
  if (cb) cb.checked = showEmoji;
}
function setEmoji(on) {
  showEmoji = !!on;
  write(LS.emoji, showEmoji ? '1' : '0');
  applyEmojiSetting();
}
function setTranslit(on) {
  translitOn = !!on;
  write(LS.translit, translitOn ? '1' : '0');
  updateLearnTranslit();
  dirty.words = true;
  if (document.getElementById('screen-review').classList.contains('active') && currentSubTab === 'words') {
    renderWords();
  }
}
function updateLearnTranslit() {
  const el = document.getElementById('learn-translit');
  if (!el) return;
  if (translitOn && currentLearnWord) {
    el.textContent = translitFor(currentLearnWord);
    el.style.display = '';
  } else {
    el.textContent = '';
    el.style.display = 'none';
  }
}
function syncSettings() {
  const emoji = document.getElementById('set-emoji');
  if (emoji) emoji.checked = showEmoji;
  const translit = document.getElementById('set-translit');
  if (translit) translit.checked = translitOn;
  updateThemeSeg();
  updateLangSeg();
}

document.getElementById('btn-settings').addEventListener('click', function () {
  syncSettings();
  openSheet('settings-sheet');
});
document.getElementById('settings-close').addEventListener('click', function () { closeSheet('settings-sheet'); });
document.getElementById('filters-close').addEventListener('click', function () { closeSheet('filters-sheet'); });
if (document.getElementById('mode-close')) {
  document.getElementById('mode-close').addEventListener('click', function () { closeSheet('mode-sheet'); });
}
['filters-sheet', 'settings-sheet', 'mode-sheet'].forEach(function (id) {
  document.getElementById(id).addEventListener('click', function (e) {
    if (e.target === this) closeSheet(id);
  });
});
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') closeAllSheets();
});

document.getElementById('set-emoji').addEventListener('change', function (e) { setEmoji(e.target.checked); });
document.getElementById('set-translit').addEventListener('change', function (e) { setTranslit(e.target.checked); });
document.querySelectorAll('#theme-seg [data-theme-mode]').forEach(function (b) {
  b.addEventListener('click', function () { applyTheme(b.dataset.themeMode, true); });
});
document.querySelectorAll('#lang-seg [data-lang]').forEach(function (b) {
  b.addEventListener('click', function () { setLang(b.dataset.lang); });
});

if (window.matchMedia) {
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onChange = function () { if (themeMode === 'system') applyTheme('system', false); };
  if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onChange);
  else if (typeof mq.addListener === 'function') mq.addListener(onChange);
}


function renderFilterBars() {
  ['learn', 'train', 'words'].forEach(function (ctx) {
    const el = document.getElementById('filter-bar-' + ctx);
    if (!el) return;
    el.innerHTML = '';
    const pool = filteredWords();
    const info = document.createElement('div');
    info.className = 'filter-bar-info';
    const posText = posFilter.size === 0 ? t('posAll')
      : POS_ORDER.filter(function (p) { return posFilter.has(p); }).map(posFull).join(', ');
    const lvText = levelFilter.size === 0 ? t('allLevels')
      : LEVELS.filter(function (lv) { return levelFilter.has(lv); }).map(levelName).join(', ');
    info.textContent = posText + ' · ' + lvText;
    const count = document.createElement('span');
    count.className = 'filter-bar-count';
    count.textContent = wordsLabel(pool.length);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'filter-bar-btn';
    btn.textContent = t('filtersBtn');
    btn.addEventListener('click', function () { openFilters(ctx); });
    el.appendChild(info);
    el.appendChild(count);
    if (ctx === 'train') {
      const modeBtn = document.createElement('button');
      modeBtn.type = 'button';
      modeBtn.className = 'filter-bar-btn';
      modeBtn.textContent = t('modeBtn');
      modeBtn.addEventListener('click', function () { openSheet('mode-sheet'); });
      el.appendChild(modeBtn);
    }
    el.appendChild(btn);
  });
}

function openFilters(ctx) {
  activeFilterContext = ctx;
  renderFilterSheet();
  openSheet('filters-sheet');
}

function renderFilterSheet() {
  const grid = document.getElementById('filter-pos-grid');
  const levels = document.getElementById('filter-level-list');
  const actions = document.getElementById('filter-actions');
  const apply = document.getElementById('filter-apply');
  if (!grid || !levels || !actions || !apply) return;
  grid.innerHTML = '';
  levels.innerHTML = '';
  actions.innerHTML = '';

  function posOption(value, label, count) {
    const b = document.createElement('button');
    b.type = 'button';
    const on = value === null ? posFilter.size === 0 : posFilter.has(value);
    b.className = 'pos-option' + (on ? ' active' : '');
    const name = document.createElement('span');
    name.textContent = label;
    const n = document.createElement('span');
    n.className = 'n';
    n.textContent = String(count);
    b.appendChild(name);
    b.appendChild(n);
    b.addEventListener('click', function () { togglePosFilter(value); });
    grid.appendChild(b);
  }
  posOption(null, t('allPos'), countPos(null));
  POS_ORDER.forEach(function (pos) {
    posOption(pos, posFull(pos), countPos(pos));
  });

  function levelOption(value, label, count) {
    const b = document.createElement('button');
    b.type = 'button';
    const on = value === null ? levelFilter.size === 0 : levelFilter.has(value);
    if (value === null) b.className = 'level-option all' + (on ? ' active' : '');
    else b.className = 'level-option lv-' + value + (on ? ' active' : '');
    const dot = document.createElement('span');
    dot.className = 'dot';
    const name = document.createElement('span');
    name.textContent = label;
    const n = document.createElement('span');
    n.className = 'n';
    n.textContent = String(count);
    if (value === null) dot.style.background = 'var(--muted)';
    b.appendChild(dot);
    b.appendChild(name);
    b.appendChild(n);
    b.addEventListener('click', function () { toggleLevelFilter(value); });
    levels.appendChild(b);
  }
  levelOption(null, t('allLevels'), countLevel(null));
  LEVELS.forEach(function (lv) {
    levelOption(lv, levelName(lv), countLevel(lv));
  });

  if (activeFilterContext !== 'learn') {
    const all = document.createElement('button');
    all.type = 'button';
    all.className = 'dict-btn';
    all.textContent = t('selectAll');
    all.addEventListener('click', selectAllFiltered);
    actions.appendChild(all);
    const none = document.createElement('button');
    none.type = 'button';
    none.className = 'dict-btn';
    none.textContent = t('clearAll');
    none.addEventListener('click', clearFilteredSelection);
    actions.appendChild(none);
  }
  if (hasActiveFilter()) {
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'dict-btn';
    reset.textContent = t('resetFilter');
    reset.addEventListener('click', resetFilters);
    actions.appendChild(reset);
  }

  apply.textContent = t('showN', { n: wordsLabel(filteredWords().length) });
  apply.onclick = function () { closeSheet('filters-sheet'); };
}

function onFilterChanged() {
  reviewQueue = [];
  markAllDirty();
  afterFilterChange();
}
function togglePosFilter(value) {
  if (value === null) posFilter.clear();
  else if (posFilter.has(value)) posFilter.delete(value);
  else posFilter.add(value);
  saveSet(LS.pos, posFilter);
  onFilterChanged();
}
function toggleLevelFilter(value) {
  if (value === null) levelFilter.clear();
  else if (levelFilter.has(value)) levelFilter.delete(value);
  else levelFilter.add(value);
  saveSet(LS.level, levelFilter);
  onFilterChanged();
}
function resetFilters() {
  posFilter.clear();
  levelFilter.clear();
  saveSet(LS.pos, posFilter);
  saveSet(LS.level, levelFilter);
  onFilterChanged();
}
function afterFilterChange() {
  renderFilterBars();
  renderFilterSheet();
  if (document.getElementById('screen-learn').classList.contains('active')) renderLearnCard();
  else if (currentSubTab === 'train') renderReview();
  else if (currentSubTab === 'words') renderWords();
}

function applyFilter(pos, level) {
  posFilter = new Set(pos === 'all' ? [] : [pos]);
  levelFilter = new Set(level === 'all' ? [] : [level]);
  saveSet(LS.pos, posFilter);
  saveSet(LS.level, levelFilter);
  reviewQueue = [];
  markAllDirty();
  renderFilterBars();
  switchTab('learn');
}

function selectAllFiltered() {
  filteredWords().forEach(function (w) { selected.add(w.key); });
  saveSet(LS.selected, selected);
  reviewQueue = [];
  dirty.review = true;
  dirty.words = true;
  if (document.getElementById('screen-review').classList.contains('active')) {
    if (currentSubTab === 'words') renderWords();
    else if (currentSubTab === 'train') renderReview();
  }
}
function clearFilteredSelection() {
  filteredWords().forEach(function (w) { selected.delete(w.key); });
  saveSet(LS.selected, selected);
  reviewQueue = [];
  dirty.review = true;
  dirty.words = true;
  if (document.getElementById('screen-review').classList.contains('active')) {
    if (currentSubTab === 'words') renderWords();
    else if (currentSubTab === 'train') renderReview();
  }
}

document.getElementById('btn-learn-reset-filter').addEventListener('click', resetFilters);
document.getElementById('btn-train-reset-filter').addEventListener('click', resetFilters);
document.getElementById('btn-words-reset-filter').addEventListener('click', resetFilters);


function switchTab(name) {
  document.querySelectorAll('.tab').forEach(function (tEl) { tEl.classList.remove('active'); });
  document.querySelectorAll('main').forEach(function (m) { m.classList.remove('active'); });
  if (name === 'learn') {
    document.getElementById('tab-learn').classList.add('active');
    document.getElementById('screen-learn').classList.add('active');
    if (dirty.learn || !currentLearnWord) renderLearnCard();
  } else {
    document.getElementById('tab-review').classList.add('active');
    document.getElementById('screen-review').classList.add('active');
    switchSubTab(currentSubTab);
  }
  syncKeyboard();
}

function switchSubTab(name) {
  if (name !== 'train' && name !== 'words' && name !== 'progress') name = 'train';
  currentSubTab = name;
  document.querySelectorAll('.subtab').forEach(function (el) { el.classList.remove('active'); });
  document.getElementById('subtab-' + name).classList.add('active');
  document.getElementById('review-train').style.display = name === 'train' ? '' : 'none';
  document.getElementById('review-words').style.display = name === 'words' ? 'flex' : 'none';
  document.getElementById('review-progress').style.display = name === 'progress' ? 'flex' : 'none';
  if (name === 'train' && (dirty.review || !currentReviewWord)) renderReview();
  else if (name === 'words' && dirty.words) renderWords();
  else if (name === 'progress' && dirty.progress) renderProgress();
  syncKeyboard();
}

document.getElementById('tab-learn').addEventListener('click', function () { switchTab('learn'); });
document.getElementById('tab-review').addEventListener('click', function () { switchTab('review'); });
document.getElementById('subtab-train').addEventListener('click', function () { switchSubTab('train'); });
document.getElementById('subtab-words').addEventListener('click', function () { switchSubTab('words'); });
document.getElementById('subtab-progress').addEventListener('click', function () { switchSubTab('progress'); });


function renderLearnCard() {
  const pool = filteredWords();
  let next = null;
  for (let i = 0; i < pool.length; i++) {
    if (!learned.has(pool[i].key)) { next = pool[i]; break; }
  }

  const card = document.getElementById('learn-card');
  const empty = document.getElementById('learn-empty');
  const hint = document.getElementById('learn-hint');
  dirty.learn = false;

  if (!next) {
    currentLearnWord = null;
    correctionMode = false;
    card.style.display = 'none';
    card.classList.remove('enter');
    empty.style.display = 'flex';
    hint.textContent = '';
    updateLearnTranslit();
    const title = empty.querySelector('.empty-title');
    const text = empty.querySelector('.empty-text');
    const reset = document.getElementById('btn-learn-reset-filter');
    if (hasActiveFilter()) {
      setI18nText(title, 'allCategoryTitle');
      setI18nText(text, 'allCategoryText');
      reset.style.display = '';
      showToast(t('allCategoryLearned'));
    } else {
      setI18nText(title, 'allLearnedTitle');
      setI18nText(text, 'allLearnedText');
      reset.style.display = 'none';
      showToast(t('allLearned', { n: VOCABULARY.length }));
    }
    updateProgress();
    return;
  }

  card.style.display = '';
  empty.style.display = 'none';
  currentLearnWord = next;
  correctionMode = false;

  card.classList.remove('correct', 'wrong');
  document.getElementById('learn-emoji').textContent = currentLearnWord.emoji;
  document.getElementById('learn-en').textContent = meaningFor(currentLearnWord);
  updateLearnTranslit();
  hint.textContent = '';

  card.classList.remove('enter');
  void card.offsetWidth;
  card.classList.add('enter');
  setTimeout(function () { card.classList.remove('enter'); }, 350);

  buildCells(currentLearnWord.hebrew);
  updateProgress();
}

function buildCells(hebrew) {
  const container = document.getElementById('learn-cells');
  container.innerHTML = '';
  currentCells = [];
  [...hebrew].forEach(function (letter, i) {
    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'text';
    input.lang = 'he';
    input.dir = 'rtl';
    input.maxLength = 1;
    input.className = 'cell';
    input.dataset.index = i;
    input.autocomplete = 'off';
    input.setAttribute('aria-label', 'letter ' + (i + 1));
    container.appendChild(input);
    currentCells.push(input);
    attachCellHandler(input, i);
  });
  applyKbInputGuard();
  setTimeout(function () {
    if (currentCells[0]) focusNoScroll(currentCells[0]);
  }, 150);
}

function attachCellHandler(input, idx) {
  input.addEventListener('input', function () {
    const val = input.value;
    if (!val) return;
    let ch = [...val].pop();
    if (idx === currentCells.length - 1 && SOFIYOT[ch]) ch = SOFIYOT[ch];
    input.value = ch;
    input.classList.remove('wrong-cell', 'shake');

    if (correctionMode) {
      const expected = [...currentLearnWord.hebrew][idx];
      input.classList.toggle('wrong-cell', ch !== expected);
      const nextWrong = currentCells.findIndex(function (c) { return c.classList.contains('wrong-cell'); });
      if (nextWrong !== -1) {
        focusNoScroll(currentCells[nextWrong]);
        setTimeout(function () { try { currentCells[nextWrong].select(); } catch (e) {} }, 0);
        return;
      }
      input.blur();
      checkLearnAnswer();
      return;
    }

    const nextEmpty = currentCells.findIndex(function (c) { return !c.value; });
    if (nextEmpty !== -1) {
      focusNoScroll(currentCells[nextEmpty]);
      setTimeout(function () { try { currentCells[nextEmpty].select(); } catch (e) {} }, 0);
    } else {
      input.blur();
      checkLearnAnswer();
    }
  });

  input.addEventListener('keydown', function (e) {
    if (e.key === 'Backspace') {
      if (input.value === '') {
        if (idx - 1 >= 0) {
          const prev = currentCells[idx - 1];
          focusNoScroll(prev);
          prev.value = '';
          prev.classList.remove('wrong-cell', 'shake');
          e.preventDefault();
        }
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      checkLearnAnswer();
    }
  });

  input.addEventListener('focus', function () {
    setTimeout(function () {
      if (document.activeElement === input) input.select();
    }, 0);
  });
}

function checkLearnAnswer() {
  if (!currentLearnWord) return;
  const expected = [...currentLearnWord.hebrew];
  const allFilled = currentCells.every(function (c) { return c.value && c.value.length > 0; });
  if (!allFilled) {
    const firstEmpty = currentCells.findIndex(function (c) { return !c.value; });
    if (firstEmpty !== -1) focusNoScroll(currentCells[firstEmpty]);
    return;
  }

  const wrongIndices = [];
  for (let i = 0; i < currentCells.length; i++) {
    let val = currentCells[i].value;
    if (i === currentCells.length - 1 && SOFIYOT[val]) val = SOFIYOT[val];
    if (val !== expected[i]) wrongIndices.push(i);
  }

  if (wrongIndices.length === 0) {
    const card = document.getElementById('learn-card');
    card.classList.add('correct');
    if (navigator.vibrate) try { navigator.vibrate(50); } catch (e) {}
    learned.add(currentLearnWord.key);
    saveSet(LS.learned, learned);
    bumpHistory('n');
    correctionMode = false;
    dirty.words = true;
    dirty.progress = true;
    dirty.review = true;
    updateProgress();
    setTimeout(function () {
      if (learned.size >= VOCABULARY.length) {
        showModal('🎉', t('allLearned', { n: VOCABULARY.length }), '', '');
        setTimeout(renderLearnCard, 2500);
      } else {
        renderLearnCard();
      }
    }, 1200);
  } else {
    correctionMode = true;
    wrongIndices.forEach(function (i) {
      currentCells[i].classList.add('wrong-cell', 'shake');
    });
    const card = document.getElementById('learn-card');
    card.classList.add('wrong');
    if (navigator.vibrate) try { navigator.vibrate(30); } catch (e) {}
    document.getElementById('learn-hint').textContent = t('learnError');

    const firstWrong = wrongIndices[0];
    setTimeout(function () {
      currentCells.forEach(function (c) { c.classList.remove('shake'); });
      focusNoScroll(currentCells[firstWrong]);
      try { currentCells[firstWrong].select(); } catch (e) {}
    }, 450);
  }
}

document.getElementById('btn-audio-1').addEventListener('click', function () {
  if (currentLearnWord) playWord(currentLearnWord, false);
});
document.getElementById('btn-audio-slow').addEventListener('click', function () {
  if (currentLearnWord) playWord(currentLearnWord, true);
});


function buildReviewQueue() {
  const pool = trainPool();
  const out = pool.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
  }
  return out;
}

function updateReverseUI() {
  const normalBtn = document.getElementById('btn-dir-normal');
  const reverseBtn = document.getElementById('btn-dir-reverse');
  if (normalBtn) normalBtn.classList.toggle('active', !reverseMode);
  if (reverseBtn) reverseBtn.classList.toggle('active', reverseMode);
  const scriptBar = document.getElementById('rev-script-bar');
  if (scriptBar) scriptBar.style.display = reverseMode ? '' : 'none';
  const scriptTitle = document.getElementById('script-title');
  if (scriptTitle) scriptTitle.style.display = reverseMode ? '' : 'none';
  ['plain', 'nikud', 'cursive'].forEach(function (s) {
    const b = document.getElementById('btn-script-' + s);
    if (b) b.classList.toggle('active', reverseScript === s);
  });
}
function setReverseMode(on) {
  reverseMode = !!on;
  write(LS.rev, reverseMode ? '1' : '0');
  reviewQueue = [];
  dirty.review = true;
  updateReverseUI();
  syncKeyboard();
  renderReview();
}
function setReverseScript(script) {
  if (script !== 'plain' && script !== 'nikud' && script !== 'cursive') script = 'plain';
  reverseScript = script;
  write(LS.script, reverseScript);
  updateReverseUI();
  renderReview();
}

function showReviewEmpty(titleKey, textKey, showReset) {
  document.getElementById('review-empty').style.display = 'flex';
  document.getElementById('review-content').style.display = 'none';
  setI18nText(document.querySelector('#review-empty .empty-title'), titleKey);
  setI18nText(document.querySelector('#review-empty .empty-text'), textKey);
  document.getElementById('btn-train-reset-filter').style.display = showReset ? '' : 'none';
}

function renderReview() {
  updateProgress();
  dirty.review = false;
  if (learned.size === 0 && selected.size === 0) {
    showReviewEmpty('emptyReviewTitle', 'emptyReviewText', false);
    return;
  }

  const pool = trainPool();
  if (pool.length === 0) {
    if (selected.size > 0) {
      showReviewEmpty('noSelectedTitle', 'noSelectedText', hasActiveFilter());
    } else if (hasActiveFilter()) {
      showReviewEmpty('emptyFilterTitle', 'emptyFilterText', true);
    } else {
      showReviewEmpty('noSelectedTitle', 'noSelectedText', false);
    }
    return;
  }

  document.getElementById('review-empty').style.display = 'none';
  document.getElementById('review-content').style.display = 'block';
  updateTrainInfo();

  if (reviewQueue.length === 0) reviewQueue = buildReviewQueue();
  if (reviewQueue.length === 0) {
    showReviewEmpty('noSelectedTitle', 'noSelectedText', hasActiveFilter());
    return;
  }
  currentReviewWord = reviewQueue.shift();
  reviewLocked = false;
  const card = document.getElementById('review-card');
  card.classList.remove('correct', 'wrong');
  const enEl = document.getElementById('review-en');
  const prompt = document.getElementById('review-hebrew-prompt');
  const showBtn = document.getElementById('btn-review-show');
  const answerEl = document.getElementById('review-answer');
  const input = document.getElementById('review-input');
  document.getElementById('review-emoji').textContent = currentReviewWord.emoji;
  input.value = '';
  input.classList.remove('shake');
  answerEl.textContent = '';

  if (reverseMode) {
    enEl.style.display = 'none';
    showBtn.style.display = '';
    prompt.style.display = '';
    prompt.textContent = reverseScript === 'nikud'
      ? (currentReviewWord.hebrewNikud || currentReviewWord.hebrew)
      : currentReviewWord.hebrew;
    prompt.classList.toggle('is-cursive', reverseScript === 'cursive');
    prompt.classList.toggle('is-nikud', reverseScript === 'nikud');
    input.lang = currentLang === 'ru' ? 'ru' : 'en';
    input.dir = 'ltr';
    input.style.direction = 'ltr';
    answerEl.style.direction = 'ltr';
  } else {
    enEl.style.display = '';
    enEl.textContent = meaningFor(currentReviewWord);
    showBtn.style.display = 'none';
    prompt.style.display = 'none';
    prompt.textContent = '';
    prompt.classList.remove('is-cursive', 'is-nikud');
    input.lang = 'he';
    input.dir = 'rtl';
    input.style.direction = 'rtl';
    answerEl.style.direction = 'rtl';
  }
  applyKbInputGuard();
  setTimeout(function () { focusNoScroll(input); }, 200);
}

function updateTrainInfo() {
  const infoEl = document.getElementById('train-info');
  if (!infoEl) return;
  if (selected.size > 0) {
    const pool = filteredWords().filter(function (w) { return selected.has(w.key); });
    const fresh = pool.filter(function (w) { return !learned.has(w.key); }).length;
    infoEl.textContent = t('trainSelectedNew', { n: pool.length, k: fresh });
  } else {
    infoEl.textContent = t('trainAll', { n: filteredLearnedWords().length });
  }
}

function normalizeText(text) {
  return String(text)
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[’']/g, '')
    .replace(/[^a-zа-я0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
function acceptedAnswers(word) {
  const out = [];
  const add = function (s) {
    const variants = [s, String(s).replace(/\([^)]*\)/g, ' ')];
    variants.forEach(function (v) {
      const n = normalizeText(v);
      if (n && out.indexOf(n) === -1) out.push(n);
      if (n.indexOf('to ') === 0) {
        const w = n.slice(3).trim();
        if (w && out.indexOf(w) === -1) out.push(w);
      }
    });
  };
  [meaningFor(word), word.en, word.ru].forEach(function (text) {
    add(text);
    String(text).split(/[\/,;]/).forEach(add);
  });
  return out;
}

function answerWithTranslit(word) {
  return translitOn ? word.hebrew + ' · ' + translitFor(word) : word.hebrew;
}

function checkReviewAnswer() {
  if (!currentReviewWord || reviewLocked) return;
  const input = document.getElementById('review-input');
  const ans = (input.value || '').trim();
  if (!ans) { focusNoScroll(input); return; }
  const card = document.getElementById('review-card');

  if (reverseMode) {
    const norm = normalizeText(ans);
    if (acceptedAnswers(currentReviewWord).indexOf(norm) !== -1) {
      reviewLocked = true;
      recordResult(currentReviewWord.key, true);
      playWord(currentReviewWord, false);
      card.classList.add('correct');
      if (navigator.vibrate) try { navigator.vibrate(50); } catch (e) {}
      showModal('🎉', t('modalCorrect'), currentReviewWord.hebrew, meaningFor(currentReviewWord));
      setTimeout(function () { hideModal(); renderReview(); }, 1500);
    } else {
      recordResult(currentReviewWord.key, false);
      input.classList.add('shake');
      card.classList.add('wrong');
      if (navigator.vibrate) try { navigator.vibrate(40); } catch (e) {}
      document.getElementById('review-answer').textContent = '✓ ' + meaningFor(currentReviewWord);
      reviewQueue.push(currentReviewWord);
      setTimeout(function () {
        input.classList.remove('shake');
        card.classList.remove('wrong');
      }, 600);
    }
    return;
  }

  let normalized = String(ans).replace(NIKUD_RE, '');
  if (normalized.length) {
    const last = normalized.length - 1;
    const lastChar = normalized[last];
    if (SOFIYOT[lastChar]) normalized = normalized.slice(0, last) + SOFIYOT[lastChar];
  }
  if (normalized === currentReviewWord.hebrew) {
    reviewLocked = true;
    recordResult(currentReviewWord.key, true);
    playWord(currentReviewWord, false);
    card.classList.add('correct');
    if (navigator.vibrate) try { navigator.vibrate(50); } catch (e) {}
    showModal('🎉', t('greatRepeat'), currentReviewWord.hebrew, meaningFor(currentReviewWord));
    setTimeout(function () { hideModal(); renderReview(); }, 1500);
  } else {
    recordResult(currentReviewWord.key, false);
    input.classList.add('shake');
    card.classList.add('wrong');
    if (navigator.vibrate) try { navigator.vibrate(40); } catch (e) {}
    document.getElementById('review-answer').textContent = '✓ ' + answerWithTranslit(currentReviewWord);
    reviewQueue.push(currentReviewWord);
    setTimeout(function () {
      input.classList.remove('shake');
      card.classList.remove('wrong');
    }, 600);
  }
}

document.getElementById('btn-check').addEventListener('click', checkReviewAnswer);
document.getElementById('review-input').addEventListener('keydown', function (e) {
  if (e.key === 'Enter') { e.preventDefault(); checkReviewAnswer(); }
});
document.getElementById('btn-review-show').addEventListener('click', function () {
  if (!currentReviewWord || !reverseMode || reviewLocked) return;
  reviewLocked = true;
  recordResult(currentReviewWord.key, false);
  document.getElementById('review-answer').textContent = '✓ ' + meaningFor(currentReviewWord);
  reviewQueue.push(currentReviewWord);
  const card = document.getElementById('review-card');
  card.classList.add('wrong');
  setTimeout(function () {
    card.classList.remove('wrong');
    renderReview();
  }, 1200);
});
document.getElementById('btn-dir-normal').addEventListener('click', function () { setReverseMode(false); });
document.getElementById('btn-dir-reverse').addEventListener('click', function () { setReverseMode(true); });
document.getElementById('btn-script-plain').addEventListener('click', function () { setReverseScript('plain'); });
document.getElementById('btn-script-nikud').addEventListener('click', function () { setReverseScript('nikud'); });
document.getElementById('btn-script-cursive').addEventListener('click', function () { setReverseScript('cursive'); });


function matchesSearch(word, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  return word.hebrew.indexOf(q) !== -1 ||
         word.hebrewNikud.indexOf(q) !== -1 ||
         word.ru.toLowerCase().indexOf(q) !== -1 ||
         word.en.toLowerCase().indexOf(q) !== -1 ||
         word.translit.toLowerCase().indexOf(q) !== -1;
}

function renderWords() {
  updateProgress();
  dirty.words = false;
  const query = wordSearch.trim();
  const list = document.getElementById('word-list');
  const empty = document.getElementById('words-empty');
  const reset = document.getElementById('btn-words-reset-filter');
  let words = filteredWords().filter(function (w) { return matchesSearch(w, query); });

  if (dictSort === 'worst' || dictSort === 'best') {
    words = words.slice().sort(function (a, b) {
      const ra = getWordStats(a.key).rate;
      const rb = getWordStats(b.key).rate;
      if (ra === null && rb === null) return a.level - b.level;
      if (ra === null) return dictSort === 'worst' ? -1 : 1;
      if (rb === null) return dictSort === 'worst' ? 1 : -1;
      return dictSort === 'worst' ? ra - rb : rb - ra;
    });
  }

  updateSortButton();
  list.innerHTML = '';
  if (words.length === 0) {
    empty.style.display = 'flex';
    list.style.display = 'none';
    reset.style.display = hasActiveFilter() ? '' : 'none';
    return;
  }
  empty.style.display = 'none';
  list.style.display = 'flex';
  const frag = document.createDocumentFragment();
  words.forEach(function (word) { frag.appendChild(createWordItem(word)); });
  list.appendChild(frag);
}

function createWordItem(word) {
  const s = getWordStats(word.key);
  const isChecked = selected.has(word.key);
  const rateText = s.rate === null ? '—' : s.rate + '%';
  const color = rateColor(s.rate);

  const item = document.createElement('div');
  item.className = 'dict-item' + (isChecked ? ' selected' : '');

  const checkLabel = document.createElement('label');
  checkLabel.className = 'dict-check';
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = isChecked;
  const box = document.createElement('span');
  box.className = 'box';
  checkLabel.appendChild(cb);
  checkLabel.appendChild(box);

  const emojiEl = document.createElement('div');
  emojiEl.className = 'dict-emoji';
  emojiEl.textContent = word.emoji;

  const infoEl = document.createElement('div');
  infoEl.className = 'dict-info';
  const hebrewEl = document.createElement('div');
  hebrewEl.className = 'dict-hebrew';
  hebrewEl.textContent = word.hebrew;
  const meaningEl = document.createElement('div');
  meaningEl.className = 'dict-meaning';
  meaningEl.textContent = meaningFor(word);
  infoEl.appendChild(hebrewEl);
  infoEl.appendChild(meaningEl);
  if (translitOn) {
    const translitEl = document.createElement('div');
    translitEl.className = 'dict-translit';
    translitEl.textContent = translitFor(word);
    infoEl.appendChild(translitEl);
  }
  const metaEl = document.createElement('div');
  metaEl.className = 'dict-meta';
  const lv = document.createElement('span');
  lv.className = 'dict-level lv-' + word.level;
  lv.title = levelName(word.level);
  metaEl.appendChild(lv);
  if (!learned.has(word.key)) {
    const badge = document.createElement('span');
    badge.className = 'dict-badge new';
    badge.textContent = t('newBadge');
    metaEl.appendChild(badge);
  }
  const speakBtn = document.createElement('button');
  speakBtn.type = 'button';
  speakBtn.className = 'dict-speak';
  speakBtn.textContent = '🔊';
  speakBtn.title = t('playSound');
  speakBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    playWord(word, false);
  });
  metaEl.appendChild(speakBtn);
  infoEl.appendChild(metaEl);

  const rateEl = document.createElement('div');
  rateEl.className = 'dict-rate';
  const rateNum = document.createElement('div');
  rateNum.className = 'dict-rate-num';
  rateNum.style.color = color;
  rateNum.textContent = rateText;
  const rateBar = document.createElement('div');
  rateBar.className = 'dict-rate-bar';
  const rateFill = document.createElement('div');
  rateFill.className = 'dict-rate-fill';
  rateFill.style.width = (s.rate === null ? 0 : s.rate) + '%';
  rateFill.style.background = color;
  rateBar.appendChild(rateFill);
  rateEl.appendChild(rateNum);
  rateEl.appendChild(rateBar);
  if (s.total > 0) {
    const detail = document.createElement('div');
    detail.className = 'dict-rate-detail';
    detail.textContent = s.c + '/' + s.total;
    rateEl.appendChild(detail);
  }

  cb.addEventListener('change', function () {
    if (cb.checked) selected.add(word.key);
    else selected.delete(word.key);
    saveSet(LS.selected, selected);
    item.classList.toggle('selected', cb.checked);
    reviewQueue = [];
    dirty.review = true;
    updateTrainInfo();
  });

  item.appendChild(checkLabel);
  item.appendChild(emojiEl);
  item.appendChild(infoEl);
  item.appendChild(rateEl);
  return item;
}

document.getElementById('word-search').addEventListener('input', function (e) {
  wordSearch = e.target.value || '';
  dirty.words = true;
  renderWords();
});

function cycleSort() {
  if (dictSort === 'default') dictSort = 'worst';
  else if (dictSort === 'worst') dictSort = 'best';
  else dictSort = 'default';
  write(LS.sort, dictSort);
  dirty.words = true;
  renderWords();
}
function updateSortButton() {
  const btn = document.getElementById('btn-sort');
  if (!btn) return;
  const icons = { default: '↕️', worst: '📉', best: '📈' };
  const titles = { default: 'sortDefault', worst: 'sortWorst', best: 'sortBest' };
  btn.textContent = icons[dictSort];
  btn.title = t(titles[dictSort]);
  btn.setAttribute('aria-label', t(titles[dictSort]));
  btn.classList.toggle('active-sort', dictSort !== 'default');
}
document.getElementById('btn-sort').addEventListener('click', cycleSort);


function mapCell(pos, level) {
  const words = VOCABULARY.filter(function (w) { return w.pos === pos && w.level === level; });
  let learnedCount = 0, c = 0, w = 0;
  words.forEach(function (word) {
    if (learned.has(word.key)) learnedCount++;
    const s = stats[word.key];
    if (s) { c += s.c || 0; w += s.w || 0; }
  });
  const share = words.length ? Math.round(learnedCount / words.length * 100) : 0;
  const rate = (c + w) > 0 ? Math.round(c / (c + w) * 100) : null;
  return { total: words.length, learned: learnedCount, share: share, rate: rate };
}

function mapLabel(name, countText, colorVar, onClick) {
  const el = document.createElement(onClick ? 'button' : 'span');
  if (onClick) el.type = 'button';
  el.className = 'map-pos';
  const nameEl = document.createElement('span');
  nameEl.textContent = name;
  const countEl = document.createElement('span');
  countEl.className = 'map-count';
  countEl.textContent = countText;
  if (colorVar) countEl.style.color = colorVar;
  el.appendChild(nameEl);
  el.appendChild(countEl);
  if (onClick) el.addEventListener('click', onClick);
  return el;
}

function renderProgressMap() {
  const box = document.getElementById('progress-map');
  if (!box) return;
  box.innerHTML = '';

  const head = document.createElement('div');
  head.className = 'map-row map-head';
  head.appendChild(mapLabel('', '', null, null));
  LEVELS.forEach(function (lv) {
    const s = document.createElement('span');
    s.textContent = String(lv);
    head.appendChild(s);
  });
  box.appendChild(head);

  POS_ORDER.forEach(function (pos) {
    const row = document.createElement('div');
    row.className = 'map-row';
    const all = VOCABULARY.filter(function (w) { return w.pos === pos; });
    const allLearned = all.filter(function (w) { return learned.has(w.key); }).length;
    let c = 0, w = 0;
    all.forEach(function (word) {
      if (stats[word.key]) { c += stats[word.key].c || 0; w += stats[word.key].w || 0; }
    });
    const rate = (c + w) > 0 ? Math.round(c / (c + w) * 100) : null;
    row.appendChild(mapLabel(posFull(pos), allLearned + '/' + all.length,
      rate === null ? null : rateColor(rate),
      function () { applyFilter(pos, 'all'); }));

    LEVELS.forEach(function (lv) {
      const info = mapCell(pos, lv);
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'map-cell ' + accuracyClass(info.rate);
      cell.title = posFull(pos) + ' · ' + levelName(lv) + ': ' + info.learned + '/' + info.total +
        (info.rate === null ? '' : ' · ' + info.rate + '%');
      cell.setAttribute('aria-label', cell.title);
      const fill = document.createElement('span');
      fill.className = 'fill';
      fill.style.width = info.share + '%';
      cell.appendChild(fill);
      cell.addEventListener('click', function () { applyFilter(pos, lv); });
      row.appendChild(cell);
    });
    box.appendChild(row);
  });

  const foot = document.createElement('div');
  foot.className = 'map-row map-foot';
  foot.appendChild(mapLabel(t('total'), learned.size + '/' + VOCABULARY.length, null, null));
  LEVELS.forEach(function (lv) {
    const words = VOCABULARY.filter(function (w) { return w.level === lv; });
    const done = words.filter(function (w) { return learned.has(w.key); }).length;
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'map-cell';
    cell.title = levelName(lv) + ': ' + done + '/' + words.length;
    cell.setAttribute('aria-label', cell.title);
    const fill = document.createElement('span');
    fill.className = 'fill';
    fill.style.width = (words.length ? Math.round(done / words.length * 100) : 0) + '%';
    cell.appendChild(fill);
    cell.addEventListener('click', function () { applyFilter('all', lv); });
    foot.appendChild(cell);
  });
  box.appendChild(foot);
}

function renderProgressStats() {
  const box = document.getElementById('progress-stats');
  if (!box) return;
  box.innerHTML = '';
  const acc = historyAccuracy(7);
  const items = [
    { num: learned.size + '/' + VOCABULARY.length, label: t('statLearned') },
    { num: historyStreak() + ' ' + t('daysShort'), label: t('statStreak') },
    { num: acc === null ? '—' : acc + '%', label: t('statAccuracy') }
  ];
  items.forEach(function (s) {
    const el = document.createElement('div');
    el.className = 'stat';
    const num = document.createElement('div');
    num.className = 'stat-num';
    num.textContent = s.num;
    const label = document.createElement('div');
    label.className = 'stat-label';
    label.textContent = s.label;
    el.appendChild(num);
    el.appendChild(label);
    box.appendChild(el);
  });
}

function barChart(values, colors) {
  const w = 300, h = 64, gap = 2;
  const n = values.length;
  const bw = (w - gap * (n - 1)) / n;
  const max = Math.max.apply(null, values.concat([1]));
  let rects = '';
  values.forEach(function (v, i) {
    const bh = v > 0 ? Math.max(2, v / max * (h - 2)) : 1;
    const x = i * (bw + gap);
    const y = h - bh;
    rects += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) +
      '" height="' + bh.toFixed(1) + '" rx="1.5" fill="' + colors[i] + '"/>';
  });
  return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' + rects + '</svg>';
}

function renderCharts() {
  const dates = lastDates(30);
  const newBox = document.getElementById('chart-new');
  const accBox = document.getElementById('chart-acc');
  const newTotal = document.getElementById('chart-new-total');
  const accTotal = document.getElementById('chart-acc-total');
  if (!newBox || !accBox) return;

  let newSum = 0, cSum = 0, wSum = 0, any = false;
  const newVals = [], newColors = [], accVals = [], accColors = [];
  dates.forEach(function (k) {
    const h = history[k] || {};
    const n = h.n || 0;
    const c = h.c || 0;
    const w = h.w || 0;
    newSum += n; cSum += c; wSum += w;
    if (n + c + w > 0) any = true;
    newVals.push(n);
    newColors.push('var(--accent2)');
    if (c + w > 0) {
      const rate = Math.round(c / (c + w) * 100);
      accVals.push(rate);
      accColors.push(rate >= 80 ? 'var(--olive)' : (rate >= 50 ? 'var(--acc-mid)' : 'var(--danger)'));
    } else {
      accVals.push(0);
      accColors.push('var(--border)');
    }
  });

  const oldLegend = accBox.parentNode.querySelector('.chart-legend');
  if (oldLegend) oldLegend.remove();

  if (!any) {
    newBox.innerHTML = '<div class="chart-empty">' + t('noData') + '</div>';
    accBox.innerHTML = '<div class="chart-empty">' + t('noData') + '</div>';
    newTotal.textContent = '';
    accTotal.textContent = '';
    return;
  }

  newBox.innerHTML = barChart(newVals, newColors);
  accBox.innerHTML = barChart(accVals, accColors);
  newTotal.textContent = newSum > 0 ? '+' + newSum : '';
  const acc = (cSum + wSum) > 0 ? Math.round(cSum / (cSum + wSum) * 100) : null;
  accTotal.textContent = acc === null ? '' : acc + '%';
  const legend = document.createElement('div');
  legend.className = 'chart-legend';
  legend.innerHTML = '<span><i style="background:var(--olive)"></i>' + t('legendGood') + '</span>' +
    '<span><i style="background:var(--acc-mid)"></i>' + t('legendMid') + '</span>' +
    '<span><i style="background:var(--danger)"></i>' + t('legendBad') + '</span>';
  accBox.parentNode.appendChild(legend);
}

function renderProgress() {
  dirty.progress = false;
  renderProgressMap();
  renderProgressStats();
  renderCharts();
}


function applyLanguage() {
  document.documentElement.lang = currentLang;
  document.querySelectorAll('[data-i18n]').forEach(function (el) {
    el.textContent = t(el.dataset.i18n);
  });
  updateProgress();
  updateThemeSeg();
  updateLangSeg();
  applyEmojiSetting();
  updateReverseUI();
  updateSortButton();
  renderFilterBars();
  renderFilterSheet();
  syncSettings();

  const kbBtn = document.getElementById('btn-keyboard');
  if (kbBtn) {
    kbBtn.title = t('keyboardTitle');
    kbBtn.setAttribute('aria-label', t('keyboardTitle'));
  }
  const kbClose = document.getElementById('btn-keyboard-close');
  if (kbClose) kbClose.setAttribute('aria-label', t('keyboardHide'));
  const search = document.getElementById('word-search');
  if (search) search.placeholder = t('searchPlaceholder');
  const settingsBtn = document.getElementById('btn-settings');
  if (settingsBtn) {
    settingsBtn.title = t('settingsTitle');
    settingsBtn.setAttribute('aria-label', t('settingsTitle'));
  }
  document.getElementById('filters-close').setAttribute('aria-label', t('close'));
  document.getElementById('settings-close').setAttribute('aria-label', t('close'));

  const hint = document.getElementById('learn-hint');
  if (hint) hint.textContent = '';

  markAllDirty();
  if (document.getElementById('screen-learn').classList.contains('active')) {
    renderLearnCard();
  } else if (document.getElementById('screen-review').classList.contains('active')) {
    switchSubTab(currentSubTab);
  }
}

function setLang(code) {
  if (currentLang === code) return;
  currentLang = code;
  write(LS.lang, currentLang);
  hideModal();
  applyLanguage();
}


const HE_KEYS = ['א','ב','ג','ד','ה','ו','ז','ח','ט','י',
                 'כ','ך','ל','מ','ם','נ','ן','ס','ע','פ',
                 'ף','צ','ץ','ק','ר','ש','ת'];

function isCoarsePointer() {
  return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
}

function focusNoScroll(el) {
  if (!el) return;
  try { el.focus({ preventScroll: true }); }
  catch (e) { el.focus(); }
}

function applyKbInputGuard() {
  const active = keyboardOpen && kbContextOK();
  const blockNative = active && isCoarsePointer();
  const inputs = document.querySelectorAll('.cell, #review-input');
  Array.prototype.forEach.call(inputs, function (inp) {
    if (active) inp.setAttribute('inputmode', 'none');
    else inp.removeAttribute('inputmode');
    inp.readOnly = blockNative;
  });
}

function bindKeyAction(el, action) {
  if (window.PointerEvent) {
    el.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      action();
    });
  } else {
    el.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      action();
    });
    el.addEventListener('touchstart', function (e) {
      e.preventDefault();
      action();
    }, { passive: false });
  }
  el.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      action();
    }
  });
}

function buildKeyboard() {
  const grid = document.getElementById('keyboard-grid');
  if (!grid) return;
  grid.innerHTML = '';
  HE_KEYS.forEach(function (ch) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'key-btn';
    b.textContent = ch;
    b.setAttribute('aria-label', ch);
    bindKeyAction(b, function () { kbInsert(ch); });
    grid.appendChild(b);
  });
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'key-btn key-back';
  back.textContent = '⌫';
  back.setAttribute('aria-label', 'Backspace');
  bindKeyAction(back, kbBackspace);
  grid.appendChild(back);
}

function kbContextOK() {
  const learnActive = document.getElementById('screen-learn').classList.contains('active');
  const reviewActive = document.getElementById('screen-review').classList.contains('active');
  const trainBox = document.getElementById('review-train');
  const trainVisible = trainBox && trainBox.style.display !== 'none';
  return learnActive || (reviewActive && currentSubTab === 'train' && trainVisible && !reverseMode);
}

function kbTarget() {
  const active = document.activeElement;
  const learnActive = document.getElementById('screen-learn').classList.contains('active');
  if (active && active.classList && active.classList.contains('cell') && learnActive) {
    return active;
  }
  const reviewInputEl = document.getElementById('review-input');
  const reviewContent = document.getElementById('review-content');
  if (document.getElementById('screen-review').classList.contains('active') &&
      currentSubTab === 'train' &&
      !reverseMode &&
      reviewContent && reviewContent.style.display !== 'none') {
    return reviewInputEl;
  }
  if (document.getElementById('screen-learn').classList.contains('active')) {
    if (currentCells.length) {
      return currentCells.find(function (c) { return !c.value; }) || null;
    }
  }
  return null;
}

function focusEnd(input) {
  if (document.activeElement !== input) focusNoScroll(input);
  const len = input.value.length;
  try { input.setSelectionRange(len, len); } catch (e) {}
}

function kbInsert(ch) {
  const target = kbTarget();
  if (!target) return;
  if (target.classList.contains('cell')) {
    if (document.activeElement !== target) focusNoScroll(target);
    target.value = ch;
    target.dispatchEvent(new Event('input', { bubbles: true }));
  } else {
    target.value = (target.value || '') + ch;
    focusEnd(target);
  }
}

function kbBackspace() {
  const target = kbTarget();
  if (!target) return;
  if (target.classList.contains('cell')) {
    if (document.activeElement !== target) focusNoScroll(target);
    if (target.value) {
      target.value = '';
      target.classList.remove('wrong-cell', 'shake');
    } else {
      const idx = currentCells.indexOf(target);
      if (idx > 0) {
        const prev = currentCells[idx - 1];
        prev.value = '';
        prev.classList.remove('wrong-cell', 'shake');
        focusNoScroll(prev);
      }
    }
  } else {
    target.value = Array.from(target.value || '').slice(0, -1).join('');
    focusEnd(target);
  }
}

function syncKeyboard() {
  const show = keyboardOpen && kbContextOK();
  document.body.classList.toggle('kb-open', show);
  const kb = document.getElementById('keyboard');
  if (kb) kb.setAttribute('aria-hidden', show ? 'false' : 'true');
  const btn = document.getElementById('btn-keyboard');
  if (btn) btn.classList.toggle('active', show);
  applyKbInputGuard();
}

function setKeyboardOpen(open) {
  keyboardOpen = open;
  write(LS.kb, open ? '1' : '0');
  if (open && isCoarsePointer()) {
    const active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
      try { active.blur(); } catch (e) {}
    }
  }
  syncKeyboard();
  if (open && !isCoarsePointer()) {
    const target = kbTarget();
    if (target) focusNoScroll(target);
  }
}

function onKeyboardToggle() {
  if (!kbContextOK()) {
    if (document.getElementById('screen-review').classList.contains('active')) switchSubTab('train');
    else switchTab('learn');
    setKeyboardOpen(true);
    return;
  }
  setKeyboardOpen(!keyboardOpen);
}

document.getElementById('btn-keyboard').addEventListener('click', onKeyboardToggle);
document.getElementById('btn-keyboard-close').addEventListener('click', function () {
  setKeyboardOpen(false);
});


function showModal(emoji, title, hebrew, meaning) {
  document.getElementById('modal-emoji').textContent = emoji;
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-hebrew').textContent = hebrew || '';
  document.getElementById('modal-meaning').textContent = meaning || '';
  document.getElementById('modal').classList.add('show');
}
function hideModal() { document.getElementById('modal').classList.remove('show'); }


function resetProgress() {
  if (!confirm(t('resetConfirm'))) return;
  learned = new Set();
  selected = new Set();
  stats = {};
  history = {};
  saveSet(LS.learned, learned);
  saveSet(LS.selected, selected);
  writeJSON(LS.stats, stats);
  writeJSON(LS.history, history);
  reviewQueue = [];
  currentReviewWord = null;
  currentLearnWord = null;
  markAllDirty();
  closeSheet('settings-sheet');
  updateProgress();
  renderFilterBars();
  renderFilterSheet();
  renderLearnCard();
  if (document.getElementById('screen-review').classList.contains('active')) switchSubTab(currentSubTab);
}
document.getElementById('btn-reset').addEventListener('click', resetProgress);


applyTheme(themeMode, false);
buildKeyboard();
applyLanguage();
updateProgress();
renderFilterBars();
renderFilterSheet();
syncSettings();
syncKeyboard();
