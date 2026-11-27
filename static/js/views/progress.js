// Progress: strength curve per exercise, body weight, weekly volume and calories.
import { store } from '../store.js';
import { icon } from '../icons.js';
import { $, bind, esc, num, parseNum, dayKey, addDays, fromKey, fmtDay, relDay, modal, toast, confirmDialog } from '../ui.js';
import { lineChart, barChart } from '../charts.js';
import { workouts, exerciseSessions, workoutVolume, bodyWeights, sumMacros, profile, round1 } from '../fitness.js';
import { exerciseName } from '../exercises.js';

const sel = { ex: null, metric: 'e1rm', range: '90' };
const METRICS = { e1rm: ['Est. 1RM', 'best1rm'], weight: ['Max weight', 'maxW'], volume: ['Volume', 'volume'] };

function mondayOf(key) {
  const d = fromKey(key);
  return addDays(key, -((d.getDay() + 6) % 7));
}

export function render(root, _params, ctx) {
  const all = workouts();
  const counts = new Map();
  for (const w of all) for (const ex of w.exercises) counts.set(ex.exerciseId, (counts.get(ex.exerciseId) || 0) + 1);
  const names = new Map();
  for (const w of all) for (const ex of w.exercises) if (!names.has(ex.exerciseId)) names.set(ex.exerciseId, ex.name);
  const exIds = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
  if (!exIds.includes(sel.ex)) sel.ex = exIds[0] || null;

  const sessions = sel.ex ? exerciseSessions(sel.ex) : [];
  const best = sessions.reduce((b, s) => ({ maxW: Math.max(b.maxW, s.maxW), best1rm: Math.max(b.best1rm, s.best1rm), volume: Math.max(b.volume, s.volume) }), { maxW: 0, best1rm: 0, volume: 0 });

  const bws = bodyWeights();
  const since = sel.range === 'all' ? '0000' : addDays(dayKey(), -Number(sel.range));
  const bwRange = bws.filter((b) => b.date >= since);
  const bwChange = bwRange.length > 1 ? bwRange[bwRange.length - 1].kg - bwRange[0].kg : null;

  // Weekly buckets, last 8 weeks (Monday start)
  const thisMonday = mondayOf(dayKey());
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(thisMonday, -7 * (7 - i)));
  const volByWeek = new Map(weeks.map((w) => [w, 0]));
  for (const w of all) {
    const m = mondayOf(w.date);
    if (volByWeek.has(m)) volByWeek.set(m, volByWeek.get(m) + workoutVolume(w));
  }
  const entries = store.list('entry');
  const kcalByDay = new Map();
  for (const e of entries) {
    if (e.date < weeks[0]) continue;
    kcalByDay.set(e.date, (kcalByDay.get(e.date) || 0) + sumMacros([e]).kcal);
  }
  const kcalWeeks = weeks.map((w) => {
    const days = [];
    for (let i = 0; i < 7; i++) { const k = addDays(w, i); if (kcalByDay.has(k)) days.push(kcalByDay.get(k)); }
    return days.length ? days.reduce((a, b) => a + b, 0) / days.length : 0;
  });
  const wkLabel = (k) => fromKey(k).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

  root.innerHTML = `
    <div class="page-head"><div><div class="eyebrow">Progress</div><h1>Your progress</h1></div></div>

    <div class="card">
      <div class="card-head wrap"><h2>${icon('dumbbell')} Strength</h2>
        <div class="seg">${Object.entries(METRICS).map(([k, [l]]) => `<button class="${k === sel.metric ? 'active' : ''}" data-act="metric" data-k="${k}">${l}</button>`).join('')}</div></div>
      ${exIds.length ? `
        <select class="input" data-ch="ex" aria-label="Exercise">${exIds.map((id) => `<option value="${esc(id)}" ${id === sel.ex ? 'selected' : ''}>${esc(exerciseName(id, names.get(id)))} (${counts.get(id)})</option>`).join('')}</select>
        <div id="ex-chart" class="mt"></div>
        <div class="grid-2 mt">
          <div class="stat"><div class="label">Heaviest weight</div><div class="value num">${num(best.maxW, 1)}<small> kg</small></div></div>
          <div class="stat"><div class="label">Best est. 1RM</div><div class="value num">${num(best.best1rm, 1)}<small> kg</small></div></div>
          <div class="stat"><div class="label">Best session volume</div><div class="value num">${num(best.volume)}<small> kg</small></div></div>
          <div class="stat"><div class="label">Sessions</div><div class="value num">${sessions.length}</div></div>
        </div>
        <div class="table-wrap mt"><table class="simple">
          <thead><tr><th>Date</th><th>Best set</th><th>Est. 1RM</th><th>Volume</th></tr></thead>
          <tbody>${sessions.slice(-8).reverse().map((s) => {
            const top = s.sets.reduce((a, b) => (b.w > a.w || (b.w === a.w && b.r > a.r) ? b : a), s.sets[0]);
            return `<tr><td><a class="link" href="#/session/${s.workoutId}">${esc(fmtDay(s.date, { day: 'numeric', month: 'short' }))}</a></td>
              <td class="num">${num(top.w, 1)} × ${top.r}</td><td class="num">${num(s.best1rm, 1)}</td><td class="num">${num(s.volume)}</td></tr>`;
          }).join('')}</tbody></table></div>`
      : '<div class="empty small">Finish a workout to see your strength curves here.</div>'}
    </div>

    <div class="card">
      <div class="card-head wrap"><h2>${icon('scale')} Body weight</h2>
        <button class="btn sm primary" data-act="weigh">${icon('plus')} Log weight</button></div>
      <div class="row-between wrap">
        <div>${bws.length ? `<span class="big-num num">${num(bws[bws.length - 1].kg, 1)}</span> <span class="muted">kg</span>
          ${bwChange !== null ? `<span class="badge ${bwChange <= 0 ? '' : 'accent'} num" style="margin-left:6px">${bwChange > 0 ? '+' : ''}${num(bwChange, 1)} kg</span>` : ''}` : ''}</div>
        <div class="seg">${[['30', '1M'], ['90', '3M'], ['365', '1Y'], ['all', 'All']].map(([k, l]) => `<button class="${k === sel.range ? 'active' : ''}" data-act="range" data-k="${k}">${l}</button>`).join('')}</div>
      </div>
      <div id="bw-chart" class="mt"></div>
      ${bws.length ? `<details class="mt"><summary class="link small" style="cursor:pointer">All weigh-ins (${bws.length})</summary>
        <div class="list">${[...bws].reverse().slice(0, 60).map((b) => `<div class="row"><div class="grow">${esc(relDay(b.date))}</div>
          <b class="num">${num(b.kg, 1)} kg</b><button class="icon-btn" data-act="delBw" data-id="${esc(b.id)}" aria-label="Delete">${icon('trash')}</button></div>`).join('')}</div></details>` : ''}
    </div>

    <div class="card">
      <div class="card-head"><h2>${icon('chart')} Weekly training volume</h2></div>
      <div id="vol-chart"></div>
    </div>

    <div class="card">
      <div class="card-head"><h2>${icon('flame')} Average calories per day</h2><span class="tiny muted">dashed line = target</span></div>
      <div id="kcal-chart"></div>
    </div>`;

  if (sel.ex) {
    const [label, key] = METRICS[sel.metric];
    lineChart($('#ex-chart', root), {
      points: sessions.map((s) => ({ x: s.startedAt, y: round1(s[key]) })),
      unit: 'kg', fmt: (v) => num(v, sel.metric === 'volume' ? 0 : 1), emptyText: `No ${label.toLowerCase()} data yet`,
    });
  }
  lineChart($('#bw-chart', root), {
    points: bwRange.map((b) => ({ x: fromKey(b.date).getTime(), y: b.kg })),
    color: 'var(--carbs)', unit: 'kg', emptyText: 'Log your body weight to see the trend.',
  });
  barChart($('#vol-chart', root), {
    bars: weeks.map((w) => ({ label: wkLabel(w), value: Math.round(volByWeek.get(w)), tip: 'Week of ' + wkLabel(w) })),
    unit: 'kg', fmt: (v) => (v >= 1000 ? num(v / 1000, 1) + 'k' : num(v)),
  });
  barChart($('#kcal-chart', root), {
    bars: weeks.map((w, i) => ({ label: wkLabel(w), value: Math.round(kcalWeeks[i]), tip: 'Week of ' + wkLabel(w) })),
    color: 'var(--green)', unit: 'kcal', target: profile().targets.kcal,
  });

  bind(root, {
    ex(el) { sel.ex = el.value; ctx.refresh(); },
    metric(el) { sel.metric = el.dataset.k; ctx.refresh(); },
    range(el) { sel.range = el.dataset.k; ctx.refresh(); },
    weigh() { quickWeighIn(() => ctx.refresh()); },
    async delBw(el) {
      if (!(await confirmDialog('Delete this weigh-in?', { ok: 'Delete', danger: true }))) return;
      await store.remove('bodyweight', el.dataset.id);
      ctx.refresh();
    },
  });
}

/** Dialog to log body weight (one entry per day, re-logging replaces it). */
export function quickWeighIn(onDone) {
  const last = bodyWeights().pop();
  const m = modal({
    title: 'Log body weight',
    body: `<form id="bw-form">
      <div class="form-grid">
        <div class="field"><label for="bw-kg">Weight (kg)</label><input class="input" id="bw-kg" name="kg" type="number" inputmode="decimal" step="0.1" min="20" max="400" value="${last ? last.kg : profile().weight}"></div>
        <div class="field"><label for="bw-date">Date</label><input class="input" id="bw-date" name="date" type="date" value="${dayKey()}" max="${dayKey()}"></div>
      </div>
      <button class="btn primary block" type="submit">Save</button></form>`,
  });
  const kg = $('#bw-kg', m.el);
  setTimeout(() => { kg.focus(); kg.select(); }, 50);
  $('#bw-form', m.el).onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const v = parseNum(f.kg);
    if (!v || v < 20 || v > 400) { toast('Enter a weight between 20 and 400 kg', 'error'); return; }
    const date = f.date || dayKey();
    await store.save('bodyweight', { id: 'bw-' + date, date, kg: Math.round(v * 10) / 10 });
    // keep the profile weight up to date for calorie targets
    if (date === dayKey()) {
      const p = profile();
      await store.save('profile', { ...p, weight: Math.round(v * 10) / 10 });
    }
    m.close();
    toast('Weight saved');
    onDone?.();
  };
}
