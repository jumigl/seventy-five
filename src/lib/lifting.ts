import type { LiftExercise, LiftSession, LiftWorkout } from './types'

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

/** Two machine workouts sharing four compound lifts; alternate them. */
export const LIFT_WORKOUTS: LiftWorkout[] = [
  { id: 'w1', name: 'Workout 1', exercises: [EX.legPress, EX.hamCurl, EX.chestPress, EX.latPull, EX.bicepCurl, EX.shoulderPress] },
  { id: 'w2', name: 'Workout 2', exercises: [EX.legPress, EX.legExt, EX.chestPress, EX.latPull, EX.tricepExt, EX.shoulderPress] },
]

export const ALL_EXERCISES: LiftExercise[] = Object.values(EX)

export const workoutById = (id: string) => LIFT_WORKOUTS.find((w) => w.id === id) ?? LIFT_WORKOUTS[0]
export const exerciseById = (id: string) => ALL_EXERCISES.find((e) => e.id === id)

/** Alternate: the workout after the last finished one. */
export function nextWorkoutId(finished: LiftSession[]): string {
  const last = latest(finished)
  if (!last) return LIFT_WORKOUTS[0].id
  const i = LIFT_WORKOUTS.findIndex((w) => w.id === last.workoutId)
  return LIFT_WORKOUTS[(i + 1) % LIFT_WORKOUTS.length].id
}

function latest(sessions: LiftSession[]): LiftSession | undefined {
  return sessions.reduce<LiftSession | undefined>((a, s) => (!a || s.startedAt > a.startedAt ? s : a), undefined)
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

/**
 * Double progression: once every prescribed set hits the target reps at one weight, go up one step.
 * Otherwise stay at the heaviest weight used until you get all the reps.
 */
export function suggestWeight(ex: LiftExercise, finished: LiftSession[], unit: 'lb' | 'kg'): { weight?: number; up: boolean } {
  const last = lastPerformance(ex.id, finished)
  const weights = last?.sets.map((s) => s.weight).filter((w): w is number => w != null && w > 0) ?? []
  if (!last || !weights.length) return { up: false }
  const top = Math.max(...weights)
  const allReps = last.sets.length >= ex.sets && last.sets.every((s) => s.weight === top && (s.reps ?? 0) >= ex.reps)
  return allReps ? { weight: top + STEP[unit], up: true } : { weight: top, up: false }
}

/** Heaviest completed set per finished session for one exercise, oldest first. */
export function exerciseHistory(exerciseId: string, finished: LiftSession[]) {
  return [...finished]
    .sort((a, b) => a.startedAt - b.startedAt)
    .flatMap((s) => {
      const sets = s.entries.find((e) => e.exerciseId === exerciseId)?.sets.filter((x) => x.done && x.weight) ?? []
      if (!sets.length) return []
      const top = Math.max(...sets.map((x) => x.weight!))
      return [{ date: s.date, weight: top, reps: sets.find((x) => x.weight === top)?.reps ?? 0 }]
    })
}

export function sessionVolume(s: LiftSession): number {
  return s.entries.reduce((sum, e) => sum + e.sets.reduce((t, x) => t + (x.done ? (x.weight ?? 0) * (x.reps ?? 0) : 0), 0), 0)
}

export function newSession(workoutId: string, date: string, finished: LiftSession[], unit: 'lb' | 'kg'): LiftSession {
  const w = workoutById(workoutId)
  return {
    id: crypto.randomUUID(),
    date,
    workoutId,
    startedAt: Date.now(),
    entries: w.exercises.map((ex) => {
      const { weight } = suggestWeight(ex, finished, unit)
      return { exerciseId: ex.id, sets: Array.from({ length: ex.sets }, () => ({ weight, reps: ex.reps, done: false })) }
    }),
  }
}
