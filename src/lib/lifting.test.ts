import { describe, expect, it } from 'vitest'
import { LIFT_WORKOUTS, exerciseHistory, newSession, nextWorkoutId, sessionVolume, suggestWeight } from './lifting'
import type { LiftSession, LiftSet } from './types'

const legPress = LIFT_WORKOUTS[0].exercises[0] // 3 x 15

function session(workoutId: string, date: string, startedAt: number, legSets: LiftSet[]): LiftSession {
  return { id: date, date, workoutId, startedAt, finishedAt: startedAt + 1, entries: [{ exerciseId: 'leg-press', sets: legSets }] }
}
const set = (weight: number, reps: number, done = true): LiftSet => ({ weight, reps, done })

describe('lifting', () => {
  it('alternates workouts', () => {
    expect(nextWorkoutId([])).toBe('w1')
    expect(nextWorkoutId([session('w1', '2026-12-01', 1, [])])).toBe('w2')
    expect(nextWorkoutId([session('w1', '2026-12-01', 1, []), session('w2', '2026-12-03', 2, [])])).toBe('w1')
  })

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

  it('prefills a new session from the suggestion', () => {
    const s = newSession('w1', '2026-12-05', [session('w1', '2026-12-01', 1, [set(90, 15), set(90, 15), set(90, 15)])], 'lb')
    expect(s.entries[0].sets).toEqual([set(95, 15, false), set(95, 15, false), set(95, 15, false)])
    expect(s.entries[1].sets[0].weight).toBeUndefined() // never done hamstring curls
  })

  it('tracks the heaviest completed set and volume', () => {
    const s = [session('w1', '2026-12-01', 1, [set(90, 15), set(100, 8), set(120, 5, false)])]
    expect(exerciseHistory('leg-press', s)).toEqual([{ date: '2026-12-01', weight: 100, reps: 8 }])
    expect(sessionVolume(s[0])).toBe(90 * 15 + 100 * 8)
  })
})
