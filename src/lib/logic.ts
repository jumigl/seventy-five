import { addDays, diffDays } from './dates'
import type { Challenge, DayLog, TaskDef, TaskStatus } from './types'

export function emptyDay(date: string): DayLog {
  return { date, checks: {}, waterMl: 0, pages: 0, workouts: [] }
}

export function dayNumber(c: Challenge, date: string): number {
  return diffDays(c.startDate, date) + 1
}

export function endDate(c: Challenge): string {
  return addDays(c.startDate, c.length - 1)
}

export function inChallenge(c: Challenge, date: string): boolean {
  const n = dayNumber(c, date)
  return n >= 1 && n <= c.length
}

/** How many workout slots are filled, honouring the outdoor requirement. */
export function workoutSlots(task: TaskDef, day: DayLog): { filled: number; needed: number; outdoorShort: number } {
  const needed = task.count ?? 1
  const min = task.minMinutes ?? 0
  const outdoorNeeded = Math.min(task.outdoorCount ?? 0, needed)
  const q = day.workouts.filter((w) => w.minutes >= min)
  const outdoorQ = q.filter((w) => w.outdoor).length
  const outdoorUsed = Math.min(outdoorQ, outdoorNeeded)
  const otherUsed = Math.min(q.length - outdoorUsed, needed - outdoorNeeded)
  return { filled: outdoorUsed + otherUsed, needed, outdoorShort: outdoorNeeded - outdoorUsed }
}

/** A recovery day counts if it's within the weekly allowance (challenge weeks start on Day 1, 8, 15…). */
export function recoveryValid(c: Challenge, task: TaskDef, date: string, days: Map<string, DayLog>): boolean {
  const allowance = task.recoveryPerWeek ?? 0
  if (!allowance || !days.get(date)?.recovery) return false
  const n = dayNumber(c, date)
  const weekStart = addDays(c.startDate, Math.floor((n - 1) / 7) * 7)
  let used = 0
  for (let d = weekStart; d <= date; d = addDays(d, 1)) if (days.get(d)?.recovery) used++
  return used <= allowance
}

export function recoveryLeft(c: Challenge, task: TaskDef, date: string, days: Map<string, DayLog>): number {
  const allowance = task.recoveryPerWeek ?? 0
  const n = dayNumber(c, date)
  const weekStart = addDays(c.startDate, Math.floor((n - 1) / 7) * 7)
  let used = 0
  for (let i = 0; i < 7; i++) {
    const d = addDays(weekStart, i)
    if (d !== date && days.get(d)?.recovery) used++
  }
  return Math.max(0, allowance - used)
}

export interface Ctx {
  challenge: Challenge
  days: Map<string, DayLog>
  photoDates: Set<string>
}

export function taskStatus(task: TaskDef, date: string, ctx: Ctx, units: 'oz' | 'ml' = 'oz'): TaskStatus {
  const day = ctx.days.get(date) ?? emptyDay(date)
  switch (task.kind) {
    case 'workout': {
      if (recoveryValid(ctx.challenge, task, date, ctx.days)) return { done: true, progress: 1, detail: 'Recovery day' }
      const s = workoutSlots(task, day)
      const extra = s.filled < s.needed && s.outdoorShort > 0 && day.workouts.length >= s.needed ? ' · needs outdoor' : ''
      return { done: s.filled >= s.needed, progress: s.filled / s.needed, detail: `${s.filled} of ${s.needed}${extra}` }
    }
    case 'water': {
      const target = task.target ?? 1
      const have = day.waterMl
      return { done: have >= target, progress: Math.min(1, have / target), detail: `${fmtVolume(have, units)} of ${fmtVolume(target, units)}` }
    }
    case 'reading': {
      const target = task.target ?? 10
      return { done: day.pages >= target, progress: Math.min(1, day.pages / target), detail: `${day.pages} of ${target} pages` }
    }
    case 'steps': {
      const target = task.target ?? 10000
      const have = day.steps ?? 0
      return { done: have >= target, progress: Math.min(1, have / target), detail: `${have.toLocaleString()} of ${target.toLocaleString()}` }
    }
    case 'photo': {
      const done = ctx.photoDates.has(date)
      return { done, progress: done ? 1 : 0, detail: done ? 'Saved' : 'Not yet' }
    }
    case 'check': {
      const done = !!day.checks[task.id]
      return { done, progress: done ? 1 : 0, detail: done ? 'Done' : 'Not yet' }
    }
  }
}

export function dayComplete(date: string, ctx: Ctx): boolean {
  return ctx.challenge.tasks.every((t) => taskStatus(t, date, ctx).done)
}

export function dayProgress(date: string, ctx: Ctx): number {
  const tasks = ctx.challenge.tasks
  if (!tasks.length) return 0
  return tasks.filter((t) => taskStatus(t, date, ctx).done).length / tasks.length
}

/** `excused` is a missed day the user acknowledged and moved on from. */
export type Cell = 'done' | 'missed' | 'excused' | 'today' | 'future'

export interface Progress {
  /** Day number for `todayKey`, clamped to the challenge. */
  current: number
  cells: { date: string; n: number; state: Cell; progress: number }[]
  completed: number
  streak: number
  longest: number
  /** First missed past day not yet acknowledged — for reset-on-miss challenges, this ends the attempt. */
  firstMiss?: { date: string; n: number }
  /** How many missed days still need acknowledging. */
  unacked: number
  /** Acknowledged misses, and how many of those added a day to the end. */
  excused: number
  added: number
  finished: boolean
}

export function challengeProgress(ctx: Ctx, todayKey: string): Progress {
  const c = ctx.challenge
  const cells: Progress['cells'] = []
  let completed = 0
  let run = 0
  let longest = 0
  let firstMiss: Progress['firstMiss']
  let unacked = 0
  let excused = 0
  for (let n = 1; n <= c.length; n++) {
    const date = addDays(c.startDate, n - 1)
    const isPast = date < todayKey
    const complete = date <= todayKey && dayComplete(date, ctx)
    const progress = date <= todayKey ? dayProgress(date, ctx) : 0
    let state: Cell
    if (complete) state = 'done'
    else if (isPast) state = c.misses?.[date] ? 'excused' : 'missed'
    else if (date === todayKey) state = 'today'
    else state = 'future'
    if (complete) {
      completed++
      run++
      longest = Math.max(longest, run)
    } else if (isPast) {
      run = 0
      if (state === 'excused') excused++
      else {
        unacked++
        firstMiss ??= { date, n }
      }
    }
    cells.push({ date, n, state, progress })
  }

  // Current streak: count back from today (or yesterday if today isn't finished yet).
  let streak = 0
  let i = Math.min(c.length, dayNumber(c, todayKey)) - 1
  if (i >= 0 && cells[i]?.state === 'today') i--
  while (i >= 0 && cells[i].state === 'done') {
    streak++
    i--
  }

  return {
    current: Math.max(1, Math.min(c.length, dayNumber(c, todayKey))),
    cells,
    completed,
    streak,
    longest,
    firstMiss,
    unacked,
    excused,
    added: Object.values(c.misses ?? {}).filter((m) => m.extend).length,
    // Done once every day is either complete or an acknowledged miss.
    finished: cells.every((x) => x.state === 'done' || x.state === 'excused'),
  }
}

export interface Stats {
  countedDays: number
  totalWaterMl: number
  totalPages: number
  workoutCount: number
  workoutMinutes: number
  outdoorCount: number
  avgSteps?: number
  books: string[]
  taskRates: { task: TaskDef; rate: number; hits: number }[]
  series: { date: string; n: number; waterMl: number; pages: number; workoutMinutes: number; steps?: number }[]
}

/** Aggregates over every elapsed day; today only counts toward hit rates once it's complete. */
export function challengeStats(ctx: Ctx, todayKey: string): Stats {
  const c = ctx.challenge
  const last = endDate(c) < todayKey ? endDate(c) : todayKey
  const series: Stats['series'] = []
  const books = new Set<string>()
  let totalWaterMl = 0
  let totalPages = 0
  let workoutCount = 0
  let workoutMinutes = 0
  let outdoorCount = 0
  let stepSum = 0
  let stepDays = 0
  const hits = new Map<string, number>()
  let countedDays = 0

  for (let d = c.startDate; d <= last; d = addDays(d, 1)) {
    const day = ctx.days.get(d) ?? emptyDay(d)
    const water = day.waterMl
    const minutes = day.workouts.reduce((s, w) => s + w.minutes, 0)
    totalWaterMl += water
    totalPages += day.pages
    workoutCount += day.workouts.length
    workoutMinutes += minutes
    outdoorCount += day.workouts.filter((w) => w.outdoor).length
    if (day.book?.trim()) books.add(day.book.trim())
    if (day.steps != null) {
      stepSum += day.steps
      stepDays++
    }
    series.push({ date: d, n: dayNumber(c, d), waterMl: water, pages: day.pages, workoutMinutes: minutes, steps: day.steps })

    const counts = d < todayKey || dayComplete(d, ctx)
    if (!counts) continue
    countedDays++
    for (const t of c.tasks) if (taskStatus(t, d, ctx).done) hits.set(t.id, (hits.get(t.id) ?? 0) + 1)
  }

  return {
    countedDays,
    totalWaterMl,
    totalPages,
    workoutCount,
    workoutMinutes,
    outdoorCount,
    avgSteps: stepDays ? Math.round(stepSum / stepDays) : undefined,
    books: [...books],
    taskRates: c.tasks.map((task) => {
      const h = hits.get(task.id) ?? 0
      return { task, hits: h, rate: countedDays ? h / countedDays : 0 }
    }),
    series,
  }
}

export function fmtVolume(ml: number, units: 'oz' | 'ml'): string {
  if (units === 'ml') return ml >= 1000 ? `${(ml / 1000).toFixed(ml % 1000 ? 1 : 0)} L` : `${Math.round(ml)} ml`
  return `${Math.round(ml / 29.5735)} oz`
}

/** Acknowledge a missed day, optionally adding a day to the end of the challenge. */
export function acknowledgeMiss(c: Challenge, date: string, extend: boolean): Pick<Challenge, 'misses' | 'length'> {
  const prev = c.misses?.[date]
  const delta = (extend ? 1 : 0) - (prev?.extend ? 1 : 0)
  return { misses: { ...c.misses, [date]: { extend } }, length: c.length + delta }
}

/** Undo an acknowledgement, removing the added day if there was one. */
export function unacknowledgeMiss(c: Challenge, date: string): Pick<Challenge, 'misses' | 'length'> {
  const { [date]: prev, ...rest } = c.misses ?? {}
  return { misses: rest, length: c.length - (prev?.extend ? 1 : 0) }
}

/** The book you're on: the latest one logged on or before `date` in this challenge. */
export function currentBook(ctx: Ctx, date: string): string | undefined {
  for (let d = date; d >= ctx.challenge.startDate; d = addDays(d, -1)) {
    const b = ctx.days.get(d)?.book?.trim()
    if (b) return b
  }
  return undefined
}

/** Short text to send someone: day, streak, and the book you're reading. Nothing private like photos or notes. */
export function shareText(ctx: Ctx, todayKey: string): string {
  const c = ctx.challenge
  const p = challengeProgress(ctx, todayKey)
  const last = endDate(c) < todayKey ? endDate(c) : todayKey
  const book = currentBook(ctx, last)
  const pages = ctx.days.get(last)?.pages ?? 0
  return [
    `Day ${p.current} of ${c.length}`,
    p.streak > 0 && `🔥 ${p.streak}-day streak`,
    book && `📖 ${book}${pages ? `, ${pages} ${pages === 1 ? 'page' : 'pages'} today` : ''}`,
  ]
    .filter(Boolean)
    .join('\n')
}

export interface Celebration {
  size: 'day' | 'milestone' | 'finish'
  emoji: string
  title: string
}

/** What to show when every task for challenge day `n` gets checked off. */
export function celebration(n: number, length: number): Celebration {
  if (n >= length) return { size: 'finish', emoji: '🏆', title: `You finished all ${length} days.` }
  const fixed: Record<number, [string, string]> = {
    1: ['🚀', 'Day 1 done. Here we go.'],
    7: ['💪', 'One week down.'],
    14: ['⚡️', 'Two weeks down.'],
    21: ['🧠', "Three weeks. That's a habit now."],
    30: ['🔥', '30 days.'],
    50: ['⭐️', '50 days.'],
    60: ['💎', '60 days.'],
  }
  if (length >= 20 && n === Math.floor(length / 2)) return { size: 'milestone', emoji: '⛰️', title: `Halfway. Day ${n} of ${length}.` }
  if (length >= 20 && n === length - 7) return { size: 'milestone', emoji: '🏁', title: 'Final week starts tomorrow.' }
  if (fixed[n]) return { size: 'milestone', emoji: fixed[n][0], title: fixed[n][1] }
  return { size: 'day', emoji: '✅', title: `Day ${n} done.` }
}
