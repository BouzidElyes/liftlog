// Profile: body data, calorie & macro targets (Mifflin-St Jeor), settings, sync and account.
import { store } from '../store.js';
import { api, auth } from '../api.js';
import { icon } from '../icons.js';
import { $, bind, esc, num, parseNum, toast, confirmDialog, timeAgo, fmtDuration } from '../ui.js';
import { profile, suggestTargets, ACTIVITY, GOALS, bmr } from '../fitness.js';

export function render(root, _params, ctx) {
  const p = profile();
  const s = suggestTargets(p);
  const theme = document.documentElement.dataset.theme;
  const lastSync = store.getKV('lastSync');
  const user = store.user || {};

  root.innerHTML = `
    <div class="page-head"><div><div class="eyebrow">Profile</div><h1>${esc(user.name || 'Your profile')}</h1>
      <div class="small muted">${esc(user.email || '')}</div></div></div>

    <form class="card" data-submit="saveBody" id="body-form">
      <div class="card-head"><h2>About you</h2></div>
      <div class="form-grid">
        <div class="field"><label>Sex</label><select class="input" name="sex">
          <option value="male" ${p.sex === 'male' ? 'selected' : ''}>Male</option>
          <option value="female" ${p.sex === 'female' ? 'selected' : ''}>Female</option></select></div>
        <div class="field"><label>Age</label><input class="input" name="age" type="number" inputmode="numeric" min="12" max="100" value="${p.age}"></div>
        <div class="field"><label>Height (cm)</label><input class="input" name="height" type="number" inputmode="decimal" min="100" max="250" value="${p.height}"></div>
        <div class="field"><label>Weight (kg)</label><input class="input" name="weight" type="number" inputmode="decimal" step="0.1" min="30" max="300" value="${p.weight}"></div>
      </div>
      <div class="field"><label>Activity level</label><select class="input" name="activity">
        ${ACTIVITY.map(([v, l]) => `<option value="${v}" ${v === p.activity ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label>Goal</label><select class="input" name="goal">
        ${Object.entries(GOALS).map(([k, [l]]) => `<option value="${k}" ${k === p.goal ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="offline-note">Estimated maintenance: <b class="num">${num(s.tdee)} kcal</b> (BMR ${num(bmr(p))} kcal, Mifflin-St Jeor).
        Suggested target for your goal: <b class="num">${num(s.kcal)} kcal</b> · P ${s.p} g · C ${s.c} g · F ${s.f} g.</div>
      <div class="btn-row mt"><button class="btn" type="submit">Save</button>
        <button class="btn primary" type="button" data-act="useSuggested">Save & use suggested targets</button></div>
    </form>

    <form class="card" data-submit="saveTargets">
      <div class="card-head"><h2>Daily targets</h2></div>
      <div class="form-grid">
        <div class="field"><label>Calories (kcal)</label><input class="input" name="kcal" type="number" inputmode="numeric" min="800" max="8000" value="${p.targets.kcal}"></div>
        <div class="field"><label>Protein (g)</label><input class="input" name="p" type="number" inputmode="numeric" min="0" max="600" value="${p.targets.p}"></div>
        <div class="field"><label>Carbs (g)</label><input class="input" name="c" type="number" inputmode="numeric" min="0" max="1000" value="${p.targets.c}"></div>
        <div class="field"><label>Fat (g)</label><input class="input" name="f" type="number" inputmode="numeric" min="0" max="400" value="${p.targets.f}"></div>
      </div>
      <div class="small muted" id="t-check"></div>
      <button class="btn block mt" type="submit">Save targets</button>
    </form>

    <div class="card">
      <div class="card-head"><h2>Settings</h2></div>
      <div class="row"><div class="grow"><div class="title">Theme</div></div>
        <div class="seg"><button class="${theme === 'dark' ? 'active' : ''}" data-act="theme" data-t="dark">${icon('moon')} Dark</button>
          <button class="${theme === 'light' ? 'active' : ''}" data-act="theme" data-t="light">${icon('sun')} Light</button></div></div>
      <div class="row"><div class="grow"><div class="title">Default rest time</div><div class="sub">Used for exercises added during a workout</div></div>
        <select class="input" style="width:auto" data-ch="rest">${[45, 60, 90, 120, 150, 180, 240].map((v) => `<option value="${v}" ${v === p.restSec ? 'selected' : ''}>${fmtDuration(v)}</option>`).join('')}</select></div>
      <div class="row"><div class="grow"><div class="title">Sync</div>
        <div class="sub">${!navigator.onLine ? 'Offline: changes are kept on this device' : store.pending ? `${store.pending} change(s) waiting` : 'Everything is synced'}${lastSync ? ` · last sync ${timeAgo(lastSync)}` : ''}</div></div>
        <button class="btn sm" data-act="sync">${icon('refresh')} Sync now</button></div>
      <div class="row"><div class="grow"><div class="title">Food database</div>
        <div class="sub">${num(store.foods.length)} foods saved on this device for offline search</div></div>
        <button class="btn sm" data-act="foods">${icon('refresh')} Update</button></div>
    </div>

    <div class="card">
      <div class="card-head"><h2>Account</h2></div>
      <form data-submit="saveName" style="display:flex;gap:8px;margin-bottom:14px">
        <input class="input" name="name" value="${esc(user.name || '')}" placeholder="First name" maxlength="60" aria-label="First name">
        <button class="btn" type="submit">Save</button></form>
      <details><summary class="link" style="cursor:pointer">Change password</summary>
        <form data-submit="password" class="mt">
          <div class="field"><label>Current password</label><input class="input" name="current" type="password" autocomplete="current-password"></div>
          <div class="field"><label>New password</label><input class="input" name="new" type="password" minlength="8" autocomplete="new-password" placeholder="At least 8 characters"></div>
          <button class="btn block" type="submit">Update password</button>
        </form></details>
      <div class="divider"></div>
      <button class="btn block danger" data-act="logout">${icon('logout')} Log out</button>
    </div>
    <p class="tiny faint" style="text-align:center">LiftLog · food data from generic reference tables & Open Food Facts (ODbL)</p>
  `;

  const checkTargets = (form) => {
    const d = Object.fromEntries(new FormData(form));
    const fromMacros = (parseNum(d.p) || 0) * 4 + (parseNum(d.c) || 0) * 4 + (parseNum(d.f) || 0) * 9;
    $('#t-check', root).textContent = `Your macros add up to ${num(fromMacros)} kcal.`;
  };
  checkTargets(root.querySelector('[data-submit="saveTargets"]'));
  root.querySelector('[data-submit="saveTargets"]').addEventListener('input', (e) => checkTargets(e.currentTarget));

  const readBody = () => {
    const d = Object.fromEntries(new FormData($('#body-form', root)));
    return {
      sex: d.sex,
      age: Math.round(parseNum(d.age) || p.age),
      height: parseNum(d.height) || p.height,
      weight: parseNum(d.weight) || p.weight,
      activity: Number(d.activity),
      goal: d.goal,
    };
  };

  bind(root, {
    async saveBody() {
      await store.save('profile', { ...profile(), ...readBody() });
      toast('Profile saved');
      ctx.refresh();
    },
    async useSuggested() {
      const next = { ...profile(), ...readBody() };
      const t = suggestTargets(next);
      next.targets = { kcal: t.kcal, p: t.p, c: t.c, f: t.f };
      await store.save('profile', next);
      toast(`Target set to ${num(t.kcal)} kcal`);
      ctx.refresh();
    },
    async saveTargets(form) {
      const d = Object.fromEntries(new FormData(form));
      const t = { kcal: parseNum(d.kcal), p: parseNum(d.p), c: parseNum(d.c), f: parseNum(d.f) };
      if (!(t.kcal >= 800 && t.kcal <= 8000)) { toast('Calories must be between 800 and 8000', 'error'); return; }
      if ([t.p, t.c, t.f].some((v) => v == null || v < 0)) { toast('Enter all three macros', 'error'); return; }
      await store.save('profile', { ...profile(), targets: t });
      toast('Targets saved');
      ctx.refresh();
    },
    theme(el) { ctx.setTheme(el.dataset.t); ctx.refresh(); },
    async rest(el) { await store.save('profile', { ...profile(), restSec: Number(el.value) }); toast('Default rest saved'); },
    async sync() {
      if (!navigator.onLine) { toast('You are offline', 'error'); return; }
      await store.sync();
      toast(store.pending ? 'Some changes could not be synced' : 'All data synced');
      ctx.refresh();
    },
    async foods() {
      if (!navigator.onLine) { toast('You are offline', 'error'); return; }
      await store.loadFoods(true);
      toast('Food database updated');
      ctx.refresh();
    },
    async saveName(form) {
      const name = new FormData(form).get('name').trim();
      try {
        const res = await api('/api/auth/me', { method: 'PATCH', body: { name } });
        auth.set(null, res.user);
        store.user = res.user;
        toast('Name saved');
        ctx.refresh();
      } catch (e) { toast(e.message, 'error'); }
    },
    async password(form) {
      const d = Object.fromEntries(new FormData(form));
      if ((d.new || '').length < 8) { toast('New password must be at least 8 characters', 'error'); return; }
      try {
        await api('/api/auth/password', { method: 'POST', body: d });
        form.reset();
        toast('Password updated');
      } catch (e) { toast(e.message, 'error'); }
    },
    async logout() {
      if (store.pending) {
        if (navigator.onLine) await store.sync();
        if (store.pending && !(await confirmDialog(`${store.pending} change(s) are not synced yet. They stay on this device and will sync the next time you log in here. Log out anyway?`, { ok: 'Log out', danger: true }))) return;
      }
      ctx.logout();
    },
  });
}
