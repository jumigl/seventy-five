import { describe, expect, it } from 'vitest'
import { addDays, diffDays } from './dates'
import { acknowledgeMiss, celebration, challengeProgress, challengeStats, emptyDay, shareText, unacknowledgeMiss, recoveryLeft, taskStatus, workoutSlots, type Ctx } from './logic'
import { GALLON_ML, presetFor } from './presets'
import type { Challenge, DayLog, Tier } from './types'

const START = '2026-03-01' // spans the US DST change on 2026-03-08

function challenge(tier: Tier, over: Partial<Challenge> = {}): Challenge {
  const p = presetFor(tier)
  return { id: 'c1', name: p.name, tier, startDate: START, length: 75, resetOnMiss: p.resetOnMiss, tasks: p.tasks, status: 'active', attempt: 1, createdAt: 0, ...over }
}

/** A day that satisfies every 75 Hard task. */
function perfectHard(date: string): DayLog {
  return {
    ...emptyDay(date),
    checks: { diet: true, alcohol: true },
    waterMl: GALLON_ML,
    pages: 10,
    workouts: [
      { id: 'a', minutes: 45, type: 'Strength', outdoor: false },
      { id: 'b', minutes: 50, type: 'Walk', outdoor: true },
    ],
  }
}

function ctxOf(c: Challenge, days: DayLog[], photos: string[] = []): Ctx {
  return { challenge: c, days: new Map(days.map((d) => [d.date, d])), photoDates: new Set(photos) }
}

describe('dates', () => {
  it('counts whole days across DST', () => {
    expect(diffDays('2026-03-07', '2026-03-09')).toBe(2)
    expect(addDays(START, 74)).toBe('2026-05-14')
  })
})

describe('workouts', () => {
  const hard = challenge('hard').tasks.find((t) => t.kind === 'workout')!

  it('requires one of two workouts outdoors on 75 Hard', () => {
    const indoorOnly: DayLog = {
      ...emptyDay(START),
      workouts: [
        { id: 'a', minutes: 60, type: 'Strength', outdoor: false },
        { id: 'b', minutes: 60, type: 'Yoga', outdoor: false },
      ],
    }
    expect(workoutSlots(hard, indoorOnly)).toEqual({ filled: 1, needed: 2, outdoorShort: 1 })
  })

  it('ignores workouts shorter than the minimum', () => {
    const d = perfectHard(START)
    d.workouts[0].minutes = 30
    expect(workoutSlots(hard, d).filled).toBe(1)
  })

  it('accepts two outdoor workouts', () => {
    const d = perfectHard(START)
    d.workouts[0].outdoor = true
    expect(workoutSlots(hard, d).filled).toBe(2)
  })
})

describe('75 Soft recovery days', () => {
  const c = challenge('soft')
  const task = c.tasks.find((t) => t.kind === 'workout')!

  it('allows one recovery day per challenge week', () => {
    const d1 = { ...emptyDay(START), recovery: true }
    const d2 = { ...emptyDay(addDays(START, 2)), recovery: true }
    const ctx = ctxOf(c, [d1, d2])
    expect(taskStatus(task, d1.date, ctx).done).toBe(true)
    expect(taskStatus(task, d2.date, ctx).done).toBe(false)
    expect(recoveryLeft(c, task, d2.date, ctx.days)).toBe(0)
  })

  it('resets the allowance on Day 8', () => {
    const d1 = { ...emptyDay(START), recovery: true }
    const d8 = { ...emptyDay(addDays(START, 7)), recovery: true }
    const ctx = ctxOf(c, [d1, d8])
    expect(taskStatus(task, d8.date, ctx).done).toBe(true)
  })
})

describe('challenge progress', () => {
  it('counts a streak and flags the first missed day', () => {
    const c = challenge('hard')
    const days = [0, 1, 2, 4].map((i) => perfectHard(addDays(START, i)))
    const photos = days.map((d) => d.date)
    const p = challengeProgress(ctxOf(c, days, photos), addDays(START, 5))
    expect(p.current).toBe(6)
    expect(p.completed).toBe(4)
    expect(p.firstMiss).toEqual({ date: addDays(START, 3), n: 4 })
    expect(p.streak).toBe(1) // Day 5 only; today (Day 6) is still in progress
    expect(p.longest).toBe(3)
    expect(p.cells[5].state).toBe('today')
    expect(p.cells[6].state).toBe('future')
  })

  it('needs the progress photo on 75 Hard', () => {
    const c = challenge('hard')
    const p = challengeProgress(ctxOf(c, [perfectHard(START)]), addDays(START, 1))
    expect(p.firstMiss?.n).toBe(1)
  })

  it('marks a 75-day run finished', () => {
    const c = challenge('hard', { length: 3 })
    const days = [0, 1, 2].map((i) => perfectHard(addDays(START, i)))
    const p = challengeProgress(ctxOf(c, days, days.map((d) => d.date)), addDays(START, 2))
    expect(p.finished).toBe(true)
    expect(p.streak).toBe(3)
  })
})

describe('stats', () => {
  it('totals logs and computes per-task hit rates over elapsed days', () => {
    const c = challenge('hard')
    const days = [perfectHard(START), { ...emptyDay(addDays(START, 1)), pages: 4, book: 'Atomic Habits' }]
    const s = challengeStats(ctxOf(c, days, [START]), addDays(START, 2))
    expect(s.countedDays).toBe(2)
    expect(s.totalPages).toBe(14)
    expect(s.workoutMinutes).toBe(95)
    expect(s.outdoorCount).toBe(1)
    expect(s.books).toEqual(['Atomic Habits'])
    expect(s.taskRates.find((r) => r.task.kind === 'reading')!.hits).toBe(1)
    expect(s.series).toHaveLength(3)
  })
})

describe('acknowledging missed days', () => {
  const hard = () => challenge('hard', { length: 4 })
  const perfect = (i: number) => perfectHard(addDays(START, i))

  it('turns a miss into an excused day and clears the restart prompt', () => {
    const c = hard()
    const days = [perfect(0), perfect(2)]
    const photos = days.map((d) => d.date)
    expect(challengeProgress(ctxOf(c, days, photos), addDays(START, 3)).firstMiss?.n).toBe(2)

    const acked = { ...c, ...acknowledgeMiss(c, addDays(START, 1), false) }
    const p = challengeProgress(ctxOf(acked, days, photos), addDays(START, 3))
    expect(p.firstMiss).toBeUndefined()
    expect(p.cells[1].state).toBe('excused')
    expect(p.unacked).toBe(0)
    expect(p.excused).toBe(1)
    expect(p.completed).toBe(2)
    expect(p.streak).toBe(1) // an excused miss still breaks the streak
    expect(acked.length).toBe(4)
  })

  it('adds a day to the end, and undo removes it', () => {
    const c = hard()
    const extended = { ...c, ...acknowledgeMiss(c, addDays(START, 1), true) }
    expect(extended.length).toBe(5)
    expect(challengeProgress(ctxOf(extended, []), START).added).toBe(1)

    // Switching the same day to "no extra day" removes it again rather than double-counting.
    const switched = { ...extended, ...acknowledgeMiss(extended, addDays(START, 1), false) }
    expect(switched.length).toBe(4)

    const undone = { ...extended, ...unacknowledgeMiss(extended, addDays(START, 1)) }
    expect(undone.length).toBe(4)
    expect(undone.misses).toEqual({})
  })

  it('finishes once every day is complete or excused', () => {
    const c = hard()
    const acked = { ...c, ...acknowledgeMiss(c, addDays(START, 1), true) } // now 5 days
    const days = [0, 2, 3, 4].map(perfect)
    const p = challengeProgress(ctxOf(acked, days, days.map((d) => d.date)), addDays(START, 4))
    expect(p.finished).toBe(true)
    expect(p.completed).toBe(4)
  })
})

describe('share text', () => {
  it('says the day, streak and book', () => {
    const c = challenge('hard', { tasks: challenge('hard').tasks.filter((t) => t.kind !== 'photo') })
    const days = [0, 1, 3, 4, 5, 6, 7].map((i) => perfectHard(addDays(START, i)))
    days[5].book = 'Atomic Habits'
    days.push({ ...emptyDay(addDays(START, 8)), pages: 4 })
    expect(shareText(ctxOf(c, days), addDays(START, 8))).toBe('Day 9 of 75\n🔥 5-day streak\n📖 Atomic Habits, 4 pages today')
  })

  it('leaves out a zero streak and a missing book', () => {
    expect(shareText(ctxOf(challenge('hard'), []), addDays(START, 1))).toBe('Day 2 of 75')
  })
})

describe('celebration', () => {
  it('picks a small one for normal days, bigger for milestones, biggest for the last day', () => {
    expect(celebration(12, 75).size).toBe('day')
    expect(celebration(7, 75).size).toBe('milestone')
    expect(celebration(37, 75).size).toBe('milestone')
    expect(celebration(68, 75).size).toBe('milestone')
    expect(celebration(21, 75).title).toBe('Day 21')
    expect(celebration(75, 75).size).toBe('finish')
    // A day added after a miss pushes the finish back.
    expect(celebration(75, 76).size).toBe('day')
    // Short challenges finish without a stray milestone first.
    expect(celebration(30, 30).size).toBe('finish')
  })
})
