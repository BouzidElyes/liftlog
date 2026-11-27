// LiftLog app entry: session handling, hash router, navigation, theme and sync status.
import { auth, api } from './api.js';
import { store } from './store.js';
import { icon } from './icons.js';
import { $, closeAllModals, toast, timeAgo } from './ui.js';
import * as authView from './views/auth.js';
import * as home from './views/home.js';
import * as train from './views/train.js';
import * as workout from './views/workout.js';
import * as history from './views/history.js';
import * as progress from './views/progress.js';
import * as food from './views/food.js';
import * as foods from './views/foods.js';
import * as profileView from './views/profile.js';

// [pattern, render, nav tab, re-render when data arrives from another device]
const ROUTES = [
  [/^\/$/, home.render, 'home', true],
  [/^\/train$/, train.renderList, 'train', true],
  [/^\/program\/([\w-]+)$/, train.renderEditor, 'train', false],
  [/^\/workout$/, workout.render, 'train', false],
  [/^\/history$/, history.render, 'history', true],
  [/^\/session\/([\w-]+)$/, history.renderSession, 'history', true],
  [/^\/progress$/, progress.render, 'progress', true],
  [/^\/food$/, food.render, 'food', true],
  [/^\/foods$/, foods.render, 'food', true],
  [/^\/recipe\/([\w-]+)$/, foods.renderRecipe, 'food', false],
  [/^\/profile$/, profileView.render, 'profile', true],
];

const TABS = [
  ['home', '#/', 'home', 'Today'],
  ['train', '#/train', 'dumbbell', 'Train'],
  ['history', '#/history', 'calendar', 'History'],
  ['food', '#/food', 'food', 'Food'],
  ['progress', '#/progress', 'chart', 'Progress'],
];

const view = $('#view');
let current = null;

export const ctx = {
  navigate(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  },
  refresh() { route(true); },
  logout,
  setTheme,
};

// ---------------------------------------------------------------- routing
function parseHash() {
  const raw = location.hash.slice(1) || '/';
  const [path, qs = ''] = raw.split('?');
  return { path, query: Object.fromEntries(new URLSearchParams(qs)) };
}

function route(isRefresh = false) {
  if (!store.user) return;
  const { path, query } = parseHash();
  let match = null;
  let entry = ROUTES[0];
  for (const r of ROUTES) {
    match = path.match(r[0]);
    if (match) { entry = r; break; }
  }
  if (!match) { location.hash = '#/'; return; }
  const scroll = window.scrollY;
  if (!isRefresh) closeAllModals();
  current = { entry, path };
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.tab === entry[2]));
  view.innerHTML = '';
  try {
    entry[1](view, match.slice(1), ctx, query);
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="card"><h2>Something went wrong</h2><p class="muted">${e.message}</p></div>`;
  }
  if (isRefresh) window.scrollTo(0, scroll);
  else window.scrollTo(0, 0);
}

window.addEventListener('hashchange', () => route());

// Re-render the current page when another device's data arrives,
// unless the user is typing or a dialog is open.
store.on((reason) => {
  if (reason === 'status') return renderSyncPill();
  if (reason === 'remote' && current?.entry[3]) {
    const typing = document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
    if (!typing && !$('#modal-root').children.length) route(true);
  }
  renderSyncPill();
});

// ---------------------------------------------------------------- chrome
function renderNav() {
  $('#nav').innerHTML = TABS.map(([tab, href, ic, label]) =>
    `<a href="${href}" data-tab="${tab}">${icon(ic)}<span>${label}</span></a>`).join('');
  $('#profile-btn').innerHTML = icon('user');
}

function renderSyncPill() {
  const pill = $('#sync-pill');
  if (!store.user) return;
  pill.classList.remove('offline', 'pending');
  if (!navigator.onLine || !store.online) {
    pill.classList.add('offline');
    pill.textContent = store.pending ? `Offline · ${store.pending}` : 'Offline';
    pill.title = 'Changes are saved on this device and will sync when you are back online.';
  } else if (store.syncing || store.pending) {
    pill.classList.add('pending');
    pill.textContent = 'Syncing';
    pill.title = `${store.pending} change(s) waiting to sync`;
  } else {
    pill.textContent = 'Synced';
    const last = store.getKV('lastSync');
    pill.title = last ? `Last synced ${timeAgo(last)}` : 'Synced';
  }
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('liftlog.theme', theme); } catch { /* ignore */ }
  document.querySelector('meta[name="theme-color"]').content = theme === 'light' ? '#f4f4f6' : '#121212';
  $('#theme-btn').innerHTML = icon(theme === 'light' ? 'moon' : 'sun');
  $('#theme-btn').setAttribute('aria-label', theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
}

$('#theme-btn').onclick = () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');

function showChrome(on) {
  $('#topbar').hidden = !on;
  $('#nav').hidden = !on;
}

// ---------------------------------------------------------------- session
async function startSession(user) {
  await store.init(user);
  showChrome(true);
  workout.initRestBar();
  if (!location.hash || location.hash === '#/login') location.hash = '#/';
  route();
  renderSyncPill();
  store.sync();
  store.loadFoods();
  if (navigator.onLine) {
    api('/api/auth/me').then(({ user: u }) => {
      auth.set(null, u);
      store.user = u;
    }).catch(() => {});
  }
}

function showAuth() {
  showChrome(false);
  $('#rest-bar').hidden = true;
  current = null;
  authView.render(view, {
    onLogin: async (token, user) => {
      auth.set(token, user);
      await startSession(user);
    },
  });
}

async function logout(expired = false) {
  auth.clear();
  store.close();
  closeAllModals();
  if (expired) toast('Your session expired. Please log in again.', 'error');
  location.hash = '';
  showAuth();
}

window.addEventListener('liftlog:unauthorized', () => logout(true));

// ---------------------------------------------------------------- connectivity
window.addEventListener('online', () => { store.online = true; renderSyncPill(); store.sync(); store.loadFoods(); });
window.addEventListener('offline', () => { store.online = false; renderSyncPill(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) store.sync(); });
setInterval(() => { if (store.user && navigator.onLine) store.sync(); }, 60000);
setInterval(renderSyncPill, 30000);

let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (current && ['/progress', '/'].includes(current.path) && !$('#modal-root').children.length) route(true);
  }, 250);
});

// ---------------------------------------------------------------- boot
renderNav();
setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('SW failed', e)));
}

if (auth.token && auth.user) startSession(auth.user);
else showAuth();
