// Training & nutrition calculations: 1RM, PRs, volume, calorie targets, macros.
import { store } from './store.js';

/** Estimated one-rep max (Epley formula). */
export function e1rm(weight, reps) {
  if (!weight || !reps) return 0;
  return reps === 1 ? weight : weight * (1 + reps / 30);
}

export function exStats(ex) {
  let maxW = 0, best1rm = 0, volume = 0;
  for (const s of ex.sets || []) {
    maxW = Math.max(maxW, s.w || 0);
    best1rm = Math.max(best1rm, e1rm(s.w, s.r));
    volume += (s.w || 0) * (s.r || 0);
  }
  return { maxW, best1rm, volume };
}

export function workoutVolume(w) {
  return (w.exercises || []).reduce((sum, ex) => sum + exStats(ex).volume, 0);
}

export function workoutSetCount(w) {
  return (w.exercises || []).reduce((n, ex) => n + (ex.sets?.length || 0), 0);
}

/** All finished workouts, newest first. */
export function workouts() {
  return store.list('workout').sort((a, b) => b.startedAt - a.startedAt);
}

/** Every session that contains an exercise, oldest first. */
export function exerciseSessions(exerciseId) {
  const out = [];
  for (const w of workouts()) {
    for (const ex of w.exercises || []) {
      if (ex.exerciseId === exerciseId && ex.sets?.length) {
        out.push({ workoutId: w.id, date: w.date, startedAt: w.startedAt, sets: ex.sets, ...exStats(ex) });
      }
    }
  }
  return out.sort((a, b) => a.startedAt - b.startedAt);
}

/** Best values for an exercise from sessions strictly before a timestamp. */
export function bestsBefore(exerciseId, beforeMs, excludeWorkoutId) {
  const b = { maxW: 0, best1rm: 0, volume: 0, count: 0 };
  for (const s of exerciseSessions(exerciseId)) {
    if (s.startedAt >= beforeMs || s.workoutId === excludeWorkoutId) continue;
    b.maxW = Math.max(b.maxW, s.maxW);
    b.best1rm = Math.max(b.best1rm, s.best1rm);
    b.volume = Math.max(b.volume, s.volume);
    b.count++;
  }
  return b;
}

/** Most recent performance of an exercise (for "last time" hints). */
export function lastPerformance(exerciseId, excludeWorkoutId) {
  const list = exerciseSessions(exerciseId).filter((s) => s.workoutId !== excludeWorkoutId);
  return list[list.length - 1] || null;
}

/** Personal records set in a workout, compared with all earlier sessions.
 *  An exercise needs at least one earlier session to count as a record. */
export function detectPRs(workout) {
  const prs = [];
  for (const ex of workout.exercises || []) {
    if (!ex.sets?.length) continue;
    const prev = bestsBefore(ex.exerciseId, workout.startedAt, workout.id);
    if (!prev.count) continue;
    const cur = exStats(ex);
    if (cur.maxW > prev.maxW) prs.push({ exerciseId: ex.exerciseId, name: ex.name, kind: 'weight', value: cur.maxW, prev: prev.maxW });
    if (cur.best1rm > prev.best1rm + 0.05) prs.push({ exerciseId: ex.exerciseId, name: ex.name, kind: 'e1rm', value: round1(cur.best1rm), prev: round1(prev.best1rm) });
    if (cur.volume > prev.volume) prs.push({ exerciseId: ex.exerciseId, name: ex.name, kind: 'volume', value: cur.volume, prev: prev.volume });
  }
  return prs;
}

export const PR_LABEL = { weight: 'Heaviest weight', e1rm: 'Est. 1RM', volume: 'Session volume' };

export function round1(n) { return Math.round(n * 10) / 10; }

export function summarizeSets(sets) {
  if (!sets?.length) return '';
  const same = sets.every((s) => s.w === sets[0].w && s.r === sets[0].r);
  if (same) return `${sets.length} × ${sets[0].r} @ ${sets[0].w} kg`;
  return sets.map((s) => `${s.w}×${s.r}`).join(', ');
}

// ---------------------------------------------------------------- profile & targets
export const DEFAULT_PROFILE = {
  id: 'profile',
  sex: 'male', age: 25, height: 175, weight: 75,
  activity: 1.55, goal: 'maintain',
  targets: { kcal: 2500, p: 150, c: 290, f: 75 },
  restSec: 120,
};

export function profile() {
  const p = store.get('profile', 'profile');
  return { ...DEFAULT_PROFILE, ...(p || {}), targets: { ...DEFAULT_PROFILE.targets, ...(p?.targets || {}) } };
}

export const ACTIVITY = [
  [1.2, 'Sedentary (little exercise)'],
  [1.375, 'Light (1–3 sessions / week)'],
  [1.55, 'Moderate (3–5 sessions / week)'],
  [1.725, 'High (6–7 sessions / week)'],
  [1.9, 'Very high (physical job + training)'],
];
export const GOALS = { cut: ['Lose fat', 0.8], maintain: ['Maintain', 1], bulk: ['Build muscle', 1.1] };

/** Mifflin-St Jeor basal metabolic rate. */
export function bmr(p) {
  return 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === 'female' ? -161 : 5);
}

export function suggestTargets(p) {
  const tdee = bmr(p) * p.activity;
  const kcal = Math.round((tdee * (GOALS[p.goal]?.[1] || 1)) / 10) * 10;
  const protein = Math.round(p.weight * 2);
  const fat = Math.round((kcal * 0.25) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { kcal, p: protein, c: carbs, f: fat, tdee: Math.round(tdee) };
}

// ---------------------------------------------------------------- nutrition
export function entryMacros(e) {
  const k = (e.grams || 0) / 100;
  return { kcal: e.per100.kcal * k, p: e.per100.p * k, c: e.per100.c * k, f: e.per100.f * k };
}

export function sumMacros(entries) {
  const t = { kcal: 0, p: 0, c: 0, f: 0 };
  for (const e of entries) {
    const m = entryMacros(e);
    t.kcal += m.kcal; t.p += m.p; t.c += m.c; t.f += m.f;
  }
  return t;
}

export function entriesOn(date) {
  return store.list('entry').filter((e) => e.date === date).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

/** Recipe → per-100 g macros, from ingredients. */
export function recipeMacros(r) {
  const total = { kcal: 0, p: 0, c: 0, f: 0 };
  let grams = 0;
  for (const ing of r.ingredients || []) {
    const k = (ing.grams || 0) / 100;
    total.kcal += ing.per100.kcal * k; total.p += ing.per100.p * k;
    total.c += ing.per100.c * k; total.f += ing.per100.f * k;
    grams += ing.grams || 0;
  }
  const cooked = r.cookedWeight > 0 ? r.cookedWeight : grams;
  const per100 = cooked > 0
    ? { kcal: (total.kcal / cooked) * 100, p: (total.p / cooked) * 100, c: (total.c / cooked) * 100, f: (total.f / cooked) * 100 }
    : { kcal: 0, p: 0, c: 0, f: 0 };
  const servings = Math.max(1, r.servings || 1);
  return { total, grams, cooked, per100, servings, servingGrams: cooked / servings };
}

export function bodyWeights() {
  return store.list('bodyweight').sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
