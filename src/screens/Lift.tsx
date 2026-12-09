import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { LineChart } from '../components/LineChart'
import { Icon, Sheet, Toggle, useToast } from '../components/ui'
import type { AppData } from '../data'
import { addDays, formatShort, today } from '../lib/dates'
import { db, saveSettings, updateDay } from '../lib/db'
import {
  KIND_LABEL,
  assignIds,
  entryExercise,
  exerciseHistory,
  kindOf,
  knownExercises,
  lastPerformance,
  newSession,
  nextWorkoutId,
  planOf,
  planProblem,
  scheme,
  sessionMinutesLogged,
  sessionName,
  sessionVolume,
  suggestWeight,
} from '../lib/lifting'
import { inChallenge } from '../lib/logic'
import type { ExerciseKind, LiftExercise, LiftSession, LiftSet, LiftWorkout } from '../lib/types'

type Unit = 'lb' | 'kg'

/** The plan editor lives at #lift/edit so Settings can link to it and Back closes it. */
function useHash() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => setHash(location.hash)
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  return hash
}

export function Lift({ data }: { data: AppData }) {
  const sessions = useLiveQuery(() => db.lifts.orderBy('startedAt').toArray(), [])
  const hash = useHash()
  if (!sessions) return null
  const unit = data.settings.weightUnit ?? 'lb'
  const plan = planOf(data.settings.liftPlan)
  const finished = sessions.filter((s) => s.finishedAt)
  const inProgress = sessions.find((s) => !s.finishedAt)
  if (hash === '#lift/edit') return <PlanEditor plan={plan} finished={finished} custom={!!data.settings.liftPlan} />
  if (inProgress) return <Logger key={inProgress.id} initial={inProgress} finished={finished} unit={unit} data={data} />
  return <LiftHome plan={plan} custom={!!data.settings.liftPlan} finished={finished} unit={unit} />
}

const fmtW = (w: number | undefined, unit: Unit) => (w ? `${w} ${unit}` : 'body weight')
const repsList = (sets: LiftSet[]) => sets.map((s) => s.reps ?? 0).join(', ')

/** One line telling you what to do, based on last time. */
function Advice({ ex, finished, unit }: { ex: LiftExercise; finished: LiftSession[]; unit: Unit }) {
  const last = lastPerformance(ex.id, finished)
  const sug = suggestWeight(ex, finished, unit)
  const kind = kindOf(ex)
  if (!last) {
    if (kind === 'weight') return <p className="small muted">First time: pick a weight you can lift {ex.reps} times with good form.</p>
    return null
  }
  const when = `Last time (${formatShort(last.date)})`
  if (kind === 'time') return <p className="small muted">{when}: {last.sets.reduce((t, s) => t + (s.minutes ?? 0), 0)} min.</p>
  if (kind === 'reps')
    return (
      <p className="small muted">
        {when}: {repsList(last.sets)} reps. {sug.up && <span className="up">You hit every rep. Try a rep or two more per set.</span>}
      </p>
    )
  const top = Math.max(0, ...last.sets.map((s) => s.weight ?? 0))
  return (
    <p className="small muted">
      {when}: {fmtW(top || undefined, unit)} for {repsList(last.sets)} reps.{' '}
      {sug.up ? (
        <span className="up">You hit every rep. Go up to {sug.weight} {unit}.</span>
      ) : sug.weight ? (
        `Stay at ${sug.weight} ${unit} until you get ${ex.reps} on every set.`
      ) : null}
    </p>
  )
}

function LiftHome({ plan, custom, finished, unit }: { plan: LiftWorkout[]; custom: boolean; finished: LiftSession[]; unit: Unit }) {
  const next = nextWorkoutId(plan, finished)
  const [pickId, setPick] = useState(next)
  const known = knownExercises(plan, finished)
  const charted = known.filter((e) => exerciseHistory(e, finished, unit).length > 0)
  const [chartId, setChartId] = useState<string>()
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [hintHidden, setHintHidden] = useState(() => localStorage.getItem('planHint') === 'hidden')
  const w = plan.find((x) => x.id === pickId) ?? plan[0]
  const last = [...finished].sort((a, b) => b.startedAt - a.startedAt)[0]
  const weekAgo = addDays(today(), -6)
  const thisWeek = finished.filter((s) => s.date >= weekAgo).length
  const totalVolume = finished.reduce((t, s) => t + sessionVolume(s), 0)
  const chartEx = charted.find((e) => e.id === chartId) ?? charted[0]
  const hist = chartEx ? exerciseHistory(chartEx, finished, unit) : []
  const best = hist.reduce<(typeof hist)[number] | undefined>((b, h) => (!b || h.value > b.value ? h : b), undefined)
  const chartKind = chartEx ? kindOf(chartEx) : 'weight'
  const fmtV = (v: number) => (chartKind === 'time' ? `${v} min` : chartKind === 'reps' ? `${v} reps` : `${v} ${unit}`)
  const nextName = plan.find((x) => x.id === next)?.name

  const start = async () => {
    await db.lifts.add(newSession(w, today(), finished, unit))
    scrollTo(0, 0)
  }

  return (
    <>
      <h1 style={{ font: '800 56px/0.95 var(--display)' }}>Workouts</h1>
      <p className="muted" style={{ marginTop: 'var(--s2)' }}>
        {plan.length > 1 ? `Rotate through your ${plan.length} routines. ` : ''}
        {last ? `Last time you did ${sessionName(last)} on ${formatShort(last.date)}${plan.length > 1 ? `, so ${nextName} is next` : ''}.` : ''}
      </p>
      {!custom && !finished.length && !hintHidden && (
        <div className="banner">
          <p>This is the starter plan. Change routines, exercises, sets and reps, or add yoga and other timed workouts, to make it yours.</p>
          <div className="row">
            <a className="btn ghost" href="#lift/edit">Edit plan</a>
            <button
              className="btn ghost"
              onClick={() => {
                localStorage.setItem('planHint', 'hidden')
                setHintHidden(true)
              }}
            >
              Keep this plan
            </button>
          </div>
        </div>
      )}

      <section className="section stack">
        {plan.length > 1 && (
          <div className="seg wrap" role="group" aria-label="Routine">
            {plan.map((x) => (
              <button key={x.id} aria-pressed={w.id === x.id} onClick={() => setPick(x.id)}>
                {x.name}
                {x.id === next ? ' (next)' : ''}
              </button>
            ))}
          </div>
        )}
        <ul className="plan">
          {w.exercises.map((ex, i) => {
            const sug = suggestWeight(ex, finished, unit)
            const kind = kindOf(ex)
            return (
              <li key={`${ex.id}-${i}`}>
                <strong>{ex.name}</strong>
                <span className="scheme">{scheme(ex)}</span>
                <div className="note">
                  {ex.note && <p className="small muted">{ex.note}</p>}
                  {kind === 'weight' && sug.weight != null && (
                    <p className="small" style={{ marginTop: 2 }}>
                      {sug.up ? <span className="up">Go up to {sug.weight} {unit}</span> : `${sug.weight} ${unit} again`}
                    </p>
                  )}
                  {kind === 'reps' && sug.up && <p className="small up" style={{ marginTop: 2 }}>Add a rep or two per set</p>}
                </div>
              </li>
            )
          })}
        </ul>
        <button className="btn wide" onClick={start}>
          Start {w.name}
        </button>
        {(custom || hintHidden || finished.length > 0) && (
          <a className="btn ghost wide" href="#lift/edit">
            Edit plan
          </a>
        )}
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

          {chartEx && (
            <section className="section">
              <h2>Progress by exercise</h2>
              <div className="row" style={{ marginBottom: 'var(--s3)' }}>
                {charted.map((e) => (
                  <button key={e.id} className={`chip${chartEx.id === e.id ? ' on' : ''}`} aria-pressed={chartEx.id === e.id} onClick={() => setChartId(e.id)}>
                    {e.name}
                  </button>
                ))}
              </div>
              <p className="small muted">
                {chartKind === 'time' ? 'Minutes per workout' : chartKind === 'reps' ? 'Total reps per workout' : 'Heaviest set per workout'}
              </p>
              <LineChart
                label={`${chartEx.name}, ${chartKind === 'time' ? 'minutes' : chartKind === 'reps' ? 'total reps' : 'heaviest set'} per workout`}
                format={fmtV}
                data={hist.map((h) => ({ label: formatShort(h.date), value: h.value, detail: h.detail }))}
              />
              {best && hist.length > 1 && (
                <p className="small muted" style={{ marginTop: 'var(--s2)' }}>
                  Best: {best.detail} on {formatShort(best.date)}. Started at {fmtV(hist[0].value)}
                  {best.value > hist[0].value ? `, up ${fmtV(best.value - hist[0].value)}` : ''}.
                </p>
              )}
            </section>
          )}

          <section className="section">
            <h2>History</h2>
            <ul className="history">
              {[...finished].reverse().map((s) => {
                const done = s.entries.reduce((t, e) => t + e.sets.filter((x) => x.done).length, 0)
                const total = s.entries.reduce((t, e) => t + e.sets.length, 0)
                const mins = s.minutes ?? (s.finishedAt ? Math.round((s.finishedAt - s.startedAt) / 60000) : 0)
                const vol = sessionVolume(s)
                return (
                  <li key={s.id}>
                    <span className="what">
                      <strong>{sessionName(s)}</strong>, {formatShort(s.date)}
                      <span className="small muted" style={{ display: 'block' }}>
                        {done} of {total} sets{vol ? `, ${vol.toLocaleString()} ${unit} total` : ''}, {mins} min
                      </span>
                    </span>
                    {confirmDelete === s.id ? (
                      <button className="btn danger" onClick={() => db.lifts.delete(s.id)}>Delete</button>
                    ) : (
                      <button className="iconbtn" aria-label={`Delete ${sessionName(s)} on ${formatShort(s.date)}`} onClick={() => setConfirmDelete(s.id)}>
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
  const name = sessionName(s)
  const done = s.entries.reduce((t, e) => t + e.sets.filter((x) => x.done).length, 0)
  const total = s.entries.reduce((t, e) => t + e.sets.length, 0)

  const save = (next: LiftSession) => {
    setS(next)
    db.lifts.put(next)
  }

  const setSet = (idx: number, i: number, patch: Partial<LiftSet>) =>
    save({
      ...s,
      entries: s.entries.map((e, k) => {
        if (k !== idx) return e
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

  const addSet = (idx: number) =>
    save({
      ...s,
      entries: s.entries.map((e, k) => {
        if (k !== idx) return e
        const prev = e.sets[e.sets.length - 1]
        return { ...e, sets: [...e.sets, { weight: prev?.weight, reps: prev?.reps, minutes: prev?.minutes, done: false }] }
      }),
    })

  const started = new Date(s.startedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const num = (v: string) => (v === '' ? undefined : +v)

  return (
    <>
      <h1 style={{ font: '800 56px/0.95 var(--display)' }}>{name}</h1>
      <p className="muted" style={{ marginTop: 'var(--s2)' }}>
        Started {s.date === today() ? '' : `${formatShort(s.date)}, `}
        {started}. {done} of {total} sets done.
      </p>

      {s.entries.map((e, idx) => {
        const ex = entryExercise(e)
        if (!ex) return null
        const kind = kindOf(ex)
        return (
          <section className="lift-ex" key={idx}>
            <div className="head">
              <h2>{ex.name}</h2>
              <span className="num">{scheme(ex)}</span>
            </div>
            <Advice ex={ex} finished={finished} unit={unit} />
            <div className={`sets${kind === 'weight' ? '' : ' one'}`}>
              <span className="colhead">Set</span>
              {kind === 'weight' && <span className="colhead">Weight ({unit})</span>}
              <span className="colhead">{kind === 'time' ? 'Minutes' : 'Reps'}</span>
              <span className="colhead" />
              {e.sets.map((x, i) => {
                const cls = x.done ? 'row-done' : undefined
                return (
                  <div style={{ display: 'contents' }} key={i}>
                    <span className="setn">{i + 1}</span>
                    {kind === 'weight' && (
                      <span className={cls}>
                        <input
                          className="input"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          aria-label={`${ex.name} set ${i + 1} weight in ${unit}`}
                          value={x.weight ?? ''}
                          placeholder="0"
                          onChange={(ev) => setSet(idx, i, { weight: num(ev.target.value) })}
                        />
                      </span>
                    )}
                    <span className={cls}>
                      {kind === 'time' ? (
                        <input
                          className="input"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          aria-label={`${ex.name} set ${i + 1} minutes`}
                          value={x.minutes ?? ''}
                          onChange={(ev) => setSet(idx, i, { minutes: num(ev.target.value) })}
                        />
                      ) : (
                        <input
                          className="input"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          aria-label={`${ex.name} set ${i + 1} reps`}
                          value={x.reps ?? ''}
                          onChange={(ev) => setSet(idx, i, { reps: num(ev.target.value) })}
                        />
                      )}
                    </span>
                    <button
                      className="setcheck"
                      aria-pressed={x.done}
                      aria-label={`${ex.name} set ${i + 1} done`}
                      onClick={() => setSet(idx, i, { done: !x.done })}
                    >
                      <Icon name="check" size={22} />
                    </button>
                  </div>
                )
              })}
            </div>
            <button className="btn ghost" style={{ marginTop: 'var(--s3)' }} onClick={() => addSet(idx)}>
              <Icon name="plus" size={18} /> Add a set
            </button>
          </section>
        )
      })}

      <section className="section stack">
        <button className="btn wide" onClick={() => setFinishing(true)}>
          Finish {name}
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

      <Sheet open={finishing} onClose={() => setFinishing(false)} title={`Finish ${name}`}>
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
  const name = sessionName(session)
  const canCount = !!data.active && inChallenge(data.active, session.date)
  const task = data.active?.tasks.find((t) => t.kind === 'workout')
  const [count, setCount] = useState(canCount)
  const [outdoor, setOutdoor] = useState(false)
  // Timed routines (like yoga) can be longer than the time the app was open, so take the larger.
  const [minutes, setMinutes] = useState(() => Math.max(1, Math.round((Date.now() - session.startedAt) / 60000), sessionMinutesLogged(session)))
  const min = task?.minMinutes

  const finish = async () => {
    const dayWorkoutId = count ? crypto.randomUUID() : undefined
    if (dayWorkoutId) {
      await updateDay(session.date, (d) => ({ ...d, workouts: [...d.workouts, { id: dayWorkoutId, minutes, type: name, outdoor }] }))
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
        {count && min && minutes < min ? <span className="small muted">Workouts need {min} minutes to count toward the challenge.</span> : null}
      </label>
      {canCount && <Toggle label={`Count it as a workout for ${data.active!.name}`} checked={count} onChange={setCount} />}
      {canCount && count && (task?.outdoorCount ?? 0) > 0 && <Toggle label="It was outdoors" checked={outdoor} onChange={setOutdoor} />}
      <button className="btn wide" disabled={!minutes} onClick={finish}>
        Save workout
      </button>
    </div>
  )
}

/* ---------- plan editor ---------- */

const blankExercise = (): LiftExercise => ({ id: '', name: '', kind: 'weight', sets: 3, reps: 12 })

function move<T>(xs: T[], i: number, d: -1 | 1): T[] {
  const j = i + d
  if (j < 0 || j >= xs.length) return xs
  const out = [...xs]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

function PlanEditor({ plan, finished, custom }: { plan: LiftWorkout[]; finished: LiftSession[]; custom: boolean }) {
  const toast = useToast()
  const [draft, setDraft] = useState<LiftWorkout[]>(() => structuredClone(plan))
  const [confirmReset, setConfirmReset] = useState(false)
  const known = knownExercises(plan, finished)
  const problem = planProblem(draft)
  const close = () => {
    location.assign('#lift')
  }

  const setW = (wi: number, patch: Partial<LiftWorkout>) => setDraft((d) => d.map((w, i) => (i === wi ? { ...w, ...patch } : w)))
  const setEx = (wi: number, ei: number, patch: Partial<LiftExercise>) =>
    setDraft((d) => d.map((w, i) => (i === wi ? { ...w, exercises: w.exercises.map((e, j) => (j === ei ? { ...e, ...patch } : e)) } : w)))

  // Typing the name of an exercise you've done before fills in its type and targets.
  const setName = (wi: number, ei: number, name: string) => {
    const cur = draft[wi].exercises[ei]
    const match = !cur.id && known.find((k) => k.name.toLowerCase() === name.trim().toLowerCase())
    setEx(wi, ei, match ? { name, kind: kindOf(match), sets: match.sets, reps: match.reps, minutes: match.minutes, note: match.note } : { name })
  }

  const setKind = (wi: number, ei: number, kind: ExerciseKind) =>
    setEx(wi, ei, kind === 'time' ? { kind, sets: 1, minutes: draft[wi].exercises[ei].minutes ?? 30 } : { kind })

  const save = async () => {
    await saveSettings({ liftPlan: assignIds(draft, known) })
    toast('Plan saved')
    close()
  }

  const nf = (label: string, value: number | undefined, on: (n: number) => void) => (
    <label className="field">
      <span>{label}</span>
      <input className="input" type="number" inputMode="numeric" min={0} value={value || ''} onChange={(e) => on(+e.target.value)} />
    </label>
  )

  return (
    <>
      <h1 style={{ font: '800 56px/0.95 var(--display)' }}>Your plan</h1>
      <p className="muted" style={{ marginTop: 'var(--s2)' }}>
        Routines rotate in this order. An exercise that appears in more than one routine shares its progress.
      </p>

      <datalist id="known-exercises">
        {known.map((k) => <option key={k.id} value={k.name} />)}
      </datalist>

      {draft.map((w, wi) => (
        <section className="section routine" key={wi}>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input className="input routine-name" aria-label="Routine name" placeholder="Routine name" value={w.name} onChange={(e) => setW(wi, { name: e.target.value })} />
            <button className="iconbtn" aria-label={`Move ${w.name} up`} disabled={wi === 0} onClick={() => setDraft((d) => move(d, wi, -1))}>
              <Icon name="up" size={20} />
            </button>
            <button className="iconbtn" aria-label={`Move ${w.name} down`} disabled={wi === draft.length - 1} onClick={() => setDraft((d) => move(d, wi, 1))}>
              <Icon name="down" size={20} />
            </button>
            <button className="iconbtn" aria-label={`Remove ${w.name}`} onClick={() => setDraft((d) => d.filter((_, i) => i !== wi))}>
              <Icon name="trash" size={20} />
            </button>
          </div>

          {w.exercises.map((e, ei) => {
            const kind = kindOf(e)
            return (
              <div className="pe-ex" key={ei}>
                <div className="row" style={{ flexWrap: 'nowrap' }}>
                  <input
                    className="input"
                    list="known-exercises"
                    aria-label="Exercise name"
                    placeholder="Exercise"
                    value={e.name}
                    onChange={(ev) => setName(wi, ei, ev.target.value)}
                  />
                  <button className="iconbtn" aria-label={`Move ${e.name} up`} disabled={ei === 0} onClick={() => setW(wi, { exercises: move(w.exercises, ei, -1) })}>
                    <Icon name="up" size={20} />
                  </button>
                  <button
                    className="iconbtn"
                    aria-label={`Move ${e.name} down`}
                    disabled={ei === w.exercises.length - 1}
                    onClick={() => setW(wi, { exercises: move(w.exercises, ei, 1) })}
                  >
                    <Icon name="down" size={20} />
                  </button>
                  <button className="iconbtn" aria-label={`Remove ${e.name}`} onClick={() => setW(wi, { exercises: w.exercises.filter((_, j) => j !== ei) })}>
                    <Icon name="trash" size={20} />
                  </button>
                </div>
                <div className="seg" role="group" aria-label={`${e.name || 'Exercise'} type`}>
                  {(Object.keys(KIND_LABEL) as ExerciseKind[]).map((k) => (
                    <button key={k} aria-pressed={kind === k} onClick={() => setKind(wi, ei, k)}>
                      {KIND_LABEL[k]}
                    </button>
                  ))}
                </div>
                <div className="grid2">
                  {nf('Sets', e.sets, (n) => setEx(wi, ei, { sets: n }))}
                  {kind === 'time' ? nf('Minutes', e.minutes, (n) => setEx(wi, ei, { minutes: n })) : nf('Reps', e.reps, (n) => setEx(wi, ei, { reps: n }))}
                </div>
                <input className="input" aria-label="Note" placeholder="Note (optional)" value={e.note ?? ''} onChange={(ev) => setEx(wi, ei, { note: ev.target.value })} />
              </div>
            )
          })}
          <button className="btn ghost" style={{ marginTop: 'var(--s3)' }} onClick={() => setW(wi, { exercises: [...w.exercises, blankExercise()] })}>
            <Icon name="plus" size={18} /> Add exercise
          </button>
        </section>
      ))}

      <div className="section stack">
        <button className="btn ghost wide" onClick={() => setDraft((d) => [...d, { id: '', name: `Routine ${d.length + 1}`, exercises: [blankExercise()] }])}>
          <Icon name="plus" size={20} /> Add routine
        </button>
        {problem && <p className="small" style={{ color: 'var(--miss)' }}>{problem}</p>}
        <button className="btn wide" disabled={!!problem} onClick={save}>
          Save plan
        </button>
        <button className="btn ghost wide" onClick={close}>
          Cancel
        </button>
        {custom &&
          (confirmReset ? (
            <button
              className="btn danger wide"
              onClick={async () => {
                await saveSettings({ liftPlan: undefined })
                toast('Back to the starter plan')
                close()
              }}
            >
              Replace your plan with the starter plan. Your history is kept.
            </button>
          ) : (
            <button className="btn ghost wide" onClick={() => setConfirmReset(true)}>
              Go back to the starter plan
            </button>
          ))}
      </div>
    </>
  )
}
