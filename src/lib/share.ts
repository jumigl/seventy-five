import { challengeProgress, currentBook, endDate, taskStatus, type Cell, type Ctx } from './logic'

/*
 * Shared links carry everything after the `#`, which browsers never send to a server, so notes and
 * doodles go straight from one phone to the other. Format: #msg=<z|j><base64url>, where z means the
 * JSON was deflated.
 */

export interface DayMessage {
  t: 'day'
  from?: string
  to?: string
  at: number
  day: number
  len: number
  streak: number
  done: number
  total: number
  /** One letter per day so far: d done, m missed, e moved on, t today in progress. */
  grid: string
  book?: string
  pages?: number
  note?: string
  doodle?: string
}

export interface FiveMessage {
  t: 'five'
  from?: string
  to?: string
  at: number
  /** The day being high-fived. */
  day: number
  note?: string
}

export type Message = DayMessage | FiveMessage

const GRID: Partial<Record<Cell, string>> = { done: 'd', missed: 'm', excused: 'e', today: 't' }

export function dayMessage(ctx: Ctx, todayKey: string, extra: Pick<DayMessage, 'from' | 'to' | 'note' | 'doodle'>): DayMessage {
  const c = ctx.challenge
  const p = challengeProgress(ctx, todayKey)
  const last = endDate(c) < todayKey ? endDate(c) : todayKey
  const pages = ctx.days.get(last)?.pages || undefined
  return {
    t: 'day',
    ...strip(extra),
    at: Date.now(),
    day: p.current,
    len: c.length,
    streak: p.streak,
    done: c.tasks.filter((t) => taskStatus(t, last, ctx).done).length,
    total: c.tasks.length,
    grid: p.cells.filter((x) => x.date <= last).map((x) => GRID[x.state] ?? '').join(''),
    book: currentBook(ctx, last),
    pages,
  }
}

/** Drop empty strings so they don't bloat the link. */
function strip<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as T
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0))

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(out).arrayBuffer())
}

export async function encodeMessage(m: Message): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(strip(m)))
  if (typeof CompressionStream === 'undefined') return 'j' + b64url(json)
  return 'z' + b64url(await pipe(json, new CompressionStream('deflate-raw')))
}

export async function decodeMessage(code: string): Promise<Message> {
  try {
    const body = unb64url(code.slice(1))
    const json = code[0] === 'z' ? await pipe(body, new DecompressionStream('deflate-raw')) : body
    const m = JSON.parse(new TextDecoder().decode(json)) as Message
    if (m.t !== 'day' && m.t !== 'five') throw new Error()
    return m
  } catch {
    throw new Error("This link didn't come through whole. Ask them to send it again.")
  }
}

export const messageUrl = (code: string) => `${location.origin}${import.meta.env.BASE_URL}#msg=${code}`

/* ---------- doodles ----------
 * Strokes on a 256×256 grid. Bytes per stroke: color index, point count (2 bytes), then x,y pairs.
 */

export const DOODLE_COLORS = ['#1b2540', '#2f5fa7', '#c2453a', '#3f8a55', '#d99a1e']
export const DOODLE_MAX_POINTS = 2500

export interface Stroke {
  color: number
  points: [number, number][]
}

export function encodeDoodle(strokes: Stroke[]): string {
  const bytes: number[] = []
  for (const s of strokes) {
    const pts = s.points.slice(0, 65535)
    bytes.push(s.color, pts.length >> 8, pts.length & 255)
    for (const [x, y] of pts) bytes.push(clamp(x), clamp(y))
  }
  return b64url(new Uint8Array(bytes))
}

export function decodeDoodle(code: string): Stroke[] {
  const b = unb64url(code)
  const out: Stroke[] = []
  let i = 0
  while (i + 3 <= b.length) {
    const color = b[i]
    const n = (b[i + 1] << 8) | b[i + 2]
    i += 3
    const points: [number, number][] = []
    for (let k = 0; k < n && i + 1 < b.length; k++, i += 2) points.push([b[i], b[i + 1]])
    out.push({ color: color % DOODLE_COLORS.length, points })
  }
  return out
}

const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
