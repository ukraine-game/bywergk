'use strict';
(() => {

/* =====================================================================
   Допоміжні функції
   ===================================================================== */
const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const pad = n => String(n).padStart(2, '0');
const toISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (iso, n) => { const d = fromISO(iso); d.setDate(d.getDate() + n); return toISO(d); };
const todayISO = () => toISO(new Date());
const diffDays = (a, b) => Math.round((fromISO(a) - fromISO(b)) / 864e5);
const weekStart = iso => { const d = fromISO(iso); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return toISO(d); };
const isISO = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const nf = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 1 });
const fmt = n => nf.format(Math.round((+n || 0) * 10) / 10);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.').replace(/\s/g, '')); return Number.isFinite(n) ? n : NaN; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const key = n => String(n || '').trim().toLowerCase();
const plural = (n, f) => { n = Math.abs(n) % 100; const k = n % 10; return n > 10 && n < 20 ? f[2] : k > 1 && k < 5 ? f[1] : k === 1 ? f[0] : f[2]; };
const fmtLong  = iso => cap(fromISO(iso).toLocaleDateString('uk-UA', { weekday: 'long' }));
const fmtDay   = iso => fromISO(iso).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' });
const fmtShort = iso => fromISO(iso).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' }).replace(/\./g, '');
const wdShort  = iso => cap(fromISO(iso).toLocaleDateString('uk-UA', { weekday: 'short' }));
const ageFrom = iso => { const b = fromISO(iso), n = new Date(); let a = n.getFullYear() - b.getFullYear(); const m = n.getMonth() - b.getMonth(); if (m < 0 || (m === 0 && n.getDate() < b.getDate())) a--; return a; };

const GOALS  = { lose: 'Схуднути', fit: 'Бути у формі', gain: 'Набрати масу', strength: 'Стати сильнішим' };
const LEVELS = { beginner: 'Новачок', mid: 'Середній рівень', pro: 'Досвідчений' };
const PRESETS = {
  strength: ['Жим лежачи', 'Присідання', 'Станова тяга', 'Підтягування', 'Віджимання', 'Жим стоячи', 'Тяга штанги в нахилі', 'Підйом на біцепс', 'Французький жим', 'Випади', 'Планка', 'Скручування на прес'],
  cardio: ['Біг', 'Ходьба', 'Велосипед', 'Плавання', 'Скакалка', 'Орбітрек', 'Веслування']
};

const IC = {
  diary: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  chart: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  camera: '<path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  flame: '<path d="M12 3c.5 3.5 4.5 5.5 4.5 10a4.5 4.5 0 0 1-9 0c0-2 1-3 2-4 0 2 1 2.5 1.5 2.5C11 9.5 11.5 6 12 3z"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4"/>'
};
const ic = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;

const safePhoto = p => (typeof p === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p)) ? p : '';

/* =====================================================================
   Стан і сховище
   Дані пишуться у двох місцях одночасно: IndexedDB (основне) та
   localStorage (дзеркало). Якщо одне з них очистили — відновлюємо з іншого.
   ===================================================================== */
const DB_NAME = 'sport-diary', STORE = 'kv', SKEY = 'state', LS_KEY = 'sport-diary:state';

function defaultState() {
  return { v: 1, profile: null, entries: [], weights: {}, lastBackup: 0, updatedAt: 0,
    settings: { sound: true, restSec: 90, installHintDismissed: false, backupSnoozeUntil: 0 } };
}

function cleanEntry(e) {
  if (!e || typeof e !== 'object' || !isISO(e.date)) return null;
  const name = String(e.name || '').trim().slice(0, 60);
  if (!name) return null;
  const type = e.type === 'cardio' ? 'cardio' : 'strength';
  const n = v => { v = +v; return Number.isFinite(v) && v >= 0 ? v : 0; };
  const o = { id: String(e.id || uid()), ts: +e.ts || Date.now(), date: e.date, name, type, note: String(e.note || '').slice(0, 200) };
  if (type === 'strength') { o.sets = n(e.sets); o.reps = n(e.reps); o.weight = n(e.weight); }
  else { o.duration = n(e.duration); o.distance = n(e.distance); }
  return o;
}

function normalize(s) {
  const d = defaultState();
  if (!s || typeof s !== 'object') return d;
  const weights = {};
  if (s.weights && typeof s.weights === 'object') {
    for (const [k, v] of Object.entries(s.weights)) if (isISO(k) && Number.isFinite(+v) && +v > 0) weights[k] = +v;
  }
  let profile = null;
  if (s.profile && typeof s.profile === 'object') {
    const p = s.profile;
    profile = {
      name: String(p.name || '').trim().slice(0, 40), photo: safePhoto(p.photo),
      sex: ['m', 'f'].includes(p.sex) ? p.sex : '', birth: isISO(p.birth) ? p.birth : '',
      height: +p.height || 170, goalWeight: +p.goalWeight > 0 ? +p.goalWeight : null,
      goal: GOALS[p.goal] ? p.goal : 'fit', level: LEVELS[p.level] ? p.level : 'beginner',
      weekGoal: Math.min(7, Math.max(1, parseInt(p.weekGoal, 10) || 3)), createdAt: +p.createdAt || Date.now()
    };
    if (!profile.name) profile = null;
  }
  return {
    v: 1, profile, weights,
    entries: (Array.isArray(s.entries) ? s.entries : []).map(cleanEntry).filter(Boolean),
    settings: { ...d.settings, ...(s.settings && typeof s.settings === 'object' ? s.settings : {}) },
    lastBackup: +s.lastBackup || 0, updatedAt: +s.updatedAt || 0
  };
}

let state = defaultState();

function idb() {
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('no idb'));
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet() {
  const db = await idb();
  return new Promise((res, rej) => { const q = db.transaction(STORE).objectStore(STORE).get(SKEY); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}
async function idbSet(v) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(v, SKEY);
    tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
  });
}

let saveTimer = null;
function save() { state.updatedAt = Date.now(); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 100); }
async function flush() {
  clearTimeout(saveTimer); saveTimer = null;
  const snap = JSON.parse(JSON.stringify(state));
  try { localStorage.setItem(LS_KEY, JSON.stringify(snap)); } catch (e) { /* переповнення — IndexedDB залишається */ }
  try { await idbSet(snap); } catch (e) { console.warn('IndexedDB:', e); }
}
addEventListener('pagehide', () => { if (saveTimer) flush(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && saveTimer) flush(); });

function requestPersist() { try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch (e) {} }
async function storageInfo() {
  const o = { persisted: null, usage: null };
  try { if (navigator.storage && navigator.storage.persisted) o.persisted = await navigator.storage.persisted(); } catch (e) {}
  try { if (navigator.storage && navigator.storage.estimate) o.usage = (await navigator.storage.estimate()).usage; } catch (e) {}
  return o;
}
const isStandalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = () => /android/i.test(navigator.userAgent);

/* =====================================================================
   Звук (WebAudio — без файлів, працює офлайн)
   ===================================================================== */
let actx = null;
function getCtx() {
  if (actx) return actx;
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return null;
  try { actx = new C(); } catch (e) { actx = null; }
  return actx;
}
function noiseBuf(c, dur) {
  const b = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function env(g, t0, attack, peak, decay) {
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
}
function tone(c, out, type, f0, f1, t0, attack, peak, decay) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t0);
  if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + attack + decay);
  env(g, t0, attack, peak, decay);
  o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + attack + decay + 0.05);
}
async function playIntro() {
  const c = getCtx(); if (!c) return;
  try { if (c.state !== 'running') await c.resume(); } catch (e) {}
  if (c.state !== 'running') return;
  const t = c.currentTime + 0.03;
  const master = c.createGain(); master.gain.value = 0.8; master.connect(c.destination);

  // 0.0–1.0 с: свист + висхідний тон («розгін»)
  const ns = c.createBufferSource(); ns.buffer = noiseBuf(c, 1.3);
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.1;
  bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(3200, t + 0.95);
  const ng = c.createGain(); env(ng, t, 0.7, 0.35, 0.3);
  ns.connect(bp); bp.connect(ng); ng.connect(master); ns.start(t); ns.stop(t + 1.3);
  tone(c, master, 'sine', 90, 380, t, 0.7, 0.16, 0.3);

  // 1.0 с: удар дисків (низький гул + металевий дзвін)
  const h = t + 0.98;
  tone(c, master, 'sine', 150, 48, h, 0.005, 0.7, 0.35);
  tone(c, master, 'triangle', 1180, 1180, h, 0.002, 0.16, 0.5);
  tone(c, master, 'square', 1870, 1870, h, 0.002, 0.05, 0.28);
  tone(c, master, 'sine', 3150, 3150, h, 0.002, 0.07, 0.4);

  // 1.2 с: світлий акорд
  [261.63, 329.63, 392.0, 523.25].forEach((f, i) => tone(c, master, 'triangle', f, f, t + 1.18 + i * 0.035, 0.05, 0.11, 1.1));
  tone(c, master, 'sine', 1046.5, 1046.5, t + 1.7, 0.01, 0.05, 0.6);
}
function ding() {
  if (!state.settings.sound) return;
  const c = actx; if (!c) return;
  if (c.state !== 'running') { c.resume().catch(() => {}); return; }
  const t = c.currentTime;
  [659.25, 987.77].forEach((f, i) => tone(c, c.destination, 'sine', f, f, t + i * 0.09, 0.01, 0.12, 0.3));
}

/* =====================================================================
   Дані: обчислення
   ===================================================================== */
const ui = { tab: 'diary', date: todayISO(), period: 7, metric: 'vol', exercise: null, editProfile: false, form: { photo: '' }, lastType: 'strength' };

const entriesOn = d => state.entries.filter(e => e.date === d).sort((a, b) => a.ts - b.ts);
const volume = e => e.type === 'strength' ? (e.sets || 0) * (e.reps || 0) * (e.weight > 0 ? e.weight : 1) : 0;
const weightKeys = () => Object.keys(state.weights).sort();
function weightAt(d) { let r = null; for (const k of weightKeys()) { if (k <= d) r = { d: k, v: state.weights[k] }; else break; } return r; }
function latestWeight() { const k = weightKeys(); return k.length ? state.weights[k[k.length - 1]] : null; }
function streak() {
  const days = new Set(state.entries.map(e => e.date)); let d = todayISO();
  if (!days.has(d)) d = addDays(d, -1);
  let n = 0; while (days.has(d)) { n++; d = addDays(d, -1); } return n;
}
function weekCount(iso) {
  const a = weekStart(iso), b = addDays(a, 6);
  return new Set(state.entries.filter(e => e.date >= a && e.date <= b).map(e => e.date)).size;
}
function periodStats(from, to) {
  let vol = 0, sets = 0, cardio = 0; const days = new Set();
  for (const e of state.entries) {
    if (e.date < from || e.date > to) continue;
    days.add(e.date);
    if (e.type === 'strength') { vol += volume(e); sets += e.sets || 0; } else cardio += e.duration || 0;
  }
  return { days: days.size, vol, sets, cardio };
}
function delta(cur, prev) {
  if (!cur && !prev) return { t: '—', c: 'flat' };
  if (!prev) return { t: 'нове', c: 'up' };
  const r = Math.round((cur - prev) / prev * 100);
  return { t: (r > 0 ? '+' : '') + r + '%', c: r > 0 ? 'up' : r < 0 ? 'down' : 'flat' };
}
function summary(e) {
  if (e.type === 'cardio') {
    const p = []; if (e.duration > 0) p.push(`${fmt(e.duration)} хв`); if (e.distance > 0) p.push(`${fmt(e.distance)} км`);
    return p.join(', ');
  }
  return `${fmt(e.sets)} × ${fmt(e.reps)}` + (e.weight > 0 ? ` по ${fmt(e.weight)} кг` : ', власна вага');
}
const est1RM = e => e.weight > 0 ? e.weight * (1 + Math.min(e.reps || 1, 12) / 30) : 0;
function isPR(e) {
  if (e.type !== 'strength' || !(e.weight > 0)) return false;
  const k = key(e.name), mine = est1RM(e); let best = 0, any = false;
  for (const o of state.entries) {
    if (o.id === e.id || o.type !== 'strength' || key(o.name) !== k) continue;
    if (o.date < e.date || (o.date === e.date && o.ts < e.ts)) { any = true; best = Math.max(best, est1RM(o)); }
  }
  return any && mine > best + 0.01;
}
function records() {
  const m = new Map();
  for (const e of state.entries) {
    if (e.type !== 'strength' || !(e.weight > 0)) continue;
    const k = key(e.name), v = est1RM(e), o = m.get(k);
    if (!o || v > o.v) m.set(k, { name: e.name, v, e });
  }
  return [...m.values()].sort((a, b) => b.v - a.v).slice(0, 6);
}
function metricVal(e, metric) {
  if (e.type === 'cardio') return { v: e.duration || 0, unit: 'хв' };
  if (metric === 'vol') return { v: volume(e), unit: e.weight > 0 ? 'кг' : 'повт.' };
  return e.weight > 0 ? { v: e.weight, unit: 'кг' } : { v: e.reps || 0, unit: 'повт.' };
}
function exAgg(from, to, metric) {
  const m = new Map();
  for (const e of state.entries) {
    if (e.date < from || e.date > to) continue;
    const k = key(e.name); let o = m.get(k);
    if (!o) { o = { name: e.name, v: 0, unit: '' }; m.set(k, o); }
    const r = metricVal(e, metric); o.unit = r.unit;
    o.v = metric === 'vol' ? o.v + r.v : Math.max(o.v, r.v);
  }
  return m;
}

/* =====================================================================
   Графіки (чистий SVG, без бібліотек)
   ===================================================================== */
function barChart(cur, prev, curFrom, N) {
  const W = 360, H = 176, pl = 4, pr = 4, pt = 20, pb = 24, iw = W - pl - pr, ih = H - pt - pb, gw = iw / N;
  const max = Math.max(1, ...cur, ...prev);
  const bp = Math.max(3, gw * 0.8), bc = Math.max(2, gw * 0.46);
  let g = '';
  for (let i = 0; i <= 2; i++) { const y = pt + ih * i / 2; g += `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}"/>`; }
  g += `<text class="axis" x="${pl}" y="${pt - 7}">${fmt(max)}</text>`;
  for (let i = 0; i < N; i++) {
    const cx = pl + gw * i + gw / 2;
    if (prev[i] > 0) { const h = Math.max(2, prev[i] / max * ih); g += `<rect class="b-prev" x="${cx - bp / 2}" y="${pt + ih - h}" width="${bp}" height="${h}" rx="${Math.min(3, bp / 2)}"/>`; }
    if (cur[i] > 0) { const h = Math.max(2, cur[i] / max * ih); g += `<rect class="b-cur" x="${cx - bc / 2}" y="${pt + ih - h}" width="${bc}" height="${h}" rx="${Math.min(3, bc / 2)}"/>`; }
    const iso = addDays(curFrom, i);
    if (N <= 7) g += `<text class="axis mid" x="${cx}" y="${H - 6}">${wdShort(iso)}</text>`;
    else if (i % 5 === 0 || i === N - 1) g += `<text class="axis mid" x="${cx}" y="${H - 6}">${fromISO(iso).getDate()}</text>`;
  }
  g += `<line class="base" x1="${pl}" x2="${W - pr}" y1="${pt + ih}" y2="${pt + ih}"/>`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Порівняння обсягу по днях">${g}</svg>`;
}

function lineChart(pts, total, split, unit, goal, startISO) {
  const W = 360, H = 196, pl = 40, pr = 14, pt = 22, pb = 28, iw = W - pl - pr, ih = H - pt - pb;
  const ys = pts.map(p => p.y); if (goal != null) ys.push(goal);
  let min = Math.min(...ys), max = Math.max(...ys);
  if (min === max) { min -= 1; max += 1; }
  const padv = (max - min) * 0.18; min -= padv; max += padv;
  const xs = i => pl + (total <= 1 ? 0 : i / (total - 1)) * iw;
  const yv = v => pt + (1 - (v - min) / (max - min)) * ih;
  const sx = xs(split - 0.5);
  let g = `<rect class="zone" x="${sx}" y="${pt}" width="${W - pr - sx}" height="${ih}"/>`;
  for (let i = 0; i <= 2; i++) {
    const y = pt + ih * i / 2, v = max - (max - min) * i / 2;
    g += `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}"/><text class="axis end" x="${pl - 6}" y="${y + 4}">${fmt(v)}</text>`;
  }
  g += `<line class="split" x1="${sx}" x2="${sx}" y1="${pt}" y2="${pt + ih}"/>`;
  g += `<text class="axis mid" x="${(pl + sx) / 2}" y="${H - 8}">раніше</text><text class="axis mid" x="${(sx + W - pr) / 2}" y="${H - 8}">зараз</text>`;
  if (goal != null) g += `<line class="goal" x1="${pl}" x2="${W - pr}" y1="${yv(goal)}" y2="${yv(goal)}"/><text class="goalt" x="${W - pr}" y="${yv(goal) - 5}" text-anchor="end">ціль ${fmt(goal)}</text>`;
  if (pts.length > 1) g += `<path class="ln" d="${pts.map((p, i) => `${i ? 'L' : 'M'}${xs(p.i).toFixed(1)} ${yv(p.y).toFixed(1)}`).join(' ')}"/>`;
  pts.forEach(p => { g += `<circle class="dot" cx="${xs(p.i)}" cy="${yv(p.y)}" r="4.5"/>`; if (pts.length <= 9) g += `<text class="val" x="${xs(p.i)}" y="${yv(p.y) - 10}">${fmt(p.y)}</text>`; });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Динаміка${unit ? ', ' + unit : ''}">${g}</svg>`;
}

/* =====================================================================
   Екрани
   ===================================================================== */
function avatar(p, extra = '') {
  const ph = safePhoto(p.photo);
  return `<span class="avatar ${extra}">${ph ? `<img src="${esc(ph)}" alt="">` : esc((p.name || '?').trim().charAt(0).toUpperCase())}</span>`;
}

function banners() {
  const now = Date.now();
  if (!isStandalone() && !state.settings.installHintDismissed && (isIOS() || isAndroid())) {
    const txt = isIOS()
      ? 'Щоб Safari не видаляв дані через тиждень без відвідувань, додай щоденник на екран «Додому»: кнопка «Поділитись» → «На екран “Додому”».'
      : 'Встанови щоденник як додаток — так Chrome надійніше зберігає дані та він відкривається без браузера.';
    return `<div class="banner"><p>${txt}</p><div class="acts">${deferredPrompt ? '<button class="btn primary" data-act="install">Встановити</button>' : ''}<button class="btn soft" data-act="dismissInstall">Зрозуміло</button></div></div>`;
  }
  if (state.entries.length >= 3 && now > state.settings.backupSnoozeUntil && now - state.lastBackup > 14 * 864e5) {
    return `<div class="banner"><p>${state.lastBackup ? 'Остання резервна копія була понад два тижні тому.' : 'Ти ще не робив резервну копію.'} Збережи файл — і дані в безпеці, навіть якщо телефон загубиться.</p><div class="acts"><button class="btn primary" data-act="export">Зберегти копію</button><button class="btn soft" data-act="snoozeBackup">Пізніше</button></div></div>`;
  }
  return '';
}

function viewDiary() {
  const p = state.profile, d = ui.date, t = todayISO();
  const list = entriesOn(d), ws = weekStart(d);
  const has = new Set(state.entries.map(e => e.date));
  const st = streak(), wc = weekCount(t), wg = p.weekGoal || 3;
  const days = [...Array(7)].map((_, i) => {
    const x = addDays(ws, i);
    return `<button class="day${x === d ? ' sel' : ''}${x === t ? ' today' : ''}" data-act="pick" data-date="${x}" aria-label="${esc(fmtLong(x) + ', ' + fmtDay(x))}"><span>${wdShort(x)}</span><b>${fromISO(x).getDate()}</b><i class="${has.has(x) ? 'on' : ''}"></i></button>`;
  }).join('');
  const pills = Array.from({ length: Math.max(wg, wc) }, (_, i) => `<i class="${i < wc ? 'on' : ''}"></i>`).join('');
  const dayVol = list.reduce((s, e) => s + volume(e), 0);
  const w = state.weights[d];
  const prevDates = [...new Set(state.entries.map(e => e.date))].filter(x => x < d).sort();
  const lastDate = prevDates[prevDates.length - 1];

  const rows = list.map(e => `
    <div class="row-e" role="button" tabindex="0" data-act="edit" data-id="${esc(e.id)}">
      <div><div class="e-name">${esc(e.name)}${isPR(e) ? '<span class="pr">Рекорд</span>' : ''}</div><div class="e-meta">${esc(summary(e))}</div>${e.note ? `<div class="e-note">${esc(e.note)}</div>` : ''}</div>
      ${e.type === 'strength' && e.weight > 0 ? `<div class="e-vol">${fmt(volume(e))}<small>кг</small></div>` : ''}
    </div>`).join('');

  const body = list.length
    ? `<div>${rows}</div>${dayVol > 0 ? `<div class="sumline"><span>Обсяг за день</span><b>${fmt(dayVol)} кг</b></div>` : ''}`
    : `<div class="empty"><h2>${d === t ? 'Сьогодні ще порожньо' : 'У цей день записів немає'}</h2><p>Додай першу вправу — це займе пів хвилини.</p><div class="acts"><button class="btn primary" data-act="add">Додати вправу</button>${lastDate ? `<button class="btn soft" data-act="copyLast" data-from="${lastDate}">Повторити тренування ${esc(fmtShort(lastDate))}</button>` : ''}</div></div>`;

  return `
  <div class="dhead">
    <div><small>${esc(fmtLong(d))}</small><h1>${esc(fmtDay(d))}</h1></div>
    <div class="right">
      ${d !== t ? '<button class="todaybtn" data-act="today">Сьогодні</button>' : ''}
      <label class="icon-btn" aria-label="Обрати дату">${ic('cal')}<input type="date" id="jump" data-change="jump" value="${d}"></label>
    </div>
  </div>
  <div class="weekbar">
    <button data-act="week" data-n="-1" aria-label="Попередній тиждень">${ic('left')}</button>
    <div class="days">${days}</div>
    <button data-act="week" data-n="1" aria-label="Наступний тиждень">${ic('right')}</button>
  </div>
  <div class="goalline">
    <span class="pills" aria-hidden="true">${pills}</span><span>Тиждень: <b>${wc} з ${wg}</b></span>
    ${st > 0 ? `<span class="fl">${ic('flame')}<b>${st}</b> ${plural(st, ['день', 'дні', 'днів'])} поспіль</span>` : ''}
  </div>
  ${banners()}
  <div class="wline"><label for="bw">Вага тіла</label><div class="winput"><input id="bw" type="text" inputmode="decimal" placeholder="—" value="${w ? esc(fmt(w)) : ''}" data-change="weight" autocomplete="off"><span class="muted">кг</span></div></div>
  ${body}
  ${list.length ? `<button class="fab" data-act="add" aria-label="Додати вправу">${ic('plus')}Вправа</button>` : ''}`;
}

function viewProgress() {
  const N = ui.period, t = todayISO();
  const cF = addDays(t, -(N - 1)), pF = addDays(t, -(2 * N - 1)), pT = addDays(t, -N);
  const c = periodStats(cF, t), p = periodStats(pF, pT);
  const inWin = state.entries.filter(e => e.date >= pF && e.date <= t);
  const names = { 3: '3 дні', 7: '7 днів', 30: '30 днів' };
  const seg = [[3, '3 дні'], [7, 'Тиждень'], [30, 'Місяць']].map(([n, l]) => `<button class="${n === N ? 'on' : ''}" data-act="period" data-n="${n}">${l}</button>`).join('');
  let h = `<div class="ptitle"><h1>Прогрес</h1></div><div class="seg">${seg}</div>
    <p class="range muted">${esc(fmtShort(cF))} – ${esc(fmtShort(t))} проти ${esc(fmtShort(pF))} – ${esc(fmtShort(pT))}</p>`;

  if (!inWin.length) {
    h += `<div class="empty" style="padding-top:8px"><h2>Поки нема з чим порівнювати</h2><p>Запиши кілька тренувань — і тут зʼявиться візуальне порівняння з попередніми ${names[N]}.</p><div class="acts"><button class="btn primary" data-act="tab" data-tab="diary">До щоденника</button></div></div>`;
  } else {
    // 1. головний висновок
    const dl = delta(c.vol, p.vol);
    const word = !p.vol && !c.vol ? '' : dl.c === 'up' ? 'Обсяг зріс' : dl.c === 'down' ? 'Обсяг зменшився' : 'Обсяг не змінився';
    h += `<div class="hero"><div class="hero-v ${dl.c}">${dl.t}</div>
      <p>${word ? word + ' порівняно з попередніми ' + names[N] + '.' : 'Силових вправ за цей період немає.'}<small>${fmt(c.vol)} кг проти ${fmt(p.vol)} кг</small></p></div>`;
    // 2. плитки
    const card = (label, cv, pv, unit) => { const x = delta(cv, pv); return `<div class="stat"><div class="s-label">${label}</div><div class="s-val">${fmt(cv)}<small>${unit}</small></div><div class="s-foot"><span class="delta ${x.c}">${x.t}</span><span class="muted">було ${fmt(pv)}</span></div></div>`; };
    h += `<div class="tiles">${card('Дні з тренуванням', c.days, p.days, 'дн.')}${card('Обсяг', c.vol, p.vol, 'кг')}${card('Підходи', c.sets, p.sets, '')}${card('Кардіо', c.cardio, p.cardio, 'хв')}</div>`;
    // 3. стовпчики по днях
    const vb = {}; state.entries.forEach(e => { vb[e.date] = (vb[e.date] || 0) + volume(e); });
    const cur = [...Array(N)].map((_, i) => vb[addDays(cF, i)] || 0), prev = [...Array(N)].map((_, i) => vb[addDays(pF, i)] || 0);
    h += `<section class="psection"><h2>Обсяг по днях</h2><p>Синє — зараз, сіре — той самий день попереднього періоду.</p>${barChart(cur, prev, cF, N)}
      <div class="legend"><span><i class="d cur"></i>Останні ${names[N]}</span><span><i class="d prev"></i>Попередні ${names[N]}</span></div></section>`;
    // 4. вправи: було → зараз
    const A = exAgg(cF, t, ui.metric), B = exAgg(pF, pT, ui.metric);
    const keys = [...new Set([...A.keys(), ...B.keys()])].sort((a, b) => ((A.get(b) || {}).v || 0) - ((A.get(a) || {}).v || 0) || ((B.get(b) || {}).v || 0) - ((B.get(a) || {}).v || 0)).slice(0, 10);
    const rows = keys.map(k => {
      const a = A.get(k) || { v: 0 }, b = B.get(k) || { v: 0 }, ref = A.get(k) || B.get(k), mx = Math.max(a.v, b.v, 1);
      const x = delta(a.v, b.v), wp = b.v ? Math.max(2, b.v / mx * 100) : 0, wc = a.v ? Math.max(2, a.v / mx * 100) : 0;
      return `<div class="xrow"><div class="xhead"><b>${esc(ref.name)}</b><span class="delta ${x.c}">${x.t}</span></div>
        <div class="xbar"><em>Було</em><div class="track"><div class="fill prev" style="width:${wp}%"></div></div><span>${b.v ? fmt(b.v) + ' ' + ref.unit : '—'}</span></div>
        <div class="xbar"><em>Зараз</em><div class="track"><div class="fill cur" style="width:${wc}%"></div></div><span>${a.v ? fmt(a.v) + ' ' + ref.unit : '—'}</span></div></div>`;
    }).join('');
    h += `<section class="psection"><h2>Вправи: було і зараз</h2><p>Кожна пара смуг порівнюється між собою.</p>
      <div class="seg" style="margin-bottom:10px"><button class="${ui.metric === 'vol' ? 'on' : ''}" data-act="metric" data-m="vol">Обсяг</button><button class="${ui.metric === 'max' ? 'on' : ''}" data-act="metric" data-m="max">Найкращий результат</button></div>${rows}</section>`;
    // 5. динаміка однієї вправи
    const cnt = new Map(); inWin.forEach(e => { const k = key(e.name); const o = cnt.get(k) || { name: e.name, n: 0 }; o.n++; cnt.set(k, o); });
    const opts = [...cnt.entries()].sort((a, b) => b[1].n - a[1].n);
    if (!cnt.has(ui.exercise)) ui.exercise = opts[0] ? opts[0][0] : null;
    const best = new Map(); let unit = '';
    inWin.filter(e => key(e.name) === ui.exercise).forEach(e => { const r = metricVal(e, 'max'); unit = r.unit; best.set(e.date, Math.max(best.get(e.date) || 0, r.v)); });
    const pts = [...best.entries()].map(([d, y]) => ({ i: diffDays(d, pF), y })).sort((a, b) => a.i - b.i);
    h += `<section class="psection"><h2>Динаміка вправи</h2><p>Найкращий підхід у кожен день тренування${unit ? ', ' + unit : ''}.</p>
      <label class="field"><select data-change="exercise" aria-label="Вправа">${opts.map(([k, o]) => `<option value="${esc(k)}"${k === ui.exercise ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select></label>
      ${pts.length ? lineChart(pts, 2 * N, N, unit, null, pF) : '<div class="soft-empty">Немає даних за цей період.</div>'}</section>`;
  }

  // 6. вага тіла
  const wpts = weightKeys().filter(k => k >= pF && k <= t).map(k => ({ i: diffDays(k, pF), y: state.weights[k] }));
  const nowW = weightAt(t), refW = weightAt(pT), goal = state.profile.goalWeight;
  let wh = `<section class="psection"><h2>Вага тіла</h2>`;
  if (nowW) {
    const diff = refW ? nowW.v - refW.v : null;
    const good = state.profile.goal === 'lose' ? diff < 0 : state.profile.goal === 'gain' ? diff > 0 : null;
    const cls = diff === null || Math.abs(diff) < 0.05 ? 'flat' : good === null ? 'flat' : good ? 'up' : 'down';
    wh += `<div class="wbig"><b>${fmt(nowW.v)}</b><small>кг</small>${diff !== null ? `<span class="delta ${cls}">${diff > 0 ? '+' : diff < 0 ? '−' : ''}${fmt(Math.abs(diff))} кг</span>` : ''}</div>
      <p style="margin-bottom:6px">${refW ? `Зміна порівняно з кінцем попередніх ${names[N]}.` : 'Додай вагу в щоденнику кілька разів — зʼявиться динаміка.'}</p>
      ${wpts.length ? lineChart(wpts, 2 * N, N, 'кг', goal && wpts.some(() => true) ? goal : null, pF) : '<div class="soft-empty">У цей період зважувань не було.</div>'}`;
  } else wh += '<div class="soft-empty">Вкажи вагу тіла у щоденнику — і тут зʼявиться графік.</div>';
  h += wh + '</section>';
  return h;
}

function viewProfile() {
  const p = state.profile, w = latestWeight();
  const bmi = w ? w / Math.pow(p.height / 100, 2) : null;
  const bmiL = bmi == null ? '' : bmi < 18.5 ? 'нижче норми' : bmi < 25 ? 'норма' : bmi < 30 ? 'вище норми' : 'високий';
  const age = p.birth ? ageFrom(p.birth) : null;
  const sub = [age != null ? `${age} ${plural(age, ['рік', 'роки', 'років'])}` : '', `${fmt(p.height)} см`, w ? `${fmt(w)} кг` : ''].filter(Boolean).join(', ');
  const trainDays = new Set(state.entries.map(e => e.date)).size;
  return `
  <div class="phead">${avatar(p)}<div><h1>${esc(p.name)}</h1><p>${esc(sub)}</p></div></div>
  <div class="facts">
    <div class="fact"><small>Ціль</small><b style="font-size:17px">${esc(GOALS[p.goal])}</b></div>
    <div class="fact"><small>Цільова вага</small><b>${p.goalWeight ? fmt(p.goalWeight) : '—'}</b>${p.goalWeight ? '<em>кг</em>' : ''}</div>
    <div class="fact"><small>Індекс маси тіла</small><b>${bmi ? fmt(bmi) : '—'}</b>${bmiL ? `<em>${bmiL}</em>` : ''}</div>
    <div class="fact"><small>Днів з тренуванням</small><b>${trainDays}</b></div>
  </div>
  <button class="btn soft block" data-act="editProfile">Редагувати профіль</button>
  ${(() => { const r = records(); return r.length ? `<section class="psec"><h2>Особисті рекорди</h2><p>Розрахунковий максимум на один повтор.</p>${r.map(x => `<div class="setrow"><span>${esc(x.name)}</span><span class="v"><b style="color:var(--ink)">${fmt(x.v)} кг</b>, з ${fmt(x.e.weight)} × ${fmt(x.e.reps)}</span></div>`).join('')}</section>` : ''; })()}

  <section class="psec">
    <h2>Звук</h2>
    <div class="setrow"><span>Звук заставки та збереження</span><label class="switch"><input type="checkbox" data-change="sound" ${state.settings.sound ? 'checked' : ''} aria-label="Звук"><i></i></label></div>
    <div class="setrow"><span>Таймер відпочинку після підходу</span><select class="mini" data-change="restSec" aria-label="Таймер відпочинку">${[[0, 'Вимкнено'], [60, '1 хв'], [90, '1,5 хв'], [120, '2 хв'], [180, '3 хв']].map(([s, l]) => `<option value="${s}"${state.settings.restSec === s ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
  </section>

  <section class="psec">
    <h2>Мої дані</h2>
    <p>Усе зберігається лише на цьому пристрої, без сервера й акаунтів.</p>
    <div class="setrow"><span>Встановлено як додаток</span><span class="v ${isStandalone() ? 'ok' : 'bad'}">${isStandalone() ? 'Так' : 'Ні'}</span></div>
    <div class="setrow"><span>Захист від автоочищення</span><span class="v" id="persistV">перевіряю…</span></div>
    <div class="setrow"><span>Обсяг даних</span><span class="v" id="usageV">…</span></div>
    <div class="setrow"><span>Остання резервна копія</span><span class="v ${state.lastBackup ? '' : 'bad'}">${state.lastBackup ? esc(fmtDay(toISO(new Date(state.lastBackup)))) : 'ще не було'}</span></div>
    <div class="stack">
      <button class="btn dark block" data-act="export">Зберегти резервну копію</button>
      <label class="btn soft block">Відновити з копії<input type="file" accept="application/json,.json" data-change="import"></label>
      ${!isStandalone() && deferredPrompt ? '<button class="btn primary block" data-act="install">Встановити як додаток</button>' : ''}
    </div>
    ${!isStandalone() && isIOS() ? '<p class="note">iPhone і iPad: «Поділитись» → «На екран “Додому”». У встановленому додатку Safari не видаляє дані автоматично.</p>' : ''}
    ${!isStandalone() && !isIOS() && !deferredPrompt ? '<p class="note">Меню браузера → «Встановити додаток» або «Додати на головний екран».</p>' : ''}
  </section>

  <section class="psec">
    <h2>Небезпечна зона</h2>
    <p>Видалить профіль і всі записи з цього пристрою.</p>
    <button class="btn danger block" data-act="reset">Видалити всі дані</button>
  </section>`;
}

function seg(name, opts, val) {
  return `<div class="seg">${opts.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}" ${String(val) === String(v) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
}
function viewForm() {
  const edit = !!state.profile, p = state.profile || {};
  ui.form = { photo: p.photo || '' };
  const ph = safePhoto(p.photo);
  return `
  <div class="form-head">
    ${edit ? '<button class="ghost" data-act="cancelEdit">Скасувати</button>' : ''}
    <h1>${edit ? 'Профіль' : 'Привіт!'}</h1>
    ${edit ? '' : '<p>Розкажи про себе — це потрібно для порівнянь і прогресу. Усе лишається на твоєму пристрої.</p>'}
  </div>
  <form id="profileForm" novalidate>
    <label class="photo"><span class="pic" id="photoPrev">${ph ? `<img src="${esc(ph)}" alt="">` : ic('camera')}</span><span><b>Фото</b><small>Зробити знімок або обрати з галереї</small></span><input type="file" accept="image/*" data-change="photo"></label>
    <label class="field"><span>Імʼя</span><input type="text" name="name" value="${esc(p.name || '')}" maxlength="40" autocomplete="given-name" autocapitalize="words" placeholder="Як до тебе звертатись"></label>
    <div class="field"><span>Стать</span>${seg('sex', [['m', 'Чоловіча'], ['f', 'Жіноча'], ['', 'Не вказувати']], p.sex || '')}</div>
    <label class="field"><span>Дата народження</span><input type="date" name="birth" value="${esc(p.birth || '')}" max="${todayISO()}"></label>
    <div class="grid2">
      <label class="field"><span>Зріст, см</span><input type="text" inputmode="decimal" name="height" value="${p.height ? esc(fmt(p.height)) : ''}" placeholder="175" autocomplete="off"></label>
      <label class="field"><span>Вага, кг</span><input type="text" inputmode="decimal" name="weight" value="${latestWeight() ? esc(fmt(latestWeight())) : ''}" placeholder="70" autocomplete="off"></label>
    </div>
    <label class="field"><span>Цільова вага, кг (необовʼязково)</span><input type="text" inputmode="decimal" name="goalWeight" value="${p.goalWeight ? esc(fmt(p.goalWeight)) : ''}" autocomplete="off"></label>
    <label class="field"><span>Ціль</span><select name="goal">${Object.entries(GOALS).map(([k, l]) => `<option value="${k}"${(p.goal || 'fit') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="field"><span>Досвід тренувань</span><select name="level">${Object.entries(LEVELS).map(([k, l]) => `<option value="${k}"${(p.level || 'beginner') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <div class="field"><span>Тренувань на тиждень</span>${seg('weekGoal', [1, 2, 3, 4, 5, 6, 7].map(n => [n, n]), p.weekGoal || 3)}</div>
    <div class="err" id="formErr" hidden></div>
    <button class="btn primary block" type="submit">${edit ? 'Зберегти' : 'Почати'}</button>
  </form>`;
}

/* =====================================================================
   Рендер
   ===================================================================== */
function render(resetScroll) {
  const onboarding = !state.profile || ui.editProfile;
  $('#app').classList.toggle('no-tabs', onboarding);
  let html;
  if (onboarding) html = viewForm();
  else if (ui.tab === 'diary') html = viewDiary();
  else if (ui.tab === 'progress') html = viewProgress();
  else html = viewProfile();
  $('#view').innerHTML = html;
  $$('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === ui.tab));
  if (!onboarding && ui.tab === 'profile') fillStorageInfo();
  if (resetScroll) window.scrollTo(0, 0);
}
async function fillStorageInfo() {
  const i = await storageInfo(), a = $('#persistV'), b = $('#usageV');
  if (a) {
    if (i.persisted === true) { a.textContent = 'Увімкнено'; a.className = 'v ok'; }
    else if (i.persisted === false) { a.textContent = isStandalone() ? 'Не підтверджено' : 'Ні — зроби копію'; a.className = 'v bad'; }
    else { a.textContent = 'Невідомо'; a.className = 'v'; }
  }
  if (b) b.textContent = i.usage != null ? (i.usage < 1048576 ? Math.max(1, Math.round(i.usage / 1024)) + ' КБ' : fmt(i.usage / 1048576) + ' МБ') : '—';
}

let toastT = null;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2400); }
const buzz = () => { try { navigator.vibrate && navigator.vibrate(12); } catch (e) {} };

/* ---------- шит ---------- */
let sheetOpen = false;
function openSheet(html) {
  const root = $('#sheet-root');
  root.innerHTML = `<div class="scrim" data-act="close-sheet"></div><div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  document.body.classList.add('locked');
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('open')));
  if (!sheetOpen) { try { history.pushState({ sheet: 1 }, ''); } catch (e) {} }
  sheetOpen = true;
}
function closeSheet(fromPop) {
  if (!sheetOpen) return;
  sheetOpen = false;
  const root = $('#sheet-root'); root.classList.remove('open'); root.innerHTML = '';
  document.body.classList.remove('locked');
  if (!fromPop && history.state && history.state.sheet) { try { history.back(); } catch (e) {} }
}
addEventListener('popstate', () => { if (sheetOpen) closeSheet(true); });

function openEntrySheet(id) {
  const ex = id ? state.entries.find(x => x.id === id) : null;
  const d = ex || { type: ui.lastType, date: ui.date, name: '', note: '' };
  const v = k => (ex && ex[k] != null && ex[k] !== 0) ? esc(ex[k]) : (ex && ex[k] === 0 && k === 'weight' ? '0' : '');
  openSheet(`
    <div class="sheet-head"><h3>${ex ? 'Редагувати вправу' : 'Нова вправа'}</h3><button class="icon-btn" data-act="close-sheet" aria-label="Закрити">${ic('x')}</button></div>
    <form id="entryForm" novalidate data-id="${ex ? esc(ex.id) : ''}">
      <div class="seg" style="margin-bottom:16px">
        <label><input type="radio" name="type" value="strength" data-change="entryType" ${d.type === 'strength' ? 'checked' : ''}><span>Силова</span></label>
        <label><input type="radio" name="type" value="cardio" data-change="entryType" ${d.type === 'cardio' ? 'checked' : ''}><span>Кардіо</span></label>
      </div>
      <label class="field"><span>Назва</span><input type="text" name="name" id="exName" value="${esc(d.name)}" placeholder="Наприклад, жим лежачи" autocomplete="off" autocapitalize="sentences" maxlength="60"></label>
      <div class="chips" id="exChips"></div>
      <div id="lastHint"></div>
      <div class="grid3 only-strength">
        <label class="field"><span>Підходи</span><input type="text" inputmode="numeric" name="sets" value="${v('sets')}" placeholder="4" autocomplete="off"></label>
        <label class="field"><span>Повтори</span><input type="text" inputmode="numeric" name="reps" value="${v('reps')}" placeholder="10" autocomplete="off"></label>
        <label class="field"><span>Вага, кг</span><input type="text" inputmode="decimal" name="weight" value="${v('weight')}" placeholder="0 = власна" autocomplete="off"></label>
      </div>
      <div class="grid2 only-cardio">
        <label class="field"><span>Тривалість, хв</span><input type="text" inputmode="decimal" name="duration" value="${v('duration')}" placeholder="30" autocomplete="off"></label>
        <label class="field"><span>Дистанція, км</span><input type="text" inputmode="decimal" name="distance" value="${v('distance')}" placeholder="5" autocomplete="off"></label>
      </div>
      <label class="field"><span>Нотатка</span><input type="text" name="note" value="${esc(d.note)}" maxlength="200" placeholder="Самопочуття, техніка, обладнання" autocomplete="off"></label>
      <label class="field"><span>Дата</span><input type="date" name="date" value="${esc(d.date)}"></label>
      <div class="err" id="entryErr" hidden></div>
      <div class="actions">${ex ? '<button type="button" class="btn danger" data-act="delete" data-id="' + esc(ex.id) + '">Видалити</button>' : ''}<button type="submit" class="btn primary">Зберегти</button></div>
    </form>`);
  $('.sheet').dataset.type = d.type;
  updateChips(); updateHint();
}
function updateChips() {
  const sh = $('.sheet'); if (!sh) return;
  const type = sh.dataset.type, q = key($('#exName').value);
  const freq = new Map();
  state.entries.filter(e => e.type === type).forEach(e => { const k = key(e.name); const o = freq.get(k) || { name: e.name, n: 0 }; o.n++; freq.set(k, o); });
  const all = [...[...freq.values()].sort((a, b) => b.n - a.n).map(o => o.name), ...PRESETS[type]];
  const seen = new Set(), out = [];
  for (const n of all) { const k = key(n); if (seen.has(k)) continue; seen.add(k); if (q && (!k.includes(q) || k === q)) continue; out.push(n); if (out.length >= 8) break; }
  $('#exChips').innerHTML = out.map(n => `<button type="button" class="chip" data-act="chip" data-name="${esc(n)}">${esc(n)}</button>`).join('');
}
function updateHint() {
  const sh = $('.sheet'); if (!sh) return;
  const type = sh.dataset.type, nm = key($('#exName').value), box = $('#lastHint'), id = $('#entryForm').dataset.id;
  box.innerHTML = ''; if (!nm) return;
  const prev = state.entries.filter(e => e.type === type && key(e.name) === nm && e.id !== id)
    .sort((a, b) => a.date === b.date ? b.ts - a.ts : (a.date < b.date ? 1 : -1))[0];
  if (!prev) return;
  box.innerHTML = `<button type="button" class="hint-btn" data-act="applyHint" data-id="${esc(prev.id)}"><div><span>Минулого разу, ${esc(fmtShort(prev.date))}</span><b>${esc(summary(prev))}</b></div><em>Підставити</em></button>`;
}
function submitEntry(f) {
  const fd = new FormData(f), type = fd.get('type') === 'cardio' ? 'cardio' : 'strength', err = $('#entryErr');
  const fail = m => { err.textContent = m; err.hidden = false; err.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  let name = String(fd.get('name') || '').trim().replace(/\s+/g, ' ');
  if (!name) return fail('Вкажи назву вправи.');
  const date = String(fd.get('date') || ''); if (!isISO(date)) return fail('Обери дату.');
  const same = state.entries.find(e => key(e.name) === key(name)); if (same) name = same.name;
  const o = { type, name, date, note: String(fd.get('note') || '').trim() };
  const blank = k => String(fd.get(k) || '').trim() === '';
  if (type === 'strength') {
    const sets = parseInt(fd.get('sets'), 10), reps = parseInt(fd.get('reps'), 10), w = blank('weight') ? 0 : num(fd.get('weight'));
    if (!(sets >= 1 && sets <= 99)) return fail('Вкажи кількість підходів (від 1 до 99).');
    if (!(reps >= 1 && reps <= 999)) return fail('Вкажи кількість повторів.');
    if (!(w >= 0 && w <= 1000)) return fail('Вага має бути числом від 0 до 1000. Для власної ваги лиши 0.');
    Object.assign(o, { sets, reps, weight: w });
  } else {
    const du = blank('duration') ? 0 : num(fd.get('duration')), di = blank('distance') ? 0 : num(fd.get('distance'));
    if (!(du >= 0) || !(di >= 0)) return fail('Тривалість і дистанція мають бути числами.');
    if (!(du > 0) && !(di > 0)) return fail('Вкажи тривалість або дистанцію.');
    Object.assign(o, { duration: du, distance: di });
  }
  const id = f.dataset.id;
  if (id) { const i = state.entries.findIndex(e => e.id === id); if (i >= 0) { const old = state.entries[i]; state.entries[i] = { id: old.id, ts: old.ts, ...o }; } }
  else state.entries.push({ id: uid(), ts: Date.now(), ...o });
  ui.lastType = type; ui.date = date; save();
  const saved = id ? state.entries.find(e => e.id === id) : state.entries[state.entries.length - 1];
  const pr = !!saved && isPR(saved);
  closeSheet(); render(); toast(pr ? 'Новий рекорд!' : id ? 'Зміни збережено' : 'Вправу додано'); ding(); if (pr) setTimeout(ding, 260); buzz();
  if (!id && type === 'strength' && state.settings.restSec > 0) restStart(state.settings.restSec);
}

/* ---------- таймер відпочинку ---------- */
let rest = null;
function beep() {
  const c = actx; if (!c || !state.settings.sound || c.state !== 'running') return;
  const t = c.currentTime; [0, .22, .44].forEach(d => tone(c, c.destination, 'sine', 880, 880, t + d, 0.01, 0.25, 0.15));
}
function restStop() { if (rest) { clearInterval(rest.iv); rest = null; } const el = $('#rest'); if (el) el.hidden = true; }
function restTick() {
  if (!rest) return;
  const left = Math.ceil((rest.end - Date.now()) / 1000), el = $('#rest');
  if (left <= 0) { restStop(); beep(); buzz(); toast('Відпочинок завершено. Наступний підхід!'); return; }
  if (!el) return;
  el.hidden = false; $('#restT').textContent = `${Math.floor(left / 60)}:${pad(left % 60)}`;
  el.style.setProperty('--p', Math.min(100, (1 - left / rest.total) * 100) + '%');
}
function restStart(sec) { restStop(); rest = { end: Date.now() + sec * 1000, total: sec, iv: setInterval(restTick, 250) }; restTick(); }

/* ---------- збереження профілю ---------- */
function resizeImage(file, size = 320) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = size;
      const s = Math.min(img.naturalWidth, img.naturalHeight);
      c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); };
    img.src = url;
  });
}
function submitProfile(f) {
  const fd = new FormData(f), err = $('#formErr');
  const fail = m => { err.textContent = m; err.hidden = false; err.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  const name = String(fd.get('name') || '').trim(), height = num(fd.get('height')), weight = num(fd.get('weight'));
  const gw = String(fd.get('goalWeight') || '').trim(), goalW = gw ? num(gw) : null, birth = String(fd.get('birth') || '');
  if (!name) return fail('Вкажи імʼя.');
  if (!(height >= 80 && height <= 250)) return fail('Зріст має бути від 80 до 250 см.');
  if (!(weight >= 20 && weight <= 400)) return fail('Вага має бути від 20 до 400 кг.');
  if (goalW !== null && !(goalW >= 20 && goalW <= 400)) return fail('Цільова вага має бути від 20 до 400 кг.');
  if (birth) { const a = ageFrom(birth); if (!isISO(birth) || !(a >= 5 && a <= 110)) return fail('Перевір дату народження.'); }
  const old = state.profile;
  state.profile = {
    name, photo: ui.form.photo || '', sex: fd.get('sex') || '', birth, height, goalWeight: goalW,
    goal: GOALS[fd.get('goal')] ? fd.get('goal') : 'fit', level: LEVELS[fd.get('level')] ? fd.get('level') : 'beginner',
    weekGoal: Math.min(7, Math.max(1, parseInt(fd.get('weekGoal'), 10) || 3)), createdAt: old ? old.createdAt : Date.now()
  };
  if (!old || latestWeight() !== weight) state.weights[todayISO()] = weight;
  save(); requestPersist();
  ui.editProfile = false; ui.tab = old ? 'profile' : 'diary'; ui.date = todayISO();
  render(true); toast(old ? 'Профіль оновлено' : `Вітаю, ${name}!`); ding();
}

/* ---------- резервні копії ---------- */
async function exportData() {
  await flush();
  const data = JSON.stringify({ app: 'sport-diary', version: 1, exportedAt: new Date().toISOString(), state }, null, 2);
  const name = `sport-diary-${todayISO()}.json`;
  const done = () => { state.lastBackup = Date.now(); save(); if (ui.tab === 'profile' || ui.tab === 'diary') render(); toast('Копію збережено'); };
  try {
    const file = new File([data], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Спортивний щоденник — копія' }); return done(); }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000); done();
}

/* =====================================================================
   Події
   ===================================================================== */
let deferredPrompt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; if (state.profile && (ui.tab === 'profile' || ui.tab === 'diary') && !sheetOpen) render(); });
addEventListener('appinstalled', () => { deferredPrompt = null; toast('Додаток встановлено'); if (state.profile) render(); });

const actions = {
  tab: el => { ui.tab = el.dataset.tab; ui.editProfile = false; closeSheet(); render(true); },
  pick: el => { ui.date = el.dataset.date; render(); },
  today: () => { ui.date = todayISO(); render(); },
  week: el => { ui.date = addDays(ui.date, 7 * Number(el.dataset.n)); render(); },
  add: () => openEntrySheet(null),
  edit: el => openEntrySheet(el.dataset.id),
  'close-sheet': () => closeSheet(),
  chip: el => { $('#exName').value = el.dataset.name; updateChips(); updateHint(); },
  applyHint: el => {
    const e = state.entries.find(x => x.id === el.dataset.id); if (!e) return;
    const set = (n, v) => { const i = $(`#entryForm [name="${n}"]`); if (i && v != null) i.value = v ? String(v).replace('.', ',') : (n === 'weight' ? '0' : ''); };
    if (e.type === 'strength') { set('sets', e.sets); set('reps', e.reps); set('weight', e.weight); } else { set('duration', e.duration); set('distance', e.distance); }
  },
  delete: el => { if (!confirm('Видалити цей запис?')) return; state.entries = state.entries.filter(e => e.id !== el.dataset.id); save(); closeSheet(); render(); toast('Запис видалено'); },
  copyLast: el => {
    const src = entriesOn(el.dataset.from); let ts = Date.now();
    src.forEach(e => state.entries.push({ ...e, id: uid(), ts: ts++, date: ui.date }));
    save(); render(); toast('Тренування скопійовано'); ding();
  },
  restAdd: el => { if (!rest) return; rest.end += Number(el.dataset.n) * 1000; rest.total = Math.max(rest.total, Math.ceil((rest.end - Date.now()) / 1000)); restTick(); },
  restSkip: () => restStop(),
  period: el => { ui.period = Number(el.dataset.n); render(); },
  metric: el => { ui.metric = el.dataset.m; render(); },
  editProfile: () => { ui.editProfile = true; render(true); },
  cancelEdit: () => { ui.editProfile = false; render(true); },
  export: () => exportData(),
  install: async () => { if (!deferredPrompt) return; deferredPrompt.prompt(); try { await deferredPrompt.userChoice; } catch (e) {} deferredPrompt = null; render(); },
  dismissInstall: () => { state.settings.installHintDismissed = true; save(); render(); },
  snoozeBackup: () => { state.settings.backupSnoozeUntil = Date.now() + 7 * 864e5; save(); render(); },
  reset: async () => {
    if (!confirm('Видалити профіль і всі записи з цього пристрою? Цю дію не можна скасувати.')) return;
    if (!confirm('Точно видалити? Якщо немає резервної копії, відновити дані буде неможливо.')) return;
    state = defaultState(); await flush(); ui.tab = 'diary'; ui.date = todayISO(); render(true);
  }
};
const changes = {
  jump: el => { if (isISO(el.value)) { ui.date = el.value; render(); } },
  weight: el => {
    const raw = el.value.trim();
    if (raw === '') { delete state.weights[ui.date]; save(); render(); return; }
    const v = num(raw);
    if (!(v >= 20 && v <= 400)) { toast('Вага має бути від 20 до 400 кг'); render(); return; }
    state.weights[ui.date] = v; save(); render(); toast('Вагу збережено');
  },
  exercise: el => { ui.exercise = el.value; render(); },
  restSec: el => { state.settings.restSec = Number(el.value); save(); },
  sound: el => { state.settings.sound = el.checked; save(); if (el.checked) { getCtx(); ding(); } },
  entryType: el => { $('.sheet').dataset.type = el.value; updateChips(); updateHint(); },
  photo: async el => {
    const f = el.files && el.files[0]; if (!f) return;
    try { ui.form.photo = await resizeImage(f); $('#photoPrev').innerHTML = `<img src="${esc(ui.form.photo)}" alt="">`; }
    catch (e) { toast('Не вдалося прочитати фото'); }
    el.value = '';
  },
  import: async el => {
    const f = el.files && el.files[0]; el.value = ''; if (!f) return;
    try {
      const j = JSON.parse(await f.text()), s = normalize(j.state || j);
      if (!s.profile && !s.entries.length) throw new Error('empty');
      if (!confirm(`Замінити поточні дані копією? У ній ${s.entries.length} ${plural(s.entries.length, ['запис', 'записи', 'записів'])}.`)) return;
      state = s; state.updatedAt = Date.now(); await flush();
      ui.editProfile = false; ui.date = todayISO(); render(true); toast('Дані відновлено');
    } catch (e) { toast('Не вдалося прочитати файл копії'); }
  }
};
document.addEventListener('click', e => { const t = e.target.closest('[data-act]'); if (t && actions[t.dataset.act]) actions[t.dataset.act](t, e); });
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.row-e[data-act]')) { e.preventDefault(); e.target.click(); }
  if (e.key === 'Escape' && sheetOpen) closeSheet();
});
document.addEventListener('change', e => { const t = e.target.closest('[data-change]'); if (t && changes[t.dataset.change]) changes[t.dataset.change](t, e); });
document.addEventListener('input', e => { if (e.target.id === 'exName') { updateChips(); updateHint(); } });
document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'profileForm') submitProfile(e.target);
  else if (e.target.id === 'entryForm') submitEntry(e.target);
});
document.addEventListener('focusin', e => {
  if (e.target.closest && e.target.closest('.sheet') && e.target.matches('input')) setTimeout(() => { try { e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (x) {} }, 320);
});

/* клавіатура на iOS/Android: піднімаємо шит над нею */
function setupViewport() {
  const vv = window.visualViewport; if (!vv) return;
  const up = () => {
    const kb = Math.max(0, innerHeight - vv.height - vv.offsetTop), r = document.documentElement.style;
    r.setProperty('--kb', kb + 'px'); r.setProperty('--vvh', vv.height + 'px');
  };
  vv.addEventListener('resize', up); vv.addEventListener('scroll', up); up();
}

/* =====================================================================
   Заставка і запуск
   ===================================================================== */
function setThemeColor(c) { const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', c); }

function runSplash() {
  const sp = $('#splash'), reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let started = false, finished = false, timer = null;
  const finish = () => {
    if (finished) return; finished = true; clearTimeout(timer);
    sp.classList.add('out'); setThemeColor('#14171A');
    setTimeout(() => { sp.remove(); showApp(); }, 480);
  };
  const go = withSound => {
    if (started) { finish(); return; }              // повторний дотик — пропустити
    started = true; sp.classList.remove('idle'); sp.classList.add('play');
    if (withSound && state.settings.sound) playIntro();
    timer = setTimeout(finish, reduced ? 700 : 3000);
  };
  sp.addEventListener('click', () => go(true));
  sp.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(true); } });
  if (!state.settings.sound) { go(false); return; }
  const c = getCtx();                                // у встановленому додатку браузер іноді дозволяє автозвук
  if (c && c.state === 'running') go(true);
}

function showApp() {
  $('#app').hidden = false;
  if (!$('#rest')) document.body.insertAdjacentHTML('beforeend', '<div id="rest" hidden><span id="restT">0:00</span><button data-act="restAdd" data-n="-15" aria-label="Мінус 15 секунд">−15</button><button data-act="restAdd" data-n="15" aria-label="Плюс 15 секунд">+15</button><button data-act="restSkip">Пропустити</button></div>');
  $$('[data-ic]').forEach(s => { s.innerHTML = ic(s.dataset.ic); });
  render(true);
  if (state.profile) requestPersist();
}

async function init() {
  let a = null, b = null;
  try { a = await idbGet(); } catch (e) {}
  try { b = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) {}
  const cands = [a, b].filter(x => x && typeof x === 'object').sort((x, y) => (y.updatedAt || 0) - (x.updatedAt || 0));
  state = normalize(cands[0]);
  if (cands.length && (!a || (a.updatedAt || 0) < state.updatedAt || !b || (b.updatedAt || 0) < state.updatedAt)) flush();   // «лікуємо» застаріле сховище
  setupViewport();
  runSplash();
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
init();

})();
