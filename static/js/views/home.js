// "Today" dashboard: start training, today's macros, weekly stats, recent PRs, body weight.
import { store } from '../store.js';
import { icon } from '../icons.js';
import { bind, esc, num, plural, dayKey, addDays, relDay, fmtDay } from '../ui.js';
import { ring, macroBars } from '../charts.js';
import { profile, sumMacros, entriesOn, workouts, workoutVolume, workoutSetCount, bodyWeights, PR_LABEL } from '../fitness.js';
import { startWorkout, nextProgramDay } from './workout.js';
import { quickWeighIn } from './progress.js';

export function render(root, _params, ctx) {
  const p = profile();
  const today = dayKey();
  const totals = sumMacros(entriesOn(today));
  const all = workouts();
  const active = store.getKV('active');
  const next = nextProgramDay();

  // Week starts on Monday
  const d = new Date();
  const monday = addDays(today, -((d.getDay() + 6) % 7));
  const week = all.filter((w) => w.date >= monday);
  const weekVolume = week.reduce((s, w) => s + workoutVolume(w), 0);
  const weekSets = week.reduce((s, w) => s + workoutSetCount(w), 0);
  const prs = all.flatMap((w) => (w.prs || []).map((pr) => ({ ...pr, date: w.date, wid: w.id }))).slice(0, 4);
  const bws = bodyWeights();
  const lastBw = bws[bws.length - 1];
  const weekAgo = [...bws].reverse().find((b) => b.date <= addDays(lastBw?.date || today, -7));
  const name = store.user?.name || '';
  const hour = d.getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  root.innerHTML = `
    <div class="page-head"><div>
      <div class="eyebrow">${esc(fmtDay(today, { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
      <h1>${greet}${name ? ', ' + esc(name) : ''}</h1>
    </div></div>

    ${active ? `
      <a class="card accent row-between" href="#/workout" style="display:flex">
        <div><div class="eyebrow">In progress</div><h2>${esc(active.name)}</h2>
          <div class="small muted">${plural(active.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0), 'set')} done</div></div>
        <span class="btn primary">${icon('play')} Resume</span>
      </a>` : `
      <div class="card accent">
        <div class="eyebrow">Next workout</div>
        ${next ? `<h2 style="margin:4px 0 2px">${esc(next.day.name)}</h2>
          <div class="small muted">${esc(next.program.name)} · ${plural(next.day.exercises.length, 'exercise')}</div>`
        : `<h2 style="margin:4px 0 2px">Ready to train?</h2>
          <div class="small muted">Create a program or start an empty workout.</div>`}
        <div class="btn-row mt">
          ${next ? `<button class="btn primary" data-act="startNext">${icon('play')} Start ${esc(next.day.name)}</button>` : ''}
          <a class="btn" href="#/train">${next ? 'Other workouts' : icon('plus') + ' Set up training'}</a>
        </div>
      </div>`}

    <div class="section-title"><h2>Nutrition today</h2><a class="link small" href="#/food">Food diary ${icon('right')}</a></div>
    <a class="card" href="#/food" style="display:block">
      <div class="macro-dash">${ring(totals.kcal, p.targets.kcal)}${macroBars(totals, p.targets)}</div>
      <div class="small muted mt" style="text-align:center">${totals.kcal <= p.targets.kcal
        ? `<b class="num">${num(p.targets.kcal - totals.kcal)}</b> kcal left today`
        : `<b class="num">${num(totals.kcal - p.targets.kcal)}</b> kcal over target`}</div>
    </a>

    <div class="section-title"><h2>This week</h2><a class="link small" href="#/progress">Progress ${icon('right')}</a></div>
    <div class="grid-3">
      <div class="stat"><div class="label">Workouts</div><div class="value num">${week.length}</div></div>
      <div class="stat"><div class="label">Sets</div><div class="value num">${weekSets}</div></div>
      <div class="stat"><div class="label">Volume</div><div class="value num">${weekVolume >= 10000 ? num(weekVolume / 1000, 1) + '<small> t</small>' : num(weekVolume) + '<small> kg</small>'}</div></div>
    </div>

    <div class="grid-2 stack-sm mt">
      <div class="card" style="margin:0">
        <div class="card-head"><h3>${icon('trophy')} Recent records</h3></div>
        ${prs.length ? `<div class="list">${prs.map((pr) => `
          <a class="row" href="#/session/${pr.wid}"><div class="grow"><div class="title">${esc(pr.name)}</div>
            <div class="sub">${PR_LABEL[pr.kind]} · ${esc(relDay(pr.date))}</div></div>
            <span class="badge pr num">${num(pr.value, 1)} kg</span></a>`).join('')}</div>`
        : '<p class="small muted">Personal records are detected automatically when you beat your best weight, estimated 1RM or volume.</p>'}
      </div>
      <div class="card" style="margin:0">
        <div class="card-head"><h3>${icon('scale')} Body weight</h3>
          <button class="btn sm" data-act="weigh">${icon('plus')} Log</button></div>
        ${lastBw ? `<div class="big-num num">${num(lastBw.kg, 1)}<small class="muted" style="font-size:16px"> kg</small></div>
          <div class="small muted mt">${esc(relDay(lastBw.date))}${weekAgo ? ` · ${lastBw.kg - weekAgo.kg >= 0 ? '+' : ''}${num(lastBw.kg - weekAgo.kg, 1)} kg vs ${esc(fmtDay(weekAgo.date))}` : ''}</div>`
        : '<p class="small muted">Log your weight regularly to see the trend in Progress.</p>'}
      </div>
    </div>

    ${all[0] ? `
      <div class="section-title"><h2>Last session</h2><a class="link small" href="#/history">History ${icon('right')}</a></div>
      <a class="card row" href="#/session/${all[0].id}" style="display:flex;padding:14px 16px">
        <div class="grow"><div class="title">${esc(all[0].name)}</div>
          <div class="sub">${esc(relDay(all[0].date))} · ${plural(all[0].exercises.length, 'exercise')} · ${num(workoutVolume(all[0]))} kg</div></div>
        ${all[0].prs?.length ? `<span class="badge pr">${icon('trophy')} ${all[0].prs.length}</span>` : ''}
        ${icon('right')}
      </a>` : ''}
  `;

  bind(root, {
    startNext() { startWorkout({ program: next.program, dayIndex: next.dayIndex }, ctx); },
    weigh() { quickWeighIn(() => ctx.refresh()); },
  });
}
