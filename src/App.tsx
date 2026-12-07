import { useEffect, useState } from 'react'
import { Icon, ToastProvider, useToast } from './components/ui'
import { useAppData } from './data'
import { today } from './lib/dates'
import { db, saveSettings } from './lib/db'
import { encodeConnection, fitbitExchange } from './lib/health'
import { inChallenge } from './lib/logic'
import type { Challenge } from './lib/types'
import { Lift } from './screens/Lift'
import { Photos } from './screens/Photos'
import { ProgressView } from './screens/ProgressView'
import { SettingsView } from './screens/SettingsView'
import { Setup } from './screens/Setup'
import { Today } from './screens/Today'

type Tab = 'today' | 'lift' | 'progress' | 'photos' | 'settings'
const TABS: { id: Tab; label: string; icon: 'today' | 'lift' | 'chart' | 'photo' | 'gear' }[] = [
  { id: 'today', label: 'Today', icon: 'today' },
  { id: 'lift', label: 'Lift', icon: 'lift' },
  { id: 'progress', label: 'Progress', icon: 'chart' },
  { id: 'photos', label: 'Photos', icon: 'photo' },
  { id: 'settings', label: 'Settings', icon: 'gear' },
]

const readTab = (): Tab => {
  const h = location.hash.slice(1) as Tab
  return TABS.some((t) => t.id === h) ? h : 'today'
}

export const isStandalone = () =>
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
  const callback = useFitbitCallback()

  useEffect(() => {
    const on = () => {
      setTab(readTab())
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

  if (callback) return <main className="app">{callback}</main>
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
  else if (tab === 'photos') body = <Photos data={data} />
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

// The authorization code is single-use, so guard against React StrictMode running the effect twice.
let exchangeStarted = false

/** Handles the redirect back from Fitbit sign-in (?code=…&state=…). */
function useFitbitCallback() {
  const params = new URLSearchParams(location.search)
  const code = params.get('code')
  const state = params.get('state')
  const error = params.get('error_description') ?? params.get('error')
  const [view, setView] = useState<React.ReactNode>(() =>
    code || error ? <p className="muted">Connecting Fitbit…</p> : null,
  )

  useEffect(() => {
    if (!code && !error) return
    const done = () => {
      history.replaceState(null, '', import.meta.env.BASE_URL + '#settings')
      setView(null)
    }
    if (error) {
      setView(
        <div className="stack">
          <h1 style={{ font: '800 48px/1 var(--display)' }}>Fitbit didn't connect</h1>
          <p>{error}</p>
          <button className="btn" onClick={done}>Back to Settings</button>
        </div>,
      )
      return
    }
    if (!code || !state || exchangeStarted) return
    exchangeStarted = true
    fitbitExchange(code, state)
      .then(async ({ auth, clientId }) => {
        await saveSettings({ fitbit: auth, fitbitClientId: clientId })
        if (isStandalone()) return done()
        const conn = encodeConnection(clientId, auth)
        setView(
          <div className="stack">
            <h1 style={{ font: '800 48px/1 var(--display)' }}>Fitbit connected</h1>
            <p>
              If you started from the Home Screen app, copy this code, open the app, and paste it under Settings, Fitbit, "Connected in
              Safari but not here?"
            </p>
            <textarea className="input" readOnly value={conn} rows={4} onFocus={(e) => e.target.select()} />
            <button
              className="btn"
              onClick={(e) => {
                const b = e.currentTarget
                navigator.clipboard.writeText(conn).then(() => (b.textContent = 'Copied'))
              }}
            >
              Copy code
            </button>
            <button className="btn ghost" onClick={done}>Continue here</button>
          </div>,
        )
      })
      .catch((e: Error) =>
        setView(
          <div className="stack">
            <h1 style={{ font: '800 48px/1 var(--display)' }}>Fitbit didn't connect</h1>
            <p>{e.message}</p>
            <button className="btn" onClick={done}>Back to Settings</button>
          </div>,
        ),
      )
    // Runs once on load; the URL params don't change while this screen is shown.
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return view
}
