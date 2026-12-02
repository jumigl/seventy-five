import { getSettings, saveSettings, updateDay } from './lib/db'
import { fitbitFetchDay, fitbitRefresh, mergeHealth, parseAppleExport, type HealthImport } from './lib/health'
import type { Source } from './lib/types'

let refreshing: Promise<string> | null = null

/** Returns a valid Fitbit access token, refreshing once even if several requests ask at the same time. */
async function fitbitToken(): Promise<string> {
  const s = await getSettings()
  if (!s.fitbit || !s.fitbitClientId) throw new Error('Connect Fitbit in Settings first.')
  if (s.fitbit.expiresAt > Date.now()) return s.fitbit.accessToken
  refreshing ??= (async () => {
    try {
      const auth = await fitbitRefresh(s.fitbitClientId!, s.fitbit!)
      await saveSettings({ fitbit: auth })
      return auth.accessToken
    } catch (e) {
      // Refresh tokens are single-use; a failed refresh means the user has to reconnect.
      await saveSettings({ fitbit: undefined })
      throw new Error(`Fitbit needs reconnecting: ${(e as Error).message}`)
    } finally {
      refreshing = null
    }
  })()
  return refreshing
}

async function apply(date: string, data: HealthImport, source: Exclude<Source, 'manual'>): Promise<string> {
  let added = 0
  await updateDay(date, (d) => {
    const r = mergeHealth(d, data, source)
    added = r.added
    return r.day
  })
  const bits = [
    data.steps != null && `${data.steps.toLocaleString()} steps`,
    `${added} new workout${added === 1 ? '' : 's'}`,
    data.waterMl != null && 'water',
  ].filter(Boolean)
  return `Synced ${bits.join(', ')}`
}

export async function syncFitbit(date: string): Promise<string> {
  return apply(date, await fitbitFetchDay(date, fitbitToken), 'fitbit')
}

/** Parses Shortcut output. Uses the date inside it when present, otherwise the day being viewed. */
export async function importApple(text: string, viewedDate: string): Promise<{ msg: string; date: string }> {
  const s = await getSettings()
  const data = parseAppleExport(text, s.units)
  const date = data.date ?? viewedDate
  return { msg: await apply(date, data, 'apple'), date }
}

export function runShortcut(name: string): void {
  location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(name)}`
}

export async function readClipboard(): Promise<string | null> {
  try {
    return await navigator.clipboard.readText()
  } catch {
    return null
  }
}

