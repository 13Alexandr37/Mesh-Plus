'use strict';

/* ==========================================================================
   MESH+ Expressive — клиент московского электронного дневника.
   Все экраны строятся из реальных данных МЭШ (backend: server.js).
   ========================================================================== */

(() => {
  const APP_VERSION = '2.0.0';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const MONTHS_NOM = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const WEEK_SHORT = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
  const WEEK_FULL = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];

  const PAGES = [
    { id: 'dashboard', label: 'Обзор', icon: 'home', group: 'main' },
    { id: 'grades', label: 'Оценки', icon: 'grades', group: 'main' },
    { id: 'schedule', label: 'Расписание', icon: 'calendar', group: 'main' },
    { id: 'homework', label: 'Домашние задания', icon: 'homework', group: 'main' },
    { id: 'moskvenok', label: 'Москвёнок', icon: 'card', group: 'main' },
    { id: 'analytics', label: 'Аналитика', icon: 'chart', group: 'main' },
    { id: 'rating', label: 'Рейтинг класса', icon: 'star', group: 'main' },
    { id: 'tests', label: 'Контрольные', icon: 'test', group: 'main' },
    { id: 'attendance', label: 'Посещаемость', icon: 'clock', group: 'main' },
    { id: 'portfolio', label: 'Портфолио', icon: 'portfolio', group: 'main' },
    { id: 'gifts', label: 'Подарки', icon: 'gift', group: 'main', hidden: true },
    { id: 'notifications', label: 'Уведомления', icon: 'bell', group: 'personal' },
    { id: 'profile', label: 'Профиль', icon: 'user', group: 'personal' },
    { id: 'settings', label: 'Настройки', icon: 'settings', group: 'personal' },
  ];

  const PAGE_TITLES = Object.fromEntries(PAGES.map((page) => [page.id, page.label]));
  PAGE_TITLES.cdz = 'Решение ЦДЗ';
  const DOCK_PAGES = ['dashboard', 'grades', 'schedule', 'homework', 'profile'];

  const ACCENTS = [
    { name: 'Лайм', value: '#b6f36b' },
    { name: 'Мята', value: '#6fe3a3' },
    { name: 'Небо', value: '#6cc7ff' },
    { name: 'Лаванда', value: '#b39dff' },
    { name: 'Розовый', value: '#ff9ecb' },
    { name: 'Апельсин', value: '#ffb066' },
    { name: 'Солнце', value: '#ffe066' },
    { name: 'Коралл', value: '#ff8a80' },
    { name: 'Индиго', value: '#7d9bff' },
    { name: 'Бирюза', value: '#63e6cf' },
  ];

  const DASHBOARD_MODULES = {
    tomorrow: { name: 'Следующий учебный день', icon: 'calendar' },
    rating: { name: 'Место в классе', icon: 'star' },
    marks: { name: 'Последние оценки', icon: 'grades' },
    attendance: { name: 'Посещаемость', icon: 'clock' },
    goal: { name: 'Цель по среднему', icon: 'sparkles' },
    tests: { name: 'Контрольные', icon: 'test' },
    moskvenok: { name: 'Москвёнок', icon: 'card' },
    portfolio: { name: 'Портфолио', icon: 'portfolio' },
    notifications: { name: 'Уведомления', icon: 'bell' },
    subjects: { name: 'Предметы', icon: 'chart' },
  };
  const DASHBOARD_FIXED_MODULES = ['tomorrow', 'marks', 'tests', 'goal', 'moskvenok', 'portfolio', 'notifications', 'subjects'];
  const DASHBOARD_BENTO_MODULES = ['marks', 'tests', 'goal', 'rating', 'moskvenok', 'portfolio', 'notifications', 'subjects'];
  const SETTINGS_KEY = 'mesh-plus-settings-v3';

  /* ------------------------------- helpers ------------------------------- */

  const esc = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const num = (value) => {
    if (value == null || value === '') return null;
    const parsed = Number(String(value).replace(',', '.').replace(/[^\d.-]/g, ''));
    return Number.isFinite(parsed) ? parsed : null;
  };

  const fixed = (value, digits = 2) => {
    const parsed = num(value);
    return parsed == null ? '—' : parsed.toFixed(digits).replace(/\.0+$/, '').replace(/(\.\d)0$/, '$1');
  };

  const pct = (value) => {
    const parsed = num(value);
    if (parsed == null) return '—';
    return `${Math.round(parsed * 10) / 10}%`;
  };

  const plural = (count, one, few, many) => {
    const abs = Math.abs(count) % 100;
    const last = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (last > 1 && last < 5) return few;
    if (last === 1) return one;
    return many;
  };

  const parseDate = (iso) => {
    const [year, month, day] = String(iso || '').slice(0, 10).split('-').map(Number);
    if (!year) return new Date();
    return new Date(year, (month || 1) - 1, day || 1);
  };

  const isoDate = (date) => {
    const value = date instanceof Date ? date : parseDate(date);
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const todayIso = () => isoDate(new Date());
  const addDays = (iso, amount) => {
    const date = parseDate(iso);
    date.setDate(date.getDate() + amount);
    return isoDate(date);
  };
  const startOfWeek = (iso) => {
    const date = parseDate(iso);
    const weekday = (date.getDay() + 6) % 7;
    date.setDate(date.getDate() - weekday);
    return isoDate(date);
  };
  const weekIndex = (iso) => ((parseDate(iso).getDay() + 6) % 7);

  const humanDate = (iso) => {
    const date = parseDate(iso);
    return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
  };
  const humanDateFull = (iso) => {
    const date = parseDate(iso);
    return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
  };
  const shortDate = (iso) => {
    const date = parseDate(iso);
    return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
  };
  const weekdayOf = (iso) => WEEK_FULL[weekIndex(iso)];

  const relativeDay = (iso) => {
    const today = todayIso();
    if (iso === today) return 'Сегодня';
    if (iso === addDays(today, -1)) return 'Вчера';
    if (iso === addDays(today, 1)) return 'Завтра';
    if (iso === addDays(today, 2)) return 'Послезавтра';
    return weekdayOf(iso)[0].toUpperCase() + weekdayOf(iso).slice(1);
  };

  const timeOf = (value) => String(value || '').slice(0, 5);

  const timeAgo = (value) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return shortDate(value);
    const diff = Math.max(0, Date.now() - date.getTime());
    const minutes = Math.round(diff / 60000);
    if (minutes < 1) return 'только что';
    if (minutes < 60) return `${minutes} мин назад`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} ${plural(hours, 'час', 'часа', 'часов')} назад`;
    const days = Math.round(hours / 24);
    if (days < 8) return `${days} ${plural(days, 'день', 'дня', 'дней')} назад`;
    return shortDate(value);
  };

  const initials = (name) => {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'У';
    return (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
  };

  const firstName = (name) => String(name || '').trim().split(/\s+/).slice(1, 2).join('') || String(name || '').trim().split(/\s+/)[0] || 'друг';

  const gradeValue = (mark) => {
    const raw = mark && (mark.grade ?? mark.value ?? mark.mark);
    const parsed = num(raw);
    if (parsed == null) return null;
    if (parsed < 1 || parsed > 5) return null;
    return parsed;
  };

  const gradeClass = (value) => {
    const parsed = num(value);
    if (parsed == null) return '';
    if (parsed >= 4.5) return 'g5';
    if (parsed >= 3.5) return 'g4';
    if (parsed >= 2.5) return 'g3';
    return 'g2';
  };

  const gradeChip = (value, extra = '') => {
    const parsed = num(value);
    if (parsed == null) return '';
    return `<span class="grade ${gradeClass(parsed)} ${extra}">${fixed(parsed, 1).replace('.0', '')}</span>`;
  };

  const contrastInk = (hex) => {
    const clean = String(hex || '#b6f36b').replace('#', '');
    const value = clean.length === 3
      ? clean.split('').map((ch) => ch + ch).join('')
      : clean;
    const r = parseInt(value.slice(0, 2), 16) / 255;
    const g = parseInt(value.slice(2, 4), 16) / 255;
    const b = parseInt(value.slice(4, 6), 16) / 255;
    const channel = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const luminance = 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    return luminance > 0.42 ? '#11160c' : '#ffffff';
  };

  const safeUrl = (value) => {
    const url = String(value || '').trim();
    if (!url) return '';
    if (/^(https?:|data:image\/)/i.test(url)) return url;
    if (url.startsWith('/')) return url;
    return '';
  };

  const fileIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>`;

  /* -------------------------------- icons -------------------------------- */

  const ICON_PATHS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9 21v-7h6v7"/>',
    grades: '<path d="M4 19V5"/><path d="M4 19h16"/><path d="m7 15 4-5 3 3 5-7"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    homework: '<path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 0-2 2z"/><path d="M8 7h7M8 11h7"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-3-5.5 3 1-6.2L3 9.6l6.2-.9z"/>',
    test: '<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M9 7h6M9 11h6M9 15l1.5 1.5L13 14"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    portfolio: '<circle cx="12" cy="9" r="5"/><path d="m8.5 13-2 8 5.5-3 5.5 3-2-8"/>',
    gift: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18"/><path d="M12 8C9 8 7 6.5 7 5a2 2 0 0 1 4-.5L12 8zm0 0c3 0 5-1.5 5-3a2 2 0 0 0-4-.5L12 8z"/>',
    card: '<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M2.5 10h19"/><path d="M6 15h4"/>',
    bell: '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    theme: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    check: '<path d="m20 6-11 11-5-5"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
    qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v2M14 20h2M19 19h2v2"/>',
    sparkles: '<path d="m12 3 1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
    download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 21h16"/>',
    arrowUp: '<path d="M12 19V5"/><path d="m6 11 6-6 6 6"/>',
    arrowDown: '<path d="M12 5v14"/><path d="m18 13-6 6-6-6"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 8h.01"/>',
    wifi: '<path d="M5 12.5a10 10 0 0 1 14 0"/><path d="M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    external: '<path d="M14 3h7v7"/><path d="M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/>',
    play: '<path d="m8 5 11 7-11 7z"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.1 0l-2 2a5 5 0 0 0 7.1 7.1l1.1-1.1"/>',
  };

  const icon = (name, size = 22) => {
    const paths = ICON_PATHS[name] || ICON_PATHS.info;
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  };

  const renderStaticIcons = () => {
    $$('[data-icon]').forEach((node) => {
      const name = node.dataset.icon;
      const size = node.classList.contains('search-icon') ? 20 : 22;
      node.innerHTML = icon(name, size);
      node.removeAttribute('data-icon');
    });
  };

  /* ------------------------------- settings ------------------------------ */

  const loadSettings = () => {
    const defaults = {
      theme: 'expressive',
      layout: 'classic',
      dashboardLayout: 'classic',
      accent: '#b6f36b',
      snow: false,
      snowCount: 90,
      snowSpeed: 0.6,
      motion: true,
      wallpaper: '',
      goal: 4.7,
      glass: 'soft',
      testReminders: true,
      reminderDays: 7,
    };
    try {
      const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return defaults;
      const saved = { ...raw };
      delete saved.widgets;
      return {
        ...defaults,
        ...saved,
        layout: raw.layout === 'bento' ? 'bento' : 'classic',
        dashboardLayout: ['classic', 'bento', 'day-plan', 'quiet'].includes(raw.dashboardLayout)
          ? raw.dashboardLayout
          : raw.layout === 'bento' ? 'bento' : 'classic',
        goal: num(raw.goal) && num(raw.goal) >= 2 && num(raw.goal) <= 5 ? num(raw.goal) : defaults.goal,
        snowCount: Math.min(260, Math.max(20, Math.round(num(raw.snowCount) || defaults.snowCount))),
        snowSpeed: Math.min(2, Math.max(0.2, num(raw.snowSpeed) || defaults.snowSpeed)),
        glass: ['off', 'soft', 'full'].includes(raw.glass) ? raw.glass : defaults.glass,
        testReminders: raw.testReminders !== false,
        reminderDays: [3, 7, 14].includes(Number(raw.reminderDays)) ? Number(raw.reminderDays) : defaults.reminderDays,
      };
    } catch {
      return defaults;
    }
  };

  const saveSettings = () => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
    } catch { /* private mode */ }
  };

  const state = {
    status: null,
    data: null,
    gifts: null,
    portfolio: null,
    meals: null,
    moskvenok: null,
    rating: null,
    ratingCache: {},
    ratingError: '',
    ratingRequest: 0,
    card: null,
    cdz: null,
    cdzUi: {},
    page: 'dashboard',
    loading: true,
    error: '',
    settings: loadSettings(),
    ui: {
      gradesPeriod: 'all',
      scheduleWeek: 0,
      scheduleDay: todayIso(),
      scheduleLesson: null,
      hwDay: todayIso(),
      ratingSubject: '',
      ratingQuery: '',
      ratingLoading: false,
      testsMonth: todayIso().slice(0, 7),
      testsDay: todayIso(),
      portfolioTab: 'rewards',
      giftsTab: 'showcase',
      giftsFeed: 'all',
      launchedWork: null,
      notificationsSeen: false,
    },
    loadingExtra: {},
  };

  /* --------------------------------- api --------------------------------- */

  const api = async (url, options = {}) => {
    const response = await fetch(url, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
      body: options.body && typeof options.body !== 'string'
        ? JSON.stringify(options.body)
        : options.body,
    });
    let payload = null;
    try { payload = await response.json(); } catch { payload = null; }
    if (!response.ok) {
      const error = new Error((payload && (payload.error || payload.message)) || `Ошибка ${response.status}`);
      error.status = response.status;
      error.payload = payload;
      throw error;
    }
    return payload;
  };

  /* -------------------------------- toast -------------------------------- */

  let toastTimer = null;
  const toast = (message) => {
    const node = $('#toast');
    if (!node) return;
    node.textContent = message;
    node.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove('show'), 3200);
  };

  /* --------------------------- celebration burst --------------------------- */

  const burstCelebration = () => {
    const canvas = document.createElement('canvas');
    canvas.id = 'burstLayer';
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:60';
    document.body.appendChild(canvas);
    const context = canvas.getContext('2d');
    const colors = ['#b6f36b', '#6fe3a3', '#6cc7ff', '#b39dff', '#ff9ecb'];
    const stars = Array.from({ length: 42 }, () => ({
      x: Math.random(), y: Math.random() * 0.75,
      r: 2 + Math.random() * 3.4,
      speed: 0.0022 + Math.random() * 0.0026,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.2,
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 60 + Math.floor(Math.random() * 40),
    }));
    let last = performance.now();
    let raf = null;
    const resize = () => {
      canvas.width = window.innerWidth * window.devicePixelRatio;
      canvas.height = window.innerHeight * window.devicePixelRatio;
      context.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize, { passive: true });
    const draw = (now) => {
      const delta = Math.min(40, Math.max(0, now - last));
      last = now;
      context.clearRect(0, 0, window.innerWidth, window.innerHeight);
      for (const star of stars) {
        star.life -= 1;
        if (star.life <= 0) continue;
        star.angle += star.spin * delta * 0.06;
        star.y -= star.speed * delta;
        if (star.y < -0.08) { star.y = 0.75; star.x = Math.random(); star.life = 60 + Math.floor(Math.random() * 40); }
        context.save();
        context.translate(star.x * window.innerWidth, star.y * window.innerHeight);
        context.rotate(star.angle);
        context.globalAlpha = Math.min(1, star.life / 40);
        context.fillStyle = star.color;
        context.beginPath();
        context.arc(0, 0, star.r, 0, Math.PI * 2);
        context.fill();
        context.restore();
      }
      if (stars.some((star) => star.life > 0)) {
        raf = requestAnimationFrame(draw);
      } else {
        cancelAnimationFrame(raf);
        canvas.remove();
      }
    };
    raf = requestAnimationFrame(draw);
  };

  /* -------------------------------- modal -------------------------------- */

  let modalEscBound = false;
  let lastCdzExport = null;
  const closeModal = () => {
    const root = $('#modalRoot');
    const backdrop = $('.modal-backdrop', root);
    if (!backdrop) return;
    backdrop.classList.remove('open');
    setTimeout(() => { if (!backdrop.classList.contains('open')) root.innerHTML = ''; }, 220);
  };

  const openModal = ({ title, subtitle = '', body = '', footer = '', wide = false, className = '' }) => {
    const root = $('#modalRoot');
    root.innerHTML = `
      <div class="modal-backdrop">
        <section class="modal ${wide ? 'wide' : ''} ${className}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
          <div class="modal-head">
            <div>
              <h2>${esc(title)}</h2>
              ${subtitle ? `<p class="card-sub" style="font-size:15px;margin-top:6px">${esc(subtitle)}</p>` : ''}
            </div>
            <button class="modal-close" data-action="modal-close" type="button" aria-label="Закрыть">×</button>
          </div>
          <div class="modal-body">${body}</div>
          ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
        </section>
      </div>`;
    const backdrop = $('.modal-backdrop', root);
    requestAnimationFrame(() => backdrop.classList.add('open'));
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) closeModal();
    });
    if (!modalEscBound) {
      modalEscBound = true;
      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') closeModal();
      });
    }
  };

  /* ------------------------- glass, print, reminders ---------------------- */

  const ensureGlassBackdrop = () => {
    if ($('#glassBackdrop')) return;
    const layer = document.createElement('div');
    layer.id = 'glassBackdrop';
    layer.setAttribute('aria-hidden', 'true');
    layer.innerHTML = '<i></i><i></i><i></i><i></i>';
    document.body.prepend(layer);
  };

  const daysUntil = (iso) => Math.round((parseDate(iso) - parseDate(todayIso())) / 86400000);
  const sameSubject = (left, right) => {
    const a = String(left || '').trim().toLowerCase();
    const b = String(right || '').trim().toLowerCase();
    if (!a || !b) return false;
    return a === b || a.includes(b) || b.includes(a);
  };

  const upcomingTests = (days = 14) => {
    const limit = days == null ? 9999 : Math.max(0, Number(days) || 0);
    const today = todayIso();
    const map = new Map();
    const add = (item) => {
      if (!item.date || item.date < today || daysUntil(item.date) > limit) return;
      const key = `${item.date}|${item.subject || ''}|${item.form || ''}`;
      if (!map.has(key)) map.set(key, item);
    };
    for (const test of state.data?.tests || []) add({
      ...test,
      source: test.source || 'tests',
      subject: test.subject || 'Контрольная',
      form: test.form || test.topic || 'Контрольная работа',
    });
    for (const lesson of state.data?.schedule?.activities || []) {
      const form = String(lesson.lesson_form_name || '');
      const isControl = lesson.is_control_work || /контрольн|проверочн|диктант|зач[её]т/i.test(form);
      if (!isControl) continue;
      add({
        id: `lesson-${lesson.date}-${lesson.begin_time}-${lesson.subject_name}`,
        date: lesson.date,
        start: lesson.begin_time,
        end: lesson.end_time,
        subject: lesson.subject_name || 'Контрольная',
        form: form || 'Контрольная работа',
        room: lesson.room || '',
        teacher: lesson.teacher || '',
        topic: lesson.topic || '',
        source: 'schedule',
      });
    }
    return [...map.values()].sort((a, b) => `${a.date}|${a.start || ''}`.localeCompare(`${b.date}|${b.start || ''}`));
  };

  const testDistanceLabel = (iso) => {
    const diff = daysUntil(iso);
    if (diff <= 0) return 'сегодня';
    if (diff === 1) return 'завтра';
    return `через ${diff} ${plural(diff, 'день', 'дня', 'дней')}`;
  };

  const subjectControl = (subject, days = 14) => upcomingTests(days).find((test) => sameSubject(test.subject, subject)) || null;

  const nativeNotify = (title, body) => {
    try {
      if (window.chrome?.webview?.postMessage) {
        window.chrome.webview.postMessage(JSON.stringify({ type: 'notify', title, body }));
        return true;
      }
    } catch { /* not a WebView2 host */ }
    try {
      if (typeof window.__meshNotify === 'function') { window.__meshNotify(title, body); return true; }
    } catch { /* host bridge failed */ }
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, { body });
        return true;
      }
    } catch { /* notifications unavailable */ }
    return false;
  };

  const emailReminderState = () => {
    try { return JSON.parse(localStorage.getItem('mesh-plus-test-notifications') || '{}') || {}; }
    catch { return {}; }
  };

  const maybeNotifyTestReminders = () => {
    if (!state.settings.testReminders) return;
    const reminders = upcomingTests(Number(state.settings.reminderDays) || 7);
    if (!reminders.length) return;
    const today = todayIso();
    const shown = emailReminderState();
    for (const test of reminders) {
      const key = `${test.date}|${test.subject}|${test.form}`;
      if (shown[key] === today) continue;
      const body = `${test.form} · ${testDistanceLabel(test.date)}${test.start ? `, ${timeOf(test.start)}` : ''}${test.room ? ` · каб. ${test.room}` : ''}`;
      if (nativeNotify(`Скоро контрольная: ${test.subject}`, body)) shown[key] = today;
    }
    const trimmed = Object.fromEntries(Object.entries(shown).filter(([, day]) => day >= addDays(today, -30)));
    try { localStorage.setItem('mesh-plus-test-notifications', JSON.stringify(trimmed)); } catch { /* ignore */ }
  };

  const requestNotificationPermission = async () => {
    try {
      if ('Notification' in window && Notification.permission === 'default') {
        const result = await Notification.requestPermission();
        if (result === 'granted') {
          toast('Уведомления о контрольных включены');
          maybeNotifyTestReminders();
          return;
        }
      }
    } catch { /* ignore */ }
    toast(state.settings.testReminders ? 'Напоминания показываются в разделе «Домашние задания»' : 'Напоминания выключены');
  };

  const downloadTextFile = (filename, content, mime = 'text/plain;charset=utf-8') => {
    if (typeof window.__meshSaveFile === 'function') {
      try { window.__meshSaveFile(filename, content, mime); return; } catch { /* fall through */ }
    }
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => { link.remove(); URL.revokeObjectURL(url); }, 1500);
  };

  const printDocument = (title, bodyHtml, orientation = 'portrait') => {
    const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${esc(title)}</title>
      <style>
        @page { size: A4 ${orientation}; margin: 12mm; }
        * { box-sizing: border-box; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif; color: #111; margin: 0; font-size: 11pt; line-height: 1.35; }
        h1 { font-size: 20pt; margin: 0 0 4pt; letter-spacing: -0.02em; }
        h2 { font-size: 13pt; margin: 14pt 0 4pt; }
        h3 { font-size: 11pt; margin: 8pt 0 3pt; }
        .meta { color: #555; font-size: 9.5pt; margin-bottom: 10pt; }
        .brand { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #111; padding-bottom: 6pt; margin-bottom: 10pt; }
        .brand b { font-size: 13pt; }
        table { width: 100%; border-collapse: collapse; margin: 4pt 0 10pt; }
        th, td { border: 1px solid #bbb; padding: 4pt 6pt; text-align: left; vertical-align: top; font-size: 9.5pt; }
        th { background: #f0f0f0; font-weight: 700; }
        td.num, th.num { text-align: center; white-space: nowrap; }
        tr { break-inside: avoid; }
        .day { break-inside: avoid; margin-bottom: 8pt; }
        .day-title { font-weight: 700; font-size: 11pt; margin: 10pt 0 3pt; border-bottom: 1px solid #777; padding-bottom: 2pt; }
        .pill { display: inline-block; border: 1px solid #999; border-radius: 999px; padding: 0 5pt; font-size: 8pt; margin-left: 4pt; }
        .muted { color: #666; }
        .summary { display: flex; gap: 16pt; margin: 6pt 0 10pt; }
        .summary div { border: 1px solid #bbb; border-radius: 6pt; padding: 6pt 10pt; min-width: 28mm; }
        .summary b { display: block; font-size: 16pt; }
        .summary small { color: #555; }
        .empty { padding: 14pt; border: 1px dashed #999; color: #555; text-align: center; }
        @media print { .no-print { display: none !important; } }
      </style></head><body>${bodyHtml}</body></html>`;
    if (typeof window.__meshPrint === 'function') {
      try { window.__meshPrint(title, html); return; } catch { /* fall through to iframe print */ }
    }
    let frame = document.getElementById('meshPrintFrame');
    if (!frame) {
      frame = document.createElement('iframe');
      frame.id = 'meshPrintFrame';
      frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
      document.body.appendChild(frame);
    }
    frame.onload = () => {
      setTimeout(() => {
        try {
          frame.contentWindow.focus();
          frame.contentWindow.print();
        } catch { toast('Не удалось открыть окно печати. Сохрани HTML-отчёт и открой его в браузере.'); }
      }, 200);
    };
    frame.srcdoc = html;
  };

  const currentGradesPeriodLabel = () => {
    if (state.ui.gradesPeriod === 'all') return 'Весь год';
    const quarter = quarters().find((item) => String(item.id) === String(state.ui.gradesPeriod));
    return quarter ? quarterLabel(quarter) : 'Период';
  };

  const gradesExportRows = () => filteredMarkEntries()
    .slice()
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.subject || '').localeCompare(String(b.subject || '')))
    .map((entry) => ({
      date: entry.date || '',
      subject: entry.subject || '',
      work: entry.work || '',
      grade: fixed(entry.value, 1).replace('.0', ''),
      weight: entry.weight ?? entry.weight_value ?? '',
      exam: entry.is_exam ? 'да' : '',
      points: entry.is_point ? 'да' : '',
    }));

  const gradesReportBody = () => {
    const entries = gradesExportRows();
    const average = entries.length ? entries.reduce((sum, item) => sum + (num(item.grade) || 0), 0) / entries.length : null;
    return `<div class="brand"><b>MESH+</b><span>${esc(profileName())}${className() ? ` · ${esc(className())}` : ''}</span></div>
      <h1>Оценки за период: ${esc(currentGradesPeriodLabel())}</h1>
      <div class="meta">${schoolName() ? `${esc(schoolName())} · ` : ''}сформировано ${esc(new Date().toLocaleString('ru-RU'))}</div>
      <div class="summary">
        <div><b>${average == null ? '—' : fixed(average)}</b><small>средний балл</small></div>
        <div><b>${entries.length}</b><small>оценок</small></div>
        <div><b>${new Set(entries.map((item) => item.subject)).size}</b><small>предметов</small></div>
      </div>
      ${entries.length ? `<table><thead><tr><th>Дата</th><th>Предмет</th><th>Работа</th><th class="num">Оценка</th><th class="num">Вес</th><th class="num">Экзамен</th></tr></thead><tbody>
        ${entries.map((item) => `<tr><td>${esc(item.date ? humanDateFull(item.date) : '—')}</td><td>${esc(item.subject)}</td><td>${esc(item.work)}${item.points ? ' · баллы' : ''}</td><td class="num"><b>${esc(item.grade)}</b></td><td class="num">${esc(item.weight || '—')}</td><td class="num">${esc(item.exam || '—')}</td></tr>`).join('')}
      </tbody></table>` : '<div class="empty">За выбранный период оценок нет.</div>'}`;
  };

  const exportGradesCsv = () => {
    const entries = gradesExportRows();
    const cell = (value) => `"${String(value == null ? '' : value).replace(/"/g, '""')}"`;
    const header = ['Дата', 'Предмет', 'Работа', 'Оценка', 'Вес', 'Экзамен', 'Баллы'];
    const rows = entries.map((item) => [item.date, item.subject, item.work, item.grade, item.weight, item.exam, item.points]);
    const csv = '\uFEFFsep=;\r\n' + [header, ...rows].map((row) => row.map(cell).join(';')).join('\r\n');
    const period = state.ui.gradesPeriod === 'all' ? 'god' : `period-${state.ui.gradesPeriod}`;
    downloadTextFile(`mesh-plus-ocenki-${period}.csv`, csv, 'text/csv;charset=utf-8');
    toast(`Экспортировано оценок: ${entries.length}`);
  };

  const copyGradesTable = async () => {
    const entries = gradesExportRows();
    const header = ['Дата', 'Предмет', 'Работа', 'Оценка', 'Вес'];
    const text = [header, ...entries.map((item) => [item.date, item.subject, item.work, item.grade, item.weight])]
      .map((row) => row.join('\t')).join('\n');
    await copyText(text, 'Таблица оценок скопирована');
  };

  const openGradesExport = () => {
    const entries = gradesExportRows();
    openModal({
      title: 'Экспорт оценок',
      subtitle: `${currentGradesPeriodLabel()} · ${entries.length} ${plural(entries.length, 'оценка', 'оценки', 'оценок')}`,
      body: `<div class="card soft"><div class="card-sub" style="margin-bottom:6px">Что попадёт в файл</div>
        <p style="font-size:14.5px;color:var(--muted)">Дата, предмет, работа, оценка, вес и признак экзамена. CSV открывается в Excel, «Numbers» и Google Таблицах. PDF сохраняется через диалог печати.</p></div>
        <div class="export-actions-grid">
          <button class="btn primary" data-action="grades-export-csv" type="button">${icon('download', 17)} Скачать CSV</button>
          <button class="btn" data-action="grades-export-copy" type="button">${icon('copy', 17)} Копировать таблицей</button>
          <button class="btn" data-action="grades-export-print" type="button">${icon('file', 17)} Печать / PDF</button>
        </div>
        <div class="card-sub" style="margin:0">В диалоге печати выбери «Сохранить как PDF», чтобы получить готовый файл.</div>`,
      footer: `<button class="btn ghost" data-action="modal-close" type="button">Закрыть</button>`,
    });
  };

  const scheduleActivities = () => (state.data?.schedule?.activities || [])
    .filter((lesson) => lesson && lesson.date)
    .slice()
    .sort((a, b) => `${a.date}|${a.begin_time || ''}`.localeCompare(`${b.date}|${b.begin_time || ''}`));

  const openSchedulePrint = () => {
    const all = scheduleActivities();
    const weekStart = scheduleWeekStart();
    const weekEnd = addDays(weekStart, 6);
    const weekCount = all.filter((lesson) => lesson.date >= weekStart && lesson.date <= weekEnd).length;
    openModal({
      title: 'Печать расписания',
      subtitle: 'Всё расписание или выбранная неделя на A4',
      body: `
        <div class="form-grid-2">
          <label class="field-label">Что печатать
            <select class="input" id="schedulePrintScope">
              <option value="all">Всё расписание (${all.length} ${plural(all.length, 'урок', 'урока', 'уроков')})</option>
              <option value="week">Неделя ${esc(humanDate(weekStart))} — ${esc(humanDate(weekEnd))} (${weekCount})</option>
            </select>
          </label>
          <label class="field-label">Ориентация
            <select class="input" id="schedulePrintOrientation">
              <option value="landscape">Альбомная</option>
              <option value="portrait">Книжная</option>
            </select>
          </label>
        </div>
        <label class="check-row"><input type="checkbox" id="schedulePrintDetails" checked /> Учителя, кабинеты, темы и домашнее задание</label>
        <div class="card soft"><p style="font-size:14px;color:var(--muted);margin:0">Каждый день будет оформлен отдельным блоком с временем, предметом, кабинетом и пометками «Контрольная» / «ЦДЗ». В диалоге печати можно сохранить PDF.</p></div>`,
      footer: `<button class="btn primary" data-action="schedule-print-run" type="button">${icon('file', 17)} Печать / PDF</button><button class="btn ghost" data-action="modal-close" type="button">Закрыть</button>`,
    });
  };

  const schedulePrintBody = (scope, details) => {
    const all = scheduleActivities();
    const weekStart = scheduleWeekStart();
    const weekEnd = addDays(weekStart, 6);
    const items = scope === 'week' ? all.filter((lesson) => lesson.date >= weekStart && lesson.date <= weekEnd) : all;
    if (!items.length) return `<div class="brand"><b>MESH+</b><span>${esc(profileName())}</span></div><h1>Расписание</h1><div class="empty">В расписании пока нет уроков.</div>`;
    const groups = new Map();
    for (const lesson of items) {
      if (!groups.has(lesson.date)) groups.set(lesson.date, []);
      groups.get(lesson.date).push(lesson);
    }
    const first = items[0].date;
    const last = items[items.length - 1].date;
    return `<div class="brand"><b>MESH+</b><span>${esc(profileName())}${className() ? ` · ${esc(className())}` : ''}</span></div>
      <h1>Расписание уроков</h1>
      <div class="meta">${scope === 'week' ? `Неделя ${esc(humanDate(weekStart))} — ${esc(humanDate(weekEnd))}` : `${esc(humanDateFull(first))} — ${esc(humanDateFull(last))}`} · уроков: ${items.length}${schoolName() ? ` · ${esc(schoolName())}` : ''}</div>
      ${[...groups.entries()].map(([date, lessons]) => `
        <div class="day">
          <div class="day-title">${esc(weekdayOf(date)[0].toUpperCase() + weekdayOf(date).slice(1))}, ${esc(humanDateFull(date))} <span class="muted">· ${lessons.length} ${plural(lessons.length, 'урок', 'урока', 'уроков')}</span></div>
          <table><thead><tr><th class="num">№</th><th class="num">Время</th><th>Предмет</th>${details ? '<th>Учитель</th><th class="num">Кабинет</th><th>Тема / ДЗ</th>' : ''}</tr></thead><tbody>
            ${lessons.map((lesson, index) => `<tr>
              <td class="num">${index + 1}</td>
              <td class="num">${esc(timeOf(lesson.begin_time))}${lesson.end_time ? `–${esc(timeOf(lesson.end_time))}` : ''}</td>
              <td><b>${esc(lesson.subject_name || 'Урок')}</b>${lesson.is_control_work ? '<span class="pill">КР</span>' : ''}${lesson.is_cancelled ? '<span class="pill">отменён</span>' : ''}${lesson.replaced ? '<span class="pill">замена</span>' : ''}${lesson.digital_count ? '<span class="pill">ЦДЗ</span>' : ''}</td>
              ${details ? `<td>${esc(lesson.teacher || '')}</td><td class="num">${esc(lesson.room || '')}</td><td>${esc([lesson.topic, lesson.homework_text].filter(Boolean).join(' · '))}</td>` : ''}
            </tr>`).join('')}
          </tbody></table>
        </div>`).join('')}`;
  };

  /* ------------------------------- identity ------------------------------ */

  const profile = () => state.data?.profile || {};
  const profileName = () => profile().full_name || state.status?.user?.name || 'Ученик';
  const profileFirst = () => firstName(profileName());
  const className = () => profile().class?.name || profile().class_name || state.status?.user?.class || '';
  const schoolName = () => profile().school?.name || state.status?.user?.school || '';

  const avatarMarkup = (extra = '', alt = '') => {
    const url = safeUrl(state.data?.avatarUrl || '');
    const name = profileName();
    return `<span class="avatar ${extra} ${url ? 'has-avatar' : ''}" ${url ? `style="background-image:url('${esc(url)}')"` : ''} title="${esc(alt || name)}">${url ? '' : esc(initials(name))}</span>`;
  };

  const heroAvatarMarkup = () => {
    const url = safeUrl(state.data?.avatarUrl || '');
    const name = profileName();
    return `<button class="hero-avatar ${url ? 'has-avatar' : ''}" data-action="open-profile" type="button" aria-label="Открыть профиль" ${url ? `style="background-image:url('${esc(url)}')"` : ''}>${url ? '' : esc(initials(name))}</button>`;
  };

  /* -------------------------------- grades ------------------------------- */

  const markEntries = () => {
    const entries = [];
    for (const group of state.data?.marks || []) {
      for (const mark of group.values || []) {
        const value = gradeValue(mark);
        if (value == null) continue;
        entries.push({
          ...mark,
          subjectId: group.subject_id,
          subject: group.subject_name,
          value,
          date: String(mark.date || mark.created_at || '').slice(0, 10),
          work: mark.work_type?.name || mark.type?.name || 'Работа на уроке',
        });
      }
    }
    return entries.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  };

  const overallAverage = () => {
    const officialRatingAverage = num(
      state.data?.rating?.me?.averageMark ??
      state.data?.rating?.me?.rank?.averageMarkFive
    );
    if (officialRatingAverage != null && officialRatingAverage > 0 && officialRatingAverage <= 5) {
      return officialRatingAverage;
    }
    const profileAverage = num(
      state.data?.profile?.gpa ??
      state.data?.profile?.average_mark ??
      state.data?.profile?.averageMark
    );
    if (profileAverage != null && profileAverage > 0 && profileAverage <= 5) return profileAverage;
    if (!state.ui.ratingSubject) {
      const liveRatingAverage = num(state.rating?.me?.averageMark ?? state.rating?.me?.rank?.averageMarkFive);
      if (liveRatingAverage != null && liveRatingAverage > 0 && liveRatingAverage <= 5) return liveRatingAverage;
    }
    const averages = (state.data?.averageMarks || [])
      .map((item) => num(item.mark))
      .filter((value) => value != null && value >= 2 && value <= 5);
    if (averages.length) {
      return averages.reduce((sum, value) => sum + value, 0) / averages.length;
    }
    const values = markEntries().map((entry) => entry.value);
    if (!values.length) return null;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  };

  const homeworkForDay = (iso) => (state.data?.homework || []).filter((item) => {
    const due = item.due_date || item.date || '';
    return due === iso;
  });

  const undoneHomework = (iso = todayIso()) => homeworkForDay(iso).filter((item) => item.is_done !== true);

  const attendanceSummary = () => state.data?.attendance?.summary || {
    percent: null,
    missed: 0,
    total: 0,
    excused: 0,
    unexcused: 0,
  };

  const ratingPlace = () => {
    const me = state.rating?.me || state.data?.rating?.me;
    if (!me) return null;
    return me.place || me.rank?.rankPlace || null;
  };

  const quarterLabel = (quarter) => {
    if (!quarter) return '';
    const raw = String(quarter.name || '').trim();
    const normalized = raw.toLowerCase();
    if (/^[1-4]$/.test(normalized)) return `${normalized} четверть`;
    if (/четверт|тримест|полугод/i.test(raw)) return raw;
    if (quarter.begin && quarter.end) {
      return `${shortDate(quarter.begin)} — ${shortDate(quarter.end)}`;
    }
    return raw || 'Период';
  };

  const quarters = () => (state.data?.quarters || []).filter((quarter) => !quarter.vacation);

  const currentQuarter = () => {
    const today = todayIso();
    return quarters().find((quarter) => today >= quarter.begin && today <= quarter.end) || null;
  };

  /* ------------------------------- auth UI ------------------------------- */

  const authUI = {
    mode: '', // '', oauth, qr, token, link
    busy: false,
    qr: '',
    link: '',
    message: '',
    error: '',
    email: false,
    emailError: '',
    polling: false,
    oauthUrl: '',
  };

  let qrTimer = null;
  const stopQrPoll = () => {
    if (qrTimer) clearInterval(qrTimer);
    qrTimer = null;
    authUI.polling = false;
  };

  const authButton = (action, label, primary = false, attrs = '') =>
    `<button class="btn ${primary ? 'primary' : ''}" data-action="${action}" type="button" ${attrs}>${label}</button>`;

  const renderAuthPanel = () => {
    const panel = $('#authPanel');
    if (!panel) return;
    const status = state.status || {};
    let html = '';

    if (authUI.busy && authUI.mode === 'qr' && !authUI.qr) {
      html = `<div class="auth-status">Готовлю QR-код и захожу на mos.ru…</div>
        <div class="skeleton" style="height:120px;border-radius:20px"></div>`;
    } else if (authUI.mode === 'qr') {
      html = `
        <div class="auth-box">
          ${authUI.qr ? `<div class="auth-qr">
            <img src="${esc(authUI.qr)}" alt="QR-код для входа в МЭШ" />
            <div>
              <b>Отсканируй код в приложении МЭШ</b>
              <small>Или открой ссылку на телефоне, где выполнен вход в МЭШ, и подтверди вход нового устройства.</small>
              ${authUI.link ? `<a href="${esc(authUI.link)}" target="_blank" rel="noopener" style="display:inline-block;margin-top:10px">Открыть ссылку для входа →</a>` : ''}
            </div>
          </div>` : `<div class="auth-status">Получаю QR-код…</div>`}
          <div class="auth-status ${authUI.error ? 'error' : ''}" id="qrStatus">${esc(authUI.error || authUI.message || (status.message || ''))}</div>
          ${authUI.email ? `
            <label for="qrEmailCode">Код из письма МЭШ</label>
            <input id="qrEmailCode" inputmode="numeric" autocomplete="one-time-code" placeholder="Например, 123456" />
            ${authUI.emailError ? `<div class="auth-status error">${esc(authUI.emailError)}</div>` : ''}
            <button class="btn primary" data-action="qr-email" type="button">Подтвердить код</button>
          ` : ''}
          <div class="auth-actions" style="grid-template-columns:1fr 1fr">
            ${authButton('auth-back', 'Назад')}
            ${authButton('qr-restart', 'Новый QR-код')}
          </div>
        </div>`;
    } else if (authUI.mode === 'oauth') {
      html = `
        <div class="auth-box">
          <b>Вход через mos.ru</b>
          <small style="color:var(--muted);font-size:12.5px;line-height:1.5">Открой официальную страницу, войди. После входа браузер попробует открыть приложение «Дневник МЭШ» — скопируй адрес, который начинается с <b>dnevnik-mes://</b>, и вставь его ниже.</small>
          <a class="btn primary" href="${esc(authUI.oauthUrl)}" target="_blank" rel="noopener">Открыть mos.ru ${icon('right', 18)}</a>
          <label for="authCallback">Ссылка после входа</label>
          <textarea id="authCallback" placeholder="dnevnik-mes://oauth2redirect?code=…&amp;state=…"></textarea>
          <div class="auth-actions" style="grid-template-columns:1fr 1fr">
            ${authButton('auth-back', 'Назад')}
            ${authButton('oauth-complete', 'Завершить вход', true)}
          </div>
        </div>`;
    } else if (authUI.mode === 'token') {
      html = `
        <div class="auth-box">
          <label for="authToken">Токен МЭШ (JWT)</label>
          <textarea id="authToken" placeholder="eyJhbGciOi…" spellcheck="false"></textarea>
          <small style="color:var(--muted);font-size:12px">Подходит, если ты уже умеешь доставать токен из приложения или расширения браузера. Токен хранится только в памяти сервера.</small>
          <div class="auth-actions" style="grid-template-columns:1fr 1fr">
            ${authButton('auth-back', 'Назад')}
            ${authButton('token-login', 'Войти', true)}
          </div>
        </div>`;
    } else if (authUI.mode === 'link') {
      html = `
        <div class="auth-box">
          <label for="authLink">Ссылка или код из письма МЭШ</label>
          <textarea id="authLink" placeholder="dnevnik-mes://… или eyJ…"></textarea>
          <small style="color:var(--muted);font-size:12px">Можно вставить как полную ссылку после OAuth, так и сам токен — сервер сам разберётся.</small>
          <div class="auth-actions" style="grid-template-columns:1fr 1fr">
            ${authButton('auth-back', 'Назад')}
            ${authButton('link-login', 'Войти', true)}
          </div>
        </div>`;
    } else {
      html = `
        <div class="auth-actions">
          ${authButton('oauth-start', `Войти через mos.ru ${icon('right', 18)}`, true)}
          ${authButton('qr-start', `${icon('qr', 18)} Войти по QR-коду`)}
        </div>
        <div class="auth-actions" style="grid-template-columns:1fr 1fr;margin-top:10px">
          <button class="btn ghost small" data-action="auth-token" type="button">Вставить токен</button>
          <button class="btn ghost small" data-action="auth-link" type="button">Вставить ссылку</button>
        </div>
        ${authUI.error ? `<div class="auth-status error">${esc(authUI.error)}</div>` : ''}
        ${status.message && !authUI.error ? `<div class="auth-status" style="color:var(--muted)">${esc(status.message)}</div>` : ''}`;
    }

    panel.innerHTML = html;
    if (authUI.mode === 'qr' && authUI.email) {
      const input = $('#qrEmailCode');
      if (input) input.focus();
    }
  };

  const renderAuthScreen = () => {
    let screen = $('#authScreen');
    if (!screen) {
      screen = document.createElement('div');
      screen.className = 'auth-screen';
      screen.id = 'authScreen';
      screen.innerHTML = `
        <div class="auth-card">
          <div class="auth-mark">M+</div>
          <div style="display:grid;gap:8px">
            <div class="eyebrow">MESH+ · Expressive</div>
            <h1>Дневник,<br />который рядом</h1>
            <p>Оценки, расписание, домашние задания и аналитика — из настоящего МЭШ, в одном спокойном интерфейсе.</p>
          </div>
          <div id="authPanel"></div>
          <p class="auth-note">Вход через официальный mos.ru. Пароль не запрашивается и не хранится: сервер работает на этом компьютере и держит сессию только в памяти.</p>
        </div>`;
      document.body.appendChild(screen);
      screen.addEventListener('click', handleAuthClick);
      screen.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.shiftKey && event.target.matches('input')) {
          event.preventDefault();
          const action = authUI.mode === 'qr' ? 'qr-email' : authUI.mode === 'token' ? 'token-login' : authUI.mode === 'oauth' ? 'oauth-complete' : 'link-login';
          handleAuthAction(action);
        }
      });
    }
    document.body.classList.add('mesh-locked');
    renderAuthPanel();
  };

  const hideAuthScreen = () => {
    stopQrPoll();
    const screen = $('#authScreen');
    if (screen) {
      screen.style.opacity = '0';
      screen.style.transition = 'opacity .2s ease';
      setTimeout(() => screen.remove(), 200);
    }
    document.body.classList.remove('mesh-locked');
  };

  const handleAuthClick = (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    handleAuthAction(target.dataset.action);
  };

  const handleAuthAction = async (action) => {
    if (action === 'auth-back') {
      stopQrPoll();
      authUI.mode = '';
      authUI.email = false;
      authUI.error = '';
      authUI.busy = false;
      authUI.qr = '';
      renderAuthPanel();
      return;
    }
    if (action === 'auth-token') {
      authUI.mode = 'token';
      authUI.error = '';
      renderAuthPanel();
      return;
    }
    if (action === 'auth-link') {
      authUI.mode = 'link';
      authUI.error = '';
      renderAuthPanel();
      return;
    }
    if (action === 'oauth-start') {
      authUI.mode = 'oauth';
      authUI.busy = true;
      authUI.error = '';
      renderAuthPanel();
      try {
        const result = await api('/api/auth/start');
        authUI.oauthUrl = result.authorizationUrl;
        authUI.busy = false;
        renderAuthPanel();
        window.open(result.authorizationUrl, '_blank', 'noopener');
      } catch (error) {
        authUI.busy = false;
        authUI.error = error.message;
        renderAuthPanel();
      }
      return;
    }
    if (action === 'oauth-complete') {
      const value = ($('#authCallback')?.value || '').trim();
      if (!value) return toast('Вставь ссылку после входа');
      authUI.busy = true;
      try {
        await api('/api/auth/complete', { method: 'POST', body: { url: value } });
        onLoggedIn();
      } catch (error) {
        authUI.busy = false;
        authUI.error = error.message;
        renderAuthPanel();
      }
      return;
    }
    if (action === 'qr-start' || action === 'qr-restart') {
      stopQrPoll();
      authUI.mode = 'qr';
      authUI.busy = true;
      authUI.error = '';
      authUI.email = false;
      authUI.emailError = '';
      authUI.qr = '';
      authUI.link = '';
      authUI.message = 'Готовлю QR-код…';
      renderAuthPanel();
      try {
        const result = await api('/api/auth/qr/start', { method: 'POST' });
        if (result.connected || result.qrStatus === 'connected') return onLoggedIn();
        authUI.busy = false;
        authUI.qr = result.qr || '';
        authUI.link = result.link || '';
        authUI.message = result.message || 'Ожидаю сканирование…';
        renderAuthPanel();
        startQrPoll();
      } catch (error) {
        authUI.busy = false;
        authUI.error = error.message;
        authUI.message = '';
        renderAuthPanel();
      }
      return;
    }
    if (action === 'qr-email') {
      const input = $('#qrEmailCode');
      const code = (input?.value || '').trim();
      if (!code) return toast('Введи код из письма');
      authUI.emailError = '';
      try {
        const result = await api('/api/auth/qr/email', { method: 'POST', body: { code } });
        if (result.connected) return onLoggedIn();
        if (result.status === 'email') {
          authUI.emailError = 'Код не подошёл. Проверь письмо и попробуй ещё раз.';
        } else if (result.status) {
          authUI.message = result.message || '';
        }
        renderAuthPanel();
      } catch (error) {
        authUI.emailError = error.message;
        renderAuthPanel();
      }
      return;
    }
    if (action === 'token-login') {
      const token = ($('#authToken')?.value || '').trim();
      if (!token) return toast('Вставь токен');
      authUI.busy = true;
      try {
        await api('/api/auth/token', { method: 'POST', body: { token } });
        onLoggedIn();
      } catch (error) {
        authUI.busy = false;
        authUI.error = error.message;
        renderAuthPanel();
      }
      return;
    }
    if (action === 'link-login') {
      const value = ($('#authLink')?.value || '').trim();
      if (!value) return toast('Вставь ссылку или токен');
      authUI.busy = true;
      try {
        if (/^eyJ/.test(value)) {
          await api('/api/auth/token', { method: 'POST', body: { token: value } });
        } else {
          await api('/api/auth/complete', { method: 'POST', body: { url: value } });
        }
        onLoggedIn();
      } catch (error) {
        authUI.busy = false;
        authUI.error = error.message;
        renderAuthPanel();
      }
    }
  };

  const startQrLoginFromProfile = () => {
    renderAuthScreen();
    handleAuthAction('qr-start');
  };

  const startQrPoll = () => {
    stopQrPoll();
    qrTimer = setInterval(pollQr, 2200);
  };

  const pollQr = async () => {
    if (authUI.polling) return;
    authUI.polling = true;
    try {
      const result = await api('/api/auth/qr/poll');
      if (result.connected || result.qrStatus === 'connected') {
        stopQrPoll();
        return onLoggedIn();
      }
      if (result.status === 'email') {
        stopQrPoll();
        authUI.email = true;
        authUI.message = result.message || 'Введи код из письма.';
        renderAuthPanel();
        return;
      }
      if (result.qr) authUI.qr = result.qr;
      if (result.link) authUI.link = result.link;
      if (result.message) {
        authUI.message = result.message;
        const line = $('#qrStatus');
        if (line) line.textContent = result.message;
        if (result.qr) renderAuthPanel();
      }
    } catch (error) {
      if (error.status === 409 || error.status === 410) {
        stopQrPoll();
        authUI.error = error.message;
        authUI.message = '';
        renderAuthPanel();
      }
    } finally {
      authUI.polling = false;
    }
  };

  const onLoggedIn = async () => {
    stopQrPoll();
    hideAuthScreen();
    state.meals = null;
    state.card = null;
    state.moskvenok = null;
    toast('Аккаунт МЭШ подключён');
    await loadEverything(true);
  };

  /* ------------------------------ data loading --------------------------- */

  const loadEverything = async (force = false) => {
    state.loading = true;
    state.error = '';
    renderPage();
    try {
      const data = await api(`/api/data${force ? '?force=1' : ''}`);
      state.data = data;
      state.loading = false;
      state.ui.scheduleLesson = null;
      if (state.ui.scheduleDay !== todayIso()) state.ui.scheduleDay = todayIso();
      renderPage();
      ensureRating(state.ui.ratingSubject, { force: true });
      ensureGifts();
      maybeNotifyTestReminders();
    } catch (error) {
      state.loading = false;
      if (error.status === 401) {
        state.status = { connected: false, message: error.message };
        renderAuthScreen();
        return;
      }
      state.error = error.message;
      renderPage();
    }
  };

  const ensureRating = async (subjectId = state.ui.ratingSubject || '', options = {}) => {
    const sid = subjectId ? String(subjectId) : '';
    const key = sid || 'all';
    const force = options.force === true;
    const refresh = options.refresh === true;
    const cached = state.ratingCache[key];
    if (!force && !refresh && cached) {
      state.rating = cached;
      state.ratingError = '';
      state.ui.ratingLoading = false;
      state.loadingExtra.rating = false;
      renderPage();
      return;
    }
    if (!force && state.ui.ratingLoading && state.ui.ratingSubject === sid) return;

    state.ui.ratingSubject = sid;
    state.ui.ratingLoading = true;
    state.loadingExtra.rating = true;
    const requestId = ++state.ratingRequest;
    if (!cached) renderPage();
    try {
      const query = sid ? `?subjectId=${encodeURIComponent(sid)}${force ? '&force=1' : ''}` : (force ? '?force=1' : '');
      const data = await api(`/api/rating${query}`);
      if (requestId !== state.ratingRequest) return; // a newer subject was requested
      state.ratingCache[key] = data;
      state.rating = data;
      state.ratingError = '';
    } catch (error) {
      if (requestId === state.ratingRequest) state.ratingError = error.message || 'Рейтинг недоступен';
    } finally {
      if (requestId === state.ratingRequest) {
        state.ui.ratingLoading = false;
        state.loadingExtra.rating = false;
        renderPage();
        // The server answers immediately, then resolves classmate names in the
        // background. Pull them in once the cache has warmed up.
        if (state.rating?.namesPending && !options.nameRetry) {
          setTimeout(() => {
            if (state.ui.ratingSubject === sid && state.page === 'rating') {
              ensureRating(sid, { refresh: true, nameRetry: true });
            }
          }, 1600);
        }
      }
    }
  };

  const ensureGifts = async (force = false) => {
    if (state.loadingExtra.gifts) return;
    state.loadingExtra.gifts = true;
    try {
      state.gifts = await api(`/api/gifts${force ? '?force=1' : ''}`);
      if (state.page === 'dashboard' || state.page === 'gifts') renderPage();
    } catch { /* подарки опциональны */ }
    state.loadingExtra.gifts = false;
  };

  const ensurePortfolio = async (force = false) => {
    if (state.loadingExtra.portfolio) return;
    state.loadingExtra.portfolio = true;
    renderPage();
    try {
      state.portfolio = await api(`/api/portfolio${force ? '?force=1' : ''}`);
    } catch (error) {
      state.portfolio = { rewards: [], events: [], diagnostics: [], available: false, error: error.message };
    }
    state.loadingExtra.portfolio = false;
    renderPage();
  };

  const ensureCard = async (force = false) => {
    if (state.loadingExtra.card) return;
    state.loadingExtra.card = true;
    renderPage();
    try {
      const response = await api(`/api/card${force ? '?force=1' : ''}`);
      state.card = response.card || null;
    } catch (error) {
      state.card = { error: error.message };
    }
    state.loadingExtra.card = false;
    renderPage();
  };

  const ensureMeals = async (force = false) => {
    if (state.loadingExtra.meals) return;
    state.loadingExtra.meals = true;
    try {
      state.meals = await api(`/api/meals${force ? '?force=1' : ''}`);
    } catch (error) {
      state.meals = { available: false, error: error.message || 'Не удалось загрузить данные питания.' };
    } finally {
      state.loadingExtra.meals = false;
      if (state.page === 'moskvenok' ||
          (state.page === 'dashboard' && ['classic', 'bento'].includes(state.settings.dashboardLayout))) renderPage();
    }
  };

  const ensureMoskvenok = async (force = false) => {
    if (state.loadingExtra.moskvenok) return;
    state.loadingExtra.moskvenok = true;
    try {
      state.moskvenok = await api(`/api/moskvenok${force ? '?force=1' : ''}`);
    } catch (error) {
      state.moskvenok = { available: false, error: error.message || 'Карта «Москвёнок» недоступна.' };
    } finally {
      state.loadingExtra.moskvenok = false;
      if (state.page === 'moskvenok') renderPage();
    }
  };

  const enableMoskvenok = async () => {
    if (state.loadingExtra.moskvenok) return;
    state.loadingExtra.moskvenok = true;
    renderPage();
    try {
      state.moskvenok = await api('/api/moskvenok/enable', { method: 'POST' });
      toast('Карта «Москвёнок» подключена');
    } catch (error) {
      toast(error.message);
    } finally {
      state.loadingExtra.moskvenok = false;
      if (state.page === 'moskvenok') renderPage();
    }
  };

  const openMoskvenokQr = async () => {
    try {
      toast('Обновляю QR-код карты…');
      const card = await api('/api/moskvenok?force=1');
      state.moskvenok = card;
      if (state.page === 'moskvenok') renderPage();
      if (!card.qr) {
        toast(card.processing ? 'Карта готовится. Попробуй обновить через несколько секунд.' : 'МЭШ не вернул QR-код карты.');
        return;
      }
      const valid = Number(card.validTimeMs) > 0
        ? `Действует около ${Math.max(1, Math.ceil(Number(card.validTimeMs) / 60000))} мин.`
        : 'Код одноразовый — не публикуй его.';
      openModal({
        title: `QR-код «${esc(card.docName || 'Москвёнок')}»`,
        subtitle: valid,
        body: `<div class="moskvenok-qr-modal"><img src="${esc(card.qr)}" alt="Одноразовый QR-код карты Москвёнок"><p>Предъяви QR-код на турникете или в столовой. Код виден только в этом окне.</p></div>`,
        footer: `<button class="btn primary" data-action="moskvenok-qr" type="button">${icon('refresh', 16)} Обновить QR</button><button class="btn ghost" data-action="modal-close" type="button">Закрыть</button>`,
      });
    } catch (error) {
      toast(error.message);
    }
  };

  /* ------------------------------- chrome -------------------------------- */

  const navItem = (page) => {
    let count = '';
    if (page.id === 'homework') {
      const undone = undoneHomework(todayIso()).length;
      if (undone) count = `<span class="nav-count">${undone}</span>`;
    }
    if (page.id === 'notifications') {
      const total = (state.data?.notifications || []).length;
      if (total && !state.ui.notificationsSeen) count = '<span class="nav-dot"></span>';
    }
    return `<button class="nav-item ${state.page === page.id ? 'active' : ''}" data-page="${page.id}" type="button">
      <span class="nav-icon">${icon(page.icon)}</span><span>${esc(page.label)}</span>${count}
    </button>`;
  };

  const applyAvatarNode = (node) => {
    if (!node) return;
    const url = safeUrl(state.data?.avatarUrl || '');
    node.textContent = url ? '' : initials(profileName());
    node.classList.toggle('has-avatar', Boolean(url));
    node.style.backgroundImage = url ? `url("${url}")` : '';
  };

  const updateDockPill = () => {
    const dock = $('#mobileDock');
    if (!dock) return;
    const pill = $('.dock-pill', dock);
    if (!pill) return;
    const active = $('.dock-item.active', dock);
    if (!active) {
      pill.style.opacity = '0';
      pill.style.width = '0px';
      return;
    }
    const dockRect = dock.getBoundingClientRect();
    const rect = active.getBoundingClientRect();
    if (!rect.width) return;
    pill.style.opacity = '1';
    pill.style.width = `${rect.width}px`;
    pill.style.transform = `translateX(${rect.left - dockRect.left}px)`;
  };

  const renderChrome = () => {
    const nav = $('#mainNav');
    if (nav) {
      const main = PAGES.filter((page) => page.group === 'main' && !page.hidden);
      const personal = PAGES.filter((page) => page.group === 'personal' && page.id !== 'settings');
      nav.innerHTML = main.map(navItem).join('') +
        '<div style="height:1px;background:var(--surface-2);margin:10px 14px"></div>' +
        personal.map(navItem).join('');
    }
    const dock = $('#mobileDock');
    if (dock) {
      if (!dock.querySelector('.dock-pill')) {
        dock.innerHTML = `<span class="dock-pill" aria-hidden="true"></span>` + DOCK_PAGES.map((id) => {
          const page = PAGES.find((item) => item.id === id);
          return `<button class="dock-item ${state.page === id ? 'active' : ''}" data-page="${id}" type="button">
            ${icon(page?.icon || 'home', 20)}<span>${esc(page?.label?.replace('Домашние задания', 'ДЗ') || '')}</span>
          </button>`;
        }).join('');
      } else {
        $$('.dock-item', dock).forEach((item) => {
          item.classList.toggle('active', item.dataset.page === state.page);
        });
      }
      requestAnimationFrame(updateDockPill);
    }
    const crumb = $('#crumb');
    if (crumb) crumb.textContent = PAGE_TITLES[state.page] || 'MESH+';

    const sideName = $('#sideName');
    if (sideName) sideName.textContent = profileName();
    const sideMeta = $('#sideMeta');
    if (sideMeta) sideMeta.textContent = [className(), schoolName()].filter(Boolean).join(' · ') || 'Мой профиль';
    const mini = $('#profileMini');
    if (mini) mini.onclick = () => navigate('profile');
    applyAvatarNode($('#sideAvatar'));
    applyAvatarNode($('#topAvatar'));

    const top = $('#topAvatar');
    if (top) top.onclick = () => navigate('profile');

    const dot = $('#notifDot');
    const hasNotifications = (state.data?.notifications || []).length > 0 && !state.ui.notificationsSeen;
    if (dot) dot.hidden = !hasNotifications;

    $$('.nav-settings').forEach((button) => {
      button.classList.toggle('active', state.page === 'settings');
    });
    document.title = `${PAGE_TITLES[state.page] || 'MESH+'} — MESH+`;
  };

  const navigate = (page, options = {}) => {
    if (!PAGE_TITLES[page]) return;
    state.page = page;
    state.error = '';
    if (page === 'notifications') state.ui.notificationsSeen = true;
    if (page === 'gifts' && !state.gifts) ensureGifts();
    if (page === 'portfolio' && !state.portfolio) ensurePortfolio();
    if (page === 'rating' && !state.rating) ensureRating(state.ui.ratingSubject);
    closeModal();
    closeSearch();
    const sidebar = $('#sidebar');
    if (sidebar) sidebar.classList.remove('open');
    window.scrollTo({ top: 0, behavior: options.instant ? 'auto' : 'smooth' });
    renderPage();
  };

  /* ------------------------------- dashboard ----------------------------- */

  const nextSchoolDay = () => {
    let cursor = addDays(todayIso(), 1);
    for (let i = 0; i < 14; i += 1) {
      const has = (state.data?.schedule?.activities || []).some((item) => item.date === cursor && !item.is_cancelled);
      if (has) return cursor;
      cursor = addDays(cursor, 1);
    }
    return addDays(todayIso(), 1);
  };

  const goalStats = (goal = state.settings.goal) => {
    const values = markEntries().map((entry) => entry.value);
    const n = values.length;
    const rawSum = values.reduce((total, value) => total + value, 0);
    const average = overallAverage() ?? (n ? rawSum / n : null);
    const sum = average != null && n ? average * n : rawSum;
    if (!n || average == null) return { n, sum, average, needed: null, reached: false };
    const target = num(goal) || 4.7;
    if (target <= average) return { n, sum, average, needed: 0, reached: true, target };
    if (target >= 5) return { n, sum, average, needed: null, reached: false, target };
    const needed = Math.max(0, Math.ceil((target * n - sum) / (5 - target)));
    return { n, sum, average, needed, reached: false, target };
  };

  const statCard = ({ label, value, suffix = '', foot = '', iconName = 'grades', highlight = false }) => `
    <article class="stat-card ${highlight ? 'highlight' : ''}">
      <div class="stat-top"><span>${esc(label)}</span><span class="stat-icon">${icon(iconName, 19)}</span></div>
      <div class="stat-value">${value}${suffix ? `<small> ${esc(suffix)}</small>` : ''}</div>
      <div class="stat-foot">${foot}</div>
    </article>`;

  const dashboardModuleShell = (id, body) => {
    const meta = DASHBOARD_MODULES[id] || { name: id, icon: 'info' };
    return `<article class="dashboard-module dashboard-module-${esc(id)}" data-module="${esc(id)}">
      <div class="dashboard-module-head">
        <span class="dashboard-module-icon">${icon(meta.icon, 18)}</span>
        <h3>${esc(meta.name)}</h3>
      </div>
      ${body}
    </article>`;
  };

  const renderDashboardModule = (id) => {
    const data = state.data || {};
    if (id === 'tomorrow') {
      const day = nextSchoolDay();
      const lessons = (data.schedule?.activities || []).filter((item) => item.date === day && !item.is_cancelled).slice(0, 4);
      return dashboardModuleShell(id, `
        <div class="dashboard-module-note">${esc(relativeDay(day))} · ${esc(humanDate(day))}</div>
        <div class="dashboard-module-list">
          ${lessons.length ? lessons.map((lesson) => `
            <div class="dashboard-list-row">
              <time>${esc(timeOf(lesson.begin_time))}</time>
              <span><b>${esc(lesson.subject_name || 'Урок')}</b><small>${esc(lesson.room ? `Каб. ${lesson.room}` : 'По расписанию')}</small></span>
            </div>`).join('') : '<div class="inline-empty">Уроков нет — можно выдохнуть.</div>'}
        </div>
        <button class="btn small" data-page="schedule" type="button">Всё расписание</button>`);
    }
    if (id === 'rating') {
      const place = ratingPlace();
      const total = state.rating?.items?.length || data.rating?.items?.length || 0;
      return dashboardModuleShell(id, `
        <div class="dashboard-module-value">${place || '—'}<small> место</small></div>
        <div class="dashboard-module-note">${total ? `из ${total} учеников класса` : 'Рейтинг загружается…'}</div>
        ${state.rating?.classAverage ? `<div class="dashboard-module-note">Средний балл класса: <b>${fixed(state.rating.classAverage)}</b></div>` : ''}
        <button class="btn small" data-page="rating" type="button">Рейтинг класса</button>`);
    }
    if (id === 'marks') {
      const items = markEntries().slice(0, 4);
      return dashboardModuleShell(id, `
        <div class="dashboard-module-list">
          ${items.length ? items.map((entry) => `
            <div class="dashboard-list-row dashboard-mark-row">
              <span class="dashboard-mark-subject">${esc(entry.subject)}</span>
              <span class="dashboard-mark-work">${esc(entry.work)} · ${esc(shortDate(entry.date))}</span>
              ${gradeChip(entry.value, 'small')}
            </div>`).join('') : '<div class="inline-empty">Оценок пока нет.</div>'}
        </div>
        <button class="btn small" data-page="grades" type="button">Все оценки</button>`);
    }
    if (id === 'attendance') {
      const summary = attendanceSummary();
      return dashboardModuleShell(id, `
        <div class="dashboard-module-value">${pct(summary.percent)}</div>
        <div class="bar"><i style="width:${summary.percent || 0}%"></i></div>
        <div class="dashboard-module-note">Пропущено <b>${summary.missed || 0}</b> ${plural(summary.missed || 0, 'урок', 'урока', 'уроков')} за год</div>
        <button class="btn small" data-page="attendance" type="button">Подробнее</button>`);
    }
    if (id === 'goal') {
      const goal = goalStats();
      return dashboardModuleShell(id, `
        <div class="dashboard-module-value">${goal.average == null ? '—' : fixed(goal.average)}<small> / ${fixed(state.settings.goal)}</small></div>
        <div class="bar"><i style="width:${goal.average == null ? 0 : Math.min(100, (goal.average / 5) * 100)}%"></i></div>
        <div class="dashboard-module-note">${goal.reached ? 'Цель достигнута — удерживай темп.' : goal.needed == null ? 'Нужны только пятёрки.' : `До цели осталось <b>${goal.needed}</b> ${plural(goal.needed, 'пятёрка', 'пятёрки', 'пятёрок')}.`}</div>
        <button class="btn small" data-page="analytics" type="button">Калькулятор цели</button>`);
    }
    if (id === 'tests') {
      const tests = (data.tests || [])
        .filter((item) => item.date && item.date >= todayIso())
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .slice(0, 3);
      return dashboardModuleShell(id, `
        <div class="dashboard-module-list">
          ${tests.length ? tests.map((test) => `
            <div class="dashboard-list-row">
              <time>${esc(shortDate(test.date))}</time>
              <span><b>${esc(test.subject || 'Контрольная')}</b><small>${esc(test.form || 'Проверочная работа')}</small></span>
            </div>`).join('') : '<div class="inline-empty">Ближайших контрольных нет.</div>'}
        </div>
        <button class="btn small" data-page="tests" type="button">Календарь контрольных</button>`);
    }
    if (id === 'moskvenok') {
      const meals = state.meals;
      if (!meals && !state.loadingExtra.meals) ensureMeals();
      return dashboardModuleShell(id, meals?.available
        ? `<div class="dashboard-module-value">${meals.balanceRub == null ? '—' : Number(meals.balanceRub).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}<small> ₽</small></div>
           <div class="dashboard-module-note">${meals.dailyLimitRub ? `Лимит ${Number(meals.dailyLimitRub).toLocaleString('ru-RU')} ₽/день` : 'Баланс школьного питания'}</div>
           <button class="btn small" data-page="moskvenok" type="button">Карта и питание</button>`
        : `<div class="inline-empty">${meals?.error ? esc(meals.error) : 'Баланс школьного питания'}</div>
           <button class="btn small" data-page="moskvenok" type="button">Открыть «Москвёнок»</button>`);
    }
    if (id === 'portfolio') {
      const portfolio = state.portfolio;
      return dashboardModuleShell(id, `
        <div class="dashboard-module-stats">
          <div><b>${portfolio?.rewards?.length ?? '—'}</b><small>наград</small></div>
          <div><b>${portfolio?.events?.length ?? '—'}</b><small>событий</small></div>
        </div>
        <button class="btn small" data-page="portfolio" type="button">Открыть портфолио</button>`);
    }
    if (id === 'notifications') {
      const items = (data.notifications || []).slice(0, 3);
      return dashboardModuleShell(id, `
        <div class="dashboard-module-list">
          ${items.length ? items.map((item) => `
            <div class="dashboard-list-row dashboard-notification-row">
              <span class="dashboard-notification-icon">${icon('bell', 15)}</span>
              <span><b>${esc(item.title || 'Уведомление')}</b><small>${esc(item.date ? (String(item.date).length > 10 ? timeAgo(item.date) : humanDate(item.date)) : '')}</small></span>
            </div>`).join('') : '<div class="inline-empty">Новых уведомлений нет.</div>'}
        </div>
        <button class="btn small" data-page="notifications" type="button">Все уведомления</button>`);
    }
    if (id === 'subjects') {
      const subjects = (data.averageMarks || [])
        .map((item) => ({ name: item.name, mark: num(item.mark) }))
        .filter((item) => item.mark != null)
        .sort((a, b) => b.mark - a.mark)
        .slice(0, 4);
      return dashboardModuleShell(id, `
        <div class="subject-bars">
          ${subjects.length ? subjects.map((subject) => `
            <div class="subject-bar-row">
              <span>${esc(subject.name)}</span>
              <div class="bar thin"><i style="width:${(subject.mark / 5) * 100}%"></i></div>
              <strong>${fixed(subject.mark)}</strong>
            </div>`).join('') : '<div class="inline-empty">Недостаточно данных.</div>'}
        </div>`);
    }
    return '';
  };

  const renderDashboard = () => {
    const data = state.data;
    const avg = overallAverage();
    const place = ratingPlace();
    const ratingItems = state.rating?.items || data.rating?.items || [];
    const tomorrow = addDays(todayIso(), 1);
    const hwToday = homeworkForDay(todayIso());
    const hwTomorrow = homeworkForDay(tomorrow);
    const summary = attendanceSummary();
    const currentDay = todayIso();
    const todayLessons = lessonsFor(currentDay).filter((lesson) => !lesson.is_cancelled).slice(0, 5);
    const undoneToday = undoneHomework(currentDay);
    const todoToday = undoneHomework(currentDay).slice(0, 4);
    const latestMarks = markEntries().slice(0, 4);
    const nextTest = (data.tests || [])
      .filter((item) => item.date && item.date >= currentDay)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))[0] || null;
    const lessonRows = todayLessons.length ? todayLessons.map((lesson) => `<div class="dashboard-agenda-row">
      <time>${esc(timeOf(lesson.begin_time))}</time>
      <span><b>${esc(lesson.subject_name || 'Урок')}</b><small>${esc([lesson.room && `каб. ${lesson.room}`, lesson.teacher].filter(Boolean).join(' · ') || 'По расписанию')}</small></span>
      ${lesson.is_control_work ? '<span class="pill warn">КР</span>' : ''}
    </div>`).join('') : '<div class="dashboard-empty">На сегодня уроков нет.</div>';
    const homeworkRows = todoToday.length ? todoToday.map((item) => `<button class="dashboard-agenda-row dashboard-homework-row" data-action="open-hw" data-id="${esc(item.id)}" type="button">
      <time>${icon('homework', 14)}</time>
      <span><b>${esc(item.subject_name || 'Домашнее задание')}</b><small>${esc(String(item.description || '').slice(0, 70) || 'Открой задание, чтобы посмотреть условие')}</small></span>
      ${item.has_digital_test ? '<span class="pill accent">ЦДЗ</span>' : ''}
    </button>`).join('') : '<div class="dashboard-empty">На сегодня невыполненных заданий нет.</div>';
    const latestMarkRows = latestMarks.length ? latestMarks.map((entry) => `<div class="journal-row">
      <span class="subject">${esc(entry.subject)}</span><span class="work">${esc(entry.work)} · ${esc(entry.date ? shortDate(entry.date) : '')}</span>${gradeChip(entry.value, 'small')}
    </div>`).join('') : '<div class="dashboard-empty">Оценок пока нет.</div>';

    if (state.settings.dashboardLayout === 'day-plan') {
      return `<div class="page dashboard-page dashboard-day-plan-page">
        <div class="day-plan-heading">
          <div class="day-plan-intro">
            <div class="eyebrow">${esc(relativeDay(currentDay))} · ${esc(humanDateFull(currentDay))}</div>
            <h1>План на день</h1>
            <p>${esc(profileFirst())}, вот уроки, задания и ближайшее важное.</p>
          </div>
          <div class="day-plan-score"><small>СРЕДНИЙ БАЛЛ</small><b>${avg == null ? '—' : fixed(avg)}</b><span>из 5 · ${markEntries().length} оценок</span></div>
          <button class="btn small dashboard-refresh" data-action="refresh-data" type="button">${icon('refresh', 15)} Обновить</button>
        </div>
        <div class="day-plan-layout">
          <article class="day-plan-main">
            <div class="day-plan-section-head"><div><small>РАСПИСАНИЕ</small><h2>Сегодня</h2></div><button class="text-link" data-page="schedule" type="button">Всё расписание →</button></div>
            <div class="day-plan-list">${lessonRows}</div>
            <div class="day-plan-section-head day-plan-homework-head"><div><small>СДАТЬ СЕГОДНЯ</small><h2>Домашние задания</h2></div><button class="text-link" data-page="homework" type="button">Все задания →</button></div>
            <div class="day-plan-list">${homeworkRows}</div>
          </article>
          <aside class="day-plan-rail">
            <article class="day-plan-metric"><small>НЕВЫПОЛНЕНО</small><b>${undoneToday.length}<em> из ${hwToday.length}</em></b><span>${hwTomorrow.length ? `На завтра ещё ${hwTomorrow.length} ${plural(hwTomorrow.length, 'задание', 'задания', 'заданий')}` : 'На завтра пока свободно'}</span></article>
            <article class="day-plan-focus">
              <small>${nextTest ? 'БЛИЖАЙШАЯ КОНТРОЛЬНАЯ' : 'ПОСЕЩАЕМОСТЬ'}</small>
              <b>${nextTest ? esc(nextTest.subject || 'Контрольная') : pct(summary.percent)}</b>
              <span>${nextTest ? `${esc(relativeDay(nextTest.date))} · ${esc(humanDate(nextTest.date))}${nextTest.start ? ` · ${esc(timeOf(nextTest.start))}` : ''}` : `Пропущено ${summary.missed || 0} уроков за год`}</span>
              <button class="btn small" data-page="${nextTest ? 'tests' : 'attendance'}" type="button">${nextTest ? 'Подготовиться' : 'Подробнее'}</button>
            </article>
            <article class="day-plan-recent"><div class="day-plan-section-head"><div><small>ПОСЛЕДНИЕ РАБОТЫ</small><h2>Оценки</h2></div><button class="text-link" data-page="grades" type="button">Все →</button></div>${latestMarkRows}</article>
          </aside>
        </div>
      </div>`;
    }

    if (state.settings.dashboardLayout === 'quiet') {
      return `<div class="page dashboard-page dashboard-quiet-page">
        <div class="quiet-heading">
          <div><div class="eyebrow">${esc(relativeDay(currentDay))} · ${esc(humanDateFull(currentDay))}</div><h1>Здравствуйте, ${esc(profileFirst())}</h1><p>${esc(className() ? `${className()} класс` : 'Собрали главное на сегодня.')}</p></div>
          <div class="quiet-average"><small>СРЕДНИЙ</small><b>${avg == null ? '—' : fixed(avg)}</b><span>из 5</span></div>
          <button class="btn small dashboard-refresh" data-action="refresh-data" type="button">${icon('refresh', 15)} Обновить</button>
        </div>
        <div class="quiet-stats">
          <div><small>ДОМАШНИЕ ЗАДАНИЯ</small><b>${undoneToday.length}</b><span>осталось сегодня</span></div>
          <div><small>ПОСЕЩАЕМОСТЬ</small><b>${pct(summary.percent)}</b><span>за учебный год</span></div>
          <div><small>МЕСТО В КЛАССЕ</small><b>${place || '—'}${ratingItems.length ? `<em> / ${ratingItems.length}</em>` : ''}</b><span>по среднему баллу</span></div>
        </div>
        <div class="quiet-columns">
          <article class="quiet-panel"><div class="day-plan-section-head"><div><small>РАСПИСАНИЕ</small><h2>Сегодня</h2></div><button class="text-link" data-page="schedule" type="button">Открыть →</button></div><div class="day-plan-list">${lessonRows}</div></article>
          <article class="quiet-panel"><div class="day-plan-section-head"><div><small>СРОК СДАЧИ</small><h2>Задания</h2></div><button class="text-link" data-page="homework" type="button">Открыть →</button></div><div class="day-plan-list">${homeworkRows}</div></article>
        </div>
        <div class="quiet-bottom">
          <article class="quiet-panel"><div class="day-plan-section-head"><div><small>ПОСЛЕДНИЕ РАБОТЫ</small><h2>Оценки</h2></div><button class="text-link" data-page="grades" type="button">Все →</button></div>${latestMarkRows}</article>
          <article class="quiet-panel"><small>${nextTest ? 'БЛИЖАЙШАЯ КОНТРОЛЬНАЯ' : 'БЛИЖАЙШЕЕ ВАЖНОЕ'}</small><h2>${nextTest ? esc(nextTest.subject || 'Контрольная') : (hwTomorrow.length ? `${hwTomorrow.length} задания на завтра` : 'Пока всё спокойно')}</h2><p>${nextTest ? `${esc(relativeDay(nextTest.date))} · ${esc(humanDate(nextTest.date))}` : 'План и сроки обновляются из МЭШ.'}</p><button class="btn small" data-page="${nextTest ? 'tests' : 'homework'}" type="button">${nextTest ? 'Открыть контрольные' : 'Домашние задания'}</button></article>
        </div>
      </div>`;
    }

    if (state.settings.dashboardLayout === 'bento') {
      const bentoLessons = lessonsFor(currentDay)
        .filter((lesson) => !lesson.is_cancelled)
        .slice(0, 4)
        .map((lesson) => ({
          time: timeOf(lesson.begin_time) || 'УРОК',
          title: lesson.subject_name || 'Урок',
          note: [lesson.room && `каб. ${lesson.room}`, lesson.teacher].filter(Boolean).join(' · ') || 'По расписанию',
          kind: 'УРОК',
        }));
      const todayHomework = undoneToday.slice(0, 2).map((item) => ({
        time: 'ДОМА',
        title: item.subject_name || 'Домашнее задание',
        note: String(item.description || 'Открой задание, чтобы посмотреть условие').slice(0, 72),
        kind: item.has_digital_test ? 'ЦДЗ' : 'ДЗ',
      }));
      const planRows = [...bentoLessons, ...todayHomework].slice(0, 5);
      const nextTest = (data.tests || [])
        .filter((item) => item.date && item.date >= currentDay)
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];
      const nextHomework = (state.data?.homework || [])
        .filter((item) => !item.is_done && item.due_date && item.due_date >= currentDay)
        .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))[0];
      const focus = nextTest
        ? {
            eyebrow: 'Скоро',
            title: nextTest.subject || 'Контрольная',
            note: `${humanDate(nextTest.date)}${nextTest.form ? ` · ${nextTest.form}` : ''}`,
            page: 'tests',
            action: 'Все контрольные',
          }
        : nextHomework
          ? {
              eyebrow: 'Не забудь',
              title: nextHomework.subject_name || 'Домашнее задание',
              note: `Сдать до ${humanDate(nextHomework.due_date)}`,
              page: 'homework',
              action: 'Открыть задания',
            }
          : {
              eyebrow: 'На горизонте',
              title: 'Пока всё спокойно',
              note: 'Ближайших контрольных и срочных заданий нет.',
              page: 'schedule',
              action: 'Посмотреть расписание',
            };

      return `<div class="page dashboard-page dashboard-bento-page">
        <div class="bento-dashboard-top">
          <section class="bento-welcome">
            <div class="eyebrow">${esc(relativeDay(currentDay))} · ${esc(humanDateFull(currentDay))}</div>
            <h1>Всё под контролем,<br />${esc(profileFirst())}.</h1>
            <p>${undoneToday.length} ${plural(undoneToday.length, 'задание', 'задания', 'заданий')} · ${bentoLessons.length ? `первый урок в ${esc(bentoLessons[0].time)}` : 'сегодня можно выдохнуть'}</p>
          </section>
          <article class="bento-score-tile">
            <div class="stat-top"><span>Средний балл</span><span class="stat-icon">${icon('grades', 18)}</span></div>
            <div class="bento-score-value">${avg == null ? '—' : fixed(avg)}<small> из 5</small></div>
            <div class="stat-foot">${markEntries().length} ${plural(markEntries().length, 'оценка', 'оценки', 'оценок')}${state.rating?.classAverage ? ` · класс ${fixed(state.rating.classAverage)}` : ''}</div>
            <div class="bar"><i style="width:${avg == null ? 0 : Math.min(100, (avg / 5) * 100)}%"></i></div>
          </article>
        </div>

        <div class="bento-kpis">
          <article class="bento-kpi">
            <span class="bento-kpi-icon">${icon('homework', 19)}</span>
            <small>Задания сегодня</small>
            <b>${undoneHomework(todayIso()).length}<em> из ${hwToday.length}</em></b>
            <span class="bento-kpi-note">${hwTomorrow.length ? `На завтра: ${hwTomorrow.length}` : 'Сроки на сегодня'}</span>
          </article>
          <article class="bento-kpi">
            <span class="bento-kpi-icon">${icon('clock', 19)}</span>
            <small>Посещаемость</small>
            <b>${pct(summary.percent)}</b>
            <span class="bento-kpi-note">Пропущено ${summary.missed || 0} ${plural(summary.missed || 0, 'урок', 'урока', 'уроков')}</span>
          </article>
        </div>

        <div class="bento-dashboard-lower">
          <article class="bento-plan-tile">
            <div class="bento-tile-head"><div><div class="bento-tile-eyebrow">${esc(WEEK_FULL[weekIndex(todayIso())])} · план</div><h2>План на сегодня</h2></div><button class="text-link" data-page="schedule" type="button">Расписание →</button></div>
            <div class="bento-plan-list">
              ${planRows.length ? planRows.map((item) => `<div class="bento-plan-row">
                <span class="bento-plan-time">${esc(item.time)}</span>
                <span class="bento-plan-copy"><b>${esc(item.title)}</b><small>${esc(item.note)}</small></span>
                <span class="pill">${esc(item.kind)}</span>
              </div>`).join('') : '<div class="inline-empty">На сегодня нет уроков и невыполненных заданий.</div>'}
            </div>
            <button class="btn small" data-page="homework" type="button">${icon('homework', 15)} Домашние задания</button>
          </article>
          <article class="bento-focus-tile">
            <div class="bento-tile-eyebrow">${esc(focus.eyebrow)}</div>
            <div class="bento-focus-mark">${icon(nextTest ? 'test' : 'sparkles', 22)}</div>
            <h2>${esc(focus.title)}</h2>
            <p>${esc(focus.note)}</p>
            <button class="btn" data-page="${esc(focus.page)}" type="button">${esc(focus.action)} ${icon('right', 15)}</button>
          </article>
        </div>

        <div class="section-title dashboard-module-section">
          <div><h2>Учёба и достижения</h2><small>Самое важное собрано в одном месте.</small></div>
        </div>
        <div class="dashboard-module-grid dashboard-module-grid-bento">
          ${DASHBOARD_BENTO_MODULES.map(renderDashboardModule).join('')}
        </div>
      </div>`;
    }

    return `<div class="page dashboard-page dashboard-classic-page">
      <div class="hero">
        ${heroAvatarMarkup()}
        <div class="hero-text">
          <div class="eyebrow">${esc(relativeDay(todayIso()))} · ${esc(humanDateFull(todayIso()))}</div>
          <h1>Здравствуйте,<br />${esc(profileFirst())}</h1>
          <p>${[className() && `${className()} класс`, schoolName()].filter(Boolean).map(esc).join(' · ')}</p>
        </div>
        <div class="hero-actions">
          <button class="btn" data-action="refresh-data" type="button">${icon('refresh', 17)} Обновить данные</button>
        </div>
      </div>

      <div class="grid stats-grid">
        ${statCard({
          label: 'Средний балл',
          value: avg == null ? '—' : fixed(avg),
          suffix: 'из 5',
          foot: `${markEntries().length} ${plural(markEntries().length, 'оценка', 'оценки', 'оценок')}`,
          iconName: 'grades',
          highlight: avg != null && avg >= 4.5,
        })}
        ${statCard({
          label: 'ДЗ на сегодня',
          value: undoneHomework(todayIso()).length,
          suffix: `из ${hwToday.length}`,
          foot: hwTomorrow.length ? `На завтра: <b>${hwTomorrow.length}</b> ${plural(hwTomorrow.length, 'задание', 'задания', 'заданий')}` : 'На завтра пока пусто',
          iconName: 'homework',
        })}
        ${statCard({
          label: 'Место в классе',
          value: place || '—',
          suffix: ratingItems.length ? `из ${ratingItems.length}` : '',
          foot: state.rating?.classAverage ? `Средний балл класса: <b>${fixed(state.rating.classAverage)}</b>` : 'Считается по среднему баллу',
          iconName: 'star',
        })}
        ${statCard({
          label: 'Посещаемость',
          value: pct(summary.percent),
          foot: `Пропущено <b>${summary.missed || 0}</b> ${plural(summary.missed || 0, 'урок', 'урока', 'уроков')}`,
          iconName: 'clock',
        })}
      </div>

      <section class="dashboard-agenda-section">
        <div class="dashboard-section-heading">
          <div><small>ПЛАН НА СЕГОДНЯ</small><h2>Твой день</h2></div>
          <button class="text-link" data-page="schedule" type="button">Расписание →</button>
        </div>
        <div class="dashboard-agenda-board">
          <article class="dashboard-agenda-panel">
            <div class="dashboard-panel-heading"><span>${icon('calendar', 18)}</span><div><h3>Уроки</h3><small>${todayLessons.length} ${plural(todayLessons.length, 'урок', 'урока', 'уроков')} сегодня</small></div></div>
            <div class="dashboard-agenda-list">${lessonRows}</div>
            <button class="btn small" data-page="schedule" type="button">Полное расписание</button>
          </article>
          <article class="dashboard-agenda-panel dashboard-homework-panel">
            <div class="dashboard-panel-heading"><span>${icon('homework', 18)}</span><div><h3>Нужно сделать</h3><small>${undoneToday.length} ${plural(undoneToday.length, 'задание', 'задания', 'заданий')} на сегодня</small></div></div>
            <div class="dashboard-agenda-list">${homeworkRows}</div>
            <button class="btn small" data-page="homework" type="button">Все задания</button>
          </article>
        </div>
      </section>

      <section class="dashboard-extra-section">
        <div class="section-title dashboard-module-section">
          <div><h2>Учёба и достижения</h2><small>Оценки, контрольные и другие важные данные из МЭШ.</small></div>
          <button class="text-link" data-page="analytics" type="button">Аналитика →</button>
        </div>
        <div class="dashboard-module-grid">
          ${DASHBOARD_FIXED_MODULES.map(renderDashboardModule).join('')}
        </div>
      </section>
    </div>`;
  };

  /* -------------------------------- grades ------------------------------- */

  const selectedPeriodRange = () => {
    if (state.ui.gradesPeriod === 'all') return null;
    const quarter = quarters().find((item) => String(item.id) === String(state.ui.gradesPeriod));
    if (!quarter) return null;
    return { from: quarter.begin, to: quarter.end };
  };

  const filteredMarkEntries = () => {
    const range = selectedPeriodRange();
    const subject = state.ui.gradesSubject || '';
    return markEntries().filter((entry) => {
      if (range && entry.date && (entry.date < range.from || entry.date > range.to)) return false;
      if (subject && entry.subject !== subject) return false;
      return true;
    });
  };

  const entriesAverage = (entries) => {
    const values = entries.map((entry) => entry.value).filter((value) => value != null);
    if (!values.length) return null;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  };

  const subjectSummaries = () => {
    const range = selectedPeriodRange();
    return (state.data?.subjects || []).map((subject) => {
      const values = (state.data?.marks || [])
        .find((group) => group.subject_name === subject.subject_name)?.values || [];
      const entries = values
        .map((mark) => ({ ...mark, value: gradeValue(mark), date: String(mark.date || mark.created_at || '').slice(0, 10) }))
        .filter((mark) => mark.value != null)
        .filter((mark) => !range || !mark.date || (mark.date >= range.from && mark.date <= range.to));
      const average = entries.length
        ? entries.reduce((sum, mark) => sum + mark.value, 0) / entries.length
        : num(String(subject.average || '').replace(',', '.'));
      return {
        ...subject,
        entries,
        average: Number.isFinite(average) ? average : null,
        final: num(subject.fixed_value),
      };
    }).sort((a, b) => (b.average || 0) - (a.average || 0));
  };

  const openSubject = (name) => {
    const subject = subjectSummaries().find((item) => item.subject_name === name);
    if (!subject) return;
    const distribution = [5, 4, 3, 2].map((grade) => ({
      grade,
      count: subject.entries.filter((entry) => Math.round(entry.value) === grade).length,
    }));
    openModal({
      title: subject.subject_name,
      subtitle: `${subject.entries.length} ${plural(subject.entries.length, 'оценка', 'оценки', 'оценок')} · средний ${subject.average == null ? '—' : fixed(subject.average)}`,
      wide: true,
      body: `
        <div class="grid" style="grid-template-columns:repeat(4,minmax(0,1fr));gap:10px">
          ${distribution.map((item) => `<div class="stat-card" style="padding:16px;border-radius:18px;align-items:center;text-align:center">
            ${gradeChip(item.grade, 'small')}
            <b style="font-size:24px">${item.count}</b>
            <small style="color:var(--muted);font-size:11.5px">${plural(item.count, 'работа', 'работы', 'работ')}</small>
          </div>`).join('')}
        </div>
        <div class="journal-rows" style="max-height:52vh;overflow:auto">
          ${subject.entries.length ? subject.entries
            .sort((a, b) => String(b.date).localeCompare(String(a.date)))
            .map((entry) => `<div class="journal-row">
              <div style="display:grid;gap:2px;min-width:0">
                <span class="subject">${esc(entry.work_type?.name || entry.type?.name || 'Работа на уроке')}</span>
                <span class="work">${esc(entry.date ? humanDateFull(entry.date) : 'Дата не указана')}${entry.weight ? ` · вес ${entry.weight}` : ''}</span>
              </div>
              ${gradeChip(entry.value)}
            </div>`).join('') : '<div class="inline-empty">Оценок по предмету пока нет.</div>'}
        </div>`,
      footer: `<button class="btn" data-action="modal-close" type="button">Закрыть</button>`,
    });
  };

  const renderGrades = () => {
    const entries = filteredMarkEntries();
    const average = entriesAverage(entries);
    const subjects = subjectSummaries();
    const groups = new Map();
    for (const entry of entries) {
      const key = entry.date || 'no-date';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(entry);
    }
    const days = [...groups.entries()].sort((a, b) => String(b[0]).localeCompare(String(a[0])));
    const fives = entries.filter((entry) => entry.value >= 4.5).length;
    const fours = entries.filter((entry) => entry.value < 4.5 && entry.value >= 3.5).length;
    const low = entries.filter((entry) => entry.value < 3.5).length;

    return `<div class="page">
      <div class="page-head">
        <div class="lead">
          <div class="eyebrow">Оценки</div>
          <h1>${average == null ? 'Пока без оценок' : `Средний балл ${fixed(average)}`}</h1>
          <p>Журнал по дням, все оценки по предметам и быстрый разбор любой работы.</p>
        </div>
        <div class="head-actions">
          <button class="btn small" data-action="open-grades-export" type="button">${icon('download', 16)} Экспорт</button>
          <div class="segmented" style="display:inline-flex">
            <button class="${state.ui.gradesPeriod === 'all' ? 'active' : ''}" data-action="grades-period" data-period="all" type="button">Весь год</button>
            ${quarters().map((quarter) => `<button class="${String(state.ui.gradesPeriod) === String(quarter.id) ? 'active' : ''}" data-action="grades-period" data-period="${esc(quarter.id)}" type="button">${esc(quarterLabel(quarter))}</button>`).join('')}
          </div>
        </div>
      </div>

      <div class="grid stats-grid">
        ${statCard({ label: 'Средний балл', value: average == null ? '—' : fixed(average), suffix: 'из 5', foot: `${entries.length} ${plural(entries.length, 'оценка', 'оценки', 'оценок')} за период`, iconName: 'grades', highlight: average != null && average >= 4.5 })}
        ${statCard({ label: 'Пятёрки и четвёрки', value: fives + fours, foot: `<b>${fives}</b> пятёрок · <b>${fours}</b> четвёрок`, iconName: 'sparkles' })}
        ${statCard({ label: 'Требуют внимания', value: low, foot: low ? 'Тройки и ниже за период' : 'Всё стабильно', iconName: 'clock' })}
        ${statCard({ label: 'Предметов', value: subjects.length, foot: 'С оценками за период', iconName: 'portfolio' })}
      </div>

      <div class="grid two-col" style="margin-top:18px;align-items:start">
        <div>
          <div class="section-title"><h2>Журнал по дням</h2><small>${days.length ? `${days.length} ${plural(days.length, 'день', 'дня', 'дней')}` : ''}</small></div>
          <div class="journal">
            ${days.length ? days.map(([date, items]) => `
              <section class="journal-day">
                <div class="journal-day-head">
                  <div class="journal-date">${esc(date === 'no-date' ? 'Без даты' : relativeDay(date))}<small>${esc(date === 'no-date' ? '' : humanDateFull(date))}</small></div>
                  <span class="pill">${items.length} ${plural(items.length, 'оценка', 'оценки', 'оценок')}</span>
                </div>
                <div class="journal-rows">
                  ${items.map((entry) => `
                    <button class="journal-row" data-action="open-subject" data-subject="${esc(entry.subject)}" type="button" style="width:100%;border:0;background:transparent;text-align:left;color:inherit">
                      <div style="display:grid;gap:2px;min-width:0">
                        <span class="subject">${esc(entry.subject)}</span>
                        <span class="work">${esc(entry.work)}${entry.is_exam ? ' · экзамен' : ''}${entry.is_point ? ' · баллы' : ''}</span>
                      </div>
                      ${gradeChip(entry.value)}
                    </button>`).join('')}
                </div>
              </section>`).join('') : `<div class="empty"><div class="empty-icon">${icon('grades', 30)}</div><b>За этот период оценок нет</b><p>Выбери другой период или загляни позже — журнал обновляется вместе с МЭШ.</p></div>`}
          </div>
        </div>
        <div>
          <div class="section-title"><h2>По предметам</h2><button class="text-link" data-action="grades-subject-all" type="button">${state.ui.gradesSubject ? 'Сбросить' : ''}</button></div>
          <div class="card" style="display:grid;gap:6px">
            ${subjects.length ? subjects.map((subject) => `
              <button class="subject-summary-row" data-action="open-subject" data-subject="${esc(subject.subject_name)}" type="button" style="border:0;background:transparent;color:inherit;text-align:left;width:100%;padding:10px 8px;border-radius:14px">
                <div style="display:grid;gap:3px;min-width:0;flex:1">
                  <span class="subject">${esc(subject.subject_name)}</span>
                  <div class="bar thin" style="max-width:190px"><i style="width:${subject.average ? (subject.average / 5) * 100 : 0}%"></i></div>
                </div>
                ${subject.final ? `<span class="pill accent" title="Итоговая">${esc(subject.final)}</span>` : ''}
                ${gradeChip(subject.average, 'small')}
              </button>`).join('') : '<div class="inline-empty">Предметы появятся вместе с оценками.</div>'}
          </div>
          <div class="card soft" style="margin-top:16px">
            <div class="card-sub" style="margin:0 0 8px">Как читать цвета</div>
            <div style="display:grid;gap:8px;font-size:14px;color:var(--muted)">
              <span>${gradeChip(5, 'small')} пятёрка — отлично</span>
              <span>${gradeChip(4, 'small')} четвёрка — хорошо</span>
              <span>${gradeChip(3, 'small')} тройка — стоит подтянуть</span>
              <span>${gradeChip(2, 'small')} двойка — нужна помощь</span>
            </div>
          </div>
        </div>
      </div>
    </div>`;
  };

  /* ------------------------------- schedule ------------------------------ */

  const scheduleWeekStart = () => addDays(startOfWeek(todayIso()), state.ui.scheduleWeek * 7);

  const weekDays = (weekStart) => {
    const week = [];
    for (let index = 0; index < 5; index += 1) week.push(addDays(weekStart, index));
    for (const index of [5, 6]) {
      const iso = addDays(weekStart, index);
      const has = (state.data?.schedule?.activities || []).some((item) => item.date === iso);
      if (has) week.push(iso);
    }
    return week;
  };

  const effectiveScheduleDay = (week) => {
    if (week.includes(state.ui.scheduleDay)) return state.ui.scheduleDay;
    const today = todayIso();
    if (week.includes(today)) return today;
    return week[0];
  };

  const lessonsFor = (iso) => (state.data?.schedule?.activities || [])
    .filter((item) => item.date === iso)
    .sort((a, b) => String(a.begin_time || '').localeCompare(String(b.begin_time || '')));

  const lessonKey = (lesson) => `${lesson.date}|${lesson.begin_time}|${lesson.subject_name}`;

  const openHomeworkDay = (iso) => {
    state.ui.hwDay = iso;
    navigate('homework');
  };

  const renderSchedule = () => {
    const weekStart = scheduleWeekStart();
    const week = weekDays(weekStart);
    const selected = effectiveScheduleDay(week);
    const lessons = lessonsFor(selected);
    const selectedLesson = lessons.find((lesson) => lessonKey(lesson) === state.ui.scheduleLesson) || lessons[0] || null;
    const weekEnd = week[week.length - 1];
    const rangeLabel = weekStart.slice(0, 7) === weekEnd.slice(0, 7)
      ? `${humanDate(weekStart)} — ${parseDate(weekEnd).getDate()} ${MONTHS[parseDate(weekEnd).getMonth()]}`
      : `${humanDate(weekStart)} — ${humanDate(weekEnd)}`;
    const today = todayIso();
    const isCurrent = week.includes(today);
    const totalWeek = week.reduce((sum, iso) => sum + lessonsFor(iso).length, 0);

    const detail = selectedLesson ? `
      <div class="detail-card">
        <div class="detail-time">${icon('clock', 18)} ${esc(timeOf(selectedLesson.begin_time))} — ${esc(timeOf(selectedLesson.end_time))}</div>
        <div>
          <div class="detail-subject">${esc(selectedLesson.subject_name)}</div>
          ${selectedLesson.topic ? `<div class="detail-topic" style="margin-top:8px">${esc(selectedLesson.topic)}</div>` : ''}
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${selectedLesson.is_control_work ? '<span class="pill warn">Контрольная</span>' : ''}
          ${selectedLesson.replaced ? '<span class="pill">Замена</span>' : ''}
          ${selectedLesson.is_cancelled ? '<span class="pill danger">Отменён</span>' : ''}
          ${selectedLesson.digital_count ? '<span class="pill accent">Цифровое задание</span>' : ''}
        </div>
        <div class="detail-facts">
          <div class="detail-fact"><span>Учитель</span><b>${esc(selectedLesson.teacher || 'Не указан')}</b></div>
          <div class="detail-fact"><span>Кабинет</span><b>${esc(selectedLesson.room || '—')}</b></div>
          <div class="detail-fact"><span>Форма</span><b>${esc(selectedLesson.lesson_form_name || 'Урок')}</b></div>
        </div>
        ${selectedLesson.homework_text ? `<div><div class="card-sub" style="margin-bottom:6px">Домашнее задание</div><p style="font-size:15px;line-height:1.5">${esc(selectedLesson.homework_text)}</p></div>` : ''}
        ${(selectedLesson.marks || []).length ? `<div><div class="card-sub" style="margin-bottom:8px">Оценки на уроке</div><div style="display:flex;gap:7px;flex-wrap:wrap">${selectedLesson.marks.map((mark) => gradeChip(mark.value, 'small')).join('')}</div></div>` : ''}
        <div class="detail-actions">
          <button class="btn primary small" data-action="schedule-homework" data-date="${esc(selected)}" type="button">${icon('homework', 16)} ДЗ на день</button>
          ${selectedLesson.is_control_work ? `<button class="btn small" data-page="tests" type="button">Все контрольные</button>` : ''}
        </div>
      </div>` : `<div class="detail-card"><div class="detail-empty">${icon('calendar', 34)}<p style="margin-top:10px">На этот день уроков нет.<br />Выбери другой день недели.</p></div></div>`;

    return `<div class="page">
      <div class="page-head">
        <div class="lead">
          <div class="eyebrow">Расписание</div>
          <h1>${isCurrent ? 'Эта неделя' : 'Неделя'}</h1>
          <p>${esc(rangeLabel)} · ${totalWeek} ${plural(totalWeek, 'урок', 'урока', 'уроков')}${isCurrent ? ' · сегодня выделено' : ''}</p>
        </div>
        <div class="head-actions week-nav">
          <button class="icon-btn" data-action="schedule-week" data-delta="-1" type="button" title="Предыдущая неделя">${icon('left', 20)}</button>
          <button class="btn small" data-action="schedule-today" type="button">Эта неделя</button>
          <button class="icon-btn" data-action="schedule-week" data-delta="1" type="button" title="Следующая неделя">${icon('right', 20)}</button>
          <button class="btn small" data-action="open-schedule-print" type="button" title="Печать всего расписания">${icon('file', 16)} Печать</button>
        </div>
      </div>

      <div class="day-tabs" style="grid-template-columns:repeat(${week.length},minmax(0,1fr))">
        ${week.map((iso) => `
          <button class="day-tab ${iso === selected ? 'active' : ''} ${iso === today ? 'today' : ''}" data-action="schedule-day" data-date="${iso}" type="button">
            <b>${WEEK_SHORT[weekIndex(iso)]}</b>
            <strong>${parseDate(iso).getDate()}</strong>
            <small>${MONTHS_SHORT[parseDate(iso).getMonth()]} · ${lessonsFor(iso).length} ${plural(lessonsFor(iso).length, 'урок', 'урока', 'уроков')}</small>
          </button>`).join('')}
      </div>

      <div class="schedule-layout">
        <div class="lesson-list">
          ${lessons.length ? lessons.map((lesson, index) => `
            <button class="lesson-card ${selectedLesson && lessonKey(lesson) === lessonKey(selectedLesson) ? 'selected' : ''} ${lesson.is_cancelled ? 'cancelled' : ''}" data-action="schedule-lesson" data-key="${esc(lessonKey(lesson))}" type="button">
              <div class="lesson-time">
                <span>${esc(timeOf(lesson.begin_time))}</span>
                ${timeOf(lesson.end_time) ? `<small>${esc(timeOf(lesson.end_time))}</small>` : ''}
                <span class="lesson-order">${index + 1} урок</span>
              </div>
              <div class="lesson-main">
                <b>${esc(lesson.subject_name)}</b>
                <small>${esc(lesson.teacher || 'Учитель не указан')}${lesson.room ? ` · каб. ${esc(lesson.room)}` : ''}${lesson.topic ? ` · ${esc(lesson.topic)}` : ''}</small>
              </div>
              <div class="lesson-side">
                ${(lesson.marks || []).slice(0, 2).map((mark) => gradeChip(mark.value, 'small')).join('')}
                ${lesson.is_control_work ? '<span class="pill warn">КР</span>' : ''}
                ${lesson.digital_count ? '<span class="pill accent">ЦДЗ</span>' : ''}
              </div>
            </button>`).join('') : `<div class="empty"><div class="empty-icon">${icon('calendar', 30)}</div><b>Уроков нет</b><p>${esc(relativeDay(selected))}, ${esc(humanDate(selected))} — свободный день.</p></div>`}
        </div>
        <div class="lesson-detail">${detail}</div>
      </div>
    </div>`;
  };

  /* ------------------------------- homework ------------------------------ */

  const homeworkAttachments = (item) => (item.attachments || [])
    .map((file) => {
      const url = safeUrl(file.download_url) || safeUrl(file.url);
      if (!url) return null;
      return { ...file, href: url };
    })
    .filter(Boolean);

  const homeworkDigitalMaterials = (item) => {
    const execute = (item.digital_materials || []).filter((material) => material?.material_id);
    // В реальном ответе МЭШ материалы ЦДЗ часто приходят с selected_mode
    // "homework_creation", а не "execute". Тогда, как и в мобильном клиенте,
    // берём первый материал из materials_amount как точку входа в ЦДЗ.
    const list = execute.length
      ? execute
      : item.has_digital_test
        ? (item.materials || []).filter((material) => material?.material_id).slice(0, 1)
        : [];
    const seen = new Set();
    return list.filter((material) => {
      const id = String(material.material_id);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  };

  const homeworkCdzStrip = (item) => {
    const materials = homeworkDigitalMaterials(item);
    if (!materials.length) return '';
    const key = item.homework_entry_student_id || item.homework_entry_id || item.id;
    const first = materials[0];
    return `<div class="hw-cdz-strip">
      <span class="hw-cdz-label">${icon('sparkles', 14)} ЦДЗ</span>
      <button class="hw-cdz-link accent" data-action="cdz-solve-hw" data-id="${esc(key)}" data-material="${esc(first.material_id)}" type="button">${icon('play', 13)} Решить здесь</button>
      <button class="hw-cdz-link" data-action="hw-launch" data-id="${esc(key)}" data-material="${esc(first.material_id)}" type="button">${icon('external', 13)} В МЭШ</button>
      <button class="hw-cdz-link" data-action="hw-cdz" data-id="${esc(key)}" data-material="${esc(first.material_id)}" type="button">${icon('copy', 13)} Вопросы для ИИ</button>
    </div>`;
  };

  const launchHomework = async (id, materialId) => {
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    try {
      const result = await api(`/api/homework/${encodeURIComponent(id)}/launch?material=${encodeURIComponent(materialId || '')}`);
      const url = safeUrl(result.url);
      if (!url) throw new Error('МЭШ не вернул ссылку на ЦДЗ.');
      if (tab) tab.location.replace(url);
      else window.open(url, '_blank', 'noopener');
      toast('ЦДЗ открыто. Реши задание — и звёзды станут доступны.');
    } catch (error) {
      if (tab) tab.close();
      toast(error.message);
    }
  };

  const exportHomeworkCdz = async (id, materialId, button) => {
    if (button) button.disabled = true;
    try {
      const result = await api(`/api/homework/${encodeURIComponent(id)}/cdz`, {
        method: 'POST',
        body: { material_id: materialId || '' },
      });
      showCdzExport(result);
    } catch (error) {
      toast(error.message);
    } finally {
      if (button) button.disabled = false;
    }
  };

  const renderFiles = (item) => {
    const files = homeworkAttachments(item);
    if (!files.length) return '';
    return `<div class="hw-files">
      ${files.map((file) => `<a class="file-link" href="${esc(file.href)}" target="_blank" rel="noopener">${fileIcon}${esc(file.name || 'Файл')}</a>`).join('')}
    </div>`;
  };

  const openHomework = (id) => {
    const item = (state.data?.homework || []).find((entry) => String(entry.id) === String(id));
    if (!item) return;
    const files = homeworkAttachments(item);
    const materials = homeworkDigitalMaterials(item);
    const digitalKey = item.homework_entry_student_id || item.homework_entry_id || item.id;
    openModal({
      title: item.subject_name,
      subtitle: item.due_date ? `Сдать до ${humanDateFull(item.due_date)}` : 'Домашнее задание',
      wide: true,
      body: `
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <span class="pill ${item.is_done ? 'good' : 'warn'}">${item.is_done ? 'Выполнено' : 'Не выполнено'}</span>
          ${item.has_digital_test ? '<span class="pill accent">Цифровое задание</span>' : ''}
          ${homeworkControlPill(item)}
          ${item.date ? `<span class="pill">Выдано ${esc(humanDate(item.date))}</span>` : ''}
        </div>
        <p style="font-size:18px;line-height:1.6;white-space:pre-wrap">${esc(item.description || 'Описание не указано')}</p>
        ${materials.length ? `<div class="cdz-panel">
          <div class="cdz-panel-head">
            <span class="cdz-panel-icon">${icon('sparkles', 20)}</span>
            <div><b>Цифровое задание ЦДЗ</b><small>Реши прямо в приложении, открой в МЭШ или скопируй вопросы для нейросети</small></div>
          </div>
          <div class="cdz-panel-actions">
            ${materials.map((material, index) => `
              <button class="btn primary small" data-action="cdz-solve-hw" data-id="${esc(digitalKey)}" data-material="${esc(material.material_id)}" type="button">${icon('play', 15)} Решить здесь${materials.length > 1 ? ` ${index + 1}` : ''}</button>
              <button class="btn small" data-action="hw-launch" data-id="${esc(digitalKey)}" data-material="${esc(material.material_id)}" type="button">${icon('external', 15)} Открыть в МЭШ</button>
              <button class="btn small cdz-ai" data-action="hw-cdz" data-id="${esc(digitalKey)}" data-material="${esc(material.material_id)}" type="button">${icon('copy', 15)} Вопросы для ИИ</button>
            `).join('')}
          </div>
        </div>` : ''}
        ${files.length ? `<div><div class="card-sub" style="margin-bottom:8px">Файлы учителя</div><div class="hw-files">${files.map((file) => `<a class="file-link" href="${esc(file.href)}" target="_blank" rel="noopener">${fileIcon}${esc(file.name || 'Файл')} ${icon('download', 14)}</a>`).join('')}</div></div>` : ''}`,
      footer: `
        <button class="btn ${item.is_done ? '' : 'primary'}" data-action="toggle-hw" data-id="${esc(item.id)}" type="button">${item.is_done ? 'Вернуть в невыполненные' : 'Отметить выполненным'}</button>
        <button class="btn ghost" data-action="modal-close" type="button">Закрыть</button>`,
    });
  };

  let copyFallbackNode = null;
  const closeCopyFallback = () => {
    if (copyFallbackNode) copyFallbackNode.remove();
    copyFallbackNode = null;
  };
  const showCopyFallback = (value) => {
    closeCopyFallback();
    const panel = document.createElement('div');
    panel.className = 'copy-fallback';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Ручное копирование');
    panel.innerHTML = `<div class="copy-fallback-head"><b>Скопируй вручную</b><button class="modal-close" type="button" aria-label="Закрыть">×</button></div>
      <p>Автоматически скопировать не получилось. Текст уже выделен — нажми ⌘ + C или Ctrl + C.</p>
      <textarea class="input" readonly spellcheck="false"></textarea>`;
    const area = $('textarea', panel);
    area.value = value;
    document.body.appendChild(panel);
    copyFallbackNode = panel;
    $('button', panel).addEventListener('click', closeCopyFallback);
    setTimeout(() => {
      try { area.focus({ preventScroll: true }); area.select(); area.setSelectionRange(0, value.length); } catch { /* ignore */ }
    }, 30);
  };

  const copyText = async (text, message = 'Скопировано') => {
    const value = String(text == null ? '' : text);
    if (!value) { toast('Нечего копировать'); return false; }
    // 1. Windows WebView2 host bridge (native clipboard, works without focus).
    try {
      if (window.chrome?.webview?.postMessage) {
        window.chrome.webview.postMessage(JSON.stringify({ type: 'copy', text: value }));
        toast(message);
        return true;
      }
    } catch { /* not WebView2 */ }
    // 2. Android / macOS / Linux native bridge.
    try {
      if (typeof window.__meshCopy === 'function') {
        const ok = window.__meshCopy(value);
        if (ok !== false) { toast(message); return true; }
      }
    } catch { /* bridge unavailable */ }
    // 3. Async Clipboard API.
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        toast(message);
        return true;
      }
    } catch { /* permission or focus problem, try fallback */ }
    // 4. execCommand fallback: keep the textarea in the layout so the
    //    selection is not lost in WKWebView / WebKitGTK / old Android WebView.
    try {
      const active = document.activeElement;
      const area = document.createElement('textarea');
      area.value = value;
      area.setAttribute('readonly', '');
      area.style.cssText = 'position:fixed;top:0;left:0;width:2px;height:2px;padding:0;border:0;outline:0;opacity:0.01;font-size:16px;';
      (document.body || document.documentElement).appendChild(area);
      area.focus({ preventScroll: true });
      area.select();
      area.setSelectionRange(0, value.length);
      let ok = false;
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      area.remove();
      if (active && typeof active.focus === 'function') {
        try { active.focus({ preventScroll: true }); } catch { /* ignore */ }
      }
      if (ok) { toast(message); return true; }
    } catch { /* ignore */ }
    showCopyFallback(value);
    toast('Не удалось скопировать автоматически — текст открыт для ручного копирования');
    return false;
  };

  const copyFromField = async (fieldId, fallback, message) => {
    const field = document.getElementById(fieldId);
    let value = fallback || '';
    if (field && 'value' in field && field.value) value = field.value;
    else if (field && field.textContent) value = field.textContent;
    const ok = await copyText(value, message);
    if (!ok && field && typeof field.select === 'function') {
      try { field.focus(); field.select(); } catch { /* ignore */ }
    }
    return ok;
  };

  const homeworkControlPill = (item) => {
    if (item.is_done) return '';
    const test = subjectControl(item.subject_name, 14);
    if (!test) return '';
    return `<span class="pill warn hw-control-pill" title="${esc(`${test.form} · ${humanDateFull(test.date)}`)}">${icon('test', 12)} ${esc(testDistanceLabel(test.date))}</span>`;
  };

  const renderHomeworkReminders = () => {
    if (!state.settings.testReminders) return '';
    const days = Number(state.settings.reminderDays) || 7;
    const reminders = upcomingTests(days);
    if (!reminders.length) return '';
    const pending = (state.data?.homework || []).filter((item) => !item.is_done);
    const today = todayIso();
    const deadlines = pending
      .filter((item) => (item.has_digital_test || homeworkDigitalMaterials(item).length) && item.due_date && item.due_date >= today && daysUntil(item.due_date) <= days)
      .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
    const deadlineMarkup = deadlines.length ? `<div class="hw-reminder-deadlines">
      <div class="card-sub" style="margin-bottom:6px">${icon('clock', 13)} Дедлайны цифровых заданий</div>
      ${deadlines.slice(0, 6).map((item) => `<button class="hw-reminder-deadline" data-action="open-hw" data-id="${esc(item.id)}" type="button">
        <span>${icon('sparkles', 13)} ${esc(item.subject_name)}</span>
        <span class="pill ${daysUntil(item.due_date) <= 1 ? 'danger' : 'warn'}">${esc(testDistanceLabel(item.due_date))} · ${esc(humanDate(item.due_date))}</span>
      </button>`).join('')}
    </div>` : '';
    return `<section class="hw-test-reminders card">
      <div class="hw-reminders-head">
        <div><div class="card-title">${icon('test', 20)} Скоро контрольные</div>
        <div class="card-sub">Напоминания на ближайшие ${days} ${plural(days, 'день', 'дня', 'дней')} · сегодня ${esc(humanDate(todayIso()))}</div></div>
        <button class="btn small ghost" data-action="reminder-settings" type="button">Настроить</button>
      </div>
      <div class="hw-reminder-grid">
        ${reminders.map((test) => {
          const related = pending.filter((item) => sameSubject(item.subject_name, test.subject));
          const diff = daysUntil(test.date);
          return `<article class="hw-reminder-item ${diff <= 1 ? 'soon' : ''}">
            <div class="hw-reminder-date"><b>${parseDate(test.date).getDate()}</b><small>${MONTHS_SHORT[parseDate(test.date).getMonth()]}</small></div>
            <div class="hw-reminder-copy">
              <b>${esc(test.subject)}</b>
              <small>${esc(test.form)} · ${esc(testDistanceLabel(test.date))}${test.start ? ` · ${esc(timeOf(test.start))}` : ''}${test.room ? ` · каб. ${esc(test.room)}` : ''}</small>
              ${related.length ? `<small class="hw-reminder-related">${icon('homework', 12)} ДЗ по предмету: ${related.length} ${plural(related.length, 'задание', 'задания', 'заданий')} — успей подготовиться</small>` : ''}
            </div>
            <span class="pill ${diff <= 1 ? 'danger' : 'warn'}">${esc(testDistanceLabel(test.date))}</span>
          </article>`;
        }).join('')}
      </div>
      ${deadlineMarkup}
    </section>`;
  };

  const renderHomework = () => {
    const day = state.ui.hwDay;
    const items = homeworkForDay(day);
    const done = items.filter((item) => item.is_done).length;
    const undone = items.length - done;
    const tomorrow = addDays(todayIso(), 1);
    const tomorrowItems = homeworkForDay(tomorrow);
    const pendingAll = (state.data?.homework || []).filter((item) => !item.is_done && (item.due_date || '') >= todayIso());
    const queueItems = day === todayIso()
      ? pendingAll.filter((item) => (item.due_date || '') > tomorrow)
      : pendingAll;

    return `<div class="page">
      <div class="page-head">
        <div class="lead">
          <div class="eyebrow">Домашние задания</div>
          <h1>${esc(relativeDay(day))}, ${esc(humanDate(day))}</h1>
          <p>Всего заданий: <b style="color:var(--ink)">${items.length}</b> · невыполненных: <b style="color:var(--ink)">${undone}</b>. Галочка отмечает задание выполненным.</p>
        </div>
        <div class="head-actions">
          <div class="segmented">
            <button class="${day === todayIso() ? 'active' : ''}" data-action="hw-day" data-date="${todayIso()}" type="button">Сегодня</button>
            <button class="${day === tomorrow ? 'active' : ''}" data-action="hw-day" data-date="${tomorrow}" type="button">Завтра</button>
            <button class="${day === addDays(todayIso(), 2) ? 'active' : ''}" data-action="hw-day" data-date="${addDays(todayIso(), 2)}" type="button">Послезавтра</button>
          </div>
          <input class="input" type="date" id="hwDate" value="${esc(day)}" aria-label="Выбрать день" style="width:auto" />
        </div>
      </div>

      <div class="grid stats-grid" style="margin-bottom:18px">
        ${statCard({ label: 'Всего заданий', value: items.length, suffix: 'за день', foot: 'По сроку сдачи на этот день', iconName: 'homework' })}
        ${statCard({ label: 'Невыполненные', value: undone, suffix: 'осталось', foot: undone ? 'Отмечай галочкой по мере готовности' : 'Всё закрыто — красота', iconName: 'check', highlight: undone === 0 && items.length > 0 })}
        ${statCard({ label: 'Выполнено', value: done, suffix: 'готово', foot: items.length ? `${Math.round((done / items.length) * 100)}% дня` : 'Нет заданий', iconName: 'portfolio' })}
        ${statCard({ label: 'Всего в очереди', value: pendingAll.length, suffix: 'на будущее', foot: 'Невыполненные с сегодняшнего дня', iconName: 'clock' })}
      </div>

      ${renderHomeworkReminders()}

      <div class="section-title"><h2>Задания на день</h2><small>${esc(relativeDay(day))} · ${esc(humanDateFull(day))}</small></div>

      <div class="hw-list">
        ${items.length ? items.map((item) => `
          <article class="hw-row ${item.is_done ? 'done' : ''}" data-action="open-hw" data-id="${esc(item.id)}" role="button" tabindex="0">
            <button class="hw-check ${item.is_done ? 'on' : ''}" data-action="toggle-hw" data-id="${esc(item.id)}" type="button" title="${item.is_done ? 'Вернуть в невыполненные' : 'Отметить выполненным'}">✓</button>
            <div class="hw-body">
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                <span class="hw-subject">${esc(item.subject_name)}</span>
                ${item.has_digital_test && !homeworkDigitalMaterials(item).length ? '<span class="pill accent">ЦДЗ</span>' : ''}
                ${homeworkControlPill(item)}
                ${item.is_done ? '<span class="pill good">Готово</span>' : ''}
              </div>
              <div class="hw-text">${esc(item.description || 'Без описания')}</div>
              ${renderFiles(item)}
            </div>
            ${homeworkCdzStrip(item)}
            <div class="hw-side">
              <span class="pill ${item.is_done ? 'good' : 'warn'}">${item.is_done ? 'выполнено' : 'сдать'}</span>
              ${icon('right', 18)}
            </div>
          </article>`).join('') : `<div class="empty">
            <div class="empty-icon">${icon('check', 30)}</div>
            <b>На этот день заданий нет</b>
            <p>${esc(relativeDay(day))} свободен. Можно выбрать другой день или просто отдохнуть.</p>
            <button class="btn small" data-action="hw-day" data-date="${todayIso()}" type="button">Вернуться к сегодня</button>
          </div>`}
      </div>

      ${day === todayIso() ? `<section class="hw-tomorrow-section">
        <div class="section-title"><h2>Задания на завтра</h2><small>${tomorrowItems.length ? `${tomorrowItems.length} ${plural(tomorrowItems.length, 'задание', 'задания', 'заданий')}` : 'Пока свободно'}</small></div>
        <div class="hw-list">
          ${tomorrowItems.length ? tomorrowItems.map((item) => `
            <article class="hw-row ${item.is_done ? 'done' : ''}" data-action="open-hw" data-id="${esc(item.id)}" role="button" tabindex="0">
              <button class="hw-check ${item.is_done ? 'on' : ''}" data-action="toggle-hw" data-id="${esc(item.id)}" type="button" title="${item.is_done ? 'Вернуть в невыполненные' : 'Отметить выполненным'}">✓</button>
              <div class="hw-body">
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                  <span class="hw-subject">${esc(item.subject_name)}</span>
                  ${item.has_digital_test && !homeworkDigitalMaterials(item).length ? '<span class="pill accent">ЦДЗ</span>' : ''}
                  ${homeworkControlPill(item)}
                  ${item.is_done ? '<span class="pill good">Готово</span>' : ''}
                </div>
                <div class="hw-text">${esc(item.description || 'Без описания')}</div>
                ${renderFiles(item)}
              </div>
              ${homeworkCdzStrip(item)}
              <div class="hw-side"><span class="pill ${item.is_done ? 'good' : 'warn'}">${item.is_done ? 'выполнено' : 'сдать завтра'}</span>${icon('right', 18)}</div>
            </article>`).join('') : `<div class="hw-tomorrow-empty"><span class="empty-icon">${icon('check',24)}</span><b>На завтра заданий нет</b><small>Появятся здесь, когда МЭШ назначит работу.</small></div>`}
        </div>
      </section>` : ''}

      ${queueItems.length ? `<div class="section-title"><h2>Вся очередь</h2><small>${queueItems.length} ${plural(queueItems.length, 'задание', 'задания', 'заданий')}${day === todayIso() ? ' после завтра' : ' с будущим сроком'}</small></div>
        <div class="hw-list">
          ${queueItems.slice(0, 20).map((item) => `
            <article class="hw-row" data-action="open-hw" data-id="${esc(item.id)}" role="button" tabindex="0">
              <button class="hw-check" data-action="toggle-hw" data-id="${esc(item.id)}" type="button" title="Отметить выполненным">✓</button>
              <div class="hw-body">
                <span class="hw-subject">${esc(item.subject_name)}</span>
                <span class="hw-text">${esc(String(item.description || '').slice(0, 120))}</span>
              </div>
              ${homeworkCdzStrip(item)}
              <div class="hw-side"><span class="pill">до ${esc(humanDate(item.due_date || item.date))}</span></div>
            </article>`).join('')}
        </div>` : ''}
    </div>`;
  };

  /* ------------------------------- analytics ----------------------------- */

  const distribution = () => {
    const buckets = { 5: 0, 4: 0, 3: 0, 2: 0 };
    for (const entry of markEntries()) {
      if (entry.value >= 4.5) buckets[5] += 1;
      else if (entry.value >= 3.5) buckets[4] += 1;
      else if (entry.value >= 2.5) buckets[3] += 1;
      else buckets[2] += 1;
    }
    return buckets;
  };

  const activitySeries = (days = 14) => {
    const series = [];
    for (let offset = days - 1; offset >= 0; offset -= 1) {
      const iso = addDays(todayIso(), -offset);
      const count = markEntries().filter((entry) => entry.date === iso).length;
      series.push({ iso, count });
    }
    return series;
  };

  const projectedAverage = (extraFives) => {
    const values = markEntries().map((entry) => entry.value);
    const average = overallAverage();
    if (!values.length || average == null) return null;
    const sum = average * values.length;
    return (sum + extraFives * 5) / (values.length + extraFives);
  };

  const renderAnalytics = () => {
    const entries = markEntries();
    const average = overallAverage();
    const buckets = distribution();
    const maxBucket = Math.max(1, ...Object.values(buckets));
    const activity = activitySeries(14);
    const maxActivity = Math.max(1, ...activity.map((item) => item.count));
    const classAverage = num(state.data?.rating?.classAverage) ?? num(state.rating?.classAverage);
    const meAverage = num(state.data?.rating?.me?.averageMark) ?? num(state.rating?.me?.averageMark) ?? average;
    const goal = goalStats();
    const subjects = subjectSummaries().filter((subject) => subject.average != null).slice(0, 8);
    const best = [...subjects].sort((a, b) => b.average - a.average)[0];
    const worst = [...subjects].sort((a, b) => a.average - b.average)[0];
    const totalMarks = entries.length;
    const excellent = entries.filter((entry) => entry.value >= 4.5).length;
    const quality = totalMarks ? (excellent / totalMarks) * 100 : null;

    const comparison = classAverage != null && meAverage != null
      ? {
          delta: meAverage - classAverage,
          mine: Math.min(100, (meAverage / 5) * 100),
          class: Math.min(100, (classAverage / 5) * 100),
        }
      : null;

    return `<div class="page analytics-page">
      <div class="page-head">
        <div class="lead">
          <div class="eyebrow">Аналитика</div>
          <h1>${average == null ? 'Собираем картину' : `Твой темп — ${fixed(average)}`}</h1>
          <p>Активность, сравнение с классом, распределение оценок и калькулятор цели по среднему баллу.</p>
        </div>
        <div class="head-actions">
          <button class="btn" data-action="refresh-data" type="button">${icon('refresh', 18)} Обновить</button>
        </div>
      </div>

      <div class="grid stats-grid">
        ${statCard({ label: 'Оценок всего', value: totalMarks, foot: `${subjects.length} предметов с оценками`, iconName: 'grades' })}
        ${statCard({ label: 'Качество знаний', value: quality == null ? '—' : pct(quality), foot: `${excellent} оценок на 4 и 5`, iconName: 'sparkles', highlight: quality != null && quality >= 70 })}
        ${statCard({ label: 'Средний в классе', value: classAverage == null ? '—' : fixed(classAverage), foot: comparison ? `${comparison.delta >= 0 ? 'Выше' : 'Ниже'} класса на ${fixed(Math.abs(comparison.delta))}` : 'Загружается из рейтинга', iconName: 'star' })}
        ${statCard({ label: 'Сильный предмет', value: best ? fixed(best.average) : '—', suffix: best ? best.subject_name : '', foot: worst ? `Подтянуть: ${worst.subject_name} (${fixed(worst.average)})` : '', iconName: 'chart' })}
      </div>

      <div class="grid two-col" style="margin-top:18px;align-items:start">
        <article class="card">
          <div class="card-header">
            <div><div class="card-title">Активность за 14 дней</div><div class="card-sub">Сколько оценок получено в день</div></div>
            <span class="pill">${entries.filter((entry) => entry.date >= addDays(todayIso(), -13)).length} за две недели</span>
          </div>
          <div class="activity-chart">
            ${activity.map((item) => `<div class="chart-col ${item.count === 0 ? 'muted' : ''}" title="${esc(humanDateFull(item.iso))}: ${item.count}">
              <b>${item.count || ''}</b>
              <div class="chart-bar" style="height:${item.count ? Math.max(10, (item.count / maxActivity) * 100) : 4}%"></div>
              <small>${esc(WEEK_SHORT[weekIndex(item.iso)])}</small>
            </div>`).join('')}
          </div>
        </article>

        <article class="card">
          <div class="card-header"><div><div class="card-title">Распределение оценок</div><div class="card-sub">За весь учебный год</div></div></div>
          <div class="distribution">
            ${[5, 4, 3, 2].map((grade) => `<div class="dist-row">
              ${gradeChip(grade)}
              <div class="bar"><i style="width:${(buckets[grade] / maxBucket) * 100}%"></i></div>
              <strong>${buckets[grade]}</strong>
            </div>`).join('')}
          </div>
          <div class="stat-foot" style="margin-top:14px">${totalMarks ? `Больше всего оценок — ${buckets[5] >= buckets[4] ? 'пятёрки' : 'четвёрки'}.` : 'Пока нет данных для распределения.'}</div>
        </article>
      </div>

      <div class="section-title"><h2>Ты и класс</h2><small>Сравнение по среднему баллу</small></div>
      <div class="grid two-col" style="align-items:start">
        <article class="card">
          ${comparison ? `
            <div class="compare">
              <div class="compare-row">
                <div class="compare-head"><span>Ты</span><span>${fixed(meAverage)}</span></div>
                <div class="bar"><i style="width:${comparison.mine}%"></i></div>
              </div>
              <div class="compare-row">
                <div class="compare-head"><span>Средний по классу</span><span style="color:var(--muted)">${fixed(classAverage)}</span></div>
                <div class="bar"><i style="width:${comparison.class}%;background:var(--surface-3)"></i></div>
              </div>
              <div class="goal-result" style="background:${comparison.delta >= 0 ? 'var(--accent-soft)' : 'color-mix(in srgb, var(--warn) 15%, transparent)'}">
                <b>${comparison.delta >= 0 ? '+' : ''}${fixed(comparison.delta)}</b>
                ${comparison.delta >= 0 ? 'Ты выше среднего по классу. Так держать!' : 'Есть куда расти: посмотри предметы с низким средним и начни с них.'}
              </div>
            </div>` : `<div class="empty" style="padding:24px"><div class="empty-icon">${icon('star', 28)}</div><b>Сравнение загружается</b><p>Рейтинг класса подтянется автоматически. Можно открыть раздел «Рейтинг класса».</p><button class="btn small" data-page="rating" type="button">Открыть рейтинг</button></div>`}
        </article>

        <article class="card">
          <div class="card-header"><div><div class="card-title">Калькулятор «сколько до 5»</div><div class="card-sub">Сколько пятёрок нужно до цели</div></div></div>
          <div class="stat-value" style="font-size:46px">${goal.average == null ? '—' : fixed(goal.average)}<small> сейчас</small></div>
          <div style="display:flex;align-items:center;gap:12px;margin:16px 0">
            <input class="range" id="goalRange" type="range" min="2" max="5" step="0.05" value="${state.settings.goal}" aria-label="Целевой средний балл" />
            <span class="pill accent" style="font-size:14px">цель ${fixed(state.settings.goal)}</span>
          </div>
          <div class="goal-result">
            <b>${goal.reached ? 'Цель достигнута' : goal.needed == null ? 'Только пятёрки' : `${goal.needed} ${plural(goal.needed, 'пятёрка', 'пятёрки', 'пятёрок')}`}</b>
            ${goal.reached ? `Средний ${fixed(goal.average)} уже не ниже ${fixed(state.settings.goal)}.` : goal.needed == null ? 'До 5.00 можно дойти только постоянно получая пятёрки.' : `Столько пятёрок подряд нужно, чтобы средний стал ${fixed(state.settings.goal)}.`}
          </div>
          <div class="stat-foot" style="margin-top:12px">Если получишь ещё: ${[1, 3, 5, 10].map((count) => `<b>${count}×5 → ${fixed(projectedAverage(count))}</b>`).join(' · ')}</div>
          <button class="btn small" data-action="save-goal" type="button" style="margin-top:12px">Запомнить цель</button>
        </article>
      </div>

      <div class="section-title"><h2>Предметы</h2><button class="text-link" data-page="grades" type="button">Оценки по дням →</button></div>
      <article class="card">
        <div class="subject-bars">
          ${subjects.length ? subjects.map((subject) => `<div class="subject-bar-row">
            <span>${esc(subject.subject_name)}</span>
            <div class="bar"><i style="width:${(subject.average / 5) * 100}%"></i></div>
            <strong>${fixed(subject.average)}</strong>
          </div>`).join('') : '<div class="inline-empty">Пока нет предметов с оценками.</div>'}
        </div>
      </article>
    </div>`;
  };

  /* -------------------------------- rating ------------------------------- */

  const ratingDelta = (item) => {
    if (!item || !item.place30 || !item.place) return null;
    const delta = item.place30 - item.place;
    if (!delta) return { label: 'без изменений', className: '' };
    return delta > 0
      ? { label: `+${delta}`, className: 'up', title: 'Поднялся в рейтинге' }
      : { label: `${delta}`, className: 'down', title: 'Опустился в рейтинге' };
  };

  const filterRatingItems = (query, items = state.rating?.items || []) => {
    const needle = String(query || '').trim().toLocaleLowerCase('ru-RU');
    if (!needle) return items;
    return items.filter((item) =>
      `${item.name || ''} ${item.place || item.displayPlace || ''} ${item.isMe ? 'я ты' : ''}`
        .toLocaleLowerCase('ru-RU')
        .includes(needle)
    );
  };

  const ratingRowsMarkup = (rows, allItems = rows) => rows.map((item) => {
    const delta = ratingDelta(item);
    const place = item.displayPlace || item.place || allItems.indexOf(item) + 1;
    const podium = place <= 3;
    return `<div class="rank-row ${item.isMe ? 'me' : ''} ${podium ? `podium podium-${place}` : ''}">
      ${podium
        ? `<span class="leader-rank rank-${place}" aria-label="${place} место">${place}</span>`
        : `<span class="rank-num">${place}</span>`}
      <span class="rank-avatar avatar ${item.isMe ? 'has-avatar' : ''}" style="${item.isMe && state.data?.avatarUrl ? `background-image:url('${esc(safeUrl(state.data.avatarUrl))}')` : ''}">${item.isMe && state.data?.avatarUrl ? '' : esc(initials(item.name || 'У'))}</span>
      <div class="rank-name">
        <span>${esc(item.name || 'Ученик')}${item.isMe ? ' <span class="pill accent" style="margin-left:6px">ты</span>' : ''}</span>
        <small>${delta ? `<span class="rank-delta ${delta.className}" title="${esc(delta.title || '')}">${esc(delta.label)}</span> · ` : ''}${item.status === 'up' ? 'рост' : item.status === 'down' ? 'снижение' : 'стабильно'}${!item.name && !item.isMe ? ' · имя подгружается' : ''}</small>
      </div>
      <div class="rank-score">
        <div class="rank-mark">${fixed(item.averageMark)}</div>
        <div class="rank-delta">средний балл</div>
      </div>
    </div>`;
  }).join('');

  const renderRating = () => {
    const rating = state.rating;
    const items = rating?.items || [];
    const filteredItems = filterRatingItems(state.ui.ratingQuery, items);
    const me = rating?.me || null;
    const subjects = (state.data?.subjects || []).filter((subject) => subject.subject_id);
    const subjectName = state.ui.ratingSubject
      ? (subjects.find((subject) => String(subject.subject_id) === String(state.ui.ratingSubject))?.subject_name || 'предмету')
      : '';
    const loading = state.ui.ratingLoading || (!rating && state.page === 'rating');
    const refreshing = loading && items.length > 0;

    return `<div class="page rating-page">
      <div class="page-head">
        <div class="lead">
          <div class="eyebrow">Рейтинг класса</div>
          <h1>${me ? `${me.place} место` : 'Кто впереди'}</h1>
          <p>Полный список учеников по среднему баллу. Выбери предмет, чтобы увидеть рейтинг по нему.</p>
        </div>
        <div class="head-actions">
          <button class="btn ${refreshing ? 'is-loading' : ''}" data-action="rating-refresh" type="button">${icon('refresh', 18)} ${refreshing ? 'Обновляем…' : 'Обновить'}</button>
        </div>
      </div>

      <div class="toolbar rating-toolbar">
        <button class="chip clickable ${!state.ui.ratingSubject ? 'active' : ''}" data-action="rating-subject" data-subject="" type="button">Общий рейтинг</button>
        ${subjects.map((subject) => `<button class="chip clickable ${String(state.ui.ratingSubject) === String(subject.subject_id) ? 'active' : ''}" data-action="rating-subject" data-subject="${subject.subject_id}" type="button">${esc(subject.subject_name)}</button>`).join('')}
        ${refreshing ? '<span class="rating-status"><span class="spinner"></span> Загружаем рейтинг…</span>' : ''}
      </div>

      <div class="rating-search-row">
        <label class="rating-search-box">
          ${icon('search', 18)}
          <input id="ratingSearch" type="search" value="${esc(state.ui.ratingQuery)}" placeholder="Найти ученика по имени" autocomplete="off" />
        </label>
        <span id="ratingSearchStatus" role="status">${state.ui.ratingQuery.trim()
          ? filteredItems.length === 1
            ? `Место ${filteredItems[0].displayPlace || filteredItems[0].place || items.indexOf(filteredItems[0]) + 1}`
            : `Найдено: ${filteredItems.length}`
          : `Учеников: ${items.length}`}</span>
      </div>

      <div class="grid stats-grid" style="margin-bottom:18px">
        ${statCard({ label: 'Твоё место', value: me?.place || '—', suffix: items.length ? `из ${items.length}` : '', foot: me ? `Средний балл ${fixed(me.averageMark)}` : 'Рейтинг обновляется', iconName: 'star', highlight: Boolean(me && me.place <= 3) })}
        ${statCard({ label: 'Средний балл класса', value: rating?.classAverage == null ? '—' : fixed(rating.classAverage), suffix: 'из 5', foot: state.ui.ratingSubject ? `По предмету «${subjectName}»` : 'По всем ученикам', iconName: 'chart' })}
        ${statCard({ label: 'Учеников в рейтинге', value: items.length || '—', foot: 'Полный список без сокращений', iconName: 'user' })}
        ${statCard({ label: 'Предмет', value: state.ui.ratingSubject ? (subjectName || '—') : 'Все', foot: 'Можно смотреть по каждому предмету', iconName: 'grades' })}
      </div>

      ${loading && !items.length ? `<div class="card"><div class="skeleton" style="height:60px;margin-bottom:10px"></div>${Array.from({ length: 6 }, () => '<div class="skeleton" style="height:52px;margin-bottom:8px"></div>').join('')}</div>`
      : !items.length ? `<div class="empty"><div class="empty-icon">${icon('star', 30)}</div><b>${state.ui.ratingSubject ? `Нет рейтинга по предмету «${esc(subjectName)}»` : 'Рейтинг пока недоступен'}</b><p>${esc(state.ratingError || 'МЭШ не вернул данные. Попробуй общий рейтинг или обнови позже.')}</p><button class="btn small" data-action="rating-refresh" type="button">Попробовать снова</button></div>`
      : `<article class="card rating-card ${refreshing ? 'is-refreshing' : ''}" style="padding:12px">
          <div class="rank-list" id="ratingResults">
            ${filteredItems.length
              ? ratingRowsMarkup(filteredItems, items)
              : `<div class="empty rating-no-match"><div class="empty-icon">${icon('search', 24)}</div><b>Ученика не нашёл</b><p>Проверь написание имени или выбери другой предмет.</p></div>`}
          </div>
        </article>`}
    </div>`;
  };

  /* --------------------------------- tests ------------------------------- */

  const testsFor = (iso) => (state.data?.tests || []).filter((test) => test.date === iso);

  const monthMatrix = (monthIso) => {
    const [year, month] = monthIso.split('-').map(Number);
    const first = new Date(year, month - 1, 1);
    const start = parseDate(startOfWeek(isoDate(first)));
    return Array.from({ length: 42 }, (_, index) => isoDate(addDays(isoDate(start), index)));
  };

  const openTest = (id) => {
    const test = (state.data?.tests || []).find((item) => String(item.id) === String(id));
    if (!test) return;
    openModal({
      title: test.subject,
      subtitle: `${relativeDay(test.date)}, ${humanDateFull(test.date)} · ${timeOf(test.start)}`,
      wide: true,
      body: `
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <span class="pill warn">${esc(test.form || 'Контрольная работа')}</span>
          ${test.digital ? '<span class="pill accent">Цифровое задание</span>' : ''}
          ${test.topic ? `<span class="pill">${esc(test.topic)}</span>` : ''}
        </div>
        <div class="detail-facts">
          <div class="detail-fact"><span>Когда</span><b>${esc(relativeDay(test.date))}, ${esc(humanDateFull(test.date))} · ${esc(timeOf(test.start))}–${esc(timeOf(test.end))}</b></div>
          <div class="detail-fact"><span>Учитель</span><b>${esc(test.teacher || 'Не указан')}</b></div>
          <div class="detail-fact"><span>Кабинет</span><b>${esc(test.room || '—')}</b></div>
          <div class="detail-fact"><span>Тема</span><b>${esc(test.topic || 'Не указана')}</b></div>
        </div>
        ${test.homework ? `<div><div class="card-sub" style="margin-bottom:6px">Подготовка</div><p style="font-size:16px;line-height:1.55">${esc(test.homework)}</p></div>` : ''}
        ${(test.marks || []).length ? `<div><div class="card-sub" style="margin-bottom:8px">Оценки</div><div style="display:flex;gap:7px">${test.marks.map((mark) => gradeChip(mark.value, 'small')).join('')}</div></div>` : ''}`,
      footer: `<button class="btn primary" data-action="tests-day" data-date="${esc(test.date)}" type="button">Показать день в календаре</button><button class="btn ghost" data-action="modal-close" type="button">Закрыть</button>`,
    });
  };

  const renderTests = () => {
    const tests = state.data?.tests || [];
    const monthIso = state.ui.testsMonth || todayIso().slice(0, 7);
    const days = monthMatrix(monthIso);
    const selected = state.ui.testsDay || todayIso();
    const selectedTests = testsFor(selected);
    const today = todayIso();
    const upcoming = tests.filter((test) => test.date >= today);
    const next = upcoming[0];
    const groups = new Map();
    for (const test of tests) {
      const key = String(test.date).slice(0, 7);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(test);
    }
    const [year, month] = monthIso.split('-').map(Number);

    return `<div class="page tests-page">
      <div class="page-head">
        <div class="lead">
          <div class="eyebrow">Контрольные</div>
          <h1>${upcoming.length} ${plural(upcoming.length, 'контрольная', 'контрольные', 'контрольных')} впереди</h1>
          <p>Календарь контрольных, проверочных и диктантов из расписания МЭШ${next ? ` · ближайшая — ${esc(next.subject)} ${esc(relativeDay(next.date).toLowerCase())}` : ''}.</p>
        </div>
        <div class="head-actions">
          <button class="btn small" data-action="tests-today" type="button">Сегодня</button>
          <button class="btn" data-action="refresh-data" type="button">${icon('refresh', 18)}</button>
        </div>
      </div>

      <div class="tests-overview">
        <article class="tests-overview-card tests-overview-count"><small>Впереди</small><b>${upcoming.length}</b><span>${plural(upcoming.length, 'работа', 'работы', 'работ')}</span></article>
        <article class="tests-overview-card"><small>На выбранный день</small><b>${selectedTests.length}</b><span>${selectedTests.length ? plural(selectedTests.length, 'контрольная', 'контрольные', 'контрольных') : 'без работ'}</span></article>
        <article class="tests-overview-card tests-overview-next"><small>Ближайшая</small><b>${next ? esc(next.subject) : 'Пока нет'}</b><span>${next ? `${esc(relativeDay(next.date))} · ${esc(humanDate(next.date))}${next.start ? ` · ${esc(timeOf(next.start))}` : ''}` : 'Можно немного выдохнуть'}</span></article>
      </div>

      <div class="grid two-col" style="align-items:start">
        <article class="card">
          <div class="calendar">
            <div class="calendar-head">
              <button class="icon-btn" data-action="tests-month" data-delta="-1" type="button">${icon('left', 20)}</button>
              <h3>${MONTHS_NOM[month - 1]} ${year}</h3>
              <button class="icon-btn" data-action="tests-month" data-delta="1" type="button">${icon('right', 20)}</button>
            </div>
            <div class="calendar-weekdays">${WEEK_SHORT.map((day) => `<span>${day}</span>`).join('')}</div>
            <div class="calendar-grid">
              ${days.map((iso) => {
                const dayTests = testsFor(iso);
                const outside = iso.slice(0, 7) !== monthIso;
                return `<button class="cal-day ${outside ? 'out' : ''} ${iso === today ? 'today' : ''} ${iso === selected ? 'selected' : ''}" data-action="tests-day" data-date="${iso}" type="button">
                  <span class="num">${parseDate(iso).getDate()}</span>
                  ${dayTests.length ? `<span class="cal-dots">${dayTests.slice(0, 3).map(() => '<i class="warn"></i>').join('')}</span>` : ''}
                </button>`;
              }).join('')}
            </div>
            <div class="stat-foot">Точки отмечают контрольные работы. Нажми на день, чтобы увидеть список.</div>
          </div>
        </article>

        <div style="display:grid;gap:14px">
          <article class="card">
            <div class="card-header">
              <div><div class="card-title">${esc(relativeDay(selected))}, ${esc(humanDate(selected))}</div><div class="card-sub">${selectedTests.length ? `${selectedTests.length} ${plural(selectedTests.length, 'работа', 'работы', 'работ')}` : 'Спокойный день'}</div></div>
            </div>
            <div style="display:grid;gap:9px">
              ${selectedTests.length ? selectedTests.map((test) => `<button class="lesson-card" data-action="open-test" data-id="${esc(test.id)}" type="button" style="grid-template-columns:56px minmax(0,1fr)">
                <div class="lesson-time"><span>${esc(timeOf(test.start))}</span><small>${esc(timeOf(test.end))}</small></div>
                <div class="lesson-main"><b>${esc(test.subject)}</b><small>${esc(test.form || 'Контрольная')}${test.room ? ` · каб. ${esc(test.room)}` : ''}</small></div>
              </button>`).join('') : `<div class="empty" style="padding:26px"><div class="empty-icon">${icon('check', 26)}</div><b>Контрольных нет</b><p>${esc(relativeDay(selected))} можно выдохнуть.</p></div>`}
            </div>
          </article>
          ${next ? `<article class="card accent">
            <div class="card-sub">Следующая контрольная</div>
            <div class="detail-subject" style="font-size:30px;margin:6px 0">${esc(next.subject)}</div>
            <div class="stat-foot">${esc(relativeDay(next.date))}, ${esc(humanDateFull(next.date))} · ${esc(timeOf(next.start))}${next.room ? ` · каб. ${esc(next.room)}` : ''}</div>
            <button class="btn small primary" data-action="open-test" data-id="${esc(next.id)}" type="button" style="margin-top:10px">Подробнее</button>
          </article>` : ''}
        </div>
      </div>

      <div class="section-title"><h2>Все контрольные года</h2><small>${tests.length} ${plural(tests.length, 'работа', 'работы', 'работ')}</small></div>
      <div class="grid two-col" style="align-items:start">
        ${[...groups.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([key, items]) => {
          const [groupYear, groupMonth] = key.split('-').map(Number);
          return `<article class="card">
            <div class="card-header"><div class="card-title" style="font-size:18px">${MONTHS_NOM[groupMonth - 1]} ${groupYear}</div><span class="pill">${items.length}</span></div>
            <div style="display:grid;gap:7px">
              ${items.map((test) => `<button class="journal-row" data-action="open-test" data-id="${esc(test.id)}" type="button" style="border:0;background:transparent;color:inherit;text-align:left;width:100%">
                <span class="rank-num" style="background:var(--surface-2);font-size:12px">${parseDate(test.date).getDate()}</span>
                <div style="display:grid;gap:2px;min-width:0"><span class="subject">${esc(test.subject)}</span><span class="work">${esc(test.form || 'Контрольная')}${test.topic ? ` · ${esc(test.topic)}` : ''}</span></div>
                <span class="pill ${test.date >= today ? 'warn' : ''}">${esc(timeOf(test.start))}</span>
              </button>`).join('')}
            </div>
          </article>`;
        }).join('') || `<div class="empty" style="grid-column:1/-1"><div class="empty-icon">${icon('test', 30)}</div><b>Контрольные не найдены</b><p>В календаре МЭШ пока нет работ с типом контрольной. Они появятся автоматически.</p></div>`}
      </div>
    </div>`;
  };

  /* ------------------------------ attendance ----------------------------- */

  const attendanceReason = (day) => {
    const lesson = (day.visits || [])[0] || {};
    const reason = day.reason_id ?? lesson.reason ?? null;
    if (lesson.health_status || day.notified) return 'По уважительной причине';
    if ([1, 2, 3, 5, 6, 9].includes(Number(reason))) return 'Уважительная причина';
    if (reason != null) return `Причина №${reason}`;
    return 'Без указания причины';
  };

  const renderAttendance = () => {
    const summary = attendanceSummary();
    const quarterStats = state.data?.attendance?.quarters || [];
    const visits = (state.data?.visits || []).filter((day) => day.date);
    const current = currentQuarter();
    const yearPercent = summary.percent;
    const totalLessons = Math.max(0, Number(summary.total) || 0);
    const missedLessons = Math.min(totalLessons, Math.max(0, Number(summary.missed) || 0));
    const excusedLessons = Math.min(missedLessons, Math.max(0, Number(summary.excused) || 0));
    const unexcusedLessons = Math.min(missedLessons - excusedLessons, Math.max(0, Number(summary.unexcused) || 0));
    const unknownAbsences = Math.max(0, missedLessons - excusedLessons - unexcusedLessons);
    const attendedLessons = Math.max(0, totalLessons - missedLessons);
    const share = (count) => totalLessons ? Math.max(0, Math.min(100, (count / totalLessons) * 100)) : 0;
    const attendanceBars = [
      { label: 'Всего уроков', value: totalLessons, kind: 'total' },
      { label: 'Посещено', value: attendedLessons, kind: 'present' },
      { label: 'Пропущено всего', value: missedLessons, kind: 'missed' },
      { label: 'По уважительной причине', value: excusedLessons, kind: 'excused' },
      { label: 'Без причины', value: unexcusedLessons, kind: 'unexcused' },
      ...(unknownAbsences ? [{ label: 'Причина не указана', value: unknownAbsences, kind: 'unknown' }] : []),
    ];

    return `<div class="page">
      <div class="page-head">
        <div class="lead">
          <div class="eyebrow">Посещаемость</div>
          <h1>${yearPercent == null ? 'Нет данных' : `${pct(yearPercent)} уроков`}</h1>
          <p>Проценты за год и каждую четверть, уважительные и неуважительные пропуски.</p>
        </div>
        <div class="head-actions"><button class="btn" data-action="refresh-data" type="button">${icon('refresh', 18)} Обновить</button></div>
      </div>

      <div class="att-year">
        <div>
          <div class="big">${yearPercent == null ? '—' : pct(yearPercent)}</div>
          <p>Посещено за учебный год</p>
        </div>
        <div style="display:grid;gap:8px;min-width:200px">
          <div style="display:flex;justify-content:space-between;gap:20px;font-weight:700"><span>Всего уроков</span><span>${summary.total || 0}</span></div>
          <div style="display:flex;justify-content:space-between;gap:20px;font-weight:700"><span>Пропущено</span><span>${summary.missed || 0}</span></div>
          <div style="display:flex;justify-content:space-between;gap:20px;font-weight:700"><span>Уважительно</span><span>${summary.excused || 0}</span></div>
          <div style="display:flex;justify-content:space-between;gap:20px;font-weight:700"><span>Без причины</span><span>${summary.unexcused || 0}</span></div>
        </div>
        <div class="attendance-breakdown" role="group" aria-label="Посещаемость по типам">
          ${totalLessons ? attendanceBars.map((item) => `<div class="attendance-breakdown-row">
            <div class="attendance-breakdown-label"><span>${esc(item.label)}</span><b>${item.value} / ${totalLessons}</b></div>
            <div class="attendance-breakdown-track" role="img" aria-label="${esc(item.label)}: ${Math.round(share(item.value))}%">
              <i class="att-fill-${item.kind}" style="width:${share(item.value)}%"></i>
            </div>
          </div>`).join('') : '<div class="attendance-no-data">Нет данных для распределения</div>'}
        </div>
      </div>

      <div class="section-title"><h2>По четвертям</h2><small>${current ? `Сейчас идёт ${quarterLabel(current)}` : 'Текущий период не определён'}</small></div>
      <div class="attendance-grid">
        ${quarterStats.length ? quarterStats.map((quarter) => {
          const stats = quarter.stats || {};
          const active = current && quarter.id === current.id;
          return `<article class="att-quarter" style="${active ? 'box-shadow:inset 0 0 0 2px var(--accent)' : ''}">
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:center">
              <b style="font-size:15px;letter-spacing:0">${esc(quarterLabel(quarter))}</b>
              ${active ? '<span class="pill accent">сейчас</span>' : ''}
            </div>
            <div><b>${stats.percent == null ? '—' : pct(stats.percent)}</b></div>
            <div class="bar"><i style="width:${stats.percent || 0}%"></i></div>
            <small>${stats.missed || 0} ${plural(stats.missed || 0, 'пропуск', 'пропуска', 'пропусков')} · ${stats.total || 0} уроков</small>
          </article>`;
        }).join('') : `<div class="empty" style="grid-column:1/-1"><div class="empty-icon">${icon('clock', 28)}</div><b>Четверти не загрузились</b><p>Посещаемость за год уже посчитана. Разбивка по четвертям появится, когда МЭШ вернёт периоды.</p></div>`}
      </div>

      <div class="section-title"><h2>Пропущенные дни</h2><small>${visits.length ? `${visits.length} ${plural(visits.length, 'запись', 'записи', 'записей')}` : 'Записей нет'}</small></div>
      <div class="card" style="padding:10px">
        <div class="journal-rows">
          ${visits.length ? visits.slice(0, 60).map((day) => {
            const lessons = day.visits || [];
            const excused = !/Без указания/.test(attendanceReason(day));
            return `<div class="journal-row">
              <div class="rank-num" style="background:var(--surface-2);font-size:12px">${parseDate(day.date).getDate()}</div>
              <div style="display:grid;gap:2px;min-width:0">
                <span class="subject">${esc(relativeDay(day.date))}, ${esc(humanDate(day.date))}</span>
                <span class="work">${esc(day.summary || (lessons.length ? `${lessons.length} ${plural(lessons.length, 'урок', 'урока', 'уроков')}` : 'Пропуск'))} · ${esc(attendanceReason(day))}</span>
              </div>
              <span class="pill ${excused ? 'good' : 'warn'}">${excused ? 'уважительно' : 'без причины'}</span>
            </div>`;
          }).join('') : '<div class="inline-empty">Пропусков нет — отличная посещаемость.</div>'}
        </div>
      </div>
    </div>`;
  };

  /* ------------------------------- portfolio ----------------------------- */

  const portfolioTabCount = (tab) => {
    const data = state.portfolio;
    if (!data) return null;
    if (tab === 'rewards') return data.rewards?.length || 0;
    if (tab === 'events') return data.events?.length || 0;
    if (tab === 'olympiads') return (data.events || []).filter((event) => event.isOlympiad).length;
    return data.diagnostics?.length || 0;
  };

  const openPortfolioItem = (type, id) => {
    const source = type === 'reward'
      ? (state.portfolio?.rewards || []).find((item) => String(item.id) === String(id))
      : (state.portfolio?.events || []).find((item) => String(item.id) === String(id));
    if (!source) return;
    const isReward = type === 'reward';
    openModal({
      title: source.name,
      subtitle: isReward ? 'Награда в портфолио' : 'Мероприятие в портфолио',
      wide: true,
      body: `
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${source.category ? `<span class="pill accent">${esc(source.category)}</span>` : ''}
          ${source.level ? `<span class="pill">${esc(source.level)}</span>` : ''}
          ${!isReward && source.isOlympiad ? '<span class="pill warn">Олимпиада</span>' : ''}
          ${source.status ? `<span class="pill good">${esc(source.status)}</span>` : ''}
        </div>
        ${source.description ? `<p style="font-size:17px;line-height:1.6">${esc(source.description)}</p>` : ''}
        <div class="detail-facts">
          ${isReward && source.number ? `<div class="detail-fact"><span>Номер</span><b>${esc(source.number)}</b></div>` : ''}
          ${source.date ? `<div class="detail-fact"><span>Дата</span><b>${esc(humanDateFull(source.date))}</b></div>` : ''}
          ${!isReward && source.endDate ? `<div class="detail-fact"><span>Завершение</span><b>${esc(humanDateFull(source.endDate))}</b></div>` : ''}
          ${source.organization ? `<div class="detail-fact"><span>Организатор</span><b>${esc(source.organization)}</b></div>` : ''}
          ${source.location ? `<div class="detail-fact"><span>Место</span><b>${esc(source.location)}</b></div>` : ''}
          ${source.result ? `<div class="detail-fact"><span>Результат</span><b>${esc(source.result)}</b></div>` : ''}
          ${source.subjects?.length ? `<div class="detail-fact"><span>Предметы</span><b>${esc(source.subjects.join(', '))}</b></div>` : ''}
        </div>
        ${source.stages?.length ? `<div><div class="card-sub" style="margin-bottom:8px">Этапы</div><div style="display:grid;gap:7px">
          ${source.stages.map((stage) => `<div class="journal-row"><span class="subject">${esc(stage.name)}</span><span class="work" style="margin-left:auto">${stage.score == null ? '' : `${esc(stage.score)}${stage.maxScore ? ` из ${esc(stage.maxScore)}` : ''}`}</span></div>`).join('')}
        </div></div>` : ''}
        ${source.files?.length ? `<div><div class="card-sub" style="margin-bottom:8px">Документы</div><div class="hw-files">${source.files.map((file) => `<span class="file-link">${fileIcon}${esc(file.name)}</span>`).join('')}</div></div>` : ''}`,
      footer: `<button class="btn ghost" data-action="modal-close" type="button">Закрыть</button>`,
    });
  };

  const renderPortfolio = () => {
    const data = state.portfolio;
    const loading = state.loadingExtra.portfolio || (!data && state.page === 'portfolio');
    const tab = state.ui.portfolioTab || 'rewards';
    const tabs = [
      { id: 'rewards', label: 'Награды' },
      { id: 'events', label: 'Мероприятия' },
      { id: 'olympiads', label: 'Олимпиады' },
      { id: 'diagnostics', label: 'Диагностики' },
    ];
    let items = [];
    if (data) {
      if (tab === 'rewards') items = (data.rewards || []).map((item) => ({ ...item, kind: 'reward' }));
      if (tab === 'events') items = (data.events || []).filter((item) => !item.isOlympiad).map((item) => ({ ...item, kind: 'event' }));
      if (tab === 'olympiads') items = (data.events || []).filter((item) => item.isOlympiad).map((item) => ({ ...item, kind: 'event' }));
      if (tab === 'diagnostics') items = (data.diagnostics || []).map((item) => ({ ...item, kind: 'diagnostic' }));
    }

    return `<div class="page">
      <div class="page-head">
        <div class="lead">
          <div class="eyebrow">Портфолио</div>
          <h1>${data ? `${(data.rewards?.length || 0) + (data.events?.length || 0)} достижений` : 'Мои достижения'}</h1>
          <p>Награды, мероприятия, олимпиады и независимые диагностики — всё, что МЭШ знает о твоих успехах.</p>
        </div>
        <div class="head-actions">
          <button class="btn" data-action="portfolio-refresh" type="button">${icon('refresh', 18)} Обновить</button>
        </div>
      </div>

      <div class="grid stats-grid" style="margin-bottom:18px">
        ${tabs.map((item) => statCard({
          label: item.label,
          value: portfolioTabCount(item.id) ?? '—',
          foot: `${item.label.toLowerCase()} в портфолио`,
          iconName: item.id === 'rewards' ? 'portfolio' : item.id === 'olympiads' ? 'star' : item.id === 'diagnostics' ? 'chart' : 'calendar',
          highlight: tab === item.id,
        })).join('')}
      </div>

      <div class="toolbar">
        ${tabs.map((item) => `<button class="chip clickable ${tab === item.id ? 'active' : ''}" data-action="portfolio-tab" data-tab="${item.id}" type="button">${item.label}</button>`).join('')}
      </div>

      ${loading ? `<div class="portfolio-grid">${Array.from({ length: 6 }, () => '<div class="skeleton" style="height:180px;border-radius:24px"></div>').join('')}</div>`
      : !data ? `<div class="empty"><div class="empty-icon">${icon('portfolio', 30)}</div><b>Портфолио не загрузилось</b><p>Проверь соединение с МЭШ и попробуй ещё раз.</p><button class="btn small" data-action="portfolio-refresh" type="button">Повторить</button></div>`
      : tab === 'diagnostics' ? `<div class="grid two-col" style="align-items:start">
          ${items.length ? items.map((year) => `<article class="card">
            <div class="card-header"><div class="card-title">${esc(year.year || 'Диагностика')}</div><span class="pill">${year.subjects?.length || 0} предметов</span></div>
            <div class="subject-bars">
              ${(year.subjects || []).length ? year.subjects.map((subject) => `<div class="subject-bar-row" style="grid-template-columns:minmax(100px,1.4fr) minmax(60px,1.6fr) 48px">
                <span>${esc(subject.name)}</span>
                <div class="bar thin"><i style="width:${subject.value == null ? 0 : Math.min(100, (num(subject.value) || 0) / 5 * 100)}%"></i></div>
                <strong>${subject.value == null ? '—' : fixed(subject.value)}</strong>
              </div>`).join('') : '<div class="inline-empty">Нет данных по предметам.</div>'}
            </div>
          </article>`).join('') : `<div class="empty" style="grid-column:1/-1"><div class="empty-icon">${icon('chart', 28)}</div><b>Диагностик пока нет</b><p>Независимые диагностики появятся здесь, когда МЭШ их вернёт.</p></div>`}
        </div>`
      : `<div class="portfolio-grid">
          ${items.length ? items.map((item) => `
            <button class="portfolio-card" data-action="${item.kind === 'reward' ? 'open-reward' : 'open-event'}" data-id="${esc(item.id)}" type="button" style="text-align:left;border:0;color:inherit">
              <span class="portfolio-icon">${item.kind === 'reward' ? '🏆' : item.isOlympiad ? '🥇' : '🎓'}</span>
              <b>${esc(item.name)}</b>
              <small>${esc([item.category, item.level, item.date ? humanDateFull(item.date) : ''].filter(Boolean).join(' · '))}</small>
              ${item.description ? `<small style="color:var(--muted-2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(item.description)}</small>` : ''}
              ${item.stages?.length ? `<span class="pill accent" style="align-self:flex-start">${item.stages.length} ${plural(item.stages.length, 'этап', 'этапа', 'этапов')}</span>` : ''}
            </button>`).join('') : `<div class="empty" style="grid-column:1/-1"><div class="empty-icon">${icon('portfolio', 30)}</div><b>Раздел пока пуст</b><p>${tab === 'olympiads' ? 'Олимпиад в портфолио нет. Участвуй — и они появятся.' : 'Здесь появятся достижения из МЭШ.'}</p></div>`}
        </div>`}
    </div>`;
  };

  /* --------------------------------- gifts ------------------------------- */

  const giftIconMarkup = (gift, size = 44) => {
    const source = gift?.image || gift?.animation || '';
    if (source && /^https?:/.test(source)) {
      return `<img src="${esc(source)}" alt="" loading="lazy" style="width:${size}px;height:${size}px;object-fit:contain" />`;
    }
    return '🎁';
  };

  const giftsTab = () => state.ui.giftsTab || 'showcase';
  const giftsFeedFilter = () => state.ui.giftsFeed || 'all';

  const isGiftMine = (gift) => {
    const parts = profileName().toLowerCase().split(' ').filter((part) => part.length > 2);
    const haystack = `${gift.from || ''} ${gift.to || ''}`.toLowerCase();
    return parts.some((part) => haystack.includes(part));
  };

  const claimGift = async () => {
    try {
      const result = await api('/api/gifts/claim', { method: 'POST' });
      if (result.gifts) state.gifts = result.gifts;
      state.data = null;
      toast(result.message || (result.ok ? 'Подарок от МЭШ получен!' : 'Подарок уже получен'));
      renderPage();
      loadEverything(true);
    } catch (error) {
      toast(error.message);
    }
  };

  const claimGiftWork = async (id) => {
    try {
      const result = await api(`/api/gifts/works/${encodeURIComponent(id)}/claim`, { method: 'POST' });
      if (result.gifts) state.gifts = result.gifts;
      toast('Звёзды за задание начислены!');
      renderPage();
    } catch (error) {
      toast(error.message);
    }
  };

  const claimAllReadyGiftWorks = async () => {
    if (state.loadingExtra.claimingWorks) return;
    state.loadingExtra.claimingWorks = true;
    renderPage();
    let claimed = 0;
    const errors = [];
    try {
      const current = await api('/api/gifts?force=1');
      state.gifts = current;
      const ready = (current.works || []).filter((work) => work.status === 'pending' && work.canClaim);
      for (const work of ready) {
        try {
          await api(`/api/gifts/works/${encodeURIComponent(work.id)}/claim`, { method: 'POST' });
          claimed += 1;
        } catch (error) {
          errors.push(error.message);
        }
      }
      state.gifts = await api('/api/gifts?force=1');
      if (claimed) toast(`Забрано заданий: ${claimed}. Звёзды зачислены.`);
      else toast(errors[0] || 'Нет решённых заданий, за которые можно забрать звёзды.');
    } catch (error) {
      toast(error.message);
    } finally {
      state.loadingExtra.claimingWorks = false;
      renderPage();
    }
  };

  const launchGiftWork = async (id) => {
    // Open the tab synchronously so the browser does not block it after await.
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    try {
      const result = await api(`/api/gifts/works/${encodeURIComponent(id)}/launch`);
      const url = safeUrl(result.url);
      if (!url) throw new Error('МЭШ не вернул ссылку на задание.');
      if (tab) tab.location.replace(url);
      else window.open(url, '_blank', 'noopener');
      state.ui.launchedWork = { id, at: Date.now() };
      toast('Задание открыто. Выполни его в МЭШ — потом вернись и нажми «Проверить».');
    } catch (error) {
      if (tab) tab.close();
      toast(error.message);
    }
  };

  const cdzQuestionMarkup = (question) => {
    const images = (question.images || []).map((url) => `<a class="cdz-image-link" href="/api/cdz/image?url=${encodeURIComponent(url)}" target="_blank" rel="noopener"><img src="/api/cdz/image?url=${encodeURIComponent(url)}" alt="Изображение к заданию ${esc(question.number)}" loading="lazy" /></a>`).join('');
    const links = (question.links || []).map((link) => `<a class="cdz-inline-link" href="${esc(safeUrl(link))}" target="_blank" rel="noopener">${icon('link', 12)} ${esc(link)}</a>`).join('');
    const options = (question.options || []).length
      ? `<ol class="cdz-export-options">${question.options.map((option) => `<li><b>${esc(option.option || '')}</b> ${esc(option.text || '')}${(option.links || []).map((link) => `<a class="cdz-inline-link" href="${esc(safeUrl(link))}" target="_blank" rel="noopener">${icon('link', 12)} ${esc(link)}</a>`).join('')}</li>`).join('')}</ol>`
      : '';
    return `<article class="cdz-export-question">
      <div class="cdz-export-qhead"><span class="cdz-qnum">${esc(question.number)}</span><span class="pill">${esc(cdzAnswerTypeLabel(question.type))}</span></div>
      ${question.question ? `<div class="cdz-export-qtext">${esc(question.question)}</div>` : ''}
      ${images ? `<div class="cdz-images">${images}</div>` : ''}
      ${links ? `<div class="cdz-links-inline">${links}</div>` : ''}
      ${options}
    </article>`;
  };

  const showCdzExport = (result) => {
    lastCdzExport = result;
    const questions = Array.isArray(result.questions) ? result.questions : [];
    const links = [...new Set([...(result.links || []), ...questions.flatMap((question) => question.links || [])])];
    result.links = links;
    const chatUrl = `https://chatgpt.com/?q=${encodeURIComponent(result.prompt)}`;
    openModal({
      title: 'ЦДЗ → вопросы для ИИ',
      subtitle: `${result.title || 'ЦДЗ'} · вопросов: ${questions.length}${links.length ? ` · ссылок: ${links.length}` : ''}`,
      wide: true,
      body: `
        <p style="font-size:14px;color:var(--muted);margin:0">
          Вопросы собраны из настоящего ЦДЗ. Скопируй промпт целиком или отдельные поля — ссылки и картинки задания уже внутри.
        </p>
        ${result.attemptStarted ? `<div class="card soft"><div class="card-sub" style="margin:0">Для чтения вопросов МЭШ открыл новую попытку. Ответы никуда не отправлялись — просто реши задание в приложении или закрой его.</div></div>` : ''}
        ${links.length ? `<div class="cdz-links-block">
          <div class="card-sub" style="margin-bottom:8px">Ссылки из задания <span class="pill">${links.length}</span></div>
          <div class="cdz-export-links">
            ${links.map((link, index) => `<div class="cdz-link-row">
              <a href="${esc(safeUrl(link))}" target="_blank" rel="noopener">${icon('link', 14)} <span>${esc(link)}</span></a>
              <button class="btn small" data-action="copy-cdz-link" data-index="${index}" type="button">${icon('copy', 14)} Копировать</button>
            </div>`).join('')}
          </div>
        </div>` : ''}
        ${questions.length ? `<details class="cdz-export-preview" open>
          <summary>Предпросмотр вопросов <span class="pill">${questions.length}</span></summary>
          <div class="cdz-export-questions">${questions.map(cdzQuestionMarkup).join('')}</div>
        </details>` : ''}
        <div>
          <div class="cdz-export-field-head">
            <div class="card-sub" style="margin:0">Готовый промпт</div>
            <button class="btn small" data-action="copy-cdz-prompt" type="button">${icon('copy', 14)} Копировать промпт</button>
          </div>
          <textarea class="input cdz-export-area" id="cdzPrompt" spellcheck="false" style="height:200px">${esc(result.prompt || '')}</textarea>
        </div>
        <div>
          <div class="cdz-export-field-head">
            <div class="card-sub" style="margin:0">Только JSON с вопросами</div>
            <button class="btn small" data-action="copy-cdz-json" type="button">${icon('copy', 14)} Копировать JSON</button>
          </div>
          <textarea class="input cdz-export-area" id="cdzJson" spellcheck="false" style="height:150px">${esc(result.json || '')}</textarea>
        </div>`,
      footer: `
        <button class="btn primary" data-action="copy-cdz-prompt" type="button">${icon('copy', 16)} Скопировать промпт</button>
        <button class="btn" data-action="copy-cdz-json" type="button">${icon('copy', 16)} Скопировать JSON</button>
        ${links.length ? `<button class="btn" data-action="copy-cdz-links" type="button">${icon('link', 16)} Все ссылки</button>` : ''}
        <a class="btn ghost" href="${esc(chatUrl)}" target="_blank" rel="noopener">Открыть ChatGPT</a>
        <button class="btn ghost" data-action="modal-close" type="button">Закрыть</button>`,
    });
  };

  const exportCdzWork = async (id, button) => {
    if (button) button.disabled = true;
    try {
      const result = await api(`/api/cdz/export/${encodeURIComponent(id)}`, { method: 'POST' });
      showCdzExport(result);
    } catch (error) {
      toast(error.message);
    } finally {
      if (button) button.disabled = false;
    }
  };

  const sendGift = async (button) => {
    const giftId = $('input[name="gift"]:checked')?.value || '';
    const recipient = $('input[name="giftRecipient"]:checked');
    const manualId = ($('#giftRecipientId')?.value || '').trim();
    const gamificationId = recipient?.value || manualId;
    const profileId = Number(recipient?.dataset.profile || 0);
    const comment = ($('#giftComment')?.value || '').trim();
    const anonymous = $('#giftAnonymous')?.checked === true;
    if (!giftId) return toast('Выбери подарок');
    if (!gamificationId && !profileId) return toast('Выбери получателя подарка');
    if (button) button.disabled = true;
    try {
      const result = await api('/api/gifts/send', {
        method: 'POST',
        body: {
          rewardId: giftId,
          recipientGamificationId: gamificationId,
          recipientProfileId: profileId,
          comment,
          anonymous,
        },
      });
      if (result.gifts) state.gifts = result.gifts;
      state.data = null;
      closeModal();
      toast(result.message || 'Подарок отправлен!');
      renderPage();
      loadEverything(true);
    } catch (error) {
      toast(error.message);
    } finally {
      if (button) button.disabled = false;
    }
  };

  const openGiftSend = (giftId = '', recipientGamificationId = '') => {
    const gifts = state.gifts;
    const catalog = gifts?.catalog || [];
    if (!catalog.length) return toast('Витрина подарков пока пуста');
    const chosen = catalog.find((gift) => String(gift.id) === String(giftId)) || catalog[0];
    const myName = profileName();
    const classmates = (gifts?.classmates || [])
      .filter((mate) => mate.name && mate.name !== myName)
      .sort((a, b) => Number(b.gamificationId === recipientGamificationId) - Number(a.gamificationId === recipientGamificationId));
    const balance = Number(gifts?.profile?.balance || 0);

    openModal({
      title: 'Подарить подарок',
      subtitle: 'Выбери подарок, получателя и добавь пожелание',
      wide: true,
      body: `
        <div class="gift-send">
          <div class="send-balance">${icon('star', 18)} <b>${balance}</b> ${plural(balance, 'звезда', 'звезды', 'звёзд')} на балансе</div>
          <div class="send-label">Подарок</div>
          <div class="gift-choice-grid">
            ${catalog.map((gift) => `<label class="gift-choice ${String(gift.id) === String(chosen.id) ? 'selected' : ''}">
              <input type="radio" name="gift" value="${esc(gift.id)}" ${String(gift.id) === String(chosen.id) ? 'checked' : ''} />
              <span class="gift-choice-icon">${giftIconMarkup(gift, 38)}</span>
              <b>${esc(gift.name)}</b>
              <small>${Number(gift.cost) || 0} ${icon('star', 12)}</small>
            </label>`).join('')}
          </div>
          <div class="send-label">Кому</div>
          ${classmates.length ? `<div class="recipient-grid">
            ${classmates.map((mate) => `<label class="recipient-choice ${mate.gamificationId === recipientGamificationId ? 'selected' : ''}">
              <input type="radio" name="giftRecipient" value="${esc(mate.gamificationId || mate.profileId)}" data-profile="${esc(mate.profileId || '')}" ${mate.gamificationId === recipientGamificationId ? 'checked' : ''} />
              <span class="mini-avatar">${esc(initials(mate.name))}</span>
              <b>${esc(mate.name)}</b>
              ${mate.birthday ? '<span class="pill warn">День рождения</span>' : ''}
              ${mate.receiveAllowed === false ? '<small style="color:var(--danger)">Подарки отключены</small>' : ''}
            </label>`).join('')}
          </div>` : `<div class="inline-empty">Список одноклассников не загрузился. Введи ID получателя вручную.</div>`}
          <input class="input" id="giftRecipientId" placeholder="ID получателя (gamificationId), если его нет в списке" value="${esc(recipientGamificationId && !classmates.some((mate) => mate.gamificationId === recipientGamificationId) ? recipientGamificationId : '')}" />
          <div class="send-label">Пожелание</div>
          <textarea class="input" id="giftComment" rows="3" maxlength="300" placeholder="Например: с днём рождения!"></textarea>
          <label class="check-row"><input type="checkbox" id="giftAnonymous" /> Отправить анонимно</label>
          <p class="send-hint">Звёзды списываются с баланса. Анонимный подарок придёт без твоего имени.</p>
        </div>`,
      footer: `<button class="btn ghost" data-action="modal-close" type="button">Отмена</button><button class="btn primary" data-action="gift-send" type="button">${icon('gift', 18)} Отправить</button>`,
    });

    $$('.gift-choice input', $('#modalRoot')).forEach((input) => {
      input.addEventListener('change', () => {
        $$('.gift-choice', $('#modalRoot')).forEach((label) => label.classList.remove('selected'));
        input.closest('.gift-choice')?.classList.add('selected');
      });
    });
    $$('.recipient-choice input', $('#modalRoot')).forEach((input) => {
      input.addEventListener('change', () => {
        $$('.recipient-choice', $('#modalRoot')).forEach((label) => label.classList.remove('selected'));
        input.closest('.recipient-choice')?.classList.add('selected');
        const manual = $('#giftRecipientId');
        if (manual) manual.value = '';
      });
    });
  };

  const questActionMarkup = (work) => {
    if (work.status === 'pending') {
      return `<button class="btn primary small" data-action="claim-work" data-work="${esc(work.id)}" type="button">Забрать ${work.points ? `+${work.points}` : ''} ${icon('star', 14)}</button>`;
    }
    if (work.status === 'completed') {
      return '<span class="pill good">Звёзды получены</span>';
    }
    if (work.canLaunch) {
      return `<div class="quest-actions">
        <button class="btn small primary" data-action="cdz-solve-work" data-work="${esc(work.id)}" type="button">${icon('play', 15)} Решить здесь</button>
        <button class="btn small" data-action="launch-work" data-work="${esc(work.id)}" type="button">${icon('external', 15)} В МЭШ</button>
        <button class="btn small ghost" data-action="cdz-export" data-work="${esc(work.id)}" type="button">${icon('copy', 15)} Вопросы</button>
      </div>`;
    }
    return '<span class="pill">Открой в МЭШ</span>';
  };

  const renderGiftWorks = (gifts) => {
    const works = gifts.works || [];
    if (!works.length) {
      return `<div class="empty" style="padding:28px"><div class="empty-icon">${icon('sparkles', 26)}</div><b>Заданий за звёзды пока нет</b><p>Они появляются, когда учитель назначает ЦДЗ или задание в МЭШ.</p></div>`;
    }
    return `<div class="quest-list">
      ${works.map((work) => `<article class="quest-card ${work.status === 'pending' ? 'is-ready' : ''}">
        <div class="quest-icon">${icon(work.status === 'completed' ? 'check' : 'sparkles', 22)}</div>
        <div class="quest-body">
          <b>${esc(work.name)}</b>
          ${work.description ? `<small>${esc(work.description)}</small>` : ''}
          <div class="quest-tags">
            ${work.period ? `<span class="pill accent">${esc(work.period)}</span>` : ''}
            ${work.points ? `<span class="pill">${work.points} ${icon('star', 11)}</span>` : ''}
            ${work.status === 'pending' ? '<span class="pill good">решено — забери звёзды</span>' : work.status === 'incomplete' ? '<span class="pill warn">сначала реши</span>' : ''}
          </div>
        </div>
        ${questActionMarkup(work)}
      </article>`).join('')}
    </div>`;
  };

  const renderGiftTasks = (gifts) => {
    const works = gifts.works || [];
    const pending = works.filter((work) => work.status === 'pending' && work.canClaim).length;
    const digitalHomeworks = (state.data?.homework || [])
      .filter((item) => item.has_digital_test || homeworkDigitalMaterials(item).length)
      .sort((a, b) => String(a.due_date || '').localeCompare(String(b.due_date || '')));
    const incomplete = works.filter((work) => work.status === 'incomplete').length
      + digitalHomeworks.filter((item) => !item.is_done).length;
    const completed = works.filter((work) => work.status === 'completed').length
      + digitalHomeworks.filter((item) => item.is_done).length;
    const claiming = state.loadingExtra.claimingWorks === true;
    return `<div class="gift-tasks-page">
      <div class="gift-tasks-summary">
        <div><small>Нужно решить</small><b>${incomplete}</b></div>
        <div><small>Готовы звёзды</small><b>${pending}</b></div>
        <div><small>Завершено</small><b>${completed}</b></div>
        <button class="btn primary" data-action="claim-all-ready" type="button" ${pending && !claiming ? '' : 'disabled'}>
          ${icon(claiming ? 'refresh' : 'star', 17)} ${claiming ? 'Забираю…' : `Забрать готовые${pending ? ` · ${pending}` : ''}`}
        </button>
      </div>
      <div class="gift-tasks-guide">
        <span class="gift-tasks-guide-icon">${icon('sparkles', 20)}</span>
        <div><b>Решай в МЭШ, разбирай с ИИ</b><p>ЦДЗ открывается на сайте МЭШ. Можно также скопировать вопросы в JSON и передать их помощнику. Звёзды забирай только после того, как МЭШ отметит работу решённой.</p></div>
        <button class="btn small" data-action="gifts-refresh" type="button">${icon('refresh', 15)} Проверить</button>
      </div>
      <div class="section-title"><h2>Цифровые задания для решения</h2><small>${digitalHomeworks.length} из домашних заданий</small></div>
      <div class="gift-cdz-list">
        ${digitalHomeworks.length ? digitalHomeworks.map((item) => {
          const materials = homeworkDigitalMaterials(item);
          const key = item.homework_entry_student_id || item.homework_entry_id || item.id;
          return `<article class="gift-cdz-card ${item.is_done ? 'done' : ''}">
            <div class="gift-cdz-icon">${icon(item.is_done ? 'check' : 'homework', 19)}</div>
            <div class="gift-cdz-copy">
              <b>${esc(item.subject_name || 'Цифровое задание')}</b>
              <small>${esc(item.due_date ? `Сдать до ${humanDateFull(item.due_date)}` : 'Срок не указан')}${item.is_done ? ' · выполнено' : ''}</small>
              <p>${esc(String(item.description || 'Открой задание, чтобы посмотреть условие.').slice(0, 170))}</p>
            </div>
            <div class="gift-cdz-actions">
              ${item.is_done
                ? `<span class="pill good">Уже выполнено</span><button class="btn small" data-action="open-hw" data-id="${esc(item.id)}" type="button">Посмотреть задание</button>`
                : materials.length ? materials.map((material, index) => `<div class="gift-cdz-actions-row">
                <button class="btn primary small" data-action="hw-launch" data-id="${esc(key)}" data-material="${esc(material.material_id)}" type="button">${icon('external', 14)} Решить${materials.length > 1 ? ` ${index + 1}` : ''}</button>
                <button class="btn small" data-action="hw-cdz" data-id="${esc(key)}" data-material="${esc(material.material_id)}" type="button">${icon('copy', 14)} Вопросы для ИИ</button>
              </div>`).join('') : `<button class="btn small" data-action="open-hw" data-id="${esc(item.id)}" type="button">Открыть задание</button>`}
            </div>
          </article>`;
        }).join('') : `<div class="empty"><div class="empty-icon">${icon('homework', 28)}</div><b>Цифровых заданий пока нет</b><p>Когда в домашних заданиях появится ЦДЗ, здесь будут быстрые кнопки «Решить» и «Вопросы для ИИ».</p><button class="btn small" data-page="homework" type="button">Открыть домашние задания</button></div>`}
      </div>
      <div class="section-title"><h2>Задания за звёзды</h2><small>${works.length} ${plural(works.length, 'задание', 'задания', 'заданий')}</small></div>
      ${renderGiftWorks(gifts)}
    </div>`;
  };

  const renderGiftFeed = (gifts) => {
    const filter = giftsFeedFilter();
    const all = gifts.received || [];
    const items = filter === 'mine' ? all.filter(isGiftMine) : all;
    return `<div class="toolbar" style="margin-bottom:14px">
      <button class="chip clickable ${filter === 'all' ? 'active' : ''}" data-action="gifts-feed" data-filter="all" type="button">Вся школа</button>
      <button class="chip clickable ${filter === 'mine' ? 'active' : ''}" data-action="gifts-feed" data-filter="mine" type="button">Связанное со мной</button>
    </div>
    ${items.length ? `<div class="feed-list">
      ${items.map((gift) => `<article class="feed-row">
        <div class="feed-icon">${giftIconMarkup(gift, 40)}</div>
        <div class="feed-body">
          <div class="feed-people">
            ${esc(gift.from || 'Анонимный отправитель')}${gift.to ? ` ${icon('arrow-right', 14)} ${esc(gift.to)}` : ''}
            ${gift.anonymous ? '<span class="pill">Анонимно</span>' : ''}
          </div>
          <b>Подарок: ${esc(gift.name)}</b>
          ${gift.comment ? `<p>«${esc(gift.comment)}»</p>` : ''}
          <small>${esc(gift.date ? humanDateFull(gift.date) : '')}</small>
        </div>
      </article>`).join('')}
    </div>`
    : `<div class="empty"><div class="empty-icon">${icon('gift', 28)}</div><b>${filter === 'mine' ? 'С тобой пока не делились подарками' : 'Лента подарков пуста'}</b><p>${filter === 'mine' ? 'Здесь появятся подарки, которые ты отправил или получил.' : 'В школе пока никто не отправлял подарки. Стань первым!'}</p></div>`}`;
  };

  const renderGiftLeaders = (gifts) => {
    const leaders = gifts.leaders || [];
    if (!leaders.length) {
      return `<div class="empty"><div class="empty-icon">${icon('star', 28)}</div><b>Рейтинг щедрости пуст</b><p>В этом месяце подарки ещё не отправляли. Подари что-нибудь — и попадёшь в список.</p></div>`;
    }
    return `<div class="leader-list">
      ${leaders.map((leader) => `<article class="leader-row ${leader.isMe ? 'me' : ''}">
        <span class="leader-rank rank-${leader.rank <= 3 ? leader.rank : 'other'}">${leader.rank}</span>
        <span class="mini-avatar">${esc(initials(leader.name))}</span>
        <div class="leader-body">
          <b>${esc(leader.name)}${leader.isMe ? ' (ты)' : ''}</b>
          <small>${leader.spent} ${icon('star', 12)} потрачено</small>
        </div>
        ${leader.isMe
          ? '<span class="pill accent">Это ты</span>'
          : `<button class="btn small" data-action="open-gift-send" data-recipient="${esc(leader.gamificationId)}" type="button">${icon('gift', 15)} Подарить</button>`}
      </article>`).join('')}
    </div>
    <p class="send-hint" style="margin-top:12px">Рейтинг считается по потраченным звёздам за текущий месяц. Чем больше подарков — тем выше место.</p>`;
  };

  const renderGifts = () => {
    const gifts = state.gifts;
    const loading = state.loadingExtra.gifts || (!gifts && state.page === 'gifts');
    const profile = gifts?.profile;
    const balance = profile?.balance ?? state.data?.gamification?.balance ?? 0;
    const spent = profile?.spent ?? state.data?.gamification?.spent ?? 0;
    const nextXp = profile?.nextLevelXp || 0;
    const earned = profile?.points || 0;
    const levelProgress = nextXp ? Math.min(100, (earned / nextXp) * 100) : 0;
    const daily = gifts?.dailyGift || { available: false, amount: 150 };
    const tab = giftsTab();
    const receivedCount = gifts?.received?.length || 0;
    const works = gifts?.works || [];
    const worksReady = works.filter((work) => work.status === 'pending' && work.canClaim).length;
    const balanceLabel = `${Number(balance) || 0} ${plural(Number(balance) || 0, 'звезда', 'звезды', 'звёзд')}`;
    const dailyLabel = daily.available ? `Забрать +${daily.amount}` : 'Получено сегодня';
    const skeletonCards = Array.from({ length: 3 }, () => '<div class="skeleton" style="height:150px;border-radius:26px"></div>').join('');

    const tabs = [
      { id: 'showcase', label: 'Витрина', icon: 'gift' },
      { id: 'tasks', label: `Решение задач${worksReady ? ` · ${worksReady}` : ''}`, icon: 'sparkles' },
      { id: 'feed', label: 'Лента', icon: 'bell' },
      { id: 'leaderboard', label: 'Рейтинг', icon: 'star' },
    ];

    return `<div class="page">
      <div class="page-head">
        <div class="lead">
          <div class="eyebrow">Подарки МЭШ</div>
          <h1>${loading ? 'Загружаю…' : balanceLabel}</h1>
          <p>Школьные звёзды за задания и ежедневный вход. Трать их на подарки себе, одноклассникам и друзьям.</p>
        </div>
        <div class="head-actions">
          <button class="btn ${daily.available ? 'primary' : ''}" data-action="claim-gift" type="button" ${daily.available ? '' : 'disabled'}>
            ${icon(daily.available ? 'gift' : 'check', 18)} ${dailyLabel}
          </button>
          <button class="btn" data-action="gifts-refresh" type="button" aria-label="Обновить">${icon('refresh', 18)}</button>
        </div>
      </div>

      ${loading ? `<div class="grid" style="gap:14px">${skeletonCards}</div>`
      : !gifts || !gifts.available ? `<div class="empty"><div class="empty-icon">${icon('gift', 30)}</div><b>Геймификация недоступна</b><p>МЭШ не вернул профиль подарков. Проверь подключение — данные подтянутся автоматически.</p><button class="btn small" data-action="gifts-refresh" type="button">Попробовать снова</button></div>`
      : `<div class="gift-hero">
          <div class="gift-balance">
            <span class="eyebrow">Баланс звёзд</span>
            <strong>${Number(balance) || 0} ${icon('star', 30)}</strong>
            <span>потрачено ${Number(spent) || 0} · получено ${receivedCount} ${plural(receivedCount, 'подарок', 'подарка', 'подарков')}</span>
          </div>
          <div class="gift-hero-side">
            <div class="gift-level-row">
              <span>Уровень ${profile?.level || 1}</span>
              <span>${earned}${nextXp ? ` / ${nextXp}` : ''} XP</span>
            </div>
            <div class="bar"><i style="width:${levelProgress}%"></i></div>
            <div class="gift-mini-stats">
              <span>${works.length} ${plural(works.length, 'задание', 'задания', 'заданий')} за звёзды</span>
              <span>${worksReady ? `${worksReady} готово к получению` : 'всё получено'}</span>
            </div>
          </div>
        </div>

        <div class="segmented" style="margin:18px 0;max-width:520px">
          ${tabs.map((item) => `<button class="${tab === item.id ? 'active' : ''}" data-action="gifts-tab" data-tab="${item.id}" type="button">${item.label}</button>`).join('')}
        </div>

        ${tab === 'showcase' ? `
          <div class="gift-send-banner">
            <div>
              <b>Подарить подарок</b>
              <small>Порадуй друга или одноклассника — звёзды спишутся с баланса.</small>
            </div>
            <button class="btn primary" data-action="open-gift-send" type="button">${icon('gift', 18)} Подарить</button>
          </div>

          ${works.length ? `<button class="gift-tasks-banner" data-action="gifts-tab" data-tab="tasks" type="button">
            <span class="gift-tasks-guide-icon">${icon('sparkles', 20)}</span>
            <span><b>Решение задач</b><small>${worksReady ? `${worksReady} решено — можно забрать звёзды` : `${works.filter((work) => work.status === 'incomplete').length} заданий можно открыть в МЭШ`}</small></span>
            <span class="gift-tasks-banner-arrow">${icon('right', 18)}</span>
          </button>` : ''}

          <div class="section-title"><h2>Витрина подарков</h2><small>${(gifts.catalog || []).length} ${plural((gifts.catalog || []).length, 'подарок', 'подарка', 'подарков')}</small></div>
          <div class="gift-grid">
            ${(gifts.catalog || []).length ? gifts.catalog.map((gift) => `<button class="gift-card gift-shop-card" data-action="open-gift-send" data-gift="${esc(gift.id)}" type="button">
              <div class="gift-icon">${giftIconMarkup(gift, 56)}</div>
              <b>${esc(gift.name)}</b>
              <small>${esc(gift.description || 'Цифровой подарок МЭШ')}</small>
              <div class="gift-price">
                <span>${Number(gift.cost) || 0} ${icon('star', 13)}</span>
                <span class="pill ${gift.remaining === 0 ? 'danger' : 'accent'}">${gift.remaining === 0 ? 'нет в наличии' : gift.remaining != null ? `осталось ${gift.remaining}` : 'в наличии'}</span>
              </div>
            </button>`).join('') : `<div class="empty" style="grid-column:1/-1"><div class="empty-icon">${icon('gift', 28)}</div><b>Витрина пуста</b><p>МЭШ пока не предложил подарков. Заходи позже.</p></div>`}
          </div>

          <div class="card soft" style="margin-top:18px">
            <div class="card-title" style="font-size:17px">Откуда берутся звёзды</div>
            <div class="how-list">
              <div>${icon('gift', 18)}<span><b>Ежедневный подарок</b> — +150 звёзд раз в день, кнопка сверху.</span></div>
              <div>${icon('sparkles', 18)}<span><b>Задания за звёзды</b> — ЦДЗ и задания от учителя. Звёзды начисляются только после решения: «Решить» → выполни в МЭШ → «Проверить» → «Забрать».</span></div>
              <div>${icon('star', 18)}<span><b>Уровни</b> — XP растёт вместе с балансом, открывая новые возможности.</span></div>
            </div>
          </div>`
        : tab === 'tasks' ? renderGiftTasks(gifts)
        : tab === 'feed' ? renderGiftFeed(gifts)
        : renderGiftLeaders(gifts)}
      </div>`
    }
  </div>`;
  };

  /* ----------------------------- notifications --------------------------- */

  const notificationIcon = (type) => {
    const value = String(type || '').toLowerCase();
    if (/mark|оцен/i.test(value)) return 'grades';
    if (/home|дз|hw/i.test(value)) return 'homework';
    if (/test|контр/i.test(value)) return 'test';
    if (/gift|подар/i.test(value)) return 'gift';
    return 'bell';
  };

  const renderNotifications = () => {
    const items = state.data?.notifications || [];
    return `<div class="page">
      <div class="page-head">
        <div class="lead">
          <div class="eyebrow">Уведомления</div>
          <h1>${items.length ? `${items.length} ${plural(items.length, 'уведомление', 'уведомления', 'уведомлений')}` : 'Всё тихо'}</h1>
          <p>Сообщения из МЭШ: новые оценки, изменения в расписании и важные события.</p>
        </div>
      </div>
      <div class="notif-list">
        ${items.length ? items.map((item) => `<article class="notif-row">
          <span class="notif-icon">${icon(notificationIcon(item.event_type || item.title), 20)}</span>
          <div class="notif-body">
            <b>${esc(item.title || 'Уведомление')}</b>
            <p>${esc(item.description || '')}</p>
            <small>${esc(item.date ? (String(item.date).length > 10 ? timeAgo(item.date) : humanDateFull(item.date)) : '')}</small>
          </div>
        </article>`).join('') : `<div class="empty"><div class="empty-icon">${icon('bell', 30)}</div><b>Новых уведомлений нет</b><p>Когда в МЭШ что-то изменится, сообщение появится здесь.</p></div>`}
      </div>
    </div>`;
  };

  /* -------------------------------- profile ------------------------------ */

  const openCardQr = async () => {
    try {
      toast('Генерирую QR-код карты…');
      const result = await api('/api/card/qr', { method: 'POST' });
      const qr = result.qr || {};
      const raw = String(qr.qr_code || '');
      const src = raw
        ? (raw.startsWith('data:') ? raw : `data:image/png;base64,${raw}`)
        : '';
      openModal({
        title: 'QR карты «Москвёнок»',
        subtitle: qr.expires_at ? `Действует до ${new Date(qr.expires_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}` : 'Покажи QR на турникете или в столовой',
        body: src
          ? `<div style="display:grid;place-items:center;gap:14px;padding:10px"><img src="${esc(src)}" alt="QR карты" style="width:min(300px,80vw);border-radius:24px;background:#fff;padding:12px" /><p style="color:var(--muted);font-size:14px;text-align:center">Код одноразовый и обновляется. Не публикуй его.</p></div>`
          : `<div class="empty" style="padding:24px"><b>МЭШ не вернул изображение QR</b><p>${qr.qr_url ? `Ссылка на код: <a href="${esc(qr.qr_url)}" target="_blank" rel="noopener">открыть</a>` : 'Попробуй сгенерировать ещё раз.'}</p></div>`,
        footer: `<button class="btn primary" data-action="card-qr" type="button">Обновить QR</button><button class="btn ghost" data-action="modal-close" type="button">Закрыть</button>`,
      });
    } catch (error) {
      toast(error.message);
    }
  };

  const renderProfile = () => {
    const data = state.data || {};
    const avg = overallAverage();
    const place = ratingPlace();
    const summary = attendanceSummary();
    const balance = state.gifts?.profile?.balance ?? data.gamification?.balance ?? 0;
    const card = state.moskvenok;
    const cardLoading = state.loadingExtra.moskvenok || (!card && state.page === 'profile');
    const meals = state.meals;
    const mealsLoading = state.loadingExtra.meals || (!meals && state.page === 'profile');
    const subjects = subjectSummaries().filter((subject) => subject.average != null).slice(0, 6);
    const rubles = (value) => value == null ? '—' : `${Number(value).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₽`;

    const cardBody = cardLoading
      ? '<div class="skeleton" style="height:150px;border-radius:22px"></div>'
      : !card?.available
        ? `<div class="empty" style="padding:22px"><b>Нет активной сессии карты</b><p>${esc(card?.error || 'Войди через QR-код МЭШ, чтобы получить сессию карты.')}</p><div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><button class="btn primary small" data-action="moskvenok-login-qr" type="button">Переподключить через QR</button><button class="btn small" data-action="moskvenok-refresh" type="button">Проверить ещё раз</button></div></div>`
        : !card.enabled
          ? `<div class="empty" style="padding:22px"><b>Сервис карты не включён</b><p>Подключение добавит только «Москвёнок» и сохранит остальные сервисы аккаунта.</p><button class="btn primary small" data-action="moskvenok-enable" type="button">Подключить карту</button></div>`
          : card.processing
            ? `<div class="empty" style="padding:22px"><b>Карта готовится</b><p>id.mos.ru обрабатывает данные. Попробуй обновить через несколько секунд.</p><button class="btn small" data-action="moskvenok-refresh" type="button">Обновить</button></div>`
        : `<div style="display:grid;gap:10px">
            <div class="info-list">
              <div class="info-row"><span>Документ</span><b>${esc(card.docName || 'Москвёнок')}</b></div>
              ${(card.fields || []).map((field) => `<div class="info-row"><span>${esc(field.label || 'Данные карты')}</span><b>${esc(field.value || '—')}</b></div>`).join('')}
              <div class="info-row"><span>Назначение</span><b>Проход и школьное питание</b></div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn primary small" data-action="moskvenok-qr" type="button">${icon('qr', 16)} Показать QR</button>
              <button class="btn small" data-action="moskvenok-refresh" type="button">${icon('refresh', 16)} Обновить данные</button>
            </div>
          </div>`;

    const mealsBody = mealsLoading
      ? '<div class="skeleton" style="height:150px;border-radius:20px"></div>'
      : !meals?.available
        ? `<div class="empty" style="padding:20px"><b>Баланс питания недоступен</b><p>${esc(meals?.error || 'МЭШ не вернул данные по лицевому счёту.')}</p><button class="btn small" data-action="meals-refresh" type="button">Повторить</button></div>`
        : `<div class="moskvenok-body">
            <div class="moskvenok-balance">
              <div><small>ДОСТУПНО НА ПИТАНИЕ</small><strong>${rubles(meals.balanceRub)}</strong></div>
              <span class="moskvenok-wallet">${icon('card', 24)}</span>
            </div>
            <div class="moskvenok-facts">
              <div><small>Лицевой счёт</small><b>${esc(meals.cardId || '—')}</b></div>
              <div><small>Лимит в день</small><b>${meals.dailyLimitRub ? rubles(meals.dailyLimitRub) : 'Не установлен'}</b></div>
              ${meals.balanceThresholdRub ? `<div><small>Порог баланса</small><b>${rubles(meals.balanceThresholdRub)}</b></div>` : ''}
            </div>
            <div class="moskvenok-actions">
              <a class="btn primary small" href="https://moskvenok.mos.ru/payment/" target="_blank" rel="noopener">${icon('plus', 15)} Пополнить через MosPay</a>
              <button class="btn small" data-action="meals-refresh" type="button">${icon('refresh', 15)} Обновить</button>
            </div>
            ${meals.menu?.length ? `<div class="moskvenok-section"><div class="card-title">Питание сегодня</div>
              ${meals.menu.slice(0, 4).map((item) => `<div class="info-row"><span>${esc(item.category || 'Меню')} · ${esc(item.title)}</span><b>${item.priceRub == null ? '' : rubles(item.priceRub)}</b></div>
                ${item.dishes?.length ? `<small class="moskvenok-dishes">${esc(item.dishes.join(' · '))}</small>` : ''}`).join('')}
            </div>` : ''}
            <div class="moskvenok-lists">
              <div class="moskvenok-section">
                <div class="card-title">Заказанные обеды</div>
                ${meals.preorders?.length ? meals.preorders.slice(0, 4).map((item) => `<div class="moskvenok-line">
                  <span><b>${esc(item.title)}</b><small>${esc(item.date ? humanDate(item.date) : '')} · ${esc(item.statusLabel)}</small></span><strong>${rubles(item.amountRub)}</strong>
                </div>`).join('') : '<div class="moskvenok-empty">Активных предзаказов нет.</div>'}
              </div>
              <div class="moskvenok-section">
                <div class="card-title">История покупок</div>
                ${meals.transactions?.length ? meals.transactions.slice(0, 5).map((item) => `<div class="moskvenok-line">
                  <span><b>${esc(item.title)}</b><small>${esc(item.date ? humanDate(item.date) : '')}${item.isPreferential ? ' · льготное питание' : ''}</small></span>
                  <strong class="${item.isPreferential ? 'free' : ''}">${item.isPreferential ? 'Льгота' : `−${rubles(item.amountRub)}`}</strong>
                </div>`).join('') : '<div class="moskvenok-empty">История покупок пока не вернулась из МЭШ.</div>'}
              </div>
            </div>
            <div class="moskvenok-note">QR-код для прохода доступен в карточке выше. Историю проходов транспортный API МЭШ в этом профиле не предоставляет.</div>
          </div>`;

    return `<div class="page">
      <div class="profile-hero">
        ${heroAvatarMarkup()}
        <div class="profile-hero-text">
          <div class="eyebrow">Профиль ученика</div>
          <h1>${esc(profileName())}</h1>
          <p>${[className() && `${className()} класс`, schoolName()].filter(Boolean).map(esc).join(' · ') || 'Данные МЭШ'}</p>
        </div>
        <div class="hero-actions">
          <button class="btn primary" data-action="refresh-data" type="button">${icon('refresh', 18)} Обновить</button>
        </div>
      </div>

      <div class="profile-stats">
        <div class="profile-stat"><b>${avg == null ? '—' : fixed(avg)}</b><small>средний балл</small></div>
        <div class="profile-stat"><b>${place || '—'}</b><small>место в классе</small></div>
        <div class="profile-stat"><b>${pct(summary.percent)}</b><small>посещаемость</small></div>
        <div class="profile-stat"><b>${Number(balance) || 0}</b><small>баллов МЭШ</small></div>
      </div>

      <div class="grid two-col" style="margin-top:16px;align-items:start">
        <article class="card">
          <div class="card-header"><div><div class="card-title">Личные данные</div><div class="card-sub">Из профиля МЭШ</div></div></div>
          <div class="info-list">
            <div class="info-row"><span>Фамилия и имя</span><b>${esc(profileName())}</b></div>
            <div class="info-row"><span>Класс</span><b>${esc(className() || '—')}</b></div>
            <div class="info-row"><span>Школа</span><b>${esc(schoolName() || '—')}</b></div>
            <div class="info-row"><span>Учебный год</span><b>${esc(data.profile?.academic_year?.name || '—')}</b></div>
            <div class="info-row"><span>Номер в журнале</span><b>${esc(data.profile?.grade_book_number || '—')}</b></div>
            <div class="info-row"><span>ID профиля</span><b>${esc(data.profile?.id || '—')}</b></div>
          </div>
          <div class="section-title" style="margin-bottom:8px"><h2 style="font-size:19px">Средние по предметам</h2><button class="text-link" data-page="grades" type="button">Все →</button></div>
          <div class="subject-bars">
            ${subjects.length ? subjects.map((subject) => `<div class="subject-bar-row">
              <span>${esc(subject.subject_name)}</span>
              <div class="bar thin"><i style="width:${(subject.average / 5) * 100}%"></i></div>
              <strong>${fixed(subject.average)}</strong>
            </div>`).join('') : '<div class="inline-empty">Оценок пока нет.</div>'}
          </div>
        </article>

        <div style="display:grid;gap:14px">
          <article class="card">
            <div class="card-header"><div><div class="card-title">Игровой профиль</div><div class="card-sub">Баллы и уровень в МЭШ</div></div><button class="text-link" data-page="gifts" type="button">Игровой профиль →</button></div>
            <div class="stat-value" style="font-size:40px">${Number(balance) || 0}<small> баллов</small></div>
            <div class="stat-foot" style="margin-top:6px">Уровень <b>${data.gamification?.level || 1}</b> · потрачено <b>${data.gamification?.spent || 0}</b></div>
            <div class="bar" style="margin-top:12px"><i style="width:${data.gamification?.nextLevelXp ? Math.min(100, ((data.gamification?.points || 0) / data.gamification.nextLevelXp) * 100) : 0}%"></i></div>
            <button class="btn small" data-page="portfolio" type="button" style="margin-top:12px">${icon('portfolio', 16)} Портфолио</button>
          </article>
        </div>
      </div>
    </div>`;
  };

  const renderMoskvenok = () => {
    const meals = state.meals;
    const card = state.moskvenok;
    const mealsLoading = state.loadingExtra.meals || !meals;
    const cardLoading = state.loadingExtra.moskvenok || !card;
    const rubles = (value) => value == null
      ? '—'
      : `${Number(value).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₽`;
    const qrState = cardLoading
      ? '<div class="skeleton" style="height:170px;border-radius:20px"></div>'
      : !card?.available
        ? `<div class="moskvenok-unavailable"><span class="card-emblem">${icon('card', 24)}</span><b>Нужна QR-сессия карты</b><p>${esc(card?.error || 'Войди через QR-код МЭШ, чтобы подключить id.mos.ru.')}</p><button class="btn primary small" data-action="moskvenok-login-qr" type="button">Переподключить через QR</button></div>`
        : !card.enabled
          ? `<div class="moskvenok-unavailable"><span class="card-emblem">${icon('card', 24)}</span><b>Сервис карты не включён</b><p>Подключение добавит только «Москвёнок» и сохранит остальные сервисы аккаунта.</p><button class="btn primary small" data-action="moskvenok-enable" type="button">Подключить карту</button></div>`
          : card.processing || !card.qr
            ? `<div class="moskvenok-unavailable"><span class="card-emblem">${icon('clock', 24)}</span><b>Карта готовится</b><p>id.mos.ru ещё обрабатывает данные.</p><button class="btn small" data-action="moskvenok-refresh" type="button">Проверить ещё раз</button></div>`
            : `<div class="moskvenok-pass-content">
                <div class="moskvenok-qr-preview"><img src="${esc(card.qr)}" alt="Одноразовый QR-код карты «Москвёнок»"></div>
                <div class="moskvenok-pass-details">
                  <small>QR ДЛЯ ПРОХОДА</small>
                  <b>${esc(card.docName || 'Москвёнок')}</b>
                  <p>Покажи код на турникете или в столовой. QR обновляется и доступен только на этом устройстве.</p>
                  ${(card.fields || []).map((field) => `<div class="moskvenok-field"><span>${esc(field.label || 'Данные карты')}</span><b>${esc(field.value || '—')}</b></div>`).join('')}
                  <button class="btn primary small" data-action="moskvenok-qr" type="button">${icon('refresh', 15)} Обновить QR</button>
                </div>
              </div>`;

    return `<div class="page moskvenok-page">
      <div class="page-head">
        <div class="lead">
          <div class="eyebrow">Москвёнок</div>
          <h1>Карта и питание</h1>
          <p>Баланс школьного счёта, столовая, предзаказы и QR для прохода.</p>
        </div>
        <div class="head-actions"><button class="btn" data-action="meals-refresh" type="button">${icon('refresh', 17)} Обновить данные</button></div>
      </div>

      <div class="moskvenok-overview">
        <article class="moskvenok-balance-card">
          <div class="moskvenok-balance-card-head"><span class="moskvenok-card-icon">${icon('card', 22)}</span><span class="eyebrow">Счёт питания</span></div>
          <div class="moskvenok-balance-amount">${mealsLoading ? '…' : meals?.available ? rubles(meals.balanceRub) : '—'}</div>
          <div class="moskvenok-balance-caption">${meals?.cardId ? `Лицевой счёт ${esc(meals.cardId)}` : 'Данные поступают из сервиса питания МЭШ'}</div>
          <div class="moskvenok-balance-facts">
            <div><small>Дневной лимит</small><b>${meals?.available && meals.dailyLimitRub ? rubles(meals.dailyLimitRub) : 'Не указан'}</b></div>
            <div><small>Покупок в истории</small><b>${meals?.transactions?.length || 0}</b></div>
            <div><small>Предзаказов</small><b>${meals?.preorders?.length || 0}</b></div>
          </div>
          <div class="moskvenok-balance-actions">
            <a class="btn primary small" href="https://moskvenok.mos.ru/payment/" target="_blank" rel="noopener">${icon('plus', 15)} Пополнить через MosPay</a>
            ${meals?.error ? `<span class="moskvenok-error">${esc(meals.error)}</span>` : ''}
          </div>
        </article>
        <article class="moskvenok-pass-card">
          <div class="card-header"><div><div class="card-title">Проход и карта</div><div class="card-sub">QR-код карты «Москвёнок»</div></div></div>
          ${qrState}
          <div class="moskvenok-transport-note">В исходном приложении QR используется для прохода. История поездок отдельным списком в доступном API не возвращается.</div>
        </article>
      </div>

      <div class="moskvenok-content-grid">
        <article class="card moskvenok-menu-card">
          <div class="card-header"><div><div class="card-title">Меню столовой сегодня</div><div class="card-sub">${meals?.menu?.length ? `${meals.menu.length} позиций из меню МЭШ` : 'Меню доступно, когда его публикует школа'}</div></div><span class="card-emblem">${icon('homework', 21)}</span></div>
          ${mealsLoading ? '<div class="skeleton" style="height:120px"></div>' : meals?.menu?.length ? `<div class="moskvenok-menu-list">
            ${meals.menu.slice(0, 12).map((item) => `<div class="moskvenok-menu-row">
              <span><b>${esc(item.title)}</b><small>${esc(item.category)}${item.dishes?.length ? ` · ${esc(item.dishes.slice(0, 4).join(', '))}${item.dishes.length > 4 ? '…' : ''}` : ''}</small></span>
              <strong>${item.priceRub == null ? '' : rubles(item.priceRub)}</strong>
            </div>`).join('')}
          </div>` : `<div class="moskvenok-empty-state"><span class="card-emblem">${icon('homework', 22)}</span><b>Меню пока не опубликовано</b><small>Проверь позже или посмотри меню в приложении МЭШ.</small></div>`}
        </article>
        <div class="moskvenok-history-stack">
          <article class="card">
            <div class="card-header"><div><div class="card-title">Предзаказы</div><div class="card-sub">Заказанные обеды</div></div></div>
            ${mealsLoading ? '<div class="skeleton" style="height:72px"></div>' : meals?.preorders?.length ? meals.preorders.slice(0, 6).map((item) => `<div class="moskvenok-menu-row">
              <span><b>${esc(item.title)}</b><small>${esc(item.date ? humanDateFull(item.date) : '')} · ${esc(item.statusLabel)}</small></span><strong>${rubles(item.amountRub)}</strong>
            </div>`).join('') : '<div class="moskvenok-empty-state"><small>Активных предзаказов нет.</small></div>'}
          </article>
          <article class="card">
            <div class="card-header"><div><div class="card-title">История покупок</div><div class="card-sub">Операции школьного питания</div></div></div>
            ${mealsLoading ? '<div class="skeleton" style="height:72px"></div>' : meals?.transactions?.length ? meals.transactions.slice(0, 8).map((item) => `<div class="moskvenok-menu-row">
              <span><b>${esc(item.title)}</b><small>${esc(item.date ? humanDateFull(item.date) : '')}${item.isPreferential ? ' · льготное питание' : ''}</small></span>
              <strong class="${item.isPreferential ? 'free' : ''}">${item.isPreferential ? 'Льгота' : `−${rubles(item.amountRub)}`}</strong>
            </div>`).join('') : '<div class="moskvenok-empty-state"><small>Операций пока нет.</small></div>'}
          </article>
        </div>
      </div>
    </div>`;
  };

  /* -------------------------------- settings ----------------------------- */

  const openReminderSettings = () => {
    const settings = state.settings;
    const supported = 'Notification' in window;
    const permission = supported ? Notification.permission : 'unsupported';
    openModal({
      title: 'Напоминания о контрольных',
      subtitle: 'Показываются в «Домашних заданиях» и в системных уведомлениях',
      body: `
        <div class="reminder-settings">
          <div class="setting-row">
            <div><b>Напоминать о контрольных</b><small>Плашка в ДЗ, метка у предмета и системное уведомление</small></div>
            <button class="switch ${settings.testReminders ? 'on' : ''}" data-action="toggle-reminders" type="button" aria-label="Напоминания о контрольных"></button>
          </div>
          <div class="reminder-days">
            <div class="card-sub" style="margin-bottom:8px">За сколько дней предупреждать</div>
            <div class="segmented" style="display:inline-flex">
              ${[3, 7, 14].map((days) => `<button class="${Number(settings.reminderDays) === days ? 'active' : ''}" data-action="reminder-days" data-days="${days}" type="button">${days} ${plural(days, 'день', 'дня', 'дней')}</button>`).join('')}
            </div>
          </div>
          <div class="card soft">
            <div class="card-sub" style="margin-bottom:6px">Источники</div>
            <p style="font-size:14px;color:var(--muted);margin:0">Контрольные и проверочные из раздела «Контрольные», уроки с пометкой контрольной из расписания и приближающиеся дедлайны ЦДЗ в домашних заданиях.</p>
          </div>
          <div class="setting-row">
            <div><b>Системные уведомления</b><small>${permission === 'granted' ? 'Разрешены — приложение сможет напомнить, даже когда окно свёрнуто' : permission === 'denied' ? 'Запрещены в настройках системы или браузера' : supported ? 'Ещё не запрошены' : 'Не поддерживаются на этом устройстве'}</small></div>
            <button class="btn small" data-action="request-notifications" type="button" ${permission === 'denied' ? 'disabled' : ''}>${icon('bell', 15)} ${permission === 'granted' ? 'Проверить' : 'Разрешить'}</button>
          </div>
        </div>`,
      footer: `<button class="btn primary" data-action="modal-close" type="button">Готово</button>`,
    });
  };

  /* ------------------------------ CDZ solver ------------------------------- */

  const CDZ_ANSWER_LABELS = {
    'answer/single': 'Один вариант',
    'answer/multiple': 'Несколько вариантов',
    'answer/string': 'Краткий ответ',
    'answer/string/multiple': 'Несколько ответов',
    'answer/free': 'Развёрнутый ответ',
    'answer/number': 'Число',
    'answer/number/interval': 'Числовой интервал',
    'answer/order': 'Порядок',
    'answer/groups': 'Группы',
    'answer/match': 'Сопоставление',
    'answer/table': 'Таблица',
    'answer/grid': 'Сетка',
    'answer/order/multiple': 'Цепочки',
  };

  const cdzAnswerTypeLabel = (type) => CDZ_ANSWER_LABELS[String(type || '')] || 'Задание';

  const cdzTaskKind = (type) => {
    const value = String(type || '');
    if (value === 'answer/single' || value === 'answer/multiple') return 'choice';
    if (['answer/string', 'answer/string/multiple', 'answer/free', 'answer/number', 'answer/number/interval'].includes(value)) return 'text';
    if (value === 'answer/order') return 'order';
    if (value === 'answer/groups') return 'groups';
    return 'unsupported';
  };

  const cdzUuid = () => {
    try {
      if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    } catch { /* ignore */ }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
      const rnd = Math.random() * 16 | 0;
      const val = ch === 'x' ? rnd : (rnd & 0x3 | 0x8);
      return val.toString(16);
    });
  };

  const cdzImageUrl = (url) => `/api/cdz/image?url=${encodeURIComponent(url)}`;

  const cdzMeshButtons = (cdz, size = 16) => {
    if (!cdz) return '';
    if (cdz.source === 'homework') {
      return `<button class="btn" data-action="hw-launch" data-id="${esc(cdz.id)}" data-material="${esc(cdz.materialId || '')}" type="button">${icon('external', size)} Открыть в МЭШ</button>`;
    }
    return `<button class="btn" data-action="launch-work" data-work="${esc(cdz.id)}" type="button">${icon('external', size)} Открыть в МЭШ</button>`;
  };

  const cdzAiButton = (cdz) => {
    if (!cdz) return '';
    if (cdz.source === 'homework') {
      return `<button class="btn" data-action="hw-cdz" data-id="${esc(cdz.id)}" data-material="${esc(cdz.materialId || '')}" type="button">${icon('copy', 15)} Вопросы для ИИ</button>`;
    }
    return `<button class="btn" data-action="cdz-export" data-work="${esc(cdz.id)}" type="button">${icon('copy', 15)} Вопросы для ИИ</button>`;
  };

  const cdzSelectedIds = (task) => {
    const answer = state.cdz?.answers?.[task.id];
    if (!answer) return [];
    if (Array.isArray(answer.ids)) return answer.ids.map(String);
    if (answer.id != null) return [String(answer.id)];
    return [];
  };

  const cdzGroupSelected = (task, groupId) => {
    const answer = state.cdz?.answers?.[task.id];
    const groups = Array.isArray(answer?.groups) ? answer.groups : [];
    const found = groups.find((group) => String(group.group_id || '') === String(groupId || ''));
    return Array.isArray(found?.options_ids) ? found.options_ids.map(String) : [];
  };

  const cdzOrderIds = (task) => {
    const answer = state.cdz?.answers?.[task.id];
    const options = (task.options || []).map((option) => String(option.id));
    if (answer && Array.isArray(answer.ids_order)) {
      const order = answer.ids_order.map(String).filter((id) => options.includes(id));
      const rest = options.filter((id) => !order.includes(id));
      return [...order, ...rest];
    }
    return options;
  };

  const cdzTextValue = (task) => {
    const answer = state.cdz?.answers?.[task.id];
    if (!answer) return '';
    if (typeof answer.string === 'string') return answer.string;
    if (Array.isArray(answer.answers) && answer.answers[0]?.strings?.[0]) return String(answer.answers[0].strings[0]);
    if (Array.isArray(answer.number)) return answer.number.length ? String(answer.number[0]) : '';
    if (typeof answer.number === 'string') return answer.number;
    return '';
  };

  const cdzOptionMarkup = (task, option, selected) => {
    const images = (option.images || []).map((url) => `<img class="cdz-option-image" src="${cdzImageUrl(url)}" alt="" loading="lazy" />`).join('');
    const links = (option.links || []).map((link) => `<span class="cdz-option-link">${icon('link', 12)} ${esc(link)}</span>`).join('');
    return `<button class="cdz-option ${selected ? 'selected' : ''}" data-action="cdz-option" data-task="${esc(task.id)}" data-option="${esc(option.id)}" type="button" aria-pressed="${selected}">
      <span class="cdz-option-mark">${esc(option.option || '•')}</span>
      <span class="cdz-option-content">
        ${option.text ? `<span class="cdz-option-text">${esc(option.text)}</span>` : ''}
        ${images ? `<span class="cdz-option-images">${images}</span>` : ''}
        ${links ? `<span class="cdz-option-links">${links}</span>` : ''}
      </span>
      <span class="cdz-option-check" aria-hidden="true">${selected ? icon('check', 16) : ''}</span>
    </button>`;
  };

  const cdzAnswerAreaMarkup = (task) => {
    const kind = cdzTaskKind(task.type);
    const options = task.options || [];
    if (kind === 'choice') {
      const selected = cdzSelectedIds(task);
      return `<div class="cdz-options" data-cdz-kind="choice" data-multiple="${task.type === 'answer/multiple' ? '1' : '0'}">
        <div class="card-sub" style="margin-bottom:2px">${task.type === 'answer/multiple' ? 'Выбери один или несколько вариантов' : 'Выбери один вариант'}</div>
        ${options.length ? options.map((option) => cdzOptionMarkup(task, option, selected.includes(String(option.id)))).join('') : '<div class="inline-empty">Варианты ответа не пришли из МЭШ. Открой задание в МЭШ.</div>'}
      </div>`;
    }
    if (kind === 'text') {
      const value = cdzTextValue(task);
      if (task.type === 'answer/free') {
        return `<div class="cdz-text-answer">
          <div class="card-sub" style="margin-bottom:2px">Развёрнутый ответ</div>
          <textarea class="input cdz-text-input" data-cdz-input="text" rows="5" placeholder="Напиши ответ…" spellcheck="false">${esc(value)}</textarea>
        </div>`;
      }
      const placeholder = task.type === 'answer/number'
        ? 'Например: 42 или 3,5'
        : task.type === 'answer/number/interval'
          ? 'Например: [1; 5) или (-∞; 0]'
          : task.type === 'answer/string/multiple'
            ? 'Введи один из верных вариантов'
            : 'Введи слово или фразу';
      const label = task.type === 'answer/number'
        ? 'Числовой ответ'
        : task.type === 'answer/number/interval'
          ? 'Числовой интервал'
          : 'Краткий ответ';
      return `<div class="cdz-text-answer">
        <div class="card-sub" style="margin-bottom:2px">${esc(label)}</div>
        <input class="input cdz-text-input" data-cdz-input="text" type="text" inputmode="${task.type === 'answer/number' ? 'decimal' : 'text'}" autocomplete="off" placeholder="${esc(placeholder)}" value="${esc(value)}" />
      </div>`;
    }
    if (kind === 'order') {
      const order = cdzOrderIds(task);
      const byId = new Map(options.map((option) => [String(option.id), option]));
      return `<div class="cdz-order-wrap">
        <div class="card-sub" style="margin-bottom:2px">Расставь по порядку — стрелками ↑ ↓</div>
        <div class="cdz-order-list" data-task="${esc(task.id)}">
          ${order.map((id, index) => {
            const option = byId.get(id);
            return `<div class="cdz-order-item" data-option="${esc(id)}">
              <span class="cdz-order-pos">${index + 1}</span>
              <span class="cdz-order-text">${esc(option?.text || id)}</span>
              <span class="cdz-order-controls">
                <button class="icon-btn small" data-action="cdz-order-move" data-task="${esc(task.id)}" data-dir="-1" type="button" ${index === 0 ? 'disabled' : ''} aria-label="Выше">${icon('arrowUp', 16)}</button>
                <button class="icon-btn small" data-action="cdz-order-move" data-task="${esc(task.id)}" data-dir="1" type="button" ${index === order.length - 1 ? 'disabled' : ''} aria-label="Ниже">${icon('arrowDown', 16)}</button>
              </span>
            </div>`;
          }).join('')}
        </div>
      </div>`;
    }
    if (kind === 'groups') {
      const isGroupOption = (option) => Boolean(option.isGroup || option.type === 'option_type/group');
      const headers = options.filter(isGroupOption);
      const items = options.filter((option) => !isGroupOption(option));
      const groups = headers.length
        ? headers.map((header) => ({ id: String(header.id), label: header.text || 'Группа' }))
        : [{ id: '', label: '' }];
      const assigned = new Set();
      const sections = groups.map((group, groupIndex) => {
        const groupItems = items.filter((option) => {
          const match = headers.length ? String(option.groupId || '') === group.id : true;
          if (match) assigned.add(String(option.id));
          return match;
        });
        return { ...group, items: groupItems, groupIndex };
      });
      const leftovers = items.filter((option) => !assigned.has(String(option.id)));
      if (leftovers.length && sections.length) sections[0].items.push(...leftovers);
      return `<div class="cdz-groups">
        <div class="card-sub" style="margin-bottom:2px">Распредели варианты по группам</div>
        ${sections.map((group) => {
          const chosen = cdzGroupSelected(task, group.id);
          return `<div class="cdz-group" data-cdz-group="${esc(group.id)}">
            ${group.label ? `<div class="cdz-group-head">${esc(group.label)}</div>` : ''}
            ${group.items.length
              ? group.items.map((option) => cdzOptionMarkup(task, option, chosen.includes(String(option.id)))).join('')
              : '<div class="inline-empty">В этой группе нет вариантов</div>'}
          </div>`;
        }).join('')}
      </div>`;
    }
    return `<div class="empty cdz-unsupported">
      <div class="empty-icon">${icon('info', 26)}</div>
      <b>Этот тип задания удобнее решить в МЭШ</b>
      <p>${esc(cdzAnswerTypeLabel(task.type))} пока не поддерживается встроенным решателем. Вопросы можно скопировать для ИИ, а ответ отправить в МЭШ.</p>
      <div class="cdz-unsupported-actions">${cdzMeshButtons(state.cdz, 15)}${cdzAiButton(state.cdz)}</div>
    </div>`;
  };

  const cdzTaskStatus = (task) => {
    const cdz = state.cdz;
    if (!cdz) return 'empty';
    if (cdz.saved[task.id] === 'saved') return 'saved';
    if (cdz.saved[task.id] === 'error') return 'error';
    if (cdz.answers[task.id]) return 'ready';
    return 'empty';
  };

  const cdzNavChipClass = (task, index) => {
    const cdz = state.cdz;
    const current = cdz && index === cdz.index;
    return `cdz-nav-chip ${current ? 'current' : ''} ${cdzTaskStatus(task) === 'empty' ? '' : 'answered'} ${cdzTaskStatus(task) === 'saved' ? 'saved' : ''} ${cdzTaskStatus(task) === 'error' ? 'error' : ''}`;
  };

  const cdzResultFacts = (value) => {
    const facts = [];
    const seen = new Set();
    const wanted = [
      ['mark', 'Оценка'], ['score', 'Баллы'], ['points', 'Баллы'], ['max_score', 'Максимум'],
      ['max_points', 'Максимум'], ['percent', 'Процент'], ['completed_at', 'Завершено'], ['status', 'Статус'],
    ];
    const walk = (node, depth) => {
      if (!node || typeof node !== 'object' || depth > 5) return;
      if (Array.isArray(node)) { node.slice(0, 8).forEach((item) => walk(item, depth + 1)); return; }
      for (const [key, label] of wanted) {
        const val = node[key];
        if ((typeof val === 'string' || typeof val === 'number') && String(val).trim() && !seen.has(label)) {
          seen.add(label);
          facts.push({ label, value: String(val) });
        }
      }
      for (const child of Object.values(node)) walk(child, depth + 1);
    };
    walk(value, 0);
    return facts;
  };

  const cdzResultViewMarkup = () => {
    const cdz = state.cdz;
    const facts = cdzResultFacts(cdz.result);
    return `<div class="page cdz-solver-page">
      <div class="page-head">
        <div class="lead">
          <div class="eyebrow">ЦДЗ · решение в приложении</div>
          <h1>Задание завершено</h1>
          <p>${esc(cdz.title || 'ЦДЗ')} · ответов отправлено: ${cdz.tasks.filter((task) => cdz.saved[task.id] === 'saved').length} из ${cdz.tasks.length}</p>
        </div>
        <div class="head-actions">
          <button class="btn" data-action="cdz-exit" type="button">${icon('home', 16)} К заданиям</button>
        </div>
      </div>
      ${facts.length ? `<div class="cdz-result-facts">${facts.map((fact) => `<div class="cdz-result-fact"><small>${esc(fact.label)}</small><b>${esc(fact.value)}</b></div>`).join('')}</div>` : ''}
      <article class="card cdz-result-card">
        <div class="empty-icon">${icon('check', 30)}</div>
        <b>Попытка отправлена в МЭШ</b>
        <p>${cdz.result ? 'Результат ниже. Если оценка ещё не появилась — МЭШ подтянет её после проверки, загляни в раздел «Оценки» или «Домашние задания».' : 'МЭШ не вернул результат сразу — он появится в задании после проверки.'}</p>
        ${cdz.result ? `<details class="cdz-result-json"><summary>Показать ответ сервера</summary><pre>${esc(JSON.stringify(cdz.result, null, 2))}</pre></details>` : ''}
        <div class="cdz-result-actions">
          <button class="btn primary" data-action="refresh-data" type="button">${icon('refresh', 16)} Обновить данные</button>
          <button class="btn" data-action="cdz-exit" type="button">К списку заданий</button>
        </div>
      </article>
    </div>`;
  };

  const renderCdzSolver = () => {
    const cdz = state.cdz;
    if (!cdz) {
      return `<div class="page cdz-solver-page"><div class="empty" style="margin-top:40px">
        <div class="empty-icon">${icon('sparkles', 30)}</div>
        <b>Нет активного задания ЦДЗ</b>
        <p>Открой цифровое задание в «Домашних заданиях» и нажми «Решить здесь».</p>
        <button class="btn primary" data-action="go-homework" type="button">К домашним заданиям</button>
      </div></div>`;
    }
    const head = (subtitle) => `<div class="page-head">
      <div class="lead">
        <button class="btn small ghost cdz-back" data-action="cdz-exit" type="button">${icon('left', 16)} Назад</button>
        <div class="eyebrow">ЦДЗ · решение в приложении</div>
        <h1>${esc(cdz.title || 'Задание ЦДЗ')}</h1>
        <p>${esc(subtitle)}</p>
      </div>
      <div class="head-actions">${cdzMeshButtons(cdz, 16)}${cdzAiButton(cdz)}</div>
    </div>`;

    if (cdz.loading) {
      return `<div class="page cdz-solver-page">${head('Загружаю вопросы и начинаю попытку…')}
        <article class="card cdz-solver-loading"><span class="spinner"></span><b>Открываю задание в МЭШ</b><div class="card-sub">Обычно занимает пару секунд</div></article>
      </div>`;
    }
    if (cdz.error) {
      return `<div class="page cdz-solver-page">${head('Не удалось открыть задание')}
        <article class="card cdz-solver-error">
          <div class="empty-icon">${icon('info', 28)}</div>
          <b>Встроенный решатель не смог начать задание</b>
          <p>${esc(cdz.error)}</p>
          <div class="cdz-result-actions">
            <button class="btn primary" data-action="cdz-retry" type="button">${icon('refresh', 16)} Попробовать снова</button>
            ${cdzMeshButtons(cdz, 16)}
          </div>
          <div class="card-sub">Если МЭШ просит свежую сессию — войди через QR-код в профиле и повтори. Задание всегда можно открыть в МЭШ.</div>
        </article>
      </div>`;
    }
    const tasks = cdz.tasks || [];
    if (!tasks.length) {
      return `<div class="page cdz-solver-page">${head('В задании не нашлось вопросов')}
        <article class="card cdz-solver-error"><div class="empty-icon">${icon('info', 28)}</div>
        <b>МЭШ не вернул список вопросов</b><p>Попробуй открыть задание в МЭШ или скопировать вопросы для ИИ.</p>
        <div class="cdz-result-actions">${cdzMeshButtons(cdz, 16)}${cdzAiButton(cdz)}</div></article>
      </div>`;
    }
    if (cdz.status === 'done') return cdzResultViewMarkup();

    const index = Math.min(tasks.length - 1, Math.max(0, Number(cdz.index) || 0));
    const task = tasks[index];
    const answered = tasks.filter((item) => cdz.answers[item.id]).length;
    const saved = tasks.filter((item) => cdz.saved[item.id] === 'saved').length;
    const currentStatus = cdzTaskStatus(task);
    const statusLabel = currentStatus === 'saved' ? 'Сохранено' : currentStatus === 'saving' ? 'Сохраняю…' : currentStatus === 'error' ? 'Ошибка сохранения' : currentStatus === 'ready' ? 'Ответ готов' : 'Без ответа';
    const images = (task.images || []).map((url) => `<a class="cdz-image-link" href="${cdzImageUrl(url)}" target="_blank" rel="noopener"><img src="${cdzImageUrl(url)}" alt="Изображение к заданию ${esc(task.number)}" loading="lazy" /></a>`).join('');
    const links = (task.links || []).map((link) => `<a class="cdz-inline-link" href="${esc(safeUrl(link))}" target="_blank" rel="noopener">${icon('link', 12)} ${esc(link)}</a>`).join('');
    const kind = cdzTaskKind(task.type);

    return `<div class="page cdz-solver-page">
      ${head(`Отвечено ${answered} из ${tasks.length} · сохранено в МЭШ ${saved}`)}
      <div class="cdz-solver-layout">
        <aside class="card cdz-solver-nav">
          <div class="cdz-nav-head"><div class="card-title">Задания</div><span class="pill">${tasks.length}</span></div>
          <div class="cdz-nav-chips">
            ${tasks.map((item, idx) => `<button class="${cdzNavChipClass(item, idx)}" data-action="cdz-task" data-index="${idx}" type="button" title="${esc(cdzAnswerTypeLabel(item.type))}">${esc(item.number || idx + 1)}</button>`).join('')}
          </div>
          <div class="cdz-progress"><div class="cdz-progress-bar"><i id="cdzProgressBar" style="width:${tasks.length ? Math.round((answered / tasks.length) * 100) : 0}%"></i></div>
          <div class="card-sub" id="cdzProgressText">Отвечено ${answered} из ${tasks.length} · сохранено ${saved}</div></div>
          <div class="cdz-solver-note">${icon('info', 14)} Ответы уходят в МЭШ только по кнопке «Сохранить» или при завершении задания.</div>
          <button class="btn primary cdz-finish-btn" data-action="cdz-finish-ask" type="button" ${cdz.finishing ? 'disabled' : ''}>${icon('check', 16)} ${cdz.finishing ? 'Завершаю…' : 'Завершить задание'}</button>
        </aside>
        <section class="card cdz-task-card" id="cdzTaskCard" data-task="${esc(task.id)}">
          <div class="cdz-task-head">
            <div class="cdz-task-title"><span class="cdz-task-number">${esc(task.number || index + 1)}</span><div><b>Задание ${esc(task.number || index + 1)} из ${tasks.length}</b><small>${esc(cdzAnswerTypeLabel(task.type))}</small></div></div>
            <span class="pill cdz-status-pill ${currentStatus === 'saved' ? 'good' : currentStatus === 'error' ? 'danger' : currentStatus === 'ready' ? 'accent' : ''}" id="cdzStatusPill">${esc(statusLabel)}</span>
          </div>
          ${task.question ? `<div class="cdz-task-question">${esc(task.question)}</div>` : ''}
          ${images ? `<div class="cdz-images">${images}</div>` : ''}
          ${links ? `<div class="cdz-links-inline">${links}</div>` : ''}
          <div class="cdz-answer-area">${cdzAnswerAreaMarkup(task)}</div>
          <div class="cdz-task-foot">
            <div class="cdz-task-nav">
              <button class="btn small" id="cdzPrevBtn" data-action="cdz-task-step" data-delta="-1" type="button" ${index <= 0 ? 'disabled' : ''}>${icon('left', 16)} Назад</button>
              <button class="btn small" id="cdzNextBtn" data-action="cdz-task-step" data-delta="1" type="button" ${index >= tasks.length - 1 ? 'disabled' : ''}>Дальше ${icon('right', 16)}</button>
            </div>
            ${kind === 'unsupported' ? '' : `<div class="cdz-save-row">
              <span class="cdz-save-state" id="cdzSaveState" data-state="${currentStatus}">${currentStatus === 'saved' ? 'Ответ сохранён в МЭШ' : currentStatus === 'ready' ? 'Ответ готов — нажми «Сохранить»' : 'Ответ пока не выбран'}</span>
              <button class="btn primary" id="cdzSaveBtn" data-action="cdz-save" type="button">${icon('check', 16)} Сохранить ответ</button>
            </div>`}
          </div>
        </section>
      </div>
    </div>`;
  };

  const refreshCdzNav = () => {
    const cdz = state.cdz;
    if (!cdz || state.page !== 'cdz') return;
    const tasks = cdz.tasks || [];
    const current = tasks[cdz.index];
    const answered = tasks.filter((item) => cdz.answers[item.id]).length;
    const saved = tasks.filter((item) => cdz.saved[item.id] === 'saved').length;
    const progress = $('#cdzProgressText');
    if (progress) progress.textContent = `Отвечено ${answered} из ${tasks.length} · сохранено ${saved}`;
    const bar = $('#cdzProgressBar');
    if (bar) bar.style.width = `${tasks.length ? Math.round((answered / tasks.length) * 100) : 0}%`;
    $$('.cdz-nav-chip').forEach((chip) => {
      const index = Number(chip.dataset.index);
      const task = tasks[index];
      if (!task) return;
      const status = cdzTaskStatus(task);
      chip.classList.toggle('current', index === cdz.index);
      chip.classList.toggle('answered', status !== 'empty');
      chip.classList.toggle('saved', status === 'saved');
      chip.classList.toggle('error', status === 'error');
    });
    const statusPill = $('#cdzStatusPill');
    if (statusPill && current) {
      const status = cdzTaskStatus(current);
      statusPill.textContent = status === 'saved' ? 'Сохранено' : status === 'saving' ? 'Сохраняю…' : status === 'error' ? 'Ошибка сохранения' : status === 'ready' ? 'Ответ готов' : 'Без ответа';
      statusPill.className = `pill cdz-status-pill ${status === 'saved' ? 'good' : status === 'error' ? 'danger' : status === 'ready' ? 'accent' : ''}`;
    }
    const saveState = $('#cdzSaveState');
    if (saveState && current) {
      const status = cdzTaskStatus(current);
      saveState.textContent = status === 'saved' ? 'Ответ сохранён в МЭШ' : status === 'saving' ? 'Сохраняю…' : status === 'error' ? 'Не удалось сохранить — попробуй ещё раз' : status === 'ready' ? 'Ответ готов — нажми «Сохранить»' : 'Ответ пока не выбран';
      saveState.dataset.state = status;
    }
    const saveBtn = $('#cdzSaveBtn');
    if (saveBtn && current) {
      saveBtn.disabled = cdz.finishing || cdzTaskStatus(current) === 'saving';
      saveBtn.classList.toggle('is-loading', cdzTaskStatus(current) === 'saving');
    }
    const prev = $('#cdzPrevBtn');
    const next = $('#cdzNextBtn');
    if (prev) prev.disabled = cdz.index <= 0;
    if (next) next.disabled = cdz.index >= tasks.length - 1;
  };

  const startCdzSolve = async (source, id, materialId = '') => {
    if (state.cdz?.loading) return;
    closeModal();
    closeSearch();
    $('#sidebar')?.classList.remove('open');
    state.cdz = {
      loading: true, title: 'Задание ЦДЗ', source, id, materialId, tasks: [],
      answers: {}, saved: {}, index: 0, status: 'solving', result: null, error: '', challenge: '', attemptId: 0, pageUrl: '', finishing: false,
    };
    state.page = 'cdz';
    state.error = '';
    renderPage();
    window.scrollTo({ top: 0, behavior: 'auto' });
    try {
      const started = await api('/api/cdz/start', { method: 'POST', body: { source, id, materialId: materialId || '' } });
      if (state.page !== 'cdz' || !state.cdz) return;
      Object.assign(state.cdz, {
        loading: false,
        title: started.title || 'Задание ЦДЗ',
        challenge: started.challenge || '',
        attemptId: started.attemptId || 0,
        pageUrl: started.pageUrl || '',
        tasks: Array.isArray(started.tasks) ? started.tasks : [],
        startedAt: started.startedAt || '',
        error: '',
      });
    } catch (error) {
      if (state.page !== 'cdz' || !state.cdz) return;
      state.cdz.loading = false;
      state.cdz.error = error.message || 'Не удалось открыть задание';
    }
    if (state.page === 'cdz') renderPage();
  };

  const cdzSyncTask = (taskId) => {
    const cdz = state.cdz;
    if (!cdz) return null;
    const task = (cdz.tasks || []).find((item) => String(item.id) === String(taskId));
    if (!task) return null;
    const card = $('#cdzTaskCard');
    if (!card) return cdz.answers[task.id] || null;
    const kind = cdzTaskKind(task.type);
    let answer = null;
    if (kind === 'choice') {
      const ids = $$('.cdz-option.selected', card).map((el) => el.dataset.option).filter(Boolean);
      if (ids.length) {
        answer = task.type === 'answer/single'
          ? { '@answer_type': task.type, id: ids[0] }
          : { '@answer_type': task.type, ids };
      }
    } else if (kind === 'text') {
      const input = $('[data-cdz-input]', card);
      const raw = input ? input.value.trim() : '';
      if (raw) {
        if (task.type === 'answer/number') {
          const parsed = Number(raw.replace(',', '.').replace(/\s+/g, ''));
          if (Number.isFinite(parsed)) answer = { '@answer_type': task.type, number: [parsed] };
        } else if (task.type === 'answer/number/interval') {
          answer = { '@answer_type': task.type, number: raw };
        } else if (task.type === 'answer/free') {
          answer = { '@answer_type': task.type, string: raw, files: [] };
        } else if (task.type === 'answer/string/multiple') {
          const previous = cdz.answers[task.id]?.answers?.[0]?.id;
          answer = { '@answer_type': task.type, answers: [{ id: previous || cdzUuid(), strings: [raw], num: 0, group: 0 }], case_sensitive: false, with_order: false };
        } else {
          answer = { '@answer_type': task.type, string: raw };
        }
      }
    } else if (kind === 'order') {
      const ids = $$('.cdz-order-item', card).map((el) => el.dataset.option).filter(Boolean);
      if (ids.length) answer = { '@answer_type': task.type, ids_order: ids };
    } else if (kind === 'groups') {
      const groups = [];
      $$('[data-cdz-group]', card).forEach((groupEl) => {
        const ids = $$('.cdz-option.selected', groupEl).map((el) => el.dataset.option).filter(Boolean);
        if (ids.length) groups.push({ group_id: groupEl.dataset.cdzGroup || '', options_ids: ids });
      });
      if (groups.length) answer = { '@answer_type': task.type, groups };
    }
    const previous = cdz.answers[task.id] ? JSON.stringify(cdz.answers[task.id]) : '';
    const next = answer ? JSON.stringify(answer) : '';
    if (next) cdz.answers[task.id] = answer;
    else delete cdz.answers[task.id];
    if (previous !== next && cdz.saved[task.id] && cdz.saved[task.id] !== 'saving') delete cdz.saved[task.id];
    return answer;
  };

  const cdzToggleOption = (element) => {
    const cdz = state.cdz;
    if (!cdz) return;
    const card = $('#cdzTaskCard');
    const task = cdz.tasks.find((item) => String(item.id) === String(element.dataset.task));
    if (!card || !task) return;
    const kind = cdzTaskKind(task.type);
    const wasSelected = element.classList.contains('selected');
    if (kind === 'groups') {
      const groupEl = element.closest('[data-cdz-group]') || card;
      element.classList.toggle('selected', !wasSelected);
      element.setAttribute('aria-pressed', String(!wasSelected));
      const check = $('.cdz-option-check', element);
      if (check) check.innerHTML = !wasSelected ? icon('check', 16) : '';
      // A group behaves like a single-choice question unless several options were pre-selected.
      if (!wasSelected) {
        $$('.cdz-option.selected', groupEl).forEach((other) => {
          if (other === element) return;
          other.classList.remove('selected');
          other.setAttribute('aria-pressed', 'false');
          const otherCheck = $('.cdz-option-check', other);
          if (otherCheck) otherCheck.innerHTML = '';
        });
      }
    } else if (task.type === 'answer/single') {
      $$('.cdz-option', card).forEach((other) => {
        other.classList.remove('selected');
        other.setAttribute('aria-pressed', 'false');
        const otherCheck = $('.cdz-option-check', other);
        if (otherCheck) otherCheck.innerHTML = '';
      });
      element.classList.add('selected');
      element.setAttribute('aria-pressed', 'true');
      const check = $('.cdz-option-check', element);
      if (check) check.innerHTML = icon('check', 16);
    } else {
      const on = !wasSelected;
      element.classList.toggle('selected', on);
      element.setAttribute('aria-pressed', String(on));
      const check = $('.cdz-option-check', element);
      if (check) check.innerHTML = on ? icon('check', 16) : '';
    }
    cdzSyncTask(task.id);
    refreshCdzNav();
  };

  const cdzMoveOrder = (element) => {
    const cdz = state.cdz;
    if (!cdz) return;
    const item = element.closest('.cdz-order-item');
    if (!item) return;
    const dir = Number(element.dataset.dir || 0);
    const sibling = dir < 0 ? item.previousElementSibling : item.nextElementSibling;
    if (!sibling) return;
    if (dir < 0) item.parentNode.insertBefore(item, sibling);
    else item.parentNode.insertBefore(sibling, item);
    cdzSyncTask(element.dataset.task);
    renderPage();
  };

  const cdzSaveTask = async (taskId, options = {}) => {
    const cdz = state.cdz;
    if (!cdz) return false;
    const task = (cdz.tasks || []).find((item) => String(item.id) === String(taskId));
    if (!task) return false;
    const answer = cdzSyncTask(task.id);
    if (!answer) {
      if (!options.silent) toast(task.type === 'answer/number' ? 'Введи число — ответ пока не распознан' : 'Сначала выбери или введи ответ');
      return false;
    }
    cdz.saved[task.id] = 'saving';
    refreshCdzNav();
    try {
      await api('/api/cdz/answer', {
        method: 'POST',
        body: { challenge: cdz.challenge, attemptId: cdz.attemptId, taskId: task.id, answer, pageUrl: cdz.pageUrl },
      });
      cdz.saved[task.id] = 'saved';
      if (!options.silent) toast(`Ответ на задание ${task.number} сохранён в МЭШ`);
      refreshCdzNav();
      return true;
    } catch (error) {
      cdz.saved[task.id] = 'error';
      if (!options.silent) toast(`Не удалось сохранить ответ ${task.number}: ${error.message}`);
      refreshCdzNav();
      return false;
    }
  };

  const cdzSaveCurrent = () => {
    const cdz = state.cdz;
    const task = cdz?.tasks?.[cdz.index];
    if (!cdz || !task) return;
    cdzSaveTask(task.id);
  };

  const cdzSwitchTask = (index) => {
    const cdz = state.cdz;
    if (!cdz) return;
    const current = cdz.tasks[cdz.index];
    if (current) cdzSyncTask(current.id);
    cdz.index = Math.min(cdz.tasks.length - 1, Math.max(0, Number(index) || 0));
    renderPage();
    const card = $('#cdzTaskCard');
    if (card && typeof card.scrollIntoView === 'function' && window.innerWidth < 900) {
      try { card.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch { /* ignore */ }
    }
  };

  const openCdzFinishConfirm = () => {
    const cdz = state.cdz;
    if (!cdz) return;
    const current = cdz.tasks[cdz.index];
    if (current) cdzSyncTask(current.id);
    const unanswered = cdz.tasks.filter((task) => !cdz.answers[task.id]);
    const unsaved = cdz.tasks.filter((task) => cdz.answers[task.id] && cdz.saved[task.id] !== 'saved');
    openModal({
      title: 'Завершить задание ЦДЗ?',
      subtitle: `${cdz.title || 'ЦДЗ'} · вопросов: ${cdz.tasks.length}`,
      body: `
        <div class="cdz-finish-summary">
          <div><small>С ответом</small><b>${cdz.tasks.length - unanswered.length}</b></div>
          <div><small>Уже сохранено</small><b>${cdz.tasks.filter((task) => cdz.saved[task.id] === 'saved').length}</b></div>
          <div><small>Без ответа</small><b>${unanswered.length}</b></div>
        </div>
        <p style="font-size:15px;color:var(--muted);margin:0">${unsaved.length ? `Перед завершением приложение отправит в МЭШ ещё ${unsaved.length} ${plural(unsaved.length, 'ответ', 'ответа', 'ответов')}.` : 'Все готовые ответы уже сохранены в МЭШ.'}${unanswered.length ? ` Заданий без ответа: ${unanswered.length} — они останутся пустыми.` : ''}</p>
        <div class="card soft"><div class="card-sub" style="margin:0">${icon('info', 14)} После завершения попытка закроется, а результат появится на этой странице. Изменить ответы после завершения не получится.</div></div>`,
      footer: `<button class="btn ghost" data-action="modal-close" type="button">Продолжить решение</button><button class="btn primary" data-action="cdz-finish-confirm" type="button">${icon('check', 16)} Сохранить всё и завершить</button>`,
    });
  };

  const cdzRefreshAfterFinish = () => {
    state.gifts = null;
    api('/api/data?force=1').then((data) => {
      state.data = data;
      maybeNotifyTestReminders();
      if (state.page !== 'cdz') renderPage();
    }).catch(() => null);
    ensureGifts();
  };

  const cdzFinish = async () => {
    const cdz = state.cdz;
    if (!cdz || cdz.finishing || cdz.status === 'done') return;
    closeModal();
    cdz.finishing = true;
    refreshCdzNav();
    const current = cdz.tasks[cdz.index];
    if (current) cdzSyncTask(current.id);
    let failed = 0;
    for (const task of cdz.tasks) {
      if (!cdz.answers[task.id]) continue;
      if (cdz.saved[task.id] === 'saved') continue;
      if (cdzTaskKind(task.type) === 'unsupported') continue;
      const ok = await cdzSaveTask(task.id, { silent: true });
      if (!ok) failed += 1;
    }
    try {
      const finished = await api('/api/cdz/finish', {
        method: 'POST',
        body: { challenge: cdz.challenge, attemptId: cdz.attemptId, pageUrl: cdz.pageUrl },
      });
      cdz.status = 'done';
      cdz.finishing = false;
      cdz.finishedAt = Date.now();
      cdz.result = finished?.result || null;
      toast(failed ? `Задание завершено, но ${failed} ${plural(failed, 'ответ', 'ответа', 'ответов')} не сохранилось` : 'Задание ЦДЗ завершено');
      renderPage();
      window.scrollTo({ top: 0, behavior: 'auto' });
      cdzRefreshAfterFinish();
    } catch (error) {
      cdz.finishing = false;
      refreshCdzNav();
      toast(`Не удалось завершить задание: ${error.message}`);
    }
  };

  const cdzExit = () => {
    const source = state.cdz?.source || '';
    state.cdz = null;
    navigate(source === 'work' ? 'gifts' : 'homework');
  };

  const themeCards = [
    { id: 'expressive', name: 'Expressive', note: 'Тёмная мягкая тема MESH+' },
    { id: 'light', name: 'Светлая', note: 'Дневной свет и зелень' },
    { id: 'contrast', name: 'Контраст', note: 'Максимальная чёткость' },
  ];

  const layoutCards = [
    { id: 'classic', name: 'Expressive', note: 'Текущий вид страниц' },
    { id: 'bento', name: 'Bento', note: 'Модульные карточки и более ясная иерархия' },
  ];

  const dashboardLayoutCards = [
    { id: 'classic', name: 'Стандартная', note: 'Фиксированный обзор с оценками и делами' },
    { id: 'bento', name: 'Bento', note: 'Модульная композиция главной' },
    { id: 'day-plan', name: 'План на день', note: 'Расписание и задания в главном фокусе' },
    { id: 'quiet', name: 'Спокойный обзор', note: 'Только главное, без перегруза' },
  ];

  const renderSettings = () => {
    const settings = state.settings;
    return `<div class="page">
      <div class="page-head">
        <div class="lead">
          <div class="eyebrow">Настройки</div>
          <h1>Сделай под себя</h1>
          <p>Выбери оформление страниц и настрой внешний вид. Боковое меню и разделы остаются прежними.</p>
        </div>
      </div>

      <div class="settings-grid">
        <article class="card">
          <div class="card-header"><div><div class="card-title">Тема</div><div class="card-sub">Кардинальная смена оформления</div></div></div>
          <div class="theme-cards">
            ${themeCards.map((theme) => `<button class="theme-card ${settings.theme === theme.id ? 'selected' : ''}" data-action="theme" data-theme="${theme.id}" type="button">
              <span class="theme-preview ${theme.id}"><i></i><i></i></span>
              <b>${theme.name}</b>
              <small>${theme.note}</small>
            </button>`).join('')}
          </div>
        </article>

        <article class="card">
          <div class="card-header"><div><div class="card-title">Компоновка главной</div><div class="card-sub">Фиксированные разделы — без перетаскивания карточек. Меню не меняется.</div></div></div>
          <div class="dashboard-layout-cards">
            ${dashboardLayoutCards.map((layout) => `<button class="dashboard-layout-card ${settings.dashboardLayout === layout.id ? 'selected' : ''}" data-action="dashboard-layout" data-layout="${layout.id}" type="button" aria-pressed="${settings.dashboardLayout === layout.id}">
              <span class="dashboard-layout-preview ${layout.id}" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
              <span class="dashboard-layout-copy"><b>${layout.name}</b><small>${layout.note}</small></span>
              <span class="layout-check" aria-hidden="true">${settings.dashboardLayout === layout.id ? '✓' : ''}</span>
            </button>`).join('')}
          </div>
        </article>

        <article class="card">
          <div class="card-header"><div><div class="card-title">Стиль страниц</div><div class="card-sub">Меняет оформление содержимого, не трогая меню и навигацию</div></div></div>
          <div class="layout-cards">
            ${layoutCards.map((layout) => `<button class="layout-card ${settings.layout === layout.id ? 'selected' : ''}" data-action="layout-style" data-layout="${layout.id}" type="button" aria-pressed="${settings.layout === layout.id}">
              <span class="layout-preview ${layout.id}" aria-hidden="true">
                <i class="layout-preview-side"></i>
                <i class="layout-preview-content"><b></b><b></b><b></b></i>
              </span>
              <span><b>${layout.name}</b><small>${layout.note}</small></span>
              <span class="layout-check" aria-hidden="true">${settings.layout === layout.id ? '✓' : ''}</span>
            </button>`).join('')}
          </div>
        </article>

        <article class="card">
          <div class="card-header"><div><div class="card-title">Акцент</div><div class="card-sub">Меняет кнопки, графики и подсветку по всему интерфейсу</div></div></div>
          <div class="palette">
            ${ACCENTS.map((accent) => `<button class="swatch ${settings.accent.toLowerCase() === accent.value ? 'selected' : ''}" data-action="accent" data-color="${accent.value}" type="button" style="background:${accent.value}" title="${esc(accent.name)}" aria-label="${esc(accent.name)}"></button>`).join('')}
          </div>
          <div style="display:flex;align-items:center;gap:10px;margin-top:16px">
            <label class="file-label" for="accentPicker">Свой цвет</label>
            <input id="accentPicker" type="color" value="${esc(settings.accent)}" style="width:54px;height:44px;border:0;background:none;padding:0" />
            <span class="stat-foot" style="margin:0">${esc(settings.accent)}</span>
          </div>
        </article>

        <article class="card">
          <div class="card-header"><div><div class="card-title">Атмосфера</div><div class="card-sub">Снег, анимации и обои</div></div></div>
          <div class="setting-row">
            <div><b>Снегопад</b><small>Мягкий снег на фоне интерфейса</small></div>
            <button class="switch ${settings.snow ? 'on' : ''}" data-action="toggle-snow" type="button" aria-label="Снегопад"></button>
          </div>
          ${settings.snow ? `<div class="snow-tuning">
            <label class="snow-range">
              <span>Снежинок <b id="snowCountValue">${settings.snowCount}</b></span>
              <input class="range" id="snowCountRange" type="range" min="20" max="260" step="10" value="${settings.snowCount}" />
            </label>
            <label class="snow-range">
              <span>Скорость <b id="snowSpeedValue">${fixed(settings.snowSpeed, 2)}×</b></span>
              <input class="range" id="snowSpeedRange" type="range" min="0.2" max="2" step="0.05" value="${settings.snowSpeed}" />
            </label>
          </div>` : ''}
          <div class="setting-row">
            <div><b>Анимации</b><small>Плавные переходы и появление экранов</small></div>
            <button class="switch ${settings.motion ? 'on' : ''}" data-action="toggle-motion" type="button" aria-label="Анимации"></button>
          </div>
          <div class="setting-row" style="display:grid;gap:10px">
            <div><b>Обои</b><small>Своя картинка на фоне всего клиента</small></div>
            <div class="wallpaper-preview" ${settings.wallpaper ? `style="background-image:url('${esc(settings.wallpaper)}')"` : ''}>${settings.wallpaper ? '' : 'Обои не выбраны'}</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <label class="file-label">Загрузить обои<input id="wallpaperFile" type="file" accept="image/*" /></label>
              ${settings.wallpaper ? '<button class="btn small" data-action="wallpaper-clear" type="button">Убрать</button>' : ''}
            </div>
          </div>
        </article>

        <article class="card">
          <div class="card-header"><div><div class="card-title">Liquid Glass</div><div class="card-sub">Стеклянные панели с размытием и преломлением фона</div></div></div>
          <div class="glass-mode-cards">
            ${[
              { id: 'off', name: 'Выключено', note: 'Плотные панели без размытия' },
              { id: 'soft', name: 'Мягкое', note: 'Лёгкое размытие и полупрозрачность' },
              { id: 'full', name: 'Полное', note: 'Сильное размытие, блики и преломление' },
            ].map((mode) => `<button class="glass-mode-card ${settings.glass === mode.id ? 'selected' : ''}" data-action="glass-mode" data-mode="${mode.id}" type="button" aria-pressed="${settings.glass === mode.id}">
              <span class="glass-preview glass-${mode.id}" aria-hidden="true"><i></i><i></i></span>
              <span><b>${mode.name}</b><small>${mode.note}</small></span>
              <span class="layout-check" aria-hidden="true">${settings.glass === mode.id ? '✓' : ''}</span>
            </button>`).join('')}
          </div>
          <div class="stat-foot" style="margin-top:12px">На слабых устройствах и при включённом «Уменьшении прозрачности» эффект автоматически упрощается.</div>
        </article>

        <article class="card">
          <div class="card-header"><div><div class="card-title">Напоминания о контрольных</div><div class="card-sub">Плашки в домашних заданиях и системные уведомления</div></div></div>
          <div class="setting-row">
            <div><b>Напоминать о контрольных</b><small>Плашка «Скоро контрольные» и метка у подходящих предметов</small></div>
            <button class="switch ${settings.testReminders ? 'on' : ''}" data-action="toggle-reminders" type="button" aria-label="Напоминания о контрольных"></button>
          </div>
          ${settings.testReminders ? `<div class="setting-row" style="display:grid;gap:8px">
            <div><b>За сколько дней</b><small>Ближайшие контрольные попадут в блок напоминаний</small></div>
            <div class="segmented" style="display:inline-flex">
              ${[3, 7, 14].map((days) => `<button class="${Number(settings.reminderDays) === days ? 'active' : ''}" data-action="reminder-days" data-days="${days}" type="button">${days} ${plural(days, 'день', 'дня', 'дней')}</button>`).join('')}
            </div>
          </div>` : ''}
          <div class="setting-row">
            <div><b>Системные уведомления</b><small>${('Notification' in window) ? (Notification.permission === 'granted' ? 'Разрешены' : Notification.permission === 'denied' ? 'Запрещены в системе' : 'Можно разрешить') : 'Не поддерживаются'}</small></div>
            <button class="btn small" data-action="request-notifications" type="button">${icon('bell', 15)} Настроить</button>
          </div>
        </article>

        <article class="card">
          <div class="card-header"><div><div class="card-title">Цель по среднему</div><div class="card-sub">Показывается на главной и в аналитике</div></div></div>
          <div class="stat-value" style="font-size:44px">${fixed(settings.goal)}<small> из 5</small></div>
          <input class="range" id="goalRange" type="range" min="2" max="5" step="0.05" value="${settings.goal}" style="width:100%;margin:14px 0" aria-label="Цель по среднему баллу" />
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${[4.5, 4.7, 4.9, 5].map((value) => `<button class="chip clickable ${Math.abs(settings.goal - value) < 0.001 ? 'active' : ''}" data-action="set-goal" data-goal="${value}" type="button">${fixed(value)}</button>`).join('')}
          </div>
          <div class="stat-foot" style="margin-top:12px">Пятёрки в журнале считаются от 4,5 — так цель видно сразу.</div>
        </article>

        <article class="card">
          <div class="card-header"><div><div class="card-title">Данные и сессия</div><div class="card-sub">Состояние локального подключения</div></div></div>
          <div class="setting-row">
            <div><b>Данные</b><small>Последнее обновление: ${esc(state.data?.updatedAt ? new Date(state.data.updatedAt).toLocaleString('ru-RU') : '—')}</small></div>
            <button class="btn small" data-action="refresh-data" type="button">${icon('refresh', 16)} Обновить</button>
          </div>
          <div class="setting-row">
            <div><b>Сессия</b><small>Токен хранится только в памяти локального сервера</small></div>
            <button class="btn small" data-action="logout" type="button">${icon('logout', 16)} Выйти</button>
          </div>
        </article>

        <article class="card accent">
          <div class="card-header"><div><div class="card-title">MESH+ Expressive</div><div class="card-sub">Локальный клиент настоящего МЭШ</div></div>${icon('sparkles', 24)}</div>
          <div class="info-list">
            <div class="info-row"><span>Источник данных</span><b>${esc(state.data?.source || 'MESH family API')}</b></div>
            <div class="info-row"><span>Регион API</span><b style="word-break:break-all">${esc(state.data?.region || '—')}</b></div>
            <div class="info-row"><span>Версия</span><b>MESH+ ${esc(APP_VERSION)}</b></div>
            <div class="info-row"><span>Сервер</span><b>127.0.0.1 · только этот компьютер</b></div>
            <div class="info-row"><span>Вход</span><b>mos.ru · QR · токен</b></div>
            <div class="info-row"><span>Продление токена</span><b>${state.status?.autoRefresh ? 'автоматически, фоном' : 'по запросу'}</b></div>
          </div>
          <p style="color:var(--muted);font-size:13.5px;margin-top:12px">Пароль от mos.ru не запрашивается. Закрой сервер — сессия исчезнет.</p>
        </article>
      </div>
    </div>`;
  };

  /* --------------------------------- search ------------------------------ */

  const searchIndex = () => {
    const entries = [];
    for (const page of PAGES.filter((item) => !item.hidden)) {
      entries.push({ type: 'Раздел', title: page.label, page: page.id });
    }
    for (const subject of state.data?.subjects || []) {
      entries.push({ type: 'Предмет', title: subject.subject_name, page: 'grades', subject: subject.subject_name });
    }
    for (const item of state.data?.homework || []) {
      entries.push({ type: 'Домашнее задание', title: `${item.subject_name}: ${String(item.description || '').slice(0, 60)}`, page: 'homework', homework: item.id });
    }
    for (const test of state.data?.tests || []) {
      entries.push({ type: 'Контрольная', title: `${test.subject} · ${humanDate(test.date)}`, page: 'tests', test: test.id });
    }
    return entries;
  };

  const renderSearchResults = (query) => {
    const results = $('#searchResults');
    if (!results) return;
    const normalized = query.trim().toLowerCase();
    const all = searchIndex();
    const matches = normalized
      ? all.filter((item) => `${item.title} ${item.type}`.toLowerCase().includes(normalized)).slice(0, 24)
      : all.slice(0, 12);
    results.innerHTML = matches.length
      ? matches.map((item) => `<button class="search-result" data-action="search-go" data-page="${esc(item.page)}" data-subject="${esc(item.subject || '')}" data-homework="${esc(item.homework || '')}" data-test="${esc(item.test || '')}" type="button">
          <span class="nav-icon">${icon(PAGES.find((page) => page.id === item.page)?.icon || 'search', 18)}</span>
          <span>${esc(item.title)}</span>
          <small>${esc(item.type)}</small>
        </button>`).join('')
      : '<div class="inline-empty" style="padding:20px;text-align:center">Ничего не нашлось. Попробуй другой запрос.</div>';
  };

  const openSearch = () => {
    closeModal();
    const root = $('#modalRoot');
    root.innerHTML = `
      <div class="modal-backdrop open">
        <div class="search-modal" role="dialog" aria-modal="true" aria-label="Поиск">
          <div class="search-input-row">
            ${icon('search', 22)}
            <input id="searchInput" placeholder="Разделы, предметы, задания…" autocomplete="off" />
            <kbd>Esc</kbd>
          </div>
          <div class="search-results" id="searchResults"></div>
        </div>
      </div>`;
    const backdrop = $('.modal-backdrop', root);
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) closeSearch();
    });
    const input = $('#searchInput');
    input.addEventListener('input', () => renderSearchResults(input.value));
    renderSearchResults('');
    input.focus();
  };

  const closeSearch = () => {
    const root = $('#modalRoot');
    if ($('.search-modal', root)) root.innerHTML = '';
  };

  /* ------------------------------- rendering ----------------------------- */

  const skeletonPage = () => `<div class="page">
    <div class="skeleton" style="height:26px;width:180px;margin:18px 0 12px"></div>
    <div class="skeleton" style="height:64px;width:min(520px,80%);margin-bottom:26px"></div>
    <div class="grid stats-grid">${Array.from({ length: 4 }, () => '<div class="skeleton" style="height:150px;border-radius:30px"></div>').join('')}</div>
    <div class="dashboard-module-grid" style="margin-top:20px">${Array.from({ length: 4 }, () => '<div class="skeleton" style="height:210px;border-radius:30px"></div>').join('')}</div>
  </div>`;

  const renderPage = () => {
    renderChrome();
    const content = $('#pageContent');
    if (!content) return;
    if (state.loading) {
      content.innerHTML = skeletonPage();
      return;
    }
    if (state.error) {
      content.innerHTML = `<div class="page"><div class="empty" style="margin-top:40px">
        <div class="empty-icon">${icon('wifi', 30)}</div>
        <b>Не удалось загрузить данные</b>
        <p>${esc(state.error)}</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
          <button class="btn primary" data-action="refresh-data" type="button">Попробовать снова</button>
          <button class="btn" data-action="logout" type="button">Сменить аккаунт</button>
        </div>
      </div></div>`;
      return;
    }
    if (!state.data) {
      content.innerHTML = `<div class="page"><div class="empty" style="margin-top:40px">
        <div class="empty-icon">${icon('info', 30)}</div>
        <b>Нет данных</b><p>Подключи дневник МЭШ, чтобы увидеть оценки и расписание.</p>
        <button class="btn primary" data-action="refresh-data" type="button">Обновить</button>
      </div></div>`;
      return;
    }

    const renderers = {
      dashboard: renderDashboard,
      grades: renderGrades,
      schedule: renderSchedule,
      homework: renderHomework,
      analytics: renderAnalytics,
      rating: renderRating,
      tests: renderTests,
      attendance: renderAttendance,
      portfolio: renderPortfolio,
      gifts: renderGifts,
      notifications: renderNotifications,
      profile: renderProfile,
      moskvenok: renderMoskvenok,
      settings: renderSettings,
      cdz: renderCdzSolver,
    };
    content.innerHTML = (renderers[state.page] || renderDashboard)();

    if ((state.page === 'portfolio' || (state.page === 'dashboard' && ['classic', 'bento'].includes(state.settings.dashboardLayout)))
      && !state.portfolio && !state.loadingExtra.portfolio) ensurePortfolio();
    if (state.page === 'gifts' && !state.gifts && !state.loadingExtra.gifts) ensureGifts();
    if (state.page === 'moskvenok' && !state.moskvenok && !state.loadingExtra.moskvenok) ensureMoskvenok();
    if ((state.page === 'moskvenok' || (state.page === 'dashboard' && ['classic', 'bento'].includes(state.settings.dashboardLayout)))
      && !state.meals && !state.loadingExtra.meals) ensureMeals();
    if (state.page === 'rating' && !state.rating && !state.loadingExtra.rating) ensureRating(state.ui.ratingSubject);
  };

  /* --------------------------------- theme ------------------------------- */

  let snowFrame = null;
  let snowResize = null;

  const stopSnow = () => {
    if (snowFrame) cancelAnimationFrame(snowFrame);
    snowFrame = null;
    if (snowResize) window.removeEventListener('resize', snowResize);
    snowResize = null;
    const canvas = $('#snowLayer');
    if (canvas) canvas.remove();
  };

  const startSnow = () => {
    stopSnow();
    if (!state.settings.snow || !state.settings.motion) return;
    const canvas = document.createElement('canvas');
    canvas.id = 'snowLayer';
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:-1';
    document.body.appendChild(canvas);
    const context = canvas.getContext('2d');
    const speedFactor = Math.min(2, Math.max(0.2, num(state.settings.snowSpeed) || 0.6));
    const count = Math.min(260, Math.max(20, Math.round(num(state.settings.snowCount) || 90)));
    const flakes = Array.from({ length: count }, () => ({
      x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2.6,
      speed: (0.00016 + Math.random() * 0.00046) * speedFactor,
      drift: (Math.random() - 0.5) * 0.00024 * speedFactor,
      alpha: 0.18 + Math.random() * 0.55,
      wobble: Math.random() * Math.PI * 2,
    }));
    const resize = () => {
      canvas.width = window.innerWidth * window.devicePixelRatio;
      canvas.height = window.innerHeight * window.devicePixelRatio;
      context.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);
    };
    snowResize = resize;
    resize();
    window.addEventListener('resize', resize, { passive: true });
    let last = performance.now();
    const draw = (now) => {
      const delta = Math.min(48, Math.max(0, now - last));
      last = now;
      context.clearRect(0, 0, window.innerWidth, window.innerHeight);
      const color = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#fff';
      for (const flake of flakes) {
        flake.wobble += delta * 0.00045;
        flake.y += flake.speed * delta;
        flake.x += (flake.drift + Math.sin(flake.wobble) * 0.00008) * delta;
        if (flake.y > 1.05) { flake.y = -0.05; flake.x = Math.random(); }
        if (flake.x > 1.05) flake.x = -0.05;
        if (flake.x < -0.05) flake.x = 1.05;
        context.globalAlpha = flake.alpha;
        context.fillStyle = color;
        context.beginPath();
        context.arc(flake.x * window.innerWidth, flake.y * window.innerHeight, flake.r, 0, Math.PI * 2);
        context.fill();
      }
      snowFrame = requestAnimationFrame(draw);
    };
    snowFrame = requestAnimationFrame(draw);
  };

  const applyTheme = () => {
    const settings = state.settings;
    document.body.classList.toggle('light', settings.theme === 'light');
    document.body.classList.toggle('contrast', settings.theme === 'contrast');
    document.body.classList.toggle('layout-bento', settings.layout === 'bento');
    document.body.dataset.dashboardLayout = settings.dashboardLayout || 'classic';
    document.body.classList.toggle('no-motion', !settings.motion);
    const glassMode = ['off', 'soft', 'full'].includes(settings.glass) ? settings.glass : 'soft';
    const autoOffGlass = glassMode !== 'off' && (
      (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-transparency: reduce)').matches)
      || (Number(navigator.hardwareConcurrency) > 0 && Number(navigator.hardwareConcurrency) <= 2)
      || (Number(navigator.deviceMemory) > 0 && Number(navigator.deviceMemory) <= 2)
    );
    document.body.classList.toggle('glass-auto-off', autoOffGlass);
    document.body.classList.toggle('glass-soft', glassMode === 'soft' && !autoOffGlass);
    document.body.classList.toggle('glass-full', glassMode === 'full' && !autoOffGlass);
    if (glassMode !== 'off' && !autoOffGlass) ensureGlassBackdrop();
    document.documentElement.style.setProperty('--accent', settings.accent);
    document.documentElement.style.setProperty('--accent-ink', contrastInk(settings.accent));
    document.documentElement.style.setProperty('--accent-soft', `color-mix(in srgb, ${settings.accent} 15%, transparent)`);
    document.documentElement.style.setProperty('--wallpaper', settings.wallpaper ? `url("${settings.wallpaper}")` : 'none');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', settings.theme === 'light' ? '#f1f3ed' : '#0d0f12');
    startSnow();
  };

  /* ------------------------------- actions ------------------------------- */

  const cycleTheme = () => {
    const order = ['expressive', 'light', 'contrast'];
    const index = order.indexOf(state.settings.theme);
    state.settings.theme = order[(index + 1) % order.length];
    saveSettings();
    applyTheme();
    if (state.page === 'settings') renderPage();
    toast(`Тема: ${themeCards.find((theme) => theme.id === state.settings.theme)?.name || ''}`);
  };

  const toggleHomework = async (id) => {
    const item = (state.data?.homework || []).find((entry) => String(entry.id) === String(id));
    if (!item) return;
    if (!item.id) return toast('У этого задания нет идентификатора для отметки');
    const target = !item.is_done;
    item.is_done = target;
    renderPage();
    try {
      await api(`/api/homework/${encodeURIComponent(item.id)}/${target ? 'done' : 'undone'}`, { method: 'POST' });
      toast(target ? 'Задание отмечено выполненным' : 'Задание возвращено в работу');
      closeModal();
    } catch (error) {
      item.is_done = !target;
      renderPage();
      toast(error.message);
    }
  };

  const refreshAll = async () => {
    state.rating = null;
    state.gifts = null;
    state.portfolio = null;
    state.card = null;
    state.meals = null;
    state.moskvenok = null;
    state.loadingExtra = {};
    toast('Обновляю данные МЭШ…');
    await loadEverything(true);
  };

  const logout = async () => {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    state.data = null;
    state.rating = null;
    state.gifts = null;
    state.portfolio = null;
    state.card = null;
    state.meals = null;
    state.moskvenok = null;
    state.status = null;
    state.loading = false;
    stopQrPoll();
    closeModal();
    hideAuthScreen();
    authUI.mode = '';
    authUI.qr = '';
    authUI.link = '';
    authUI.error = '';
    state.status = { connected: false, message: 'Сессия удалена из памяти сервера.' };
    renderAuthScreen();
  };

  const handleAction = (action, element) => {
    const dataset = element?.dataset || {};
    switch (action) {
      case 'modal-close': closeModal(); break;
      case 'open-profile': navigate('profile'); break;
      case 'refresh-data': refreshAll(); break;
      case 'grades-period':
        state.ui.gradesPeriod = dataset.period;
        renderPage();
        break;
      case 'open-grades-export': openGradesExport(); break;
      case 'grades-export-csv': exportGradesCsv(); break;
      case 'grades-export-copy': copyGradesTable(); break;
      case 'grades-export-print':
        closeModal();
        printDocument('Оценки — MESH+', gradesReportBody(), 'portrait');
        break;
      case 'open-schedule-print': openSchedulePrint(); break;
      case 'schedule-print-run': {
        const scope = $('#schedulePrintScope')?.value === 'week' ? 'week' : 'all';
        const orientation = $('#schedulePrintOrientation')?.value === 'portrait' ? 'portrait' : 'landscape';
        const details = $('#schedulePrintDetails')?.checked !== false;
        closeModal();
        printDocument('Расписание — MESH+', schedulePrintBody(scope, details), orientation);
        break;
      }
      case 'reminder-settings': openReminderSettings(); break;
      case 'toggle-reminders':
        state.settings.testReminders = !state.settings.testReminders;
        saveSettings();
        renderPage();
        if ($('#modalRoot .modal-backdrop')) openReminderSettings();
        if (state.settings.testReminders) maybeNotifyTestReminders();
        break;
      case 'reminder-days':
        state.settings.reminderDays = [3, 7, 14].includes(Number(dataset.days)) ? Number(dataset.days) : 7;
        saveSettings();
        renderPage();
        if ($('#modalRoot .modal-backdrop')) openReminderSettings();
        maybeNotifyTestReminders();
        break;
      case 'request-notifications': requestNotificationPermission(); break;
      case 'glass-mode':
        state.settings.glass = ['off', 'soft', 'full'].includes(dataset.mode) ? dataset.mode : 'soft';
        saveSettings();
        applyTheme();
        renderPage();
        toast(`Liquid Glass: ${state.settings.glass === 'off' ? 'выключено' : state.settings.glass === 'full' ? 'полное' : 'мягкое'}`);
        break;
      case 'grades-subject-all':
        state.ui.gradesSubject = '';
        renderPage();
        break;
      case 'open-subject': openSubject(dataset.subject); break;
      case 'schedule-week':
        state.ui.scheduleWeek += Number(dataset.delta || 0);
        renderPage();
        break;
      case 'schedule-today':
        state.ui.scheduleWeek = 0;
        state.ui.scheduleDay = todayIso();
        renderPage();
        break;
      case 'schedule-day':
        state.ui.scheduleDay = dataset.date;
        state.ui.scheduleLesson = null;
        renderPage();
        break;
      case 'schedule-lesson':
        state.ui.scheduleLesson = dataset.key;
        renderPage();
        break;
      case 'schedule-homework': openHomeworkDay(dataset.date); break;
      case 'hw-day':
        state.ui.hwDay = dataset.date;
        renderPage();
        break;
      case 'open-hw': openHomework(dataset.id); break;
      case 'toggle-hw': toggleHomework(dataset.id); break;
      case 'rating-subject':
        state.ui.ratingSubject = dataset.subject || '';
        ensureRating(state.ui.ratingSubject);
        break;
      case 'rating-refresh':
        ensureRating(state.ui.ratingSubject, { force: true });
        break;
      case 'tests-month': {
        const [year, month] = state.ui.testsMonth.split('-').map(Number);
        const date = new Date(year, month - 1 + Number(dataset.delta || 0), 1);
        state.ui.testsMonth = isoDate(date).slice(0, 7);
        if (state.ui.testsDay.slice(0, 7) !== state.ui.testsMonth) state.ui.testsDay = isoDate(date);
        renderPage();
        break;
      }
      case 'tests-day':
        state.ui.testsDay = dataset.date;
        state.ui.testsMonth = dataset.date.slice(0, 7);
        renderPage();
        break;
      case 'tests-today':
        state.ui.testsMonth = todayIso().slice(0, 7);
        state.ui.testsDay = todayIso();
        renderPage();
        break;
      case 'open-test': openTest(dataset.id); break;
      case 'portfolio-tab':
        state.ui.portfolioTab = dataset.tab;
        renderPage();
        break;
      case 'portfolio-refresh':
        state.portfolio = null;
        ensurePortfolio(true);
        break;
      case 'open-reward': openPortfolioItem('reward', dataset.id); break;
      case 'open-event': openPortfolioItem('event', dataset.id); break;
      case 'claim-gift': claimGift(); break;
      case 'claim-work': claimGiftWork(dataset.work); break;
      case 'claim-all-ready': claimAllReadyGiftWorks(); break;
      case 'launch-work': launchGiftWork(dataset.work); break;
      case 'cdz-export': exportCdzWork(dataset.work, element); break;
      case 'hw-launch': launchHomework(dataset.id, dataset.material); break;
      case 'hw-cdz': exportHomeworkCdz(dataset.id, dataset.material, element); break;
      case 'copy-cdz-prompt':
        copyFromField('cdzPrompt', lastCdzExport?.prompt || '', 'Промпт скопирован');
        break;
      case 'copy-cdz-json':
        copyFromField('cdzJson', lastCdzExport?.json || '', 'JSON скопирован');
        break;
      case 'copy-cdz-link': {
        const links = lastCdzExport?.links || [];
        const link = links[Number(dataset.index) || 0] || '';
        copyText(link, 'Ссылка скопирована');
        break;
      }
      case 'copy-cdz-links':
        copyText((lastCdzExport?.links || []).join('\n'), 'Все ссылки скопированы');
        break;
      case 'cdz-solve-hw': startCdzSolve('homework', dataset.id, dataset.material || ''); break;
      case 'cdz-solve-work': startCdzSolve('work', dataset.work, ''); break;
      case 'cdz-option': cdzToggleOption(element); break;
      case 'cdz-order-move': cdzMoveOrder(element); break;
      case 'cdz-task': cdzSwitchTask(Number(dataset.index)); break;
      case 'cdz-task-step': cdzSwitchTask((state.cdz?.index || 0) + Number(dataset.delta || 0)); break;
      case 'cdz-save': cdzSaveCurrent(); break;
      case 'cdz-finish-ask': openCdzFinishConfirm(); break;
      case 'cdz-finish-confirm': cdzFinish(); break;
      case 'cdz-exit': cdzExit(); break;
      case 'cdz-retry':
        if (state.cdz) startCdzSolve(state.cdz.source, state.cdz.id, state.cdz.materialId || '');
        break;
      case 'go-homework': state.cdz = null; navigate('homework'); break;
      case 'go-home': state.cdz = null; navigate('dashboard'); break;
      case 'open-gift-send':
        openGiftSend(dataset.gift || '', dataset.recipient || '');
        break;
      case 'gift-send': sendGift(element); break;
      case 'gifts-tab':
        state.ui.giftsTab = dataset.tab || 'showcase';
        renderPage();
        break;
      case 'gifts-feed':
        state.ui.giftsFeed = dataset.filter || 'all';
        renderPage();
        break;
      case 'gifts-refresh':
        state.gifts = null;
        renderPage();
        ensureGifts(true);
        break;
      case 'card-qr': openCardQr(); break;
      case 'card-refresh':
        state.card = null;
        ensureCard(true);
        break;
      case 'moskvenok-refresh':
        state.moskvenok = null;
        ensureMoskvenok(true);
        break;
      case 'moskvenok-enable':
        enableMoskvenok();
        break;
      case 'moskvenok-login-qr':
        startQrLoginFromProfile();
        break;
      case 'moskvenok-qr':
        openMoskvenokQr();
        break;
      case 'meals-refresh':
        state.meals = null;
        ensureMeals(true);
        break;
      case 'theme':
        state.settings.theme = dataset.theme;
        saveSettings();
        applyTheme();
        renderPage();
        break;
      case 'layout-style':
        state.settings.layout = dataset.layout === 'bento' ? 'bento' : 'classic';
        saveSettings();
        applyTheme();
        renderPage();
        toast(`Стиль страниц: ${layoutCards.find((layout) => layout.id === state.settings.layout)?.name || 'Expressive'}`);
        break;
      case 'dashboard-layout':
        state.settings.dashboardLayout = ['bento', 'day-plan', 'quiet'].includes(dataset.layout)
          ? dataset.layout
          : 'classic';
        saveSettings();
        applyTheme();
        renderPage();
        toast(`Главная: ${dashboardLayoutCards.find((layout) => layout.id === state.settings.dashboardLayout)?.name || 'Стандартная'}`);
        break;
      case 'accent':
        state.settings.accent = dataset.color;
        saveSettings();
        applyTheme();
        if (state.page === 'settings') renderPage();
        break;
      case 'toggle-snow':
        state.settings.snow = !state.settings.snow;
        saveSettings();
        applyTheme();
        renderPage();
        break;
      case 'toggle-motion':
        state.settings.motion = !state.settings.motion;
        saveSettings();
        applyTheme();
        renderPage();
        break;
      case 'set-goal':
        state.settings.goal = num(dataset.goal) || 4.7;
        saveSettings();
        renderPage();
        break;
      case 'save-goal':
        saveSettings();
        toast(`Цель ${fixed(state.settings.goal)} сохранена`);
        break;
      case 'wallpaper-clear':
        state.settings.wallpaper = '';
        saveSettings();
        applyTheme();
        renderPage();
        break;
      case 'logout':
        openModal({
          title: 'Выйти из аккаунта?',
          body: '<p style="font-size:16px;color:var(--muted)">Сессия МЭШ будет удалена из памяти сервера. Для входа понадобится снова пройти QR-вход, OAuth или вставить токен.</p>',
          footer: `<button class="btn" data-action="modal-close" type="button">Остаться</button><button class="btn primary" data-action="do-logout" type="button">Выйти</button>`,
        });
        break;
      case 'do-logout': logout(); break;
      case 'search-go': {
        closeSearch();
        const page = dataset.page || 'dashboard';
        const subject = dataset.subject || '';
        const homeworkId = dataset.homework || '';
        const testId = dataset.test || '';
        navigate(page);
        if (subject) setTimeout(() => openSubject(subject), 60);
        if (homeworkId) setTimeout(() => openHomework(homeworkId), 60);
        if (testId) setTimeout(() => openTest(testId), 60);
        break;
      }
      default: break;
    }
  };

  /* -------------------------------- events ------------------------------- */

  let globalBound = false;

  const bindGlobalEvents = () => {
    if (globalBound) return;
    globalBound = true;

    document.addEventListener('click', (event) => {
      const pageButton = event.target.closest('[data-page]');
      if (pageButton) {
        if (pageButton.closest('#pageContent') && event.target.closest('[data-action]')) return;
        event.preventDefault();
        navigate(pageButton.dataset.page);
        return;
      }
      const actionButton = event.target.closest('[data-action]');
      if (actionButton) {
        event.preventDefault();
        handleAction(actionButton.dataset.action, actionButton);
      }
    });

    $('#themeToggle')?.addEventListener('click', cycleTheme);
    $('#searchOpen')?.addEventListener('click', openSearch);
    $('#mobileMenu')?.addEventListener('click', () => {
      $('#sidebar')?.classList.toggle('open');
    });
    window.addEventListener('resize', updateDockPill, { passive: true });
    document.fonts?.ready.then(updateDockPill).catch(() => null);
    window.addEventListener('focus', () => {
      const launched = state.ui.launchedWork;
      if (!launched || Date.now() - launched.at < 12000) return;
      state.ui.launchedWork = null;
      if (state.page === 'gifts') ensureGifts(true);
    });

    const brandMark = $('#brandMark');
    if (brandMark) {
      let brandClicks = 0;
      let brandTimer = null;
      brandMark.addEventListener('click', () => {
        brandClicks += 1;
        clearTimeout(brandTimer);
        brandTimer = setTimeout(() => { brandClicks = 0; }, 320);
        if (brandClicks < 5) return;
        brandClicks = 0;
        burstCelebration();
        toast('M+ в ударе! ✨');
      });
    }

    document.addEventListener('keydown', (event) => {
      const meta = event.metaKey || event.ctrlKey;
      if (meta && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openSearch();
        return;
      }
      if (event.key === 'Escape') {
        closeSearch();
        $('#sidebar')?.classList.remove('open');
      }
    });

    const content = $('#pageContent');
    if (content) {
      content.addEventListener('input', (event) => {
        const target = event.target;
        if (target.id === 'ratingSearch') {
          state.ui.ratingQuery = target.value;
          const all = state.rating?.items || [];
          const filtered = filterRatingItems(target.value, all);
          const results = $('#ratingResults', content);
          if (results) {
            results.innerHTML = filtered.length
              ? ratingRowsMarkup(filtered, all)
              : `<div class="empty rating-no-match"><div class="empty-icon">${icon('search', 24)}</div><b>Ученика не нашёл</b><p>Проверь написание имени или выбери другой предмет.</p></div>`;
          }
          const status = $('#ratingSearchStatus', content);
          if (status) {
            status.textContent = target.value.trim()
              ? filtered.length === 1
                ? `Место ${filtered[0].displayPlace || filtered[0].place || all.indexOf(filtered[0]) + 1}`
                : `Найдено: ${filtered.length}`
              : `Учеников: ${all.length}`;
          }
          return;
        }
        if (target.matches?.('[data-cdz-input]')) {
          const card = target.closest('#cdzTaskCard');
          if (card) {
            cdzSyncTask(card.dataset.task);
            refreshCdzNav();
          }
          return;
        }
        if (target.id === 'snowCountRange') {
          state.settings.snowCount = Math.min(260, Math.max(20, Number(target.value) || 90));
          const label = $('#snowCountValue');
          if (label) label.textContent = String(state.settings.snowCount);
          saveSettings();
          startSnow();
          return;
        }
        if (target.id === 'snowSpeedRange') {
          state.settings.snowSpeed = Math.min(2, Math.max(0.2, Number(target.value) || 0.6));
          const label = $('#snowSpeedValue');
          if (label) label.textContent = `${fixed(state.settings.snowSpeed, 2)}×`;
          saveSettings();
          startSnow();
        }
      });

      content.addEventListener('change', async (event) => {
        const target = event.target;
        if (target.id === 'hwDate') {
          state.ui.hwDay = target.value || todayIso();
          renderPage();
          return;
        }
        if (target.id === 'goalRange') {
          state.settings.goal = num(target.value) || 4.7;
          saveSettings();
          renderPage();
          return;
        }
        if (target.id === 'accentPicker') {
          state.settings.accent = target.value;
          saveSettings();
          applyTheme();
          renderPage();
          return;
        }
        if (target.id === 'wallpaperFile') {
          const file = target.files && target.files[0];
          if (!file) return;
          if (!/^image\//.test(file.type)) return toast('Выбери изображение');
          if (file.size > 2.5 * 1024 * 1024) return toast('Файл больше 2,5 МБ — выбери поменьше');
          const reader = new FileReader();
          reader.onload = () => {
            state.settings.wallpaper = String(reader.result || '');
            saveSettings();
            applyTheme();
            renderPage();
            toast('Обои обновлены');
          };
          reader.readAsDataURL(file);
        }
      });

      content.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && event.target.matches('.hw-row[role="button"]')) {
          event.preventDefault();
          openHomework(event.target.dataset.id);
        }
      });

    }
  };

  /* --------------------------------- boot -------------------------------- */

  const boot = async () => {
    applyTheme();
    renderStaticIcons();
    bindGlobalEvents();
    state.loading = true;
    renderPage();
    try {
      state.status = await api('/api/auth/status');
    } catch (error) {
      state.status = { connected: false, message: error.message };
    }
    if (!state.status.connected) {
      state.loading = false;
      renderPage();
      renderAuthScreen();
      return;
    }
    await loadEverything();
  };

  boot();
})();
