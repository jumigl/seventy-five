import type { ExerciseKind, LiftExercise, LiftSession, LiftWorkout } from './types'

const EX = {
  legPress: { id: 'leg-press', name: 'Leg press', sets: 3, reps: 15, note: 'Quads, hamstrings, calves and glutes. Like a squat with less need for core strength and balance.' },
  hamCurl: { id: 'hamstring-curl', name: 'Hamstring curl', sets: 2, reps: 15, note: 'Isolates the backs of the thighs, which get tight and weak from sitting.' },
  legExt: { id: 'leg-extension', name: 'Leg extension', sets: 2, reps: 15, note: 'Isolates the quads.' },
  chestPress: { id: 'chest-press', name: 'Chest press', sets: 3, reps: 12, note: 'Chest, shoulders and triceps. A machine version of the bench press without the barbell.' },
  latPull: { id: 'lat-pulldown', name: 'Lat pulldown', sets: 3, reps: 12, note: 'Back (mostly the lats), biceps and forearms.' },
  bicepCurl: { id: 'bicep-curl', name: 'Bicep curl', sets: 2, reps: 15, note: 'The machine steadies your arm so only the biceps work.' },
  tricepExt: { id: 'tricep-extension', name: 'Tricep extension', sets: 2, reps: 15, note: 'The backs of the upper arms.' },
  shoulderPress: { id: 'shoulder-press', name: 'Shoulder press', sets: 2, reps: 15, note: 'Shoulders, without the core stability free weights need.' },
} satisfies Record<string, LiftExercise>

/** Starter plan: two machine workouts sharing four compound lifts, alternated. */
export const DEFAULT_PLAN: LiftWorkout[] = [
  { id: 'w1', name: 'Workout 1', exercises: [EX.legPress, EX.hamCurl, EX.chestPress, EX.latPull, EX.bicepCurl, EX.shoulderPress] },
  { id: 'w2', name: 'Workout 2', exercises: [EX.legPress, EX.legExt, EX.chestPress, EX.latPull, EX.tricepExt, EX.shoulderPress] },
]

export const KIND_LABEL: Record<ExerciseKind, string> = { weight: 'Weights', reps: 'Body weight', time: 'Timed' }

export const kindOf = (ex: LiftExercise): ExerciseKind => ex.kind ?? 'weight'
export const planOf = (plan?: LiftWorkout[]) => (plan?.length ? plan : DEFAULT_PLAN)

/** "3 × 15", "30 min" or "2 × 10 min". */
export function scheme(ex: LiftExercise): string {
  if (kindOf(ex) === 'time') return ex.sets > 1 ? `${ex.sets} × ${ex.minutes ?? 0} min` : `${ex.minutes ?? 0} min`
  return `${ex.sets} × ${ex.reps}`
}

const DEFAULT_EXERCISES = new Map(DEFAULT_PLAN.flatMap((w) => w.exercises).map((e) => [e.id, e]))

/** The exercise as it was when the session started (older sessions only stored the id). */
export const entryExercise = (e: LiftSession['entries'][number]) => e.ex ?? DEFAULT_EXERCISES.get(e.exerciseId)
export const sessionName = (s: LiftSession) => s.name ?? DEFAULT_PLAN.find((w) => w.id === s.workoutId)?.name ?? 'Workout'

/** Every exercise in the plan, plus ones only in your history, latest definition first. */
export function knownExercises(plan: LiftWorkout[], finished: LiftSession[]): LiftExercise[] {
  const out = new Map<string, LiftExercise>()
  for (const w of plan) for (const e of w.exercises) if (!out.has(e.id)) out.set(e.id, e)
  for (const s of [...finished].sort((a, b) => b.startedAt - a.startedAt))
    for (const e of s.entries) {
      const ex = entryExercise(e)
      if (ex && !out.has(ex.id)) out.set(ex.id, ex)
    }
  return [...out.values()]
}

/** Rotate: the routine after the last finished one that's still in the plan. */
export function nextWorkoutId(plan: LiftWorkout[], finished: LiftSession[]): string {
  const last = [...finished].sort((a, b) => b.startedAt - a.startedAt)[0]
  const i = last ? plan.findIndex((w) => w.id === last.workoutId) : -1
  return plan[(i + 1) % plan.length].id
}

/** The completed sets from the most recent finished session that included this exercise. */
export function lastPerformance(exerciseId: string, finished: LiftSession[]) {
  const sorted = [...finished].sort((a, b) => b.startedAt - a.startedAt)
  for (const s of sorted) {
    const sets = s.entries.find((e) => e.exerciseId === exerciseId)?.sets.filter((x) => x.done)
    if (sets?.length) return { date: s.date, sets }
  }
  return undefined
}

export const STEP = { lb: 5, kg: 2.5 } as const

/** Whether last time every prescribed set reached the target reps (at the top weight, for weighted lifts). */
function hitEverything(ex: LiftExercise, sets: { weight?: number; reps?: number }[], top?: number) {
  return sets.length >= ex.sets && sets.every((s) => (top == null || s.weight === top) && (s.reps ?? 0) >= ex.reps)
}

/**
 * Double progression. Weighted: once every set hits the target reps at one weight, go up one step,
 * otherwise stay at the heaviest weight used. Body weight: `up` means add reps.
 */
export function suggestWeight(ex: LiftExercise, finished: LiftSession[], unit: 'lb' | 'kg'): { weight?: number; up: boolean } {
  const last = lastPerformance(ex.id, finished)
  if (!last || kindOf(ex) === 'time') return { up: false }
  if (kindOf(ex) === 'reps') return { up: hitEverything(ex, last.sets) }
  const weights = last.sets.map((s) => s.weight).filter((w): w is number => w != null && w > 0)
  if (!weights.length) return { up: false }
  const top = Math.max(...weights)
  return hitEverything(ex, last.sets, top) ? { weight: top + STEP[unit], up: true } : { weight: top, up: false }
}

export interface HistoryPoint {
  date: string
  value: number
  detail: string
}

/** One point per finished session: heaviest set (weights), total reps (body weight) or total minutes (timed). Oldest first. */
export function exerciseHistory(ex: LiftExercise, finished: LiftSession[], unit: 'lb' | 'kg'): HistoryPoint[] {
  const kind = kindOf(ex)
  return [...finished]
    .sort((a, b) => a.startedAt - b.startedAt)
    .flatMap((s) => {
      const sets = s.entries.find((e) => e.exerciseId === ex.id)?.sets.filter((x) => x.done) ?? []
      if (kind === 'time') {
        const m = sets.reduce((t, x) => t + (x.minutes ?? 0), 0)
        return m ? [{ date: s.date, value: m, detail: `${m} min` }] : []
      }
      if (kind === 'reps') {
        const r = sets.reduce((t, x) => t + (x.reps ?? 0), 0)
        return r ? [{ date: s.date, value: r, detail: `${r} reps (${sets.map((x) => x.reps ?? 0).join(', ')})` }] : []
      }
      const weighted = sets.filter((x) => x.weight)
      if (!weighted.length) return []
      const top = Math.max(...weighted.map((x) => x.weight!))
      const reps = weighted.find((x) => x.weight === top)?.reps ?? 0
      return [{ date: s.date, value: top, detail: `${top} ${unit} × ${reps}` }]
    })
}

export function sessionVolume(s: LiftSession): number {
  return s.entries.reduce((sum, e) => sum + e.sets.reduce((t, x) => t + (x.done ? (x.weight ?? 0) * (x.reps ?? 0) : 0), 0), 0)
}

export function sessionMinutesLogged(s: LiftSession): number {
  return s.entries.reduce((sum, e) => sum + e.sets.reduce((t, x) => t + (x.done ? (x.minutes ?? 0) : 0), 0), 0)
}

export function newSession(w: LiftWorkout, date: string, finished: LiftSession[], unit: 'lb' | 'kg'): LiftSession {
  return {
    id: crypto.randomUUID(),
    date,
    workoutId: w.id,
    name: w.name,
    startedAt: Date.now(),
    entries: w.exercises.map((ex) => {
      const kind = kindOf(ex)
      const { weight } = suggestWeight(ex, finished, unit)
      const set = kind === 'time' ? { minutes: ex.minutes, done: false } : kind === 'reps' ? { reps: ex.reps, done: false } : { weight, reps: ex.reps, done: false }
      return { exerciseId: ex.id, ex, sets: Array.from({ length: Math.max(1, ex.sets) }, () => ({ ...set })) }
    }),
  }
}

const norm = (s: string) => s.trim().toLowerCase()

/**
 * Give edited plan rows stable ids. An existing row keeps its id (so a rename keeps its history) unless its
 * type changed. A new row reuses the id of a known exercise with the same name and type, so progress
 * carries across routines; otherwise it gets a fresh id.
 */
export function assignIds(draft: LiftWorkout[], known: LiftExercise[]): LiftWorkout[] {
  const origKind = new Map(known.map((e) => [e.id, kindOf(e)]))
  const byName = new Map<string, string>()
  for (const e of known) byName.set(`${kindOf(e)}:${norm(e.name)}`, e.id)
  return draft.map((w) => ({
    ...w,
    id: w.id || crypto.randomUUID(),
    name: w.name.trim(),
    exercises: w.exercises.map((e) => {
      const key = `${kindOf(e)}:${norm(e.name)}`
      const keep = e.id && origKind.get(e.id) === kindOf(e) ? e.id : ''
      const id = keep || byName.get(key) || crypto.randomUUID()
      if (!byName.has(key)) byName.set(key, id)
      return { ...e, id, name: e.name.trim(), note: e.note?.trim() || undefined }
    }),
  }))
}

/** Why a plan can't be saved yet, or undefined if it's fine. */
export function planProblem(draft: LiftWorkout[]): string | undefined {
  if (!draft.length) return 'Add at least one routine.'
  for (const w of draft) {
    if (!w.name.trim()) return 'Every routine needs a name.'
    if (!w.exercises.length) return `${w.name.trim()} needs at least one exercise.`
    for (const e of w.exercises) {
      if (!e.name.trim()) return `Name every exercise in ${w.name.trim()}.`
      if (e.sets < 1) return `${e.name} needs at least 1 set.`
      if (kindOf(e) === 'time' ? !(e.minutes! > 0) : e.reps < 1) return `${e.name} needs a target.`
    }
  }
  return undefined
}
