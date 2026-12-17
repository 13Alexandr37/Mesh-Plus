"use strict";
var _a, _b;
const express = require("express");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const QRCode = require("qrcode");
const DATA_DIR = path.resolve(process.env.MESH_DATA_DIR || __dirname);
try {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 448 });
} catch {
}
(function loadDotEnv() {
  try {
    const text = fs.readFileSync(path.join(DATA_DIR, ".env"), "utf8");
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq < 0) continue;
      const key = line.slice(0, eq).trim();
      if (!key) continue;
      let value = line.slice(eq + 1).trim();
      if (value.startsWith('"') && value.endsWith('"') || value.startsWith("'") && value.endsWith("'")) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  } catch {
  }
})();
const app = express();
const PORT = Number(process.env.PORT || 8787);
const HOST = "127.0.0.1";
const REDIRECT_URI = process.env.OAUTH_REDIRECT_URI || `http://${HOST}:${PORT}/oauth/callback`;
const NATIVE_REDIRECT_URI = process.env.MOS_OAUTH_NATIVE_REDIRECT_URI || "dnevnik-mes://oauth2redirect";
const AUTHORIZATION_ENDPOINT = process.env.MOS_OAUTH_AUTHORIZATION_ENDPOINT || "https://login.mos.ru/sps/oauth/ae";
const TOKEN_ENDPOINT = process.env.MOS_OAUTH_TOKEN_ENDPOINT || "https://login.mos.ru/sps/oauth/te";
const REGISTER_ENDPOINT = process.env.MOS_OAUTH_REGISTER_ENDPOINT || "https://login.mos.ru/sps/oauth/register";
const ENV_CLIENT_ID = (process.env.MOS_OAUTH_CLIENT_ID || "").trim();
const ENV_CLIENT_SECRET = (process.env.MOS_OAUTH_CLIENT_SECRET || "").trim();
const SCOPE = process.env.MOS_OAUTH_SCOPE || "birthday contacts openid profile snils blitz_change_password blitz_user_rights blitz_qr_auth";
const DEVICE_TYPE = process.env.MOS_OAUTH_DEVICE_TYPE || "android_phone";
const QR_LOGIN_BASE = (process.env.MOS_QR_LOGIN_BASE || "https://login.mos.ru").replace(/\/+$/, "");
const QR_SCHOOL_BASE = (process.env.MOS_QR_SCHOOL_BASE || "https://school.mos.ru").replace(/\/+$/, "");
const QR_CLIENT_ID = process.env.MOS_QR_CLIENT_ID || "dnevnik.mos.ru";
const QR_REDIRECT_URI = process.env.MOS_QR_REDIRECT_URI || `${QR_SCHOOL_BASE}/v3/auth/sudir/callback`;
const QR_SCOPE = process.env.MOS_QR_SCOPE || "openid profile birthday contacts snils blitz_user_rights blitz_change_password offline_access";
const QR_USER_AGENT = process.env.MOS_QR_USER_AGENT || "Mozilla/5.0 (X11; Linux x86_64; rv:159.0) Gecko/20100101 Firefox/159.0";
const MESH_API_BASE = (process.env.MESH_API_BASE || "https://school.mos.ru").replace(/\/+$/, "");
const MESH_AUTH_URL = process.env.MESH_AUTH_URL || `${MESH_API_BASE}/v3/auth/sudir/auth`;
const MESH_REFRESH_URL = process.env.MESH_REFRESH_URL || `${MESH_API_BASE}/v3/token/refresh`;
const MESH_SUBSYSTEM = process.env.MESH_SUBSYSTEM || "familymp";
const MESH_CLIENT_TYPE = process.env.MESH_CLIENT_TYPE || "diary-mobile";
const MESH_COLLEGE = process.env.MESH_COLLEGE === "1";
const SEED_TOKEN = (process.env.MESH_TOKEN || "").trim();
const DATA_TTL_MS = Math.max(5, Number(process.env.MESH_DATA_TTL_SECONDS || 45)) * 1e3;
const REQUEST_TIMEOUT_MS = Math.max(5e3, Number(process.env.MESH_REQUEST_TIMEOUT_MS || 2e4));
const INITIAL_ACCESS_TOKEN = process.env.MOS_OAUTH_INITIAL_ACCESS_TOKEN || "ZPw1bweVJlJAGrRzXRTjPpToF53DOWCr2c5hGSUJQZvuE9MtLEOuQXGSFAAmiT5NlAYyzTwUaWbsaXLg7s0Pvg";
const SOFTWARE_STATEMENT = process.env.MOS_OAUTH_SOFTWARE_STATEMENT || "eyJraWQiOiJkZWZhdWx0IiwidHlwIjoiSldUIiwiYmxpdHo6a2luZCI6IlNPRlRfU1RNIiwiYWxnIjoiUlMyNTYifQ.eyJncmFudF90eXBlcyI6WyJhdXRob3JpemF0aW9uX2NvZGUiLCJjbGllbnRfY3JlZGVudGlhbHMiLCJyZWZyZXNoX3Rva2VuIiwidXJuOmlldGY6cGFyYW1zOm9hdXRoOmdyYW50LXR5cGU6dG9rZW4tZXhjaGFuZ2UiXSwic2NvcGUiOiJiaXJ0aGRheSBibGl0el9jaGFuZ2VfcGFzc3dvcmQgYmxpdHpfcXJfYXV0aCBibGl0el91c2VyX3JpZ2h0cyBjb250YWN0cyBvcGVuaWQgcHJvZmlsZSBzbmlscyIsImp0aSI6ImZmZjkwZWQ1LTZiZGQtNDU3OC1hYTMyLTc3YzQ0NTIwY2YzNSIsInNvZnR3YXJlX2lkIjoiZG5ldm5pay1tZXMiLCJzb2Z0d2FyZV92ZXJzaW9uIjoiMyIsInJlc3BvbnNlX3R5cGVzIjpbImNvZGUiXSwiaWF0IjoxNzg1OTI1NTMwLCJpc3MiOiJodHRwczovL2xvZ2luLm1vcy5ydSIsInJlZGlyZWN0X3VyaXMiOlsiZG5ldm5pay1tZXM6LyJdLCJhdWQiOlsiZG5ldm5pay1tZXMiXX0.MdwxLwmvFsGHAYYrq7EVR-uiMy7w3-cVc4UXCi2dU1uQjSFucgvVju4hl_EXlFHKbj6WHn_RRIM9RTku2h7FXhr0SmEv1Dm47oDb3CPhtcipSjPdQ0xKLU1dymM_HTsAYHGtlwIFdUmsPnFE2BOHjQ6HOr6lzLJ0mk7WxRkZDqkYehxhhT2ZV3b9SplggJBP92UId6X1Ad2QpRLATiPEKqViRbd1coEpdD907jYOE0lMwJ8f2S5C2mAsUKdTZrqHR7rnPvm5LTlIN0yBd3d92jkUYmgHBSMwki8YQb7gb736iZv1XZf6eN2CQP1jNDsuQeggUaMx_jws1D7t1qRSJg";
let session = {
  meshToken: null,
  meshRefreshToken: null,
  mosAccessToken: null,
  mosRefreshToken: null,
  mosExpiresAt: 0,
  profileId: 0,
  studentId: 0,
  personId: 0,
  contingentGuid: "",
  classUnitId: 0,
  classLevelId: 0,
  classUid: "",
  profile: null,
  children: [],
  updatedAt: 0
};
const SESSION_STORE_FILE = path.join(DATA_DIR, ".mesh-session.json");
function persistSession() {
  try {
    if (!session.meshToken) {
      fs.rmSync(SESSION_STORE_FILE, { force: true });
      return;
    }
    fs.writeFileSync(SESSION_STORE_FILE, JSON.stringify({ ...session, savedAt: Date.now() }), { mode: 384 });
    try {
      fs.chmodSync(SESSION_STORE_FILE, 384);
    } catch {
    }
  } catch {
  }
}
function restoreSession() {
  try {
    const saved = JSON.parse(fs.readFileSync(SESSION_STORE_FILE, "utf8"));
    if (!saved || typeof saved.meshToken !== "string" || !saved.meshToken) return false;
    session = { ...session, ...saved };
    authState = session.profile ? { status: "connected", message: "\u0421\u0435\u0441\u0441\u0438\u044F \u041C\u042D\u0428 \u0432\u043E\u0441\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u0430 \u043F\u043E\u0441\u043B\u0435 \u043F\u0435\u0440\u0435\u0437\u0430\u043F\u0443\u0441\u043A\u0430." } : { status: "authenticating", message: "\u0421\u0435\u0441\u0441\u0438\u044F \u041C\u042D\u0428 \u0432\u043E\u0441\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u0430, \u0437\u0430\u0433\u0440\u0443\u0436\u0430\u044E \u043F\u0440\u043E\u0444\u0438\u043B\u044C\u2026" };
    return true;
  } catch {
    return false;
  }
}
let authState = { status: "disconnected", message: "\u041D\u0430\u0436\u043C\u0438 \xAB\u0412\u043E\u0439\u0442\u0438 \u0447\u0435\u0440\u0435\u0437 mos.ru\xBB, \u0447\u0442\u043E\u0431\u044B \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0434\u043D\u0435\u0432\u043D\u0438\u043A." };
let pending = null;
let qrLogin = null;
let clientCache = null;
let dataCache = null;
let dataCacheAt = 0;
let refreshPromise = null;
const personNameCache = /* @__PURE__ */ new Map();
const giftCache = { data: null, at: 0 };
const portfolioCache = { data: null, at: 0 };
const mealsCache = { data: null, at: 0, key: "" };
const moskvenokQrCache = { data: null, at: 0, key: "" };
const ratingCache = /* @__PURE__ */ new Map();
const cdzSessionCache = { cookies: null, auth: null, at: 0 };
let dailyGiftClaimedOn = "";
app.disable("x-powered-by");
app.use(express.json({ limit: "64kb" }));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  const remote = req.socket.remoteAddress || "";
  if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(remote)) {
    return res.status(403).json({ error: "\u0414\u043E\u0441\u0442\u0443\u043F \u0440\u0430\u0437\u0440\u0435\u0448\u0451\u043D \u0442\u043E\u043B\u044C\u043A\u043E \u0441 \u044D\u0442\u043E\u0433\u043E \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0430." });
  }
  next();
});
function base64Url(bytes) {
  return Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function createPkce() {
  const verifier = base64Url(crypto.randomBytes(48));
  const challenge = base64Url(crypto.createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}
function rawToken(value) {
  return String(value || "").replace(/^Bearer\s+/i, "").trim();
}
function isJwt(value) {
  return rawToken(value).split(".").length >= 2;
}
function timeFromIso(value) {
  if (!value) return "";
  const match = String(value).match(/T(\d{2}:\d{2})/);
  if (match) return match[1];
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(11, 16);
}
function dateFromIso(value) {
  if (!value) return "";
  return String(value).slice(0, 10);
}
function todayIso(offsetDays = 0) {
  const d = /* @__PURE__ */ new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}
function academicYearLabel() {
  const now = /* @__PURE__ */ new Date();
  const year = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  return `${year} / ${year + 1}`;
}
function academicYearStart() {
  const now = /* @__PURE__ */ new Date();
  const year = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  return `${year}-09-01`;
}
function computeRowLimit(profileId, studentId) {
  let sum = 0;
  for (const ch of String(profileId || "")) if (ch >= "0" && ch <= "9") sum += Number(ch);
  for (const ch of String(studentId || "")) if (ch >= "0" && ch <= "9") sum += Number(ch);
  return String(sum);
}
function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
function collectArray(value, keys) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return [];
  for (const key of keys) {
    if (Array.isArray(value[key])) return value[key];
  }
  for (const key of ["payload", "items", "content", "data", "result"]) {
    const nested = value[key];
    if (Array.isArray(nested)) return nested;
    if (nested && typeof nested === "object") {
      const found = collectArray(nested, keys);
      if (found.length) return found;
    }
  }
  return [];
}
function safeError(message) {
  const text = String(message || "");
  if (/40[13]|Доступ заблокирован|invalid_token|blocked/i.test(text)) {
    return "mos.ru \u043E\u0442\u043A\u043B\u043E\u043D\u0438\u043B \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0443\u044E \u0440\u0435\u0433\u0438\u0441\u0442\u0440\u0430\u0446\u0438\u044E \u043A\u043B\u0438\u0435\u043D\u0442\u0430. \u0423\u043A\u0430\u0436\u0438 \u043E\u0444\u0438\u0446\u0438\u0430\u043B\u044C\u043D\u044B\u0439 MOS_OAUTH_CLIENT_ID \u0432 .env \u0438\u043B\u0438 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0439 \xAB\u0418\u043C\u043F\u043E\u0440\u0442\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u0442\u043E\u043A\u0435\u043D\xBB.";
  }
  if (/Автоматическая регистрация/i.test(text)) {
    return "\u0410\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0430\u044F \u0440\u0435\u0433\u0438\u0441\u0442\u0440\u0430\u0446\u0438\u044F OAuth-\u043A\u043B\u0438\u0435\u043D\u0442\u0430 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430. \u0423\u043A\u0430\u0436\u0438 MOS_OAUTH_CLIENT_ID \u0432 .env \u0438\u043B\u0438 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0439 \xAB\u0418\u043C\u043F\u043E\u0440\u0442\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u0442\u043E\u043A\u0435\u043D\xBB.";
  }
  if (/invalid_grant|invalid_code/i.test(text)) return "\u041A\u043E\u0434 \u0430\u0432\u0442\u043E\u0440\u0438\u0437\u0430\u0446\u0438\u0438 \u0438\u0441\u0442\u0451\u043A. \u041D\u0430\u0447\u043D\u0438 \u0432\u0445\u043E\u0434 \u0437\u0430\u043D\u043E\u0432\u043E.";
  if (/invalid_client|unauthorized_client/i.test(text)) {
    return "OAuth-\u043A\u043B\u0438\u0435\u043D\u0442 \u043D\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D \u0434\u043B\u044F \u044D\u0442\u043E\u0433\u043E redirect URI. \u0423\u043A\u0430\u0436\u0438 \u043E\u0444\u0438\u0446\u0438\u0430\u043B\u044C\u043D\u044B\u0439 MOS_OAUTH_CLIENT_ID \u0432 .env.";
  }
  if (/fetch failed|ENOTFOUND|ECONN|ETIMEDOUT|network/i.test(text)) return "\u041D\u0435\u0442 \u0441\u0432\u044F\u0437\u0438 \u0441 \u0441\u0435\u0440\u0432\u0435\u0440\u0430\u043C\u0438 mos.ru / \u041C\u042D\u0428. \u041F\u0440\u043E\u0432\u0435\u0440\u044C \u0438\u043D\u0442\u0435\u0440\u043D\u0435\u0442 \u0438 VPN.";
  if (/client|redirect|unauthorized/i.test(text)) return "OAuth-\u043A\u043B\u0438\u0435\u043D\u0442 \u043D\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D \u0434\u043B\u044F \u044D\u0442\u043E\u0433\u043E redirect URI.";
  if (/E1105/i.test(text)) return "\u041E\u0448\u0438\u0431\u043A\u0430 \u043E\u0442\u0441\u0443\u0442\u0441\u0442\u0432\u0438\u044F \u0421\u041D\u0418\u041B\u0421 (E1105): \u043F\u0440\u043E\u0432\u0435\u0440\u044C \u0421\u041D\u0418\u041B\u0421 \u043D\u0430 mos.ru.";
  if (/E1112/i.test(text)) return "\u0423\u0447\u0451\u0442\u043D\u0430\u044F \u0437\u0430\u043F\u0438\u0441\u044C \u041C\u042D\u0428 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u0430 (E1112): \u043F\u0440\u043E\u0432\u0435\u0440\u044C \u0424\u0418\u041E, \u0421\u041D\u0418\u041B\u0421 \u0438 \u043A\u043E\u043D\u0442\u0430\u043A\u0442\u044B \u043D\u0430 mos.ru.";
  if (/E1110/i.test(text)) return "\u0414\u043E\u0441\u0442\u0443\u043F \u043E\u0433\u0440\u0430\u043D\u0438\u0447\u0435\u043D (E1110): \u0443\u0447\u0451\u0442\u043D\u0430\u044F \u0437\u0430\u043F\u0438\u0441\u044C \u0415\u0421\u0418\u0410 \u043D\u0435\u043F\u043E\u043B\u043D\u0430\u044F \u0438\u043B\u0438 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430 \u0434\u043B\u044F \u041C\u042D\u0428.";
  return text || "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u044C \u0432\u0445\u043E\u0434 \u0447\u0435\u0440\u0435\u0437 mos.ru.";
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
function qrCookieHeader(jar) {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}
function qrStoreCookies(jar, response) {
  let list = [];
  try {
    if (typeof response.headers.getSetCookie === "function") list = response.headers.getSetCookie();
  } catch {
  }
  if (!list.length) {
    const combined = response.headers.get("set-cookie");
    if (combined) list = combined.split(/,(?=[^;]+=)/);
  }
  for (const raw of list) {
    const pair = String(raw).split(";")[0].trim();
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    let value = pair.slice(eq + 1).trim();
    try {
      value = decodeURIComponent(value);
    } catch {
    }
    if (name && value) jar.set(name, value);
  }
}
async function qrRequest(jar, method, url, options = {}) {
  const headers = {
    "User-Agent": QR_USER_AGENT,
    "Accept-Language": "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7",
    ...options.headers || {}
  };
  if (jar.size) headers.Cookie = qrCookieHeader(jar);
  let body;
  if (options.form) {
    body = new URLSearchParams(options.form).toString();
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  }
  const response = await fetchWithTimeout(url, {
    method,
    headers,
    body,
    redirect: "manual"
  });
  qrStoreCookies(jar, response);
  const text = await response.text();
  return {
    url,
    status: response.status,
    location: response.headers.get("location"),
    contentType: response.headers.get("content-type") || "",
    text
  };
}
function qrResolve(base, location) {
  try {
    return new URL(location, base).toString();
  } catch {
    return location;
  }
}
function qrIsRedirect(response) {
  return response.status >= 300 && response.status < 400 && Boolean(response.location);
}
function qrHtmlUnescape(value) {
  return String(value).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}
function qrFormAction(html, formId, fallback) {
  var _a2, _b2;
  const formRegex = new RegExp(`<form\\b[^>]*\\bid="${formId}"[^>]*>`, "i");
  const tag = ((_a2 = formRegex.exec(html)) == null ? void 0 : _a2[0]) || html;
  const action = (_b2 = /action="([^"]*)"/i.exec(tag)) == null ? void 0 : _b2[1];
  return action ? qrResolve(QR_LOGIN_BASE, qrHtmlUnescape(action)) : fallback;
}
async function qrFollow(jar, url, limit = 25) {
  let response = await qrRequest(jar, "GET", url, {
    headers: {
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Site": "same-site"
    }
  });
  for (let hop = 0; hop < limit && qrIsRedirect(response); hop++) {
    const next = qrResolve(response.url, response.location);
    response = await qrRequest(jar, "GET", next, {
      headers: {
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        Referer: response.url,
        "Sec-Fetch-Dest": "document",
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": next.startsWith(QR_SCHOOL_BASE) ? "cross-site" : "same-site"
      }
    });
  }
  return response;
}
async function qrOpenAuth(jar) {
  const authUrl = `${QR_LOGIN_BASE}/sps/oauth/ae?` + new URLSearchParams({
    response_type: "code",
    access_type: "offline",
    client_id: QR_CLIENT_ID,
    scope: QR_SCOPE,
    redirect_uri: QR_REDIRECT_URI
  }).toString();
  let response = await qrRequest(jar, "GET", authUrl, {
    headers: {
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      Referer: `${QR_SCHOOL_BASE}/`,
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Site": "same-site"
    }
  });
  for (let hop = 0; hop < 10 && qrIsRedirect(response); hop++) {
    const next = qrResolve(response.url, response.location);
    if (next.startsWith(QR_SCHOOL_BASE)) {
      await qrFollow(jar, next);
      return { pageUrl: next, reachedSchool: true };
    }
    response = await qrRequest(jar, "GET", next, {
      headers: {
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        Referer: response.url,
        "Sec-Fetch-Dest": "document",
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": "same-site"
      }
    });
  }
  return { pageUrl: response.url, reachedSchool: false, html: response.text };
}
async function qrPull(jar, pageUrl) {
  const response = await qrRequest(
    jar,
    "GET",
    `${QR_LOGIN_BASE}/sps/login/methods/headless/qrCode/pull?_=${Date.now()}`,
    {
      headers: {
        Accept: "application/json, text/javascript, */*; q=0.01",
        "X-Requested-With": "XMLHttpRequest",
        Referer: pageUrl
      }
    }
  );
  return parseJson(response.text) || { command: "", error: response.text.slice(0, 200) };
}
async function qrRefreshCode(jar, pageUrl) {
  await qrRequest(jar, "POST", `${QR_LOGIN_BASE}/sps/login/methods/headless/qrCode/refresh`, {
    form: {},
    headers: {
      Accept: "application/json, text/javascript, */*; q=0.01",
      "X-Requested-With": "XMLHttpRequest",
      Referer: pageUrl,
      Origin: QR_LOGIN_BASE
    }
  });
}
async function qrProcessResponse(jar, initial, state) {
  let response = initial;
  for (let hop = 0; hop < 40; hop++) {
    if (jar.get("aupd_token")) return { ok: true };
    if (qrIsRedirect(response)) {
      const next = qrResolve(response.url, response.location);
      response = await qrRequest(jar, "GET", next, {
        headers: {
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          Referer: response.url,
          "Sec-Fetch-Dest": "document",
          "Sec-Fetch-Mode": "navigate",
          "Sec-Fetch-Site": next.startsWith(QR_SCHOOL_BASE) ? "cross-site" : "same-site"
        }
      });
      continue;
    }
    const html = response.text || "";
    if (html.includes("verifyDiv") || html.includes("email-code")) {
      state.emailPageUrl = response.url;
      state.emailHtml = html;
      return { ok: false, needsEmail: true, pageUrl: response.url };
    }
    if (response.url.includes("askToTrust") || html.includes('id="decision"')) {
      if (state.trustDone) return { ok: false, error: "\u0411\u0440\u0430\u0443\u0437\u0435\u0440 \u043E\u0442\u043A\u043B\u043E\u043D\u0438\u043B \u0434\u043E\u0432\u0435\u0440\u0438\u0435 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0443." };
      state.trustDone = true;
      const action = qrFormAction(html, "decision", `${QR_LOGIN_BASE}/sps/login/ur/askToTrust`);
      response = await qrRequest(jar, "POST", action, {
        form: { action: "trust" },
        headers: {
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          Referer: response.url,
          Origin: QR_LOGIN_BASE,
          "Sec-Fetch-Dest": "document",
          "Sec-Fetch-Mode": "navigate",
          "Sec-Fetch-Site": "same-origin"
        }
      });
      continue;
    }
    if (response.url.startsWith(QR_SCHOOL_BASE)) {
      await qrFollow(jar, response.url);
      if (jar.get("aupd_token")) return { ok: true };
      return { ok: false, error: "school.mos.ru \u043D\u0435 \u0432\u044B\u0434\u0430\u043B \u0442\u043E\u043A\u0435\u043D." };
    }
    return { ok: false, error: `\u041D\u0435\u043E\u0436\u0438\u0434\u0430\u043D\u043D\u0430\u044F \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0430 \u041C\u042D\u0428: ${response.url}` };
  }
  return { ok: false, error: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u044C QR-\u0432\u0445\u043E\u0434." };
}
async function qrComplete(jar, pageUrl, state) {
  const response = await qrRequest(jar, "POST", `${QR_LOGIN_BASE}/sps/login/methods/qrCode/complete`, {
    form: {},
    headers: {
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      Referer: pageUrl,
      Origin: QR_LOGIN_BASE,
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Site": "same-origin"
    }
  });
  return qrProcessResponse(jar, response, state);
}
async function qrSubmitEmail(jar, state, code) {
  const action = qrFormAction(
    state.emailHtml || "",
    "verifyDiv",
    `${QR_LOGIN_BASE}/sps/login/methods/email`
  );
  const response = await qrRequest(jar, "POST", action, {
    form: { "email-code": String(code || "").trim() },
    headers: {
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      Referer: state.emailPageUrl || QR_LOGIN_BASE,
      Origin: QR_LOGIN_BASE,
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Site": "same-origin"
    }
  });
  state.emailHtml = "";
  state.emailPageUrl = "";
  return qrProcessResponse(jar, response, state);
}
function qrDataUrl(link) {
  return QRCode.toDataURL(link, {
    margin: 1,
    width: 300,
    errorCorrectionLevel: "M",
    color: { dark: "#111318ff", light: "#ffffffff" }
  });
}
async function finishQrLogin(token, jar) {
  const clean = rawToken(token);
  if (!clean) throw new Error("\u041C\u042D\u0428 \u043D\u0435 \u0432\u0435\u0440\u043D\u0443\u043B \u0442\u043E\u043A\u0435\u043D. \u041F\u043E\u043F\u0440\u043E\u0431\u0443\u0439 \u0432\u043E\u0439\u0442\u0438 \u0435\u0449\u0451 \u0440\u0430\u0437.");
  session.meshToken = clean;
  session.meshRefreshToken = null;
  session.mosAccessToken = null;
  session.mosRefreshToken = null;
  session.mosExpiresAt = 0;
  session.profileId = 0;
  session.studentId = 0;
  session.personId = 0;
  session.contingentGuid = "";
  session.classUnitId = 0;
  session.classUid = "";
  session.profile = null;
  session.children = [];
  session.qrCookies = jar ? Object.fromEntries(jar.entries()) : null;
  try {
    await loadProfile();
    await loadAllData(true).catch(() => null);
    authState = { status: "connected", message: "\u0410\u043A\u043A\u0430\u0443\u043D\u0442 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0451\u043D \u043F\u043E QR-\u043A\u043E\u0434\u0443 \u041C\u042D\u0428." };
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
async function registerClient() {
  if (clientCache) return clientCache;
  if (ENV_CLIENT_ID) {
    clientCache = {
      clientId: ENV_CLIENT_ID,
      clientSecret: ENV_CLIENT_SECRET,
      redirectUri: REDIRECT_URI,
      mode: "callback"
    };
    return clientCache;
  }
  const base = {
    software_id: process.env.MOS_OAUTH_SOFTWARE_ID || "dnevnik-mes",
    device_type: DEVICE_TYPE,
    software_statement: SOFTWARE_STATEMENT
  };
  const attempts = [
    { body: base, redirectUri: NATIVE_REDIRECT_URI }
  ];
  let lastError = "";
  for (const attempt of attempts) {
    let response;
    try {
      response = await fetchWithTimeout(REGISTER_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${INITIAL_ACCESS_TOKEN}`
        },
        body: JSON.stringify(attempt.body)
      });
    } catch (error) {
      throw new Error(`\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0440\u0435\u0433\u0438\u0441\u0442\u0440\u0438\u0440\u043E\u0432\u0430\u0442\u044C OAuth-\u043A\u043B\u0438\u0435\u043D\u0442: ${error.message}`);
    }
    const text = await response.text();
    const json = parseJson(text);
    if (response.ok && json && json.client_id) {
      let redirectUri = attempt.redirectUri;
      const registered = json.redirect_uris || json.redirect_uri;
      if (Array.isArray(registered) && registered.length) {
        redirectUri = registered.includes(REDIRECT_URI) ? REDIRECT_URI : registered[0];
      } else if (typeof registered === "string" && registered) {
        redirectUri = registered === REDIRECT_URI ? REDIRECT_URI : registered;
      }
      clientCache = {
        clientId: json.client_id,
        clientSecret: json.client_secret || "",
        redirectUri,
        mode: redirectUri === REDIRECT_URI ? "callback" : "paste"
      };
      return clientCache;
    }
    lastError = `HTTP ${response.status} ${text.slice(0, 200)}`;
  }
  throw new Error(
    `\u0410\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0430\u044F \u0440\u0435\u0433\u0438\u0441\u0442\u0440\u0430\u0446\u0438\u044F OAuth-\u043A\u043B\u0438\u0435\u043D\u0442\u0430 \u043D\u0435 \u0443\u0434\u0430\u043B\u0430\u0441\u044C. \u0417\u0430\u0440\u0435\u0433\u0438\u0441\u0442\u0440\u0438\u0440\u0443\u0439 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u043D\u0430 mos.ru \u0438 \u0443\u043A\u0430\u0436\u0438 MOS_OAUTH_CLIENT_ID \u0432 .env, \u043B\u0438\u0431\u043E \u0438\u043C\u043F\u043E\u0440\u0442\u0438\u0440\u0443\u0439 \u0442\u043E\u043A\u0435\u043D. \u041E\u0442\u0432\u0435\u0442 \u0441\u0435\u0440\u0432\u0435\u0440\u0430: ${lastError}`
  );
}
function buildAuthorizeUrl(clientId, state, challenge, redirectUri) {
  const url = new URL(AUTHORIZATION_ENDPOINT);
  url.searchParams.set("scope", SCOPE);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("prompt", "login");
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}
async function exchangeCodeForMosToken(code, verifier, clientId, clientSecret, redirectUri) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri || REDIRECT_URI,
    code_verifier: verifier
  });
  const headers = { "Content-Type": "application/x-www-form-urlencoded" };
  if (clientSecret) {
    headers.Authorization = "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  } else {
    body.set("client_id", clientId);
  }
  const response = await fetchWithTimeout(TOKEN_ENDPOINT, { method: "POST", headers, body });
  const text = await response.text();
  const json = parseJson(text) || {};
  if (!response.ok || typeof json.access_token !== "string") {
    throw new Error(`OAuth token endpoint: HTTP ${response.status} ${text.slice(0, 300)}`);
  }
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token || null,
    expiresIn: Number(json.expires_in || 3600)
  };
}
function parseMeshAuth(json) {
  const root = json && typeof json === "object" ? json : {};
  const nested = root.user_authentication_for_mobile_response || root.user_authentication_response || root;
  const target = nested && typeof nested === "object" ? nested : root;
  const token = target.mesh_access_token || target.token || target.access_token || root.mesh_access_token || root.token || root.access_token || null;
  const refresh = target.mesh_refresh_token || target.refreshToken || target.refresh_token || root.mesh_refresh_token || root.refresh_token || null;
  const profileId = target.profile_id || root.profile_id || 0;
  return { token, refresh, profileId: Number(profileId) || 0 };
}
async function exchangeMosForMesh(mosAccessToken) {
  const response = await fetchWithTimeout(MESH_AUTH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      user_authentication_for_mobile_request: { mos_access_token: mosAccessToken }
    })
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`\u041C\u042D\u0428 \u043E\u0442\u043A\u043B\u043E\u043D\u0438\u043B \u0430\u0432\u0442\u043E\u0440\u0438\u0437\u0430\u0446\u0438\u044E (HTTP ${response.status}): ${text.slice(0, 300)}`);
  }
  const parsed = parseMeshAuth(parseJson(text));
  if (!parsed.token) {
    throw new Error(`\u0421\u0435\u0440\u0432\u0435\u0440 \u041C\u042D\u0428 \u043D\u0435 \u0432\u0435\u0440\u043D\u0443\u043B \u0442\u043E\u043A\u0435\u043D: ${text.slice(0, 300)}`);
  }
  return parsed;
}
async function refreshSession() {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    if (session.meshRefreshToken) {
      try {
        const body = new URLSearchParams({ refresh_token: session.meshRefreshToken });
        const response = await fetchWithTimeout(MESH_REFRESH_URL, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body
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
      } catch {
      }
    }
    if (session.mosRefreshToken) {
      try {
        const client = await registerClient();
        const body = new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: session.mosRefreshToken
        });
        const headers = { "Content-Type": "application/x-www-form-urlencoded" };
        if (client.clientSecret) {
          headers.Authorization = "Basic " + Buffer.from(`${client.clientId}:${client.clientSecret}`).toString("base64");
        } else {
          body.set("client_id", client.clientId);
        }
        const response = await fetchWithTimeout(TOKEN_ENDPOINT, { method: "POST", headers, body });
        const text = await response.text();
        const json = parseJson(text) || {};
        if (!response.ok || typeof json.access_token !== "string") {
          throw new Error(`HTTP ${response.status} ${text.slice(0, 200)}`);
        }
        session.mosAccessToken = json.access_token;
        if (json.refresh_token) session.mosRefreshToken = json.refresh_token;
        session.mosExpiresAt = Date.now() + Number(json.expires_in || 3600) * 1e3;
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
function rewriteCollegePath(pathname) {
  if (!MESH_COLLEGE) return pathname;
  if (pathname.startsWith("/api/ej/")) return pathname.replace("/api/ej/", "/api/profeducation/");
  if (pathname.startsWith("/api/family/mobile/")) return pathname.replace("/api/family/mobile/", "/api/profeducation/family/mobile/");
  if (pathname.startsWith("/api/eventcalendar/")) return pathname.replace("/api/eventcalendar/", "/api/profeducation/eventcalendar/");
  return pathname;
}
async function meshRequest(pathname, options = {}) {
  const {
    method = "GET",
    query = null,
    body = null,
    headers = {},
    authToken = false,
    profileId = session.profileId,
    subsystem = MESH_SUBSYSTEM,
    retry = true
  } = options;
  if (!session.meshToken) throw new Error("\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438 \u041C\u042D\u0428");
  const url = new URL(MESH_API_BASE + rewriteCollegePath(pathname));
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === void 0 || value === null || value === "") continue;
      url.searchParams.set(key, String(value));
    }
  }
  const requestHeaders = {
    "Authorization": `Bearer ${session.meshToken}`,
    "Profile-Id": String(profileId || 0),
    "x-mes-subsystem": subsystem,
    "client-type": MESH_CLIENT_TYPE,
    "Accept": "application/json",
    "Accept-Language": "ru",
    "x-row-limit": computeRowLimit(profileId, session.studentId),
    ...headers
  };
  if (authToken) requestHeaders["Auth-Token"] = session.meshToken;
  let payload;
  if (body !== null && body !== void 0) {
    requestHeaders["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const response = await fetchWithTimeout(url.toString(), {
    method,
    headers: requestHeaders,
    body: payload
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
  const response = await meshRequest("/api/ej/acl/v1/mod-acl/users/profile_info", {
    authToken: true,
    headers: { "Partner-Source-Id": "MOBILE" },
    retry: true
  });
  if (response.ok && Array.isArray(response.data) && response.data.length) {
    const preferred = response.data.find((item) => item && item.type === "student") || response.data[0];
    return Number(preferred.id) || 0;
  }
  return 0;
}
async function loadProfile() {
  var _a2, _b2, _c;
  if (!session.profileId) {
    session.profileId = await discoverProfileId();
  }
  let response = await meshRequest("/api/family/mobile/v1/profile", {
    profileId: session.profileId
  });
  if (!response.ok || !response.data || !Array.isArray(response.data.children) || !response.data.children.length) {
    const web = await meshRequest("/api/family/web/v1/profile", {
      authToken: true,
      subsystem: "familyweb",
      profileId: session.profileId
    });
    if (web.ok && web.data) response = web;
  }
  if (!response.ok || !response.data) {
    throw new Error(`\u041F\u0440\u043E\u0444\u0438\u043B\u044C \u041C\u042D\u0428 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D (HTTP ${response.status}). ${response.text.slice(0, 160)}`);
  }
  const body = response.data;
  const profile = body.profile || {};
  const child = body.children && body.children[0] || {};
  if (profile.id) session.profileId = Number(profile.id) || session.profileId;
  if (child.id) {
    session.studentId = Number(child.id) || session.studentId;
    session.personId = Number(child.id) || session.personId;
  }
  if (child.contingent_guid) session.contingentGuid = child.contingent_guid;
  if (child.class_unit_id) session.classUnitId = Number(child.class_unit_id) || 0;
  if (child.class_level_id) session.classLevelId = Number(child.class_level_id) || 0;
  if (child.class_uid) session.classUid = child.class_uid;
  const fullName = [child.last_name || profile.last_name, child.first_name || profile.first_name, child.middle_name || profile.middle_name].filter(Boolean).join(" ");
  session.profile = {
    id: child.id || profile.id || session.profileId,
    first_name: child.first_name || profile.first_name || "",
    last_name: child.last_name || profile.last_name || "",
    middle_name: child.middle_name || profile.middle_name || "",
    full_name: fullName,
    school: {
      id: ((_a2 = child.school) == null ? void 0 : _a2.id) || 0,
      name: ((_b2 = child.school) == null ? void 0 : _b2.name) || ((_c = child.school) == null ? void 0 : _c.short_name) || ""
    },
    class: {
      name: child.class_name || "",
      uid: child.class_uid || "",
      unit_id: Number(child.class_unit_id) || 0,
      level_id: Number(child.class_level_id) || 0
    },
    class_name: child.class_name || "",
    class_uid: child.class_uid || "",
    class_unit_id: Number(child.class_unit_id) || 0,
    class_level_id: Number(child.class_level_id) || 0,
    contingent_guid: child.contingent_guid || "",
    grade_book_number: child.grade_book_number || "",
    academic_year: { name: academicYearLabel() }
  };
  session.children = Array.isArray(body.children) ? body.children : [];
  return session.profile;
}
function markLooksDigital(materialsAmount, description) {
  const text = typeof materialsAmount === "string" ? materialsAmount : JSON.stringify(materialsAmount || "");
  if (/"(count_execute|execute_count|countExecute)"\s*:\s*[1-9]/i.test(text)) return true;
  if (/(cdz|цдз|uchebnik\.mos\.ru|digital)/i.test(text)) return true;
  return /(цдз|uchebnik\.mos\.ru)/i.test(String(description || ""));
}
function extractHomeworkMaterials(item) {
  const materials = [];
  const list = Array.isArray(item.materials_amount) ? item.materials_amount : [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const mode = String(entry.selected_mode || entry.selectedMode || "learn");
    const uuids = Array.isArray(entry.uuids) ? entry.uuids : [];
    for (const uuid of uuids) {
      const id = String(uuid || "").trim();
      if (id) materials.push({ material_id: id, mode });
    }
  }
  const seen = /* @__PURE__ */ new Set();
  return materials.filter((material) => {
    const key = `${material.material_id}|${material.mode}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function normalizeHomework(item) {
  const description = String(item.description || "").trim() || "\u0417\u0430\u0434\u0430\u043D\u0438\u0435";
  const materials = extractHomeworkMaterials(item);
  const digitalMaterials = materials.filter((material) => /execute/i.test(material.mode));
  const homeworkEntryId = item.homework_entry_id || item.homeworkEntryId || null;
  return {
    id: item.homework_entry_student_id || null,
    homework_entry_student_id: item.homework_entry_student_id || null,
    homework_entry_id: homeworkEntryId,
    lesson_id: item.lesson_id || null,
    subject: { name: item.subject_name || "\u041F\u0440\u0435\u0434\u043C\u0435\u0442" },
    subject_name: item.subject_name || "\u041F\u0440\u0435\u0434\u043C\u0435\u0442",
    subject_id: item.subject_id || 0,
    description,
    date: item.date_assigned_on || "",
    due_date: String(item.date || "").slice(0, 10),
    lesson_date_time: item.lesson_date_time || "",
    is_done: item.is_done === true,
    has_digital_test: markLooksDigital(item.materials_amount, description) || digitalMaterials.length > 0,
    materials,
    digital_materials: digitalMaterials,
    type: item.type || "",
    attachments: (Array.isArray(item.attachments) ? item.attachments : []).map((file) => {
      const fileId = file.file_id || file.id || null;
      return {
        id: file.id || fileId,
        file_id: fileId,
        name: file.name || file.file_name || "\u0424\u0430\u0439\u043B",
        url: file.url || file.link || "",
        download_url: fileId && item.homework_entry_student_id ? `/api/homework/${item.homework_entry_student_id}/attachment/${fileId}` : ""
      };
    })
  };
}
function personFullName(source) {
  if (!source || typeof source !== "object") return "";
  const first = source.first_name || source.firstName || "";
  const last = source.last_name || source.lastName || "";
  return [first, last].filter(Boolean).join(" ").trim() || source.full_name || source.fullName || source.fio || "";
}
async function resolvePersonName(guid) {
  const key = String(guid || "").toLowerCase();
  if (!key) return "";
  const cached = personNameCache.get(key);
  if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1e3) return cached.name;
  let name = "";
  try {
    const response = await meshRequest("/api/gamification/v1/profiles", {
      query: { personId: guid },
      timeout: 6e3
    });
    if (response.ok && response.data) name = personFullName(response.data);
  } catch {
  }
  if (!name) {
    try {
      const response = await meshRequest(`/api/persondata/v1/persons/${encodeURIComponent(guid)}`, {
        timeout: 6e3
      });
      if (response.ok && response.data) {
        const body = response.data;
        const nested = body.person || body.data || body.payload || body.profile || body;
        name = personFullName(nested);
      }
    } catch {
    }
  }
  if (name) personNameCache.set(key, { name, at: Date.now() });
  return name;
}
function cachedPersonName(guid) {
  const cached = personNameCache.get(String(guid || "").toLowerCase());
  if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1e3) return cached.name;
  return "";
}
const nameResolutionInFlight = /* @__PURE__ */ new Set();
function resolveNamesInBackground(items) {
  const pending2 = items.filter((item) => {
    const key = String(item.personId || "").toLowerCase();
    return !item.name && key && !nameResolutionInFlight.has(key);
  });
  if (!pending2.length) return;
  let cursor = 0;
  const workers = Array.from({ length: Math.min(8, pending2.length) }, async () => {
    while (cursor < pending2.length) {
      const item = pending2[cursor++];
      const key = String(item.personId || "").toLowerCase();
      nameResolutionInFlight.add(key);
      try {
        await resolvePersonName(item.personId);
      } finally {
        nameResolutionInFlight.delete(key);
      }
    }
  });
  Promise.allSettled(workers).catch(() => {
  });
}
async function resolveNames(items) {
  const pending2 = items.filter((item) => !item.name && item.personId);
  const limit = 40;
  const slice = pending2.slice(0, limit);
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
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}
function namedValue(source) {
  if (!source) return "";
  if (typeof source === "string") return source;
  return source.value || source.name || source.title || "";
}
async function loadGamification() {
  if (!session.contingentGuid) return null;
  try {
    const profile = await meshRequest("/api/gamification/v1/profiles", {
      query: { personId: session.contingentGuid },
      timeout: 1e4
    });
    if (!profile.ok || !profile.data) return null;
    return profile.data;
  } catch {
    return null;
  }
}
function dateKeyNow() {
  const now = /* @__PURE__ */ new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
function currentMonthRange() {
  const now = /* @__PURE__ */ new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const year = now.getFullYear();
  const month = now.getMonth();
  const lastDay = new Date(year, month + 1, 0).getDate();
  return {
    begin: `${year}-${pad(month + 1)}-01`,
    end: `${year}-${pad(month + 1)}-${pad(lastDay)}`
  };
}
function fullPersonName(source) {
  if (!source) return "";
  return [source.firstName || source.first_name, source.lastName || source.last_name].filter(Boolean).join(" ") || source.name || "";
}
function mapGiftWork(item) {
  const materials = Array.isArray(item.materials) ? item.materials : [];
  const materialId = materials.map((material) => material.externalId || material.id).find(Boolean) || "";
  const state = String(item.state || "");
  const completed = state === "WON" || item.isCompleted === true;
  const canClaim = state === "ACCESSIBLE" && item.isPointsAvailable === true;
  const subtype = item.workSubType && item.workSubType.id;
  const status = state ? state === "ACCESSIBLE" ? canClaim ? "pending" : materialId ? "incomplete" : "completed" : "completed" : item.isCompleted === true ? "completed" : materialId ? "incomplete" : "pending";
  return {
    id: String(item.id || ""),
    name: item.name || item.title || "\u0417\u0430\u0434\u0430\u043D\u0438\u0435 \u0437\u0430 \u0437\u0432\u0451\u0437\u0434\u044B",
    description: stripHtml(item.description || ""),
    points: Number(item.points || item.coinsCount || 0),
    status,
    canClaim,
    canLaunch: !completed && state === "ACCESSIBLE" && Boolean(materialId),
    available: state === "ACCESSIBLE",
    period: subtype === 1 ? "\u0417\u0430\u0434\u0430\u043D\u0438\u0435 \u0434\u043D\u044F" : subtype ? "\u0417\u0430\u0434\u0430\u043D\u0438\u0435 \u043D\u0435\u0434\u0435\u043B\u0438" : "",
    materialId,
    image: item.imageUrl || ""
  };
}
async function loadGiftWorks(gamificationId) {
  if (!gamificationId) return [];
  const parallelIds = session.classLevelId ? [session.classLevelId] : null;
  const requestFor = (states) => meshRequest(
    `/api/gamification/v1/profiles/${encodeURIComponent(gamificationId)}/works/search`,
    {
      method: "POST",
      body: {
        pagination: { pageNumber: 1, pageSize: 20 },
        filters: { states, workTypeIds: [0], parallelIds }
      },
      timeout: 12e3
    }
  );
  const results = await Promise.allSettled([requestFor(["ACCESSIBLE"]), requestFor(["WON"])]);
  const items = [];
  for (const result of results) {
    if (result.status === "fulfilled" && result.value.ok) {
      items.push(...collectArray(result.value.data, ["content", "items", "data"]));
    }
  }
  const seen = /* @__PURE__ */ new Set();
  return items.filter((item) => {
    const id = String(item.id || "");
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  }).map(mapGiftWork);
}
const CDZ_BASE = "https://uchebnik.mos.ru";
const CDZ_SCHOOL = "https://school.mos.ru";
const CDZ_USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64; rv:160.0) Gecko/20100101 Firefox/160.0";
const CDZ_SCOPE = "email phone profile oic_given_name oic_family_name oic_middle_name oic_birthdate";
function cdzHasSessionCookies(jar) {
  return Boolean(jar.get("Session-Id-External") && jar.get("Session-Eom-Profile"));
}
function cdzQuery(params) {
  return Object.entries(params).filter(([, value]) => value !== void 0 && value !== null).map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&");
}
function cdzMetaRefreshUrl(html) {
  var _a2, _b2, _c, _d;
  const head = ((_a2 = String(html || "").match(/<meta[^>]+http-equiv\s*=\s*["']?refresh["']?[^>]*content\s*=\s*["']([^"']+)["']/i)) == null ? void 0 : _a2[1]) || ((_b2 = String(html || "").match(/<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]*http-equiv\s*=\s*["']?refresh["']?/i)) == null ? void 0 : _b2[1]);
  if (!head) return "";
  const url = ((_d = (_c = head.match(/url\s*=\s*(.+)$/i)) == null ? void 0 : _c[1]) == null ? void 0 : _d.trim()) || "";
  return url.replace(/&amp;/g, "&");
}
function cdzIsUchebnikAuth(url) {
  try {
    const parsed = new URL(url);
    return parsed.host === "uchebnik.mos.ru" && parsed.pathname.startsWith("/authenticate");
  } catch {
    return false;
  }
}
async function cdzRequest(jar, url, options = {}) {
  const headers = {
    "User-Agent": CDZ_USER_AGENT,
    "Accept-Language": "ru-RU,ru;q=0.9",
    ...options.headers || {}
  };
  const host = (() => {
    try {
      return new URL(url).host;
    } catch {
      return "";
    }
  })();
  const bearer = jar.get("aet") || jar.get("auth_token");
  if ((host.includes("school.mos.ru") || host.includes("login.mos.ru")) && bearer) {
    headers.Authorization = `Bearer ${bearer}`;
  }
  if (jar.size) headers.Cookie = qrCookieHeader(jar);
  const response = await fetchWithTimeout(url, {
    method: options.method || "GET",
    headers,
    body: options.body,
    redirect: "manual"
  });
  qrStoreCookies(jar, response);
  const text = await response.text().catch(() => "");
  return {
    status: response.status,
    location: response.headers.get("location") || "",
    text
  };
}
function cdzLooksLikeJwt(value) {
  return typeof value === "string" && value.split(".").length === 3 && value.length > 40;
}
function cdzParseRefresh(raw) {
  const text = String(raw || "").trim();
  if (!text) return null;
  if (cdzLooksLikeJwt(text)) return { token: text, profileId: "" };
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed === "string" && cdzLooksLikeJwt(parsed)) return { token: parsed, profileId: "" };
    if (parsed && typeof parsed === "object") {
      const token = String(parsed.accessTokenEom || "").trim();
      return { token, profileId: String(parsed.profileId || "") };
    }
  } catch {
  }
  return null;
}
async function cdzBootstrap(jar) {
  if (!jar.size) return null;
  const state = `${Date.now()}${Math.random().toString(16).slice(2)}`;
  const redirect = `${CDZ_BASE}/authenticate?${cdzQuery({ backurl: "/exam/", role: "student", rgn: "77" })}`;
  let current = `${CDZ_SCHOOL}/v1/oauth/sudir/authorize?${cdzQuery({
    client_id: "library",
    scope: CDZ_SCOPE,
    response_type: "code",
    response_mode: "query",
    redirect_uri: redirect,
    state
  })}`;
  let freshCode = "";
  let freshState = "";
  for (let hop = 0; hop < 8; hop += 1) {
    const response = await cdzRequest(jar, current, {
      headers: { Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" }
    });
    if (response.status < 200 || response.status > 399) return null;
    const next = response.location || cdzMetaRefreshUrl(response.text);
    if (!next) return null;
    let resolved;
    try {
      resolved = new URL(next, current).toString();
    } catch {
      return null;
    }
    if (cdzIsUchebnikAuth(resolved)) {
      try {
        const query = new URL(resolved).searchParams;
        freshCode = query.get("code") || "";
        freshState = query.get("state") || "";
      } catch {
        return null;
      }
      break;
    }
    current = resolved;
  }
  if (!freshCode || freshState !== state) return null;
  const callbackUrl = `${CDZ_BASE}/acl/api/session/callback?${cdzQuery({
    state: freshState,
    code: freshCode,
    rgn: "77",
    aupd_current_role: "student"
  })}`;
  const callback = await cdzRequest(jar, callbackUrl, {
    headers: { Accept: "application/json, text/plain, */*" }
  });
  if (callback.status < 200 || callback.status > 299) return null;
  const parsed = cdzParseRefresh(callback.text);
  return parsed ? { token: parsed.token, jar } : { token: "", jar };
}
async function cdzRefresh(jar, referer) {
  const response = await cdzRequest(jar, `${CDZ_BASE}/acl/api/session/v2/refresh`, {
    method: "POST",
    body: "null",
    headers: {
      Accept: "application/json;charset=UTF-8",
      "Content-Type": "application/json",
      "X-Mes-Subsystem": "testw",
      Origin: CDZ_BASE,
      Referer: referer || `${CDZ_BASE}/exam/`
    }
  });
  if (response.status < 200 || response.status > 299) return null;
  return cdzParseRefresh(response.text);
}
function cdzJwtClaims(token) {
  try {
    const part = String(token || "").split(".")[1] || "";
    const padded = part + "=".repeat((4 - part.length % 4) % 4);
    return JSON.parse(Buffer.from(padded, "base64url").toString("utf8"));
  } catch {
    return {};
  }
}
function jwtExpiresAt(token) {
  const claims = cdzJwtClaims(token);
  const exp = Number(claims.exp || 0);
  return exp > 0 ? exp * 1e3 : 0;
}
function refreshDeadline() {
  const times = [];
  const meshExp = jwtExpiresAt(session.meshToken);
  if (meshExp) times.push(meshExp);
  if (session.mosExpiresAt) times.push(Number(session.mosExpiresAt));
  return times.length ? Math.min(...times) : 0;
}
async function cdzEnsureSession(referer = "") {
  const cached = cdzSessionCache;
  if (cached.auth && cached.cookies && Date.now() - cached.at < 10 * 60 * 1e3) {
    const cachedExp = jwtExpiresAt(cached.auth.token);
    if (!cachedExp || cachedExp - Date.now() > 5 * 60 * 1e3) {
      return { jar: new Map(Object.entries(cached.cookies)), auth: cached.auth };
    }
  }
  const jar = new Map(Object.entries(session.qrCookies || {}));
  if (!jar.size && session.meshToken) {
    jar.set("aupd_token", session.meshToken);
  }
  if (!jar.size) {
    throw new Error("\u041D\u0435\u0442 cookie-\u0441\u0435\u0441\u0441\u0438\u0438 \u041C\u042D\u0428 \u0434\u043B\u044F \u0426\u0414\u0417. \u0412\u043E\u0439\u0434\u0438 \u0447\u0435\u0440\u0435\u0437 QR-\u043A\u043E\u0434 \u0432 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0438.");
  }
  let token = "";
  let profileOverride = "";
  if (cdzHasSessionCookies(jar)) {
    const refreshed = await cdzRefresh(jar, referer).catch(() => null);
    if (refreshed == null ? void 0 : refreshed.token) token = refreshed.token;
    if (refreshed == null ? void 0 : refreshed.profileId) profileOverride = refreshed.profileId;
  }
  if (!token) {
    jar.delete("Session-Id-External");
    jar.delete("Session-Eom-Profile");
    const boot = await cdzBootstrap(jar).catch(() => null);
    if (boot == null ? void 0 : boot.token) token = boot.token;
    const refreshed = await cdzRefresh(jar, referer).catch(() => null);
    if (refreshed == null ? void 0 : refreshed.token) token = refreshed.token;
    if (refreshed == null ? void 0 : refreshed.profileId) profileOverride = refreshed.profileId;
  }
  token = token || jar.get("aupd_token") || session.meshToken || "";
  if (!token) throw new Error("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u043E\u0434\u043D\u044F\u0442\u044C \u0441\u0435\u0441\u0441\u0438\u044E uchebnik.mos.ru. \u0412\u043E\u0439\u0434\u0438 \u0437\u0430\u043D\u043E\u0432\u043E \u0447\u0435\u0440\u0435\u0437 QR.");
  const claims = cdzJwtClaims(token);
  const profiles = Array.isArray(claims.prf) ? claims.prf.filter((item) => item && typeof item === "object") : [];
  const profile = profiles.find((item) => String(item.id) === String(profileOverride)) || profiles.find((item) => item.type === "student") || profiles[0];
  const profileId = String(profileOverride || (profile == null ? void 0 : profile.id) || session.studentId || session.profileId || "");
  const auth = {
    token,
    userId: String(claims.usr || claims.sub || jar.get("obr_id") || ""),
    profileId,
    profileJson: profile && profile.id ? JSON.stringify(profile) : JSON.stringify({ id: profileId, type: "student" })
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
    if ((error == null ? void 0 : error.status) !== 401) throw error;
    cdzSessionCache.cookies = null;
    cdzSessionCache.auth = null;
    cdzSessionCache.at = 0;
    ctx = await cdzEnsureSession(referer);
    return fn(ctx);
  }
}
function cdzApiHeaders(auth, jar, referer, contentType = "application/json") {
  const headers = {
    "User-Agent": CDZ_USER_AGENT,
    Accept: "application/json;charset=UTF-8",
    "User-Id": auth.userId,
    "Profile-Id": auth.profileId,
    Profile: auth.profileJson,
    Authorization: `Bearer ${auth.token}`,
    "X-Mes-Subsystem": "testw",
    Origin: CDZ_BASE,
    Referer: referer || `${CDZ_BASE}/exam/`
  };
  if (contentType) headers["Content-Type"] = contentType;
  if (jar.size) headers.Cookie = qrCookieHeader(jar);
  return headers;
}
async function cdzApiGet(pathname, jar, auth, referer) {
  const response = await cdzRequest(jar, `${CDZ_BASE}${pathname}`, {
    headers: cdzApiHeaders(auth, jar, referer)
  });
  if (response.status < 200 || response.status > 299) {
    const details = stripHtml(response.text || "").slice(0, 240);
    const error = new Error(`uchebnik \u0432\u0435\u0440\u043D\u0443\u043B HTTP ${response.status}${details ? ` \xB7 ${details}` : ""} (${pathname})`);
    error.status = response.status;
    throw error;
  }
  try {
    return JSON.parse(response.text);
  } catch {
    return null;
  }
}
async function cdzApiPost(pathname, body, jar, auth, referer) {
  const response = await cdzRequest(jar, `${CDZ_BASE}${pathname}`, {
    method: "POST",
    body: JSON.stringify(body),
    headers: cdzApiHeaders(auth, jar, referer)
  });
  if (response.status < 200 || response.status > 299) {
    const details = stripHtml(response.text || "").slice(0, 240);
    const error = new Error(`uchebnik \u0432\u0435\u0440\u043D\u0443\u043B HTTP ${response.status}${details ? ` \xB7 ${details}` : ""} (${pathname})`);
    error.status = response.status;
    throw error;
  }
  try {
    return JSON.parse(response.text);
  } catch {
    return null;
  }
}
function cdzPageParams(startUrl) {
  const params = /* @__PURE__ */ new Map();
  try {
    const query = new URL(startUrl).searchParams;
    for (const [key, value] of query.entries()) params.set(key, value);
  } catch {
  }
  return params;
}
function cdzDerivePageUrl(startUrl) {
  const params = cdzPageParams(startUrl);
  const activity = params.get("activity_url") || "";
  params.delete("activity_url");
  const rest = [...params.entries()].map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&");
  if (activity && /^https?:\/\//i.test(activity)) {
    return rest ? `${activity}?${rest}` : activity;
  }
  return startUrl;
}
function cdzChallengeOf(url) {
  var _a2;
  return ((_a2 = String(url || "").match(/\/exam\/challenge\/(\d+)/)) == null ? void 0 : _a2[1]) || "";
}
function cdzLetter(index) {
  let value = index;
  let result = "";
  do {
    result = String.fromCharCode(97 + value % 26) + result;
    value = Math.floor(value / 26) - 1;
  } while (value >= 0);
  return result;
}
function cdzBlockText(blocks) {
  if (!Array.isArray(blocks)) return "";
  const parts = [];
  for (const block of blocks) {
    if (!block || typeof block !== "object") continue;
    if (typeof block.text === "string" && block.text.trim()) parts.push(stripHtml(block.text));
    if (typeof block.content === "string" && block.content.trim() && !/^https?:/i.test(block.content)) {
      parts.push(stripHtml(block.content));
    }
    if (typeof block.description === "string" && block.description.trim()) parts.push(stripHtml(block.description));
    if (Array.isArray(block.content)) parts.push(cdzBlockText(block.content));
    if (Array.isArray(block.question_elements)) parts.push(cdzBlockText(block.question_elements));
  }
  return parts.filter(Boolean).join("\n").trim();
}
function cdzBlockImages(blocks) {
  if (!Array.isArray(blocks)) return [];
  const urls = [];
  for (const block of blocks) {
    if (!block || typeof block !== "object") continue;
    const type = String(block.type || "");
    const atomic = String(block.atomic_type || "");
    if (type === "content/atomic" || atomic === "image") {
      const raw = block.relative_url || block.preview_url || block.url || "";
      if (raw && /^https?:/i.test(raw)) urls.push(raw);
      else if (raw) urls.push(`${CDZ_BASE}${raw.startsWith("/") ? "" : "/"}${raw}`);
    }
    if (Array.isArray(block.content)) urls.push(...cdzBlockImages(block.content));
  }
  return [...new Set(urls)];
}
function cdzBlockLinks(blocks, out = []) {
  if (!Array.isArray(blocks)) return out;
  for (const block of blocks) {
    if (!block || typeof block !== "object") continue;
    for (const key of ["url", "href", "link"]) {
      const value = block[key];
      if (typeof value === "string" && /^https?:\/\//i.test(value.trim())) out.push(value.trim());
    }
    for (const key of ["content", "text"]) {
      const value = block[key];
      if (typeof value === "string") {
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
  if (!option || typeof option !== "object") return out;
  for (const key of ["url", "href", "link"]) {
    if (typeof option[key] === "string" && /^https?:\/\//i.test(option[key].trim())) out.push(option[key].trim());
  }
  if (Array.isArray(option.content)) cdzBlockLinks(option.content, out);
  return out;
}
function cdzOptions(answer) {
  const options = Array.isArray(answer == null ? void 0 : answer.options) ? answer.options : [];
  return options.map((option, index) => {
    const text = cdzBlockText(option == null ? void 0 : option.content) || stripHtml((option == null ? void 0 : option.text) || "");
    const images = cdzBlockImages(option == null ? void 0 : option.content);
    const links = cdzOptionLinks(option);
    return {
      option: cdzLetter(index),
      id: (option == null ? void 0 : option.id) || "",
      text,
      type: String((option == null ? void 0 : option.type) || ""),
      groupId: String((option == null ? void 0 : option.group_id) || ""),
      isGroup: String((option == null ? void 0 : option.type) || "") === "option_type/group",
      ...images.length ? { images } : {},
      ...links.length ? { links: [...new Set(links)] } : {}
    };
  }).filter((option) => option.id || option.text);
}
function cdzFindTaskArrays(value, out = []) {
  if (!value || typeof value !== "object") return out;
  if (Array.isArray(value.challenge_test_groups)) out.push(value.challenge_test_groups);
  if (Array.isArray(value.results)) out.push(value.results);
  if (Array.isArray(value.challenge_tasks)) out.push([{ challenge_tasks: value.challenge_tasks }]);
  for (const child of Object.values(value)) {
    if (child && typeof child === "object") cdzFindTaskArrays(child, out);
  }
  return out;
}
function cdzNormalizeTasks(rawGroups) {
  const tasks = [];
  for (const group of Array.isArray(rawGroups) ? rawGroups : []) {
    const list = Array.isArray(group == null ? void 0 : group.challenge_tasks) ? group.challenge_tasks : [];
    for (const task of list) {
      if (!task || typeof task !== "object") continue;
      if (Number(task.id || 0) <= 0) continue;
      tasks.push({
        task,
        group: Number(group.test_group_num || 0),
        groupIndex: Number(group.group_index || 0),
        order: Number(task.task_order || tasks.length)
      });
    }
  }
  tasks.sort((a, b) => a.group - b.group || a.groupIndex - b.groupIndex || a.order - b.order);
  return tasks.map((entry, index) => {
    const task = entry.task;
    const answer = task.answer && typeof task.answer === "object" ? task.answer : {};
    const type = String(answer["answer.type"] || answer.type || "");
    return {
      id: Number(task.id || 0),
      number: index + 1,
      type,
      question: cdzBlockText(task.question_elements) || stripHtml(task.question || ""),
      images: cdzBlockImages(task.question_elements),
      links: [...new Set(cdzBlockLinks(task.question_elements))],
      options: cdzOptions(answer),
      rawAnswer: answer,
      serverAnswer: task.user_answer && typeof task.user_answer === "object" ? task.user_answer : null
    };
  });
}
async function cdzCollectTasks(startUrl, jar, auth) {
  var _a2, _b2, _c;
  const pageUrl = cdzDerivePageUrl(startUrl);
  const challenge = cdzChallengeOf(pageUrl) || cdzChallengeOf(startUrl);
  if (!challenge) throw new Error("\u0412 \u0441\u0441\u044B\u043B\u043A\u0435 \u0437\u0430\u043F\u0443\u0441\u043A\u0430 \u043D\u0435\u0442 \u0437\u0430\u0434\u0430\u043D\u0438\u044F \u0426\u0414\u0417.");
  try {
    const info = await cdzApiGet(`/webtests/exam/rest/secure/challenge/${challenge}/info`, jar, auth, pageUrl);
    const infoTasks = cdzFindTaskArrays(info).flatMap((groups) => cdzNormalizeTasks(groups));
    if (infoTasks.length) return { challenge, pageUrl, tasks: infoTasks, source: "info", started: false };
  } catch {
  }
  try {
    const mine = await cdzApiGet(`/webtests/exam/rest/secure/challenge/${challenge}/assignments/my`, jar, auth, pageUrl);
    const contextId = Number(((_a2 = mine == null ? void 0 : mine.assignment) == null ? void 0 : _a2.assignment_context_id) || 0);
    if (contextId > 0) {
      const history = await cdzApiGet(`/webtests/exam/rest/secure/challenge/assignment/context/${contextId}/result`, jar, auth, pageUrl);
      const historyTasks = cdzFindTaskArrays(history).flatMap((groups) => cdzNormalizeTasks(groups));
      if (historyTasks.length) return { challenge, pageUrl, tasks: historyTasks, source: "result", started: false };
      const attempts = [];
      for (const group of Array.isArray(history == null ? void 0 : history.user_results) ? history.user_results : []) {
        for (const attempt2 of Array.isArray(group == null ? void 0 : group.attempts) ? group.attempts : []) attempts.push(attempt2);
      }
      const attemptId = Number(((_b2 = attempts[0]) == null ? void 0 : _b2.attempt_id) || ((_c = attempts[0]) == null ? void 0 : _c.id) || 0);
      if (attemptId > 0) {
        const result = await cdzApiGet(`/webtests/exam/rest/secure/challenge/${challenge}/attempt/${attemptId}/result`, jar, auth, pageUrl);
        const resultTasks = cdzFindTaskArrays(result).flatMap((groups) => cdzNormalizeTasks(groups));
        if (resultTasks.length) return { challenge, pageUrl, tasks: resultTasks, source: "result", started: false };
      }
    }
  } catch {
  }
  const params = cdzPageParams(pageUrl);
  const personId = session.personId || session.studentId || session.profileId || 0;
  const actor = JSON.stringify({ objectType: "Agent", account: { name: `77:${personId}` } });
  const attempt = await cdzApiPost(`/webtests/exam/rest/secure/challenge/${challenge}/start-attempt`, {
    actorParam: actor,
    registrationParam: params.get("registration") || "",
    activityIdParam: params.get("activityId") || `${CDZ_BASE}/exam/challenge/${challenge}`,
    resultOverviewUrl: `${CDZ_BASE}/exam/challenge/${challenge}/attempt/{attemptId}`,
    resultManagementUrl: `${CDZ_BASE}/exam/challenge/${challenge}/context/{assignmentContextId}/attempt/{attemptId}`,
    context: params.get("context") || "",
    contextCorrupted: false
  }, jar, auth, pageUrl);
  const attemptTasks = cdzFindTaskArrays(attempt).flatMap((groups) => cdzNormalizeTasks(groups));
  if (!attemptTasks.length) throw new Error("\u0412 \u0437\u0430\u0434\u0430\u043D\u0438\u0438 \u0426\u0414\u0417 \u043D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043D\u0430\u0439\u0442\u0438 \u0432\u043E\u043F\u0440\u043E\u0441\u044B.");
  return { challenge, pageUrl, tasks: attemptTasks, source: "attempt", started: true };
}
function cdzPromptText(title, questions) {
  const json = JSON.stringify({ title, questions }, null, 2);
  const links = [...new Set(questions.flatMap((question) => question.links || []))];
  const linksBlock = links.length ? `

\u0421\u0441\u044B\u043B\u043A\u0438 \u043D\u0430 \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B \u0437\u0430\u0434\u0430\u043D\u0438\u044F:
${links.map((link, index) => `${index + 1}. ${link}`).join("\n")}` : "";
  return `\u0420\u0435\u0448\u0438, \u043F\u043E\u0436\u0430\u043B\u0443\u0439\u0441\u0442\u0430, \u0437\u0430\u0434\u0430\u043D\u0438\u044F \u0438\u0437 \u0426\u0414\u0417 (\xAB${title || "\u0426\u0414\u0417"}\xBB). \u041F\u043E\u0434\u0443\u043C\u0430\u0439 \u043E\u0447\u0435\u043D\u044C \u0445\u043E\u0440\u043E\u0448\u043E. \u0414\u0430\u0439 \u043A\u0440\u0430\u0442\u043A\u0438\u0435 \u043E\u0442\u0432\u0435\u0442\u044B \u043F\u043E \u0441\u043F\u0438\u0441\u043A\u0443 \u0438 \u0441\u0442\u043E\u043F\u0440\u043E\u0446\u0435\u043D\u0442\u043D\u043E \u0432\u0435\u0440\u043D\u044B\u0435 \u043E\u0442\u0432\u0435\u0442\u044B.

\u0417\u0430\u0434\u0430\u043D\u0438\u044F \u0432 JSON:
${json}${linksBlock}`;
}
function buildCdzPayload(title, collected) {
  const questions = collected.tasks.map((task) => {
    var _a2;
    return {
      number: task.number,
      type: task.type,
      question: task.question,
      ...task.images.length ? { images: task.images } : {},
      ...((_a2 = task.links) == null ? void 0 : _a2.length) ? { links: task.links } : {},
      ...task.options.length ? { options: task.options.map(({ isGroup, groupId, type, ...option }) => ({
        ...option,
        ...isGroup ? { group: true } : {}
      })) } : {}
    };
  });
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
    prompt: cdzPromptText(title, questions)
  };
}
async function collectCdzExport(launchUrl, title) {
  const { jar, auth } = await cdzEnsureSession(launchUrl);
  const collected = await cdzCollectTasks(launchUrl, jar, auth);
  return buildCdzPayload(title, collected);
}
async function cdzApiMultipart(pathname, body, contentType, jar, auth, referer) {
  const headers = cdzApiHeaders(auth, jar, referer, contentType);
  const response = await fetchWithTimeout(`${CDZ_BASE}${pathname}`, {
    method: "POST",
    headers,
    body
  });
  qrStoreCookies(jar, response);
  const text = await response.text().catch(() => "");
  if (response.status < 200 || response.status > 299) {
    const details = stripHtml(text).slice(0, 200);
    const error = new Error(`uchebnik \u0432\u0435\u0440\u043D\u0443\u043B HTTP ${response.status}${details ? ` \xB7 ${details}` : ""} (${pathname})`);
    error.status = response.status;
    throw error;
  }
  try {
    return JSON.parse(text || "{}");
  } catch {
    return {};
  }
}
function cdzStartAttemptPayload(challenge, pageUrl) {
  const params = cdzPageParams(pageUrl);
  const personId = session.personId || session.studentId || session.profileId || 0;
  const actor = JSON.stringify({ objectType: "Agent", account: { name: `77:${personId}` } });
  return {
    actorParam: actor,
    registrationParam: params.get("registration") || "",
    activityIdParam: params.get("activityId") || `${CDZ_BASE}/exam/challenge/${challenge}`,
    resultOverviewUrl: `${CDZ_BASE}/exam/challenge/${challenge}/attempt/{attemptId}`,
    resultManagementUrl: `${CDZ_BASE}/exam/challenge/${challenge}/context/{assignmentContextId}/attempt/{attemptId}`,
    context: params.get("context") || "",
    contextCorrupted: false
  };
}
function cdzAttemptId(attempt) {
  return Number((attempt == null ? void 0 : attempt.challenge_attempt_id) || (attempt == null ? void 0 : attempt.attempt_id) || (attempt == null ? void 0 : attempt.id) || 0);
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
    serverAnswer: task.serverAnswer || null
  };
}
async function resolveCdzLaunch(body) {
  var _a2, _b2, _c, _d, _e, _f;
  const source = String((body == null ? void 0 : body.source) || "").trim();
  const id = String((body == null ? void 0 : body.id) || "").trim();
  if (!id) throw new Error("\u041D\u0435 \u0432\u044B\u0431\u0440\u0430\u043D\u043E \u0437\u0430\u0434\u0430\u043D\u0438\u0435.");
  if (source === "work") {
    const work = await loadGiftWork(id);
    if (!work) throw new Error("\u0417\u0430\u0434\u0430\u043D\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E \u0432 \u0441\u043F\u0438\u0441\u043A\u0435 \u041C\u042D\u0428.");
    if (!work.materialId) throw new Error("\u0423 \u0437\u0430\u0434\u0430\u043D\u0438\u044F \u043D\u0435\u0442 \u0426\u0414\u0417-\u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u0430.");
    const url = await resolveWorkLaunchUrl(work);
    return { url, title: work.name || "\u0426\u0414\u0417" };
  }
  if (source === "homework") {
    const item = await loadHomeworkItem(id);
    if (!item) throw new Error("\u0414\u043E\u043C\u0430\u0448\u043D\u0435\u0435 \u0437\u0430\u0434\u0430\u043D\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E.");
    const materialId = String((body == null ? void 0 : body.materialId) || (body == null ? void 0 : body.material_id) || "").trim() || ((_b2 = (_a2 = item.digital_materials) == null ? void 0 : _a2[0]) == null ? void 0 : _b2.material_id) || ((_d = (_c = item.materials) == null ? void 0 : _c[0]) == null ? void 0 : _d.material_id) || "";
    const launch = await resolveHomeworkLaunch(item, materialId);
    const title = `${((_e = launch.test) == null ? void 0 : _e.title) || item.subject_name || "\u0426\u0414\u0417"}${item.subject_name ? ` \xB7 ${item.subject_name}` : ""}`;
    return { url: launch.url, title: ((_f = launch.test) == null ? void 0 : _f.title) || title };
  }
  throw new Error("\u041D\u0435\u0438\u0437\u0432\u0435\u0441\u0442\u043D\u044B\u0439 \u0438\u0441\u0442\u043E\u0447\u043D\u0438\u043A \u0437\u0430\u0434\u0430\u043D\u0438\u044F.");
}
function meshLaunchHeaders(profileId) {
  return {
    Authorization: `Bearer ${session.meshToken}`,
    "Auth-Token": session.meshToken,
    "Profile-Id": String(profileId || session.profileId || 0),
    "x-mes-subsystem": MESH_SUBSYSTEM,
    "client-type": MESH_CLIENT_TYPE,
    "x-mes-role": "student",
    Accept: "application/json",
    "Accept-Language": "ru"
  };
}
function launchProfileIds() {
  return [...new Set([session.profileId, session.studentId, session.personId].map((value) => Number(value) || 0).filter((value) => value > 0).map(String))];
}
function launchCandidateLooksValid(candidate) {
  const text = String(candidate || "").trim();
  return Boolean(text) && !text.startsWith("<") && /^(https?:\/\/|\/\/|\/)/i.test(text);
}
async function fetchLaunchCandidate(launchUrl) {
  let lastStatus = 0;
  for (const profileId of launchProfileIds()) {
    const response = await fetchWithTimeout(launchUrl.toString(), {
      method: "GET",
      headers: meshLaunchHeaders(profileId),
      redirect: "manual"
    });
    lastStatus = response.status;
    const location = (response.headers.get("location") || "").trim();
    const bodyText = await response.text().catch(() => "");
    let candidate = location;
    if (!candidate && bodyText.trim().startsWith("{")) {
      const parsed = parseJson(bodyText);
      candidate = String((parsed == null ? void 0 : parsed.url) || (parsed == null ? void 0 : parsed.link) || "").trim();
    }
    if (!candidate) candidate = bodyText.trim();
    if (launchCandidateLooksValid(candidate)) {
      let absolute = "";
      try {
        absolute = new URL(candidate, MESH_API_BASE).toString();
      } catch {
        absolute = "";
      }
      if (/^https?:\/\//i.test(absolute)) return absolute;
    }
    if (![401, 403].includes(response.status)) break;
  }
  throw new Error(`\u041C\u042D\u0428 \u043D\u0435 \u0432\u0435\u0440\u043D\u0443\u043B \u0441\u0441\u044B\u043B\u043A\u0443 \u043D\u0430 \u0437\u0430\u0434\u0430\u043D\u0438\u0435 (HTTP ${lastStatus || "\u2014"}).`);
}
async function resolveWorkLaunchUrl(work) {
  if (!(work == null ? void 0 : work.materialId)) throw new Error("\u0423 \u0437\u0430\u0434\u0430\u043D\u0438\u044F \u043D\u0435\u0442 \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u0430 \u0434\u043B\u044F \u0437\u0430\u043F\u0443\u0441\u043A\u0430.");
  const launchUrl = new URL(MESH_API_BASE + rewriteCollegePath("/api/ej/partners/v1/homeworks/launch"));
  launchUrl.searchParams.set("material_id", work.materialId);
  launchUrl.searchParams.set("work_id", work.id);
  return fetchLaunchCandidate(launchUrl);
}
const DIGITAL_TEST_TYPES = /* @__PURE__ */ new Set([
  "kim_variant",
  "test_specification",
  "test_spec",
  "test",
  "final_test",
  "functional_grammar_test"
]);
const LESSON_SCENARIO_TYPES = /* @__PURE__ */ new Set([
  "lesson_template",
  "lesson_template_meeting",
  "lesson_template_thematic",
  "interactive_presentation",
  "composed_document",
  "illustration_abstract",
  "video_lesson",
  "workbook",
  "self_education",
  "spec",
  "game_app",
  "laboratory",
  "laboratory_exercise"
]);
function materialIsExplicitTest(type, typeName, actionId) {
  if (Number(actionId) === 1) return true;
  const normType = String(type || "").trim().toLowerCase();
  const normTypeName = String(typeName || "").trim().toLowerCase();
  return DIGITAL_TEST_TYPES.has(normType) || /test|digital_teacher|smart_task|partner|fizikon|physicon/.test(normType) || /тест|кратковремен|цдз|цифровой учитель|облак[аи] знаний|физкон/.test(normTypeName);
}
function materialIsDigitalTest({ isHomework, selectedMode, type, typeName, actionName, title, actionId }) {
  if (materialIsExplicitTest(type, typeName, actionId)) return true;
  const mode = String(selectedMode || "").trim().toLowerCase();
  if (mode === "homework_creation") return false;
  if (LESSON_SCENARIO_TYPES.has(String(type || "").trim().toLowerCase())) return false;
  if (String(actionName || "").toLowerCase().includes("\u0438\u0437\u0443\u0447\u0438\u0442\u044C")) return false;
  if (!isHomework) return false;
  if (mode === "execute") return true;
  const haystack = `${title || ""} ${typeName || ""} ${actionName || ""}`.toLowerCase();
  return /тест|цифровой учитель|пройти|выполнить/.test(haystack);
}
function normalizeMaterialLink(raw) {
  const link = String(raw || "").trim();
  if (!link) return "";
  if (link.startsWith("//")) return `https:${link}`;
  if (/^\/(cms|exam|catalogue)/i.test(link)) return `https://uchebnik.mos.ru${link}`;
  if (link.startsWith("/")) return `${MESH_API_BASE}${link}`;
  return /^https?:\/\//i.test(link) ? link : "";
}
function launchUrlFromMaterial(material) {
  const urls = Array.isArray(material == null ? void 0 : material.urls) ? material.urls.filter((item) => item && item.url) : [];
  const pick = (type) => urls.find((item) => item.type === type);
  const chosen = pick("launch") || pick("player") || pick("view") || urls[0];
  return normalizeMaterialLink(chosen == null ? void 0 : chosen.url);
}
async function fetchAdditionalMaterials(refs, homeworkEntryStudentId) {
  var _a2;
  const materials = (Array.isArray(refs) ? refs : []).filter((ref) => ref && ref.material_id).map((ref) => ({
    uuid: String(ref.material_id),
    selected_mode: String(ref.mode || "learn"),
    purpose: "for_home",
    ...homeworkEntryStudentId ? { homework_entry_student_id: Number(homeworkEntryStudentId) } : {}
  }));
  if (!materials.length) return [];
  const response = await meshRequest("/api/family/materials/v1/additional_materials", {
    method: "POST",
    body: { materials },
    subsystem: "familymp",
    headers: { "x-mes-globalroleid": MESH_COLLEGE ? "2" : "1" }
  });
  if (!response.ok) return [];
  const list = (_a2 = response.data) == null ? void 0 : _a2.additional_materials;
  return Array.isArray(list) ? list : [];
}
async function resolveHomeworkTests(item) {
  if (!item) return [];
  const entryStudentId = Number(item.homework_entry_student_id || item.id || 0) || 0;
  const fallbackEntryId = Number(item.homework_entry_id || 0) || entryStudentId;
  const refs = Array.isArray(item.materials) ? item.materials : [];
  const additional = await fetchAdditionalMaterials(refs, entryStudentId).catch(() => []);
  const tests = [];
  const seen = /* @__PURE__ */ new Set();
  for (const wrapper of additional) {
    const isHomework = String((wrapper == null ? void 0 : wrapper.purpose) || "").trim().toLowerCase() !== "for_lesson";
    for (const group of Array.isArray(wrapper == null ? void 0 : wrapper.material_groups) ? wrapper.material_groups : []) {
      const mode = String((group == null ? void 0 : group.selected_mode) || "");
      const entryId = Number((group == null ? void 0 : group.homework_entry_student_id) || 0) || fallbackEntryId || null;
      for (const material of Array.isArray(group == null ? void 0 : group.materials) ? group.materials : []) {
        const uuid = String((material == null ? void 0 : material.uuid) || "").trim();
        if (!uuid || seen.has(uuid)) continue;
        if (!materialIsDigitalTest({
          isHomework,
          selectedMode: mode,
          type: material == null ? void 0 : material.type,
          typeName: material == null ? void 0 : material.type_name,
          actionName: material == null ? void 0 : material.action_name,
          title: material == null ? void 0 : material.title,
          actionId: material == null ? void 0 : material.action_id
        })) continue;
        const launchUrl = launchUrlFromMaterial(material);
        if (!launchUrl) continue;
        seen.add(uuid);
        tests.push({
          material_id: uuid,
          title: String((material == null ? void 0 : material.title) || "").trim() || "\u0426\u0438\u0444\u0440\u043E\u0432\u043E\u0435 \u0437\u0430\u0434\u0430\u043D\u0438\u0435",
          type: String((material == null ? void 0 : material.type) || ""),
          type_name: String((material == null ? void 0 : material.type_name) || "").trim() || "\u0426\u0414\u0417",
          action_name: String((material == null ? void 0 : material.action_name) || "").trim(),
          homework_entry_id: entryId,
          launch_url: launchUrl
        });
      }
    }
  }
  if (!tests.length) {
    for (const ref of refs) {
      if (!/execute/i.test(String((ref == null ? void 0 : ref.mode) || ""))) continue;
      const uuid = String((ref == null ? void 0 : ref.material_id) || "").trim();
      if (!uuid || seen.has(uuid)) continue;
      seen.add(uuid);
      tests.push({
        material_id: uuid,
        title: "\u0426\u0438\u0444\u0440\u043E\u0432\u043E\u0435 \u0437\u0430\u0434\u0430\u043D\u0438\u0435",
        type: "",
        type_name: "\u0426\u0414\u0417",
        action_name: "",
        homework_entry_id: fallbackEntryId || null,
        launch_url: ""
      });
    }
  }
  return tests;
}
async function resolveHomeworkLaunch(item, materialId) {
  if (!item) throw new Error("\u0414\u043E\u043C\u0430\u0448\u043D\u0435\u0435 \u0437\u0430\u0434\u0430\u043D\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E.");
  const tests = await resolveHomeworkTests(item);
  if (!tests.length) throw new Error("\u0423 \u0437\u0430\u0434\u0430\u043D\u0438\u044F \u043D\u0435\u0442 \u0426\u0414\u0417.");
  const wanted = String(materialId || "");
  const test = wanted && tests.find((entry) => entry.material_id === wanted) || tests[0];
  if (test.launch_url) return { url: test.launch_url, test, tests };
  const entryIds = [...new Set([
    Number(item.homework_entry_id || 0),
    Number(item.homework_entry_student_id || 0),
    Number(item.id || 0)
  ].filter((value) => value > 0))];
  if (!entryIds.length) throw new Error("\u0423 \u0437\u0430\u0434\u0430\u043D\u0438\u044F \u043D\u0435\u0442 homework_entry_id \u0434\u043B\u044F \u0437\u0430\u043F\u0443\u0441\u043A\u0430.");
  let lastError = null;
  for (const entryId of entryIds) {
    try {
      const launchUrl = new URL(MESH_API_BASE + rewriteCollegePath("/api/ej/partners/v1/homeworks/launch"));
      launchUrl.searchParams.set("material_id", test.material_id);
      launchUrl.searchParams.set("homework_entry_id", String(entryId));
      return { url: await fetchLaunchCandidate(launchUrl), test, tests };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u043E\u043B\u0443\u0447\u0438\u0442\u044C \u0441\u0441\u044B\u043B\u043A\u0443 \u043D\u0430 \u0426\u0414\u0417.");
}
async function loadHomeworkItem(id) {
  const data = dataCache || await loadAllData(false);
  return ((data == null ? void 0 : data.homework) || []).find((item) => String(item.id) === String(id) || String(item.homework_entry_student_id) === String(id) || String(item.homework_entry_id) === String(id)) || null;
}
async function loadGiftWork(id) {
  const gifts = await loadGifts(false).catch(() => null);
  let work = ((gifts == null ? void 0 : gifts.works) || []).find((item) => String(item.id) === String(id));
  if (!work) {
    const fresh = await loadGifts(true).catch(() => null);
    work = ((fresh == null ? void 0 : fresh.works) || []).find((item) => String(item.id) === String(id));
  }
  return work || null;
}
async function loadGiftLeaders(gamificationId) {
  var _a2, _b2;
  if (!session.classUid) return [];
  const { begin, end } = currentMonthRange();
  const response = await meshRequest("/api/gamification/v1/persons/rating", {
    method: "POST",
    body: {
      filters: { classUid: session.classUid, startedAt: begin, endedAt: end },
      pagination: { pageNumber: 1, pageSize: 999 },
      sorting: { orderBy: "rating", direction: "ASC" }
    },
    timeout: 12e3
  });
  if (!response.ok) return [];
  const items = collectArray(response.data, ["content", "items", "data"]);
  const myName = [(_a2 = session.profile) == null ? void 0 : _a2.first_name, (_b2 = session.profile) == null ? void 0 : _b2.last_name].filter(Boolean).join(" ");
  return items.map((item, index) => {
    const name = fullPersonName(item);
    const isMe = Boolean(gamificationId && item.gamificationId === gamificationId) || myName && name === myName || session.studentId && Number(item.profileId) === Number(session.studentId);
    return {
      rank: Number(item.rating || index + 1),
      profileId: Number(item.profileId || 0),
      gamificationId: item.gamificationId || "",
      name: name || "\u0423\u0447\u0435\u043D\u0438\u043A",
      spent: Number(item.spentPoints || 0),
      isMe
    };
  }).sort((a, b) => a.rank - b.rank);
}
async function loadGiftClassmates() {
  if (!session.classUid) return [];
  const response = await meshRequest("/api/gamification/v1/persons/search", {
    method: "POST",
    body: {
      filters: { classUid: session.classUid },
      sorting: { orderBy: "firstName", direction: "ASC" }
    },
    timeout: 12e3
  });
  if (!response.ok) return [];
  return collectArray(response.data, ["content", "items", "data"]).map((item) => ({
    profileId: Number(item.id || 0),
    gamificationId: item.gamificationId || "",
    name: fullPersonName(item) || "\u0423\u0447\u0435\u043D\u0438\u043A",
    receiveAllowed: item.isReceiveRewardsAllowed !== false,
    showAllowed: item.isShowRewardsAllowed !== false,
    birthday: item.isBirthdayToday === true
  })).filter((item) => item.gamificationId || item.profileId);
}
async function loadGifts(force = false) {
  var _a2, _b2;
  if (!force && giftCache.data && Date.now() - giftCache.at < 2 * 60 * 1e3) return giftCache.data;
  const profile = await loadGamification();
  if (!profile) {
    const empty = {
      profile: null,
      catalog: [],
      received: [],
      works: [],
      leaders: [],
      classmates: [],
      available: false,
      dailyGift: { available: false, amount: 150 }
    };
    giftCache.data = empty;
    giftCache.at = Date.now();
    return empty;
  }
  const gamificationId = profile.gamificationId || "";
  const [catalogResponse, receivedResponse, works, leaders, classmates] = await Promise.all([
    meshRequest("/api/gamification/v1/rewards/search", {
      method: "POST",
      body: {
        pagination: { pageNumber: 1, pageSize: 60 },
        filters: {
          rewardTypes: ["GIFT"],
          statuses: ["ACTIVE"],
          isEmptyHidden: true
        }
      },
      timeout: 12e3
    }).catch(() => null),
    gamificationId ? meshRequest(`/api/gamification/v1/profiles/${encodeURIComponent(gamificationId)}/rewards`, {
      method: "POST",
      body: {
        pagination: { pageNumber: 1, pageSize: 40 },
        sorting: { orderBy: "purchasedAt", direction: "DESC" }
      },
      timeout: 12e3
    }).catch(() => null) : null,
    loadGiftWorks(gamificationId).catch(() => []),
    loadGiftLeaders(gamificationId).catch(() => []),
    loadGiftClassmates().catch(() => [])
  ]);
  const rawCatalog = collectArray(catalogResponse == null ? void 0 : catalogResponse.data, ["content", "items", "data"]);
  const catalog = rawCatalog.map((item) => {
    var _a3, _b3;
    return {
      id: String(item.id || ""),
      name: item.name || item.title || "\u041F\u043E\u0434\u0430\u0440\u043E\u043A",
      description: stripHtml(item.description || ""),
      cost: Number(item.points || item.cost || item.price || 0),
      image: item.imageUrl || item.iconName || "",
      animation: item.animationUrl || "",
      remaining: (_b3 = (_a3 = item.balance) != null ? _a3 : item.remainingStock) != null ? _b3 : null,
      unlocked: item.isUnlocked === true
    };
  }).filter((item) => item.id && item.name);
  const rawReceived = collectArray(receivedResponse == null ? void 0 : receivedResponse.data, ["data", "content", "items"]);
  const received = rawReceived.map((item) => ({
    id: item.profileRewardId || item.id || 0,
    name: item.name || "\u041F\u043E\u0434\u0430\u0440\u043E\u043A",
    comment: item.comment || "",
    from: fullPersonName(item.from),
    to: fullPersonName(item.to),
    anonymous: item.sendingMode === "PRIVATE",
    image: item.imageUrl || item.animationUrl || "",
    animation: item.animationUrl || "",
    date: item.purchasedAt || ""
  }));
  const spentNow = Number(profile.spentPoints || 0);
  const data = {
    profile: {
      id: profile.id || null,
      gamificationId,
      firstName: profile.firstName || ((_a2 = session.profile) == null ? void 0 : _a2.first_name) || "",
      lastName: profile.lastName || ((_b2 = session.profile) == null ? void 0 : _b2.last_name) || "",
      balance: Number(profile.balance || 0),
      spent: spentNow,
      level: Number(profile.level || 1),
      points: Number(profile.points || 0),
      nextLevelXp: Number(profile.nextLevelXp || 0)
    },
    catalog,
    received,
    works,
    leaders,
    classmates,
    dailyGift: {
      available: dailyGiftClaimedOn !== dateKeyNow(),
      amount: 150
    },
    available: true
  };
  giftCache.data = data;
  giftCache.at = Date.now();
  return data;
}
function mealOrderTitle(order) {
  const items = Array.isArray(order == null ? void 0 : order.items) ? order.items : [];
  const names = items.map(
    (item) => {
      var _a2, _b2, _c, _d;
      return ((_a2 = item == null ? void 0 : item.complex) == null ? void 0 : _a2.name) || ((_b2 = item == null ? void 0 : item.dish) == null ? void 0 : _b2.name) || ((_c = item == null ? void 0 : item.complex) == null ? void 0 : _c.title) || ((_d = item == null ? void 0 : item.dish) == null ? void 0 : _d.title);
    }
  ).filter(Boolean);
  return names.join(", ") || (Number(order == null ? void 0 : order.orderType) === 3 ? "\u0417\u0430\u043A\u0430\u0437\u0430\u043D\u043D\u044B\u0439 \u043E\u0431\u0435\u0434" : "\u041F\u043E\u043A\u0443\u043F\u043A\u0430 \u0432 \u0441\u0442\u043E\u043B\u043E\u0432\u043E\u0439");
}
function mealRubles(value) {
  const amount = Number(value || 0);
  return Number.isFinite(amount) ? amount / 100 : 0;
}
function normalizeMealMenu(payload, fallbackCategory, fallbackDate) {
  const entries = collectArray(payload, ["items", "complexes", "menu", "payload", "dishes"]);
  const result = [];
  const add = (entry, category) => {
    var _a2;
    if (!entry || typeof entry !== "object") return;
    const rawDishes = Array.isArray(entry.dishes) ? entry.dishes : Array.isArray(entry.complexItems) ? entry.complexItems : Array.isArray(entry.items) ? entry.items : [];
    const dishes = rawDishes.map((item) => {
      var _a3;
      return typeof item === "string" ? item : ((_a3 = item == null ? void 0 : item.dish) == null ? void 0 : _a3.name) || (item == null ? void 0 : item.name) || (item == null ? void 0 : item.title);
    }).filter(Boolean);
    const titleRaw = String(entry.name || entry.title || "").trim();
    if (!titleRaw && !dishes.length) return;
    const title = titleRaw || category;
    result.push({
      date: String(entry.onDate || entry.date || entry.day || fallbackDate).slice(0, 10),
      category,
      title: title || category,
      dishes: [...new Set(dishes)],
      priceRub: entry.price == null && entry.totalPrice == null ? null : mealRubles((_a2 = entry.price) != null ? _a2 : entry.totalPrice)
    });
  };
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const complexes = Array.isArray(entry.complexes) ? entry.complexes : [];
    if (complexes.length) {
      for (const complex of complexes) add({ ...complex, onDate: complex.onDate || entry.onDate || entry.date }, "\u041A\u043E\u043C\u043F\u043B\u0435\u043A\u0441");
      continue;
    }
    const addresses = Array.isArray(entry.addresses) ? entry.addresses : [];
    const buffetItems = addresses.flatMap((address) => Array.isArray(address == null ? void 0 : address.items) ? address.items : []);
    if (buffetItems.length) {
      const byCategory = /* @__PURE__ */ new Map();
      for (const item of buffetItems) {
        const dish = (item == null ? void 0 : item.dish) || item;
        const name = String((dish == null ? void 0 : dish.name) || (dish == null ? void 0 : dish.title) || "").trim();
        if (!name) continue;
        const category = String(dish.categoryName || (item == null ? void 0 : item.categoryName) || "\u0411\u0443\u0444\u0435\u0442").trim();
        if (!byCategory.has(category)) {
          byCategory.set(category, {
            date: String(entry.onDate || entry.date || entry.day || fallbackDate).slice(0, 10),
            category,
            title: category,
            dishes: [],
            priceRub: null
          });
        }
        byCategory.get(category).dishes.push(name);
      }
      result.push(...[...byCategory.values()].map((item) => ({
        ...item,
        dishes: [...new Set(item.dishes)].slice(0, 10)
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
    [kind === "complexes" ? "withPreorder" : "withFoodbox"]: "in"
  });
  const v3 = await meshRequest(`/api/food/meals/v3/menu/${kind}?${v3Query}`, { timeout: 12e3 }).catch(() => null);
  if (v3 == null ? void 0 : v3.ok) return normalizeMealMenu(v3.data, kind === "complexes" ? "\u041A\u043E\u043C\u043F\u043B\u0435\u043A\u0441" : "\u0411\u0443\u0444\u0435\u0442", today);
  const v2Query = new URLSearchParams({ onDate: today, personId });
  const v2 = await meshRequest(`/api/meals/v2/menu/${kind === "complexes" ? "complexes" : "buffet"}?${v2Query}`, { timeout: 12e3 }).catch(() => null);
  return (v2 == null ? void 0 : v2.ok) ? normalizeMealMenu(v2.data, kind === "complexes" ? "\u041A\u043E\u043C\u043F\u043B\u0435\u043A\u0441" : "\u0411\u0443\u0444\u0435\u0442", today) : [];
}
async function loadMeals(force = false) {
  var _a2, _b2;
  const personId = String(session.contingentGuid || "").trim();
  if (!personId) return { available: false, error: "\u0412 \u043F\u0440\u043E\u0444\u0438\u043B\u0435 \u041C\u042D\u0428 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D \u0438\u0434\u0435\u043D\u0442\u0438\u0444\u0438\u043A\u0430\u0442\u043E\u0440 \u0443\u0447\u0435\u043D\u0438\u043A\u0430." };
  if (!force && mealsCache.data && mealsCache.key === personId && Date.now() - mealsCache.at < 2 * 60 * 1e3) {
    return mealsCache.data;
  }
  const today = todayIso();
  const yearStart = academicYearStart();
  const clientIds = JSON.stringify([{ personId }]);
  const clientId = JSON.stringify({ personId });
  const historyQuery = new URLSearchParams({ clientId, from: yearStart, to: today, limit: "50" });
  const preorderQuery = new URLSearchParams({ clientId, from: today, to: todayIso(14), limit: "50", orderType: "3" });
  for (const status of [0, 1, 2, 3]) preorderQuery.append("status", String(status));
  const [balanceResult, historyResult, preorderResult, complexMenu, buffetMenu] = await Promise.allSettled([
    meshRequest("/api/food/meals/v3/clients/balance", { query: { clientIds }, timeout: 12e3 }),
    meshRequest(`/api/food/meals/v3/orders?${historyQuery}`, { timeout: 12e3 }),
    meshRequest(`/api/food/meals/v3/orders?${preorderQuery}`, { timeout: 12e3 }),
    loadMealMenu("complexes", personId, today),
    loadMealMenu("buffet", personId, today)
  ]);
  const balanceResponse = balanceResult.status === "fulfilled" ? balanceResult.value : null;
  const historyResponse = historyResult.status === "fulfilled" ? historyResult.value : null;
  const preorderResponse = preorderResult.status === "fulfilled" ? preorderResult.value : null;
  const balanceItem = (balanceResponse == null ? void 0 : balanceResponse.ok) ? Array.isArray(balanceResponse.data) ? balanceResponse.data[0] : collectArray(balanceResponse.data, ["clients", "balances", "items"])[0] || balanceResponse.data : null;
  const toOrderList = (response) => collectArray(response == null ? void 0 : response.data, ["orders", "items", "content"]);
  const mapOrder = (order, isPreorder = false) => {
    var _a3, _b3, _c;
    const rawAmount = Number((_b3 = (_a3 = order.price) != null ? _a3 : order.totalPrice) != null ? _b3 : 0);
    const amountRub = mealRubles(rawAmount);
    const rawDate = String(order.onDate || order.deliveredAt || order.createdAt || "").slice(0, 10);
    const status = Number((_c = order.status) != null ? _c : -1);
    return {
      id: String(order.orderId || order.id || ""),
      title: mealOrderTitle(order),
      amountRub,
      date: rawDate,
      status,
      statusLabel: status === 1 ? "\u0421\u043E\u0431\u0440\u0430\u043D" : status === 2 ? "\u0417\u0430\u0433\u0440\u0443\u0436\u0435\u043D" : status === 3 ? "\u0412\u044B\u0434\u0430\u043D" : "\u0417\u0430\u043A\u0430\u0437\u0430\u043D",
      isPreferential: Number(order.orderType) === 0 || amountRub <= 0,
      isPreorder,
      dishes: (Array.isArray(order.items) ? order.items : []).flatMap((item) => {
        var _a4, _b4;
        const direct = (_a4 = item == null ? void 0 : item.dish) == null ? void 0 : _a4.name;
        const complex = Array.isArray((_b4 = item == null ? void 0 : item.complex) == null ? void 0 : _b4.complexItems) ? item.complex.complexItems.map((part) => {
          var _a5;
          return ((_a5 = part == null ? void 0 : part.dish) == null ? void 0 : _a5.name) || (part == null ? void 0 : part.name);
        }).filter(Boolean) : [];
        return [...complex, ...direct ? [direct] : []];
      })
    };
  };
  const transactions = toOrderList(historyResponse).map((order) => mapOrder(order)).slice(-50).reverse();
  const preorders = toOrderList(preorderResponse).filter((order) => {
    var _a3;
    return Number((_a3 = order.status) != null ? _a3 : 0) !== 4;
  }).map((order) => mapOrder(order, true)).sort((a, b) => a.date.localeCompare(b.date));
  const menu = [
    ...complexMenu.status === "fulfilled" ? complexMenu.value : [],
    ...buffetMenu.status === "fulfilled" ? buffetMenu.value : []
  ].filter((item) => item.date === today);
  const data = {
    available: Boolean((balanceResponse == null ? void 0 : balanceResponse.ok) || (historyResponse == null ? void 0 : historyResponse.ok) || (preorderResponse == null ? void 0 : preorderResponse.ok)),
    error: !(balanceResponse == null ? void 0 : balanceResponse.ok) && !(historyResponse == null ? void 0 : historyResponse.ok) && !(preorderResponse == null ? void 0 : preorderResponse.ok) ? "\u0414\u0430\u043D\u043D\u044B\u0435 \u043F\u0438\u0442\u0430\u043D\u0438\u044F \u0441\u0435\u0439\u0447\u0430\u0441 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u0447\u0435\u0440\u0435\u0437 \u041C\u042D\u0428." : "",
    balanceRub: (balanceItem == null ? void 0 : balanceItem.balance) == null ? null : mealRubles(balanceItem.balance),
    dailyLimitRub: Number((_a2 = balanceItem == null ? void 0 : balanceItem.expenseConstraints) == null ? void 0 : _a2.expenseDayLimit) || null,
    balanceThresholdRub: Number((_b2 = balanceItem == null ? void 0 : balanceItem.expenseConstraints) == null ? void 0 : _b2.balanceThreshold) || null,
    cardId: String((balanceItem == null ? void 0 : balanceItem.contractId) || ""),
    hotMealSubscribed: preorders.length > 0,
    transactions,
    preorders,
    menu,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  mealsCache.data = data;
  mealsCache.key = personId;
  mealsCache.at = Date.now();
  return data;
}
const MOSKV_ID_BASE = "https://id.mos.ru";
const MOSKV_CALLBACK_PATH = "/api/v1/edm/auth/login_callback/";
const MOSKV_EPHEMERAL_COOKIES = /* @__PURE__ */ new Set(["fm", "origin", "oauth_az", "css", "forLinking"]);
const MOSKV_API_UA = "mosdoc/2.17.0-store.3005 (Android; ONEPLUS CPH2719; 16)";
const MOSKV_OAUTH_UA = "Mozilla/5.0 (X11; Linux x86_64; rv:160.0) Gecko/20100101 Firefox/160.0";
function moskvenokDeviceId() {
  const seed = session.contingentGuid || String(session.studentId || session.profileId || "meshplus");
  return crypto.createHash("sha256").update(`mesh-plus-moskvenok:${seed}`).digest("hex").slice(0, 16).toUpperCase();
}
function mergeSetCookies(jar, responseHeaders) {
  let cookies = [];
  if (typeof responseHeaders.getSetCookie === "function") {
    cookies = responseHeaders.getSetCookie();
  } else if (typeof responseHeaders.raw === "function") {
    cookies = responseHeaders.raw()["set-cookie"] || [];
  } else {
    const combined = responseHeaders.get("set-cookie");
    if (combined) cookies = combined.split(/,(?=\s*[^;,\s]+=)/g);
  }
  for (const raw of cookies) {
    const pair = String(raw).split(";")[0].trim();
    const separator = pair.indexOf("=");
    if (separator <= 0) continue;
    const name = pair.slice(0, separator).trim();
    const value = pair.slice(separator + 1).trim();
    if (name && value) jar.set(name, value);
  }
}
async function fetchMoskvenokWeb(url, jar, options = {}) {
  const headers = {
    "User-Agent": options.userAgent || MOSKV_OAUTH_UA,
    "Accept": options.accept || "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "ru-RU,ru;q=0.9,en;q=0.8",
    "Referer": `${MOSKV_ID_BASE}/`,
    ...options.headers || {}
  };
  if (jar == null ? void 0 : jar.size) headers.Cookie = [...jar.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
  const response = await fetchWithTimeout(url, {
    method: options.method || "GET",
    headers,
    body: options.body,
    redirect: "manual"
  }, REQUEST_TIMEOUT_MS);
  const body = await response.text();
  mergeSetCookies(jar, response.headers);
  return { status: response.status, location: response.headers.get("location") || "", body };
}
function sessionFromMosidHtml(html) {
  var _a2, _b2;
  const link = ((_a2 = String(html || "").match(/mosid:\/\/[^"'\s<>]+/)) == null ? void 0 : _a2[0]) || "";
  const raw = ((_b2 = /[?&]session_id=([^&"'\s<>]+)/.exec(link)) == null ? void 0 : _b2[1]) || "";
  if (!raw) return "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}
async function obtainMoskvenokSession(force = false) {
  if (!force && moskvenokQrCache.data && moskvenokQrCache.data.key === session.contingentGuid && Date.now() - moskvenokQrCache.at < 25 * 60 * 1e3) {
    return moskvenokQrCache.data;
  }
  const stored = session.qrCookies && typeof session.qrCookies === "object" ? session.qrCookies : null;
  if (!stored || !Object.keys(stored).length) {
    throw new Error("\u0414\u043B\u044F QR \u043A\u0430\u0440\u0442\u044B \xAB\u041C\u043E\u0441\u043A\u0432\u0451\u043D\u043E\u043A\xBB \u0432\u043E\u0439\u0434\u0438 \u0432 MESH+ \u043F\u043E QR-\u043A\u043E\u0434\u0443 \u041C\u042D\u0428.");
  }
  const jar = new Map(Object.entries(stored).filter(([name]) => !MOSKV_EPHEMERAL_COOKIES.has(name)));
  const deviceId = moskvenokDeviceId();
  const loginUrl = `${MOSKV_ID_BASE}/api/v3/edm/auth/login/${encodeURIComponent(deviceId)}/android`;
  const start = await fetchMoskvenokWeb(loginUrl, jar);
  if (start.status !== 302 || !start.location) {
    throw new Error(`id.mos.ru \u043D\u0435 \u043D\u0430\u0447\u0430\u043B \u0441\u0435\u0441\u0441\u0438\u044E \u043A\u0430\u0440\u0442\u044B (HTTP ${start.status}). \u0412\u043E\u0439\u0434\u0438 \u0447\u0435\u0440\u0435\u0437 QR-\u043A\u043E\u0434 \u041C\u042D\u0428 \u0438 \u043F\u043E\u0432\u0442\u043E\u0440\u0438.`);
  }
  let current = new URL(start.location, loginUrl).toString();
  let callbackHtml = "";
  for (let hop = 0; hop < 15; hop += 1) {
    const target = new URL(current);
    if (target.protocol !== "https:" || !target.hostname.endsWith(".mos.ru")) {
      throw new Error("\u0410\u0432\u0442\u043E\u0440\u0438\u0437\u0430\u0446\u0438\u044F \u043A\u0430\u0440\u0442\u044B \u0432\u0435\u0440\u043D\u0443\u043B\u0430 \u043D\u0435\u043E\u0436\u0438\u0434\u0430\u043D\u043D\u044B\u0439 \u0430\u0434\u0440\u0435\u0441.");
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
  const sessionId = sessionFromMosidHtml(callbackHtml) || jar.get("sessionid") || "";
  if (!sessionId) throw new Error("id.mos.ru \u043D\u0435 \u0432\u044B\u0434\u0430\u043B \u0441\u0435\u0441\u0441\u0438\u044E \u043A\u0430\u0440\u0442\u044B. \u0412\u043E\u0439\u0434\u0438 \u043F\u043E QR-\u043A\u043E\u0434\u0443 \u041C\u042D\u0428 \u0438 \u043F\u043E\u043F\u0440\u043E\u0431\u0443\u0439 \u0441\u043D\u043E\u0432\u0430.");
  const result = { sessionId, deviceId, key: session.contingentGuid };
  moskvenokQrCache.data = result;
  moskvenokQrCache.at = Date.now();
  return result;
}
async function moskvenokApiRequest(sessionInfo, pathname, options = {}) {
  const response = await fetchWithTimeout(`${MOSKV_ID_BASE}${pathname}`, {
    method: options.method || "GET",
    headers: {
      "User-Agent": MOSKV_API_UA,
      "Accept": "application/json",
      "Content-Type": "application/json",
      "x-sessionid": sessionInfo.sessionId,
      "x-deviceid": sessionInfo.deviceId,
      ...options.headers || {}
    },
    body: options.body == null ? void 0 : JSON.stringify(options.body),
    redirect: "manual"
  }, REQUEST_TIMEOUT_MS);
  const text = await response.text();
  return { status: response.status, ok: response.ok, data: parseJson(text), text };
}
async function loadMoskvenok(force = false) {
  var _a2, _b2, _c, _d;
  const sessionInfo = await obtainMoskvenokSession(force);
  const refresh = await moskvenokApiRequest(sessionInfo, "/api/v3/edm/mp/settings/refresh", {
    method: "POST",
    body: { platform: "android" }
  });
  if (refresh.status === 401 || refresh.status === 403) {
    moskvenokQrCache.data = null;
    throw new Error("\u0421\u0435\u0441\u0441\u0438\u044F \u043A\u0430\u0440\u0442\u044B \u0438\u0441\u0442\u0435\u043A\u043B\u0430. \u041F\u0435\u0440\u0435\u0437\u0430\u0439\u0434\u0438 \u0432 MESH+ \u043F\u043E QR-\u043A\u043E\u0434\u0443 \u041C\u042D\u0428.");
  }
  if (refresh.status < 200 || refresh.status >= 400) {
    throw new Error(`\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u043E\u0434\u0433\u043E\u0442\u043E\u0432\u0438\u0442\u044C \u043A\u0430\u0440\u0442\u0443 \xAB\u041C\u043E\u0441\u043A\u0432\u0451\u043D\u043E\u043A\xBB (HTTP ${refresh.status}).`);
  }
  let objectsResponse;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    objectsResponse = await moskvenokApiRequest(sessionInfo, "/api/v3/edm/mp/objects");
    if (objectsResponse.status === 401 || objectsResponse.status === 403) {
      moskvenokQrCache.data = null;
      throw new Error("\u0421\u0435\u0441\u0441\u0438\u044F \u043A\u0430\u0440\u0442\u044B \u0438\u0441\u0442\u0435\u043A\u043B\u0430. \u041F\u0435\u0440\u0435\u0437\u0430\u0439\u0434\u0438 \u0432 MESH+ \u043F\u043E QR-\u043A\u043E\u0434\u0443 \u041C\u042D\u0428.");
    }
    const delaySeconds = Number(((_a2 = objectsResponse.data) == null ? void 0 : _a2.refresh) || 0);
    if (objectsResponse.status !== 202 && delaySeconds <= 0) break;
    await new Promise((resolve) => setTimeout(resolve, Math.min(4, Math.max(1, delaySeconds || 2)) * 1e3));
  }
  if (!(objectsResponse == null ? void 0 : objectsResponse.ok) && (objectsResponse == null ? void 0 : objectsResponse.status) !== 202) {
    throw new Error(`\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0441\u043F\u0438\u0441\u043E\u043A \u0441\u0435\u0440\u0432\u0438\u0441\u043E\u0432 \u043A\u0430\u0440\u0442\u044B (HTTP ${(objectsResponse == null ? void 0 : objectsResponse.status) || 502}).`);
  }
  const objects = objectsResponse.data || {};
  const groups = Array.isArray(objects.groups) ? objects.groups : [];
  const items = groups.flatMap((group) => Array.isArray(group.items) ? group.items : []);
  const enabled = groups.some(
    (group) => group.title === "\u041C\u043E\u0441\u043A\u0432\u0451\u043D\u043E\u043A" || Array.isArray(group.items) && group.items.some((item) => item.type === "mesh")
  );
  if (!enabled) return { available: true, enabled: false, docName: "\u041C\u043E\u0441\u043A\u0432\u0451\u043D\u043E\u043A", fields: [], qr: "" };
  const docId = ((_b2 = items.find((item) => item.type === "mesh")) == null ? void 0 : _b2.id) || (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(session.contingentGuid) ? `combined/mesh/${session.contingentGuid}_mesh_bal` : "");
  if (!docId) return { available: true, enabled: false, docName: "\u041C\u043E\u0441\u043A\u0432\u0451\u043D\u043E\u043A", fields: [], qr: "" };
  const documentUrl = `/api/v3/edm/mp/documents/${docId}?type=mesh`;
  let documentResponse;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    documentResponse = await moskvenokApiRequest(sessionInfo, documentUrl);
    if (documentResponse.status === 401 || documentResponse.status === 403) {
      moskvenokQrCache.data = null;
      throw new Error("\u0421\u0435\u0441\u0441\u0438\u044F \u043A\u0430\u0440\u0442\u044B \u0438\u0441\u0442\u0435\u043A\u043B\u0430. \u041F\u0435\u0440\u0435\u0437\u0430\u0439\u0434\u0438 \u0432 MESH+ \u043F\u043E QR-\u043A\u043E\u0434\u0443 \u041C\u042D\u0428.");
    }
    const delaySeconds = Number(((_c = documentResponse.data) == null ? void 0 : _c.refresh) || 0);
    const payload2 = String(((_d = documentResponse.data) == null ? void 0 : _d.barcode_payload) || "").trim();
    if (documentResponse.status !== 202 && delaySeconds <= 0 && payload2) break;
    if (attempt < 4) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(4, Math.max(1, delaySeconds || 2)) * 1e3));
    }
  }
  if (!(documentResponse == null ? void 0 : documentResponse.ok) && (documentResponse == null ? void 0 : documentResponse.status) !== 202) {
    throw new Error(`\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u043A\u0430\u0440\u0442\u0443 (HTTP ${(documentResponse == null ? void 0 : documentResponse.status) || 502}).`);
  }
  const document = documentResponse.data || {};
  const payload = String(document.barcode_payload || "").trim();
  const fields = (Array.isArray(document.fields) ? document.fields : []).filter((field) => field.type === "docname").map((field) => ({ label: String(field.label || "").trim(), value: String(field.value || "").trim() })).filter((field) => field.label || field.value);
  const qr = payload ? await QRCode.toDataURL(payload, { width: 360, margin: 1, errorCorrectionLevel: "M" }) : "";
  return {
    available: true,
    enabled: true,
    processing: !payload,
    docName: String(document.doc_name || "\u041C\u043E\u0441\u043A\u0432\u0451\u043D\u043E\u043A"),
    validTimeMs: Number(document.barcode_valid_time || 0),
    fields,
    qr
  };
}
async function loadPortfolio(force = false) {
  if (!force && portfolioCache.data && Date.now() - portfolioCache.at < 3 * 60 * 1e3) {
    return portfolioCache.data;
  }
  if (!session.contingentGuid) {
    return { rewards: [], events: [], diagnostics: [], available: false };
  }
  const guid = encodeURIComponent(session.contingentGuid);
  const [rewardsResponse, eventsResponse, diagnosticsResponse] = await Promise.allSettled([
    meshRequest(`/api/portfolio/app/persons/${guid}/rewards/list`, { query: { size: 200 }, timeout: 12e3 }),
    meshRequest(`/api/portfolio/app/persons/${guid}/events/list`, { query: { size: 200 }, timeout: 12e3 }),
    meshRequest(`/api/portfolio/app/persons/${guid}/diagnostic/independent-rating`, { timeout: 12e3 })
  ]);
  const rewardsRaw = rewardsResponse.status === "fulfilled" ? collectArray(rewardsResponse.value.data, ["data"]) : [];
  const eventsRaw = eventsResponse.status === "fulfilled" ? collectArray(eventsResponse.value.data, ["data"]) : [];
  const diagnosticsRaw = diagnosticsResponse.status === "fulfilled" ? collectArray(diagnosticsResponse.value.data, ["data"]) : [];
  const rewards = rewardsRaw.map((item) => ({
    id: item.id || 0,
    name: item.name || "\u041D\u0430\u0433\u0440\u0430\u0434\u0430",
    description: stripHtml(item.description || ""),
    number: item.rewardNumber || "",
    date: item.date || "",
    category: namedValue(item.category),
    level: namedValue(item.levelReward),
    type: namedValue(item.rewardType),
    status: namedValue(item.statusReward),
    source: namedValue(item.source),
    files: (Array.isArray(item.fileReferences) ? item.fileReferences : []).filter((file) => file.deleted !== true && file.id).map((file) => ({ id: file.id, name: file.name || "\u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442" }))
  }));
  const events = eventsRaw.map((item) => {
    const results = Array.isArray(item.olympiadResult) ? item.olympiadResult : [];
    const isOlympiad = item.typeCode === 8 || /олимпиад|всош|мош/i.test(String(item.name || "")) || results.length > 0;
    const stages = results.map((result) => {
      var _a2, _b2;
      return {
        name: result.nameContest || "\u042D\u0442\u0430\u043F",
        score: (_a2 = result.contestScore) != null ? _a2 : null,
        maxScore: (_b2 = result.maxContestScore) != null ? _b2 : null
      };
    });
    return {
      id: item.id || 0,
      name: item.name || "\u041C\u0435\u0440\u043E\u043F\u0440\u0438\u044F\u0442\u0438\u0435",
      description: stripHtml(item.description || ""),
      category: namedValue(item.category),
      subcategory: item.subcategory || "",
      level: namedValue(item.levelOlympiad) || namedValue(item.levelEvent),
      format: namedValue(item.format),
      source: namedValue(item.source),
      date: item.startDate || "",
      endDate: item.endDate || "",
      organization: item.organizators || "",
      location: item.locationName || item.location || "",
      result: item.result || "",
      isOlympiad,
      stages,
      subjects: (Array.isArray(item.subjects) ? item.subjects : []).map(namedValue).filter(Boolean),
      files: (Array.isArray(item.fileReferences) ? item.fileReferences : []).filter((file) => file.deleted !== true && file.id).map((file) => ({ id: file.id, name: file.name || "\u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442" }))
    };
  });
  const diagnostics = diagnosticsRaw.map((year) => ({
    year: year.year || year.academicYear || year.name || "",
    subjects: (Array.isArray(year.subjects) ? year.subjects : []).map((subject) => {
      var _a2, _b2, _c;
      return {
        name: subject.subjectName || subject.name || "\u041F\u0440\u0435\u0434\u043C\u0435\u0442",
        value: (_c = (_b2 = (_a2 = subject.value) != null ? _a2 : subject.mark) != null ? _b2 : subject.score) != null ? _c : null,
        date: subject.date || ""
      };
    })
  }));
  const data = {
    rewards,
    events,
    diagnostics,
    available: true,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  portfolioCache.data = data;
  portfolioCache.at = Date.now();
  return data;
}
function cleanMarkValue(value) {
  return String(value == null ? "" : value).replace(/[.*\s]+$/g, "").trim();
}
function subjectMarkValues(subject) {
  return (Array.isArray(subject.marks) ? subject.marks : []).map((mark) => ({
    id: mark.id || null,
    grade: cleanMarkValue(mark.value),
    value: mark.value == null ? "" : String(mark.value),
    date: mark.date || "",
    created_at: mark.date || "",
    is_point: mark.is_point === true,
    is_exam: mark.is_exam === true,
    weight: mark.weight || 1,
    work_type: { name: mark.control_form_name || mark.comment || "\u041E\u0446\u0435\u043D\u043A\u0430" },
    type: { name: mark.control_form_name || mark.comment || "\u041E\u0446\u0435\u043D\u043A\u0430" },
    period: { name: subject.period || "" }
  })).filter((mark) => mark.grade !== "");
}
async function loadAllData(force = false) {
  var _a2;
  if (!session.meshToken) {
    const error = new Error("\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0432\u043E\u0439\u0434\u0438 \u0447\u0435\u0440\u0435\u0437 mos.ru.");
    error.status = 401;
    throw error;
  }
  if (!session.profile) {
    await loadProfile();
  }
  const from = academicYearStart();
  const academicStartYear = Number(from.slice(0, 4)) || (/* @__PURE__ */ new Date()).getFullYear();
  const to = `${academicStartYear + 1}-08-31`;
  const today = todayIso();
  const hwFrom = todayIso(-14);
  const hwTo = todayIso(30);
  const scheduleFrom = from;
  const scheduleTo = `${academicStartYear + 1}-08-31`;
  const results = await Promise.allSettled([
    // 0: subjects and marks
    meshRequest("/api/family/mobile/v1/subject_marks/short", {
      query: { student_id: session.studentId }
    }),
    // 1: detailed marks
    meshRequest("/api/family/mobile/v1/marks", {
      query: { student_id: session.studentId, from, to }
    }),
    // 2: homework
    meshRequest("/api/family/mobile/v1/homeworks/short", {
      query: { student_id: session.studentId, from: hwFrom, to: hwTo, sort_column: "date", sort_direction: "asc" }
    }),
    // 3: schedule (EventCalendar)
    session.contingentGuid ? meshRequest("/api/eventcalendar/v1/api/events", {
      query: {
        person_ids: session.contingentGuid,
        begin_date: scheduleFrom,
        end_date: scheduleTo,
        expand: "homework,materials,marks",
        with_replacement_groups: "true"
      },
      headers: { "x-mes-role": "student" }
    }) : Promise.resolve({ ok: false, status: 0, data: null, text: "no contingentGuid" }),
    // 4: rating
    session.contingentGuid && session.classUnitId ? meshRequest("/api/ej/rating/v1/rank/class", {
      query: { personId: session.contingentGuid, classUnitId: session.classUnitId, date: today }
    }) : Promise.resolve({ ok: false, status: 0, data: null, text: "no class" }),
    // 5: attendance
    meshRequest("/api/family/mobile/v1/attendance", {
      query: { student_id: session.studentId, from, to: today }
    }),
    // 6: notifications
    meshRequest("/api/family/mobile/v1/notifications/search", {
      query: { student_id: session.studentId }
    }),
    // 7: periods / vacations
    meshRequest("/api/family/mobile/v1/periods_schedules", {
      query: { student_id: session.studentId, from, to }
    }),
    // 8: avatar
    session.contingentGuid ? meshRequest(`/api/avatarmanagement/v1/${encodeURIComponent(session.contingentGuid)}`, {
      authToken: true
    }) : Promise.resolve({ ok: false, status: 0, data: null }),
    // 9: gamification profile (stars / gifts)
    session.contingentGuid ? meshRequest("/api/gamification/v1/profiles", {
      query: { personId: session.contingentGuid }
    }) : Promise.resolve({ ok: false, status: 0, data: null }),
    // 10: quarters
    session.studentId ? meshRequest("/api/ej/core/family/v1/periods_schedules", {
      query: { student_profile_id: session.studentId }
    }) : Promise.resolve({ ok: false, status: 0, data: null })
  ]);
  const value = (index) => results[index].status === "fulfilled" ? results[index].value : { ok: false, data: null };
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
  const subjectList = collectArray(subjectsResponse.data, ["payload"]);
  const subjects = subjectList.map((subject) => ({
    subject_id: subject.subject_id || 0,
    subject_name: subject.subject_name || "\u041F\u0440\u0435\u0434\u043C\u0435\u0442",
    average: subject.average || "",
    count: subject.count || 0,
    period: subject.period || "",
    fixed_value: subject.fixed_value || "",
    periods: Array.isArray(subject.periods) ? subject.periods : []
  }));
  const marks = subjectList.map((subject) => ({
    subject_id: subject.subject_id || 0,
    subject_name: subject.subject_name || "\u041F\u0440\u0435\u0434\u043C\u0435\u0442",
    average: subject.average || "",
    values: subjectMarkValues(subject)
  }));
  const detailedMarks = collectArray(detailedMarksResponse.data, ["payload"]);
  if (detailedMarks.length) {
    const bySubject = /* @__PURE__ */ new Map();
    for (const mark of detailedMarks) {
      const name = mark.subject_name || "\u041F\u0440\u0435\u0434\u043C\u0435\u0442";
      if (!bySubject.has(name)) bySubject.set(name, []);
      bySubject.get(name).push({
        id: mark.id || null,
        grade: cleanMarkValue(mark.value),
        value: mark.value == null ? "" : String(mark.value),
        date: mark.date || "",
        created_at: mark.created_at || mark.date || "",
        is_point: mark.is_point === true,
        is_exam: mark.is_exam === true,
        weight: mark.weight || 1,
        work_type: { name: mark.control_form_name || mark.comment || "\u041E\u0446\u0435\u043D\u043A\u0430" },
        type: { name: mark.control_form_name || mark.comment || "\u041E\u0446\u0435\u043D\u043A\u0430" },
        period: { name: "" }
      });
    }
    for (const [name, values] of bySubject.entries()) {
      let group = marks.find((item) => item.subject_name === name);
      if (!group) {
        group = { subject_id: ((_a2 = values[0]) == null ? void 0 : _a2.subject_id) || 0, subject_name: name, average: "", values: [] };
        marks.push(group);
      }
      if (!group.values.length) group.values = values;
    }
  }
  for (const group of marks) {
    const seen = /* @__PURE__ */ new Set();
    group.values = group.values.filter((mark) => {
      if (mark.grade === "") return false;
      const key = `${mark.id || ""}|${mark.grade}|${mark.date}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).sort((a, b) => String(b.created_at || b.date).localeCompare(String(a.created_at || a.date)));
  }
  const averageMarks = subjects.map((subject) => ({ name: subject.subject_name, mark: String(subject.average || "").replace(",", ".") })).filter((item) => item.mark && Number.isFinite(Number(item.mark)));
  const homework = collectArray(homeworkResponse.data, ["payload"]).map(normalizeHomework).sort((a, b) => {
    if (a.is_done !== b.is_done) return a.is_done ? 1 : -1;
    return String(a.due_date || "9999").localeCompare(String(b.due_date || "9999"));
  });
  let activities = [];
  const events = collectArray(scheduleResponse.data, ["response"]);
  if (events.length) {
    activities = events.map((event) => {
      var _a3, _b2, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m, _n;
      const teacherName = ((_a3 = event.teacher) == null ? void 0 : _a3.name) || [(_b2 = event.teacher) == null ? void 0 : _b2.last_name, (_c = event.teacher) == null ? void 0 : _c.first_name, (_d = event.teacher) == null ? void 0 : _d.middle_name].filter(Boolean).join(" ");
      return {
        type: event.cancelled ? "CANCELLED" : "LESSON",
        date: dateFromIso(event.start_at),
        begin_time: timeFromIso(event.start_at),
        end_time: timeFromIso(event.finish_at),
        room: event.room_name || event.room_number || "",
        room_name: event.room_name || "",
        room_number: event.room_number || "",
        teacher: teacherName,
        teacher_name: teacherName,
        subject_name: event.subject_name || event.title || "\u0423\u0440\u043E\u043A",
        topic: event.lesson_theme || event.title || "",
        lesson_form_name: ((_e = event.lesson_form) == null ? void 0 : _e.name) || "",
        course_lesson_type: event.course_lesson_type || "",
        is_control_work: ["THEMATIC_TEST", "MODULE_TEST"].includes(event.course_lesson_type) || /контрольн|проверочн|диктант|зачёт|зачет/i.test(((_f = event.lesson_form) == null ? void 0 : _f.name) || ""),
        is_missed: event.is_missed_lesson === true,
        homework_text: (Array.isArray((_g = event.homework) == null ? void 0 : _g.descriptions) ? event.homework.descriptions : []).map((value2) => stripHtml(value2)).filter(Boolean).join("; "),
        digital_count: Number(((_i = (_h = event.homework) == null ? void 0 : _h.materials) == null ? void 0 : _i.count_execute) || ((_j = event.materials) == null ? void 0 : _j.count_execute) || 0),
        materials_count: Number(((_l = (_k = event.homework) == null ? void 0 : _k.materials) == null ? void 0 : _l.count_learn) || 0) + Number(((_m = event.materials) == null ? void 0 : _m.count_learn) || 0) + Number(((_n = event.materials) == null ? void 0 : _n.count_homework) || 0),
        marks: (Array.isArray(event.marks) ? event.marks : []).map((mark) => ({
          id: mark.id || null,
          value: cleanMarkValue(mark.value),
          weight: mark.weight || 1,
          comment: mark.comment || "",
          is_exam: mark.is_exam === true,
          is_point: mark.is_point === true,
          point_date: mark.point_date || ""
        })).filter((mark) => mark.value),
        lesson: {
          subject_name: event.subject_name || event.title || "\u0423\u0440\u043E\u043A",
          teacher: { name: teacherName },
          replaced: event.replaced === true || event.is_replaced === true,
          is_cancelled: event.cancelled === true
        },
        is_cancelled: event.cancelled === true,
        replaced: event.replaced === true || event.is_replaced === true
      };
    }).filter((item) => item.date && item.begin_time).sort((a, b) => `${a.date} ${a.begin_time}`.localeCompare(`${b.date} ${b.begin_time}`));
  }
  const tests = activities.filter((item) => item.is_control_work && !item.is_cancelled).map((item) => ({
    id: `${item.date}-${item.begin_time}-${item.subject_name}`,
    date: item.date,
    start: item.begin_time,
    end: item.end_time,
    subject: item.subject_name,
    teacher: item.teacher,
    room: item.room,
    topic: item.topic,
    form: item.lesson_form_name || "\u041A\u043E\u043D\u0442\u0440\u043E\u043B\u044C\u043D\u0430\u044F \u0440\u0430\u0431\u043E\u0442\u0430",
    homework: item.homework_text,
    digital: item.digital_count > 0,
    marks: item.marks
  })).sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`));
  const quarterWrappers = collectArray(quartersResponse.data, ["data", "payload", "periods"]);
  const quarters = [];
  for (const wrapper of quarterWrappers) {
    const list = Array.isArray(wrapper == null ? void 0 : wrapper.periods) ? wrapper.periods : [wrapper];
    for (const period of list) {
      if (!period || !period.begin_date || !period.end_date) continue;
      quarters.push({
        id: period.id || 0,
        name: period.name || "\u041F\u0435\u0440\u0438\u043E\u0434",
        begin: period.begin_date,
        end: period.end_date,
        vacation: period.is_vacation === true
      });
    }
  }
  const ratingItems = (Array.isArray(ratingResponse.data) ? ratingResponse.data : []).map((item) => {
    var _a3, _b2, _c, _d;
    return {
      personId: item.personId || "",
      place: ((_a3 = item.rank) == null ? void 0 : _a3.rankPlace) || 0,
      averageMark: Number(((_b2 = item.rank) == null ? void 0 : _b2.averageMarkFive) || 0),
      status: ((_c = item.rank) == null ? void 0 : _c.rankStatus) || "stable",
      isMe: String(item.personId || "").toLowerCase() === String(session.contingentGuid || "").toLowerCase(),
      imageId: (_d = item.imageId) != null ? _d : null
    };
  }).sort((a, b) => (a.place || 999999) - (b.place || 999999));
  const myRating = ratingItems.find((item) => item.isMe) || null;
  const attendanceDays = collectArray(attendanceResponse.data, ["attendance"]);
  const visits = attendanceDays.map((day) => {
    var _a3;
    return {
      date: day.date || "",
      summary: day.summary || "",
      reason_id: (_a3 = day.reason_id) != null ? _a3 : null,
      notified: day.notified === true,
      description: day.description || "",
      visits: (Array.isArray(day.lessons) ? day.lessons : []).map((lesson) => ({
        subject: lesson.subject_name || "",
        in: lesson.begin_time || "",
        out: lesson.end_time || "",
        time: lesson.begin_time || "",
        reason: lesson.reason_id || null,
        notified: lesson.notified === true,
        health_status: lesson.health_status || "",
        description: lesson.description || ""
      }))
    };
  }).filter((day) => day.date);
  function isExcused(reasonId, healthStatus, notified) {
    if (healthStatus) return true;
    if (notified) return true;
    return [1, 2, 3, 5, 6, 9].includes(Number(reasonId));
  }
  function attendanceStats(begin, end) {
    var _a3;
    const fromDate = begin || from;
    const toDate = end || today;
    const scheduled = activities.filter(
      (item) => item.date >= fromDate && item.date <= toDate && !item.is_cancelled
    ).length;
    let missed = 0;
    let excused = 0;
    let unexcused = 0;
    for (const day of visits) {
      if (day.date < fromDate || day.date > toDate) continue;
      const lessons = day.visits || [];
      const count = lessons.length || (day.reason_id != null || day.notified ? 6 : 0);
      if (!count) continue;
      missed += count;
      const excusedDay = isExcused(day.reason_id, "", day.notified);
      for (const lesson of lessons) {
        if (isExcused((_a3 = lesson.reason) != null ? _a3 : day.reason_id, lesson.health_status, lesson.notified || day.notified)) excused += 1;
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
      percent: total > 0 ? Math.max(0, Math.min(100, (total - missed) / total * 100)) : null
    };
  }
  const attendanceSummary = attendanceStats(from, today);
  const quarterStats = quarters.filter((quarter) => !quarter.vacation).map((quarter) => ({
    ...quarter,
    stats: attendanceStats(quarter.begin, quarter.end < today ? quarter.end : today)
  }));
  const notifications = collectArray(notificationsResponse.data, ["payload", "notifications", "items"]).slice(0, 60).map((item) => ({
    title: item.title || item.event_type || item.type || "\u0423\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0435",
    description: item.new_hw_description || item.description || item.message || item.text || "",
    date: item.date || item.created_at || item.createdAt || "",
    event_type: item.event_type || "",
    raw: item
  }));
  const periods = collectArray(periodsResponse.data, ["payload", "periods"]).map((period) => ({
    date: period.date || "",
    type: period.type || "workday",
    title: period.title || period.name || ""
  })).filter((period) => period.date);
  const avatarList = collectArray(avatarResponse.data, ["data", "items", "payload"]);
  const avatarItem = avatarList.find((item) => item && (item.default === true || item.is_default === true)) || avatarList[0] || null;
  let avatarUrl = (avatarItem == null ? void 0 : avatarItem.url) || "";
  if (avatarUrl && avatarUrl.startsWith("/")) avatarUrl = MESH_API_BASE + avatarUrl;
  const gamification = gamificationResponse.ok && gamificationResponse.data ? {
    id: gamificationResponse.data.id || null,
    gamificationId: gamificationResponse.data.gamificationId || "",
    firstName: gamificationResponse.data.firstName || "",
    lastName: gamificationResponse.data.lastName || "",
    balance: Number(gamificationResponse.data.balance || 0),
    spent: Number(gamificationResponse.data.spentPoints || 0),
    level: Number(gamificationResponse.data.level || 1),
    points: Number(gamificationResponse.data.points || 0),
    nextLevelXp: Number(gamificationResponse.data.nextLevelXp || 0)
  } : null;
  const data = {
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    source: "MESH family API",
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
    periods
  };
  dataCache = data;
  dataCacheAt = Date.now();
  session.updatedAt = dataCacheAt;
  return data;
}
function publicState() {
  var _a2, _b2, _c;
  return {
    status: authState.status,
    message: authState.message,
    connected: Boolean(session.meshToken && session.profile),
    user: session.profile ? {
      name: session.profile.full_name,
      school: ((_a2 = session.profile.school) == null ? void 0 : _a2.name) || "",
      class: ((_b2 = session.profile.class) == null ? void 0 : _b2.name) || ""
    } : null,
    oauthConfigured: Boolean(ENV_CLIENT_ID || clientCache),
    canAutoRegister: !ENV_CLIENT_ID,
    canImportToken: true,
    qrAvailable: true,
    redirectUri: clientCache ? clientCache.redirectUri : REDIRECT_URI,
    redirectMode: clientCache ? clientCache.mode : ENV_CLIENT_ID ? "callback" : "unknown",
    autoRefresh: Boolean(session.meshRefreshToken || session.mosRefreshToken),
    refreshAt: refreshDeadline(),
    cdzRefreshAt: jwtExpiresAt((_c = cdzSessionCache.auth) == null ? void 0 : _c.token),
    updatedAt: session.updatedAt || 0
  };
}
app.get("/api/auth/status", (req, res) => res.json(publicState()));
app.get("/api/status", (req, res) => res.json(publicState()));
app.get("/api/auth/start", async (req, res) => {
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
      createdAt: Date.now()
    };
    authState = { status: "authenticating", message: "\u041E\u0442\u043A\u0440\u044B\u0432\u0430\u0435\u0442\u0441\u044F \u043E\u0444\u0438\u0446\u0438\u0430\u043B\u044C\u043D\u0430\u044F \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0430 mos.ru." };
    res.json({
      authorizationUrl: buildAuthorizeUrl(client.clientId, state, pkce.challenge, client.redirectUri),
      mode: client.mode,
      redirectUri: client.redirectUri
    });
  } catch (error) {
    authState = { status: "error", message: safeError(error.message) };
    res.status(503).json({ error: authState.message });
  }
});
async function answerQrResult(res, result) {
  var _a2;
  if (result.needsEmail) {
    if (qrLogin) qrLogin.completing = false;
    authState = { status: "authenticating", message: "\u041C\u042D\u0428 \u0437\u0430\u043F\u0440\u043E\u0441\u0438\u043B \u043A\u043E\u0434 \u0438\u0437 \u043F\u0438\u0441\u044C\u043C\u0430." };
    return res.json({ status: "email", message: "\u0412\u0432\u0435\u0434\u0438 \u043A\u043E\u0434 \u0438\u0437 \u043F\u0438\u0441\u044C\u043C\u0430 \u041C\u042D\u0428 \u2014 \u043E\u043D \u043D\u0443\u0436\u0435\u043D \u0434\u043B\u044F \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0438\u044F \u043D\u043E\u0432\u043E\u0433\u043E \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0430." });
  }
  if (!result.ok) {
    if (qrLogin) qrLogin.completing = false;
    authState = { status: "error", message: safeError(result.error || "QR-\u0432\u0445\u043E\u0434 \u043D\u0435 \u0443\u0434\u0430\u043B\u0441\u044F.") };
    return res.status(400).json({ error: authState.message });
  }
  const token = ((_a2 = qrLogin == null ? void 0 : qrLogin.jar) == null ? void 0 : _a2.get("aupd_token")) || "";
  const jar = qrLogin == null ? void 0 : qrLogin.jar;
  qrLogin = null;
  try {
    const state = await finishQrLogin(token, jar);
    return res.json({ ...state, qrStatus: "connected" });
  } catch (error) {
    authState = { status: "error", message: safeError(error.message) };
    return res.status(401).json({ error: authState.message });
  }
}
app.post("/api/auth/qr/start", async (req, res) => {
  try {
    qrLogin = {
      jar: /* @__PURE__ */ new Map(),
      createdAt: Date.now(),
      link: "",
      pageUrl: "",
      completing: false,
      trustDone: false,
      emailHtml: "",
      emailPageUrl: ""
    };
    authState = { status: "authenticating", message: "\u0413\u043E\u0442\u043E\u0432\u043B\u044E QR-\u043A\u043E\u0434 \u0434\u043B\u044F \u0432\u0445\u043E\u0434\u0430 \u0432 \u041C\u042D\u0428." };
    const opened = await qrOpenAuth(qrLogin.jar);
    qrLogin.pageUrl = opened.pageUrl || `${QR_LOGIN_BASE}/sps/login/methods/password`;
    const earlyToken = qrLogin.jar.get("aupd_token");
    if (earlyToken) {
      const jar = qrLogin.jar;
      qrLogin = null;
      const state = await finishQrLogin(earlyToken, jar);
      return res.json({ ...state, qrStatus: "connected" });
    }
    const pull = await qrPull(qrLogin.jar, qrLogin.pageUrl);
    if (pull && pull.link) qrLogin.link = String(pull.link);
    if (!qrLogin.link) {
      throw new Error("\u041C\u042D\u0428 \u043D\u0435 \u0432\u044B\u0434\u0430\u043B QR-\u0441\u0441\u044B\u043B\u043A\u0443. \u041F\u043E\u043F\u0440\u043E\u0431\u0443\u0439 \u0435\u0449\u0451 \u0440\u0430\u0437 \u0438\u043B\u0438 \u0432\u043E\u0439\u0434\u0438 \u043F\u043E \u0442\u043E\u043A\u0435\u043D\u0443.");
    }
    const qr = await qrDataUrl(qrLogin.link);
    authState = { status: "authenticating", message: "\u041E\u0442\u043A\u0440\u043E\u0439 QR-\u043A\u043E\u0434 \u0438\u043B\u0438 \u0441\u0441\u044B\u043B\u043A\u0443 \u0438 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438 \u0432\u0445\u043E\u0434 \u0432 \u041C\u042D\u0428." };
    res.json({
      status: "waiting",
      link: qrLogin.link,
      qr,
      message: "\u041E\u0442\u0441\u043A\u0430\u043D\u0438\u0440\u0443\u0439 QR \u0432 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0438 \u041C\u042D\u0428 \u0438\u043B\u0438 \u043E\u0442\u043A\u0440\u043E\u0439 \u0441\u0441\u044B\u043B\u043A\u0443 \u043D\u0430 \u0442\u0435\u043B\u0435\u0444\u043E\u043D\u0435 \u0438 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438 \u0432\u0445\u043E\u0434."
    });
  } catch (error) {
    qrLogin = null;
    authState = { status: "error", message: safeError(error.message) };
    res.status(503).json({ error: authState.message });
  }
});
app.get("/api/auth/qr/poll", async (req, res) => {
  if (!qrLogin) return res.status(409).json({ error: "QR-\u0432\u0445\u043E\u0434 \u043D\u0435 \u0437\u0430\u043F\u0443\u0449\u0435\u043D. \u041D\u0430\u0436\u043C\u0438 \xAB\u0412\u043E\u0439\u0442\u0438 \u043F\u043E QR-\u043A\u043E\u0434\u0443\xBB." });
  if (Date.now() - qrLogin.createdAt > 5 * 60 * 1e3) {
    qrLogin = null;
    authState = { status: "error", message: "QR-\u043A\u043E\u0434 \u0438\u0441\u0442\u0451\u043A. \u041D\u0430\u0447\u043D\u0438 \u0432\u0445\u043E\u0434 \u0437\u0430\u043D\u043E\u0432\u043E." };
    return res.status(410).json({ error: authState.message });
  }
  if (qrLogin.completing) {
    return res.json({ status: "completing", message: "\u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0438\u0435 \u043F\u043E\u043B\u0443\u0447\u0435\u043D\u043E. \u0417\u0430\u0433\u0440\u0443\u0436\u0430\u044E \u0434\u0430\u043D\u043D\u044B\u0435\u2026" });
  }
  try {
    const pull = await qrPull(qrLogin.jar, qrLogin.pageUrl);
    const command = String(pull.command || "");
    if (command === "showQRCode") {
      const link = String(pull.link || "");
      if (link && link !== qrLogin.link) {
        qrLogin.link = link;
        qrLogin.qr = await qrDataUrl(link);
      }
      authState = { status: "authenticating", message: "\u041E\u0436\u0438\u0434\u0430\u0435\u0442\u0441\u044F \u0441\u043A\u0430\u043D\u0438\u0440\u043E\u0432\u0430\u043D\u0438\u0435 QR-\u043A\u043E\u0434\u0430." };
      return res.json({
        status: "waiting",
        link: qrLogin.link,
        qr: qrLogin.qr || (qrLogin.link ? await qrDataUrl(qrLogin.link) : ""),
        message: "\u041E\u0442\u0441\u043A\u0430\u043D\u0438\u0440\u0443\u0439 QR \u0432 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0438 \u041C\u042D\u0428 \u0438\u043B\u0438 \u043E\u0442\u043A\u0440\u043E\u0439 \u0441\u0441\u044B\u043B\u043A\u0443 \u043D\u0430 \u0442\u0435\u043B\u0435\u0444\u043E\u043D\u0435."
      });
    }
    if (command === "askForConfirm") {
      authState = { status: "authenticating", message: "\u041A\u043E\u0434 \u043E\u0442\u0441\u043A\u0430\u043D\u0438\u0440\u043E\u0432\u0430\u043D. \u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438 \u0432\u0445\u043E\u0434 \u0432 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0438 \u041C\u042D\u0428." };
      return res.json({ status: "confirm", message: "\u041A\u043E\u0434 \u043E\u0442\u0441\u043A\u0430\u043D\u0438\u0440\u043E\u0432\u0430\u043D. \u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438 \u0432\u0445\u043E\u0434 \u0432 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0438 \u041C\u042D\u0428." });
    }
    if (command === "needRefresh") {
      await qrRefreshCode(qrLogin.jar, qrLogin.pageUrl).catch(() => null);
      return res.json({ status: "waiting", message: "\u041E\u0431\u043D\u043E\u0432\u043B\u044F\u044E QR-\u043A\u043E\u0434\u2026" });
    }
    if (command === "needComplete") {
      qrLogin.completing = true;
      const result = await qrComplete(qrLogin.jar, qrLogin.pageUrl, qrLogin);
      return answerQrResult(res, result);
    }
    const hint = pull.inquire || pull.error || command || "\u043D\u0435\u0438\u0437\u0432\u0435\u0441\u0442\u043D\u044B\u0439 \u043E\u0442\u0432\u0435\u0442";
    authState = { status: "authenticating", message: "\u041E\u0436\u0438\u0434\u0430\u0435\u0442\u0441\u044F \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0438\u0435 \u0432\u0445\u043E\u0434\u0430." };
    return res.json({ status: "waiting", message: `\u041E\u0436\u0438\u0434\u0430\u044E \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0438\u0435\u2026 (${String(hint).slice(0, 80)})` });
  } catch (error) {
    if (qrLogin) qrLogin.completing = false;
    authState = { status: "error", message: safeError(error.message) };
    return res.status(503).json({ error: authState.message });
  }
});
app.post("/api/auth/qr/email", async (req, res) => {
  if (!qrLogin || !qrLogin.emailHtml) {
    return res.status(400).json({ error: "\u041C\u042D\u0428 \u043D\u0435 \u0437\u0430\u043F\u0440\u0430\u0448\u0438\u0432\u0430\u043B \u043A\u043E\u0434 \u0438\u0437 \u043F\u0438\u0441\u044C\u043C\u0430. \u041D\u0430\u0447\u043D\u0438 \u0432\u0445\u043E\u0434 \u0437\u0430\u043D\u043E\u0432\u043E." });
  }
  const code = String(req.body && req.body.code || "").trim();
  if (!code) return res.status(400).json({ error: "\u0412\u0432\u0435\u0434\u0438 \u043A\u043E\u0434 \u0438\u0437 \u043F\u0438\u0441\u044C\u043C\u0430 \u041C\u042D\u0428." });
  try {
    qrLogin.completing = true;
    const result = await qrSubmitEmail(qrLogin.jar, qrLogin, code);
    return answerQrResult(res, result);
  } catch (error) {
    if (qrLogin) qrLogin.completing = false;
    authState = { status: "error", message: safeError(error.message) };
    return res.status(400).json({ error: authState.message });
  }
});
app.post("/api/auth/qr/cancel", (req, res) => {
  qrLogin = null;
  if (authState.status === "authenticating") {
    authState = { status: "disconnected", message: "QR-\u0432\u0445\u043E\u0434 \u043E\u0442\u043C\u0435\u043D\u0451\u043D." };
  }
  res.json(publicState());
});
async function completeLogin(code, state) {
  if (!pending || Date.now() - pending.createdAt > 10 * 60 * 1e3 || state !== pending.state || !code) {
    throw new Error("\u041D\u0435\u0432\u0435\u0440\u043D\u044B\u0439 \u0438\u043B\u0438 \u0443\u0441\u0442\u0430\u0440\u0435\u0432\u0448\u0438\u0439 OAuth callback. \u041D\u0430\u0447\u043D\u0438 \u0432\u0445\u043E\u0434 \u0437\u0430\u043D\u043E\u0432\u043E.");
  }
  const current = pending;
  pending = null;
  try {
    const mos = await exchangeCodeForMosToken(
      code,
      current.verifier,
      current.clientId,
      current.clientSecret,
      current.redirectUri
    );
    session.mosAccessToken = mos.accessToken;
    session.mosRefreshToken = mos.refreshToken;
    session.mosExpiresAt = Date.now() + mos.expiresIn * 1e3;
    const mesh = await exchangeMosForMesh(mos.accessToken);
    session.meshToken = mesh.token;
    session.meshRefreshToken = mesh.refresh;
    if (mesh.profileId) session.profileId = mesh.profileId;
    await loadProfile();
    await loadAllData(true).catch(() => null);
    authState = { status: "connected", message: "\u0410\u043A\u043A\u0430\u0443\u043D\u0442 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0451\u043D \u0447\u0435\u0440\u0435\u0437 \u043E\u0444\u0438\u0446\u0438\u0430\u043B\u044C\u043D\u044B\u0439 OAuth mos.ru." };
    persistSession();
    return publicState();
  } catch (error) {
    session = {
      meshToken: null,
      meshRefreshToken: null,
      mosAccessToken: null,
      mosRefreshToken: null,
      mosExpiresAt: 0,
      profileId: 0,
      studentId: 0,
      personId: 0,
      contingentGuid: "",
      classUnitId: 0,
      classUid: "",
      profile: null,
      children: [],
      updatedAt: 0
    };
    persistSession();
    throw error;
  }
}
app.get("/oauth/callback", async (req, res) => {
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const oauthError = typeof req.query.error === "string" ? req.query.error : "";
  const fail = (message) => {
    authState = { status: "error", message: safeError(message) };
    res.status(400).type("html").send(callbackPage(false, authState.message));
  };
  if (oauthError) return fail(oauthError);
  try {
    await completeLogin(code, state);
    res.type("html").send(callbackPage(true, "\u0413\u043E\u0442\u043E\u0432\u043E. \u0410\u043A\u043A\u0430\u0443\u043D\u0442 \u041C\u042D\u0428 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0451\u043D."));
  } catch (error) {
    fail(error.message);
  }
});
app.post("/api/auth/complete", async (req, res) => {
  const raw = String(req.body && (req.body.url || req.body.callbackUrl) || "").trim();
  if (!raw) return res.status(400).json({ error: "\u0412\u0441\u0442\u0430\u0432\u044C \u0441\u0441\u044B\u043B\u043A\u0443, \u043D\u0430 \u043A\u043E\u0442\u043E\u0440\u0443\u044E \u043F\u0435\u0440\u0435\u043D\u0430\u043F\u0440\u0430\u0432\u0438\u043B mos.ru (dnevnik-mes://...)." });
  let code = "";
  let state = "";
  let oauthError = "";
  try {
    const parsed = new URL(raw);
    code = parsed.searchParams.get("code") || "";
    state = parsed.searchParams.get("state") || "";
    oauthError = parsed.searchParams.get("error") || "";
  } catch {
    const parsed = new URL("dnevnik-mes://oauth2redirect?" + raw.replace(/^.*\?/, ""));
    code = parsed.searchParams.get("code") || "";
    state = parsed.searchParams.get("state") || "";
    oauthError = parsed.searchParams.get("error") || "";
  }
  if (oauthError) {
    authState = { status: "error", message: safeError(oauthError) };
    return res.status(400).json({ error: authState.message });
  }
  if (!code) return res.status(400).json({ error: "\u0412 \u0441\u0441\u044B\u043B\u043A\u0435 \u043D\u0435\u0442 \u043F\u0430\u0440\u0430\u043C\u0435\u0442\u0440\u0430 code. \u0421\u043A\u043E\u043F\u0438\u0440\u0443\u0439 \u0430\u0434\u0440\u0435\u0441 \u043F\u043E\u0441\u043B\u0435 \u0432\u0445\u043E\u0434\u0430 \u0446\u0435\u043B\u0438\u043A\u043E\u043C." });
  try {
    const state_ = await completeLogin(code, state);
    res.json(state_);
  } catch (error) {
    authState = { status: "error", message: safeError(error.message) };
    res.status(400).json({ error: authState.message });
  }
});
app.post("/api/auth/token", async (req, res) => {
  const token = rawToken(req.body && req.body.token);
  if (!token || !isJwt(token)) {
    return res.status(400).json({ error: "\u0412\u0441\u0442\u0430\u0432\u044C JWT \u0442\u043E\u043A\u0435\u043D \u041C\u042D\u0428 (\u043E\u0431\u044B\u0447\u043D\u043E \u043D\u0430\u0447\u0438\u043D\u0430\u0435\u0442\u0441\u044F \u0441 eyJ...)." });
  }
  try {
    session.meshToken = token;
    session.meshRefreshToken = null;
    session.profileId = Number(req.body.profileId) || 0;
    session.studentId = 0;
    session.personId = 0;
    session.contingentGuid = "";
    session.classUnitId = 0;
    session.classUid = "";
    session.profile = null;
    await loadProfile();
    await loadAllData(true).catch(() => null);
    authState = { status: "connected", message: "\u0422\u043E\u043A\u0435\u043D \u041C\u042D\u0428 \u043F\u0440\u0438\u043D\u044F\u0442. \u0414\u0430\u043D\u043D\u044B\u0435 \u0437\u0430\u0433\u0440\u0443\u0436\u0435\u043D\u044B." };
    persistSession();
    res.json(publicState());
  } catch (error) {
    session.meshToken = null;
    session.profile = null;
    persistSession();
    authState = { status: "error", message: safeError(error.message) };
    res.status(401).json({ error: authState.message });
  }
});
app.post("/api/auth/logout", (req, res) => {
  session = {
    meshToken: null,
    meshRefreshToken: null,
    mosAccessToken: null,
    mosRefreshToken: null,
    mosExpiresAt: 0,
    profileId: 0,
    studentId: 0,
    personId: 0,
    contingentGuid: "",
    classUnitId: 0,
    classUid: "",
    profile: null,
    children: [],
    updatedAt: 0
  };
  dataCache = null;
  dataCacheAt = 0;
  pending = null;
  qrLogin = null;
  personNameCache.clear();
  ratingCache.clear();
  giftCache.data = null;
  giftCache.at = 0;
  dailyGiftClaimedOn = "";
  portfolioCache.data = null;
  portfolioCache.at = 0;
  cdzSessionCache.cookies = null;
  cdzSessionCache.auth = null;
  cdzSessionCache.at = 0;
  persistSession();
  authState = { status: "disconnected", message: "\u0421\u0435\u0441\u0441\u0438\u044F \u0443\u0434\u0430\u043B\u0435\u043D\u0430." };
  res.json(publicState());
});
app.get("/api/data", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0432\u043E\u0439\u0434\u0438 \u0447\u0435\u0440\u0435\u0437 mos.ru." });
  const force = req.query.force === "1" || req.query.force === "true";
  if (!force && dataCache && Date.now() - dataCacheAt < DATA_TTL_MS) {
    return res.json(dataCache);
  }
  try {
    const data = await loadAllData(force);
    authState = { status: "connected", message: "\u0414\u0430\u043D\u043D\u044B\u0435 \u041C\u042D\u0428 \u0437\u0430\u0433\u0440\u0443\u0436\u0435\u043D\u044B." };
    res.json(data);
  } catch (error) {
    if (error.status === 401 || /401|токен/i.test(error.message)) {
      authState = { status: "error", message: "\u0421\u0435\u0441\u0441\u0438\u044F \u041C\u042D\u0428 \u0438\u0441\u0442\u0435\u043A\u043B\u0430. \u0412\u043E\u0439\u0434\u0438 \u0437\u0430\u043D\u043E\u0432\u043E." };
      return res.status(401).json({ error: authState.message });
    }
    res.status(502).json({ error: safeError(error.message) });
  }
});
app.get("/api/rating", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  if (!session.contingentGuid || !session.classUnitId) {
    return res.json({ items: [], me: null, date: todayIso(), available: false });
  }
  const date = String(req.query.date || todayIso());
  const subjectId = req.query.subjectId ? Number(req.query.subjectId) : null;
  const cacheKey = `${date}|${subjectId || ""}`;
  const force = req.query.force === "1" || req.query.force === "true";
  try {
    const cached = ratingCache.get(cacheKey);
    if (!force && cached && Date.now() - cached.at < 2 * 60 * 1e3) {
      const payload2 = decorateRating(cached.payload);
      resolveNamesInBackground(payload2.items);
      return res.json(payload2);
    }
    const response = await meshRequest("/api/ej/rating/v1/rank/class", {
      query: {
        personId: session.contingentGuid,
        classUnitId: session.classUnitId,
        date,
        subjectId: subjectId || ""
      }
    });
    if (!response.ok) throw new Error(`\u0420\u0435\u0439\u0442\u0438\u043D\u0433 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D (HTTP ${response.status}).`);
    const items = (Array.isArray(response.data) ? response.data : []).map((item) => {
      var _a2, _b2, _c, _d, _e, _f;
      return {
        personId: item.personId || "",
        place: ((_a2 = item.rank) == null ? void 0 : _a2.rankPlace) || 0,
        averageMark: Number(((_b2 = item.rank) == null ? void 0 : _b2.averageMarkFive) || 0),
        status: ((_c = item.rank) == null ? void 0 : _c.rankStatus) || "stable",
        place30: ((_d = item.rank) == null ? void 0 : _d.rankPlace30) || 0,
        averageMark30: Number(((_e = item.rank) == null ? void 0 : _e.averageMarkFive30) || 0),
        isMe: String(item.personId || "").toLowerCase() === String(session.contingentGuid || "").toLowerCase(),
        imageId: (_f = item.imageId) != null ? _f : null,
        name: ""
      };
    }).sort((a, b) => (a.place || 999999) - (b.place || 999999));
    const values = items.map((item) => item.averageMark).filter((value) => value > 0);
    const classAverage = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
    const payload = { date, subjectId, items, classAverage, available: true };
    ratingCache.set(cacheKey, { payload, at: Date.now() });
    const decorated = decorateRating(payload);
    resolveNamesInBackground(decorated.items);
    res.json(decorated);
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});
function decorateRating(payload) {
  var _a2;
  if (!payload) return payload;
  const items = (payload.items || []).map((item, index) => {
    var _a3;
    let name = item.name;
    if (item.isMe) name = ((_a3 = session.profile) == null ? void 0 : _a3.full_name) || "\u0412\u044B";
    if (!name && item.personId) name = cachedPersonName(item.personId);
    return {
      ...item,
      displayPlace: item.place || index + 1,
      name: name || ""
    };
  });
  const me = items.find((item) => item.isMe) || null;
  const values = items.map((item) => item.averageMark).filter((value) => value > 0);
  const classAverage = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : (_a2 = payload.classAverage) != null ? _a2 : null;
  return {
    ...payload,
    items,
    me: me ? { ...me, place: items.findIndex((item) => item.isMe) + 1 } : null,
    classAverage,
    namesPending: items.some((item) => !item.isMe && !item.name)
  };
}
app.get("/api/portfolio", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  try {
    res.json(await loadPortfolio(req.query.force === "1"));
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});
app.get("/api/gifts", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  try {
    res.json(await loadGifts(req.query.force === "1"));
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});
app.post("/api/gifts/claim", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  try {
    const response = await meshRequest("/api/gamification/v1/rewards/system_gift", {
      method: "POST",
      body: {}
    });
    if (!response.ok) {
      if ([400, 403, 409].includes(response.status)) {
        dailyGiftClaimedOn = dateKeyNow();
        giftCache.data = null;
        giftCache.at = 0;
        return res.json({
          ok: false,
          message: "\u0415\u0436\u0435\u0434\u043D\u0435\u0432\u043D\u044B\u0439 \u043F\u043E\u0434\u0430\u0440\u043E\u043A \u0443\u0436\u0435 \u043F\u043E\u043B\u0443\u0447\u0435\u043D \u0441\u0435\u0433\u043E\u0434\u043D\u044F. \u0412\u043E\u0437\u0432\u0440\u0430\u0449\u0430\u0439\u0441\u044F \u0437\u0430\u0432\u0442\u0440\u0430!",
          gifts: await loadGifts(true).catch(() => null)
        });
      }
      return res.status(response.status || 502).json({
        error: "\u041C\u042D\u0428 \u043D\u0435 \u0432\u044B\u0434\u0430\u043B \u0435\u0436\u0435\u0434\u043D\u0435\u0432\u043D\u044B\u0439 \u043F\u043E\u0434\u0430\u0440\u043E\u043A. \u041F\u043E\u043F\u0440\u043E\u0431\u0443\u0439 \u043F\u043E\u0437\u0436\u0435."
      });
    }
    dailyGiftClaimedOn = dateKeyNow();
    giftCache.data = null;
    giftCache.at = 0;
    dataCache = null;
    dataCacheAt = 0;
    res.json({
      ok: true,
      message: "\u0415\u0436\u0435\u0434\u043D\u0435\u0432\u043D\u044B\u0439 \u043F\u043E\u0434\u0430\u0440\u043E\u043A \u043F\u043E\u043B\u0443\u0447\u0435\u043D: +150 \u0437\u0432\u0451\u0437\u0434.",
      gifts: await loadGifts(true)
    });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});
app.post("/api/gifts/send", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const rewardId = String(body.rewardId || "").trim();
  const recipientGamificationId = String(body.recipientGamificationId || "").trim();
  let recipientId = Number(body.recipientProfileId || 0);
  const comment = String(body.comment || "").slice(0, 300);
  const anonymous = body.anonymous === true;
  if (!rewardId) return res.status(400).json({ error: "\u041D\u0435 \u0432\u044B\u0431\u0440\u0430\u043D \u043F\u043E\u0434\u0430\u0440\u043E\u043A." });
  try {
    const profile = await loadGamification();
    if (!profile) return res.status(503).json({ error: "\u0413\u0435\u0439\u043C\u0438\u0444\u0438\u043A\u0430\u0446\u0438\u044F \u041C\u042D\u0428 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430." });
    const senderId = profile.gamificationId || String(profile.id || session.profileId || "");
    let recipientName = "";
    if (!recipientId) {
      if (!recipientGamificationId) {
        return res.status(400).json({ error: "\u0412\u044B\u0431\u0435\u0440\u0438, \u043A\u043E\u043C\u0443 \u043F\u043E\u0434\u0430\u0440\u0438\u0442\u044C \u043F\u043E\u0434\u0430\u0440\u043E\u043A." });
      }
      const person = await meshRequest("/api/gamification/v1/persons", {
        query: { gamificationId: recipientGamificationId.toUpperCase() }
      });
      if (!person.ok || !person.data) {
        return res.status(404).json({ error: "\u0423\u0447\u0435\u043D\u0438\u043A \u0441 \u0442\u0430\u043A\u0438\u043C ID \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D." });
      }
      recipientId = Number(person.data.id || 0);
      recipientName = fullPersonName(person.data);
      if (person.data.isReceiveRewardsAllowed === false) {
        return res.status(403).json({ error: "\u042D\u0442\u043E\u0442 \u0443\u0447\u0435\u043D\u0438\u043A \u043E\u0433\u0440\u0430\u043D\u0438\u0447\u0438\u043B \u043F\u043E\u043B\u0443\u0447\u0435\u043D\u0438\u0435 \u043F\u043E\u0434\u0430\u0440\u043A\u043E\u0432 \u0432 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0430\u0445." });
      }
    }
    if (!recipientId) return res.status(400).json({ error: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u043F\u0440\u0435\u0434\u0435\u043B\u0438\u0442\u044C \u043F\u043E\u043B\u0443\u0447\u0430\u0442\u0435\u043B\u044F." });
    const response = await meshRequest(
      `/api/gamification/v1/profiles/${encodeURIComponent(senderId)}/rewards/${encodeURIComponent(rewardId)}`,
      {
        method: "POST",
        body: {
          comment,
          recipientProfileIds: [recipientId],
          sendingMode: anonymous ? "PRIVATE" : "PUBLIC"
        },
        timeout: 15e3
      }
    );
    if (!response.ok) {
      return res.status(response.status || 502).json({
        error: response.status === 402 ? "\u041D\u0435\u0434\u043E\u0441\u0442\u0430\u0442\u043E\u0447\u043D\u043E \u0437\u0432\u0451\u0437\u0434 \u043D\u0430 \u0431\u0430\u043B\u0430\u043D\u0441\u0435." : "\u041C\u042D\u0428 \u043D\u0435 \u043F\u0440\u0438\u043D\u044F\u043B \u043F\u043E\u0434\u0430\u0440\u043E\u043A. \u041F\u043E\u043F\u0440\u043E\u0431\u0443\u0439 \u0435\u0449\u0451 \u0440\u0430\u0437."
      });
    }
    giftCache.data = null;
    giftCache.at = 0;
    dataCache = null;
    dataCacheAt = 0;
    res.json({
      ok: true,
      message: `\u041F\u043E\u0434\u0430\u0440\u043E\u043A \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D${recipientName ? ` \u0434\u043B\u044F ${recipientName}` : ""}.`,
      gifts: await loadGifts(true)
    });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});
app.post("/api/gifts/works/:id/claim", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  const workId = String(req.params.id || "").trim();
  if (!workId) return res.status(400).json({ error: "\u041D\u0435 \u0432\u044B\u0431\u0440\u0430\u043D\u043E \u0437\u0430\u0434\u0430\u043D\u0438\u0435." });
  try {
    const profile = await loadGamification();
    if (!profile) return res.status(503).json({ error: "\u0413\u0435\u0439\u043C\u0438\u0444\u0438\u043A\u0430\u0446\u0438\u044F \u041C\u042D\u0428 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430." });
    const gifts = await loadGifts(true).catch(() => null);
    const work = ((gifts == null ? void 0 : gifts.works) || []).find((item) => String(item.id) === workId);
    if (!work) {
      return res.status(404).json({ error: "\u0417\u0430\u0434\u0430\u043D\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E \u0432 \u0441\u043F\u0438\u0441\u043A\u0435 \u041C\u042D\u0428. \u041E\u0431\u043D\u043E\u0432\u0438 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0443." });
    }
    if (work.status === "completed") {
      return res.status(409).json({ error: "\u0417\u0432\u0451\u0437\u0434\u044B \u0437\u0430 \u044D\u0442\u043E \u0437\u0430\u0434\u0430\u043D\u0438\u0435 \u0443\u0436\u0435 \u043F\u043E\u043B\u0443\u0447\u0435\u043D\u044B." });
    }
    if (!work.canClaim || work.status !== "pending") {
      return res.status(409).json({
        error: "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0440\u0435\u0448\u0438 \u0437\u0430\u0434\u0430\u043D\u0438\u0435. \u0417\u0432\u0451\u0437\u0434\u044B \u043D\u0430\u0447\u0438\u0441\u043B\u044F\u044E\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E \u043F\u043E\u0441\u043B\u0435 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u0438\u044F \u2014 \u043E\u0442\u043A\u0440\u043E\u0439 \u0437\u0430\u0434\u0430\u043D\u0438\u0435 \u043A\u043D\u043E\u043F\u043A\u043E\u0439 \xAB\u0420\u0435\u0448\u0438\u0442\u044C\xBB."
      });
    }
    const gamificationId = profile.gamificationId || String(profile.id || session.profileId || "");
    const response = await meshRequest(
      `/api/gamification/v1/profiles/${encodeURIComponent(gamificationId)}/works/${encodeURIComponent(workId)}/points`,
      { method: "PATCH", timeout: 15e3 }
    );
    if (!response.ok) {
      return res.status(response.status || 502).json({ error: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043D\u0430\u0447\u0438\u0441\u043B\u0438\u0442\u044C \u0437\u0432\u0451\u0437\u0434\u044B \u0437\u0430 \u0437\u0430\u0434\u0430\u043D\u0438\u0435." });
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
app.get("/api/gifts/works/:id/launch", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  const workId = String(req.params.id || "").trim();
  if (!workId) return res.status(400).json({ error: "\u041D\u0435 \u0432\u044B\u0431\u0440\u0430\u043D\u043E \u0437\u0430\u0434\u0430\u043D\u0438\u0435." });
  try {
    const work = await loadGiftWork(workId);
    if (!work) return res.status(404).json({ error: "\u0417\u0430\u0434\u0430\u043D\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E \u0432 \u0441\u043F\u0438\u0441\u043A\u0435 \u041C\u042D\u0428." });
    if (work.status === "completed") {
      return res.status(409).json({ error: "\u042D\u0442\u043E \u0437\u0430\u0434\u0430\u043D\u0438\u0435 \u0443\u0436\u0435 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u043E." });
    }
    if (!work.materialId) {
      return res.status(409).json({ error: "\u0423 \u0437\u0430\u0434\u0430\u043D\u0438\u044F \u043D\u0435\u0442 \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u0430 \u0434\u043B\u044F \u0437\u0430\u043F\u0443\u0441\u043A\u0430. \u041E\u0442\u043A\u0440\u043E\u0439 \u0435\u0433\u043E \u0432 \u041C\u042D\u0428." });
    }
    const absolute = await resolveWorkLaunchUrl(work);
    res.json({ ok: true, url: absolute, work: { id: work.id, name: work.name } });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});
app.get("/api/version", (req, res) => {
  let version = "2.0.0";
  try {
    version = require("./package.json").version || version;
  } catch {
  }
  res.json({ version });
});
app.post("/api/cdz/start", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  try {
    const target = await resolveCdzLaunch(req.body || {});
    const pageUrl = cdzDerivePageUrl(target.url);
    const challenge = cdzChallengeOf(pageUrl) || cdzChallengeOf(target.url);
    if (!challenge) throw new Error("\u0412 \u0441\u0441\u044B\u043B\u043A\u0435 \u0437\u0430\u043F\u0443\u0441\u043A\u0430 \u043D\u0435\u0442 \u0437\u0430\u0434\u0430\u043D\u0438\u044F \u0426\u0414\u0417.");
    const attempt = await cdzWithRetry(target.url, async ({ jar, auth }) => {
      try {
        return await cdzApiPost(
          `/webtests/exam/rest/secure/challenge/${challenge}/start-attempt`,
          cdzStartAttemptPayload(challenge, pageUrl),
          jar,
          auth,
          pageUrl
        );
      } catch (error) {
        if ((error == null ? void 0 : error.status) !== 422 && (error == null ? void 0 : error.status) !== 500) throw error;
        return cdzApiPost(
          `/webtests/exam/rest/secure/challenge/${challenge}/start-attempt`,
          {},
          jar,
          auth,
          pageUrl
        );
      }
    });
    const attemptId = cdzAttemptId(attempt);
    const tasks = cdzSolveTasks(attempt);
    if (!attemptId || !tasks.length) throw new Error("\u0412 \u0437\u0430\u0434\u0430\u043D\u0438\u0438 \u0426\u0414\u0417 \u043D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043D\u0430\u0439\u0442\u0438 \u0432\u043E\u043F\u0440\u043E\u0441\u044B.");
    res.json({
      ok: true,
      title: target.title || "\u0426\u0414\u0417",
      challenge,
      attemptId,
      pageUrl,
      tasks: tasks.map(cdzCleanSolveTask),
      startedAt: (attempt == null ? void 0 : attempt.challenge_attempt_started_at) || (attempt == null ? void 0 : attempt.started_at) || ""
    });
  } catch (error) {
    const message = safeError(error.message);
    res.status(error.status === 401 ? 401 : 502).json({
      error: /cookie|сесси/i.test(message) ? "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0442\u043A\u0440\u044B\u0442\u044C \u0426\u0414\u0417: \u043D\u0443\u0436\u043D\u0430 \u0441\u0432\u0435\u0436\u0430\u044F cookie-\u0441\u0435\u0441\u0441\u0438\u044F \u041C\u042D\u0428. \u0412\u043E\u0439\u0434\u0438 \u0447\u0435\u0440\u0435\u0437 QR-\u043A\u043E\u0434 \u0438 \u043F\u043E\u043F\u0440\u043E\u0431\u0443\u0439 \u0435\u0449\u0451 \u0440\u0430\u0437." : message
    });
  }
});
app.post("/api/cdz/answer", async (req, res) => {
  var _a2, _b2, _c, _d, _e;
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  try {
    const challenge = String(((_a2 = req.body) == null ? void 0 : _a2.challenge) || "").trim();
    const attemptId = Number(((_b2 = req.body) == null ? void 0 : _b2.attemptId) || 0);
    const taskId = Number(((_c = req.body) == null ? void 0 : _c.taskId) || 0);
    const answer = (_d = req.body) == null ? void 0 : _d.answer;
    const pageUrl = String(((_e = req.body) == null ? void 0 : _e.pageUrl) || `${CDZ_BASE}/exam/challenge/${challenge}`);
    if (!challenge || !attemptId || !taskId || !answer || typeof answer !== "object") {
      return res.status(400).json({ error: "\u041D\u0435\u043F\u043E\u043B\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435 \u043E\u0442\u0432\u0435\u0442\u0430." });
    }
    const payload = JSON.stringify({
      challenge_task_id: taskId,
      challenge_attempt_id: attemptId,
      answer
    });
    await cdzWithRetry(pageUrl, async ({ jar, auth }) => {
      const boundary = `----meshplus${crypto.randomBytes(8).toString("hex")}`;
      const multipart = Buffer.concat([
        Buffer.from(`--${boundary}\r
Content-Disposition: form-data; name="request"; filename="blob"\r
Content-Type: application/json\r
\r
`, "utf8"),
        Buffer.from(payload, "utf8"),
        Buffer.from(`\r
--${boundary}--\r
`, "utf8")
      ]);
      await cdzApiMultipart("/webtests/exam/rest/secure/challenge/task/answer", multipart, `multipart/form-data; boundary=${boundary}`, jar, auth, pageUrl);
    });
    res.json({ ok: true });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});
app.post("/api/cdz/finish", async (req, res) => {
  var _a2, _b2, _c;
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  try {
    const challenge = String(((_a2 = req.body) == null ? void 0 : _a2.challenge) || "").trim();
    const attemptId = Number(((_b2 = req.body) == null ? void 0 : _b2.attemptId) || 0);
    const pageUrl = String(((_c = req.body) == null ? void 0 : _c.pageUrl) || `${CDZ_BASE}/exam/challenge/${challenge}`);
    if (!challenge || !attemptId) return res.status(400).json({ error: "\u041D\u0435\u043F\u043E\u043B\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435 \u043F\u043E\u043F\u044B\u0442\u043A\u0438." });
    const result = await cdzWithRetry(pageUrl, async ({ jar, auth }) => {
      await cdzApiPost(
        `/webtests/exam/rest/secure/challenge/${challenge}/complete_attempt`,
        { challenge_id: Number(challenge) || 0 },
        jar,
        auth,
        pageUrl
      );
      try {
        return await cdzApiGet(`/webtests/exam/rest/secure/challenge/${challenge}/attempt/${attemptId}/result`, jar, auth, pageUrl);
      } catch {
        return null;
      }
    });
    res.json({ ok: true, result });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});
app.get("/api/cdz/image", async (req, res) => {
  if (!session.meshToken) return res.status(401).end();
  const raw = String(req.query.url || "");
  let target;
  try {
    target = new URL(raw);
  } catch {
    return res.status(400).end();
  }
  if (target.protocol !== "https:" || !/(^|\.)mos\.ru$/i.test(target.hostname)) return res.status(400).end();
  try {
    const { jar, auth } = await cdzEnsureSession(target.toString());
    const headers = cdzApiHeaders(auth, jar, `${CDZ_BASE}/exam/`, null);
    delete headers.Accept;
    delete headers["X-Mes-Subsystem"];
    delete headers["User-Id"];
    delete headers["Profile-Id"];
    delete headers.Authorization;
    const response = await fetchWithTimeout(target.toString(), { headers });
    if (!response.ok) return res.status(response.status || 502).end();
    const buffer = Buffer.from(await response.arrayBuffer());
    res.setHeader("Content-Type", response.headers.get("content-type") || "application/octet-stream");
    res.setHeader("Cache-Control", "private, max-age=300");
    res.send(buffer);
  } catch {
    res.status(502).end();
  }
});
app.post("/api/cdz/export/:id", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  const workId = String(req.params.id || "").trim();
  if (!workId) return res.status(400).json({ error: "\u041D\u0435 \u0432\u044B\u0431\u0440\u0430\u043D\u043E \u0437\u0430\u0434\u0430\u043D\u0438\u0435." });
  try {
    const work = await loadGiftWork(workId);
    if (!work) return res.status(404).json({ error: "\u0417\u0430\u0434\u0430\u043D\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E \u0432 \u0441\u043F\u0438\u0441\u043A\u0435 \u041C\u042D\u0428." });
    if (!work.materialId) {
      return res.status(409).json({ error: "\u0423 \u0437\u0430\u0434\u0430\u043D\u0438\u044F \u043D\u0435\u0442 \u0426\u0414\u0417-\u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u0430." });
    }
    const startUrl = await resolveWorkLaunchUrl(work);
    const payload = await collectCdzExport(startUrl, work.name || "\u0426\u0414\u0417");
    res.json(payload);
  } catch (error) {
    const message = safeError(error.message);
    res.status(error.status === 401 ? 401 : 502).json({
      error: /cookie|сесси/i.test(message) ? "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0442\u043A\u0440\u044B\u0442\u044C \u0426\u0414\u0417: \u043D\u0443\u0436\u043D\u0430 \u0441\u0432\u0435\u0436\u0430\u044F cookie-\u0441\u0435\u0441\u0441\u0438\u044F \u041C\u042D\u0428. \u0412\u043E\u0439\u0434\u0438 \u0447\u0435\u0440\u0435\u0437 QR-\u043A\u043E\u0434 \u0438 \u043F\u043E\u043F\u0440\u043E\u0431\u0443\u0439 \u0435\u0449\u0451 \u0440\u0430\u0437." : message
    });
  }
});
app.get("/api/homework/:id/launch", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  const id = String(req.params.id || "").trim();
  const materialId = String(req.query.material || req.query.material_id || "").trim();
  if (!id) return res.status(400).json({ error: "\u041D\u0435 \u0432\u044B\u0431\u0440\u0430\u043D\u043E \u0437\u0430\u0434\u0430\u043D\u0438\u0435." });
  try {
    const item = await loadHomeworkItem(id);
    if (!item) return res.status(404).json({ error: "\u0414\u043E\u043C\u0430\u0448\u043D\u0435\u0435 \u0437\u0430\u0434\u0430\u043D\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E." });
    const launch = await resolveHomeworkLaunch(item, materialId);
    res.json({
      ok: true,
      url: launch.url,
      test: launch.test,
      tests: launch.tests,
      homework: { id: item.id, name: item.subject_name }
    });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});
app.post("/api/homework/:id/cdz", async (req, res) => {
  var _a2, _b2, _c, _d, _e, _f;
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  const id = String(req.params.id || "").trim();
  if (!id) return res.status(400).json({ error: "\u041D\u0435 \u0432\u044B\u0431\u0440\u0430\u043D\u043E \u0437\u0430\u0434\u0430\u043D\u0438\u0435." });
  try {
    const item = await loadHomeworkItem(id);
    if (!item) return res.status(404).json({ error: "\u0414\u043E\u043C\u0430\u0448\u043D\u0435\u0435 \u0437\u0430\u0434\u0430\u043D\u0438\u0435 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E." });
    const materialId = String(((_a2 = req.body) == null ? void 0 : _a2.material_id) || ((_b2 = req.body) == null ? void 0 : _b2.materialId) || "").trim() || ((_d = (_c = item.digital_materials) == null ? void 0 : _c[0]) == null ? void 0 : _d.material_id) || ((_f = (_e = item.materials) == null ? void 0 : _e[0]) == null ? void 0 : _f.material_id) || "";
    const launch = await resolveHomeworkLaunch(item, materialId);
    const title = `${launch.test.title || item.subject_name || "\u0426\u0414\u0417"}${item.subject_name ? ` \xB7 ${item.subject_name}` : ""}`;
    const payload = await collectCdzExport(launch.url, title);
    res.json({ ...payload, test: launch.test, tests: launch.tests });
  } catch (error) {
    const message = safeError(error.message);
    res.status(error.status === 401 ? 401 : 502).json({
      error: /cookie|сесси/i.test(message) ? "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0442\u043A\u0440\u044B\u0442\u044C \u0426\u0414\u0417: \u043D\u0443\u0436\u043D\u0430 \u0441\u0432\u0435\u0436\u0430\u044F cookie-\u0441\u0435\u0441\u0441\u0438\u044F \u041C\u042D\u0428. \u0412\u043E\u0439\u0434\u0438 \u0447\u0435\u0440\u0435\u0437 QR-\u043A\u043E\u0434 \u0438 \u043F\u043E\u043F\u0440\u043E\u0431\u0443\u0439 \u0435\u0449\u0451 \u0440\u0430\u0437." : message
    });
  }
});
app.get("/api/card", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  try {
    const response = await meshRequest("/api/family/mobile/v1/student-card", {
      query: { student_id: session.studentId },
      subsystem: "familypom"
    });
    if (!response.ok) throw new Error(`\u041A\u0430\u0440\u0442\u0430 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430 (HTTP ${response.status}).`);
    res.json({ card: response.data, available: true });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});
app.post("/api/card/qr", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  try {
    const response = await meshRequest("/api/family/mobile/v1/student-card/qr", {
      method: "POST",
      query: { student_id: session.studentId },
      subsystem: "familypom",
      body: {}
    });
    if (!response.ok) throw new Error(`QR \u043A\u0430\u0440\u0442\u044B \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D (HTTP ${response.status}).`);
    res.json({ qr: response.data });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});
app.get("/api/meals", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  try {
    const meals = await loadMeals(req.query.force === "1");
    res.json(meals);
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});
app.get("/api/moskvenok", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  try {
    res.json(await loadMoskvenok(req.query.force === "1"));
  } catch (error) {
    res.json({ available: false, error: safeError(error.message) });
  }
});
app.post("/api/moskvenok/enable", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  try {
    const sessionInfo = await obtainMoskvenokSession(true);
    const settingsResponse = await moskvenokApiRequest(sessionInfo, "/api/v3/edm/mp/settings/docs");
    if (settingsResponse.status === 401 || settingsResponse.status === 403) {
      moskvenokQrCache.data = null;
      return res.status(409).json({ error: "\u0421\u0435\u0441\u0441\u0438\u044F \u043A\u0430\u0440\u0442\u044B \u0438\u0441\u0442\u0435\u043A\u043B\u0430. \u041F\u0435\u0440\u0435\u0437\u0430\u0439\u0434\u0438 \u0432 MESH+ \u043F\u043E QR-\u043A\u043E\u0434\u0443 \u041C\u042D\u0428." });
    }
    if (!settingsResponse.ok) {
      return res.status(502).json({ error: `\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u043E\u043B\u0443\u0447\u0438\u0442\u044C \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u043A\u0430\u0440\u0442\u044B (HTTP ${settingsResponse.status}).` });
    }
    const current = settingsResponse.data || {};
    if (!Array.isArray(current.profile) && !Array.isArray(current.favorites)) {
      return res.status(409).json({ error: "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u043E\u0432 \u043D\u0435 \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u043B\u0438\u0441\u044C. \u041D\u0435 \u043C\u0435\u043D\u044F\u043B \u0438\u0445, \u0447\u0442\u043E\u0431\u044B \u043D\u0435 \u043E\u0442\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u043E\u0441\u0442\u0430\u043B\u044C\u043D\u044B\u0435 \u0441\u0435\u0440\u0432\u0438\u0441\u044B." });
    }
    const mergeId = (values) => [.../* @__PURE__ */ new Set([...Array.isArray(values) ? values : [], 22])];
    const updated = {
      profile: mergeId(current.profile),
      favorites: mergeId(current.favorites)
    };
    const saved = await moskvenokApiRequest(sessionInfo, "/api/v3/edm/mp/settings/docs", {
      method: "POST",
      body: updated
    });
    if (!saved.ok && (saved.status < 300 || saved.status >= 400)) {
      return res.status(502).json({ error: `\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u041C\u043E\u0441\u043A\u0432\u0451\u043D\u043E\u043A (HTTP ${saved.status}).` });
    }
    moskvenokQrCache.data = null;
    res.json(await loadMoskvenok(true));
  } catch (error) {
    res.status(/войд|сессия карты|QR-коду/i.test(error.message) ? 409 : 502).json({ error: safeError(error.message) });
  }
});
app.get("/api/homework/:id/attachment/:fileId", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  const id = Number(req.params.id);
  const fileId = Number(req.params.fileId);
  if (!id || !fileId) return res.status(400).json({ error: "\u041D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u0430\u044F \u0441\u0441\u044B\u043B\u043A\u0430 \u043D\u0430 \u0444\u0430\u0439\u043B." });
  try {
    const url = new URL(`${MESH_API_BASE}/api/family/mobile/v1/homeworks/${id}/attachment/${fileId}`);
    const response = await fetchWithTimeout(url.toString(), {
      headers: {
        Authorization: `Bearer ${session.meshToken}`,
        "Profile-Id": String(session.profileId || 0),
        "x-mes-subsystem": MESH_SUBSYSTEM,
        "client-type": MESH_CLIENT_TYPE,
        Accept: "*/*"
      }
    });
    if (!response.ok) {
      return res.status(response.status || 502).json({ error: `\u0424\u0430\u0439\u043B \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D (HTTP ${response.status}).` });
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    res.setHeader("Content-Type", response.headers.get("content-type") || "application/octet-stream");
    const disposition = response.headers.get("content-disposition");
    res.setHeader("Content-Disposition", disposition || `attachment; filename="homework-${id}-${fileId}"`);
    res.setHeader("Cache-Control", "private, max-age=60");
    res.send(buffer);
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});
app.post("/api/refresh", async (req, res) => {
  if (!session.meshToken) return res.status(401).json({ error: "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0439 \u0441\u0435\u0441\u0441\u0438\u0438." });
  dataCache = null;
  dataCacheAt = 0;
  try {
    const data = await loadAllData(true);
    res.json({ ok: true, updatedAt: data.updatedAt });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});
app.post("/api/homework/:id/done", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) return res.status(400).json({ error: "\u041D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u044B\u0439 \u0438\u0434\u0435\u043D\u0442\u0438\u0444\u0438\u043A\u0430\u0442\u043E\u0440 \u0437\u0430\u0434\u0430\u043D\u0438\u044F." });
  try {
    const response = await meshRequest(`/api/family/mobile/v1/homeworks/${id}/done`, { method: "POST" });
    if (!response.ok) return res.status(response.status || 502).json({ error: "\u041C\u042D\u0428 \u043D\u0435 \u043F\u0440\u0438\u043D\u044F\u043B \u043E\u0442\u043C\u0435\u0442\u043A\u0443 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u0438\u044F." });
    dataCache = null;
    res.json({ ok: true });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});
app.post("/api/homework/:id/undone", async (req, res) => {
  const id = Number(req.params.id);
  if (!id) return res.status(400).json({ error: "\u041D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u044B\u0439 \u0438\u0434\u0435\u043D\u0442\u0438\u0444\u0438\u043A\u0430\u0442\u043E\u0440 \u0437\u0430\u0434\u0430\u043D\u0438\u044F." });
  try {
    const response = await meshRequest(`/api/family/mobile/v1/homeworks/${id}/done`, { method: "DELETE" });
    if (!response.ok) return res.status(response.status || 502).json({ error: "\u041C\u042D\u0428 \u043D\u0435 \u0441\u043D\u044F\u043B \u043E\u0442\u043C\u0435\u0442\u043A\u0443 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u0438\u044F." });
    dataCache = null;
    res.json({ ok: true });
  } catch (error) {
    res.status(502).json({ error: safeError(error.message) });
  }
});
const AUTO_REFRESH_BEFORE_MS = Math.max(30, Number(process.env.MESH_REFRESH_BEFORE_SECONDS || 300)) * 1e3;
let refreshTicking = false;
async function proactiveRefreshTick() {
  var _a2, _b2;
  if (refreshTicking || !session.meshToken) return;
  const deadline = refreshDeadline();
  const cdzExp = jwtExpiresAt((_a2 = cdzSessionCache.auth) == null ? void 0 : _a2.token);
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
        if (authState.status === "connected") authState.message = "\u0421\u0435\u0441\u0441\u0438\u044F \u043F\u0440\u043E\u0434\u043B\u0435\u043D\u0430 \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438.";
        changed = true;
      }
    }
    if (cdzDue && ((_b2 = cdzSessionCache.auth) == null ? void 0 : _b2.token)) {
      await cdzEnsureSession(`${CDZ_BASE}/exam/`).catch(() => null);
    }
  } finally {
    refreshTicking = false;
    if (changed) dataCache = null;
  }
}
const refreshTimer = setInterval(proactiveRefreshTick, 30 * 1e3);
if (typeof refreshTimer.unref === "function") refreshTimer.unref();
(_b = (_a = setTimeout(() => {
  proactiveRefreshTick().catch(() => null);
}, 2500)).unref) == null ? void 0 : _b.call(_a);
const BLOCKED_FILES = /* @__PURE__ */ new Set(["server.js", "package.json", "package-lock.json", ".env", ".env.example", ".oauth-client.json", ".mesh-session.json", "README.md"]);
app.use((req, res, next) => {
  const name = path.basename(decodeURIComponent(req.path || ""));
  if (BLOCKED_FILES.has(name) || name.startsWith(".")) return res.status(404).end();
  next();
});
app.use(express.static(__dirname, { index: "index.html", dotfiles: "ignore" }));
const sessionRestored = restoreSession();
app.listen(PORT, HOST, async () => {
  console.log(`MESH+ local UI: http://${HOST}:${PORT}`);
  if (!ENV_CLIENT_ID) {
    console.log("OAuth client: \u0431\u0443\u0434\u0435\u0442 \u0437\u0430\u0440\u0435\u0433\u0438\u0441\u0442\u0440\u0438\u0440\u043E\u0432\u0430\u043D \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438 (software statement).");
  } else {
    console.log("OAuth client: \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442\u0441\u044F MOS_OAUTH_CLIENT_ID \u0438\u0437 .env.");
  }
  if (sessionRestored) {
    console.log("\u0421\u0435\u0441\u0441\u0438\u044F \u041C\u042D\u0428 \u0432\u043E\u0441\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u0430 \u0438\u0437 \u043B\u043E\u043A\u0430\u043B\u044C\u043D\u043E\u0433\u043E \u0445\u0440\u0430\u043D\u0438\u043B\u0438\u0449\u0430.");
    if (!session.profile) {
      try {
        await loadProfile();
        await loadAllData(true).catch(() => null);
        authState = { status: "connected", message: "\u0421\u0435\u0441\u0441\u0438\u044F \u041C\u042D\u0428 \u0432\u043E\u0441\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u0430 \u043F\u043E\u0441\u043B\u0435 \u043F\u0435\u0440\u0435\u0437\u0430\u043F\u0443\u0441\u043A\u0430." };
        persistSession();
      } catch (error) {
        authState = { status: "error", message: safeError(error.message) };
        console.log(`\u0421\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u0430\u044F \u0441\u0435\u0441\u0441\u0438\u044F \u043D\u0435 \u043F\u043E\u0434\u043E\u0448\u043B\u0430: ${authState.message}`);
      }
    }
  } else if (SEED_TOKEN) {
    try {
      session.meshToken = rawToken(SEED_TOKEN);
      await loadProfile();
      await loadAllData(true).catch(() => null);
      authState = { status: "connected", message: "\u0421\u0435\u0441\u0441\u0438\u044F \u0432\u043E\u0441\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u0430 \u0438\u0437 MESH_TOKEN." };
      persistSession();
      console.log("MESH_TOKEN \u043F\u0440\u0438\u043D\u044F\u0442, \u0434\u0430\u043D\u043D\u044B\u0435 \u0437\u0430\u0433\u0440\u0443\u0436\u0435\u043D\u044B.");
    } catch (error) {
      session.meshToken = null;
      authState = { status: "error", message: safeError(error.message) };
      console.log(`MESH_TOKEN \u043E\u0442\u043A\u043B\u043E\u043D\u0451\u043D: ${authState.message}`);
    }
  }
});
function callbackPage(ok, message) {
  const safe = String(message || "").replace(/[<>&"]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[ch]);
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>MESH+</title>
<style>body{font-family:system-ui,sans-serif;background:#101114;color:#eef2f6;display:grid;place-items:center;height:100vh;margin:0}main{max-width:420px;padding:28px;border-radius:20px;background:#181b21;text-align:center}button{margin-top:16px;padding:12px 20px;border:0;border-radius:999px;background:${ok ? "#b6f36b" : "#ff806e"};color:#101114;font-weight:700;cursor:pointer}a{color:#b6f36b}</style></head>
<body><main><h1>${ok ? "MESH+ \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0451\u043D" : "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0432\u043E\u0439\u0442\u0438"}</h1><p>${safe}</p>
<button onclick="window.close()">\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043E\u043A\u043D\u043E</button>
<p><a href="/">\u0412\u0435\u0440\u043D\u0443\u0442\u044C\u0441\u044F \u0432 MESH+</a></p></main>
<script>try{if(window.opener){window.opener.postMessage({type:'mesh-oauth',ok:${ok}},'*')}}catch(e){}${ok ? "setTimeout(()=>{try{window.close()}catch(e){}},900)" : ""}</script>
</body></html>`;
}
