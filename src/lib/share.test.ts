import { describe, expect, it } from 'vitest'
import { decodeDoodle, decodeMessage, encodeDoodle, encodeMessage, type DayMessage } from './share'

describe('shared links', () => {
  it('round-trips a message through the link, compressed', async () => {
    const doodle = encodeDoodle([{ color: 2, points: Array.from({ length: 300 }, (_, i) => [i % 256, (i * 3) % 256] as [number, number]) }])
    const m: DayMessage = { t: 'day', from: 'Sam', to: 'Alex', at: 1, day: 10, len: 75, streak: 4, done: 5, total: 6, grid: 'ddmdddddet', book: 'Dune', note: 'You got this ❤️', doodle }
    const code = await encodeMessage(m)
    expect(code[0]).toBe('z')
    expect(code).toMatch(/^[\w-]+$/)
    expect(await decodeMessage(code)).toEqual(m)
  })

  it('drops empty fields', async () => {
    expect(await decodeMessage(await encodeMessage({ t: 'five', at: 1, day: 3, note: '' }))).toEqual({ t: 'five', at: 1, day: 3 })
  })

  it('explains a broken link', async () => {
    await expect(decodeMessage('zAAAA')).rejects.toThrow("didn't come through whole")
  })

  it('round-trips doodle strokes', () => {
    const strokes = [
      { color: 0, points: [[0, 0], [255, 255], [10, 300]] as [number, number][] },
      { color: 4, points: [[5, 6]] as [number, number][] },
    ]
    expect(decodeDoodle(encodeDoodle(strokes))).toEqual([
      { color: 0, points: [[0, 0], [255, 255], [10, 255]] },
      { color: 4, points: [[5, 6]] },
    ])
  })
})
