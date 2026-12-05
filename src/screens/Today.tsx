import { useEffect, useRef, useState } from 'react'
import type { AppData } from '../data'
import { addDays, formatLong, formatShort } from '../lib/dates'
import { db, updateDay } from '../lib/db'
import { compressImage } from '../lib/files'
import { ML_PER_OZ } from '../lib/presets'
import {
  acknowledgeMiss,
  challengeProgress,
  dayNumber,
  emptyDay,
  fmtVolume,
  inChallenge,
  recoveryLeft,
  taskStatus,
  unacknowledgeMiss,
  type Progress,
} from '../lib/logic'
import type { Challenge, DayLog, TaskDef } from '../lib/types'
import { importApple, readClipboard, runShortcut, syncFitbit } from '../sync'
import { Icon, Ring, Sheet, Toggle, useObjectUrl, useToast } from '../components/ui'

interface Props {
  data: AppData
  date: string
  setDate: (d: string) => void
  onRestart: (c: Challenge, failedOn?: string) => void
  onNew: (finished: boolean) => void
}

export function Today({ data, date, setDate, onRestart, onNew }: Props) {
  const { ctx, todayKey, settings } = data
  const [open, setOpen] = useState<string | null>(null)
  const c = ctx?.challenge
  const progress = ctx ? challengeProgress(ctx, todayKey) : undefined

  // A missed day that later gets fully logged is no longer a miss: drop the acknowledgement and any day it added.
  const stale = progress?.cells.filter((x) => x.state === 'done' && c?.misses?.[x.date]).map((x) => x.date) ?? []
  const staleKey = stale.join()
  useEffect(() => {
    if (!c || !staleKey) return
    let next: Challenge = c
    for (const d of staleKey.split(',')) next = { ...next, ...unacknowledgeMiss(next, d) }
    db.challenges.update(c.id, { misses: next.misses, length: next.length })
  }, [c, staleKey])

  if (!ctx || !c || !progress) return null
  const n = dayNumber(c, date)
  const day = ctx.days.get(date) ?? emptyDay(date)
  const isFuture = date > todayKey
  const doneCount = c.tasks.filter((t) => taskStatus(t, date, ctx).done).length
  const ended = todayKey > addDays(c.startDate, c.length - 1)

  return (
    <>
      <div className="dayhead">
        <button className="iconbtn" aria-label="Previous day" disabled={n <= 1} onClick={() => setDate(addDays(date, -1))}>
          <Icon name="left" />
        </button>
        <button className="date" style={{ background: 'none', border: 0, cursor: 'pointer' }} onClick={() => setDate(todayKey)}>
          {date === todayKey ? `Today, ${formatShort(date)}` : formatLong(date)}
        </button>
        <button className="iconbtn" aria-label="Next day" disabled={date >= todayKey || n >= c.length} onClick={() => setDate(addDays(date, 1))}>
          <Icon name="right" />
        </button>
      </div>

      <h1 className="daynum">
        <span className="big num">Day {Math.max(1, Math.min(n, c.length))}</span>
        <span className="of num">of {c.length}</span>
      </h1>
      <p className="tiername">
        {c.name}
        {c.attempt > 1 && `, attempt ${c.attempt}`}
        {progress.added > 0 && `, ${progress.added} ${progress.added === 1 ? 'day' : 'days'} added`}
      </p>

      <PunchCard progress={progress} selected={date} onPick={setDate} />

      <Banners data={data} progress={progress} ended={ended} onRestart={onRestart} onNew={onNew} setDate={setDate} />

      {isFuture ? (
        <p className="section muted">This day hasn't started yet.</p>
      ) : (
        <>
          <MissedDayNote c={c} date={date} n={n} state={progress.cells[n - 1]?.state} />
          <p className="section" style={{ marginTop: 'var(--s5)' }}>
            <strong>
              {doneCount} of {c.tasks.length}
            </strong>{' '}
            <span className="muted">{doneCount === c.tasks.length ? 'done. Day complete.' : 'done'}</span>
          </p>
          <div className="tasks" style={{ marginTop: 'var(--s3)' }}>
            {c.tasks.map((t) => (
              <TaskItem
                key={t.id}
                task={t}
                date={date}
                data={data}
                day={day}
                expanded={open === t.id}
                onExpand={() => setOpen(open === t.id ? null : t.id)}
              />
            ))}
          </div>
          <HealthSync data={data} date={date} setDate={setDate} />
          <label className="field section">
            <span>Notes for Day {n}</span>
            <textarea
              className="input"
              defaultValue={day.notes ?? ''}
              key={date}
              placeholder="How did today go?"
              onBlur={(e) => updateDay(date, (d) => ({ ...d, notes: e.target.value }))}
            />
          </label>
        </>
      )}
      {settings.lastBackupAt == null && data.days.size > 3 && (
        <p className="section small muted">
          Your data lives only on this phone. Back it up from Settings so you don't lose it.
        </p>
      )}
    </>
  )
}

function PunchCard({ progress, selected, onPick }: { progress: Progress; selected: string; onPick: (d: string) => void }) {
  return (
    <>
      <div className="punch" role="group" aria-label="Challenge days">
        {progress.cells.map((cell) => (
          <button
            key={cell.date}
            className={`${cell.state}${cell.date === selected ? ' selected' : ''}`}
            disabled={cell.state === 'future'}
            onClick={() => onPick(cell.date)}
            aria-label={`Day ${cell.n}, ${formatShort(cell.date)}: ${cell.state === 'done' ? 'complete' : cell.state === 'missed' ? 'missed' : cell.state === 'excused' ? 'missed, moved on' : cell.state === 'today' ? 'in progress' : 'upcoming'}`}
          >
            {cell.state === 'today' && <span className="fill" style={{ height: `${cell.progress * 100}%` }} />}
          </button>
        ))}
      </div>
      <div className="punch-legend">
        <span>
          {progress.completed} complete{progress.streak > 1 && `, ${progress.streak}-day streak`}
        </span>
        <span>{progress.cells.length - progress.current} to go</span>
      </div>
    </>
  )
}

function Banners({
  data,
  progress,
  ended,
  onRestart,
  onNew,
  setDate,
}: {
  data: AppData
  progress: Progress
  ended: boolean
  onRestart: Props['onRestart']
  onNew: Props['onNew']
  setDate: (d: string) => void
}) {
  const c = data.active!
  if (progress.finished)
    return (
      <div className="banner">
        <h2>You finished {c.name}.</h2>
        <p>
          {progress.completed} of {c.length} days complete.
        </p>
        <button className="btn" onClick={() => onNew(true)}>Start a new challenge</button>
      </div>
    )
  if (progress.firstMiss) {
    const m = progress.firstMiss
    const more = progress.unacked - 1
    return (
      <div className="banner alert">
        <h2>Day {m.n} was missed</h2>
        <p>
          {c.resetOnMiss ? `${c.name} normally restarts at Day 1, but you can also move on` : 'You can move on'}, with or without
          adding a day to the end. If you did everything and just didn't log it, fix Day {m.n} instead.
          {more > 0 && ` ${more} more missed ${more === 1 ? 'day comes' : 'days come'} after this one.`}
        </p>
        <MissActions c={c} date={m.date} n={m.n} />
        <div className="row">
          <button className="btn ghost" onClick={() => setDate(m.date)}>Fix Day {m.n}</button>
          {c.resetOnMiss && (
            <button className="btn ghost" onClick={() => onRestart(c, m.date)}>Restart at Day 1</button>
          )}
        </div>
      </div>
    )
  }
  if (ended)
    return (
      <div className="banner">
        <h2>Your {c.length} days are up</h2>
        <p>You completed {progress.completed} of {c.length} days.</p>
        <button className="btn" onClick={() => onNew(false)}>Start a new challenge</button>
      </div>
    )
  return null
}

/** "Add a day and move on" / "Move on" for one missed day. */
function MissActions({ c, date, n }: { c: Challenge; date: string; n: number }) {
  const toast = useToast()
  const ack = async (extend: boolean) => {
    await db.challenges.update(c.id, acknowledgeMiss(c, date, extend))
    toast(extend ? `Moved on from Day ${n}. Added Day ${c.length + 1}.` : `Moved on from Day ${n}.`)
  }
  return (
    <div className="row">
      <button className="btn" onClick={() => ack(true)}>Add a day and move on</button>
      <button className="btn ghost" onClick={() => ack(false)}>Move on</button>
    </div>
  )
}

/** Shown when viewing a past day that was missed: either the choices, or what was chosen with an undo. */
function MissedDayNote({ c, date, n, state }: { c: Challenge; date: string; n: number; state?: string }) {
  const toast = useToast()
  if (state === 'excused') {
    const extended = c.misses?.[date]?.extend
    return (
      <div className="banner">
        <p>
          You moved on from Day {n}
          {extended ? ' and added a day to the end.' : '.'} If you finish logging it, it counts as complete
          {extended ? ' and the extra day comes off' : ''}.
        </p>
        <button
          className="btn ghost"
          onClick={async () => {
            await db.challenges.update(c.id, unacknowledgeMiss(c, date))
            toast(extended ? 'Undone. The extra day was removed.' : 'Undone.')
          }}
        >
          Undo
        </button>
      </div>
    )
  }
  if (state === 'missed')
    return (
      <div className="banner alert">
        <p>Day {n} was missed. Log anything you did below, or move on.</p>
        <MissActions c={c} date={date} n={n} />
      </div>
    )
  return null
}

function TaskItem({
  task,
  date,
  data,
  day,
  expanded,
  onExpand,
}: {
  task: TaskDef
  date: string
  data: AppData
  day: DayLog
  expanded: boolean
  onExpand: () => void
}) {
  const ctx = data.ctx!
  const status = taskStatus(task, date, ctx, data.settings.units)
  const fileRef = useRef<HTMLInputElement>(null)
  const toast = useToast()

  const onRow = () => {
    if (task.kind === 'check') updateDay(date, (d) => ({ ...d, checks: { ...d.checks, [task.id]: !d.checks[task.id] } }))
    else if (task.kind === 'photo' && !status.done) fileRef.current?.click()
    else onExpand()
  }

  const onPhoto = async (f?: File) => {
    if (!f) return
    try {
      const blob = await compressImage(f)
      await db.transaction('rw', db.photos, async () => {
        await db.photos.where('date').equals(date).delete()
        await db.photos.add({ id: crypto.randomUUID(), date, blob, createdAt: Date.now() })
      })
      toast('Progress photo saved')
    } catch (e) {
      toast((e as Error).message)
    }
  }

  return (
    <div className={`task${status.done ? ' done' : ''}`}>
      <button className="task-row" onClick={onRow} aria-expanded={task.kind === 'check' ? undefined : expanded} aria-pressed={task.kind === 'check' ? status.done : undefined}>
        <Ring progress={status.progress} done={status.done} />
        <span className="label">
          <span>{task.label}</span>
          {task.note && <span className="note">{task.note}</span>}
        </span>
        {task.kind !== 'check' && <span className="detail">{status.detail}</span>}
      </button>
      {task.kind === 'photo' && (
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
      )}
      {expanded && (
        <div className="panel">
          {task.kind === 'workout' && <WorkoutPanel task={task} date={date} day={day} data={data} />}
          {task.kind === 'water' && <WaterPanel date={date} day={day} units={data.settings.units} />}
          {task.kind === 'reading' && <ReadingPanel date={date} day={day} books={[...new Set([...data.days.values()].map((d) => d.book).filter(Boolean) as string[])]} />}
          {task.kind === 'steps' && <StepsPanel date={date} day={day} />}
          {task.kind === 'photo' && <PhotoPanel date={date} data={data} onReplace={() => fileRef.current?.click()} />}
        </div>
      )}
    </div>
  )
}

const WORKOUT_TYPES = ['Strength', 'Outdoor Walk', 'Outdoor Run', 'Cycling', 'HIIT', 'Yoga', 'Hike', 'Swim', 'Pilates', 'Sports']

function WorkoutPanel({ task, date, day, data }: { task: TaskDef; date: string; day: DayLog; data: AppData }) {
  const [minutes, setMinutes] = useState(task.minMinutes ?? 45)
  const [type, setType] = useState('Strength')
  const [outdoor, setOutdoor] = useState(false)
  const ctx = data.ctx!
  const left = task.recoveryPerWeek ? recoveryLeft(ctx.challenge, task, date, ctx.days) : 0

  const setW = (fn: (w: DayLog['workouts']) => DayLog['workouts']) => updateDay(date, (d) => ({ ...d, workouts: fn(d.workouts) }))

  return (
    <>
      {day.workouts.length > 0 && (
        <ul className="wlist">
          {day.workouts.map((w) => (
            <li key={w.id}>
              <span className="what">
                <strong className="num" style={{ fontSize: 20 }}>{w.minutes} min</strong> {w.type}
                {w.source !== 'manual' && <span className="src"> from {w.source === 'apple' ? 'Apple Health' : 'Fitbit'}</span>}
                {task.minMinutes && w.minutes < task.minMinutes ? (
                  <span className="src" style={{ display: 'block' }}>Shorter than {task.minMinutes} min, doesn't count</span>
                ) : null}
              </span>
              <button
                className={`chip${w.outdoor ? ' on' : ''}`}
                aria-pressed={w.outdoor}
                onClick={() => setW((ws) => ws.map((x) => (x.id === w.id ? { ...x, outdoor: !x.outdoor } : x)))}
              >
                Outdoors
              </button>
              <button className="iconbtn" aria-label={`Remove ${w.type}`} onClick={() => setW((ws) => ws.filter((x) => x.id !== w.id))}>
                <Icon name="trash" size={20} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid2">
        <label className="field">
          <span>Minutes</span>
          <input className="input" type="number" inputMode="numeric" min={1} value={minutes} onChange={(e) => setMinutes(+e.target.value)} />
        </label>
        <label className="field">
          <span>Type</span>
          <input className="input" list="wtypes" value={type} onChange={(e) => setType(e.target.value)} />
          <datalist id="wtypes">
            {WORKOUT_TYPES.map((t) => <option key={t} value={t} />)}
          </datalist>
        </label>
      </div>
      {(task.outdoorCount ?? 0) > 0 && <Toggle label="Outdoors" checked={outdoor} onChange={setOutdoor} />}
      <button
        className="btn wide"
        disabled={!minutes}
        onClick={() => setW((ws) => [...ws, { id: crypto.randomUUID(), minutes, type: type.trim() || 'Workout', outdoor, source: 'manual' }])}
      >
        <Icon name="plus" size={20} /> Log workout
      </button>
      {!!task.recoveryPerWeek && (
        <Toggle
          label="Active recovery day"
          hint={`${left} left this week. Counts as today's workout.`}
          checked={!!day.recovery}
          onChange={(v) => {
            if (v && left <= 0) return
            updateDay(date, (d) => ({ ...d, recovery: v }))
          }}
        />
      )}
    </>
  )
}

function WaterPanel({ date, day, units }: { date: string; day: DayLog; units: 'oz' | 'ml' }) {
  const steps = units === 'oz' ? [8, 16, 24, 32].map((o) => ({ label: `+${o}`, ml: o * ML_PER_OZ })) : [250, 500, 750, 1000].map((m) => ({ label: `+${m}`, ml: m }))
  const add = (ml: number) => updateDay(date, (d) => ({ ...d, waterMl: Math.max(0, Math.round(d.waterMl + ml)) }))
  return (
    <>
      <div className="row">
        {steps.map((s) => (
          <button key={s.label} className="chip" onClick={() => add(s.ml)}>
            {s.label}
          </button>
        ))}
        <button className="chip" aria-label={`Remove ${steps[0].label.slice(1)} ${units}`} onClick={() => add(-steps[0].ml)}>
          −{steps[0].label.slice(1)}
        </button>
      </div>
      <p className="small muted">
        Logged here: {fmtVolume(day.waterMl, units)}
        {day.health?.waterMl != null && `. From ${day.health.source === 'apple' ? 'Apple Health' : 'Fitbit'}: ${fmtVolume(day.health.waterMl, units)}. The larger number counts.`}
      </p>
    </>
  )
}

function ReadingPanel({ date, day, books }: { date: string; day: DayLog; books: string[] }) {
  const add = (p: number) => updateDay(date, (d) => ({ ...d, pages: Math.max(0, d.pages + p) }))
  return (
    <>
      <div className="row">
        {[1, 5, 10].map((p) => (
          <button key={p} className="chip" onClick={() => add(p)}>
            +{p}
          </button>
        ))}
        <button className="chip" aria-label="Remove 1 page" onClick={() => add(-1)}>
          −1
        </button>
      </div>
      <label className="field">
        <span>Book</span>
        <input
          className="input"
          list="books"
          key={date}
          defaultValue={day.book ?? ''}
          placeholder="What are you reading?"
          onBlur={(e) => updateDay(date, (d) => ({ ...d, book: e.target.value.trim() || undefined }))}
        />
        <datalist id="books">
          {books.map((b) => <option key={b} value={b} />)}
        </datalist>
      </label>
    </>
  )
}

function StepsPanel({ date, day }: { date: string; day: DayLog }) {
  return (
    <label className="field">
      <span>Steps (a health sync replaces this)</span>
      <input
        className="input"
        type="number"
        inputMode="numeric"
        key={date}
        defaultValue={day.health?.steps ?? ''}
        onBlur={(e) =>
          updateDay(date, (d) => ({ ...d, health: { source: d.health?.source ?? 'apple', syncedAt: d.health?.syncedAt ?? 0, ...d.health, steps: +e.target.value || 0 } }))
        }
      />
    </label>
  )
}

function PhotoPanel({ date, data, onReplace }: { date: string; data: AppData; onReplace: () => void }) {
  const photo = data.photos.find((p) => p.date === date)
  const url = useObjectUrl(photo?.blob)
  if (!photo) return null
  return (
    <div className="row" style={{ alignItems: 'flex-end' }}>
      {url && <img className="thumb" src={url} alt={`Progress photo for ${formatShort(date)}`} />}
      <div className="stack">
        <button className="btn ghost" onClick={onReplace}>Replace photo</button>
        <button className="btn danger" onClick={() => db.photos.delete(photo.id)}>Delete photo</button>
      </div>
    </div>
  )
}

function HealthSync({ data, date, setDate }: { data: AppData; date: string; setDate: (d: string) => void }) {
  const { settings } = data
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [pasteOpen, setPasteOpen] = useState(false)
  const [text, setText] = useState('')
  const synced = data.days.get(date)?.health

  const doFitbit = async () => {
    setBusy(true)
    try {
      toast(await syncFitbit(date))
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const doImport = async (raw: string) => {
    try {
      const r = await importApple(raw, date)
      toast(r.msg)
      if (r.date !== date && inChallenge(data.active!, r.date)) setDate(r.date)
      setPasteOpen(false)
      setText('')
    } catch (e) {
      toast(e instanceof SyntaxError ? "That doesn't look like Shortcut output." : (e as Error).message)
    }
  }

  const doPaste = async () => {
    const clip = await readClipboard()
    if (clip) await doImport(clip)
    else setPasteOpen(true)
  }

  return (
    <section className="section">
      <h2>Health data</h2>
      <div className="row" style={{ marginTop: 'var(--s3)' }}>
        <button className="btn ghost" onClick={() => runShortcut(settings.shortcutName)}>
          <Icon name="sync" size={20} /> Run Shortcut
        </button>
        <button className="btn ghost" onClick={doPaste}>Paste Apple Health</button>
        {settings.fitbit && (
          <button className="btn ghost" disabled={busy} onClick={doFitbit}>
            <Icon name="sync" size={20} /> {busy ? 'Syncing…' : 'Sync Fitbit'}
          </button>
        )}
      </div>
      <p className="small muted" style={{ marginTop: 'var(--s2)' }}>
        {synced?.syncedAt
          ? `Last synced from ${synced.source === 'apple' ? 'Apple Health' : 'Fitbit'} at ${new Date(synced.syncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`
          : 'Run the Shortcut, come back here, then tap Paste Apple Health. Set it up in Settings.'}
      </p>
      <Sheet open={pasteOpen} onClose={() => setPasteOpen(false)} title="Paste Shortcut output">
        <div className="stack">
          <p className="muted">Clipboard access was blocked. Long-press the box below, tap Paste, then Import.</p>
          <textarea className="input" value={text} onChange={(e) => setText(e.target.value)} rows={6} />
          <button className="btn wide" disabled={!text.trim()} onClick={() => doImport(text)}>Import</button>
        </div>
      </Sheet>
    </section>
  )
}
