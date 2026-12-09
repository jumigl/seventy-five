import { useEffect, useState } from 'react'
import { Icon, ToastProvider, useToast } from './components/ui'
import { useAppData } from './data'
import { today } from './lib/dates'
import { db } from './lib/db'
import { inChallenge } from './lib/logic'
import type { Challenge } from './lib/types'
import { Lift } from './screens/Lift'
import { MessageView } from './screens/MessageView'
import { repoConfig, syncLetters } from './sync'
import { PhotoLock } from './screens/PhotoLock'
import { Photos } from './screens/Photos'
import { ProgressView } from './screens/ProgressView'
import { SettingsView } from './screens/SettingsView'
import { Setup } from './screens/Setup'
import { Today } from './screens/Today'

type Tab = 'today' | 'lift' | 'progress' | 'photos' | 'settings'
const TABS: { id: Tab; label: string; icon: 'today' | 'lift' | 'chart' | 'photo' | 'gear' }[] = [
  { id: 'today', label: 'Today', icon: 'today' },
  { id: 'lift', label: 'Workouts', icon: 'lift' },
  { id: 'progress', label: 'Progress', icon: 'chart' },
  { id: 'photos', label: 'Photos', icon: 'photo' },
  { id: 'settings', label: 'Settings', icon: 'gear' },
]

const readTab = (): Tab => {
  // Sub-pages like #lift/edit belong to their tab.
  const h = location.hash.slice(1).split('/')[0] as Tab
  return TABS.some((t) => t.id === h) ? h : 'today'
}

const readMsg = () => (location.hash.startsWith('#msg=') ? location.hash.slice(5) : null)

const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

export default function App() {
  return (
    <ToastProvider>
      <Shell />
    </ToastProvider>
  )
}

function Shell() {
  const data = useAppData()
  const toast = useToast()
  const [tab, setTab] = useState<Tab>(readTab)
  const [date, setDate] = useState(today)
  const [editing, setEditing] = useState(false)
  // A shared link: #msg=…
  const [msg, setMsg] = useState(readMsg)

  // Retry anything that didn't upload last time, and pull new notes, when the app opens.
  useEffect(() => {
    repoConfig().then((cfg) => cfg && syncLetters().catch(() => {}))
  }, [])

  useEffect(() => {
    const on = () => {
      setTab(readTab())
      setMsg(readMsg())
      scrollTo(0, 0)
    }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])

  // Follow "today" across midnight unless the user is looking at another day.
  const [lastToday, setLastToday] = useState(data.todayKey)
  if (lastToday !== data.todayKey) {
    if (date === lastToday) setDate(data.todayKey)
    setLastToday(data.todayKey)
  }

  // Keep the viewed date inside the active challenge.
  const viewDate = data.active && inChallenge(data.active, date) ? date : data.active && date < data.active.startDate ? data.active.startDate : date

  if (msg)
    return (
      <main className="app">
        <MessageView
          key={msg}
          code={msg}
          onClose={() => {
            history.replaceState(null, '', import.meta.env.BASE_URL + '#today')
            setMsg(null)
            setTab('today')
          }}
        />
      </main>
    )
  if (!data.ready) return null

  const startChallenge = async (c: Challenge) => {
    await db.challenges.put(c)
    setEditing(false)
    setDate(today())
    location.hash = 'today'
    toast(editing ? 'Rules saved' : `Day 1 of ${c.name}. Go.`)
  }

  const restart = async (c: Challenge, failedOn?: string) => {
    const t = today()
    await db.transaction('rw', db.challenges, async () => {
      await db.challenges.update(c.id, { status: 'failed', endedOn: failedOn ?? t })
      // A fresh attempt drops acknowledged misses and any days they added.
      const added = Object.values(c.misses ?? {}).filter((m) => m.extend).length
      await db.challenges.add({
        ...c,
        id: crypto.randomUUID(),
        startDate: t,
        length: c.length - added,
        misses: undefined,
        attempt: c.attempt + 1,
        createdAt: Date.now(),
        status: 'active',
        endedOn: undefined,
      })
    })
    setDate(t)
    toast(`Back to Day 1. Attempt ${c.attempt + 1}.`)
  }

  const end = async (status: Challenge['status']) => {
    if (!data.active) return
    await db.challenges.update(data.active.id, { status, endedOn: today() })
    location.hash = 'today'
  }

  let body
  if (!data.active || editing) {
    body = (
      <Setup
        existing={editing ? data.active : undefined}
        units={data.settings.units}
        onSave={startChallenge}
        onCancel={editing ? () => setEditing(false) : undefined}
      />
    )
  } else if (tab === 'today') {
    body = (
      <>
        <InstallHint />
        <Today
          data={data}
          date={viewDate}
          setDate={setDate}
          onRestart={restart}
          onNew={(finished) => end(finished ? 'completed' : 'ended')}
        />
      </>
    )
  } else if (tab === 'lift') body = <Lift data={data} />
  else if (tab === 'progress') body = <ProgressView data={data} />
  else if (tab === 'photos')
    body = (
      <PhotoLock pin={data.settings.photoPin}>
        <Photos data={data} />
      </PhotoLock>
    )
  else
    body = (
      <SettingsView
        data={data}
        onEditRules={() => setEditing(true)}
        onEnd={() => end('ended')}
      />
    )

  return (
    <>
      <main className="app">{body}</main>
      {data.active && !editing && (
        <div className="tabbar">
          <nav aria-label="Main">
            {TABS.map((t) => (
              <a key={t.id} href={`#${t.id}`} aria-current={tab === t.id ? 'page' : undefined} onClick={() => t.id === 'today' && tab === 'today' && setDate(today())}>
                <Icon name={t.icon} />
                {t.label}
              </a>
            ))}
          </nav>
        </div>
      )}
    </>
  )
}

function InstallHint() {
  const [hidden, setHidden] = useState(() => localStorage.getItem('installHint') === 'hidden')
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
  if (hidden || !ios || isStandalone()) return null
  return (
    <div className="banner" style={{ marginTop: 0, marginBottom: 'var(--s4)' }}>
      <p>
        Install this app: tap the <strong>Share</strong> button, then <strong>Add to Home Screen</strong>. It works offline and keeps
        your data safer there.
      </p>
      <button
        className="btn ghost"
        onClick={() => {
          localStorage.setItem('installHint', 'hidden')
          setHidden(true)
        }}
      >
        Dismiss
      </button>
    </div>
  )
}
