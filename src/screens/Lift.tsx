import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { LineChart } from '../components/LineChart'
import { Icon, Sheet, Toggle, useToast } from '../components/ui'
import type { AppData } from '../data'
import { addDays, formatShort, today } from '../lib/dates'
import { db, updateDay } from '../lib/db'
import {
  ALL_EXERCISES,
  LIFT_WORKOUTS,
  exerciseById,
  exerciseHistory,
  lastPerformance,
  newSession,
  nextWorkoutId,
  sessionVolume,
  suggestWeight,
  workoutById,
} from '../lib/lifting'
import { inChallenge } from '../lib/logic'
import type { LiftExercise, LiftSession, LiftSet } from '../lib/types'

type Unit = 'lb' | 'kg'

export function Lift({ data }: { data: AppData }) {
  const sessions = useLiveQuery(() => db.lifts.orderBy('startedAt').toArray(), [])
  if (!sessions) return null
  const unit = data.settings.weightUnit ?? 'lb'
  const finished = sessions.filter((s) => s.finishedAt)
  const inProgress = sessions.find((s) => !s.finishedAt)
  if (inProgress) return <Logger key={inProgress.id} initial={inProgress} finished={finished} unit={unit} data={data} />
  return <LiftHome finished={finished} unit={unit} />
}

const fmtW = (w: number | undefined, unit: Unit) => (w ? `${w} ${unit}` : 'body weight')
const repsList = (sets: LiftSet[]) => sets.map((s) => s.reps ?? 0).join(', ')

/** One line telling you what to lift, based on last time. */
function Advice({ ex, finished, unit }: { ex: LiftExercise; finished: LiftSession[]; unit: Unit }) {
  const last = lastPerformance(ex.id, finished)
  const sug = suggestWeight(ex, finished, unit)
  if (!last) return <p className="small muted">First time: pick a weight you can lift {ex.reps} times with good form.</p>
  const top = Math.max(0, ...last.sets.map((s) => s.weight ?? 0))
  return (
    <p className="small muted">
      Last time ({formatShort(last.date)}): {fmtW(top || undefined, unit)} for {repsList(last.sets)} reps.{' '}
      {sug.up ? (
        <span className="up">You hit every rep. Go up to {sug.weight} {unit}.</span>
      ) : sug.weight ? (
        `Stay at ${sug.weight} ${unit} until you get ${ex.reps} on every set.`
      ) : null}
    </p>
  )
}

function LiftHome({ finished, unit }: { finished: LiftSession[]; unit: Unit }) {
  const [pick, setPick] = useState(() => nextWorkoutId(finished))
  const [chartEx, setChartEx] = useState(ALL_EXERCISES[0].id)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const w = workoutById(pick)
  const next = nextWorkoutId(finished)
  const last = finished[finished.length - 1]
  const weekAgo = addDays(today(), -6)
  const thisWeek = finished.filter((s) => s.date >= weekAgo).length
  const totalVolume = finished.reduce((t, s) => t + sessionVolume(s), 0)
  const hist = exerciseHistory(chartEx, finished)
  const best = hist.reduce<(typeof hist)[number] | undefined>((b, h) => (!b || h.weight > b.weight ? h : b), undefined)
  const logged = ALL_EXERCISES.filter((e) => exerciseHistory(e.id, finished).length > 0)

  const start = async () => {
    await db.lifts.add(newSession(pick, today(), finished, unit))
    scrollTo(0, 0)
  }

  return (
    <>
      <h1 style={{ font: '800 56px/0.95 var(--display)' }}>Lifting</h1>
      <p className="muted" style={{ marginTop: 'var(--s2)' }}>
        Alternate Workout 1 and Workout 2.{' '}
        {last ? `Last time you did ${workoutById(last.workoutId).name} on ${formatShort(last.date)}, so ${workoutById(next).name} is next.` : 'Start with Workout 1.'}
      </p>

      <section className="section stack">
        <div className="seg" role="group" aria-label="Workout">
          {LIFT_WORKOUTS.map((x) => (
            <button key={x.id} aria-pressed={pick === x.id} onClick={() => setPick(x.id)}>
              {x.name}
              {x.id === next ? ' (next)' : ''}
            </button>
          ))}
        </div>
        <ul className="plan">
          {w.exercises.map((ex) => {
            const sug = suggestWeight(ex, finished, unit)
            return (
              <li key={ex.id}>
                <strong>{ex.name}</strong>
                <span className="scheme">
                  {ex.sets} × {ex.reps}
                </span>
                <div className="note">
                  <p className="small muted">{ex.note}</p>
                  {sug.weight != null && (
                    <p className="small" style={{ marginTop: 2 }}>
                      {sug.up ? <span className="up">Go up to {sug.weight} {unit}</span> : `${sug.weight} ${unit} again`}
                    </p>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
        <button className="btn wide" onClick={start}>
          Start {w.name}
        </button>
      </section>

      {finished.length > 0 && (
        <>
          <div className="kpis section">
            <div>
              <div className="v num">{finished.length}</div>
              <div className="k">workouts done</div>
            </div>
            <div>
              <div className="v num">{thisWeek}</div>
              <div className="k">in the last 7 days</div>
            </div>
            <div>
              <div className="v num">{totalVolume >= 10000 ? `${Math.round(totalVolume / 1000)}k` : totalVolume.toLocaleString()}</div>
              <div className="k">{unit} lifted in total</div>
            </div>
          </div>

          <section className="section">
            <h2>Heaviest set by exercise</h2>
            <div className="row" style={{ marginBottom: 'var(--s3)' }}>
              {(logged.length ? logged : ALL_EXERCISES).map((e) => (
                <button key={e.id} className={`chip${chartEx === e.id ? ' on' : ''}`} aria-pressed={chartEx === e.id} onClick={() => setChartEx(e.id)}>
                  {e.name}
                </button>
              ))}
            </div>
            {hist.length ? (
              <>
                <LineChart
                  label={`${exerciseById(chartEx)?.name} heaviest set per workout`}
                  format={(v) => `${v} ${unit}`}
                  data={hist.map((h) => ({ label: formatShort(h.date), value: h.weight, detail: `${h.weight} ${unit} × ${h.reps}` }))}
                />
                {best && hist.length > 1 && (
                  <p className="small muted" style={{ marginTop: 'var(--s2)' }}>
                    Best: {best.weight} {unit} × {best.reps} on {formatShort(best.date)}. Started at {hist[0].weight} {unit}
                    {best.weight > hist[0].weight ? `, up ${best.weight - hist[0].weight} ${unit}` : ''}.
                  </p>
                )}
              </>
            ) : (
              <p className="muted">No sets logged with weight for this exercise yet.</p>
            )}
          </section>

          <section className="section">
            <h2>History</h2>
            <ul className="history">
              {[...finished].reverse().map((s) => {
                const done = s.entries.reduce((t, e) => t + e.sets.filter((x) => x.done).length, 0)
                const total = s.entries.reduce((t, e) => t + e.sets.length, 0)
                const mins = s.minutes ?? (s.finishedAt ? Math.round((s.finishedAt - s.startedAt) / 60000) : 0)
                return (
                  <li key={s.id}>
                    <span className="what">
                      <strong>{workoutById(s.workoutId).name}</strong>, {formatShort(s.date)}
                      <span className="small muted" style={{ display: 'block' }}>
                        {done} of {total} sets, {sessionVolume(s).toLocaleString()} {unit} total, {mins} min
                      </span>
                    </span>
                    {confirmDelete === s.id ? (
                      <button className="btn danger" onClick={() => db.lifts.delete(s.id)}>Delete</button>
                    ) : (
                      <button className="iconbtn" aria-label={`Delete ${workoutById(s.workoutId).name} on ${formatShort(s.date)}`} onClick={() => setConfirmDelete(s.id)}>
                        <Icon name="trash" size={20} />
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        </>
      )}
    </>
  )
}

function Logger({ initial, finished, unit, data }: { initial: LiftSession; finished: LiftSession[]; unit: Unit; data: AppData }) {
  const toast = useToast()
  // Local copy so typing never waits on IndexedDB; every change is saved straight away.
  const [s, setS] = useState(initial)
  const [finishing, setFinishing] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const w = workoutById(s.workoutId)
  const done = s.entries.reduce((t, e) => t + e.sets.filter((x) => x.done).length, 0)
  const total = s.entries.reduce((t, e) => t + e.sets.length, 0)

  const save = (next: LiftSession) => {
    setS(next)
    db.lifts.put(next)
  }

  const setSet = (exId: string, i: number, patch: Partial<LiftSet>) =>
    save({
      ...s,
      entries: s.entries.map((e) => {
        if (e.exerciseId !== exId) return e
        const old = e.sets[i]
        return {
          ...e,
          sets: e.sets.map((x, j) => {
            if (j === i) return { ...x, ...patch }
            // Changing a set's weight carries forward to later sets that still had the same weight.
            if ('weight' in patch && j > i && !x.done && x.weight === old.weight) return { ...x, weight: patch.weight }
            return x
          }),
        }
      }),
    })

  const addSet = (exId: string) =>
    save({
      ...s,
      entries: s.entries.map((e) => {
        if (e.exerciseId !== exId) return e
        const prev = e.sets[e.sets.length - 1]
        return { ...e, sets: [...e.sets, { weight: prev?.weight, reps: prev?.reps, done: false }] }
      }),
    })

  const started = new Date(s.startedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

  return (
    <>
      <h1 style={{ font: '800 56px/0.95 var(--display)' }}>{w.name}</h1>
      <p className="muted" style={{ marginTop: 'var(--s2)' }}>
        Started {s.date === today() ? '' : `${formatShort(s.date)}, `}
        {started}. {done} of {total} sets done.
      </p>

      {s.entries.map((e) => {
        const ex = exerciseById(e.exerciseId)
        if (!ex) return null
        return (
          <section className="lift-ex" key={e.exerciseId}>
            <div className="head">
              <h2>{ex.name}</h2>
              <span className="num">
                {ex.sets} × {ex.reps}
              </span>
            </div>
            <Advice ex={ex} finished={finished} unit={unit} />
            <div className="sets">
              <span className="colhead">Set</span>
              <span className="colhead">Weight ({unit})</span>
              <span className="colhead">Reps</span>
              <span className="colhead" />
              {e.sets.map((x, i) => (
                <div className="setrow" style={{ display: 'contents' }} key={i}>
                  <span className={`setn${x.done ? ' row-done' : ''}`}>{i + 1}</span>
                  <span className={x.done ? 'row-done' : undefined}>
                    <input
                      className="input"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      aria-label={`${ex.name} set ${i + 1} weight in ${unit}`}
                      value={x.weight ?? ''}
                      placeholder="0"
                      onChange={(ev) => setSet(e.exerciseId, i, { weight: ev.target.value === '' ? undefined : +ev.target.value })}
                    />
                  </span>
                  <span className={x.done ? 'row-done' : undefined}>
                    <input
                      className="input"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      aria-label={`${ex.name} set ${i + 1} reps`}
                      value={x.reps ?? ''}
                      onChange={(ev) => setSet(e.exerciseId, i, { reps: ev.target.value === '' ? undefined : +ev.target.value })}
                    />
                  </span>
                  <button
                    className="setcheck"
                    aria-pressed={x.done}
                    aria-label={`${ex.name} set ${i + 1} done`}
                    onClick={() => setSet(e.exerciseId, i, { done: !x.done })}
                  >
                    <Icon name="check" size={22} />
                  </button>
                </div>
              ))}
            </div>
            <button className="btn ghost" style={{ marginTop: 'var(--s3)' }} onClick={() => addSet(e.exerciseId)}>
              <Icon name="plus" size={18} /> Add a set
            </button>
          </section>
        )
      })}

      <section className="section stack">
        <button className="btn wide" onClick={() => setFinishing(true)}>
          Finish {w.name}
        </button>
        {confirmDiscard ? (
          <button className="btn danger wide" onClick={() => db.lifts.delete(s.id)}>
            Discard this workout. Nothing is saved.
          </button>
        ) : (
          <button className="btn ghost wide" onClick={() => setConfirmDiscard(true)}>
            Discard
          </button>
        )}
      </section>

      <Sheet open={finishing} onClose={() => setFinishing(false)} title={`Finish ${w.name}`}>
        <FinishForm
          session={s}
          done={done}
          total={total}
          data={data}
          onDone={(msg) => {
            setFinishing(false)
            toast(msg)
            scrollTo(0, 0)
          }}
        />
      </Sheet>
    </>
  )
}

function FinishForm({ session, done, total, data, onDone }: { session: LiftSession; done: number; total: number; data: AppData; onDone: (msg: string) => void }) {
  const name = workoutById(session.workoutId).name
  const canCount = !!data.active && inChallenge(data.active, session.date)
  const [count, setCount] = useState(canCount)
  const [minutes, setMinutes] = useState(() => Math.max(1, Math.round((Date.now() - session.startedAt) / 60000)))
  const min = data.active?.tasks.find((t) => t.kind === 'workout')?.minMinutes

  const finish = async () => {
    const dayWorkoutId = count ? crypto.randomUUID() : undefined
    if (dayWorkoutId) {
      await updateDay(session.date, (d) => ({
        ...d,
        workouts: [...d.workouts, { id: dayWorkoutId, minutes, type: `Strength (${name})`, outdoor: false, source: 'manual' }],
      }))
    }
    await db.lifts.put({ ...session, finishedAt: Date.now(), minutes, dayWorkoutId })
    onDone(dayWorkoutId ? `${name} saved and logged as a ${minutes} min workout.` : `${name} saved.`)
  }

  return (
    <div className="stack">
      <p>
        {done} of {total} sets done.
        {done < total && ' Sets you didn’t tick won’t count toward your progress.'}
      </p>
      <label className="field">
        <span>Minutes</span>
        <input className="input" type="number" inputMode="numeric" min={1} value={minutes || ''} onChange={(e) => setMinutes(+e.target.value)} />
        {count && min && minutes < min && <span className="small muted">Workouts need {min} minutes to count toward the challenge.</span>}
      </label>
      {canCount && <Toggle label={`Count it as a workout for ${data.active!.name}`} checked={count} onChange={setCount} />}
      <button className="btn wide" disabled={!minutes} onClick={finish}>
        Save workout
      </button>
    </div>
  )
}
