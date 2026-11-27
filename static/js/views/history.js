// Calendar history and session detail.
import { store } from '../store.js';
import { icon } from '../icons.js';
import { bind, esc, num, plural, dayKey, fromKey, fmtDay, relDay, fmtMinutes, confirmDialog, toast } from '../ui.js';
import { workouts, workoutVolume, workoutSetCount, e1rm, PR_LABEL } from '../fitness.js';
import { startWorkout } from './workout.js';

let month = null;
let selected = null;

export function sessionRow(w) {
  return `<a class="row" href="#/session/${w.id}">
    <div class="grow"><div class="title">${esc(w.name)}</div>
      <div class="sub">${esc(relDay(w.date))} · ${plural(w.exercises.length, 'exercise')} · ${plural(workoutSetCount(w), 'set')} · ${num(workoutVolume(w))} kg</div></div>
    ${w.prs?.length ? `<span class="badge pr">${icon('trophy')} ${w.prs.length}</span>` : ''}${icon('right')}</a>`;
}

export function render(root) {
  const all = workouts();
  const byDate = new Map();
  for (const w of all) {
    if (!byDate.has(w.date)) byDate.set(w.date, []);
    byDate.get(w.date).push(w);
  }
  const today = dayKey();
  if (!month) { const d = new Date(); month = { y: d.getFullYear(), m: d.getMonth() }; }
  if (!selected) selected = today;

  const draw = () => {
    const first = new Date(month.y, month.m, 1);
    const offset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(month.y, month.m + 1, 0).getDate();
    const weeks = Math.ceil((offset + daysInMonth) / 7);
    const cells = [];
    for (let i = 0; i < weeks * 7; i++) {
      const d = new Date(month.y, month.m, 1 - offset + i);
      const key = dayKey(d);
      const ws = byDate.get(key) || [];
      cells.push(`<button data-act="day" data-k="${key}" class="${d.getMonth() !== month.m ? 'out' : ''} ${key === today ? 'today' : ''} ${ws.length ? 'has' : ''} ${key === selected ? 'sel' : ''}"
        aria-label="${fmtDay(key)}${ws.length ? ', ' + ws.length + ' workout' : ''}">${d.getDate()}${ws.length ? `<span class="dot ${ws.some((w) => w.prs?.length) ? 'pr' : ''}"></span>` : ''}</button>`);
    }
    const prefix = `${month.y}-${String(month.m + 1).padStart(2, '0')}`;
    const monthWs = all.filter((w) => w.date.startsWith(prefix));
    const dayWs = byDate.get(selected) || [];
    const vol = monthWs.reduce((s, w) => s + workoutVolume(w), 0);
    const time = monthWs.reduce((s, w) => s + (w.duration || 0), 0);
    const prs = monthWs.reduce((s, w) => s + (w.prs?.length || 0), 0);

    root.innerHTML = `
      <div class="page-head"><div><div class="eyebrow">History</div><h1>Training calendar</h1></div></div>
      <div class="card">
        <div class="cal-head">
          <button class="icon-btn" data-act="month" data-d="-1" aria-label="Previous month">${icon('left')}</button>
          <h2>${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2>
          <button class="icon-btn" data-act="month" data-d="1" aria-label="Next month">${icon('right')}</button>
        </div>
        <div class="cal">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => `<div class="dow">${d}</div>`).join('')}${cells.join('')}</div>
      </div>
      <div class="grid-3 mt">
        <div class="stat"><div class="label">Sessions</div><div class="value num">${monthWs.length}</div></div>
        <div class="stat"><div class="label">Time</div><div class="value num">${Math.round(time / 3600 * 10) / 10}<small> h</small></div></div>
        <div class="stat"><div class="label">Records</div><div class="value num">${prs}</div></div>
      </div>
      <div class="section-title"><h2>${esc(relDay(selected))}</h2></div>
      <div class="card">${dayWs.length ? `<div class="list">${dayWs.map(sessionRow).join('')}</div>`
        : `<div class="small muted">${selected > today ? 'Nothing logged yet.' : 'Rest day: no workout logged.'}</div>`}</div>
      ${monthWs.length ? `<div class="section-title"><h2>All sessions this month</h2><span class="small muted num">${num(vol)} kg lifted</span></div>
        <div class="card"><div class="list">${monthWs.map(sessionRow).join('')}</div></div>` : ''}`;
  };

  bind(root, {
    month(el) {
      const d = new Date(month.y, month.m + Number(el.dataset.d), 1);
      month = { y: d.getFullYear(), m: d.getMonth() };
      draw();
    },
    day(el) {
      selected = el.dataset.k;
      const d = fromKey(selected);
      if (d.getMonth() !== month.m) month = { y: d.getFullYear(), m: d.getMonth() };
      draw();
    },
  });
  draw();
}

export function renderSession(root, [id], ctx, query) {
  const w = store.get('workout', id);
  if (!w) {
    root.innerHTML = `<div class="card"><div class="empty">${icon('calendar')}<div>Session not found.</div><a class="link" href="#/history">Back to history</a></div></div>`;
    return;
  }
  const prsByEx = new Map();
  for (const pr of w.prs || []) {
    if (!prsByEx.has(pr.exerciseId)) prsByEx.set(pr.exerciseId, []);
    prsByEx.get(pr.exerciseId).push(pr);
  }

  root.innerHTML = `
    <a class="link small" href="#/history">${icon('left')} History</a>
    ${query.new ? `<div class="card accent pr-banner mt">
        <div class="trophy">${w.prs?.length ? '🏆' : '💪'}</div>
        <h2>${w.prs?.length ? `${w.prs.length} new personal record${w.prs.length > 1 ? 's' : ''}!` : 'Workout saved. Great job!'}</h2>
        <p class="small muted">${w.prs?.length ? 'You beat your previous best. Keep it up.' : 'Consistency is what builds strength.'}</p>
      </div>` : ''}
    <div class="page-head mt"><div>
      <div class="eyebrow">${esc(fmtDay(w.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</div>
      <h1>${esc(w.name)}</h1></div></div>
    <div class="grid-3">
      <div class="stat"><div class="label">Duration</div><div class="value num" style="font-size:18px">${fmtMinutes(w.duration || 0)}</div></div>
      <div class="stat"><div class="label">Sets</div><div class="value num">${workoutSetCount(w)}</div></div>
      <div class="stat"><div class="label">Volume</div><div class="value num">${num(workoutVolume(w))}<small> kg</small></div></div>
    </div>

    ${w.prs?.length ? `<div class="card mt"><div class="card-head"><h3>${icon('trophy')} Personal records</h3></div>
      <div class="list">${w.prs.map((pr) => `<div class="row"><div class="grow"><div class="title">${esc(pr.name)}</div>
        <div class="sub">${PR_LABEL[pr.kind]} · previous best ${num(pr.prev, 1)} kg</div></div>
        <span class="badge pr num">${num(pr.value, 1)} kg</span></div>`).join('')}</div></div>` : ''}

    ${w.exercises.map((ex) => `
      <div class="card mt">
        <div class="card-head"><h3>${esc(ex.name)}</h3>${prsByEx.has(ex.exerciseId) ? `<span class="badge pr">${icon('trophy')} PR</span>` : ''}</div>
        <div class="table-wrap"><table class="simple">
          <thead><tr><th>Set</th><th>Weight</th><th>Reps</th><th>Est. 1RM</th></tr></thead>
          <tbody>${ex.sets.map((s, i) => `<tr><td>${i + 1}</td><td class="num">${num(s.w, 2)} kg</td><td class="num">${s.r}</td><td class="num faint">${num(e1rm(s.w, s.r), 1)} kg</td></tr>`).join('')}</tbody>
        </table></div>
      </div>`).join('')}

    <div class="btn-row mt2">
      <button class="btn danger" data-act="delete">${icon('trash')} Delete</button>
      <button class="btn primary" data-act="repeat">${icon('refresh')} Repeat workout</button>
    </div>`;

  bind(root, {
    repeat() { startWorkout({ repeat: w }, ctx); },
    async delete() {
      if (!(await confirmDialog('Delete this session? Its sets will be removed from your history and charts.', { ok: 'Delete', danger: true }))) return;
      await store.remove('workout', w.id);
      toast('Session deleted');
      ctx.navigate('#/history');
    },
  });
}
