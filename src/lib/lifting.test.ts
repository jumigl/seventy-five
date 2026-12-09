import { describe, expect, it } from 'vitest'
import { DEFAULT_PLAN, assignIds, exerciseHistory, knownExercises, newSession, nextWorkoutId, planProblem, scheme, sessionVolume, suggestWeight } from './lifting'
import type { LiftExercise, LiftSession, LiftSet, LiftWorkout } from './types'

const legPress = DEFAULT_PLAN[0].exercises[0] // 3 x 15
const pushups: LiftExercise = { id: 'pushups', name: 'Push-ups', kind: 'reps', sets: 3, reps: 10 }
const yoga: LiftExercise = { id: 'yoga', name: 'Vinyasa flow', kind: 'time', sets: 1, reps: 0, minutes: 30 }

function session(workoutId: string, date: string, startedAt: number, sets: LiftSet[], exerciseId = 'leg-press'): LiftSession {
  return { id: date + exerciseId, date, workoutId, startedAt, finishedAt: startedAt + 1, entries: [{ exerciseId, sets }] }
}
const set = (weight: number, reps: number, done = true): LiftSet => ({ weight, reps, done })

describe('rotation', () => {
  it('cycles through the routines in order', () => {
    const plan: LiftWorkout[] = [...DEFAULT_PLAN, { id: 'y', name: 'Yoga', exercises: [yoga] }]
    expect(nextWorkoutId(plan, [])).toBe('w1')
    expect(nextWorkoutId(plan, [session('w1', '2026-12-01', 1, [])])).toBe('w2')
    expect(nextWorkoutId(plan, [session('w1', '2026-12-01', 1, []), session('w2', '2026-12-03', 2, [])])).toBe('y')
    expect(nextWorkoutId(plan, [session('y', '2026-12-04', 3, [])])).toBe('w1')
  })

  it('starts over when the last routine was removed from the plan', () => {
    expect(nextWorkoutId(DEFAULT_PLAN, [session('gone', '2026-12-01', 1, [])])).toBe('w1')
  })
})

describe('progression', () => {
  it('goes up a step once every set hits the target reps', () => {
    const s = [session('w1', '2026-12-01', 1, [set(90, 15), set(90, 15), set(90, 15)])]
    expect(suggestWeight(legPress, s, 'lb')).toEqual({ weight: 95, up: true })
    expect(suggestWeight(legPress, s, 'kg')).toEqual({ weight: 92.5, up: true })
  })

  it('stays put when reps fall short or a set was skipped', () => {
    const short = [session('w1', '2026-12-01', 1, [set(90, 15), set(90, 15), set(90, 12)])]
    expect(suggestWeight(legPress, short, 'lb')).toEqual({ weight: 90, up: false })
    const skipped = [session('w1', '2026-12-01', 1, [set(90, 15), set(90, 15), set(90, 15, false)])]
    expect(suggestWeight(legPress, skipped, 'lb')).toEqual({ weight: 90, up: false })
  })

  it('uses the most recent session with that exercise', () => {
    const s = [session('w1', '2026-12-01', 1, [set(80, 15), set(80, 15), set(80, 15)]), session('w2', '2026-12-03', 2, [set(85, 10), set(85, 10), set(85, 9)])]
    expect(suggestWeight(legPress, s, 'lb').weight).toBe(85)
  })

  it('suggests more reps for body-weight exercises and nothing for timed ones', () => {
    const r = [session('a', '2026-12-01', 1, [{ reps: 10, done: true }, { reps: 10, done: true }, { reps: 10, done: true }], 'pushups')]
    expect(suggestWeight(pushups, r, 'lb')).toEqual({ up: true })
    const t = [session('a', '2026-12-01', 1, [{ minutes: 30, done: true }], 'yoga')]
    expect(suggestWeight(yoga, t, 'lb')).toEqual({ up: false })
  })
})

describe('sessions', () => {
  it('prefills from the suggestion and snapshots the plan', () => {
    const s = newSession(DEFAULT_PLAN[0], '2026-12-05', [session('w1', '2026-12-01', 1, [set(90, 15), set(90, 15), set(90, 15)])], 'lb')
    expect(s.name).toBe('Workout 1')
    expect(s.entries[0].ex?.name).toBe('Leg press')
    expect(s.entries[0].sets).toEqual([set(95, 15, false), set(95, 15, false), set(95, 15, false)])
    expect(s.entries[1].sets[0].weight).toBeUndefined() // never done hamstring curls
  })

  it('prefills minutes for timed exercises', () => {
    const s = newSession({ id: 'y', name: 'Yoga', exercises: [yoga] }, '2026-12-05', [], 'lb')
    expect(s.entries[0].sets).toEqual([{ minutes: 30, done: false }])
  })

  it('charts heaviest set, total reps or total minutes', () => {
    const w = [session('w1', '2026-12-01', 1, [set(90, 15), set(100, 8), set(120, 5, false)])]
    expect(exerciseHistory(legPress, w, 'lb')).toEqual([{ date: '2026-12-01', value: 100, detail: '100 lb × 8' }])
    expect(sessionVolume(w[0])).toBe(90 * 15 + 100 * 8)
    const r = [session('a', '2026-12-01', 1, [{ reps: 10, done: true }, { reps: 8, done: true }], 'pushups')]
    expect(exerciseHistory(pushups, r, 'lb')[0].value).toBe(18)
    const t = [session('a', '2026-12-01', 1, [{ minutes: 30, done: true }, { minutes: 15, done: true }], 'yoga')]
    expect(exerciseHistory(yoga, t, 'lb')[0]).toMatchObject({ value: 45, detail: '45 min' })
  })
})

describe('editing the plan', () => {
  it('keeps ids on renames, reuses ids by name, and starts fresh when the type changes', () => {
    const known = knownExercises(DEFAULT_PLAN, [])
    const draft: LiftWorkout[] = [
      { id: 'w1', name: ' Legs ', exercises: [{ ...legPress, name: 'Leg press machine' }, { id: '', name: 'chest press', sets: 3, reps: 10 }] },
      { id: '', name: 'Yoga', exercises: [{ ...yoga, id: '' }, { ...DEFAULT_PLAN[0].exercises[3], kind: 'reps' }] },
    ]
    const out = assignIds(draft, known)
    expect(out[0].name).toBe('Legs')
    expect(out[0].exercises[0].id).toBe('leg-press')
    expect(out[0].exercises[1].id).toBe('chest-press')
    expect(out[1].id).not.toBe('')
    expect(out[1].exercises[0].id).not.toBe('')
    expect(out[1].exercises[1].id).not.toBe('lat-pulldown')
  })

  it('remembers exercises that were removed from the plan', () => {
    const s = newSession({ id: 'x', name: 'Old', exercises: [pushups] }, '2026-12-01', [], 'lb')
    expect(knownExercises(DEFAULT_PLAN, [{ ...s, finishedAt: 2 }]).map((e) => e.id)).toContain('pushups')
  })

  it('explains what blocks saving', () => {
    expect(planProblem([])).toBe('Add at least one routine.')
    expect(planProblem([{ id: '', name: 'Yoga', exercises: [{ ...yoga, minutes: 0 }] }])).toBe('Vinyasa flow needs a target.')
    expect(planProblem(DEFAULT_PLAN)).toBeUndefined()
    expect(scheme(yoga)).toBe('30 min')
  })
})
