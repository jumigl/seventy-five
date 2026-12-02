import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { DEFAULT_SETTINGS, db, getSettings } from './lib/db'
import { today } from './lib/dates'
import type { Ctx } from './lib/logic'
import type { Challenge, DayLog, Photo, Settings } from './lib/types'

export interface AppData {
  ready: boolean
  settings: Settings
  challenges: Challenge[]
  /** Most recent challenge that hasn't been ended; undefined means show setup. */
  active?: Challenge
  days: Map<string, DayLog>
  photos: Photo[]
  photoDates: Set<string>
  ctx?: Ctx
  todayKey: string
}

/** Keeps "today" correct across midnight and when the app returns from the background. */
function useToday(): string {
  const [key, setKey] = useState(today)
  useEffect(() => {
    const tick = () => setKey(today())
    const id = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return key
}

export function useAppData(): AppData {
  const settings = useLiveQuery(getSettings, [])
  const challenges = useLiveQuery(() => db.challenges.orderBy('createdAt').toArray(), [])
  const dayList = useLiveQuery(() => db.days.toArray(), [])
  const photos = useLiveQuery(() => db.photos.orderBy('date').toArray(), [])
  const todayKey = useToday()

  return useMemo(() => {
    const days = new Map((dayList ?? []).map((d) => [d.date, d]))
    const photoDates = new Set((photos ?? []).map((p) => p.date))
    const active = [...(challenges ?? [])].reverse().find((c) => c.status === 'active')
    return {
      ready: !!(settings && challenges && dayList && photos),
      settings: settings ?? DEFAULT_SETTINGS,
      challenges: challenges ?? [],
      active,
      days,
      photos: photos ?? [],
      photoDates,
      ctx: active ? { challenge: active, days, photoDates } : undefined,
      todayKey,
    }
  }, [settings, challenges, dayList, photos, todayKey])
}
