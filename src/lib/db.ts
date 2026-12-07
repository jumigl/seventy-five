import Dexie, { type EntityTable } from 'dexie'
import { emptyDay } from './logic'
import type { Challenge, DayLog, LiftSession, Photo, Settings } from './types'

export const db = new Dexie('seventy-five') as Dexie & {
  challenges: EntityTable<Challenge, 'id'>
  days: EntityTable<DayLog, 'date'>
  photos: EntityTable<Photo, 'id'>
  settings: EntityTable<Settings, 'id'>
  lifts: EntityTable<LiftSession, 'id'>
}

db.version(1).stores({
  challenges: 'id, status, createdAt',
  days: 'date',
  photos: 'id, date',
  settings: 'id',
})

db.version(2).stores({ lifts: 'id, date, startedAt' })

export const DEFAULT_SETTINGS: Settings = { id: 'settings', units: 'oz', shortcutName: '75 Sync' }

export async function getSettings(): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...(await db.settings.get('settings')) }
}

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  await db.settings.put({ ...(await getSettings()), ...patch, id: 'settings' })
}

/** Read-modify-write a day inside a transaction so quick taps never lose an update. */
export async function updateDay(date: string, fn: (d: DayLog) => DayLog): Promise<void> {
  await db.transaction('rw', db.days, async () => {
    const cur = (await db.days.get(date)) ?? emptyDay(date)
    await db.days.put(fn(cur))
  })
}

/** Ask Safari not to evict our data under storage pressure. Home-screen apps are usually granted. */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
