import { addDays } from './dates'
import { ML_PER_OZ } from './presets'
import type { DayLog, FitbitAuth, Source, WorkoutEntry } from './types'

export interface HealthImport {
  date?: string
  steps?: number
  waterMl?: number
  workouts: { type: string; minutes: number; start?: string; externalId?: string }[]
}

const OUTDOOR = /outdoor|hik|trail|open water|run(?!.*indoor)|walk(?!.*indoor)|cycl(?!.*indoor)|bik/i
const INDOOR = /indoor|treadmill|elliptical|strength|yoga|pilates|rower|stair|swim(?!.*open)|hiit|core|functional/i

/** Guess whether a workout happened outside from its name. Users can flip it in the app. */
export function guessOutdoor(type: string): boolean {
  if (INDOOR.test(type)) return false
  return OUTDOOR.test(type)
}

/** Parse "45 min", "1 hr 5 min", "0:45:12", "2700" (seconds) or "45" (minutes) into minutes. */
export function parseDuration(raw: unknown): number {
  if (typeof raw === 'number') return raw > 600 ? Math.round(raw / 60) : Math.round(raw)
  const s = String(raw ?? '').trim().toLowerCase()
  if (!s) return 0
  if (/^\d+:\d{1,2}(:\d{1,2})?$/.test(s)) {
    const p = s.split(':').map(Number)
    return p.length === 3 ? Math.round(p[0] * 60 + p[1] + p[2] / 60) : Math.round(p[0] + p[1] / 60)
  }
  const h = /([\d.]+)\s*(h|hr|hrs|hour|hours)\b/.exec(s)
  const m = /([\d.]+)\s*(m|min|mins|minute|minutes)\b/.exec(s)
  const sec = /([\d.]+)\s*(s|sec|secs|second|seconds)\b/.exec(s)
  if (h || m || sec) {
    return Math.round((h ? +h[1] * 60 : 0) + (m ? +m[1] : 0) + (sec ? +sec[1] / 60 : 0))
  }
  const n = parseFloat(s.replace(/,/g, ''))
  return Number.isFinite(n) ? parseDuration(n) : 0
}

function parseNumber(raw: unknown): number | undefined {
  if (raw == null || raw === '') return undefined
  const n = parseFloat(String(raw).replace(/,/g, ''))
  return Number.isFinite(n) ? n : undefined
}

/** Water value plus an optional unit string; falls back to the app's display unit. */
export function parseWaterMl(raw: unknown, unitHint: string | undefined, fallback: 'oz' | 'ml'): number | undefined {
  const s = `${raw ?? ''} ${unitHint ?? ''}`.toLowerCase()
  const n = parseNumber(raw)
  if (n == null) return undefined
  if (/\bml\b|millilit/.test(s)) return Math.round(n)
  if (/\bl\b|litre|liter/.test(s)) return Math.round(n * 1000)
  if (/oz|ounce/.test(s)) return Math.round(n * ML_PER_OZ)
  if (/cup/.test(s)) return Math.round(n * 236.6)
  return Math.round(fallback === 'ml' ? n : n * ML_PER_OZ)
}

function parseDate(raw: unknown): string | undefined {
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(String(raw ?? ''))
  return m ? `${m[1]}-${m[2]}-${m[3]}` : undefined
}

/**
 * Accepts what the "75 Sync" iOS Shortcut copies to the clipboard. Two shapes are supported so the
 * Shortcut can be built however is easiest:
 *
 *   JSON:   {"date":"2026-12-01","steps":8123,"water":64,"waterUnit":"fl oz","workouts":[{"type":"Outdoor Run","duration":"45 min"}]}
 *   Lines:  date: 2026-12-01
 *           steps: 8123
 *           water: 64 fl oz
 *           workout: Outdoor Run | 45 min | 2026-12-01 07:02
 */
export function parseAppleExport(text: string, units: 'oz' | 'ml'): HealthImport {
  const trimmed = text.trim()
  if (trimmed.startsWith('{')) {
    const j = JSON.parse(trimmed) as Record<string, unknown>
    const list = Array.isArray(j.workouts) ? (j.workouts as Record<string, unknown>[]) : []
    return {
      date: parseDate(j.date),
      steps: parseNumber(j.steps) != null ? Math.round(parseNumber(j.steps)!) : undefined,
      waterMl: parseWaterMl(j.water, j.waterUnit as string | undefined, units),
      workouts: list
        .map((w) => ({
          type: String(w.type ?? w.name ?? w.activity ?? 'Workout'),
          minutes: parseDuration(w.minutes ?? w.duration),
          start: w.start != null ? String(w.start) : undefined,
        }))
        .filter((w) => w.minutes > 0),
    }
  }

  const out: HealthImport = { workouts: [] }
  for (const line of trimmed.split(/\r?\n/)) {
    const m = /^\s*([a-z]+)\s*[:=]\s*(.*)$/i.exec(line)
    if (!m) continue
    const key = m[1].toLowerCase()
    const val = m[2].trim()
    if (key === 'date') out.date = parseDate(val)
    else if (key === 'steps') {
      const n = parseNumber(val)
      if (n != null) out.steps = Math.round(n)
    } else if (key === 'water') {
      const unit = val.replace(/[\d.,\s]+/, '').trim()
      out.waterMl = parseWaterMl(val, unit || undefined, units)
    } else if (key === 'workout') {
      const [type, dur, start] = val.split('|').map((p) => p.trim())
      const minutes = parseDuration(dur)
      if (minutes > 0) out.workouts.push({ type: type || 'Workout', minutes, start: start || undefined })
    }
  }
  if (out.steps == null && out.waterMl == null && !out.workouts.length) {
    throw new Error('No steps, water or workouts found. Run the Shortcut again, then paste.')
  }
  return out
}

/** Merge synced data into a day without clobbering manual entries or duplicating workouts. */
export function mergeHealth(day: DayLog, data: HealthImport, source: Exclude<Source, 'manual'>): { day: DayLog; added: number } {
  const existing = new Set(day.workouts.map((w) => w.externalId).filter(Boolean))
  const fresh: WorkoutEntry[] = []
  for (const w of data.workouts) {
    const externalId = w.externalId ?? `${source}:${w.start ?? ''}:${w.type}:${w.minutes}`
    if (existing.has(externalId)) continue
    existing.add(externalId)
    fresh.push({ id: crypto.randomUUID(), minutes: w.minutes, type: w.type, outdoor: guessOutdoor(w.type), source, externalId })
  }
  return {
    added: fresh.length,
    day: {
      ...day,
      workouts: [...day.workouts, ...fresh],
      health: {
        ...day.health,
        source,
        syncedAt: Date.now(),
        ...(data.steps != null ? { steps: data.steps } : {}),
        ...(data.waterMl != null ? { waterMl: data.waterMl } : {}),
      },
    },
  }
}

// ---------------------------------------------------------------------------
// Fitbit Web API — OAuth 2.0 authorization code flow with PKCE, entirely in the browser.
// The code verifier travels in `state` so the callback works even when iOS opens it in a
// browser context whose storage differs from the home-screen app's.
// ---------------------------------------------------------------------------

const FITBIT_AUTH = 'https://www.fitbit.com/oauth2/authorize'
const FITBIT_TOKEN = 'https://api.fitbit.com/oauth2/token'
const FITBIT_API = 'https://api.fitbit.com/1/user/-'

function b64url(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function redirectUri(): string {
  return new URL(import.meta.env.BASE_URL, location.origin).href
}

export async function fitbitAuthorizeUrl(clientId: string): Promise<string> {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)))
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
  const state = b64url(new TextEncoder().encode(JSON.stringify({ v: verifier, c: clientId })))
  const p = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    scope: 'activity nutrition',
    redirect_uri: redirectUri(),
    state,
  })
  return `${FITBIT_AUTH}?${p}`
}

function decodeState(state: string): { v: string; c: string } {
  const pad = state.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(pad + '='.repeat((4 - (pad.length % 4)) % 4))
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))))
}

async function tokenRequest(body: Record<string, string>): Promise<FitbitAuth> {
  const res = await fetch(FITBIT_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  })
  const j = await res.json()
  if (!res.ok) throw new Error(j?.errors?.[0]?.message ?? `Fitbit sign-in failed (${res.status})`)
  return {
    accessToken: j.access_token,
    refreshToken: j.refresh_token,
    expiresAt: Date.now() + (j.expires_in ?? 28800) * 1000 - 60_000,
    userId: j.user_id,
  }
}

export async function fitbitExchange(code: string, state: string): Promise<{ auth: FitbitAuth; clientId: string }> {
  const { v, c } = decodeState(state)
  const auth = await tokenRequest({ client_id: c, grant_type: 'authorization_code', code, code_verifier: v, redirect_uri: redirectUri() })
  return { auth, clientId: c }
}

export async function fitbitRefresh(clientId: string, auth: FitbitAuth): Promise<FitbitAuth> {
  return tokenRequest({ client_id: clientId, grant_type: 'refresh_token', refresh_token: auth.refreshToken })
}

/** A pasteable code for moving a Fitbit connection from Safari into the home-screen app. */
export function encodeConnection(clientId: string, auth: FitbitAuth): string {
  return b64url(new TextEncoder().encode(JSON.stringify({ clientId, auth })))
}

export function decodeConnection(code: string): { clientId: string; auth: FitbitAuth } {
  const parsed = decodeState(code.trim()) as unknown as { clientId: string; auth: FitbitAuth }
  if (!parsed?.auth?.refreshToken) throw new Error('That connection code is incomplete. Copy it again.')
  return parsed
}

export async function fitbitFetchDay(
  date: string,
  getToken: () => Promise<string>,
): Promise<HealthImport> {
  const call = async (path: string) => {
    const res = await fetch(`${FITBIT_API}${path}`, { headers: { Authorization: `Bearer ${await getToken()}` } })
    if (res.status === 401) throw new Error('Fitbit signed you out. Reconnect in Settings.')
    if (res.status === 429) throw new Error('Fitbit rate limit reached. Try again in an hour.')
    if (!res.ok) throw new Error(`Fitbit returned ${res.status}`)
    return res.json()
  }
  const before = addDays(date, 1)
  const [summary, list, water] = await Promise.all([
    call(`/activities/date/${date}.json`),
    call(`/activities/list.json?beforeDate=${before}&sort=desc&offset=0&limit=50`),
    call(`/foods/log/water/date/${date}.json`),
  ])
  type FitbitActivity = { logId: number; activityName: string; startTime: string; duration: number; activeDuration?: number }
  const workouts = ((list.activities ?? []) as FitbitActivity[])
    .filter((a) => a.startTime?.startsWith(date))
    .map((a) => ({
      type: a.activityName,
      minutes: Math.round((a.activeDuration || a.duration) / 60000),
      start: a.startTime,
      externalId: `fitbit:${a.logId}`,
    }))
    .filter((w) => w.minutes > 0)
  return {
    date,
    steps: summary?.summary?.steps,
    // No Accept-Language header is sent, so Fitbit returns metric (ml).
    waterMl: water?.summary?.water,
    workouts,
  }
}
