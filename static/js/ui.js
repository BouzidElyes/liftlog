// Shared UI helpers: escaping, formatting, event binding, toasts and modals.
import { icon } from './icons.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Delegated events: data-act (click), data-in (input), data-ch (change). */
export function bind(root, handlers) {
  const call = (attr, e) => {
    const el = e.target.closest(`[${attr}]`);
    if (!el || !root.contains(el)) return;
    const fn = handlers[el.getAttribute(attr)];
    if (fn) fn(el, e);
  };
  root.onclick = (e) => call('data-act', e);
  root.oninput = (e) => call('data-in', e);
  root.onchange = (e) => call('data-ch', e);
  root.onsubmit = (e) => {
    e.preventDefault();
    const fn = handlers[e.target.getAttribute('data-submit')];
    if (fn) fn(e.target, e);
  };
}

// ---------------------------------------------------------------- numbers & dates
export function num(v, digits = 0) {
  const n = Number(v) || 0;
  return n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}
export function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}
export function parseNum(v) {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

const pad = (n) => String(n).padStart(2, '0');
export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function fromKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(key, n) {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}
export function fmtDay(key, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return fromKey(key).toLocaleDateString('en-GB', opts);
}
export function relDay(key) {
  const t = dayKey();
  if (key === t) return 'Today';
  if (key === addDays(t, -1)) return 'Yesterday';
  if (key === addDays(t, 1)) return 'Tomorrow';
  return fmtDay(key);
}
export function fmtDuration(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
export function fmtMinutes(sec) {
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}
export function timeAgo(ms) {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export function debounce(fn, ms = 200) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// ---------------------------------------------------------------- toasts
export function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; }, type === 'pr' ? 3200 : 2400);
  setTimeout(() => el.remove(), type === 'pr' ? 3600 : 2800);
}

// ---------------------------------------------------------------- modal
const openModals = [];

export function modal({ title = '', body = '', foot = '', onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head"><h2>${esc(title)}</h2>
        <button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
      <div class="modal-body"></div>
      <div class="modal-foot" ${foot ? '' : 'hidden'}></div>
    </div>`;
  const m = {
    el: wrap,
    body: $('.modal-body', wrap),
    foot: $('.modal-foot', wrap),
    setTitle(t) { $('.modal-head h2', wrap).textContent = t; },
    close() {
      if (!wrap.isConnected) return;
      wrap.remove();
      openModals.splice(openModals.indexOf(m), 1);
      onClose?.();
    },
  };
  m.body.innerHTML = body;
  m.foot.innerHTML = foot;
  wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) m.close(); });
  $('[data-close]', wrap).onclick = () => m.close();
  $('#modal-root').append(wrap);
  openModals.push(m);
  return m;
}

export function closeAllModals() {
  [...openModals].forEach((m) => m.close());
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && openModals.length) openModals[openModals.length - 1].close();
});

/** In-page confirmation (native confirm() is avoided). Resolves true/false. */
export function confirmDialog(message, { ok = 'Confirm', danger = false, title = 'Are you sure?' } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    const m = modal({
      title,
      body: `<p class="muted">${esc(message)}</p>`,
      foot: `<div class="btn-row"><button class="btn" data-no>Cancel</button>
             <button class="btn ${danger ? 'primary' : 'primary'}" data-yes ${danger ? 'style="background:var(--red);border-color:var(--red);color:#fff"' : ''}>${esc(ok)}</button></div>`,
      onClose: () => { if (!answered) resolve(false); },
    });
    $('[data-no]', m.el).onclick = () => m.close();
    $('[data-yes]', m.el).onclick = () => { answered = true; m.close(); resolve(true); };
  });
}

export function emptyState(iconName, text, extra = '') {
  return `<div class="empty">${icon(iconName)}<div>${text}</div>${extra}</div>`;
}
