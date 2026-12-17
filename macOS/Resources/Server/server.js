'use strict';

/**
 * MESH+ backend.
 *
 * This is a real (non-demo) client bridge for the Moscow electronic diary.
 * It reproduces the working auth chain of the "Дневник МЭШ Expressive" Android
 * client:
 *
 *   1. OAuth 2.0 PKCE on login.mos.ru (client can be registered on the fly
 *      from a software statement, or supplied through .env).
 *   2. Exchange of the mos.ru access token for a MESH JWT through
 *      school.mos.ru/v3/auth/sudir/auth.
 *   3. Calls to the MESH family API with the JWT, with automatic refresh.
 *
 * Tokens are kept in process memory and mirrored to a local 0600 file
 * (.mesh-session.json) so a restart does not require a new QR login. Nothing
 * is logged. The server binds to 127.0.0.1 exclusively.
 *
 * Optional import mode: POST /api/auth/token with a ready MESH JWT. This is the
 * same "manual token" path the Android client supports and is useful while an
 * official OAuth client is being registered.
 */

const express = require('express');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const QRCode = require('qrcode');
const DATA_DIR = path.resolve(process.env.MESH_DATA_DIR || __dirname);

try {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
} catch { /* session persistence is best-effort */ }

// Minimal .env loader (no extra dependency). Existing process.env wins.
(function loadDotEnv() {
  try {
    const text = fs.readFileSync(path.join(DATA_DIR, '.env'), 'utf8');
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq < 0) continue;
      const key = line.slice(0, eq).trim();
      if (!key) continue;
      let value = line.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  } catch { /* .env is optional */ }
})();

const app = express();
const PORT = Number(process.env.PORT || 8787);
const HOST = '127.0.0.1';

const REDIRECT_URI = process.env.OAUTH_REDIRECT_URI || `http://${HOST}:${PORT}/oauth/callback`;
const NATIVE_REDIRECT_URI = process.env.MOS_OAUTH_NATIVE_REDIRECT_URI || 'dnevnik-mes://oauth2redirect';
const AUTHORIZATION_ENDPOINT = process.env.MOS_OAUTH_AUTHORIZATION_ENDPOINT || 'https://login.mos.ru/sps/oauth/ae';
const TOKEN_ENDPOINT = process.env.MOS_OAUTH_TOKEN_ENDPOINT || 'https://login.mos.ru/sps/oauth/te';
const REGISTER_ENDPOINT = process.env.MOS_OAUTH_REGISTER_ENDPOINT || 'https://login.mos.ru/sps/oauth/register';
const ENV_CLIENT_ID = (process.env.MOS_OAUTH_CLIENT_ID || '').trim();
const ENV_CLIENT_SECRET = (process.env.MOS_OAUTH_CLIENT_SECRET || '').trim();
const SCOPE = process.env.MOS_OAUTH_SCOPE ||
  'birthday contacts openid profile snils blitz_change_password blitz_user_rights blitz_qr_auth';
const DEVICE_TYPE = process.env.MOS_OAUTH_DEVICE_TYPE || 'android_phone';

// Headless QR login. This is the official in-app flow of the MESH client:
// the page issues a one-time link, the user confirms it in the MESH app or on
// the mos.ru page, and school.mos.ru sets an `aupd_token` cookie (the MESH JWT).
const QR_LOGIN_BASE = (process.env.MOS_QR_LOGIN_BASE || 'https://login.mos.ru').replace(/\/+$/, '');
const QR_SCHOOL_BASE = (process.env.MOS_QR_SCHOOL_BASE || 'https://school.mos.ru').replace(/\/+$/, '');
const QR_CLIENT_ID = process.env.MOS_QR_CLIENT_ID || 'dnevnik.mos.ru';
const QR_REDIRECT_URI = process.env.MOS_QR_REDIRECT_URI || `${QR_SCHOOL_BASE}/v3/auth/sudir/callback`;
const QR_SCOPE = process.env.MOS_QR_SCOPE ||
  'openid profile birthday contacts snils blitz_user_rights blitz_change_password offline_access';
const QR_USER_AGENT = process.env.MOS_QR_USER_AGENT ||
  'Mozilla/5.0 (X11; Linux x86_64; rv:159.0) Gecko/20100101 Firefox/159.0';

const MESH_API_BASE = (process.env.MESH_API_BASE || 'https://school.mos.ru').replace(/\/+$/, '');
const MESH_AUTH_URL = process.env.MESH_AUTH_URL || `${MESH_API_BASE}/v3/auth/sudir/auth`;
const MESH_REFRESH_URL = process.env.MESH_REFRESH_URL || `${MESH_API_BASE}/v3/token/refresh`;
const MESH_SUBSYSTEM = process.env.MESH_SUBSYSTEM || 'familymp';
const MESH_CLIENT_TYPE = process.env.MESH_CLIENT_TYPE || 'diary-mobile';
const MESH_COLLEGE = process.env.MESH_COLLEGE === '1';
const SEED_TOKEN = (process.env.MESH_TOKEN || '').trim();
const DATA_TTL_MS = Math.max(5, Number(process.env.MESH_DATA_TTL_SECONDS || 45)) * 1000;
const REQUEST_TIMEOUT_MS = Math.max(5000, Number(process.env.MESH_REQUEST_TIMEOUT_MS || 20000));

// Software statement and bootstrap token of the official "dnevnik-mes" client.
// They are used only when MOS_OAUTH_CLIENT_ID is not provided, exactly like the
// Android client registers itself before the first login.
const INITIAL_ACCESS_TOKEN = process.env.MOS_OAUTH_INITIAL_ACCESS_TOKEN ||
  'ZPw1bweVJlJAGrRzXRTjPpToF53DOWCr2c5hGSUJQZvuE9MtLEOuQXGSFAAmiT5NlAYyzTwUaWbsaXLg7s0Pvg';
const SOFTWARE_STATEMENT = process.env.MOS_OAUTH_SOFTWARE_STATEMENT ||
  'eyJraWQiOiJkZWZhdWx0IiwidHlwIjoiSldUIiwiYmxpdHo6a2luZCI6IlNPRlRfU1RNIiwiYWxnIjoiUlMyNTYifQ.eyJncmFudF90eXBlcyI6WyJhdXRob3JpemF0aW9uX2NvZGUiLCJjbGllbnRfY3JlZGVudGlhbHMiLCJyZWZyZXNoX3Rva2VuIiwidXJuOmlldGY6cGFyYW1zOm9hdXRoOmdyYW50LXR5cGU6dG9rZW4tZXhjaGFuZ2UiXSwic2NvcGUiOiJiaXJ0aGRheSBibGl0el9jaGFuZ2VfcGFzc3dvcmQgYmxpdHpfcXJfYXV0aCBibGl0el91c2VyX3JpZ2h0cyBjb250YWN0cyBvcGVuaWQgcHJvZmlsZSBzbmlscyIsImp0aSI6ImZmZjkwZWQ1LTZiZGQtNDU3OC1hYTMyLTc3YzQ0NTIwY2YzNSIsInNvZnR3YXJlX2lkIjoiZG5ldm5pay1tZXMiLCJzb2Z0d2FyZV92ZXJzaW9uIjoiMyIsInJlc3BvbnNlX3R5cGVzIjpbImNvZGUiXSwiaWF0IjoxNzg1OTI1NTMwLCJpc3MiOiJodHRwczovL2xvZ2luLm1vcy5ydSIsInJlZGlyZWN0X3VyaXMiOlsiZG5ldm5pay1tZXM6LyJdLCJhdWQiOlsiZG5ldm5pay1tZXMiXX0.MdwxLwmvFsGHAYYrq7EVR-uiMy7w3-cVc4UXCi2dU1uQjSFucgvVju4hl_EXlFHKbj6WHn_RRIM9RTku2h7FXhr0SmEv1Dm47oDb3CPhtcipSjPdQ0xKLU1dymM_HTsAYHGtlwIFdUmsPnFE2BOHjQ6HOr6lzLJ0mk7WxRkZDqkYehxhhT2ZV3b9SplggJBP92UId6X1Ad2QpRLATiPEKqViRbd1coEpdD907jYOE0lMwJ8f2S5C2mAsUKdTZrqHR7rnPvm5LTlIN0yBd3d92jkUYmgHBSMwki8YQb7gb736iZv1XZf6eN2CQP1jNDsuQeggUaMx_jws1D7t1qRSJg';

let session = {
  meshToken: null,
  meshRefreshToken: null,
  mosAccessToken: null,
  mosRefreshToken: null,
  mosExpiresAt: 0,
  profileId: 0,
  studentId: 0,
  personId: 0,
  contingentGuid: '',
  classUnitId: 0,
  classLevelId: 0,
  classUid: '',
  profile: null,
  children: [],
  updatedAt: 0,
};

const SESSION_STORE_FILE = path.join(DATA_DIR, '.mesh-session.json');

// The session lives in a local file (mode 0600) so that restarting the server
// does not force another QR login. Nothing leaves this computer.
function persistSession() {
  try {
    if (!session.meshToken) {
      fs.rmSync(SESSION_STORE_FILE, { force: true });
      return;
    }
    fs.writeFileSync(SESSION_STORE_FILE, JSON.stringify({ ...session, savedAt: Date.now() }), { mode: 0o600 });
    try { fs.chmodSync(SESSION_STORE_FILE, 0o600); } catch { /* best effort */ }
  } catch { /* persistence is best-effort */ }
}

function restoreSession() {
  try {
    const saved = JSON.parse(fs.readFileSync(SESSION_STORE_FILE, 'utf8'));
    if (!saved || typeof saved.meshToken !== 'string' || !saved.meshToken) return false;
    session = { ...session, ...saved };
    authState = session.profile
      ? { status: 'connected', message: 'Сессия МЭШ восстановлена после перезапуска.' }
      : { status: 'authenticating', message: 'Сессия МЭШ восстановлена, загружаю профиль…' };
    return true;
  } catch {
    return false;
  }
}

let authState = { status: 'disconnected', message: 'Нажми «Войти через mos.ru», чтобы подключить дневник.' };
let pending = null; // { state, verifier, clientId, clientSecret, createdAt }
let qrLogin = null; // { jar, link, pageUrl, createdAt, ... }
let clientCache = null; // { clientId, clientSecret }
let dataCache = null;
let dataCacheAt = 0;
let refreshPromise = null;
const personNameCache = new Map(); // contingentGuid -> { name, at }
const giftCache = { data: null, at: 0 };
const portfolioCache = { data: null, at: 0 };
const mealsCache = { data: null, at: 0, key: '' };
const moskvenokQrCache = { data: null, at: 0, key: '' };
const ratingCache = new Map(); // `${date}|${subjectId}` -> { data, at }
const cdzSessionCache = { cookies: null, auth: null, at: 0 };
let dailyGiftClaimedOn = ''; // YYYY-MM-DD, process-local (single user)

app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  const remote = req.socket.remoteAddress || '';
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote)) {
    return res.status(403).json({ error: 'Доступ разрешён только с этого компьютера.' });
  }
  next();
});

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function base64Url(bytes) {
  return Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function createPkce() {
  const verifier = base64Url(crypto.randomBytes(48));
  const challenge = base64Url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

function rawToken(value) {
  return String(value || '').replace(/^Bearer\s+/i, '').trim();
}

function isJwt(value) {
  return rawToken(value).split('.').length >= 2;
}

function timeFromIso(value) {
  if (!value) return '';
  const match = String(value).match(/T(\d{2}:\d{2})/);
  if (match) return match[1];
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(11, 16);
}

function dateFromIso(value) {
  if (!value) return '';
  return String(value).slice(0, 10);
}

function todayIso(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function academicYearLabel() {
  const now = new Date();
  const year = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  return `${year} / ${year + 1}`;
}

function academicYearStart() {
  const now = new Date();
  const year = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  return `${year}-09-01`;
}

function computeRowLimit(profileId, studentId) {
  let sum = 0;
  for (const ch of String(profileId || '')) if (ch >= '0' && ch <= '9') sum += Number(ch);
  for (const ch of String(studentId || '')) if (ch >= '0' && ch <= '9') sum += Number(ch);
  return String(sum);
}

function parseJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}

function collectArray(value, keys) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  for (const key of keys) {
    if (Array.isArray(value[key])) return value[key];
  }
  for (const key of ['payload', 'items', 'content', 'data', 'result']) {
    const nested = value[key];
    if (Array.isArray(nested)) return nested;
    if (nested && typeof nested === 'object') {
      const found = collectArray(nested, keys);
      if (found.length) return found;
    }
  }
  return [];
}

function safeError(message) {
  const text = String(message || '');
  if (/40[13]|Доступ заблокирован|invalid_token|blocked/i.test(text)) {
    return 'mos.ru отклонил автоматическую регистрацию клиента. Укажи официальный MOS_OAUTH_CLIENT_ID в .env или используй «Импортировать токен».';
  }
  if (/Автоматическая регистрация/i.test(text)) {
    return 'Автоматическая регистрация OAuth-клиента недоступна. Укажи MOS_OAUTH_CLIENT_ID в .env или используй «Импортировать токен».';
  }
  if (/invalid_grant|invalid_code/i.test(text)) return 'Код авторизации истёк. Начни вход заново.';
  if (/invalid_client|unauthorized_client/i.test(text)) {
    return 'OAuth-клиент не настроен для этого redirect URI. Укажи официальный MOS_OAUTH_CLIENT_ID в .env.';
  }
  if (/fetch failed|ENOTFOUND|ECONN|ETIMEDOUT|network/i.test(text)) return 'Нет связи с серверами mos.ru / МЭШ. Проверь интернет и VPN.';
  if (/client|redirect|unauthorized/i.test(text)) return 'OAuth-клиент не настроен для этого redirect URI.';
  if (/E1105/i.test(text)) return 'Ошибка отсутствия СНИЛС (E1105): проверь СНИЛС на mos.ru.';
  if (/E1112/i.test(text)) return 'Учётная запись МЭШ не найдена (E1112): проверь ФИО, СНИЛС и контакты на mos.ru.';
  if (/E1110/i.test(text)) return 'Доступ ограничен (E1110): учётная запись ЕСИА неполная или недоступна для МЭШ.';
  return text || 'Не удалось завершить вход через mos.ru.';
}

async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ */
/* Headless QR login (login.mos.ru -> school.mos.ru -> aupd_token)     */
/* ------------------------------------------------------------------ */

function qrCookieHeader(jar) {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
}

function qrStoreCookies(jar, response) {
  let list = [];
  try {
    if (typeof response.headers.getSetCookie === 'function') list = response.headers.getSetCookie();
  } catch { /* older runtime */ }
  if (!list.length) {
    const combined = response.headers.get('set-cookie');
    if (combined) list = combined.split(/,(?=[^;]+=)/);
  }
  for (const raw of list) {
    const pair = String(raw).split(';')[0].trim();
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    let value = pair.slice(eq + 1).trim();
    try { value = decodeURIComponent(value); } catch { /* keep raw */ }
    if (name && value) jar.set(name, value);
  }
}

async function qrRequest(jar, method, url, options = {}) {
  const headers = {
    'User-Agent': QR_USER_AGENT,
    'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
    ...(options.headers || {}),
  };
  if (jar.size) headers.Cookie = qrCookieHeader(jar);
  let body;
  if (options.form) {
    body = new URLSearchParams(options.form).toString();
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
  }
  const response = await fetchWithTimeout(url, {
    method,
    headers,
    body,
    redirect: 'manual',
  });
  qrStoreCookies(jar, response);
  const text = await response.text();
  return {
    url,
    status: response.status,
    location: response.headers.get('location'),
    contentType: response.headers.get('content-type') || '',
    text,
  };
}

function qrResolve(base, location) {
  try { return new URL(location, base).toString(); } catch { return location; }
}

function qrIsRedirect(response) {
  return response.status >= 300 && response.status < 400 && Boolean(response.location);
}

function qrHtmlUnescape(value) {
  return String(value)
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

function qrFormAction(html, formId, fallback) {
  const formRegex = new RegExp(`<form\\b[^>]*\\bid="${formId}"[^>]*>`, 'i');
  const tag = formRegex.exec(html)?.[0] || html;
  const action = /action="([^"]*)"/i.exec(tag)?.[1];
  return action ? qrResolve(QR_LOGIN_BASE, qrHtmlUnescape(action)) : fallback;
}

async function qrFollow(jar, url, limit = 25) {
  let response = await qrRequest(jar, 'GET', url, {
    headers: {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'same-site',
    },
  });
  for (let hop = 0; hop < limit && qrIsRedirect(response); hop++) {
    const next = qrResolve(response.url, response.location);
    response = await qrRequest(jar, 'GET', next, {
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        Referer: response.url,
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': next.startsWith(QR_SCHOOL_BASE) ? 'cross-site' : 'same-site',
      },
    });
  }
  return response;
}

async function qrOpenAuth(jar) {
  const authUrl = `${QR_LOGIN_BASE}/sps/oauth/ae?` + new URLSearchParams({
    response_type: 'code',
    access_type: 'offline',
    client_id: QR_CLIENT_ID,
    scope: QR_SCOPE,
    redirect_uri: QR_REDIRECT_URI,
  }).toString();

  let response = await qrRequest(jar, 'GET', authUrl, {
    headers: {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      Referer: `${QR_SCHOOL_BASE}/`,
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'same-site',
    },
  });

  for (let hop = 0; hop < 10 && qrIsRedirect(response); hop++) {
    const next = qrResolve(response.url, response.location);
    if (next.startsWith(QR_SCHOOL_BASE)) {
      await qrFollow(jar, next);
      return { pageUrl: next, reachedSchool: true };
    }
    response = await qrRequest(jar, 'GET', next, {
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        Referer: response.url,
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'same-site',
      },
    });
  }
  return { pageUrl: response.url, reachedSchool: false, html: response.text };
}

async function qrPull(jar, pageUrl) {
  const response = await qrRequest(
    jar,
    'GET',
    `${QR_LOGIN_BASE}/sps/login/methods/headless/qrCode/pull?_=${Date.now()}`,
    {
      headers: {
        Accept: 'application/json, text/javascript, */*; q=0.01',
        'X-Requested-With': 'XMLHttpRequest',
        Referer: pageUrl,
      },
    }
  );
  return parseJson(response.text) || { command: '', error: response.text.slice(0, 200) };
}

async function qrRefreshCode(jar, pageUrl) {
  await qrRequest(jar, 'POST', `${QR_LOGIN_BASE}/sps/login/methods/headless/qrCode/refresh`, {
    form: {},
    headers: {
      Accept: 'application/json, text/javascript, */*; q=0.01',
      'X-Requested-With': 'XMLHttpRequest',
      Referer: pageUrl,
      Origin: QR_LOGIN_BASE,
    },
  });
}

async function qrProcessResponse(jar, initial, state) {
  let response = initial;
  for (let hop = 0; hop < 40; hop++) {
    if (jar.get('aupd_token')) return { ok: true };
    if (qrIsRedirect(response)) {
      const next = qrResolve(response.url, response.location);
      response = await qrRequest(jar, 'GET', next, {
        headers: {
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          Referer: response.url,
          'Sec-Fetch-Dest': 'document',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Site': next.startsWith(QR_SCHOOL_BASE) ? 'cross-site' : 'same-site',
        },
      });
      continue;
    }
    const html = response.text || '';
    if (html.includes('verifyDiv') || html.includes('email-code')) {
      state.emailPageUrl = response.url;
      state.emailHtml = html;
      return { ok: false, needsEmail: true, pageUrl: response.url };
    }
    if (response.url.includes('askToTrust') || html.includes('id="decision"')) {
      if (state.trustDone) return { ok: false, error: 'Браузер отклонил доверие устройству.' };
      state.trustDone = true;
      const action = qrFormAction(html, 'decision', `${QR_LOGIN_BASE}/sps/login/ur/askToTrust`);
      response = await qrRequest(jar, 'POST', action, {
        form: { action: 'trust' },
        headers: {
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          Referer: response.url,
          Origin: QR_LOGIN_BASE,
          'Sec-Fetch-Dest': 'document',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Site': 'same-origin',
        },
      });
      continue;
    }
    if (response.url.startsWith(QR_SCHOOL_BASE)) {
      await qrFollow(jar, response.url);
      if (jar.get('aupd_token')) return { ok: true };
      return { ok: false, error: 'school.mos.ru не выдал токен.' };
    }
    return { ok: false, error: `Неожиданная страница МЭШ: ${response.url}` };
  }
  return { ok: false, error: 'Не удалось завершить QR-вход.' };
}

async function qrComplete(jar, pageUrl, state) {
  const response = await qrRequest(jar, 'POST', `${QR_LOGIN_BASE}/sps/login/methods/qrCode/complete`, {
    form: {},
    headers: {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      Referer: pageUrl,
      Origin: QR_LOGIN_BASE,
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'same-origin',
    },
  });
  return qrProcessResponse(jar, response, state);
}

async function qrSubmitEmail(jar, state, code) {
  const action = qrFormAction(
    state.emailHtml || '',
    'verifyDiv',
    `${QR_LOGIN_BASE}/sps/login/methods/email`
  );
  const response = await qrRequest(jar, 'POST', action, {
    form: { 'email-code': String(code || '').trim() },
    headers: {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      Referer: state.emailPageUrl || QR_LOGIN_BASE,
      Origin: QR_LOGIN_BASE,
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'same-origin',
    },
  });
  state.emailHtml = '';
  state.emailPageUrl = '';
  return qrProcessResponse(jar, response, state);
}

function qrDataUrl(link) {
  return QRCode.toDataURL(link, {
    margin: 1,
    width: 300,
    errorCorrectionLevel: 'M',
    color: { dark: '#111318ff', light: '#ffffffff' },
  });
}

async function finishQrLogin(token, jar) {
  const clean = rawToken(token);
  if (!clean) throw new Error('МЭШ не вернул токен. Попробуй войти ещё раз.');
  session.meshToken = clean;
  session.meshRefreshToken = null;
  session.mosAccessToken = null;
  session.mosRefreshToken = null;
  session.mosExpiresAt = 0;
  session.profileId = 0;
  session.studentId = 0;
  session.personId = 0;
  session.contingentGuid = '';
  session.classUnitId = 0;
  session.classUid = '';
  session.profile = null;
  session.children = [];
  session.qrCookies = jar ? Object.fromEntries(jar.entries()) : null;
  try {
    await loadProfile();
    await loadAllData(true).catch(() => null);
    authState = { status: 'connected', message: 'Аккаунт подключён по QR-коду МЭШ.' };
    persistSession();
    return publicState();
  } catch (error) {
    session.meshToken = null;
    session.profile = null;
    session.qrCookies = null;
    persistSession();
    throw error;
  }
}

/* ------------------------------------------------------------------ */
/* OAuth: client registration, authorize URL, token exchange           */
/* ------------------------------------------------------------------ */

async function registerClient() {
  if (clientCache) return clientCache;
  if (ENV_CLIENT_ID) {
    clientCache = {
      clientId: ENV_CLIENT_ID,
      clientSecret: ENV_CLIENT_SECRET,
      redirectUri: REDIRECT_URI,
      mode: 'callback',
    };
    return clientCache;
  }

  const base = {
    software_id: process.env.MOS_OAUTH_SOFTWARE_ID || 'dnevnik-mes',
    device_type: DEVICE_TYPE,
    software_statement: SOFTWARE_STATEMENT,
  };

  // Register exactly like the Android client: only the software statement.
  // The statement defines the native redirect (dnevnik-mes://...), which a web
  // page cannot receive, so the user can paste the resulting URL back.
  const attempts = [
    { body: base, redirectUri: NATIVE_REDIRECT_URI },
  ];

  let lastError = '';
  for (const attempt of attempts) {
    let response;
    try {
      response = await fetchWithTimeout(REGISTER_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${INITIAL_ACCESS_TOKEN}`,
        },
        body: JSON.stringify(attempt.body),
      });
    } catch (error) {
      throw new Error(`Не удалось зарегистрировать OAuth-клиент: ${error.message}`);
    }
    const text = await response.text();
    const json = parseJson(text);
    if (response.ok && json && json.client_id) {
      // If the server echoes registered redirect URIs, honour them; otherwise
      // assume the native redirect from the software statement.
      let redirectUri = attempt.redirectUri;
      const registered = json.redirect_uris || json.redirect_uri;
      if (Array.isArray(registered) && registered.length) {
        redirectUri = registered.includes(REDIRECT_URI) ? REDIRECT_URI : registered[0];
      } else if (typeof registered === 'string' && registered) {
        redirectUri = registered === REDIRECT_URI ? REDIRECT_URI : registered;
      }
      clientCache = {
        clientId: json.client_id,
        clientSecret: json.client_secret || '',
        redirectUri,
        mode: redirectUri === REDIRECT_URI ? 'callback' : 'paste',
      };
      return clientCache;
    }
    lastError = `HTTP ${response.status} ${text.slice(0, 200)}`;
  }

  throw new Error(
    'Автоматическая регистрация OAuth-клиента не удалась. ' +
    'Зарегистрируй приложение на mos.ru и укажи MOS_OAUTH_CLIENT_ID в .env, либо импортируй токен. ' +
    `Ответ сервера: ${lastError}`
  );
}

function buildAuthorizeUrl(clientId, state, challenge, redirectUri) {
  const url = new URL(AUTHORIZATION_ENDPOINT);
  url.searchParams.set('scope', SCOPE);
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('state', state);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('prompt', 'login');
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

async function exchangeCodeForMosToken(code, verifier, clientId, clientSecret, redirectUri) {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri || REDIRECT_URI,
    code_verifier: verifier,
  });
  const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
  if (clientSecret) {
    headers.Authorization = 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  } else {
    body.set('client_id', clientId);
  }

  const response = await fetchWithTimeout(TOKEN_ENDPOINT, { method: 'POST', headers, body });
  const text = await response.text();
  const json = parseJson(text) || {};
  if (!response.ok || typeof json.access_token !== 'string') {
    throw new Error(`OAuth token endpoint: HTTP ${response.status} ${text.slice(0, 300)}`);
  }
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token || null,
    expiresIn: Number(json.expires_in || 3600),
  };
}

function parseMeshAuth(json) {
  const root = json && typeof json === 'object' ? json : {};
  const nested = root.user_authentication_for_mobile_response || root.user_authentication_response || root;
  const target = nested && typeof nested === 'object' ? nested : root;
  const token = target.mesh_access_token || target.token || target.access_token ||
    root.mesh_access_token || root.token || root.access_token || null;
  const refresh = target.mesh_refresh_token || target.refreshToken || target.refresh_token ||
    root.mesh_refresh_token || root.refresh_token || null;
  const profileId = target.profile_id || root.profile_id || 0;
  return { token, refresh, profileId: Number(profileId) || 0 };
}

async function exchangeMosForMesh(mosAccessToken) {
  const response = await fetchWithTimeout(MESH_AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user_authentication_for_mobile_request: { mos_access_token: mosAccessToken },
    }),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`МЭШ отклонил авторизацию (HTTP ${response.status}): ${text.slice(0, 300)}`);
  }
  const parsed = parseMeshAuth(parseJson(text));
  if (!parsed.token) {
    throw new Error(`Сервер МЭШ не вернул токен: ${text.slice(0, 300)}`);
  }
  return parsed;
}

async function refreshSession() {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    // 1. MESH refresh token.
    if (session.meshRefreshToken) {
      try {
        const body = new URLSearchParams({ refresh_token: session.meshRefreshToken });
        const response = await fetchWithTimeout(MESH_REFRESH_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body,
        });
        const text = await response.text();
        if (response.ok) {
          const parsed = parseMeshAuth(parseJson(text));
          if (parsed.token) {
            session.meshToken = parsed.token;
            if (parsed.refresh) session.meshRefreshToken = parsed.refresh;
            persistSession();
            return true;
          }
        } else if ([400, 401, 403].includes(response.status)) {
          session.meshRefreshToken = null;
        }
      } catch { /* fall through to mos.ru refresh */ }
    }

    // 2. mos.ru refresh token, then a fresh MESH exchange.
    if (session.mosRefreshToken) {
      try {
        const client = await registerClient();
        const body = new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: session.mosRefreshToken,
        });
        const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
        if (client.clientSecret) {
          headers.Authorization = 'Basic ' + Buffer.from(`${client.clientId}:${client.clientSecret}`).toString('base64');
        } else {
          body.set('client_id', client.clientId);
        }
        const response = await fetchWithTimeout(TOKEN_ENDPOINT, { method: 'POST', headers, body });
        const text = await response.text();
        const json = parseJson(text) || {};
        if (!response.ok || typeof json.access_token !== 'string') {
          throw new Error(`HTTP ${response.status} ${text.slice(0, 200)}`);
        }
        session.mosAccessToken = json.access_token;
        if (json.refresh_token) session.mosRefreshToken = json.refresh_token;
        session.mosExpiresAt = Date.now() + Number(json.expires_in || 3600) * 1000;
        const mesh = await exchangeMosForMesh(json.access_token);
        session.meshToken = mesh.token;
        if (mesh.refresh) session.meshRefreshToken = mesh.refresh;
        if (mesh.profileId) session.profileId = mesh.profileId;
        persistSession();
        return true;
      } catch (error) {
        session.mosRefreshToken = null;
        throw error;
      }
    }

    return false;
  })();

  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

/* ------------------------------------------------------------------ */
/* MESH API                                                            */
/* ------------------------------------------------------------------ */

function rewriteCollegePath(pathname) {
  if (!MESH_COLLEGE) return pathname;
  if (pathname.startsWith('/api/ej/')) return pathname.replace('/api/ej/', '/api/profeducation/');
  if (pathname.startsWith('/api/family/mobile/')) return pathname.replace('/api/family/mobile/', '/api/profeducation/family/mobile/');
  if (pathname.startsWith('/api/eventcalendar/')) return pathname.replace('/api/eventcalendar/', '/api/profeducation/eventcalendar/');
  return pathname;
}

async function meshRequest(pathname, options = {}) {
  const {
    method = 'GET',
    query = null,
    body = null,
    headers = {},
    authToken = false,
    profileId = session.profileId,
    subsystem = MESH_SUBSYSTEM,
    retry = true,
  } = options;

  if (!session.meshToken) throw new Error('Нет активной сессии МЭШ');

  const url = new URL(MESH_API_BASE + rewriteCollegePath(pathname));
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue;
      url.searchParams.set(key, String(value));
    }
  }

  const requestHeaders = {
    'Authorization': `Bearer ${session.meshToken}`,
    'Profile-Id': String(profileId || 0),
    'x-mes-subsystem': subsystem,
    'client-type': MESH_CLIENT_TYPE,
    'Accept': 'application/json',
    'Accept-Language': 'ru',
    'x-row-limit': computeRowLimit(profileId, session.studentId),
    ...headers,
  };
  if (authToken) requestHeaders['Auth-Token'] = session.meshToken;

  let payload;
  if (body !== null && body !== undefined) {
    requestHeaders['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const response = await fetchWithTimeout(url.toString(), {
    method,
    headers: requestHeaders,
    body: payload,
  });
  const text = await response.text();
  const data = parseJson(text);

  if (response.status === 401 && retry) {
    const refreshed = await refreshSession().catch(() => false);
    if (refreshed) return meshRequest(pathname, { ...options, retry: false });
  }

  return { ok: response.ok, status: response.status, data, text };
}

async function discoverProfileId() {
  const response = await meshRequest('/api/ej/acl/v1/mod-acl/users/profile_info', {
    authToken: true,
    headers: { 'Partner-Source-Id': 'MOBILE' },
    retry: true,
  });
  if (response.ok && Array.isArray(response.data) && response.data.length) {
    const preferred = response.data.find((item) => item && item.type === 'student') || response.data[0];
    return Number(preferred.id) || 0;
  }
  return 0;
}

async function loadProfile() {
  if (!session.profileId) {
    session.profileId = await discoverProfileId();
  }

  let response = await meshRequest('/api/family/mobile/v1/profile', {
    profileId: session.profileId,
  });

  if (!response.ok || !response.data || !Array.isArray(response.data.children) || !response.data.children.length) {
    const web = await meshRequest('/api/family/web/v1/profile', {
      authToken: true,
      subsystem: 'familyweb',
      profileId: session.profileId,
    });
    if (web.ok && web.data) response = web;
  }

  if (!response.ok || !response.data) {
    throw new Error(`Профиль МЭШ недоступен (HTTP ${response.status}). ${response.text.slice(0, 160)}`);
  }

  const body = response.data;
  const profile = body.profile || {};
  const child = (body.children && body.children[0]) || {};

  if (profile.id) session.profileId = Number(profile.id) || session.profileId;
  if (child.id) {
    session.studentId = Number(child.id) || session.studentId;
    session.personId = Number(child.id) || session.personId;
  }
  if (child.contingent_guid) session.contingentGuid = child.contingent_guid;
  if (child.class_unit_id) session.classUnitId = Number(child.class_unit_id) || 0;
  if (child.class_level_id) session.classLevelId = Number(child.class_level_id) || 0;
  if (child.class_uid) session.classUid = child.class_uid;

  const fullName = [child.last_name || profile.last_name, child.first_name || profile.first_name, child.middle_name || profile.middle_name]
    .filter(Boolean).join(' ');

  session.profile = {
    id: child.id || profile.id || session.profileId,
    first_name: child.first_name || profile.first_name || '',
    last_name: child.last_name || profile.last_name || '',
    middle_name: child.middle_name || profile.middle_name || '',
    full_name: fullName,
    school: {
      id: child.school?.id || 0,
      name: child.school?.name || child.school?.short_name || '',
    },
    class: {
      name: child.class_name || '',
      uid: child.class_uid || '',
      unit_id: Number(child.class_unit_id) || 0,
      level_id: Number(child.class_level_id) || 0,
    },
    class_name: child.class_name || '',
    class_uid: child.class_uid || '',
    class_unit_id: Number(child.class_unit_id) || 0,
    class_level_id: Number(child.class_level_id) || 0,
    contingent_guid: child.contingent_guid || '',
    grade_book_number: child.grade_book_number || '',
    academic_year: { name: academicYearLabel() },
  };
  session.children = Array.isArray(body.children) ? body.children : [];
  return session.profile;
}

function markLooksDigital(materialsAmount, description) {
  const text = typeof materialsAmount === 'string' ? materialsAmount : JSON.stringify(materialsAmount || '');
  if (/"(count_execute|execute_count|countExecute)"\s*:\s*[1-9]/i.test(text)) return true;
  if (/(cdz|цдз|uchebnik\.mos\.ru|digital)/i.test(text)) return true;
  return /(цдз|uchebnik\.mos\.ru)/i.test(String(description || ''));
}

function extractHomeworkMaterials(item) {
  const materials = [];
  const list = Array.isArray(item.materials_amount) ? item.materials_amount : [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const mode = String(entry.selected_mode || entry.selectedMode || 'learn');
    const uuids = Array.isArray(entry.uuids) ? entry.uuids : [];
    for (const uuid of uuids) {
      const id = String(uuid || '').trim();
      if (id) materials.push({ material_id: id, mode });
    }
  }
  const seen = new Set();
  return materials.filter((material) => {
    const key = `${material.material_id}|${material.mode}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalizeHomework(item) {
  const description = String(item.description || '').trim() || 'Задание';
  const materials = extractHomeworkMaterials(item);
  const digitalMaterials = materials.filter((material) => /execute/i.test(material.mode));
  const homeworkEntryId = item.homework_entry_id || item.homeworkEntryId || null;
  return {
    id: item.homework_entry_student_id || null,
    homework_entry_student_id: item.homework_entry_student_id || null,
    homework_entry_id: homeworkEntryId,
    lesson_id: item.lesson_id || null,
    subject: { name: item.subject_name || 'Предмет' },
    subject_name: item.subject_name || 'Предмет',
    subject_id: item.subject_id || 0,
    description,
    date: item.date_assigned_on || '',
    due_date: String(item.date || '').slice(0, 10),
    lesson_date_time: item.lesson_date_time || '',
    is_done: item.is_done === true,
    has_digital_test: markLooksDigital(item.materials_amount, description) || digitalMaterials.length > 0,
    materials,
    digital_materials: digitalMaterials,
    type: item.type || '',
    attachments: (Array.isArray(item.attachments) ? item.attachments : []).map((file) => {
      const fileId = file.file_id || file.id || null;
      return {
        id: file.id || fileId,
        file_id: fileId,
        name: file.name || file.file_name || 'Файл',
        url: file.url || file.link || '',
        download_url: fileId && item.homework_entry_student_id
          ? `/api/homework/${item.homework_entry_student_id}/attachment/${fileId}`
          : '',
      };
    }),
  };
}

/* ------------------------------------------------------------------ */
/* Extra MESH services: names, portfolio, gifts, avatar, student card  */
/* ------------------------------------------------------------------ */

function personFullName(source) {
  if (!source || typeof source !== 'object') return '';
  const first = source.first_name || source.firstName || '';
  const last = source.last_name || source.lastName || '';
  return [first, last].filter(Boolean).join(' ').trim() ||
    source.full_name || source.fullName || source.fio || '';
}

async function resolvePersonName(guid) {
  const key = String(guid || '').toLowerCase();
  if (!key) return '';
  const cached = personNameCache.get(key);
  if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1000) return cached.name;

  let name = '';
  try {
    const response = await meshRequest('/api/gamification/v1/profiles', {
      query: { personId: guid },
      timeout: 6000,
    });
    if (response.ok && response.data) name = personFullName(response.data);
  } catch { /* optional */ }

  if (!name) {
    try {
      const response = await meshRequest(`/api/persondata/v1/persons/${encodeURIComponent(guid)}`, {
        timeout: 6000,
      });
      if (response.ok && response.data) {
        const body = response.data;
        const nested = body.person || body.data || body.payload || body.profile || body;
        name = personFullName(nested);
      }
    } catch { /* optional */ }
  }

  if (name) personNameCache.set(key, { name, at: Date.now() });
  return name;
}

function cachedPersonName(guid) {
  const cached = personNameCache.get(String(guid || '').toLowerCase());
  if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1000) return cached.name;
  return '';
}

const nameResolutionInFlight = new Set();

function resolveNamesInBackground(items) {
  const pending = items.filter((item) => {
    const key = String(item.personId || '').toLowerCase();
    return !item.name && key && !nameResolutionInFlight.has(key);
  });
  if (!pending.length) return;
  let cursor = 0;
  const workers = Array.from({ length: Math.min(8, pending.length) }, async () => {
    while (cursor < pending.length) {
      const item = pending[cursor++];
      const key = String(item.personId || '').toLowerCase();
      nameResolutionInFlight.add(key);
      try {
        await resolvePersonName(item.personId);
      } finally {
        nameResolutionInFlight.delete(key);
      }
    }
  });
  Promise.allSettled(workers).catch(() => {});
}

async function resolveNames(items) {
  const pending = items.filter((item) => !item.name && item.personId);
  const limit = 40;
  const slice = pending.slice(0, limit);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(8, slice.length) }, async () => {
    while (cursor < slice.length) {
      const item = slice[cursor++];
      item.name = await resolvePersonName(item.personId);
    }
  });
  await Promise.allSettled(workers);
  return items;
}

function stripHtml(value) {
  return String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function namedValue(source) {
  if (!source) return '';
  if (typeof source === 'string') return source;
  return source.value || source.name || source.title || '';
}

async function loadGamification() {
  if (!session.contingentGuid) return null;
  try {
    const profile = await meshRequest('/api/gamification/v1/profiles', {
      query: { personId: session.contingentGuid },
      timeout: 10000,
    });
    if (!profile.ok || !profile.data) return null;
    return profile.data;
  } catch {
    return null;
  }
}

function dateKeyNow() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function currentMonthRange() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const year = now.getFullYear();
  const month = now.getMonth();
  const lastDay = new Date(year, month + 1, 0).getDate();
  return {
    begin: `${year}-${pad(month + 1)}-01`,
    end: `${year}-${pad(month + 1)}-${pad(lastDay)}`,
  };
}

function fullPersonName(source) {
  if (!source) return '';
  return [source.firstName || source.first_name, source.lastName || source.last_name]
    .filter(Boolean).join(' ') || source.name || '';
}

function mapGiftWork(item) {
  const materials = Array.isArray(item.materials) ? item.materials : [];
  const materialId = materials
    .map((material) => material.externalId || material.id)
    .find(Boolean) || '';
  const state = String(item.state || '');
  const completed = state === 'WON' || item.isCompleted === true;
  const canClaim = state === 'ACCESSIBLE' && item.isPointsAvailable === true;
  const subtype = item.workSubType && item.workSubType.id;
  const status = state
    ? (state === 'ACCESSIBLE' ? (canClaim ? 'pending' : materialId ? 'incomplete' : 'completed') : 'completed')
    : (item.isCompleted === true ? 'completed' : materialId ? 'incomplete' : 'pending');
  return {
    id: String(item.id || ''),
    name: item.name || item.title || 'Задание за звёзды',
    description: stripHtml(item.description || ''),
    points: Number(item.points || item.coinsCount || 0),
    status,
    canClaim,
    canLaunch: !completed && state === 'ACCESSIBLE' && Boolean(materialId),
    available: state === 'ACCESSIBLE',
    period: subtype === 1 ? 'Задание дня' : subtype ? 'Задание недели' : '',
    materialId,
    image: item.imageUrl || '',
  };
}

async function loadGiftWorks(gamificationId) {
  if (!gamificationId) return [];
  // The Android client filters gamification works by classLevelId (parallel),
  // not classUnitId. Using the class group ID can silently return no quests.
  const parallelIds = session.classLevelId ? [session.classLevelId] : null;
  const requestFor = (states) => meshRequest(
    `/api/gamification/v1/profiles/${encodeURIComponent(gamificationId)}/works/search`,
    {
      method: 'POST',
      body: {
        pagination: { pageNumber: 1, pageSize: 20 },
        filters: { states, workTypeIds: [0], parallelIds },
      },
      timeout: 12000,
    }
  );
  const results = await Promise.allSettled([requestFor(['ACCESSIBLE']), requestFor(['WON'])]);
  const items = [];
  for (const result of results) {
    if (result.status === 'fulfilled' && result.value.ok) {
      items.push(...collectArray(result.value.data, ['content', 'items', 'data']));
    }
  }
  const seen = new Set();
  return items
    .filter((item) => {
      const id = String(item.id || '');
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .map(mapGiftWork);
}

/* ------------------------------------------------------------------ */
/* CDZ (uchebnik.mos.ru) read-only session + question export           */
/* ------------------------------------------------------------------ */

const CDZ_BASE = 'https://uchebnik.mos.ru';
const CDZ_SCHOOL = 'https://school.mos.ru';
const CDZ_USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64; rv:160.0) Gecko/20100101 Firefox/160.0';
const CDZ_SCOPE = 'email phone profile oic_given_name oic_family_name oic_middle_name oic_birthdate';

function cdzHasSessionCookies(jar) {
  return Boolean(jar.get('Session-Id-External') && jar.get('Session-Eom-Profile'));
}

function cdzQuery(params) {
  return Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
}

function cdzMetaRefreshUrl(html) {
  const head = String(html || '').match(/<meta[^>]+http-equiv\s*=\s*["']?refresh["']?[^>]*content\s*=\s*["']([^"']+)["']/i)?.[1]
    || String(html || '').match(/<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]*http-equiv\s*=\s*["']?refresh["']?/i)?.[1];
  if (!head) return '';
  const url = head.match(/url\s*=\s*(.+)$/i)?.[1]?.trim() || '';
  return url.replace(/&amp;/g, '&');
}

function cdzIsUchebnikAuth(url) {
  try {
    const parsed = new URL(url);
    return parsed.host === 'uchebnik.mos.ru' && parsed.pathname.startsWith('/authenticate');
  } catch {
    return false;
  }
}

async function cdzRequest(jar, url, options = {}) {
  const headers = {
    'User-Agent': CDZ_USER_AGENT,
    'Accept-Language': 'ru-RU,ru;q=0.9',
    ...(options.headers || {}),
  };
  const host = (() => { try { return new URL(url).host; } catch { return ''; } })();
  const bearer = jar.get('aet') || jar.get('auth_token');
  if ((host.includes('school.mos.ru') || host.includes('login.mos.ru')) && bearer) {
    headers.Authorization = `Bearer ${bearer}`;
  }
  if (jar.size) headers.Cookie = qrCookieHeader(jar);
  const response = await fetchWithTimeout(url, {
    method: options.method || 'GET',
    headers,
    body: options.body,
    redirect: 'manual',
  });
  qrStoreCookies(jar, response);
  const text = await response.text().catch(() => '');
  return {
    status: response.status,
    location: response.headers.get('location') || '',
    text,
  };
}

function cdzLooksLikeJwt(value) {
  return typeof value === 'string' && value.split('.').length === 3 && value.length > 40;
}

function cdzParseRefresh(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  if (cdzLooksLikeJwt(text)) return { token: text, profileId: '' };
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed === 'string' && cdzLooksLikeJwt(parsed)) return { token: parsed, profileId: '' };
    if (parsed && typeof parsed === 'object') {
      const token = String(parsed.accessTokenEom || '').trim();
      return { token, profileId: String(parsed.profileId || '') };
    }
  } catch { /* not JSON */ }
  return null;
}

async function cdzBootstrap(jar) {
  if (!jar.size) return null;
  const state = `${Date.now()}${Math.random().toString(16).slice(2)}`;
  const redirect = `${CDZ_BASE}/authenticate?${cdzQuery({ backurl: '/exam/', role: 'student', rgn: '77' })}`;
  let current = `${CDZ_SCHOOL}/v1/oauth/sudir/authorize?${cdzQuery({
    client_id: 'library',
    scope: CDZ_SCOPE,
    response_type: 'code',
    response_mode: 'query',
    redirect_uri: redirect,
    state,
  })}`;
  let freshCode = '';
  let freshState = '';
  for (let hop = 0; hop < 8; hop += 1) {
    const response = await cdzRequest(jar, current, {
      headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
    });
    if (response.status < 200 || response.status > 399) return null;
    const next = response.location || cdzMetaRefreshUrl(response.text);
    if (!next) return null;
    let resolved;
    try { resolved = new URL(next, current).toString(); } catch { return null; }
    if (cdzIsUchebnikAuth(resolved)) {
      try {
        const query = new URL(resolved).searchParams;
        freshCode = query.get('code') || '';
        freshState = query.get('state') || '';
      } catch { return null; }
      break;
    }
    current = resolved;
  }
  if (!freshCode || freshState !== state) return null;
  const callbackUrl = `${CDZ_BASE}/acl/api/session/callback?${cdzQuery({
    state: freshState,
    code: freshCode,
    rgn: '77',
    aupd_current_role: 'student',
  })}`;
  const callback = await cdzRequest(jar, callbackUrl, {
    headers: { Accept: 'application/json, text/plain, */*' },
  });
  if (callback.status < 200 || callback.status > 299) return null;
  const parsed = cdzParseRefresh(callback.text);
  return parsed ? { token: parsed.token, jar } : { token: '', jar };
}

async function cdzRefresh(jar, referer) {
  const response = await cdzRequest(jar, `${CDZ_BASE}/acl/api/session/v2/refresh`, {
    method: 'POST',
    body: 'null',
    headers: {
      Accept: 'application/json;charset=UTF-8',
      'Content-Type': 'application/json',
      'X-Mes-Subsystem': 'testw',
      Origin: CDZ_BASE,
      Referer: referer || `${CDZ_BASE}/exam/`,
    },
  });
  if (response.status < 200 || response.status > 299) return null;
  return cdzParseRefresh(response.text);
}

function cdzJwtClaims(token) {
  try {
    const part = String(token || '').split('.')[1] || '';
    const padded = part + '='.repeat((4 - (part.length % 4)) % 4);
    return JSON.parse(Buffer.from(padded, 'base64url').toString('utf8'));
  } catch {
    return {};
  }
}

function jwtExpiresAt(token) {
  const claims = cdzJwtClaims(token);
  const exp = Number(claims.exp || 0);
  return exp > 0 ? exp * 1000 : 0;
}

function refreshDeadline() {
  const times = [];
  const meshExp = jwtExpiresAt(session.meshToken);
  if (meshExp) times.push(meshExp);
  if (session.mosExpiresAt) times.push(Number(session.mosExpiresAt));
  return times.length ? Math.min(...times) : 0;
}

async function cdzEnsureSession(referer = '') {
  const cached = cdzSessionCache;
  if (cached.auth && cached.cookies && Date.now() - cached.at < 10 * 60 * 1000) {
    const cachedExp = jwtExpiresAt(cached.auth.token);
    if (!cachedExp || cachedExp - Date.now() > 5 * 60 * 1000) {
      return { jar: new Map(Object.entries(cached.cookies)), auth: cached.auth };
    }
  }
  const jar = new Map(Object.entries(session.qrCookies || {}));
  if (!jar.size && session.meshToken) {
    jar.set('aupd_token', session.meshToken);
  }
  if (!jar.size) {
    throw new Error('Нет cookie-сессии МЭШ для ЦДЗ. Войди через QR-код в приложении.');
  }

  let token = '';
  let profileOverride = '';
  if (cdzHasSessionCookies(jar)) {
    const refreshed = await cdzRefresh(jar, referer).catch(() => null);
    if (refreshed?.token) token = refreshed.token;
    if (refreshed?.profileId) profileOverride = refreshed.profileId;
  }
  if (!token) {
    jar.delete('Session-Id-External');
    jar.delete('Session-Eom-Profile');
    const boot = await cdzBootstrap(jar).catch(() => null);
    if (boot?.token) token = boot.token;
    const refreshed = await cdzRefresh(jar, referer).catch(() => null);
    if (refreshed?.token) token = refreshed.token;
    if (refreshed?.profileId) profileOverride = refreshed.profileId;
  }
  token = token || jar.get('aupd_token') || session.meshToken || '';
  if (!token) throw new Error('Не удалось поднять сессию uchebnik.mos.ru. Войди заново через QR.');

  const claims = cdzJwtClaims(token);
  const profiles = Array.isArray(claims.prf) ? claims.prf.filter((item) => item && typeof item === 'object') : [];
  const profile = profiles.find((item) => String(item.id) === String(profileOverride))
    || profiles.find((item) => item.type === 'student')
    || profiles[0];
  const profileId = String(profileOverride || profile?.id || session.studentId || session.profileId || '');
  const auth = {
    token,
    userId: String(claims.usr || claims.sub || jar.get('obr_id') || ''),
    profileId,
    profileJson: profile && profile.id ? JSON.stringify(profile) : JSON.stringify({ id: profileId, type: 'student' }),
  };
  cdzSessionCache.cookies = Object.fromEntries(jar.entries());
  cdzSessionCache.auth = auth;
  cdzSessionCache.at = Date.now();
  return { jar, auth };
}

async function cdzWithRetry(referer, fn) {
  let ctx = await cdzEnsureSession(referer);
  try {
    return await fn(ctx);
  } catch (error) {
    if (error?.status !== 401) throw error;
    // The EOM JWT expired mid-flight: drop the cached session, rebuild it and retry once.
    cdzSessionCache.cookies = null;
    cdzSessionCache.auth = null;
    cdzSessionCache.at = 0;
    ctx = await cdzEnsureSession(referer);
    return fn(ctx);
  }
}

function cdzApiHeaders(auth, jar, referer, contentType = 'application/json') {
  const headers = {
    'User-Agent': CDZ_USER_AGENT,
    Accept: 'application/json;charset=UTF-8',
    'User-Id': auth.userId,
    'Profile-Id': auth.profileId,
    Profile: auth.profileJson,
    Authorization: `Bearer ${auth.token}`,
    'X-Mes-Subsystem': 'testw',
    Origin: CDZ_BASE,
    Referer: referer || `${CDZ_BASE}/exam/`,
  };
  if (contentType) headers['Content-Type'] = contentType;
  if (jar.size) headers.Cookie = qrCookieHeader(jar);
  return headers;
}

async function cdzApiGet(pathname, jar, auth, referer) {
  const response = await cdzRequest(jar, `${CDZ_BASE}${pathname}`, {
    headers: cdzApiHeaders(auth, jar, referer),
  });
  if (response.status < 200 || response.status > 299) {
    const details = stripHtml(response.text || '').slice(0, 240);
    const error = new Error(`uchebnik вернул HTTP ${response.status}${details ? ` · ${details}` : ''} (${pathname})`);
    error.status = response.status;
    throw error;
  }
  try { return JSON.parse(response.text); } catch { return null; }
}

async function cdzApiPost(pathname, body, jar, auth, referer) {
  const response = await cdzRequest(jar, `${CDZ_BASE}${pathname}`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: cdzApiHeaders(auth, jar, referer),
  });
  if (response.status < 200 || response.status > 299) {
    const details = stripHtml(response.text || '').slice(0, 240);
    const error = new Error(`uchebnik вернул HTTP ${response.status}${details ? ` · ${details}` : ''} (${pathname})`);
    error.status = response.status;
    throw error;
  }
  try { return JSON.parse(response.text); } catch { return null; }
}

function cdzPageParams(startUrl) {
  const params = new Map();
  try {
    const query = new URL(startUrl).searchParams;
    for (const [key, value] of query.entries()) params.set(key, value);
  } catch { /* ignore */ }
  return params;
}

function cdzDerivePageUrl(startUrl) {
  const params = cdzPageParams(startUrl);
  const activity = params.get('activity_url') || '';
  params.delete('activity_url');
  const rest = [...params.entries()]
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
  if (activity && /^https?:\/\//i.test(activity)) {
    return rest ? `${activity}?${rest}` : activity;
  }
  return startUrl;
}

function cdzChallengeOf(url) {
  return String(url || '').match(/\/exam\/challenge\/(\d+)/)?.[1] || '';
}

function cdzLetter(index) {
  let value = index;
  let result = '';
  do {
    result = String.fromCharCode(97 + (value % 26)) + result;
    value = Math.floor(value / 26) - 1;
  } while (value >= 0);
  return result;
}

function cdzBlockText(blocks) {
  if (!Array.isArray(blocks)) return '';
  const parts = [];
  for (const block of blocks) {
    if (!block || typeof block !== 'object') continue;
    if (typeof block.text === 'string' && block.text.trim()) parts.push(stripHtml(block.text));
    if (typeof block.content === 'string' && block.content.trim() && !/^https?:/i.test(block.content)) {
      parts.push(stripHtml(block.content));
    }
    if (typeof block.description === 'string' && block.description.trim()) parts.push(stripHtml(block.description));
    if (Array.isArray(block.content)) parts.push(cdzBlockText(block.content));
    if (Array.isArray(block.question_elements)) parts.push(cdzBlockText(block.question_elements));
  }
  return parts.filter(Boolean).join('\n').trim();
}

function cdzBlockImages(blocks) {
  if (!Array.isArray(blocks)) return [];
  const urls = [];
  for (const block of blocks) {
    if (!block || typeof block !== 'object') continue;
    const type = String(block.type || '');
    const atomic = String(block.atomic_type || '');
    if (type === 'content/atomic' || atomic === 'image') {
      const raw = block.relative_url || block.preview_url || block.url || '';
      if (raw && /^https?:/i.test(raw)) urls.push(raw);
      else if (raw) urls.push(`${CDZ_BASE}${raw.startsWith('/') ? '' : '/'}${raw}`);
    }
    if (Array.isArray(block.content)) urls.push(...cdzBlockImages(block.content));
  }
  return [...new Set(urls)];
}

function cdzBlockLinks(blocks, out = []) {
  if (!Array.isArray(blocks)) return out;
  for (const block of blocks) {
    if (!block || typeof block !== 'object') continue;
    for (const key of ['url', 'href', 'link']) {
      const value = block[key];
      if (typeof value === 'string' && /^https?:\/\//i.test(value.trim())) out.push(value.trim());
    }
    for (const key of ['content', 'text']) {
      const value = block[key];
      if (typeof value === 'string') {
        const matches = value.match(/https?:\/\/[^\s<>"')]+/gi) || [];
        for (const match of matches) out.push(match);
      }
    }
    if (Array.isArray(block.content)) cdzBlockLinks(block.content, out);
    if (Array.isArray(block.question_elements)) cdzBlockLinks(block.question_elements, out);
  }
  return out;
}

function cdzOptionLinks(option) {
  const out = [];
  if (!option || typeof option !== 'object') return out;
  for (const key of ['url', 'href', 'link']) {
    if (typeof option[key] === 'string' && /^https?:\/\//i.test(option[key].trim())) out.push(option[key].trim());
  }
  if (Array.isArray(option.content)) cdzBlockLinks(option.content, out);
  return out;
}

function cdzOptions(answer) {
  const options = Array.isArray(answer?.options) ? answer.options : [];
  return options.map((option, index) => {
    const text = cdzBlockText(option?.content) || stripHtml(option?.text || '');
    const images = cdzBlockImages(option?.content);
    const links = cdzOptionLinks(option);
    return {
      option: cdzLetter(index),
      id: option?.id || '',
      text,
      type: String(option?.type || ''),
      groupId: String(option?.group_id || ''),
      isGroup: String(option?.type || '') === 'option_type/group',
      ...(images.length ? { images } : {}),
      ...(links.length ? { links: [...new Set(links)] } : {}),
    };
  }).filter((option) => option.id || option.text);
}

function cdzFindTaskArrays(value, out = []) {
  if (!value || typeof value !== 'object') return out;
  if (Array.isArray(value.challenge_test_groups)) out.push(value.challenge_test_groups);
  if (Array.isArray(value.results)) out.push(value.results);
  if (Array.isArray(value.challenge_tasks)) out.push([{ challenge_tasks: value.challenge_tasks }]);
  for (const child of Object.values(value)) {
    if (child && typeof child === 'object') cdzFindTaskArrays(child, out);
  }
  return out;
}

function cdzNormalizeTasks(rawGroups) {
  const tasks = [];
  for (const group of Array.isArray(rawGroups) ? rawGroups : []) {
    const list = Array.isArray(group?.challenge_tasks) ? group.challenge_tasks : [];
    for (const task of list) {
      if (!task || typeof task !== 'object') continue;
      if (Number(task.id || 0) <= 0) continue;
      tasks.push({
        task,
        group: Number(group.test_group_num || 0),
        groupIndex: Number(group.group_index || 0),
        order: Number(task.task_order || tasks.length),
      });
    }
  }
  tasks.sort((a, b) => a.group - b.group || a.groupIndex - b.groupIndex || a.order - b.order);
  return tasks.map((entry, index) => {
    const task = entry.task;
    const answer = task.answer && typeof task.answer === 'object' ? task.answer : {};
    const type = String(answer['answer.type'] || answer.type || '');
    return {
      id: Number(task.id || 0),
      number: index + 1,
      type,
      question: cdzBlockText(task.question_elements) || stripHtml(task.question || ''),
      images: cdzBlockImages(task.question_elements),
      links: [...new Set(cdzBlockLinks(task.question_elements))],
      options: cdzOptions(answer),
      rawAnswer: answer,
      serverAnswer: task.user_answer && typeof task.user_answer === 'object' ? task.user_answer : null,
    };
  });
}


async function cdzCollectTasks(startUrl, jar, auth) {
  const pageUrl = cdzDerivePageUrl(startUrl);
  const challenge = cdzChallengeOf(pageUrl) || cdzChallengeOf(startUrl);
  if (!challenge) throw new Error('В ссылке запуска нет задания ЦДЗ.');

  try {
    const info = await cdzApiGet(`/webtests/exam/rest/secure/challenge/${challenge}/info`, jar, auth, pageUrl);
    const infoTasks = cdzFindTaskArrays(info).flatMap((groups) => cdzNormalizeTasks(groups));
    if (infoTasks.length) return { challenge, pageUrl, tasks: infoTasks, source: 'info', started: false };
  } catch { /* metadata often returns 500, continue */ }

  try {
    const mine = await cdzApiGet(`/webtests/exam/rest/secure/challenge/${challenge}/assignments/my`, jar, auth, pageUrl);
    const contextId = Number(mine?.assignment?.assignment_context_id || 0);
    if (contextId > 0) {
      const history = await cdzApiGet(`/webtests/exam/rest/secure/challenge/assignment/context/${contextId}/result`, jar, auth, pageUrl);
      const historyTasks = cdzFindTaskArrays(history).flatMap((groups) => cdzNormalizeTasks(groups));
      if (historyTasks.length) return { challenge, pageUrl, tasks: historyTasks, source: 'result', started: false };

      const attempts = [];
      for (const group of Array.isArray(history?.user_results) ? history.user_results : []) {
        for (const attempt of Array.isArray(group?.attempts) ? group.attempts : []) attempts.push(attempt);
      }
      const attemptId = Number(attempts[0]?.attempt_id || attempts[0]?.id || 0);
      if (attemptId > 0) {
        const result = await cdzApiGet(`/webtests/exam/rest/secure/challenge/${challenge}/attempt/${attemptId}/result`, jar, auth, pageUrl);
        const resultTasks = cdzFindTaskArrays(result).flatMap((groups) => cdzNormalizeTasks(groups));
        if (resultTasks.length) return { challenge, pageUrl, tasks: resultTasks, source: 'result', started: false };
      }
    }
  } catch { /* no previous result */ }

  // Last resort: start a new attempt to read the questions. The attempt is
  // left untouched; answers are never sent from the export flow.
  const params = cdzPageParams(pageUrl);
  const personId = session.personId || session.studentId || session.profileId || 0;
  const actor = JSON.stringify({ objectType: 'Agent', account: { name: `77:${personId}` } });
  const attempt = await cdzApiPost(`/webtests/exam/rest/secure/challenge/${challenge}/start-attempt`, {
    actorParam: actor,
    registrationParam: params.get('registration') || '',
    activityIdParam: params.get('activityId') || `${CDZ_BASE}/exam/challenge/${challenge}`,
    resultOverviewUrl: `${CDZ_BASE}/exam/challenge/${challenge}/attempt/{attemptId}`,
    resultManagementUrl: `${CDZ_BASE}/exam/challenge/${challenge}/context/{assignmentContextId}/attempt/{attemptId}`,
    context: params.get('context') || '',
    contextCorrupted: false,
  }, jar, auth, pageUrl);
  const attemptTasks = cdzFindTaskArrays(attempt).flatMap((groups) => cdzNormalizeTasks(groups));
  if (!attemptTasks.length) throw new Error('В задании ЦДЗ не удалось найти вопросы.');
  return { challenge, pageUrl, tasks: attemptTasks, source: 'attempt', started: true };
}

function cdzPromptText(title, questions) {
  const json = JSON.stringify({ title, questions }, null, 2);
  const links = [...new Set(questions.flatMap((question) => question.links || []))];
  const linksBlock = links.length
    ? `\n\nСсылки на материалы задания:\n${links.map((link, index) => `${index + 1}. ${link}`).join('\n')}`
    : '';
  return `Реши, пожалуйста, задания из ЦДЗ («${title || 'ЦДЗ'}»). Подумай очень хорошо. Дай краткие ответы по списку и стопроцентно верные ответы.\n\nЗадания в JSON:\n${json}${linksBlock}`;
}

function buildCdzPayload(title, collected) {
  const questions = collected.tasks.map((task) => ({
    number: task.number,
    type: task.type,
    question: task.question,
    ...(task.images.length ? { images: task.images } : {}),
    ...(task.links?.length ? { links: task.links } : {}),
    ...(task.options.length ? { options: task.options.map(({ isGroup, groupId, type, ...option }) => ({
      ...option,
      ...(isGroup ? { group: true } : {}),
    })) } : {}),
  }));
  const links = [...new Set(questions.flatMap((question) => question.links || []))];
  return {
    ok: true,
    title,
    challenge: collected.challenge,
    source: collected.source,
    attemptStarted: collected.started,
    questions,
    links,
    json: JSON.stringify({ title, challenge: collected.challenge, questions }, null, 2),
    prompt: cdzPromptText(title, questions),
  };
}

async function collectCdzExport(launchUrl, title) {
  const { jar, auth } = await cdzEnsureSession(launchUrl);
  const collected = await cdzCollectTasks(launchUrl, jar, auth);
  return buildCdzPayload(title, collected);
}

/* --- Native CDZ solver: start attempt, save answers, finish ---------- */

async function cdzApiMultipart(pathname, body, contentType, jar, auth, referer) {
  const headers = cdzApiHeaders(auth, jar, referer, contentType);
  const response = await fetchWithTimeout(`${CDZ_BASE}${pathname}`, {
    method: 'POST',
    headers,
    body,
  });
  qrStoreCookies(jar, response);
  const text = await response.text().catch(() => '');
  if (response.status < 200 || response.status > 299) {
    const details = stripHtml(text).slice(0, 200);
    const error = new Error(`uchebnik вернул HTTP ${response.status}${details ? ` · ${details}` : ''} (${pathname})`);
    error.status = response.status;
    throw error;
  }
  try { return JSON.parse(text || '{}'); } catch { return {}; }
}

function cdzStartAttemptPayload(challenge, pageUrl) {
  const params = cdzPageParams(pageUrl);
  const personId = session.personId || session.studentId || session.profileId || 0;
  const actor = JSON.stringify({ objectType: 'Agent', account: { name: `77:${personId}` } });
  return {
    actorParam: actor,
    registrationParam: params.get('registration') || '',
    activityIdParam: params.get('activityId') || `${CDZ_BASE}/exam/challenge/${challenge}`,
    resultOverviewUrl: `${CDZ_BASE}/exam/challenge/${challenge}/attempt/{attemptId}`,
    resultManagementUrl: `${CDZ_BASE}/exam/challenge/${challenge}/context/{assignmentContextId}/attempt/{attemptId}`,
    context: params.get('context') || '',
    contextCorrupted: false,
  };
}

function cdzAttemptId(attempt) {
  return Number(attempt?.challenge_attempt_id || attempt?.attempt_id || attempt?.id || 0);
}

function cdzSolveTasks(attempt) {
  return cdzFindTaskArrays(attempt).flatMap((groups) => cdzNormalizeTasks(groups));
}

function cdzCleanSolveTask(task) {
  return {
    id: task.id,
    number: task.number,
    type: task.type,
    question: task.question,
    images: task.images,
    links: task.links || [],
    options: task.options,
    serverAnswer: task.serverAnswer || null,
  };
}

async function resolveCdzLaunch(body) {
  const source = String(body?.source || '').trim();
  const id = String(body?.id || '').trim();
  if (!id) throw new Error('Не выбрано задание.');
  if (source === 'work') {
    const work = await loadGiftWork(id);
    if (!work) throw new Error('Задание не найдено в списке МЭШ.');
    if (!work.materialId) throw new Error('У задания нет ЦДЗ-материала.');
    const url = await resolveWorkLaunchUrl(work);
    return { url, title: work.name || 'ЦДЗ' };
  }
  if (source === 'homework') {
    const item = await loadHomeworkItem(id);
    if (!item) throw new Error('Домашнее задание не найдено.');
    const materialId = String(body?.materialId || body?.material_id || '').trim()
      || item.digital_materials?.[0]?.material_id
      || item.materials?.[0]?.material_id
      || '';
    const launch = await resolveHomeworkLaunch(item, materialId);
    const title = `${launch.test?.title || item.subject_name || 'ЦДЗ'}${item.subject_name ? ` · ${item.subject_name}` : ''}`;
    return { url: launch.url, title: launch.test?.title || title };
  }
  throw new Error('Неизвестный источник задания.');
}

function meshLaunchHeaders(profileId) {
  return {
    Authorization: `Bearer ${session.meshToken}`,
    'Auth-Token': session.meshToken,
    'Profile-Id': String(profileId || session.profileId || 0),
    'x-mes-subsystem': MESH_SUBSYSTEM,
    'client-type': MESH_CLIENT_TYPE,
    'x-mes-role': 'student',
    Accept: 'application/json',
    'Accept-Language': 'ru',
  };
}

function launchProfileIds() {
  return [...new Set([session.profileId, session.studentId, session.personId]
    .map((value) => Number(value) || 0)
    .filter((value) => value > 0)
    .map(String))];
}

function launchCandidateLooksValid(candidate) {
  const text = String(candidate || '').trim();
  return Boolean(text) && !text.startsWith('<') && /^(https?:\/\/|\/\/|\/)/i.test(text);
}

async function fetchLaunchCandidate(launchUrl) {
  let lastStatus = 0;
  for (const profileId of launchProfileIds()) {
    const response = await fetchWithTimeout(launchUrl.toString(), {
      method: 'GET',
      headers: meshLaunchHeaders(profileId),
      redirect: 'manual',
    });
    lastStatus = response.status;
    const location = (response.headers.get('location') || '').trim();
    const bodyText = await response.text().catch(() => '');
    let candidate = location;
    if (!candidate && bodyText.trim().startsWith('{')) {
      const parsed = parseJson(bodyText);
      candidate = String(parsed?.url || parsed?.link || '').trim();
    }
    if (!candidate) candidate = bodyText.trim();
    if (launchCandidateLooksValid(candidate)) {
      let absolute = '';
      try { absolute = new URL(candidate, MESH_API_BASE).toString(); } catch { absolute = ''; }
      if (/^https?:\/\//i.test(absolute)) return absolute;
    }
    // Only auth errors are worth retrying with another profile id.
    if (![401, 403].includes(response.status)) break;
  }
  throw new Error(`МЭШ не вернул ссылку на задание (HTTP ${lastStatus || '—'}).`);
}

async function resolveWorkLaunchUrl(work) {
  if (!work?.materialId) throw new Error('У задания нет материала для запуска.');
  const launchUrl = new URL(MESH_API_BASE + rewriteCollegePath('/api/ej/partners/v1/homeworks/launch'));
  launchUrl.searchParams.set('material_id', work.materialId);
  launchUrl.searchParams.set('work_id', work.id);
  return fetchLaunchCandidate(launchUrl);
}

/* --- Homework CDZ materials ---------------------------------------- */

const DIGITAL_TEST_TYPES = new Set([
  'kim_variant', 'test_specification', 'test_spec', 'test', 'final_test', 'functional_grammar_test',
]);

const LESSON_SCENARIO_TYPES = new Set([
  'lesson_template', 'lesson_template_meeting', 'lesson_template_thematic', 'interactive_presentation',
  'composed_document', 'illustration_abstract', 'video_lesson', 'workbook', 'self_education', 'spec',
  'game_app', 'laboratory', 'laboratory_exercise',
]);

function materialIsExplicitTest(type, typeName, actionId) {
  if (Number(actionId) === 1) return true;
  const normType = String(type || '').trim().toLowerCase();
  const normTypeName = String(typeName || '').trim().toLowerCase();
  return DIGITAL_TEST_TYPES.has(normType)
    || /test|digital_teacher|smart_task|partner|fizikon|physicon/.test(normType)
    || /тест|кратковремен|цдз|цифровой учитель|облак[аи] знаний|физкон/.test(normTypeName);
}

function materialIsDigitalTest({ isHomework, selectedMode, type, typeName, actionName, title, actionId }) {
  if (materialIsExplicitTest(type, typeName, actionId)) return true;
  const mode = String(selectedMode || '').trim().toLowerCase();
  if (mode === 'homework_creation') return false;
  if (LESSON_SCENARIO_TYPES.has(String(type || '').trim().toLowerCase())) return false;
  if (String(actionName || '').toLowerCase().includes('изучить')) return false;
  if (!isHomework) return false;
  if (mode === 'execute') return true;
  const haystack = `${title || ''} ${typeName || ''} ${actionName || ''}`.toLowerCase();
  return /тест|цифровой учитель|пройти|выполнить/.test(haystack);
}

function normalizeMaterialLink(raw) {
  const link = String(raw || '').trim();
  if (!link) return '';
  if (link.startsWith('//')) return `https:${link}`;
  if (/^\/(cms|exam|catalogue)/i.test(link)) return `https://uchebnik.mos.ru${link}`;
  if (link.startsWith('/')) return `${MESH_API_BASE}${link}`;
  return /^https?:\/\//i.test(link) ? link : '';
}

function launchUrlFromMaterial(material) {
  const urls = Array.isArray(material?.urls) ? material.urls.filter((item) => item && item.url) : [];
  const pick = (type) => urls.find((item) => item.type === type);
  const chosen = pick('launch') || pick('player') || pick('view') || urls[0];
  return normalizeMaterialLink(chosen?.url);
}

async function fetchAdditionalMaterials(refs, homeworkEntryStudentId) {
  const materials = (Array.isArray(refs) ? refs : [])
    .filter((ref) => ref && ref.material_id)
    .map((ref) => ({
      uuid: String(ref.material_id),
      selected_mode: String(ref.mode || 'learn'),
      purpose: 'for_home',
      ...(homeworkEntryStudentId ? { homework_entry_student_id: Number(homeworkEntryStudentId) } : {}),
    }));
  if (!materials.length) return [];
  const response = await meshRequest('/api/family/materials/v1/additional_materials', {
    method: 'POST',
    body: { materials },
    subsystem: 'familymp',
    headers: { 'x-mes-globalroleid': MESH_COLLEGE ? '2' : '1' },
  });
  if (!response.ok) return [];
  const list = response.data?.additional_materials;
  return Array.isArray(list) ? list : [];
}

async function resolveHomeworkTests(item) {
  if (!item) return [];
  const entryStudentId = Number(item.homework_entry_student_id || item.id || 0) || 0;
  const fallbackEntryId = Number(item.homework_entry_id || 0) || entryStudentId;
  const refs = Array.isArray(item.materials) ? item.materials : [];
  const additional = await fetchAdditionalMaterials(refs, entryStudentId).catch(() => []);
  const tests = [];
  const seen = new Set();

  for (const wrapper of additional) {
    const isHomework = String(wrapper?.purpose || '').trim().toLowerCase() !== 'for_lesson';
    for (const group of Array.isArray(wrapper?.material_groups) ? wrapper.material_groups : []) {
      const mode = String(group?.selected_mode || '');
      const entryId = Number(group?.homework_entry_student_id || 0) || fallbackEntryId || null;
      for (const material of Array.isArray(group?.materials) ? group.materials : []) {
        const uuid = String(material?.uuid || '').trim();
        if (!uuid || seen.has(uuid)) continue;
        if (!materialIsDigitalTest({
          isHomework,
          selectedMode: mode,
          type: material?.type,
          typeName: material?.type_name,
          actionName: material?.action_name,
          title: material?.title,
          actionId: material?.action_id,
        })) continue;
        const launchUrl = launchUrlFromMaterial(material);
        if (!launchUrl) continue;
        seen.add(uuid);
        tests.push({
          material_id: uuid,
          title: String(material?.title || '').trim() || 'Цифровое задание',
          type: String(material?.type || ''),
          type_name: String(material?.type_name || '').trim() || 'ЦДЗ',
          action_name: String(material?.action_name || '').trim(),
          homework_entry_id: entryId,
          launch_url: launchUrl,
        });
      }
    }
  }

  // Last resort when the details endpoint is unavailable: trust execute-mode refs.
  if (!tests.length) {
    for (const ref of refs) {
      if (!/execute/i.test(String(ref?.mode || ''))) continue;
      const uuid = String(ref?.material_id || '').trim();
      if (!uuid || seen.has(uuid)) continue;
      seen.add(uuid);
      tests.push({
        material_id: uuid,
        title: 'Цифровое задание',
        type: '',
        type_name: 'ЦДЗ',
        action_name: '',
        homework_entry_id: fallbackEntryId || null,
        launch_url: '',
      });
    }
  }

  return tests;
}

async function resolveHomeworkLaunch(item, materialId) {
  if (!item) throw new Error('Домашнее задание не найдено.');
  const tests = await resolveHomeworkTests(item);
  if (!tests.length) throw new Error('У задания нет ЦДЗ.');
  const wanted = String(materialId || '');
  const test = (wanted && tests.find((entry) => entry.material_id === wanted)) || tests[0];
  if (test.launch_url) return { url: test.launch_url, test, tests };

  const entryIds = [...new Set([
    Number(item.homework_entry_id || 0),
    Number(item.homework_entry_student_id || 0),
    Number(item.id || 0),
  ].filter((value) => value > 0))];
  if (!entryIds.length) throw new Error('У задания нет homework_entry_id для запуска.');

  let lastError = null;
  for (const entryId of entryIds) {
    try {
      const launchUrl = new URL(MESH_API_BASE + rewriteCollegePath('/api/ej/partners/v1/homeworks/launch'));
      launchUrl.searchParams.set('material_id', test.material_id);
      launchUrl.searchParams.set('homework_entry_id', String(entryId));
      return { url: await fetchLaunchCandidate(launchUrl), test, tests };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('Не удалось получить ссылку на ЦДЗ.');
}

async function loadHomeworkItem(id) {
  const data = dataCache || await loadAllData(false);
  return (data?.homework || []).find((item) => String(item.id) === String(id)
    || String(item.homework_entry_student_id) === String(id)
    || String(item.homework_entry_id) === String(id)) || null;
}

async function loadGiftWork(id) {
  const gifts = await loadGifts(false).catch(() => null);
  let work = (gifts?.works || []).find((item) => String(item.id) === String(id));
  if (!work) {
    const fresh = await loadGifts(true).catch(() => null);
    work = (fresh?.works || []).find((item) => String(item.id) === String(id));
  }
  return work || null;
}

async function loadGiftLeaders(gamificationId) {
  if (!session.classUid) return [];
  const { begin, end } = currentMonthRange();
  const response = await meshRequest('/api/gamification/v1/persons/rating', {
    method: 'POST',
    body: {
      filters: { classUid: session.classUid, startedAt: begin, endedAt: end },
      pagination: { pageNumber: 1, pageSize: 999 },
      sorting: { orderBy: 'rating', direction: 'ASC' },
    },
    timeout: 12000,
  });
  if (!response.ok) return [];
  const items = collectArray(response.data, ['content', 'items', 'data']);
  const myName = [session.profile?.first_name, session.profile?.last_name].filter(Boolean).join(' ');
  return items.map((item, index) => {
    const name = fullPersonName(item);
    const isMe = Boolean(gamificationId && item.gamificationId === gamificationId) ||
      (myName && name === myName) ||
      (session.studentId && Number(item.profileId) === Number(session.studentId));
    return {
      rank: Number(item.rating || index + 1),
      profileId: Number(item.profileId || 0),
      gamificationId: item.gamificationId || '',
      name: name || 'Ученик',
      spent: Number(item.spentPoints || 0),
      isMe,
    };
  }).sort((a, b) => a.rank - b.rank);
}

async function loadGiftClassmates() {
  if (!session.classUid) return [];
  const response = await meshRequest('/api/gamification/v1/persons/search', {
    method: 'POST',
    body: {
      filters: { classUid: session.classUid },
      sorting: { orderBy: 'firstName', direction: 'ASC' },
    },
    timeout: 12000,
  });
  if (!response.ok) return [];
  return collectArray(response.data, ['content', 'items', 'data'])
    .map((item) => ({
      profileId: Number(item.id || 0),
      gamificationId: item.gamificationId || '',
      name: fullPersonName(item) || 'Ученик',
      receiveAllowed: item.isReceiveRewardsAllowed !== false,
      showAllowed: item.isShowRewardsAllowed !== false,
      birthday: item.isBirthdayToday === true,
    }))
    .filter((item) => item.gamificationId || item.profileId);
}

async function loadGifts(force = false) {
  if (!force && giftCache.data && Date.now() - giftCache.at < 2 * 60 * 1000) return giftCache.data;
  const profile = await loadGamification();
  if (!profile) {
    const empty = {
      profile: null, catalog: [], received: [], works: [], leaders: [], classmates: [],
      available: false, dailyGift: { available: false, amount: 150 },
    };
    giftCache.data = empty;
    giftCache.at = Date.now();
    return empty;
  }
  const gamificationId = profile.gamificationId || '';
  const [catalogResponse, receivedResponse, works, leaders, classmates] = await Promise.all([
    meshRequest('/api/gamification/v1/rewards/search', {
      method: 'POST',
      body: {
        pagination: { pageNumber: 1, pageSize: 60 },
        filters: {
          rewardTypes: ['GIFT'],
          statuses: ['ACTIVE'],
          isEmptyHidden: true,
        },
      },
      timeout: 12000,
    }).catch(() => null),
    gamificationId
      ? meshRequest(`/api/gamification/v1/profiles/${encodeURIComponent(gamificationId)}/rewards`, {
          method: 'POST',
          body: {
            pagination: { pageNumber: 1, pageSize: 40 },
            sorting: { orderBy: 'purchasedAt', direction: 'DESC' },
          },
          timeout: 12000,
        }).catch(() => null)
      : null,
    loadGiftWorks(gamificationId).catch(() => []),
    loadGiftLeaders(gamificationId).catch(() => []),
    loadGiftClassmates().catch(() => []),
  ]);

  const rawCatalog = collectArray(catalogResponse?.data, ['content', 'items', 'data']);
  const catalog = rawCatalog.map((item) => ({
    id: String(item.id || ''),
    name: item.name || item.title || 'Подарок',
    description: stripHtml(item.description || ''),
    cost: Number(item.points || item.cost || item.price || 0),
    image: item.imageUrl || item.iconName || '',
    animation: item.animationUrl || '',
    remaining: item.balance ?? item.remainingStock ?? null,
    unlocked: item.isUnlocked === true,
  })).filter((item) => item.id && item.name);

  const rawReceived = collectArray(receivedResponse?.data, ['data', 'content', 'items']);
  const received = rawReceived.map((item) => ({
    id: item.profileRewardId || item.id || 0,
    name: item.name || 'Подарок',
    comment: item.comment || '',
    from: fullPersonName(item.from),
    to: fullPersonName(item.to),
    anonymous: item.sendingMode === 'PRIVATE',
    image: item.imageUrl || item.animationUrl || '',
    animation: item.animationUrl || '',
    date: item.purchasedAt || '',
  }));

  const spentNow = Number(profile.spentPoints || 0);
  const data = {
    profile: {
      id: profile.id || null,
      gamificationId,
      firstName: profile.firstName || session.profile?.first_name || '',
      lastName: profile.lastName || session.profile?.last_name || '',
      balance: Number(profile.balance || 0),
      spent: spentNow,
      level: Number(profile.level || 1),
      points: Number(profile.points || 0),
      nextLevelXp: Number(profile.nextLevelXp || 0),
    },
    catalog,
    received,
    works,
    leaders,
    classmates,
    dailyGift: {
      available: dailyGiftClaimedOn !== dateKeyNow(),
      amount: 150,
    },
    available: true,
  };
  giftCache.data = data;
  giftCache.at = Date.now();
  return data;
}

function mealOrderTitle(order) {
  const items = Array.isArray(order?.items) ? order.items : [];
  const names = items.map((item) =>
    item?.complex?.name || item?.dish?.name || item?.complex?.title || item?.dish?.title
  ).filter(Boolean);
  return names.join(', ') || (Number(order?.orderType) === 3 ? 'Заказанный обед' : 'Покупка в столовой');
}

function mealRubles(value) {
  const amount = Number(value || 0);
  return Number.isFinite(amount) ? amount / 100 : 0;
}

function normalizeMealMenu(payload, fallbackCategory, fallbackDate) {
  const entries = collectArray(payload, ['items', 'complexes', 'menu', 'payload', 'dishes']);
  const result = [];
  const add = (entry, category) => {
    if (!entry || typeof entry !== 'object') return;
    const rawDishes = Array.isArray(entry.dishes)
      ? entry.dishes
      : Array.isArray(entry.complexItems)
        ? entry.complexItems
        : Array.isArray(entry.items) ? entry.items : [];
    const dishes = rawDishes
      .map((item) => typeof item === 'string' ? item : item?.dish?.name || item?.name || item?.title)
      .filter(Boolean);
    const titleRaw = String(entry.name || entry.title || '').trim();
    if (!titleRaw && !dishes.length) return;
    const title = titleRaw || category;
    result.push({
      date: String(entry.onDate || entry.date || entry.day || fallbackDate).slice(0, 10),
      category,
      title: title || category,
      dishes: [...new Set(dishes)],
      priceRub: entry.price == null && entry.totalPrice == null
        ? null
        : mealRubles(entry.price ?? entry.totalPrice),
    });
  };
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const complexes = Array.isArray(entry.complexes) ? entry.complexes : [];
    if (complexes.length) {
      for (const complex of complexes) add({ ...complex, onDate: complex.onDate || entry.onDate || entry.date }, 'Комплекс');
      continue;
    }
    const addresses = Array.isArray(entry.addresses) ? entry.addresses : [];
    const buffetItems = addresses.flatMap((address) => Array.isArray(address?.items) ? address.items : []);
    if (buffetItems.length) {
      const byCategory = new Map();
      for (const item of buffetItems) {
        const dish = item?.dish || item;
        const name = String(dish?.name || dish?.title || '').trim();
        if (!name) continue;
        const category = String(dish.categoryName || item?.categoryName || 'Буфет').trim();
        if (!byCategory.has(category)) {
          byCategory.set(category, {
            date: String(entry.onDate || entry.date || entry.day || fallbackDate).slice(0, 10),
            category,
            title: category,
            dishes: [],
            priceRub: null,
          });
        }
        byCategory.get(category).dishes.push(name);
      }
      result.push(...[...byCategory.values()].map((item) => ({
        ...item,
        dishes: [...new Set(item.dishes)].slice(0, 10),
      })));
      continue;
    }
    add(entry, entry.categoryName || entry.category || fallbackCategory);
  }
  return result;
}

async function loadMealMenu(kind, personId, today) {
  const clientId = JSON.stringify({ personId });
  const v3Query = new URLSearchParams({
    clientId,
    from: today,
    to: today,
    [kind === 'complexes' ? 'withPreorder' : 'withFoodbox']: 'in',
  });
  const v3 = await meshRequest(`/api/food/meals/v3/menu/${kind}?${v3Query}`, { timeout: 12000 }).catch(() => null);
  if (v3?.ok) return normalizeMealMenu(v3.data, kind === 'complexes' ? 'Комплекс' : 'Буфет', today);

  const v2Query = new URLSearchParams({ onDate: today, personId });
  const v2 = await meshRequest(`/api/meals/v2/menu/${kind === 'complexes' ? 'complexes' : 'buffet'}?${v2Query}`, { timeout: 12000 }).catch(() => null);
  return v2?.ok
    ? normalizeMealMenu(v2.data, kind === 'complexes' ? 'Комплекс' : 'Буфет', today)
    : [];
}

async function loadMeals(force = false) {
  const personId = String(session.contingentGuid || '').trim();
  if (!personId) return { available: false, error: 'В профиле МЭШ не найден идентификатор ученика.' };
  if (!force && mealsCache.data && mealsCache.key === personId && Date.now() - mealsCache.at < 2 * 60 * 1000) {
    return mealsCache.data;
  }

  const today = todayIso();
  const yearStart = academicYearStart();
  const clientIds = JSON.stringify([{ personId }]);
  const clientId = JSON.stringify({ personId });
  const historyQuery = new URLSearchParams({ clientId, from: yearStart, to: today, limit: '50' });
  const preorderQuery = new URLSearchParams({ clientId, from: today, to: todayIso(14), limit: '50', orderType: '3' });
  for (const status of [0, 1, 2, 3]) preorderQuery.append('status', String(status));

  const [balanceResult, historyResult, preorderResult, complexMenu, buffetMenu] = await Promise.allSettled([
    meshRequest('/api/food/meals/v3/clients/balance', { query: { clientIds }, timeout: 12000 }),
    meshRequest(`/api/food/meals/v3/orders?${historyQuery}`, { timeout: 12000 }),
    meshRequest(`/api/food/meals/v3/orders?${preorderQuery}`, { timeout: 12000 }),
    loadMealMenu('complexes', personId, today),
    loadMealMenu('buffet', personId, today),
  ]);
  const balanceResponse = balanceResult.status === 'fulfilled' ? balanceResult.value : null;
  const historyResponse = historyResult.status === 'fulfilled' ? historyResult.value : null;
  const preorderResponse = preorderResult.status === 'fulfilled' ? preorderResult.value : null;
  const balanceItem = balanceResponse?.ok
    ? (Array.isArray(balanceResponse.data)
        ? balanceResponse.data[0]
        : collectArray(balanceResponse.data, ['clients', 'balances', 'items'])[0] || balanceResponse.data)
    : null;

  const toOrderList = (response) => collectArray(response?.data, ['orders', 'items', 'content']);
  const mapOrder = (order, isPreorder = false) => {
    const rawAmount = Number(order.price ?? order.totalPrice ?? 0);
    const amountRub = mealRubles(rawAmount);
    const rawDate = String(order.onDate || order.deliveredAt || order.createdAt || '').slice(0, 10);
    const status = Number(order.status ?? -1);
    return {
      id: String(order.orderId || order.id || ''),
      title: mealOrderTitle(order),
      amountRub,
      date: rawDate,
      status,
      statusLabel: status === 1 ? 'Собран' : status === 2 ? 'Загружен' : status === 3 ? 'Выдан' : 'Заказан',
      isPreferential: Number(order.orderType) === 0 || amountRub <= 0,
      isPreorder,
      dishes: (Array.isArray(order.items) ? order.items : []).flatMap((item) => {
        const direct = item?.dish?.name;
        const complex = Array.isArray(item?.complex?.complexItems)
          ? item.complex.complexItems.map((part) => part?.dish?.name || part?.name).filter(Boolean)
          : [];
        return [...complex, ...(direct ? [direct] : [])];
      }),
    };
  };
  const transactions = toOrderList(historyResponse).map((order) => mapOrder(order)).slice(-50).reverse();
  const preorders = toOrderList(preorderResponse)
    .filter((order) => Number(order.status ?? 0) !== 4)
    .map((order) => mapOrder(order, true))
    .sort((a, b) => a.date.localeCompare(b.date));
  const menu = [
    ...(complexMenu.status === 'fulfilled' ? complexMenu.value : []),
    ...(buffetMenu.status === 'fulfilled' ? buffetMenu.value : []),
  ].filter((item) => item.date === today);

  const data = {
    available: Boolean(balanceResponse?.ok || historyResponse?.ok || preorderResponse?.ok),
    error: !balanceResponse?.ok && !historyResponse?.ok && !preorderResponse?.ok
      ? 'Данные питания сейчас недоступны через МЭШ.'
      : '',
    balanceRub: balanceItem?.balance == null ? null : mealRubles(balanceItem.balance),
    dailyLimitRub: Number(balanceItem?.expenseConstraints?.expenseDayLimit) || null,
    balanceThresholdRub: Number(balanceItem?.expenseConstraints?.balanceThreshold) || null,
    cardId: String(balanceItem?.contractId || ''),
    hotMealSubscribed: preorders.length > 0,
    transactions,
    preorders,
    menu,
    updatedAt: new Date().toISOString(),
  };
  mealsCache.data = data;
  mealsCache.key = personId;
  mealsCache.at = Date.now();
  return data;
}

const MOSKV_ID_BASE = 'https://id.mos.ru';
const MOSKV_CALLBACK_PATH = '/api/v1/edm/auth/login_callback/';
const MOSKV_EPHEMERAL_COOKIES = new Set(['fm', 'origin', 'oauth_az', 'css', 'forLinking']);
const MOSKV_API_UA = 'mosdoc/2.17.0-store.3005 (Android; ONEPLUS CPH2719; 16)';
const MOSKV_OAUTH_UA = 'Mozilla/5.0 (X11; Linux x86_64; rv:160.0) Gecko/20100101 Firefox/160.0';

function moskvenokDeviceId() {
  const seed = session.contingentGuid || String(session.studentId || session.profileId || 'meshplus');
  return crypto.createHash('sha256').update(`mesh-plus-moskvenok:${seed}`).digest('hex').slice(0, 16).toUpperCase();
}

function mergeSetCookies(jar, responseHeaders) {
  let cookies = [];
  if (typeof responseHeaders.getSetCookie === 'function') {
    cookies = responseHeaders.getSetCookie();
  } else if (typeof responseHeaders.raw === 'function') {
    cookies = responseHeaders.raw()['set-cookie'] || [];
  } else {
    const combined = responseHeaders.get('set-cookie');
    if (combined) cookies = combined.split(/,(?=\s*[^;,\s]+=)/g);
  }
  for (const raw of cookies) {
    const pair = String(raw).split(';')[0].trim();
    const separator = pair.indexOf('=');
    if (separator <= 0) continue;
    const name = pair.slice(0, separator).trim();
    const value = pair.slice(separator + 1).trim();
    if (name && value) jar.set(name, value);
  }
}

async function fetchMoskvenokWeb(url, jar, options = {}) {
  const headers = {
    'User-Agent': options.userAgent || MOSKV_OAUTH_UA,
    'Accept': options.accept || 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
    'Referer': `${MOSKV_ID_BASE}/`,
    ...(options.headers || {}),
  };
  if (jar?.size) headers.Cookie = [...jar.entries()].map(([key, value]) => `${key}=${value}`).join('; ');
  const response = await fetchWithTimeout(url, {
    method: options.method || 'GET',
    headers,
    body: options.body,
    redirect: 'manual',
  }, REQUEST_TIMEOUT_MS);
  const body = await response.text();
  mergeSetCookies(jar, response.headers);
  return { status: response.status, location: response.headers.get('location') || '', body };
}

function sessionFromMosidHtml(html) {
  const link = String(html || '').match(/mosid:\/\/[^"'\s<>]+/)?.[0] || '';
  const raw = /[?&]session_id=([^&"'\s<>]+)/.exec(link)?.[1] || '';
  if (!raw) return '';
  try { return decodeURIComponent(raw); } catch { return raw; }
}

async function obtainMoskvenokSession(force = false) {
  if (!force && moskvenokQrCache.data && moskvenokQrCache.data.key === session.contingentGuid &&
      Date.now() - moskvenokQrCache.at < 25 * 60 * 1000) {
    return moskvenokQrCache.data;
  }
  const stored = session.qrCookies && typeof session.qrCookies === 'object' ? session.qrCookies : null;
  if (!stored || !Object.keys(stored).length) {
    throw new Error('Для QR карты «Москвёнок» войди в MESH+ по QR-коду МЭШ.');
  }
  const jar = new Map(Object.entries(stored).filter(([name]) => !MOSKV_EPHEMERAL_COOKIES.has(name)));
  const deviceId = moskvenokDeviceId();
  const loginUrl = `${MOSKV_ID_BASE}/api/v3/edm/auth/login/${encodeURIComponent(deviceId)}/android`;
  const start = await fetchMoskvenokWeb(loginUrl, jar);
  if (start.status !== 302 || !start.location) {
    throw new Error(`id.mos.ru не начал сессию карты (HTTP ${start.status}). Войди через QR-код МЭШ и повтори.`);
  }

  let current = new URL(start.location, loginUrl).toString();
  let callbackHtml = '';
  for (let hop = 0; hop < 15; hop += 1) {
    const target = new URL(current);
    if (target.protocol !== 'https:' || !target.hostname.endsWith('.mos.ru')) {
      throw new Error('Авторизация карты вернула неожиданный адрес.');
    }
    const response = await fetchMoskvenokWeb(current, jar);
    if (response.status >= 300 && response.status < 400 && response.location) {
      const next = new URL(response.location, current);
      if (next.pathname.includes(MOSKV_CALLBACK_PATH)) {
        const callback = await fetchMoskvenokWeb(next.toString(), jar);
        callbackHtml = callback.body;
        break;
      }
      current = next.toString();
      continue;
    }
    if (target.pathname.includes(MOSKV_CALLBACK_PATH)) callbackHtml = response.body;
    break;
  }

  const sessionId = sessionFromMosidHtml(callbackHtml) || jar.get('sessionid') || '';
  if (!sessionId) throw new Error('id.mos.ru не выдал сессию карты. Войди по QR-коду МЭШ и попробуй снова.');
  const result = { sessionId, deviceId, key: session.contingentGuid };
  moskvenokQrCache.data = result;
  moskvenokQrCache.at = Date.now();
  return result;
}

async function moskvenokApiRequest(sessionInfo, pathname, options = {}) {
  const response = await fetchWithTimeout(`${MOSKV_ID_BASE}${pathname}`, {
    method: options.method || 'GET',
    headers: {
      'User-Agent': MOSKV_API_UA,
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      'x-sessionid': sessionInfo.sessionId,
      'x-deviceid': sessionInfo.deviceId,
      ...(options.headers || {}),
    },
    body: options.body == null ? undefined : JSON.stringify(options.body),
    redirect: 'manual',
  }, REQUEST_TIMEOUT_MS);
  const text = await response.text();
  return { status: response.status, ok: response.ok, data: parseJson(text), text };
}

async function loadMoskvenok(force = false) {
  const sessionInfo = await obtainMoskvenokSession(force);
  const refresh = await moskvenokApiRequest(sessionInfo, '/api/v3/edm/mp/settings/refresh', {
    method: 'POST',
    body: { platform: 'android' },
  });
  if (refresh.status === 401 || refresh.status === 403) {
    moskvenokQrCache.data = null;
    throw new Error('Сессия карты истекла. Перезайди в MESH+ по QR-коду МЭШ.');
  }
  if (refresh.status < 200 || refresh.status >= 400) {
    throw new Error(`Не удалось подготовить карту «Москвёнок» (HTTP ${refresh.status}).`);
  }

  let objectsResponse;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    objectsResponse = await moskvenokApiRequest(sessionInfo, '/api/v3/edm/mp/objects');
    if (objectsResponse.status === 401 || objectsResponse.status === 403) {
      moskvenokQrCache.data = null;
      throw new Error('Сессия карты истекла. Перезайди в MESH+ по QR-коду МЭШ.');
    }
    const delaySeconds = Number(objectsResponse.data?.refresh || 0);
    if (objectsResponse.status !== 202 && delaySeconds <= 0) break;
    await new Promise((resolve) => setTimeout(resolve, Math.min(4, Math.max(1, delaySeconds || 2)) * 1000));
  }
  if (!objectsResponse?.ok && objectsResponse?.status !== 202) {
    throw new Error(`Не удалось загрузить список сервисов карты (HTTP ${objectsResponse?.status || 502}).`);
  }

  const objects = objectsResponse.data || {};
  const groups = Array.isArray(objects.groups) ? objects.groups : [];
  const items = groups.flatMap((group) => Array.isArray(group.items) ? group.items : []);
  const enabled = groups.some((group) =>
    group.title === 'Москвёнок' || (Array.isArray(group.items) && group.items.some((item) => item.type === 'mesh'))
  );
  if (!enabled) return { available: true, enabled: false, docName: 'Москвёнок', fields: [], qr: '' };
  const docId = items
    .find((item) => item.type === 'mesh')?.id
    || (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(session.contingentGuid)
      ? `combined/mesh/${session.contingentGuid}_mesh_bal`
      : '');
  if (!docId) return { available: true, enabled: false, docName: 'Москвёнок', fields: [], qr: '' };

  const documentUrl = `/api/v3/edm/mp/documents/${docId}?type=mesh`;
  let documentResponse;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    documentResponse = await moskvenokApiRequest(sessionInfo, documentUrl);
    if (documentResponse.status === 401 || documentResponse.status === 403) {
      moskvenokQrCache.data = null;
      throw new Error('Сессия карты истекла. Перезайди в MESH+ по QR-коду МЭШ.');
    }
    const delaySeconds = Number(documentResponse.data?.refresh || 0);
    const payload = String(documentResponse.data?.barcode_payload || '').trim();
    if (documentResponse.status !== 202 && delaySeconds <= 0 && payload) break;
    if (attempt < 4) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(4, Math.max(1, delaySeconds || 2)) * 1000));
    }
  }
  if (!documentResponse?.ok && documentResponse?.status !== 202) {
    throw new Error(`Не удалось загрузить карту (HTTP ${documentResponse?.status || 502}).`);
  }

  const document = documentResponse.data || {};
  const payload = String(document.barcode_payload || '').trim();
  const fields = (Array.isArray(document.fields) ? document.fields : [])
    .filter((field) => field.type === 'docname')
    .map((field) => ({ label: String(field.label || '').trim(), value: String(field.value || '').trim() }))
    .filter((field) => field.label || field.value);
  const qr = payload
    ? await QRCode.toDataURL(payload, { width: 360, margin: 1, errorCorrectionLevel: 'M' })
    : '';
  return {
    available: true,
    enabled: true,
    processing: !payload,
    docName: String(document.doc_name || 'Москвёнок'),
    validTimeMs: Number(document.barcode_valid_time || 0),
    fields,
    qr,
  };
}

async function loadPortfolio(force = false) {
  if (!force && portfolioCache.data && Date.now() - portfolioCache.at < 3 * 60 * 1000) {
    return portfolioCache.data;
  }
  if (!session.contingentGuid) {
    return { rewards: [], events: [], diagnostics: [], available: false };
  }
  const guid = encodeURIComponent(session.contingentGuid);
  const [rewardsResponse, eventsResponse, diagnosticsResponse] = await Promise.allSettled([
    meshRequest(`/api/portfolio/app/persons/${guid}/rewards/list`, { query: { size: 200 }, timeout: 12000 }),
    meshRequest(`/api/portfolio/app/persons/${guid}/events/list`, { query: { size: 200 }, timeout: 12000 }),
    meshRequest(`/api/portfolio/app/persons/${guid}/diagnostic/independent-rating`, { timeout: 12000 }),
  ]);

  const rewardsRaw = rewardsResponse.status === 'fulfilled'
    ? collectArray(rewardsResponse.value.data, ['data'])
    : [];
  const eventsRaw = eventsResponse.status === 'fulfilled'
    ? collectArray(eventsResponse.value.data, ['data'])
    : [];
  const diagnosticsRaw = diagnosticsResponse.status === 'fulfilled'
    ? collectArray(diagnosticsResponse.value.data, ['data'])
    : [];

  const rewards = rewardsRaw.map((item) => ({
    id: item.id || 0,
    name: item.name || 'Награда',
    description: stripHtml(item.description || ''),
    number: item.rewardNumber || '',
    date: item.date || '',
    category: namedValue(item.category),
    level: namedValue(item.levelReward),
    type: namedValue(item.rewardType),
    status: namedValue(item.statusReward),
    source: namedValue(item.source),
    files: (Array.isArray(item.fileReferences) ? item.fileReferences : [])
      .filter((file) => file.deleted !== true && file.id)
      .map((file) => ({ id: file.id, name: file.name || 'Документ' })),
  }));

  const events = eventsRaw.map((item) => {
    const results = Array.isArray(item.olympiadResult) ? item.olympiadResult : [];
    const isOlympiad = item.typeCode === 8 ||
      /олимпиад|всош|мош/i.test(String(item.name || '')) || results.length > 0;
    const stages = results.map((result) => ({
      name: result.nameContest || 'Этап',
      score: result.contestScore ?? null,
      maxScore: result.maxContestScore ?? null,
    }));
    return {
      id: item.id || 0,
      name: item.name || 'Мероприятие',
      description: stripHtml(item.description || ''),
      category: namedValue(item.category),
      subcategory: item.subcategory || '',
      level: namedValue(item.levelOlympiad) || namedValue(item.levelEvent),
      format: namedValue(item.format),
      source: namedValue(item.source),
      date: item.startDate || '',
      endDate: item.endDate || '',
      organization: item.organizators || '',
      location: item.locationName || item.location || '',
      result: item.result || '',
      isOlympiad,
      stages,
      subjects: (Array.isArray(item.subjects) ? item.subjects : []).map(namedValue).filter(Boolean),
      files: (Array.isArray(item.fileReferences) ? item.fileReferences : [])
        .filter((file) => file.deleted !== true && file.id)
        .map((file) => ({ id: file.id, name: file.name || 'Документ' })),
    };
  });

  const diagnostics = diagnosticsRaw.map((year) => ({
    year: year.year || year.academicYear || year.name || '',
    subjects: (Array.isArray(year.subjects) ? year.subjects : []).map((subject) => ({
      name: subject.subjectName || subject.name || 'Предмет',
      value: subject.value ?? subject.mark ?? subject.score ?? null,
      date: subject.date || '',
    })),
  }));

  const data = {
    rewards,
    events,
    diagnostics,
    available: true,
    updatedAt: new Date().toISOString(),
  };
  portfolioCache.data = data;
  portfolioCache.at = Date.now();
  return data;
}

function cleanMarkValue(value) {
  return String(value == null ? '' : value).replace(/[.*\s]+$/g, '').trim();
}

function subjectMarkValues(subject) {
  return (Array.isArray(subject.marks) ? subject.marks : [])
    .map((mark) => ({
      id: mark.id || null,
      grade: cleanMarkValue(mark.value),
      value: mark.value == null ? '' : String(mark.value),
      date: mark.date || '',
      created_at: mark.date || '',
      is_point: mark.is_point === true,
      is_exam: mark.is_exam === true,
      weight: mark.weight || 1,
      work_type: { name: mark.control_form_name || mark.comment || 'Оценка' },
      type: { name: mark.control_form_name || mark.comment || 'Оценка' },
      period: { name: subject.period || '' },
    }))
    .filter((mark) => mark.grade !== '');
}

async function loadAllData(force = false) {
  if (!session.meshToken) {
    const error = new Error('Сначала войди через mos.ru.');
    error.status = 401;
    throw error;
  }

  if (!session.profile) {
    await loadProfile();
  }

  const from = academicYearStart();
  const academicStartYear = Number(from.slice(0, 4)) || new Date().getFullYear();
  const to = `${academicStartYear + 1}-08-31`;
  const today = todayIso();
  const hwFrom = todayIso(-14);
  const hwTo = todayIso(30);
  const scheduleFrom = from;
  const scheduleTo = `${academicStartYear + 1}-08-31`;

  const results = await Promise.allSettled([
    // 0: subjects and marks
    meshRequest('/api/family/mobile/v1/subject_marks/short', {
      query: { student_id: session.studentId },
    }),
    // 1: detailed marks
    meshRequest('/api/family/mobile/v1/marks', {
      query: { student_id: session.studentId, from, to },
    }),
    // 2: homework
    meshRequest('/api/family/mobile/v1/homeworks/short', {
      query: { student_id: session.studentId, from: hwFrom, to: hwTo, sort_column: 'date', sort_direction: 'asc' },
    }),
    // 3: schedule (EventCalendar)
    session.contingentGuid
      ? meshRequest('/api/eventcalendar/v1/api/events', {
          query: {
            person_ids: session.contingentGuid,
            begin_date: scheduleFrom,
            end_date: scheduleTo,
            expand: 'homework,materials,marks',
            with_replacement_groups: 'true',
          },
          headers: { 'x-mes-role': 'student' },
        })
      : Promise.resolve({ ok: false, status: 0, data: null, text: 'no contingentGuid' }),
    // 4: rating
    session.contingentGuid && session.classUnitId
      ? meshRequest('/api/ej/rating/v1/rank/class', {
          query: { personId: session.contingentGuid, classUnitId: session.classUnitId, date: today },
        })
      : Promise.resolve({ ok: false, status: 0, data: null, text: 'no class' }),
    // 5: attendance
    meshRequest('/api/family/mobile/v1/attendance', {
      query: { student_id: session.studentId, from, to: today },
    }),
    // 6: notifications
    meshRequest('/api/family/mobile/v1/notifications/search', {
      query: { student_id: session.studentId },
    }),
    // 7: periods / vacations
    meshRequest('/api/family/mobile/v1/periods_schedules', {
      query: { student_id: session.studentId, from, to },
    }),
    // 8: avatar
    session.contingentGuid
      ? meshRequest(`/api/avatarmanagement/v1/${encodeURIComponent(session.contingentGuid)}`, {
          authToken: true,
        })
      : Promise.resolve({ ok: false, status: 0, data: null }),
    // 9: gamification profile (stars / gifts)
    session.contingentGuid
      ? meshRequest('/api/gamification/v1/profiles', {
          query: { personId: session.contingentGuid },
        })
      : Promise.resolve({ ok: false, status: 0, data: null }),
    // 10: quarters
    session.studentId
      ? meshRequest('/api/ej/core/family/v1/periods_schedules', {
          query: { student_profile_id: session.studentId },
        })
      : Promise.resolve({ ok: false, status: 0, data: null }),
  ]);

  const value = (index) => results[index].status === 'fulfilled' ? results[index].value : { ok: false, data: null };
  const subjectsResponse = value(0);
  const detailedMarksResponse = value(1);
  const homeworkResponse = value(2);
  const scheduleResponse = value(3);
  const ratingResponse = value(4);
  const attendanceResponse = value(5);
  const notificationsResponse = value(6);
  const periodsResponse = value(7);
  const avatarResponse = value(8);
  const gamificationResponse = value(9);
  const quartersResponse = value(10);

  // marks -------------------------------------------------------------
  const subjectList = collectArray(subjectsResponse.data, ['payload']);
  const subjects = subjectList.map((subject) => ({
    subject_id: subject.subject_id || 0,
    subject_name: subject.subject_name || 'Предмет',
    average: subject.average || '',
    count: subject.count || 0,
    period: subject.period || '',
    fixed_value: subject.fixed_value || '',
    periods: Array.isArray(subject.periods) ? subject.periods : [],
  }));

  const marks = subjectList.map((subject) => ({
    subject_id: subject.subject_id || 0,
    subject_name: subject.subject_name || 'Предмет',
    average: subject.average || '',
    values: subjectMarkValues(subject),
  }));

  // If /subject_marks/short returned no marks for a subject, fill from /marks.
  const detailedMarks = collectArray(detailedMarksResponse.data, ['payload']);
  if (detailedMarks.length) {
    const bySubject = new Map();
    for (const mark of detailedMarks) {
      const name = mark.subject_name || 'Предмет';
      if (!bySubject.has(name)) bySubject.set(name, []);
      bySubject.get(name).push({
        id: mark.id || null,
        grade: cleanMarkValue(mark.value),
        value: mark.value == null ? '' : String(mark.value),
        date: mark.date || '',
        created_at: mark.created_at || mark.date || '',
        is_point: mark.is_point === true,
        is_exam: mark.is_exam === true,
        weight: mark.weight || 1,
        work_type: { name: mark.control_form_name || mark.comment || 'Оценка' },
        type: { name: mark.control_form_name || mark.comment || 'Оценка' },
        period: { name: '' },
      });
    }
    for (const [name, values] of bySubject.entries()) {
      let group = marks.find((item) => item.subject_name === name);
      if (!group) {
        group = { subject_id: values[0]?.subject_id || 0, subject_name: name, average: '', values: [] };
        marks.push(group);
      }
      if (!group.values.length) group.values = values;
    }
  }

  for (const group of marks) {
    const seen = new Set();
    group.values = group.values
      .filter((mark) => {
        if (mark.grade === '') return false;
        const key = `${mark.id || ''}|${mark.grade}|${mark.date}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => String(b.created_at || b.date).localeCompare(String(a.created_at || a.date)));
  }

  const averageMarks = subjects
    .map((subject) => ({ name: subject.subject_name, mark: String(subject.average || '').replace(',', '.') }))
    .filter((item) => item.mark && Number.isFinite(Number(item.mark)));

  // homework ----------------------------------------------------------
  const homework = collectArray(homeworkResponse.data, ['payload']).map(normalizeHomework)
    .sort((a, b) => {
      if (a.is_done !== b.is_done) return a.is_done ? 1 : -1;
      return String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'));
    });

  // schedule ----------------------------------------------------------
  let activities = [];
  const events = collectArray(scheduleResponse.data, ['response']);
  if (events.length) {
    activities = events.map((event) => {
      const teacherName = event.teacher?.name ||
        [event.teacher?.last_name, event.teacher?.first_name, event.teacher?.middle_name].filter(Boolean).join(' ');
      return {
        type: event.cancelled ? 'CANCELLED' : 'LESSON',
        date: dateFromIso(event.start_at),
        begin_time: timeFromIso(event.start_at),
        end_time: timeFromIso(event.finish_at),
        room: event.room_name || event.room_number || '',
        room_name: event.room_name || '',
        room_number: event.room_number || '',
        teacher: teacherName,
        teacher_name: teacherName,
        subject_name: event.subject_name || event.title || 'Урок',
        topic: event.lesson_theme || event.title || '',
        lesson_form_name: event.lesson_form?.name || '',
        course_lesson_type: event.course_lesson_type || '',
        is_control_work: ['THEMATIC_TEST', 'MODULE_TEST'].includes(event.course_lesson_type) ||
          /контрольн|проверочн|диктант|зачёт|зачет/i.test(event.lesson_form?.name || ''),
        is_missed: event.is_missed_lesson === true,
        homework_text: (Array.isArray(event.homework?.descriptions) ? event.homework.descriptions : [])
          .map((value) => stripHtml(value)).filter(Boolean).join('; '),
        digital_count: Number(event.homework?.materials?.count_execute || event.materials?.count_execute || 0),
        materials_count: Number(event.homework?.materials?.count_learn || 0) +
          Number(event.materials?.count_learn || 0) +
          Number(event.materials?.count_homework || 0),
        marks: (Array.isArray(event.marks) ? event.marks : []).map((mark) => ({
          id: mark.id || null,
          value: cleanMarkValue(mark.value),
          weight: mark.weight || 1,
          comment: mark.comment || '',
          is_exam: mark.is_exam === true,
          is_point: mark.is_point === true,
          point_date: mark.point_date || '',
        })).filter((mark) => mark.value),
        lesson: {
          subject_name: event.subject_name || event.title || 'Урок',
          teacher: { name: teacherName },
          replaced: event.replaced === true || event.is_replaced === true,
          is_cancelled: event.cancelled === true,
        },
        is_cancelled: event.cancelled === true,
        replaced: event.replaced === true || event.is_replaced === true,
      };
    }).filter((item) => item.date && item.begin_time)
      .sort((a, b) => `${a.date} ${a.begin_time}`.localeCompare(`${b.date} ${b.begin_time}`));
  }

  // control works (from the same event calendar) ----------------------
  const tests = activities
    .filter((item) => item.is_control_work && !item.is_cancelled)
    .map((item) => ({
      id: `${item.date}-${item.begin_time}-${item.subject_name}`,
      date: item.date,
      start: item.begin_time,
      end: item.end_time,
      subject: item.subject_name,
      teacher: item.teacher,
      room: item.room,
      topic: item.topic,
      form: item.lesson_form_name || 'Контрольная работа',
      homework: item.homework_text,
      digital: item.digital_count > 0,
      marks: item.marks,
    }))
    .sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`));

  // quarters ----------------------------------------------------------
  const quarterWrappers = collectArray(quartersResponse.data, ['data', 'payload', 'periods']);
  const quarters = [];
  for (const wrapper of quarterWrappers) {
    const list = Array.isArray(wrapper?.periods) ? wrapper.periods : [wrapper];
    for (const period of list) {
      if (!period || !period.begin_date || !period.end_date) continue;
      quarters.push({
        id: period.id || 0,
        name: period.name || 'Период',
        begin: period.begin_date,
        end: period.end_date,
        vacation: period.is_vacation === true,
      });
    }
  }

  // rating ------------------------------------------------------------
  const ratingItems = (Array.isArray(ratingResponse.data) ? ratingResponse.data : [])
    .map((item) => ({
      personId: item.personId || '',
      place: item.rank?.rankPlace || 0,
      averageMark: Number(item.rank?.averageMarkFive || 0),
      status: item.rank?.rankStatus || 'stable',
      isMe: String(item.personId || '').toLowerCase() === String(session.contingentGuid || '').toLowerCase(),
      imageId: item.imageId ?? null,
    }))
    .sort((a, b) => (a.place || 999999) - (b.place || 999999));

  const myRating = ratingItems.find((item) => item.isMe) || null;

  // attendance --------------------------------------------------------
  const attendanceDays = collectArray(attendanceResponse.data, ['attendance']);
  const visits = attendanceDays.map((day) => ({
    date: day.date || '',
    summary: day.summary || '',
    reason_id: day.reason_id ?? null,
    notified: day.notified === true,
    description: day.description || '',
    visits: (Array.isArray(day.lessons) ? day.lessons : []).map((lesson) => ({
      subject: lesson.subject_name || '',
      in: lesson.begin_time || '',
      out: lesson.end_time || '',
      time: lesson.begin_time || '',
      reason: lesson.reason_id || null,
      notified: lesson.notified === true,
      health_status: lesson.health_status || '',
      description: lesson.description || '',
    })),
  })).filter((day) => day.date);

  function isExcused(reasonId, healthStatus, notified) {
    if (healthStatus) return true;
    if (notified) return true;
    return [1, 2, 3, 5, 6, 9].includes(Number(reasonId));
  }

  function attendanceStats(begin, end) {
    const fromDate = begin || from;
    const toDate = end || today;
    const scheduled = activities.filter((item) =>
      item.date >= fromDate && item.date <= toDate && !item.is_cancelled
    ).length;

    let missed = 0;
    let excused = 0;
    let unexcused = 0;
    for (const day of visits) {
      if (day.date < fromDate || day.date > toDate) continue;
      const lessons = day.visits || [];
      const count = lessons.length || ((day.reason_id != null || day.notified) ? 6 : 0);
      if (!count) continue;
      missed += count;
      const excusedDay = isExcused(day.reason_id, '', day.notified);
      for (const lesson of lessons) {
        if (isExcused(lesson.reason ?? day.reason_id, lesson.health_status, lesson.notified || day.notified)) excused += 1;
        else unexcused += 1;
      }
      if (!lessons.length) {
        if (excusedDay) excused += count;
        else unexcused += count;
      }
    }

    const total = Math.max(scheduled, missed);
    return {
      begin: fromDate,
      end: toDate,
      scheduled,
      missed,
      excused,
      unexcused,
      total,
      percent: total > 0 ? Math.max(0, Math.min(100, ((total - missed) / total) * 100)) : null,
    };
  }

  const attendanceSummary = attendanceStats(from, today);
  const quarterStats = quarters
    .filter((quarter) => !quarter.vacation)
    .map((quarter) => ({
      ...quarter,
      stats: attendanceStats(quarter.begin, quarter.end < today ? quarter.end : today),
    }));

  // notifications -----------------------------------------------------
  const notifications = collectArray(notificationsResponse.data, ['payload', 'notifications', 'items'])
    .slice(0, 60)
    .map((item) => ({
      title: item.title || item.event_type || item.type || 'Уведомление',
      description: item.new_hw_description || item.description || item.message || item.text || '',
      date: item.date || item.created_at || item.createdAt || '',
      event_type: item.event_type || '',
      raw: item,
    }));

  // periods -----------------------------------------------------------
  const periods = collectArray(periodsResponse.data, ['payload', 'periods'])
    .map((period) => ({
      date: period.date || '',
      type: period.type || 'workday',
      title: period.title || period.name || '',
    }))
    .filter((period) => period.date);

  // avatar ------------------------------------------------------------
  const avatarList = collectArray(avatarResponse.data, ['data', 'items', 'payload']);
  const avatarItem = avatarList.find((item) => item && (item.default === true || item.is_default === true)) || avatarList[0] || null;
  let avatarUrl = avatarItem?.url || '';
  if (avatarUrl && avatarUrl.startsWith('/')) avatarUrl = MESH_API_BASE + avatarUrl;

  // gamification ------------------------------------------------------
  const gamification = gamificationResponse.ok && gamificationResponse.data
    ? {
        id: gamificationResponse.data.id || null,
        gamificationId: gamificationResponse.data.gamificationId || '',
        firstName: gamificationResponse.data.firstName || '',
        lastName: gamificationResponse.data.lastName || '',
        balance: Number(gamificationResponse.data.balance || 0),
        spent: Number(gamificationResponse.data.spentPoints || 0),
        level: Number(gamificationResponse.data.level || 1),
        points: Number(gamificationResponse.data.points || 0),
        nextLevelXp: Number(gamificationResponse.data.nextLevelXp || 0),
      }
    : null;

  const data = {
    updatedAt: new Date().toISOString(),
    source: 'MESH family API',
    region: MESH_API_BASE,
    profile: session.profile,
    avatarUrl,
    gamification,
    subjects,
    averageMarks,
    marks,
    homework,
    schedule: { date: today, activities },
    tests,
    quarters,
    rating: { date: today, items: ratingItems, me: myRating, classUnitId: session.classUnitId },
    attendance: { summary: attendanceSummary, quarters: quarterStats },
    visits,
    notifications,
    periods,
  };

  dataCache = data;
  dataCacheAt = Date.now();
  session.updatedAt = dataCacheAt;
  return data;
}

/* ------------------------------------------------------------------ */
/* routes                                                              */
/* ------------------------------------------------------------------ */

function publicState() {
  return {
    status: authState.status,
    message: authState.message,
    connected: Boolean(session.meshToken && session.profile),
    user: session.profile ? {
      name: session.profile.full_name,
      school: session.profile.school?.name || '',
      class: session.profile.class?.name || '',
    } : null,
    oauthConfigured: Boolean(ENV_CLIENT_ID || clientCache),
    canAutoRegister: !ENV_CLIENT_ID,
    canImportToken: true,
    qrAvailable: true,
    redirectUri: clientCache ? clientCache.redirectUri : REDIRECT_URI,
    redirectMode: clientCache ? clientCache.mode : (ENV_CLIENT_ID ? 'callback' : 'unknown'),
    autoRefresh: Boolean(session.meshRefreshToken || session.mosRefreshToken),
    refreshAt: refreshDeadline(),
    cdzRefreshAt: jwtExpiresAt(cdzSessionCache.auth?.token),
    updatedAt: session.updatedAt || 0,
  };
}

app.get('/api/auth/status', (req, res) => res.json(publicState()));
app.get('/api/status', (req, res) => res.json(publicState()));

app.get('/api/auth/start', async (req, res) => {
  try {
    const client = await registerClient();
    const state = base64Url(crypto.randomBytes(32));
    const pkce = createPkce();
    pending = {
      state,
      verifier: pkce.verifier,
      clientId: client.clientId,
      clientSecret: client.clientSecret,
      redirectUri: client.redirectUri,
      createdAt: Date.now(),
    };
    authState = { status: 'authenticating', message: 'Открывается официальная страница mos.ru.' };
    res.json({
      authorizationUrl: buildAuthorizeUrl(client.clientId, state, pkce.challenge, client.redirectUri),
      mode: client.mode,
      redirectUri: client.redirectUri,
    });
  } catch (error) {
    authState = { status: 'error', message: safeError(error.message) };
    res.status(503).json({ error: authState.message });
  }
});

/* ------------------------------ QR login ------------------------------ */

async function answerQrResult(res, result) {
  if (result.needsEmail) {
    if (qrLogin) qrLogin.completing = false;
    authState = { status: 'authenticating', message: 'МЭШ запросил код из письма.' };
    return res.json({ status: 'email', message: 'Введи код из письма МЭШ — он нужен для подтверждения нового устройства.' });
  }
  if (!result.ok) {
    if (qrLogin) qrLogin.completing = false;
    authState = { status: 'error', message: safeError(result.error || 'QR-вход не удался.') };
    return res.status(400).json({ error: authState.message });
  }
  const token = qrLogin?.jar?.get('aupd_token') || '';
  const jar = qrLogin?.jar;
  qrLogin = null;
  try {
    const state = await finishQrLogin(token, jar);
    return res.json({ ...state, qrStatus: 'connected' });
  } catch (error) {
    authState = { status: 'error', message: safeError(error.message) };
    return res.status(401).json({ error: authState.message });
  }
}

app.post('/api/auth/qr/start', async (req, res) => {
  try {
    qrLogin = {
      jar: new Map(),
      createdAt: Date.now(),
      link: '',
      pageUrl: '',
      completing: false,
      trustDone: false,
      emailHtml: '',
      emailPageUrl: '',
    };
    authState = { status: 'authenticating', message: 'Готовлю QR-код для входа в МЭШ.' };

    const opened = await qrOpenAuth(qrLogin.jar);
    qrLogin.pageUrl = opened.pageUrl || `${QR_LOGIN_BASE}/sps/login/methods/password`;

    const earlyToken = qrLogin.jar.get('aupd_token');
    if (earlyToken) {
      const jar = qrLogin.jar;
      qrLogin = null;
      const state = await finishQrLogin(earlyToken, jar);
      return res.json({ ...state, qrStatus: 'connected' });
    }

    const pull = await qrPull(qrLogin.jar, qrLogin.pageUrl);
    if (pull && pull.link) qrLogin.link = String(pull.link);
    if (!qrLogin.link) {
      throw new Error('МЭШ не выдал QR-ссылку. Попробуй ещё раз или войди по токену.');
    }

    const qr = await qrDataUrl(qrLogin.link);
    authState = { status: 'authenticating', message: 'Открой QR-код или ссылку и подтверди вход в МЭШ.' };
    res.json({
      status: 'waiting',
      link: qrLogin.link,
      qr,
      message: 'Отсканируй QR в приложении МЭШ или открой ссылку на телефоне и подтверди вход.',
    });
  } catch (error) {
    qrLogin = null;
    authState = { status: 'error', message: safeError(error.message) };
    res.status(503).json({ error: authState.message });
  }
});

app.get('/api/auth/qr/poll', async (req, res) => {
  if (!qrLogin) return res.status(409).json({ error: 'QR-вход не запущен. Нажми «Войти по QR-коду».' });
  if (Date.now() - qrLogin.createdAt > 5 * 60 * 1000) {
    qrLogin = null;
    authState = { status: 'error', message: 'QR-код истёк. Начни вход заново.' };
    return res.status(410).json({ error: authState.message });
  }
  if (qrLogin.completing) {
    return res.json({ status: 'completing', message: 'Подтверждение получено. Загружаю данные…' });
  }

  try {
    const pull = await qrPull(qrLogin.jar, qrLogin.pageUrl);
    const command = String(pull.command || '');

    if (command === 'showQRCode') {
      const link = String(pull.link || '');
      if (link && link !== qrLogin.link) {
        qrLogin.link = link;
        qrLogin.qr = await qrDataUrl(link);
      }
      authState = { status: 'authenticating', message: 'Ожидается сканирование QR-кода.' };
      return res.json({
        status: 'waiting',
        link: qrLogin.link,
        qr: qrLogin.qr || (qrLogin.link ? await qrDataUrl(qrLogin.link) : ''),
        message: 'Отсканируй QR в приложении МЭШ или открой ссылку на телефоне.',
      });
    }

    if (command === 'askForConfirm') {
      authState = { status: 'authenticating', message: 'Код отсканирован. Подтверди вход в приложении МЭШ.' };
      return res.json({ status: 'confirm', message: 'Код отсканирован. Подтверди вход в приложении МЭШ.' });
    }

    if (command === 'needRefresh') {
      await qrRefreshCode(qrLogin.jar, qrLogin.pageUrl).catch(() => null);
      return res.json({ status: 'waiting', message: 'Обновляю QR-код…' });
    }

    if (command === 'needComplete') {
      qrLogin.completing = true;
      const result = await qrComplete(qrLogin.jar, qrLogin.pageUrl, qrLogin);
      return answerQrResult(res, result);
    }

    const hint = pull.inquire || pull.error || command || 'неизвестный ответ';
    authState = { status: 'authenticating', message: 'Ожидается подтверждение входа.' };
    return res.json({ status: 'waiting', message: `Ожидаю подтверждение… (${String(hint).slice(0, 80)})` });
  } catch (error) {
    if (qrLogin) qrLogin.completing = false;
    authState = { status: 'error', message: safeError(error.message) };
    return res.status(503).json({ error: authState.message });
  }
});

app.post('/api/auth/qr/email', async (req, res) => {
  if (!qrLogin || !qrLogin.emailHtml) {
    return res.status(400).json({ error: 'МЭШ не запрашивал код из письма. Начни вход заново.' });
  }
  const code = String((req.body && req.body.code) || '').trim();
  if (!code) return res.status(400).json({ error: 'Введи код из письма МЭШ.' });
  try {
    qrLogin.completing = true;
    const result = await qrSubmitEmail(qrLogin.jar, qrLogin, code);
    return answerQrResult(res, result);
  } catch (error) {
    if (qrLogin) qrLogin.completing = false;
    authState = { status: 'error', message: safeError(error.message) };
    return res.status(400).json({ error: authState.message });
  }
});

app.post('/api/auth/qr/cancel', (req, res) => {
  qrLogin = null;
  if (authState.status === 'authenticating') {
    authState = { status: 'disconnected', message: 'QR-вход отменён.' };
  }
  res.json(publicState());
});

async function completeLogin(code, state) {
  if (!pending || Date.now() - pending.createdAt > 10 * 60 * 1000 || state !== pending.state || !code) {
    throw new Error('Неверный или устаревший OAuth callback. Начни вход заново.');
  }

  const current = pending;
  pending = null;

  try {
    const mos = await exchangeCodeForMosToken(
      code, current.verifier, current.clientId, current.clientSecret, current.redirectUri
    );
    session.mosAccessToken = mos.accessToken;
    session.mosRefreshToken = mos.refreshToken;
    session.mosExpiresAt = Date.now() + mos.expiresIn * 1000;

    const mesh = await exchangeMosForMesh(mos.accessToken);
    session.meshToken = mesh.token;
    session.meshRefreshToken = mesh.refresh;
    if (mesh.profileId) session.profileId = mesh.profileId;

    await loadProfile();
    await loadAllData(true).catch(() => null);
    authState = { status: 'connected', message: 'Аккаунт подключён через официальный OAuth mos.ru.' };
    persistSession();
    return publicState();
  } catch (error) {
    session = {
      meshToken: null, meshRefreshToken: null, mosAccessToken: null, mosRefreshToken: null,
      mosExpiresAt: 0, profileId: 0, studentId: 0, personId: 0, contingentGuid: '', classUnitId: 0,
      classUid: '', profile: null, children: [], updatedAt: 0,
    };
    persistSession();
    throw error;
  }
}

app.get('/oauth/callback', async (req, res) => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const oauthError = typeof req.query.error === 'string' ? req.query.error : '';

  const fail = (message) => {
    authState = { status: 'error', message: safeError(message) };
    res.status(400).type('html').send(callbackPage(false, authState.message));
  };

  if (oauthError) return fail(oauthError);

  try {
    await completeLogin(code, state);
    res.type('html').send(callbackPage(true, 'Готово. Аккаунт МЭШ подключён.'));
  } catch (error) {
    fail(error.message);
  }
});

// Manual completion for the native redirect (dnevnik-mes://...), which a web
// page cannot receive. The user pastes the address the browser ended up on.
app.post('/api/auth/complete', async (req, res) => {
  const raw = String((req.body && (req.body.url || req.body.callbackUrl)) || '').trim();
  if (!raw) return res.status(400).json({ error: 'Вставь ссылку, на которую перенаправил mos.ru (dnevnik-mes://...).' });

  let code = '';
  let state = '';
  let oauthError = '';
  try {
    const parsed = new URL(raw);
    code = parsed.searchParams.get('code') || '';
    state = parsed.searchParams.get('state') || '';
    oauthError = parsed.searchParams.get('error') || '';
  } catch {
    // Also accept "code=...&state=..." without a scheme.
    const parsed = new URL('dnevnik-mes://oauth2redirect?' + raw.replace(/^.*\?/, ''));
    code = parsed.searchParams.get('code') || '';
    state = parsed.searchParams.get('state') || '';
    oauthError = parsed.searchParams.get('error') || '';
  }

  if (oauthError) {
    authState = { status: 'error', message: safeError(oauthError) };
    return res.status(400).json({ error: authState.message });
  }
  if (!code) return res.status(400).json({ error: 'В ссылке нет параметра code. Скопируй адрес после входа целиком.' });

  try {
    const state_ = await completeLogin(code, state);
    res.json(state_);
  } catch (error) {
    authState = { status: 'error', message: safeError(error.message) };
    res.status(400).json({ error: authState.message });
  }
});

app.post('/api/auth/token', async (req, res) => {
  const token = rawToken(req.body && req.body.token);
  if (!token || !isJwt(token)) {
    return res.status(400).json({ error: 'Вставь JWT токен МЭШ (обычно начинается с eyJ...).' });
  }
  try {
    session.meshToken = token;
    session.meshRefreshToken = null;
    session.profileId = Number(req.body.profileId) || 0;
    session.studentId = 0;
    session.personId = 0;
    session.contingentGuid = '';
    session.classUnitId = 0;
    session.classUid = '';
    session.profile = null;
    await loadProfile();
    await loadAllData(true).catch(() => null);
    authState = { status: 'connected', message: 'Токен МЭШ принят. Данные загружены.' };
    persistSession();
    res.json(publicState());
  } catch (error) {
    session.meshToken = null;
    session.profile = null;
    persistSession();
    authState = { status: 'error', message: safeError(error.message) };
    res.status(401).json({ error: authState.message });
  }
});

app.post('/api/auth/logout', (req, res) => {
  session = {
    meshToken: null, meshRefreshToken: null, mosAccessToken: null, mosRefreshToken: null,
    mosExpiresAt: 0, profileId: 0, studentId: 0, personId: 0, contingentGuid: '', classUnitId: 0,
    classUid: '', profile: null, children: [], updatedAt: 0,
  };
  dataCache = null;
  dataCacheAt = 0;
  pending = null;
  qrLogin = null;
  personNameCache.clear();
  ratingCache.clear();
  giftCache.data = null;
  giftCache.at = 0;
  dailyGiftClaimedOn = '';
  portfolioCache.data = null;
  portfolioCache.at = 0;
  cdzSessionCache.cookies = null;
  cdzSessionCache.auth = null;
  cdzSessionCache.at = 0;
  persistSession();
  authState = { status: 'disconnected', message: 'Сессия удалена.' };
  res.json(publicState());
});

app.get('/api/data', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Сначала войди через mos.ru.' });
  const force = req.query.force === '1' || req.query.force === 'true';
  if (!force && dataCache && Date.now() - dataCacheAt < DATA_TTL_MS) {
    return res.json(dataCache);
  }
  try {
    const data = await loadAllData(force);
    authState = { status: 'connected', message: 'Данные МЭШ загружены.' };
    res.json(data);
  } catch (error) {
    if (error.status === 401 || /401|токен/i.test(error.message)) {
      authState = { status: 'error', message: 'Сессия МЭШ истекла. Войди заново.' };
      return res.status(401).json({ error: authState.message });
    }
    res.status(502).json({ error: safeError(error.message) });
  }
});

/* ------------------------ extra data routes ------------------------ */

app.get('/api/rating', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  if (!session.contingentGuid || !session.classUnitId) {
    return res.json({ items: [], me: null, date: todayIso(), available: false });
  }
  const date = String(req.query.date || todayIso());
  const subjectId = req.query.subjectId ? Number(req.query.subjectId) : null;
  const cacheKey = `${date}|${subjectId || ''}`;
  const force = req.query.force === '1' || req.query.force === 'true';
  try {
    const cached = ratingCache.get(cacheKey);
    if (!force && cached && Date.now() - cached.at < 2 * 60 * 1000) {
      const payload = decorateRating(cached.payload);
      resolveNamesInBackground(payload.items);
      return res.json(payload);
    }

    const response = await meshRequest('/api/ej/rating/v1/rank/class', {
      query: {
        personId: session.contingentGuid,
        classUnitId: session.classUnitId,
        date,
        subjectId: subjectId || '',
      },
    });
    if (!response.ok) throw new Error(`Рейтинг недоступен (HTTP ${response.status}).`);
    const items = (Array.isArray(response.data) ? response.data : []).map((item) => ({
      personId: item.personId || '',
      place: item.rank?.rankPlace || 0,
      averageMark: Number(item.rank?.averageMarkFive || 0),
      status: item.rank?.rankStatus || 'stable',
      place30: item.rank?.rankPlace30 || 0,
      averageMark30: Number(item.rank?.averageMarkFive30 || 0),
      isMe: String(item.personId || '').toLowerCase() === String(session.contingentGuid || '').toLowerCase(),
      imageId: item.imageId ?? null,
      name: '',
    })).sort((a, b) => (a.place || 999999) - (b.place || 999999));

    const values = items.map((item) => item.averageMark).filter((value) => value > 0);
    const classAverage = values.length
      ? values.reduce((sum, value) => sum + value, 0) / values.length
      : null;
    const payload = { date, subjectId, items, classAverage, available: true };
    ratingCache.set(cacheKey, { payload, at: Date.now() });
    const decorated = decorateRating(payload);
    // Names are resolved in the background so the rating itself opens instantly.
    resolveNamesInBackground(decorated.items);
    res.json(decorated);
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});

// Apply cached display names without delaying the response. Missing names are
// filled by a follow-up request once the background resolver has warmed up.
function decorateRating(payload) {
  if (!payload) return payload;
  const items = (payload.items || []).map((item, index) => {
    let name = item.name;
    if (item.isMe) name = session.profile?.full_name || 'Вы';
    if (!name && item.personId) name = cachedPersonName(item.personId);
    return {
      ...item,
      displayPlace: item.place || index + 1,
      name: name || '',
    };
  });
  const me = items.find((item) => item.isMe) || null;
  const values = items.map((item) => item.averageMark).filter((value) => value > 0);
  const classAverage = values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : (payload.classAverage ?? null);
  return {
    ...payload,
    items,
    me: me ? { ...me, place: items.findIndex((item) => item.isMe) + 1 } : null,
    classAverage,
    namesPending: items.some((item) => !item.isMe && !item.name),
  };
}

app.get('/api/portfolio', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  try {
    res.json(await loadPortfolio(req.query.force === '1'));
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});

app.get('/api/gifts', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  try {
    res.json(await loadGifts(req.query.force === '1'));
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});

app.post('/api/gifts/claim', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  try {
    const response = await meshRequest('/api/gamification/v1/rewards/system_gift', {
      method: 'POST',
      body: {},
    });
    if (!response.ok) {
      // «Уже получен» тоже считаем закрытым на сегодня, чтобы не спамить запросами.
      if ([400, 403, 409].includes(response.status)) {
        dailyGiftClaimedOn = dateKeyNow();
        giftCache.data = null;
        giftCache.at = 0;
        return res.json({
          ok: false,
          message: 'Ежедневный подарок уже получен сегодня. Возвращайся завтра!',
          gifts: await loadGifts(true).catch(() => null),
        });
      }
      return res.status(response.status || 502).json({
        error: 'МЭШ не выдал ежедневный подарок. Попробуй позже.',
      });
    }
    dailyGiftClaimedOn = dateKeyNow();
    giftCache.data = null;
    giftCache.at = 0;
    dataCache = null;
    dataCacheAt = 0;
    res.json({
      ok: true,
      message: 'Ежедневный подарок получен: +150 звёзд.',
      gifts: await loadGifts(true),
    });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});

app.post('/api/gifts/send', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const rewardId = String(body.rewardId || '').trim();
  const recipientGamificationId = String(body.recipientGamificationId || '').trim();
  let recipientId = Number(body.recipientProfileId || 0);
  const comment = String(body.comment || '').slice(0, 300);
  const anonymous = body.anonymous === true;
  if (!rewardId) return res.status(400).json({ error: 'Не выбран подарок.' });
  try {
    const profile = await loadGamification();
    if (!profile) return res.status(503).json({ error: 'Геймификация МЭШ недоступна.' });
    const senderId = profile.gamificationId || String(profile.id || session.profileId || '');
    let recipientName = '';
    if (!recipientId) {
      if (!recipientGamificationId) {
        return res.status(400).json({ error: 'Выбери, кому подарить подарок.' });
      }
      const person = await meshRequest('/api/gamification/v1/persons', {
        query: { gamificationId: recipientGamificationId.toUpperCase() },
      });
      if (!person.ok || !person.data) {
        return res.status(404).json({ error: 'Ученик с таким ID не найден.' });
      }
      recipientId = Number(person.data.id || 0);
      recipientName = fullPersonName(person.data);
      if (person.data.isReceiveRewardsAllowed === false) {
        return res.status(403).json({ error: 'Этот ученик ограничил получение подарков в настройках.' });
      }
    }
    if (!recipientId) return res.status(400).json({ error: 'Не удалось определить получателя.' });
    const response = await meshRequest(
      `/api/gamification/v1/profiles/${encodeURIComponent(senderId)}/rewards/${encodeURIComponent(rewardId)}`,
      {
        method: 'POST',
        body: {
          comment,
          recipientProfileIds: [recipientId],
          sendingMode: anonymous ? 'PRIVATE' : 'PUBLIC',
        },
        timeout: 15000,
      }
    );
    if (!response.ok) {
      return res.status(response.status || 502).json({
        error: response.status === 402
          ? 'Недостаточно звёзд на балансе.'
          : 'МЭШ не принял подарок. Попробуй ещё раз.',
      });
    }
    giftCache.data = null;
    giftCache.at = 0;
    dataCache = null;
    dataCacheAt = 0;
    res.json({
      ok: true,
      message: `Подарок отправлен${recipientName ? ` для ${recipientName}` : ''}.`,
      gifts: await loadGifts(true),
    });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});

app.post('/api/gifts/works/:id/claim', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  const workId = String(req.params.id || '').trim();
  if (!workId) return res.status(400).json({ error: 'Не выбрано задание.' });
  try {
    const profile = await loadGamification();
    if (!profile) return res.status(503).json({ error: 'Геймификация МЭШ недоступна.' });

    // Stars are awarded only for work MESH itself marks as available for
    // points. Never allow a blind claim: refresh the real work list first.
    const gifts = await loadGifts(true).catch(() => null);
    const work = (gifts?.works || []).find((item) => String(item.id) === workId);
    if (!work) {
      return res.status(404).json({ error: 'Задание не найдено в списке МЭШ. Обнови страницу.' });
    }
    if (work.status === 'completed') {
      return res.status(409).json({ error: 'Звёзды за это задание уже получены.' });
    }
    if (!work.canClaim || work.status !== 'pending') {
      return res.status(409).json({
        error: 'Сначала реши задание. Звёзды начисляются только после выполнения — открой задание кнопкой «Решить».',
      });
    }

    const gamificationId = profile.gamificationId || String(profile.id || session.profileId || '');
    const response = await meshRequest(
      `/api/gamification/v1/profiles/${encodeURIComponent(gamificationId)}/works/${encodeURIComponent(workId)}/points`,
      { method: 'PATCH', timeout: 15000 }
    );
    if (!response.ok) {
      return res.status(response.status || 502).json({ error: 'Не удалось начислить звёзды за задание.' });
    }
    giftCache.data = null;
    giftCache.at = 0;
    dataCache = null;
    dataCacheAt = 0;
    res.json({ ok: true, gifts: await loadGifts(true) });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});

app.get('/api/gifts/works/:id/launch', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  const workId = String(req.params.id || '').trim();
  if (!workId) return res.status(400).json({ error: 'Не выбрано задание.' });
  try {
    const work = await loadGiftWork(workId);
    if (!work) return res.status(404).json({ error: 'Задание не найдено в списке МЭШ.' });
    if (work.status === 'completed') {
      return res.status(409).json({ error: 'Это задание уже выполнено.' });
    }
    if (!work.materialId) {
      return res.status(409).json({ error: 'У задания нет материала для запуска. Открой его в МЭШ.' });
    }
    const absolute = await resolveWorkLaunchUrl(work);
    res.json({ ok: true, url: absolute, work: { id: work.id, name: work.name } });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});

app.get('/api/version', (req, res) => {
  let version = '2.0.0';
  try { version = require('./package.json').version || version; } catch { /* default */ }
  res.json({ version });
});

app.post('/api/cdz/start', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  try {
    const target = await resolveCdzLaunch(req.body || {});
    const pageUrl = cdzDerivePageUrl(target.url);
    const challenge = cdzChallengeOf(pageUrl) || cdzChallengeOf(target.url);
    if (!challenge) throw new Error('В ссылке запуска нет задания ЦДЗ.');
    const attempt = await cdzWithRetry(target.url, async ({ jar, auth }) => {
      try {
        return await cdzApiPost(
          `/webtests/exam/rest/secure/challenge/${challenge}/start-attempt`,
          cdzStartAttemptPayload(challenge, pageUrl),
          jar, auth, pageUrl,
        );
      } catch (error) {
        // Mirrors the reference client: an attempt with a full LRS body can be
        // rejected with 422/500 when the launch link has no LRS params.
        if (error?.status !== 422 && error?.status !== 500) throw error;
        return cdzApiPost(
          `/webtests/exam/rest/secure/challenge/${challenge}/start-attempt`,
          {},
          jar, auth, pageUrl,
        );
      }
    });
    const attemptId = cdzAttemptId(attempt);
    const tasks = cdzSolveTasks(attempt);
    if (!attemptId || !tasks.length) throw new Error('В задании ЦДЗ не удалось найти вопросы.');
    res.json({
      ok: true,
      title: target.title || 'ЦДЗ',
      challenge,
      attemptId,
      pageUrl,
      tasks: tasks.map(cdzCleanSolveTask),
      startedAt: attempt?.challenge_attempt_started_at || attempt?.started_at || '',
    });
  } catch (error) {
    const message = safeError(error.message);
    res.status(error.status === 401 ? 401 : 502).json({
      error: /cookie|сесси/i.test(message)
        ? 'Не удалось открыть ЦДЗ: нужна свежая cookie-сессия МЭШ. Войди через QR-код и попробуй ещё раз.'
        : message,
    });
  }
});

app.post('/api/cdz/answer', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  try {
    const challenge = String(req.body?.challenge || '').trim();
    const attemptId = Number(req.body?.attemptId || 0);
    const taskId = Number(req.body?.taskId || 0);
    const answer = req.body?.answer;
    const pageUrl = String(req.body?.pageUrl || `${CDZ_BASE}/exam/challenge/${challenge}`);
    if (!challenge || !attemptId || !taskId || !answer || typeof answer !== 'object') {
      return res.status(400).json({ error: 'Неполные данные ответа.' });
    }
    const payload = JSON.stringify({
      challenge_task_id: taskId,
      challenge_attempt_id: attemptId,
      answer,
    });
    await cdzWithRetry(pageUrl, async ({ jar, auth }) => {
      // Hand-built multipart body works in every runtime (Node 12 on Android too).
      const boundary = `----meshplus${crypto.randomBytes(8).toString('hex')}`;
      const multipart = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="request"; filename="blob"\r\nContent-Type: application/json\r\n\r\n`, 'utf8'),
        Buffer.from(payload, 'utf8'),
        Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'),
      ]);
      await cdzApiMultipart('/webtests/exam/rest/secure/challenge/task/answer', multipart, `multipart/form-data; boundary=${boundary}`, jar, auth, pageUrl);
    });
    res.json({ ok: true });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});

app.post('/api/cdz/finish', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  try {
    const challenge = String(req.body?.challenge || '').trim();
    const attemptId = Number(req.body?.attemptId || 0);
    const pageUrl = String(req.body?.pageUrl || `${CDZ_BASE}/exam/challenge/${challenge}`);
    if (!challenge || !attemptId) return res.status(400).json({ error: 'Неполные данные попытки.' });
    const result = await cdzWithRetry(pageUrl, async ({ jar, auth }) => {
      await cdzApiPost(
        `/webtests/exam/rest/secure/challenge/${challenge}/complete_attempt`,
        { challenge_id: Number(challenge) || 0 },
        jar, auth, pageUrl,
      );
      try {
        return await cdzApiGet(`/webtests/exam/rest/secure/challenge/${challenge}/attempt/${attemptId}/result`, jar, auth, pageUrl);
      } catch {
        return null; // result may be unavailable right after completion
      }
    });
    res.json({ ok: true, result });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});

app.get('/api/cdz/image', async (req, res) => {
  if (!session.meshToken) return res.status(401).end();
  const raw = String(req.query.url || '');
  let target;
  try { target = new URL(raw); } catch { return res.status(400).end(); }
  if (target.protocol !== 'https:' || !/(^|\.)mos\.ru$/i.test(target.hostname)) return res.status(400).end();
  try {
    const { jar, auth } = await cdzEnsureSession(target.toString());
    const headers = cdzApiHeaders(auth, jar, `${CDZ_BASE}/exam/`, null);
    delete headers.Accept;
    delete headers['X-Mes-Subsystem'];
    delete headers['User-Id'];
    delete headers['Profile-Id'];
    delete headers.Authorization;
    const response = await fetchWithTimeout(target.toString(), { headers });
    if (!response.ok) return res.status(response.status || 502).end();
    const buffer = Buffer.from(await response.arrayBuffer());
    res.setHeader('Content-Type', response.headers.get('content-type') || 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(buffer);
  } catch {
    res.status(502).end();
  }
});

app.post('/api/cdz/export/:id', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  const workId = String(req.params.id || '').trim();
  if (!workId) return res.status(400).json({ error: 'Не выбрано задание.' });
  try {
    const work = await loadGiftWork(workId);
    if (!work) return res.status(404).json({ error: 'Задание не найдено в списке МЭШ.' });
    if (!work.materialId) {
      return res.status(409).json({ error: 'У задания нет ЦДЗ-материала.' });
    }
    const startUrl = await resolveWorkLaunchUrl(work);
    const payload = await collectCdzExport(startUrl, work.name || 'ЦДЗ');
    res.json(payload);
  } catch (error) {
    const message = safeError(error.message);
    res.status(error.status === 401 ? 401 : 502).json({
      error: /cookie|сесси/i.test(message)
        ? 'Не удалось открыть ЦДЗ: нужна свежая cookie-сессия МЭШ. Войди через QR-код и попробуй ещё раз.'
        : message,
    });
  }
});

app.get('/api/homework/:id/launch', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  const id = String(req.params.id || '').trim();
  const materialId = String(req.query.material || req.query.material_id || '').trim();
  if (!id) return res.status(400).json({ error: 'Не выбрано задание.' });
  try {
    const item = await loadHomeworkItem(id);
    if (!item) return res.status(404).json({ error: 'Домашнее задание не найдено.' });
    const launch = await resolveHomeworkLaunch(item, materialId);
    res.json({
      ok: true,
      url: launch.url,
      test: launch.test,
      tests: launch.tests,
      homework: { id: item.id, name: item.subject_name },
    });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});

app.post('/api/homework/:id/cdz', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  const id = String(req.params.id || '').trim();
  if (!id) return res.status(400).json({ error: 'Не выбрано задание.' });
  try {
    const item = await loadHomeworkItem(id);
    if (!item) return res.status(404).json({ error: 'Домашнее задание не найдено.' });
    const materialId = String(req.body?.material_id || req.body?.materialId || '').trim()
      || item.digital_materials?.[0]?.material_id
      || item.materials?.[0]?.material_id
      || '';
    const launch = await resolveHomeworkLaunch(item, materialId);
    const title = `${launch.test.title || item.subject_name || 'ЦДЗ'}${item.subject_name ? ` · ${item.subject_name}` : ''}`;
    const payload = await collectCdzExport(launch.url, title);
    res.json({ ...payload, test: launch.test, tests: launch.tests });
  } catch (error) {
    const message = safeError(error.message);
    res.status(error.status === 401 ? 401 : 502).json({
      error: /cookie|сесси/i.test(message)
        ? 'Не удалось открыть ЦДЗ: нужна свежая cookie-сессия МЭШ. Войди через QR-код и попробуй ещё раз.'
        : message,
    });
  }
});

app.get('/api/card', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  try {
    const response = await meshRequest('/api/family/mobile/v1/student-card', {
      query: { student_id: session.studentId },
      subsystem: 'familypom',
    });
    if (!response.ok) throw new Error(`Карта недоступна (HTTP ${response.status}).`);
    res.json({ card: response.data, available: true });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});

app.post('/api/card/qr', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  try {
    const response = await meshRequest('/api/family/mobile/v1/student-card/qr', {
      method: 'POST',
      query: { student_id: session.studentId },
      subsystem: 'familypom',
      body: {},
    });
    if (!response.ok) throw new Error(`QR карты недоступен (HTTP ${response.status}).`);
    res.json({ qr: response.data });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});

app.get('/api/meals', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  try {
    const meals = await loadMeals(req.query.force === '1');
    res.json(meals);
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});

app.get('/api/moskvenok', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  try {
    res.json(await loadMoskvenok(req.query.force === '1'));
  } catch (error) {
    res.json({ available: false, error: safeError(error.message) });
  }
});

app.post('/api/moskvenok/enable', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  try {
    const sessionInfo = await obtainMoskvenokSession(true);
    const settingsResponse = await moskvenokApiRequest(sessionInfo, '/api/v3/edm/mp/settings/docs');
    if (settingsResponse.status === 401 || settingsResponse.status === 403) {
      moskvenokQrCache.data = null;
      return res.status(409).json({ error: 'Сессия карты истекла. Перезайди в MESH+ по QR-коду МЭШ.' });
    }
    if (!settingsResponse.ok) {
      return res.status(502).json({ error: `Не удалось получить настройки карты (HTTP ${settingsResponse.status}).` });
    }
    const current = settingsResponse.data || {};
    if (!Array.isArray(current.profile) && !Array.isArray(current.favorites)) {
      return res.status(409).json({ error: 'Настройки документов не загрузились. Не менял их, чтобы не отключить остальные сервисы.' });
    }
    const mergeId = (values) => [...new Set([...(Array.isArray(values) ? values : []), 22])];
    const updated = {
      profile: mergeId(current.profile),
      favorites: mergeId(current.favorites),
    };
    const saved = await moskvenokApiRequest(sessionInfo, '/api/v3/edm/mp/settings/docs', {
      method: 'POST',
      body: updated,
    });
    if (!saved.ok && (saved.status < 300 || saved.status >= 400)) {
      return res.status(502).json({ error: `Не удалось подключить Москвёнок (HTTP ${saved.status}).` });
    }
    moskvenokQrCache.data = null;
    res.json(await loadMoskvenok(true));
  } catch (error) {
    res.status(/войд|сессия карты|QR-коду/i.test(error.message) ? 409 : 502)
      .json({ error: safeError(error.message) });
  }
});

app.get('/api/homework/:id/attachment/:fileId', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  const id = Number(req.params.id);
  const fileId = Number(req.params.fileId);
  if (!id || !fileId) return res.status(400).json({ error: 'Некорректная ссылка на файл.' });
  try {
    const url = new URL(`${MESH_API_BASE}/api/family/mobile/v1/homeworks/${id}/attachment/${fileId}`);
    const response = await fetchWithTimeout(url.toString(), {
      headers: {
        Authorization: `Bearer ${session.meshToken}`,
        'Profile-Id': String(session.profileId || 0),
        'x-mes-subsystem': MESH_SUBSYSTEM,
        'client-type': MESH_CLIENT_TYPE,
        Accept: '*/*',
      },
    });
    if (!response.ok) {
      return res.status(response.status || 502).json({ error: `Файл недоступен (HTTP ${response.status}).` });
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    res.setHeader('Content-Type', response.headers.get('content-type') || 'application/octet-stream');
    const disposition = response.headers.get('content-disposition');
    res.setHeader('Content-Disposition', disposition || `attachment; filename="homework-${id}-${fileId}"`);
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.send(buffer);
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});

app.post('/api/refresh', async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: 'Нет активной сессии.' });
  dataCache = null;
  dataCacheAt = 0;
  try {
    const data = await loadAllData(true);
    res.json({ ok: true, updatedAt: data.updatedAt });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});

app.post('/api/homework/:id/done', async (req, res) => {
  const id = Number(req.params.id);
  if (!id) return res.status(400).json({ error: 'Некорректный идентификатор задания.' });
  try {
    const response = await meshRequest(`/api/family/mobile/v1/homeworks/${id}/done`, { method: 'POST' });
    if (!response.ok) return res.status(response.status || 502).json({ error: 'МЭШ не принял отметку выполнения.' });
    dataCache = null;
    res.json({ ok: true });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});

app.post('/api/homework/:id/undone', async (req, res) => {
  const id = Number(req.params.id);
  if (!id) return res.status(400).json({ error: 'Некорректный идентификатор задания.' });
  try {
    const response = await meshRequest(`/api/family/mobile/v1/homeworks/${id}/done`, { method: 'DELETE' });
    if (!response.ok) return res.status(response.status || 502).json({ error: 'МЭШ не снял отметку выполнения.' });
    dataCache = null;
    res.json({ ok: true });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});

/* ------------------------------------------------------------------ */
/* proactive token refresh                                            */
/* ------------------------------------------------------------------ */

const AUTO_REFRESH_BEFORE_MS = Math.max(30, Number(process.env.MESH_REFRESH_BEFORE_SECONDS || 300)) * 1000;
let refreshTicking = false;

async function proactiveRefreshTick() {
  if (refreshTicking || !session.meshToken) return;
  const deadline = refreshDeadline();
  const cdzExp = jwtExpiresAt(cdzSessionCache.auth?.token);
  const meshDue = deadline && deadline - Date.now() <= AUTO_REFRESH_BEFORE_MS;
  const cdzDue = cdzExp && cdzExp - Date.now() <= AUTO_REFRESH_BEFORE_MS;
  if (!meshDue && !cdzDue) return;
  refreshTicking = true;
  let changed = false;
  try {
    if (meshDue && (session.meshRefreshToken || session.mosRefreshToken)) {
      const ok = await refreshSession().catch(() => false);
      if (ok) {
        session.updatedAt = Date.now();
        persistSession();
        if (authState.status === 'connected') authState.message = 'Сессия продлена автоматически.';
        changed = true;
      }
    }
    if (cdzDue && cdzSessionCache.auth?.token) {
      await cdzEnsureSession(`${CDZ_BASE}/exam/`).catch(() => null);
    }
  } finally {
    refreshTicking = false;
    if (changed) dataCache = null;
  }
}

const refreshTimer = setInterval(proactiveRefreshTick, 30 * 1000);
if (typeof refreshTimer.unref === 'function') refreshTimer.unref();
setTimeout(() => { proactiveRefreshTick().catch(() => null); }, 2500).unref?.();

/* ------------------------------------------------------------------ */
/* static files + startup                                             */
/* ------------------------------------------------------------------ */

const BLOCKED_FILES = new Set(['server.js', 'package.json', 'package-lock.json', '.env', '.env.example', '.oauth-client.json', '.mesh-session.json', 'README.md']);

app.use((req, res, next) => {
  const name = path.basename(decodeURIComponent(req.path || ''));
  if (BLOCKED_FILES.has(name) || name.startsWith('.')) return res.status(404).end();
  next();
});

app.use(express.static(__dirname, { index: 'index.html', dotfiles: 'ignore' }));

const sessionRestored = restoreSession();

app.listen(PORT, HOST, async () => {
  console.log(`MESH+ local UI: http://${HOST}:${PORT}`);
  if (!ENV_CLIENT_ID) {
    console.log('OAuth client: будет зарегистрирован автоматически (software statement).');
  } else {
    console.log('OAuth client: используется MOS_OAUTH_CLIENT_ID из .env.');
  }
  if (sessionRestored) {
    console.log('Сессия МЭШ восстановлена из локального хранилища.');
    if (!session.profile) {
      try {
        await loadProfile();
        await loadAllData(true).catch(() => null);
        authState = { status: 'connected', message: 'Сессия МЭШ восстановлена после перезапуска.' };
        persistSession();
      } catch (error) {
        authState = { status: 'error', message: safeError(error.message) };
        console.log(`Сохранённая сессия не подошла: ${authState.message}`);
      }
    }
  } else if (SEED_TOKEN) {
    try {
      session.meshToken = rawToken(SEED_TOKEN);
      await loadProfile();
      await loadAllData(true).catch(() => null);
      authState = { status: 'connected', message: 'Сессия восстановлена из MESH_TOKEN.' };
      persistSession();
      console.log('MESH_TOKEN принят, данные загружены.');
    } catch (error) {
      session.meshToken = null;
      authState = { status: 'error', message: safeError(error.message) };
      console.log(`MESH_TOKEN отклонён: ${authState.message}`);
    }
  }
});

function callbackPage(ok, message) {
  const safe = String(message || '').replace(/[<>&"]/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch]));
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>MESH+</title>
<style>body{font-family:system-ui,sans-serif;background:#101114;color:#eef2f6;display:grid;place-items:center;height:100vh;margin:0}main{max-width:420px;padding:28px;border-radius:20px;background:#181b21;text-align:center}button{margin-top:16px;padding:12px 20px;border:0;border-radius:999px;background:${ok ? '#b6f36b' : '#ff806e'};color:#101114;font-weight:700;cursor:pointer}a{color:#b6f36b}</style></head>
<body><main><h1>${ok ? 'MESH+ подключён' : 'Не удалось войти'}</h1><p>${safe}</p>
<button onclick="window.close()">Закрыть окно</button>
<p><a href="/">Вернуться в MESH+</a></p></main>
<script>try{if(window.opener){window.opener.postMessage({type:'mesh-oauth',ok:${ok}},'*')}}catch(e){}${ok ? 'setTimeout(()=>{try{window.close()}catch(e){}},900)' : ''}</script>
</body></html>`;
}
