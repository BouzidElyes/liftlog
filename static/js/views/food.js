// Daily food diary + macro dashboard.
import { store } from '../store.js';
import { icon } from '../icons.js';
import { bind, esc, num, dayKey, addDays, relDay, fmtDay, toast } from '../ui.js';
import { ring, macroBars } from '../charts.js';
import { profile, entriesOn, sumMacros, entryMacros } from '../fitness.js';
import { pickFood, MEALS } from './pickers.js';

let date = dayKey();

export function guessMeal() {
  const h = new Date().getHours() + new Date().getMinutes() / 60;
  return h < 10.5 ? 'breakfast' : h < 15 ? 'lunch' : h >= 18.5 && h < 22.5 ? 'dinner' : 'snacks';
}

/** Turn a picked food into a diary entry. */
export async function logFood(res, day) {
  const f = res.food;
  return store.save('entry', {
    date: day, meal: res.meal || guessMeal(),
    name: f.name, brand: f.brand || '', foodId: f.id,
    per100: { kcal: f.kcal, p: f.p, c: f.c, f: f.f },
    serving: f.serving || null,
    grams: res.grams,
    createdAt: Date.now(),
  });
}

export function render(root, _params, ctx, query) {
  if (query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date)) date = query.date;
  const p = profile();
  const entries = entriesOn(date);
  const totals = sumMacros(entries);
  const left = p.targets.kcal - totals.kcal;
  const yesterday = entriesOn(addDays(date, -1));
  // drop a ?date= query so the in-memory date wins on the next render
  const reload = () => (location.hash.includes('?') ? (location.hash = '#/food') : ctx.refresh());

  root.innerHTML = `
    <div class="date-nav">
      <button class="icon-btn" data-act="day" data-d="-1" aria-label="Previous day">${icon('left')}</button>
      <div style="text-align:center;flex:1"><h2>${esc(relDay(date))}</h2>
        <div class="tiny muted">${esc(fmtDay(date, { weekday: 'long', day: 'numeric', month: 'long' }))}</div></div>
      <button class="icon-btn" data-act="day" data-d="1" aria-label="Next day">${icon('right')}</button>
    </div>
    ${date !== dayKey() ? '<div style="text-align:center;margin:-6px 0 12px"><button class="link small" data-act="today">Back to today</button></div>' : ''}

    <div class="card">
      <div class="macro-dash">${ring(totals.kcal, p.targets.kcal)}${macroBars(totals, p.targets)}</div>
      <div class="grid-3 mt">
        <div class="stat"><div class="label">Target</div><div class="value num" style="font-size:18px">${num(p.targets.kcal)}</div></div>
        <div class="stat"><div class="label">Eaten</div><div class="value num" style="font-size:18px">${num(totals.kcal)}</div></div>
        <div class="stat"><div class="label">${left >= 0 ? 'Left' : 'Over'}</div><div class="value num" style="font-size:18px;color:${left >= 0 ? 'var(--green-ink)' : 'var(--red)'}">${num(Math.abs(left))}</div></div>
      </div>
    </div>

    ${MEALS.map(([key, label]) => {
      const list = entries.filter((e) => e.meal === key);
      const t = sumMacros(list);
      const yList = yesterday.filter((e) => e.meal === key);
      return `
      <div class="card">
        <div class="meal-head"><h3>${label}</h3><span class="kcal num">${num(t.kcal)} kcal</span></div>
        ${list.length ? `<div class="list mt">${list.map((e) => {
          const m = entryMacros(e);
          return `<button class="row" data-act="edit" data-id="${esc(e.id)}">
            <div class="grow"><div class="title">${esc(e.name)}</div>
              <div class="sub">${num(e.grams)} g${e.brand ? ' · ' + esc(e.brand) : ''} · P ${num(m.p)} · C ${num(m.c)} · F ${num(m.f)}</div></div>
            <b class="num">${num(m.kcal)}</b></button>`;
        }).join('')}</div>` : ''}
        <div class="btn-row mt">
          <button class="btn sm" data-act="add" data-meal="${key}">${icon('plus')} Add food</button>
          ${!list.length && yList.length ? `<button class="btn sm ghost" data-act="copy" data-meal="${key}">${icon('copy')} Same as yesterday</button>` : ''}
        </div>
      </div>`;
    }).join('')}

    <a class="card row" href="#/foods" style="display:flex;padding:14px 16px;margin-top:12px">
      ${icon('book')}<div class="grow"><div class="title">My foods & recipes</div><div class="sub">Create foods and recipes with automatic macros</div></div>${icon('right')}</a>
  `;

  bind(root, {
    day(el) { date = addDays(date, Number(el.dataset.d)); reload(); },
    today() { date = dayKey(); reload(); },
    async add(el) {
      const res = await pickFood({ meal: el.dataset.meal, showMeal: true });
      if (!res) return;
      await logFood(res, date);
      toast(`${res.food.name} added`);
      ctx.refresh();
    },
    async edit(el) {
      const e = store.get('entry', el.dataset.id);
      if (!e) return;
      const food = { id: e.foodId, name: e.name, brand: e.brand, kcal: e.per100.kcal, p: e.per100.p, c: e.per100.c, f: e.per100.f, serving: e.serving };
      const res = await pickFood({ food, grams: e.grams, meal: e.meal, showMeal: true, confirmLabel: 'Save', allowDelete: true, title: 'Edit entry' });
      if (!res) return;
      if (res.delete) {
        await store.remove('entry', e.id);
        toast('Entry removed');
      } else {
        await store.save('entry', { ...e, grams: res.grams, meal: res.meal });
      }
      ctx.refresh();
    },
    async copy(el) {
      const list = yesterday.filter((e) => e.meal === el.dataset.meal);
      for (const e of list) {
        const { id, ...rest } = e;
        await store.save('entry', { ...rest, date, createdAt: Date.now() });
      }
      toast(`${list.length} item${list.length > 1 ? 's' : ''} copied`);
      ctx.refresh();
    },
  });
}
