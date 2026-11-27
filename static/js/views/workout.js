// Live workout logging + rest timer.
// The workout in progress is stored locally (IndexedDB "kv") so it survives a
// page reload or losing signal; it becomes a synced record when finished.
import { store, uid } from '../store.js';
import { icon } from '../icons.js';
import { $, bind, esc, num, parseNum, toast, confirmDialog, fmtDuration, dayKey } from '../ui.js';
import { exerciseName, exerciseById } from '../exercises.js';
import { lastPerformance, bestsBefore, e1rm, detectPRs, workoutVolume, workouts, profile, summarizeSets } from '../fitness.js';
import { pickExercise } from './pickers.js';

// ---------------------------------------------------------------- starting
export function nextProgramDay() {
  const programs = store.list('program').filter((p) => p.days?.some((d) => d.exercises.length));
  if (!programs.length) return null;
  const last = workouts().find((w) => w.programId && programs.some((p) => p.id === w.programId));
  let program, dayIndex;
  if (last) {
    program = programs.find((p) => p.id === last.programId);
    dayIndex = ((last.dayIndex ?? -1) + 1) % program.days.length;
  } else {
    program = programs.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))[0];
    dayIndex = 0;
  }
  // skip empty days
  for (let k = 0; k < program.days.length && !program.days[dayIndex].exercises.length; k++) {
    dayIndex = (dayIndex + 1) % program.days.length;
  }
  return { program, dayIndex, day: program.days[dayIndex] };
}

function makeExercise(exerciseId, name, plannedSets, plannedReps, rest) {
  const last = lastPerformance(exerciseId);
  const n = plannedSets || last?.sets.length || 3;
  const sets = Array.from({ length: n }, (_, i) => {
    const ls = last?.sets[i] || last?.sets[last.sets.length - 1];
    return { w: '', r: '', done: false, ph: { w: ls ? ls.w : '', r: plannedReps || (ls ? ls.r : '') }, prev: ls ? `${ls.w}×${ls.r}` : '' };
  });
  return { key: uid(), exerciseId, name, rest: rest || profile().restSec, target: plannedReps || null, sets };
}

export async function startWorkout(src, ctx) {
  if (store.getKV('active')) {
    const ok = await confirmDialog('A workout is already in progress. Discard it and start a new one?', { ok: 'Start new', danger: true });
    if (!ok) { ctx.navigate('#/workout'); return; }
  }
  const w = { id: uid(), name: 'Workout', startedAt: Date.now(), date: dayKey(), exercises: [] };
  if (src.program) {
    const day = src.program.days[src.dayIndex];
    w.name = day.name;
    w.programId = src.program.id;
    w.dayIndex = src.dayIndex;
    w.exercises = day.exercises.map((e) => makeExercise(e.exerciseId, exerciseName(e.exerciseId), e.sets, e.reps, e.rest));
  } else if (src.repeat) {
    w.name = src.repeat.name;
    w.programId = src.repeat.programId || null;
    w.dayIndex = src.repeat.dayIndex ?? null;
    w.exercises = src.repeat.exercises.map((e) => makeExercise(e.exerciseId, e.name, e.sets.length, e.sets[0]?.r, null));
  }
  await store.setKV('active', w);
  stopRest();
  ctx.navigate('#/workout');
}

// ---------------------------------------------------------------- view
let elapsedTimer = null;

export function render(root, _params, ctx) {
  const w = store.getKV('active');
  clearInterval(elapsedTimer);
  if (!w) {
    root.innerHTML = `<div class="card"><div class="empty">${icon('dumbbell')}<div><b>No workout in progress</b></div>
      <p class="small">Start one from a program, or an empty workout.</p><a class="btn primary" href="#/train">Go to training</a></div></div>`;
    return;
  }
  const persist = () => store.setKV('active', w);
  let persistTimer;
  const persistSoon = () => { clearTimeout(persistTimer); persistTimer = setTimeout(persist, 300); };

  const stats = () => {
    let done = 0, vol = 0;
    for (const ex of w.exercises) for (const s of ex.sets) if (s.done) { done++; vol += (parseNum(s.w) || 0) * (parseNum(s.r) || 0); }
    return { done, vol };
  };

  const draw = () => {
    const st = stats();
    root.innerHTML = `
      <div class="wo-head">
        <input class="wo-title" data-ch="title" value="${esc(w.name)}" aria-label="Workout name" maxlength="60">
        <div class="wo-meta"><span>${icon('clock')} <span id="wo-elapsed" class="num">${fmtDuration((Date.now() - w.startedAt) / 1000)}</span></span>
          <span>${st.done} sets</span><span class="num">${num(st.vol)} kg</span></div>
        <button class="btn primary block" data-act="finish">${icon('check')} Finish workout</button>
      </div>

      ${w.exercises.map((ex, ei) => {
        const last = lastPerformance(ex.exerciseId);
        const meta = exerciseById(ex.exerciseId);
        return `
        <div class="card ex-card">
          <div class="card-head"><div><h3>${esc(ex.name)}</h3>${meta ? `<div class="tiny faint">${esc(meta.muscle)} · ${esc(meta.equipment)}</div>` : ''}</div>
            <button class="icon-btn" data-act="delEx" data-e="${ei}" aria-label="Remove exercise">${icon('trash')}</button></div>
          <div class="ex-last">${last ? `Last time: ${esc(summarizeSets(last.sets))}` : '<span class="faint">First time: no history yet</span>'}</div>
          <table class="sets">
            <thead><tr><th>Set</th><th>Previous</th><th>kg</th><th>Reps</th><th></th></tr></thead>
            <tbody>${ex.sets.map((s, si) => `
              <tr class="${s.done ? 'done' : ''}">
                <td class="n">${s.pr ? '🏆' : si + 1}</td>
                <td class="prev">${esc(s.prev || '–')}</td>
                <td><input class="input num" inputmode="decimal" data-in="set" data-f="w" data-e="${ei}" data-s="${si}" value="${esc(s.w)}" placeholder="${esc(s.ph?.w ?? '')}" aria-label="Weight set ${si + 1}"></td>
                <td><input class="input num" inputmode="numeric" data-in="set" data-f="r" data-e="${ei}" data-s="${si}" value="${esc(s.r)}" placeholder="${esc(s.ph?.r ?? '')}" aria-label="Reps set ${si + 1}"></td>
                <td><button class="check ${s.done ? 'on' : ''}" data-act="toggle" data-e="${ei}" data-s="${si}" aria-label="Complete set ${si + 1}">${icon('check')}</button></td>
              </tr>`).join('')}</tbody>
          </table>
          <div class="ex-actions">
            <button class="btn sm ghost" data-act="addSet" data-e="${ei}">${icon('plus')} Set</button>
            ${ex.sets.length > 1 ? `<button class="btn sm ghost" data-act="delSet" data-e="${ei}">${icon('x')} Set</button>` : ''}
            <span style="flex:1"></span>
            <button class="btn sm" data-act="rest" data-e="${ei}" title="Rest time after each set">${icon('clock')} ${fmtDuration(ex.rest)}</button>
          </div>
        </div>`;
      }).join('')}

      <button class="btn block" data-act="addEx">${icon('plus')} Add exercise</button>
      <button class="btn ghost block mt danger" data-act="discard">${icon('trash')} Discard workout</button>`;
  };

  elapsedTimer = setInterval(() => {
    const el = document.getElementById('wo-elapsed');
    if (!el) { clearInterval(elapsedTimer); return; }
    el.textContent = fmtDuration((Date.now() - w.startedAt) / 1000);
  }, 1000);

  bind(root, {
    title(el) { w.name = el.value.trim() || 'Workout'; persist(); },
    set(el) {
      const s = w.exercises[el.dataset.e].sets[el.dataset.s];
      s[el.dataset.f] = el.value.replace(',', '.');
      persistSoon();
    },
    toggle(el) {
      const ex = w.exercises[el.dataset.e];
      const s = ex.sets[el.dataset.s];
      if (s.done) { s.done = false; s.pr = false; persist(); draw(); return; }
      const wv = parseNum(s.w) ?? parseNum(s.ph?.w) ?? 0;
      const rv = parseNum(s.r) ?? parseNum(s.ph?.r);
      if (!rv || rv <= 0) {
        toast('Enter the number of reps', 'error');
        root.querySelector(`[data-f="r"][data-e="${el.dataset.e}"][data-s="${el.dataset.s}"]`)?.focus();
        return;
      }
      if (wv < 0) { toast('Weight cannot be negative', 'error'); return; }
      s.w = wv; s.r = Math.round(rv); s.done = true;
      // Live PR check against all finished sessions
      const prev = bestsBefore(ex.exerciseId, Infinity, w.id);
      const better = prev.count && (wv > prev.maxW || e1rm(wv, s.r) > prev.best1rm + 0.05);
      const alreadyToday = ex.sets.some((o) => o !== s && o.pr && (parseNum(o.w) || 0) >= wv && e1rm(parseNum(o.w), o.r) >= e1rm(wv, s.r));
      s.pr = !!better && !alreadyToday;
      if (s.pr) {
        toast(`🏆 New PR: ${ex.name} ${num(wv, 1)} kg × ${s.r}`, 'pr');
        navigator.vibrate?.(80);
      }
      persist();
      startRest(ex.rest);
      draw();
    },
    addSet(el) {
      const ex = w.exercises[el.dataset.e];
      const lastSet = ex.sets[ex.sets.length - 1];
      ex.sets.push({
        w: '', r: '', done: false, prev: '',
        ph: { w: lastSet ? (lastSet.done ? lastSet.w : lastSet.ph?.w) : '', r: lastSet ? (lastSet.done ? lastSet.r : lastSet.ph?.r) : '' },
      });
      persist(); draw();
    },
    delSet(el) {
      const ex = w.exercises[el.dataset.e];
      ex.sets.pop();
      persist(); draw();
    },
    rest(el) {
      const ex = w.exercises[el.dataset.e];
      const presets = [45, 60, 90, 120, 150, 180, 240, 300];
      ex.rest = presets[(presets.indexOf(ex.rest) + 1) % presets.length] || 90;
      persist(); draw();
    },
    async delEx(el) {
      const ex = w.exercises[el.dataset.e];
      if (ex.sets.some((s) => s.done) && !(await confirmDialog(`Remove ${ex.name} and its logged sets?`, { ok: 'Remove', danger: true }))) return;
      w.exercises.splice(el.dataset.e, 1);
      persist(); draw();
    },
    async addEx() {
      const ex = await pickExercise();
      if (!ex) return;
      w.exercises.push(makeExercise(ex.id, ex.name, null, null, null));
      persist(); draw();
      window.scrollTo(0, document.body.scrollHeight);
    },
    async discard() {
      if (!(await confirmDialog('Discard this workout? Logged sets will be lost.', { ok: 'Discard', danger: true }))) return;
      await store.setKV('active', null);
      stopRest();
      ctx.navigate('#/train');
    },
    async finish() {
      const exercises = w.exercises.map((ex) => ({
        exerciseId: ex.exerciseId,
        name: ex.name,
        sets: ex.sets.filter((s) => s.done).map((s) => ({ w: parseNum(s.w) || 0, r: Math.round(parseNum(s.r) || 0) })).filter((s) => s.r > 0),
      })).filter((ex) => ex.sets.length);
      if (!exercises.length) {
        if (await confirmDialog('You have not completed any set. Discard this workout?', { ok: 'Discard', danger: true, title: 'Nothing logged' })) {
          await store.setKV('active', null);
          stopRest();
          ctx.navigate('#/train');
        }
        return;
      }
      const unchecked = w.exercises.reduce((n, ex) => n + ex.sets.filter((s) => !s.done).length, 0);
      if (unchecked && !(await confirmDialog(`${unchecked} set${unchecked > 1 ? 's are' : ' is'} not checked and will not be saved. Finish anyway?`, { ok: 'Finish', title: 'Finish workout?' }))) return;
      const endedAt = Date.now();
      const record = {
        id: w.id, name: w.name, programId: w.programId || null, dayIndex: w.dayIndex ?? null,
        date: w.date, startedAt: w.startedAt, endedAt, duration: Math.round((endedAt - w.startedAt) / 1000), exercises,
      };
      record.prs = detectPRs(record);
      record.volume = workoutVolume(record);
      await store.save('workout', record);
      await store.setKV('active', null);
      stopRest();
      ctx.navigate('#/session/' + record.id + '?new=1');
    },
  });

  draw();
}

// ---------------------------------------------------------------- rest timer
let audioCtx = null;
let barReady = false;

function beep() {
  if (!audioCtx) return;
  try {
    const t = audioCtx.currentTime;
    [0, 0.25].forEach((delay) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.frequency.value = 880;
      o.connect(g);
      g.connect(audioCtx.destination);
      g.gain.setValueAtTime(0.25, t + delay);
      g.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.2);
      o.start(t + delay);
      o.stop(t + delay + 0.22);
    });
  } catch { /* audio not available */ }
}

export function startRest(sec) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    audioCtx.resume?.();
  } catch { /* no audio */ }
  store.setKV('rest', { endsAt: Date.now() + sec * 1000, total: sec });
  tick();
}

export function stopRest() {
  store.setKV('rest', null);
  tick();
}

function tick() {
  const bar = $('#rest-bar');
  const r = store.user ? store.getKV('rest') : null;
  if (!r) { bar.hidden = true; return; }
  const left = Math.ceil((r.endsAt - Date.now()) / 1000);
  if (left <= 0) {
    store.setKV('rest', null);
    bar.hidden = true;
    beep();
    navigator.vibrate?.([250, 120, 250]);
    toast('Rest is over: next set! 💪');
    return;
  }
  if (!bar.firstElementChild) {
    bar.innerHTML = `<div class="rest-inner">
      <span class="rest-time num" id="rest-t"></span><span class="rest-label">REST</span>
      <button class="btn" data-r="-15">−15</button><button class="btn" data-r="15">+15</button>
      <button class="btn" data-r="skip">Skip</button><div class="progress" id="rest-p"></div></div>`;
  }
  bar.hidden = false;
  $('#rest-t').textContent = fmtDuration(left);
  $('#rest-p').style.width = `${Math.max(0, Math.min(100, (left / r.total) * 100))}%`;
}

export function initRestBar() {
  if (barReady) { tick(); return; }
  barReady = true;
  $('#rest-bar').onclick = (e) => {
    const b = e.target.closest('[data-r]');
    if (!b) return;
    if (b.dataset.r === 'skip') return stopRest();
    const r = store.getKV('rest');
    if (!r) return;
    const d = Number(b.dataset.r);
    store.setKV('rest', { endsAt: r.endsAt + d * 1000, total: Math.max(15, r.total + d) });
    tick();
  };
  setInterval(tick, 500);
  tick();
}
