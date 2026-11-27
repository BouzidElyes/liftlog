// Built-in exercise library and ready-made program templates.
import { store } from './store.js';

export const MUSCLES = ['Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Core'];

const L = (id, name, muscle, equipment) => ({ id, name, muscle, equipment, builtin: true });

export const LIBRARY = [
  // Chest
  L('bench-press', 'Bench Press', 'Chest', 'Barbell'),
  L('incline-bench-press', 'Incline Bench Press', 'Chest', 'Barbell'),
  L('db-bench-press', 'Dumbbell Bench Press', 'Chest', 'Dumbbell'),
  L('incline-db-press', 'Incline Dumbbell Press', 'Chest', 'Dumbbell'),
  L('decline-bench-press', 'Decline Bench Press', 'Chest', 'Barbell'),
  L('chest-fly', 'Dumbbell Fly', 'Chest', 'Dumbbell'),
  L('cable-crossover', 'Cable Crossover', 'Chest', 'Cable'),
  L('pec-deck', 'Pec Deck', 'Chest', 'Machine'),
  L('chest-press-machine', 'Chest Press Machine', 'Chest', 'Machine'),
  L('push-up', 'Push-up', 'Chest', 'Bodyweight'),
  L('dips', 'Dips', 'Chest', 'Bodyweight'),
  // Back
  L('deadlift', 'Deadlift', 'Back', 'Barbell'),
  L('pull-up', 'Pull-up', 'Back', 'Bodyweight'),
  L('chin-up', 'Chin-up', 'Back', 'Bodyweight'),
  L('lat-pulldown', 'Lat Pulldown', 'Back', 'Cable'),
  L('barbell-row', 'Barbell Row', 'Back', 'Barbell'),
  L('db-row', 'One-Arm Dumbbell Row', 'Back', 'Dumbbell'),
  L('seated-cable-row', 'Seated Cable Row', 'Back', 'Cable'),
  L('t-bar-row', 'T-Bar Row', 'Back', 'Barbell'),
  L('face-pull', 'Face Pull', 'Back', 'Cable'),
  L('straight-arm-pulldown', 'Straight-Arm Pulldown', 'Back', 'Cable'),
  L('shrug', 'Barbell Shrug', 'Back', 'Barbell'),
  L('back-extension', 'Back Extension', 'Back', 'Bodyweight'),
  // Shoulders
  L('overhead-press', 'Overhead Press', 'Shoulders', 'Barbell'),
  L('db-shoulder-press', 'Dumbbell Shoulder Press', 'Shoulders', 'Dumbbell'),
  L('arnold-press', 'Arnold Press', 'Shoulders', 'Dumbbell'),
  L('lateral-raise', 'Lateral Raise', 'Shoulders', 'Dumbbell'),
  L('cable-lateral-raise', 'Cable Lateral Raise', 'Shoulders', 'Cable'),
  L('front-raise', 'Front Raise', 'Shoulders', 'Dumbbell'),
  L('rear-delt-fly', 'Rear Delt Fly', 'Shoulders', 'Dumbbell'),
  L('upright-row', 'Upright Row', 'Shoulders', 'Barbell'),
  // Arms
  L('barbell-curl', 'Barbell Curl', 'Arms', 'Barbell'),
  L('db-curl', 'Dumbbell Curl', 'Arms', 'Dumbbell'),
  L('hammer-curl', 'Hammer Curl', 'Arms', 'Dumbbell'),
  L('preacher-curl', 'Preacher Curl', 'Arms', 'Machine'),
  L('cable-curl', 'Cable Curl', 'Arms', 'Cable'),
  L('triceps-pushdown', 'Triceps Pushdown', 'Arms', 'Cable'),
  L('overhead-triceps-ext', 'Overhead Triceps Extension', 'Arms', 'Cable'),
  L('skull-crusher', 'Skull Crusher', 'Arms', 'Barbell'),
  L('close-grip-bench', 'Close-Grip Bench Press', 'Arms', 'Barbell'),
  L('wrist-curl', 'Wrist Curl', 'Arms', 'Dumbbell'),
  // Legs
  L('squat', 'Back Squat', 'Legs', 'Barbell'),
  L('front-squat', 'Front Squat', 'Legs', 'Barbell'),
  L('leg-press', 'Leg Press', 'Legs', 'Machine'),
  L('romanian-deadlift', 'Romanian Deadlift', 'Legs', 'Barbell'),
  L('hack-squat', 'Hack Squat', 'Legs', 'Machine'),
  L('bulgarian-split-squat', 'Bulgarian Split Squat', 'Legs', 'Dumbbell'),
  L('lunge', 'Walking Lunge', 'Legs', 'Dumbbell'),
  L('goblet-squat', 'Goblet Squat', 'Legs', 'Dumbbell'),
  L('leg-extension', 'Leg Extension', 'Legs', 'Machine'),
  L('leg-curl', 'Lying Leg Curl', 'Legs', 'Machine'),
  L('hip-thrust', 'Hip Thrust', 'Legs', 'Barbell'),
  L('calf-raise', 'Standing Calf Raise', 'Legs', 'Machine'),
  L('seated-calf-raise', 'Seated Calf Raise', 'Legs', 'Machine'),
  // Core
  L('plank', 'Plank (seconds as reps)', 'Core', 'Bodyweight'),
  L('hanging-leg-raise', 'Hanging Leg Raise', 'Core', 'Bodyweight'),
  L('cable-crunch', 'Cable Crunch', 'Core', 'Cable'),
  L('ab-wheel', 'Ab Wheel Rollout', 'Core', 'Bodyweight'),
  L('crunch', 'Crunch', 'Core', 'Bodyweight'),
  L('russian-twist', 'Russian Twist', 'Core', 'Bodyweight'),
];

const BY_ID = new Map(LIBRARY.map((e) => [e.id, e]));

export function allExercises() {
  const custom = store.list('exercise').map((e) => ({ ...e, builtin: false }));
  return [...LIBRARY, ...custom].sort((a, b) => a.name.localeCompare(b.name));
}

export function exerciseById(id) {
  return BY_ID.get(id) || store.get('exercise', id) || null;
}

export function exerciseName(id, fallback = 'Exercise') {
  return exerciseById(id)?.name || fallback;
}

// rest: compound lifts get longer rest than isolation work
const X = (exerciseId, sets, reps, rest = 90) => ({ exerciseId, sets, reps, rest });

export const TEMPLATES = [
  {
    key: 'ppl',
    name: 'Push / Pull / Legs',
    blurb: '3 days, repeat once or twice a week. Classic split for intermediate lifters.',
    days: [
      { name: 'Push', exercises: [X('bench-press', 4, 8, 150), X('overhead-press', 3, 8, 120), X('incline-db-press', 3, 10), X('lateral-raise', 3, 15, 60), X('triceps-pushdown', 3, 12, 60)] },
      { name: 'Pull', exercises: [X('deadlift', 3, 5, 180), X('pull-up', 3, 8, 120), X('barbell-row', 3, 8, 120), X('face-pull', 3, 15, 60), X('barbell-curl', 3, 10, 60)] },
      { name: 'Legs', exercises: [X('squat', 4, 6, 180), X('romanian-deadlift', 3, 8, 120), X('leg-press', 3, 10), X('leg-curl', 3, 12, 60), X('calf-raise', 4, 12, 60)] },
    ],
  },
  {
    key: 'upper-lower',
    name: 'Upper / Lower',
    blurb: '4 days a week: two upper-body and two lower-body sessions.',
    days: [
      { name: 'Upper A', exercises: [X('bench-press', 4, 6, 150), X('barbell-row', 4, 8, 120), X('db-shoulder-press', 3, 10), X('lat-pulldown', 3, 10), X('db-curl', 3, 12, 60)] },
      { name: 'Lower A', exercises: [X('squat', 4, 6, 180), X('romanian-deadlift', 3, 8, 120), X('leg-extension', 3, 12, 60), X('calf-raise', 4, 12, 60)] },
      { name: 'Upper B', exercises: [X('overhead-press', 4, 6, 150), X('pull-up', 4, 8, 120), X('incline-db-press', 3, 10), X('seated-cable-row', 3, 10), X('triceps-pushdown', 3, 12, 60)] },
      { name: 'Lower B', exercises: [X('deadlift', 3, 5, 180), X('bulgarian-split-squat', 3, 10), X('leg-curl', 3, 12, 60), X('hanging-leg-raise', 3, 12, 60)] },
    ],
  },
  {
    key: 'full-body',
    name: 'Full Body (beginner)',
    blurb: '3 days a week, simple compound lifts. Add a little weight each session.',
    days: [
      { name: 'Full Body A', exercises: [X('squat', 3, 5, 150), X('bench-press', 3, 5, 150), X('barbell-row', 3, 8, 120), X('plank', 3, 30, 60)] },
      { name: 'Full Body B', exercises: [X('squat', 3, 5, 150), X('overhead-press', 3, 5, 150), X('deadlift', 1, 5, 180), X('lat-pulldown', 3, 10)] },
    ],
  },
];
