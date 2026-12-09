import { afterEach, describe, expect, it, vi } from 'vitest'
import { commitMessage, doodleSvg, fetchLetter, fromBase64, letterPath, listLetters, svgPath, toBase64, uploadLetter } from './archive'
import { encodeDoodle, type DayMessage } from './share'

const cfg = { repo: 'me/notes', token: 't0k' }
const msg: DayMessage = { t: 'day', from: 'Justin', to: 'Sam', at: Date.UTC(2026, 11, 9, 15, 30, 5), day: 6, len: 75, streak: 6, done: 1, total: 1, grid: 'dddddd', note: 'Proud of you ❤️', doodle: encodeDoodle([{ color: 2, points: [[1, 2], [30, 40]] }]) }

afterEach(() => vi.unstubAllGlobals())

describe('notes repository', () => {
  it('names files by time and sender', () => {
    const p = letterPath(msg, 'ab12')
    expect(p).toBe('messages/2026-12-09T15-30-05Z-justin-ab12.json')
    expect(svgPath(p)).toBe('doodles/2026-12-09T15-30-05Z-justin-ab12.svg')
    expect(commitMessage(msg)).toBe('Day 6 note and doodle from Justin')
    expect(commitMessage({ t: 'five', from: 'Sam', at: 0, day: 6 })).toBe('High-five from Sam for Day 6')
  })

  it('base64-encodes emoji safely', () => {
    expect(fromBase64(toBase64('Proud of you ❤️'))).toBe('Proud of you ❤️')
  })

  it('draws the doodle as an SVG file', () => {
    expect(doodleSvg(msg.doodle!)).toContain('<polyline points="1,2 30,40" fill="none" stroke="#c2453a"')
  })

  it('uploads the SVG and the message, and treats "already exists" as done', async () => {
    const calls: { url: string; body: { message: string; content: string } }[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(init.body as string) })
      return new Response('{}', { status: calls.length === 1 ? 422 : 201 })
    })
    await uploadLetter(cfg, { path: letterPath(msg, 'ab12'), msg, synced: false })
    expect(calls.map((c) => c.url)).toEqual([
      'https://api.github.com/repos/me/notes/contents/doodles/2026-12-09T15-30-05Z-justin-ab12.svg',
      'https://api.github.com/repos/me/notes/contents/messages/2026-12-09T15-30-05Z-justin-ab12.json',
    ])
    expect(JSON.parse(fromBase64(calls[1].body.content))).toEqual(msg)
  })

  it('lists and reads messages back, and explains a bad token', async () => {
    vi.stubGlobal('fetch', async (url: string) =>
      url.endsWith('/messages')
        ? Response.json([{ path: 'messages/a.json', type: 'file' }, { path: 'messages/readme.md', type: 'file' }])
        : Response.json({ content: toBase64(JSON.stringify(msg)) }),
    )
    expect(await listLetters(cfg)).toEqual(['messages/a.json'])
    expect(await fetchLetter(cfg, 'messages/a.json')).toEqual(msg)

    vi.stubGlobal('fetch', async () => new Response('', { status: 401 }))
    await expect(listLetters(cfg)).rejects.toThrow('didn’t accept the token')
  })

  it('treats a repo with no messages yet as empty', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
    expect(await listLetters(cfg)).toEqual([])
  })
})
