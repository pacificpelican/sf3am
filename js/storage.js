// Persistence + accounts. Detects PHP at runtime (api/probe.php); otherwise falls back to
// browser storage (IndexedDB with localStorage mirror). Server-only features degrade gracefully.
import { G, bus } from './core.js';

const LS = 'sf3am:';
const API = 'api/';

export const storage = {
  php: false, phpVersion: '', driver: 'Browser (localStorage/IndexedDB)', session: 'Browser', aiTier: 'Fallback Mode', aiModel: null,
  user: null,           // logged-in username or null (guest = "Player 1")
  lastSaved: 0,
  accountPending: false,
  authenticating: false,
};
let accountVersion = 0;

async function jfetch(url, opts = {}, timeout = 4000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal, credentials: 'same-origin' });
    const txt = await r.text();
    try { return JSON.parse(txt); } catch {
      return r.ok ? null : { ok: false, error: `Server returned HTTP ${r.status}.` };
    }
  } catch { return null; } finally { clearTimeout(t); }
}
const post = (file, body, timeout) => jfetch(API + file, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, timeout);

// ---- IndexedDB key/value with localStorage fallback --------------------------
let idbp = null;
function idb() {
  if (idbp) return idbp;
  idbp = new Promise(res => {
    try {
      const r = indexedDB.open('sf3am', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onblocked = () => res(null);
    } catch { res(null); }
  });
  return idbp;
}
async function kvSet(k, v) {
  const s = JSON.stringify(v);
  try { localStorage.setItem(LS + k, s); } catch { /* quota */ }
  const db = await idb(); if (!db) return;
  await new Promise(res => { try { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(s, k); tx.oncomplete = tx.onerror = () => res(); } catch { res(); } });
}
async function kvGet(k) {
  const db = await idb();
  if (db) {
    const v = await new Promise(res => { try { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); } catch { res(null); } });
    if (v) { try { return JSON.parse(v); } catch { /* fall through */ } }
  }
  try { const s = localStorage.getItem(LS + k); return s ? JSON.parse(s) : null; } catch { return null; }
}
async function kvDel(k) {
  try { localStorage.removeItem(LS + k); } catch { /* ignore */ }
  const db = await idb(); if (!db) return;
  await new Promise(res => { try { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').delete(k); tx.oncomplete = tx.onerror = () => res(); } catch { res(); } });
}
export const kv = { get: kvGet, set: kvSet, del: kvDel };

// ---- local (no-PHP) accounts ---------------------------------------------------
async function sha(str) {
  const b = new TextEncoder().encode(str);
  const h = await crypto.subtle.digest('SHA-256', b);
  return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const getUsers = () => { try { return JSON.parse(localStorage.getItem(LS + 'users') || '{}'); } catch { return {}; } };
const setUsers = u => localStorage.setItem(LS + 'users', JSON.stringify(u));
const validName = u => /^[A-Za-z0-9_ -]{3,24}$/.test(u || '');

// ---- probe ------------------------------------------------------------------------
export async function probe() {
  const r = await jfetch(API + 'probe.php', {}, 2500);
  if (r && r.ok && r.php) {
    storage.php = true; storage.phpVersion = r.version || '';
    storage.driver = r.driver === 'mysql' ? 'SQL (MySQL)' : r.driver === 'file' ? 'Local (SQLite/JSON)' : 'Local (SQLite/JSON)';
    storage.session = 'PHP Session';
    storage.aiTier = r.ai === 'ollama' ? 'Ollama (Local)' : r.ai === 'cloud' ? 'Cloud Provider' : 'Fallback Mode';
    storage.aiModel = storage.aiTier === 'Fallback Mode' ? null : (typeof r.aiModel === 'string' && r.aiModel.trim() ? r.aiModel.trim() : null);
    storage.directOllama = false;
    storage.ollamaModel = null;
    const me = await post('auth.php', { action: 'me' });
    if (me && me.ok && me.username) storage.user = me.username;
  } else {
    storage.php = false; storage.driver = 'Browser (localStorage/IndexedDB)'; storage.session = 'Browser';
    // optional direct local Ollama (works only if the user enabled CORS for it)
    const o = await jfetch('http://localhost:11434/api/tags', {}, 900).catch(() => null);
    const hasModels = !!(o && Array.isArray(o.models) && o.models.length);
    storage.aiTier = hasModels ? 'Ollama (Local)' : 'Fallback Mode';
    storage.directOllama = hasModels;
    storage.ollamaModel = o && o.models && o.models[0] ? o.models[0].name : null;
    storage.aiModel = storage.ollamaModel;
    try { const s = localStorage.getItem(LS + 'session'); if (s && getUsers()[s]) storage.user = s; } catch { /* ignore */ }
  }
  bus.emit('storage:probe', storage);
  return storage;
}

// ---- accounts -----------------------------------------------------------------------
async function authenticate(fn, username, password) {
  if (storage.authenticating) return { ok: false, error: 'Sign-in is already in progress. Please wait.' };
  const pending = storage.accountPending;
  storage.authenticating = true;
  storage.accountPending = true;
  accountVersion++;
  let succeeded = false;
  try {
    const r = await fn(username, password);
    succeeded = r.ok;
    return r;
  } finally {
    storage.authenticating = false;
    if (!succeeded) storage.accountPending = pending;
  }
}
export const register = (username, password) => authenticate(registerAccount, username, password);
export const login = (username, password) => authenticate(loginAccount, username, password);

async function registerAccount(username, password) {
  username = (username || '').trim();
  if (!validName(username)) return { ok: false, error: 'Username must be 3–24 letters, numbers, spaces, - or _.' };
  if ((password || '').length < 6) return { ok: false, error: 'Password must be at least 6 characters.' };
  if (storage.php) {
    const r = await post('auth.php', { action: 'register', username, password });
    if (r && r.ok) { storage.user = r.username || username; bus.emit('auth', storage.user); return { ok: true }; }
    return { ok: false, error: r?.error || 'Server registration unavailable. Please retry.' };
  }
  const users = getUsers();
  if (users[username]) return { ok: false, error: 'That username is taken on this device.' };
  const salt = crypto.getRandomValues(new Uint32Array(2)).join('-');
  users[username] = { salt, hash: await sha(salt + password) };
  setUsers(users); localStorage.setItem(LS + 'session', username);
  storage.user = username; bus.emit('auth', username);
  return { ok: true };
}
async function loginAccount(username, password) {
  username = (username || '').trim();
  if (storage.php) {
    const r = await post('auth.php', { action: 'login', username, password });
    if (r && r.ok) { storage.user = r.username || username; bus.emit('auth', storage.user); return { ok: true }; }
    return { ok: false, error: r?.error || 'Server login unavailable. Please retry.' };
  }
  const u = getUsers()[username];
  if (!u || (await sha(u.salt + password)) !== u.hash) return { ok: false, error: 'Wrong username or password.' };
  localStorage.setItem(LS + 'session', username); storage.user = username; bus.emit('auth', username);
  return { ok: true };
}
export async function logout() {
  if (storage.php) {
    const r = await post('auth.php', { action: 'logout' });
    if (!r?.ok) return { ok: false, error: r?.error || 'Server logout unavailable. Please retry.' };
  }
  try { localStorage.removeItem(LS + 'session'); } catch { /* ignore */ }
  accountVersion++; storage.accountPending = false;
  storage.user = null; bus.emit('auth', null);
  return { ok: true };
}
export async function deleteAccount(password) {
  const name = storage.user; if (!name) return { ok: false, error: 'Not logged in.' };
  if (storage.php) {
    const r = await post('auth.php', { action: 'delete', username: name, password });
    if (!r || !r.ok) return { ok: false, error: (r && r.error) || 'Deletion failed.' };
  } else {
    const users = getUsers(); const u = users[name];
    if (!u || (await sha(u.salt + password)) !== u.hash) return { ok: false, error: 'Wrong password.' };
    delete users[name]; setUsers(users);
  }
  await kvDel('save:' + name); // purge local copies too
  try { localStorage.removeItem(LS + 'session'); } catch { /* ignore */ }
  accountVersion++; storage.accountPending = false;
  storage.user = null; bus.emit('auth', null);
  return { ok: true };
}

// ---- save / load -----------------------------------------------------------------------
const saveKey = () => 'save:' + (storage.user || '__guest');
// Text cut mid-emoji leaves a lone UTF-16 surrogate; JSON.stringify escapes it but PHP's json_decode rejects the whole body.
const LONE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
export const wellFormed = s => (s.toWellFormed ? s.toWellFormed() : s.replace(LONE, '\ufffd'));
export function snapshotState(state) {
  const fix = v => {
    if (typeof v === 'string') return wellFormed(v);
    if (Array.isArray(v)) return v.map(fix);
    if (v && typeof v === 'object') { const o = {}; for (const k in v) o[wellFormed(k)] = fix(v[k]); return o; }
    return v;
  };
  return fix(JSON.parse(JSON.stringify(state)));
}
export async function saveGame(state) {
  const blocked = () => ({ ok: false, server: false, blocked: true, error: 'Saving paused until your account save is loaded. Open Settings > Account to retry or log out.' });
  if (storage.accountPending) return blocked();
  const version = accountVersion, key = saveKey();
  const snapshot = snapshotState(state);
  snapshot.savedAt = Date.now();
  await kvSet(key, snapshot);
  if (storage.accountPending || version !== accountVersion) return blocked();
  let server = false;
  let error;
  if (storage.php && storage.user) {
    const r = await post('save.php', { action: 'save', state: snapshot }, 6000);
    server = !!(r && r.ok);
    if (!server) {
      error = r?.error || 'Server save unavailable.';
      console.warn('SF3AM: server save failed:', error);
    }
  }
  storage.lastSaved = Date.now();
  return { ok: true, server, ...(error ? { error } : {}) };
}
export function newestSave(serverState, localState) {
  if (!serverState) return localState;
  if (!localState) return serverState;
  return (Number(localState.savedAt) || 0) > (Number(serverState.savedAt) || 0) ? localState : serverState;
}
export async function loadGame() {
  const local = await kvGet(saveKey());
  if (storage.php && storage.user) {
    const r = await post('save.php', { action: 'load' }, 6000);
    return newestSave(r && r.ok ? r.state : null, local);
  }
  return local;
}
export async function loadAccountSave() {
  if (storage.authenticating) return { ok: false, error: 'Sign-in is still in progress. Please wait.' };
  const version = accountVersion;
  let server = null;
  if (storage.php && storage.user) {
    const r = await post('save.php', { action: 'load' }, 6000);
    if (!r?.ok) return { ok: false, error: r?.error || 'Could not load your account save. Please retry.' };
    server = r.state;
  }
  const local = await kvGet(saveKey());
  if (version !== accountVersion) return { ok: false, error: 'Account changed while loading. Please retry.' };
  return { ok: true, state: newestSave(server, local) };
}
export async function checkServerSave() {
  if (!storage.php || !storage.user) return { ok: true, exists: false };
  const r = await post('save.php', { action: 'load' }, 6000);
  if (!r?.ok) return { ok: false, error: r?.error || 'Could not check your server save. Please retry.' };
  return { ok: true, exists: !!r.state };
}
export async function hasSave() { return !!(await loadGame()); }
export async function deleteLocalSave() { await kvDel(saveKey()); }
