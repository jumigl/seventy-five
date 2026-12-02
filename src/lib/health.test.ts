import { describe, expect, it } from 'vitest'
import { guessOutdoor, mergeHealth, parseAppleExport, parseDuration } from './health'
import { emptyDay } from './logic'

describe('parseDuration', () => {
  it.each([
    ['45 min', 45],
    ['1 hr 5 min', 65],
    ['0:45:30', 46],
    ['45:00', 45],
    [2700, 45],
    ['45', 45],
    ['2,700', 45],
    ['', 0],
  ])('%s -> %d', (input, out) => expect(parseDuration(input)).toBe(out))
})

describe('parseAppleExport', () => {
  it('reads the line format the Shortcut produces', () => {
    const r = parseAppleExport(
      'date: 2026-12-01\nsteps: 8,123\nwater: 64 fl oz\nworkout: Outdoor Run | 45 min\nworkout: Functional Strength Training | 0:50:00\n',
      'oz',
    )
    expect(r).toMatchObject({ date: '2026-12-01', steps: 8123, waterMl: 1893 })
    expect(r.workouts.map((w) => [w.type, w.minutes])).toEqual([
      ['Outdoor Run', 45],
      ['Functional Strength Training', 50],
    ])
  })

  it('reads JSON and millilitres', () => {
    const r = parseAppleExport('{"steps":"5000","water":"1500","waterUnit":"mL","workouts":[{"name":"Yoga","duration":"30 min"}]}', 'oz')
    expect(r).toMatchObject({ steps: 5000, waterMl: 1500 })
    expect(r.workouts[0]).toMatchObject({ type: 'Yoga', minutes: 30 })
  })

  it('falls back to app units when water has no unit', () => {
    expect(parseAppleExport('water: 2000', 'ml').waterMl).toBe(2000)
  })

  it('rejects text with nothing useful', () => {
    expect(() => parseAppleExport('hello', 'oz')).toThrow(/No steps/)
  })
})

describe('mergeHealth', () => {
  it('adds workouts once and keeps manual water', () => {
    const data = { steps: 9000, waterMl: 500, workouts: [{ type: 'Outdoor Walk', minutes: 50, start: '07:00' }] }
    const day = { ...emptyDay('2026-12-01'), waterMl: 2000 }
    const first = mergeHealth(day, data, 'apple')
    const second = mergeHealth(first.day, data, 'apple')
    expect(first.added).toBe(1)
    expect(second.added).toBe(0)
    expect(second.day.workouts).toHaveLength(1)
    expect(second.day.workouts[0].outdoor).toBe(true)
    expect(second.day.waterMl).toBe(2000)
    expect(second.day.health).toMatchObject({ steps: 9000, waterMl: 500, source: 'apple' })
  })
})

describe('guessOutdoor', () => {
  it.each([
    ['Outdoor Run', true],
    ['Indoor Walk', false],
    ['Hiking', true],
    ['Traditional Strength Training', false],
    ['Treadmill run', false],
  ])('%s -> %s', (t, out) => expect(guessOutdoor(t)).toBe(out))
})
