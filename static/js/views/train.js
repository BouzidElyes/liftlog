// Programs: list, templates and the program builder.
import { store } from '../store.js';
import { icon } from '../icons.js';
import { bind, esc, toast, confirmDialog, fmtDuration, parseNum } from '../ui.js';
import { TEMPLATES, exerciseById, exerciseName } from '../exercises.js';
import { pickExercise } from './pickers.js';
import { startWorkout } from './workout.js';

export function renderList(root, _params, ctx) {
  const programs = store.list('program').sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const active = store.getKV('active');

  root.innerHTML = `
    <div class="page-head"><div><div class="eyebrow">Training</div><h1>Your programs</h1></div>
      <a class="btn primary" href="#/program/new">${icon('plus')} New program</a></div>

    ${active ? `<a class="card accent row-between" href="#/workout" style="display:flex;margin-bottom:12px">
      <div><div class="eyebrow">In progress</div><h3>${esc(active.name)}</h3></div><span class="btn primary">${icon('play')} Resume</span></a>` : ''}

    ${programs.length ? programs.map((p) => `
      <div class="card">
        <div class="card-head"><div><h2>${esc(p.name)}</h2><div class="small muted">${p.days.length} day${p.days.length > 1 ? 's' : ''}</div></div>
          <a class="btn sm" href="#/program/${p.id}">${icon('edit')} Edit</a></div>
        <div class="list">${p.days.map((d, i) => `
          <div class="row">
            <div class="grow"><div class="title">${esc(d.name)}</div>
              <div class="sub">${d.exercises.length ? d.exercises.map((e) => esc(exerciseName(e.exerciseId))).join(' · ') : 'No exercises yet'}</div></div>
            <button class="btn sm primary" data-act="start" data-p="${p.id}" data-d="${i}" ${d.exercises.length ? '' : 'disabled'}>${icon('play')} Start</button>
          </div>`).join('')}</div>
      </div>`).join('')
    : `<div class="card"><div class="empty">${icon('dumbbell')}<div><b>No program yet</b></div>
        <p class="small">Build your own split, or start from a ready-made template below.</p></div></div>`}

    <button class="btn block mt" data-act="empty">${icon('plus')} Start an empty workout</button>

    <div class="section-title"><h2>Templates</h2></div>
    ${TEMPLATES.map((t) => `
      <div class="card">
        <div class="card-head"><div><h3>${esc(t.name)}</h3><div class="small muted">${esc(t.blurb)}</div></div>
          <button class="btn sm" data-act="template" data-k="${t.key}">${icon('copy')} Use</button></div>
        <div class="small faint">${t.days.map((d) => esc(d.name)).join(' · ')}</div>
      </div>`).join('')}
  `;

  bind(root, {
    start(el) {
      const program = store.get('program', el.dataset.p);
      startWorkout({ program, dayIndex: Number(el.dataset.d) }, ctx);
    },
    empty() { startWorkout({}, ctx); },
    async template(el) {
      const t = TEMPLATES.find((x) => x.key === el.dataset.k);
      const p = await store.save('program', { name: t.name, days: structuredClone(t.days), createdAt: Date.now() });
      toast(`“${t.name}” added to your programs`);
      ctx.navigate('#/program/' + p.id);
    },
  });
}

const REST_PRESETS = [45, 60, 90, 120, 150, 180, 240, 300];

export function renderEditor(root, [id], ctx) {
  const existing = id === 'new' ? null : store.get('program', id);
  if (id !== 'new' && !existing) { ctx.navigate('#/train'); return; }
  const draft = existing ? structuredClone(existing) : { name: '', days: [{ name: 'Day 1', exercises: [] }], createdAt: Date.now() };

  const draw = () => {
    root.innerHTML = `
      <a class="link small" href="#/train">${icon('left')} Programs</a>
      <div class="page-head mt"><h1>${existing ? 'Edit program' : 'New program'}</h1></div>
      <div class="field"><label for="pg-name">Program name</label>
        <input class="input" id="pg-name" data-in="name" value="${esc(draft.name)}" placeholder="e.g. Push / Pull / Legs" maxlength="60"></div>

      ${draft.days.map((d, di) => `
        <div class="card">
          <div class="card-head">
            <input class="input" style="font-weight:700" data-in="dayName" data-d="${di}" value="${esc(d.name)}" placeholder="Day name (e.g. Push)" maxlength="40" aria-label="Day name">
            <button class="icon-btn" data-act="delDay" data-d="${di}" aria-label="Remove day">${icon('trash')}</button>
          </div>
          ${d.exercises.length ? '' : '<p class="small muted">Add the exercises you plan to do on this day.</p>'}
          <div class="list">${d.exercises.map((e, ei) => `
            <div class="row" style="flex-wrap:wrap;gap:8px">
              <div class="grow"><div class="title">${esc(exerciseName(e.exerciseId))}</div>
                <div class="sub">${esc(exerciseById(e.exerciseId)?.muscle || '')}</div></div>
              <button class="icon-btn" data-act="move" data-d="${di}" data-e="${ei}" data-dir="-1" aria-label="Move up" ${ei === 0 ? 'disabled' : ''}>${icon('up')}</button>
              <button class="icon-btn" data-act="move" data-d="${di}" data-e="${ei}" data-dir="1" aria-label="Move down" ${ei === d.exercises.length - 1 ? 'disabled' : ''}>${icon('down')}</button>
              <button class="icon-btn" data-act="delEx" data-d="${di}" data-e="${ei}" aria-label="Remove exercise">${icon('x')}</button>
              <div style="display:grid;grid-template-columns:1fr 1fr 1.3fr;gap:8px;width:100%">
                <label class="tiny muted">Sets<input class="input" type="number" inputmode="numeric" min="1" max="20" data-in="exField" data-f="sets" data-d="${di}" data-e="${ei}" value="${e.sets}"></label>
                <label class="tiny muted">Reps<input class="input" type="number" inputmode="numeric" min="1" max="100" data-in="exField" data-f="reps" data-d="${di}" data-e="${ei}" value="${e.reps}"></label>
                <label class="tiny muted">Rest<select class="input" data-ch="rest" data-d="${di}" data-e="${ei}">
                  ${REST_PRESETS.map((s) => `<option value="${s}" ${s === e.rest ? 'selected' : ''}>${fmtDuration(s)}</option>`).join('')}</select></label>
              </div>
            </div>`).join('')}</div>
          <button class="btn sm mt" data-act="addEx" data-d="${di}">${icon('plus')} Add exercise</button>
        </div>`).join('')}

      <button class="btn block mt" data-act="addDay">${icon('plus')} Add a day</button>
      <div class="divider"></div>
      <div class="btn-row">
        ${existing ? `<button class="btn danger" data-act="delete">${icon('trash')} Delete</button>` : ''}
        <button class="btn primary" data-act="save">${icon('check')} Save program</button>
      </div>`;
  };

  bind(root, {
    name(el) { draft.name = el.value; },
    dayName(el) { draft.days[el.dataset.d].name = el.value; },
    exField(el) {
      const v = parseNum(el.value);
      if (v != null && v > 0) draft.days[el.dataset.d].exercises[el.dataset.e][el.dataset.f] = Math.round(v);
    },
    rest(el) { draft.days[el.dataset.d].exercises[el.dataset.e].rest = Number(el.value); },
    async addEx(el) {
      const ex = await pickExercise();
      if (!ex) return;
      draft.days[el.dataset.d].exercises.push({ exerciseId: ex.id, sets: 3, reps: 10, rest: ['Barbell'].includes(ex.equipment) ? 150 : 90 });
      draw();
    },
    delEx(el) { draft.days[el.dataset.d].exercises.splice(el.dataset.e, 1); draw(); },
    move(el) {
      const list = draft.days[el.dataset.d].exercises;
      const i = Number(el.dataset.e), j = i + Number(el.dataset.dir);
      if (j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      draw();
    },
    addDay() { draft.days.push({ name: `Day ${draft.days.length + 1}`, exercises: [] }); draw(); },
    async delDay(el) {
      const d = draft.days[el.dataset.d];
      if (d.exercises.length && !(await confirmDialog(`Remove “${d.name}” and its exercises?`, { ok: 'Remove', danger: true }))) return;
      draft.days.splice(el.dataset.d, 1);
      draw();
    },
    async save() {
      draft.name = draft.name.trim();
      if (!draft.name) { toast('Give your program a name', 'error'); root.querySelector('#pg-name').focus(); return; }
      if (!draft.days.length) { toast('Add at least one day', 'error'); return; }
      draft.days.forEach((d, i) => { d.name = d.name.trim() || `Day ${i + 1}`; });
      await store.save('program', draft);
      toast('Program saved');
      ctx.navigate('#/train');
    },
    async delete() {
      if (!(await confirmDialog(`Delete “${draft.name}”? Your workout history is kept.`, { ok: 'Delete', danger: true }))) return;
      await store.remove('program', draft.id);
      ctx.navigate('#/train');
    },
  });

  draw();
}
