import { useState } from 'react'
import { Icon, Toggle } from '../components/ui'
import { today } from '../lib/dates'
import { ML_PER_OZ, PRESETS, newTask, presetFor } from '../lib/presets'
import type { Challenge, TaskDef, TaskKind, Tier } from '../lib/types'

const KIND_NAMES: Record<TaskKind, string> = {
  workout: 'Workout',
  water: 'Water',
  reading: 'Reading',
  check: 'Yes/no habit',
  photo: 'Progress photo',
  steps: 'Steps',
}

/** Create a new challenge (no `existing`) or edit the rules of the current one. */
export function Setup({
  existing,
  units,
  onSave,
  onCancel,
}: {
  existing?: Challenge
  units: 'oz' | 'ml'
  onSave: (c: Challenge) => void
  onCancel?: () => void
}) {
  const [tier, setTier] = useState<Tier>(existing?.tier ?? 'hard')
  const [name, setName] = useState(existing?.name ?? presetFor('hard').name)
  const [startDate, setStartDate] = useState(existing?.startDate ?? today())
  const [length, setLength] = useState(existing?.length ?? 75)
  const [resetOnMiss, setReset] = useState(existing?.resetOnMiss ?? true)
  const [tasks, setTasks] = useState<TaskDef[]>(existing?.tasks ?? presetFor('hard').tasks)
  const [addKind, setAddKind] = useState<TaskKind>('check')

  const choose = (t: Tier) => {
    const p = presetFor(t)
    setTier(t)
    setName(p.name)
    setReset(p.resetOnMiss)
    setTasks(p.tasks.map((x) => ({ ...x })))
  }
  const patch = (id: string, p: Partial<TaskDef>) => setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, ...p } : t)))

  const save = () =>
    onSave({
      ...(existing ?? { id: crypto.randomUUID(), status: 'active', attempt: 1, createdAt: Date.now() }),
      tier,
      name: name.trim() || presetFor(tier).name,
      startDate,
      length: Math.max(1, Math.min(365, length)),
      resetOnMiss,
      tasks,
    } as Challenge)

  return (
    <>
      <h1 style={{ font: '800 56px/0.95 var(--display)' }}>{existing ? 'Edit rules' : 'Pick your 75'}</h1>
      {!existing && (
        <p className="muted" style={{ marginTop: 'var(--s2)' }}>
          Versions of these rules vary. Start from a preset, then change anything below.
        </p>
      )}

      {!existing && (
        <fieldset className="tiers section" style={{ border: 0, padding: 0, marginInline: 0 }}>
          <legend className="sr-only">Challenge</legend>
          {[...PRESETS.map((p) => p.tier), 'custom' as const].map((t) => {
            const p = presetFor(t)
            return (
              <label key={t}>
                <input type="radio" name="tier" checked={tier === t} onChange={() => choose(t)} />
                <span>
                  <span className="name">{p.name}</span>
                  <span className="muted" style={{ display: 'block', marginTop: 'var(--s1)' }}>{p.summary}</span>
                </span>
              </label>
            )
          })}
        </fieldset>
      )}

      <section className="section stack">
        <label className="field">
          <span>Name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="grid2">
          <label className="field">
            <span>Day 1</span>
            <input className="input" type="date" value={startDate} onChange={(e) => e.target.value && setStartDate(e.target.value)} />
          </label>
          <label className="field">
            <span>Length in days</span>
            <input className="input" type="number" inputMode="numeric" min={1} max={365} value={length} onChange={(e) => setLength(+e.target.value)} />
          </label>
        </div>
        <Toggle label="Restart at Day 1 after a missed day" checked={resetOnMiss} onChange={setReset} />
      </section>

      <section className="section">
        <h2>Daily tasks</h2>
        <div style={{ borderTop: '1px solid var(--line)' }}>
          {tasks.map((t) => (
            <TaskEditor key={t.id} task={t} units={units} onChange={(p) => patch(t.id, p)} onRemove={() => setTasks((ts) => ts.filter((x) => x.id !== t.id))} />
          ))}
        </div>
        <div className="row" style={{ marginTop: 'var(--s4)' }}>
          <select className="input" style={{ width: 'auto', flex: 1 }} value={addKind} onChange={(e) => setAddKind(e.target.value as TaskKind)} aria-label="Task type">
            {(Object.keys(KIND_NAMES) as TaskKind[]).map((k) => (
              <option key={k} value={k}>{KIND_NAMES[k]}</option>
            ))}
          </select>
          <button className="btn ghost" onClick={() => setTasks((ts) => [...ts, newTask(addKind)])}>
            <Icon name="plus" size={20} /> Add task
          </button>
        </div>
      </section>

      <div className="section stack">
        <button className="btn wide" disabled={!tasks.length} onClick={save}>
          {existing ? 'Save rules' : 'Start challenge'}
        </button>
        {onCancel && (
          <button className="btn ghost wide" onClick={onCancel}>Cancel</button>
        )}
      </div>
    </>
  )
}

function TaskEditor({ task, units, onChange, onRemove }: { task: TaskDef; units: 'oz' | 'ml'; onChange: (p: Partial<TaskDef>) => void; onRemove: () => void }) {
  const num = (label: string, value: number | undefined, set: (n: number) => void, step = 1) => (
    <label className="field">
      <span>{label}</span>
      <input className="input" type="number" inputMode="decimal" min={0} step={step} value={value ?? 0} onChange={(e) => set(+e.target.value)} />
    </label>
  )
  const toDisplay = (ml = 0) => (units === 'oz' ? Math.round(ml / ML_PER_OZ) : ml)
  const fromDisplay = (v: number) => Math.round(units === 'oz' ? v * ML_PER_OZ : v)

  return (
    <div className="editor-task">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="muted small">{KIND_NAMES[task.kind]}</span>
        <button className="iconbtn" aria-label={`Remove ${task.label}`} onClick={onRemove}>
          <Icon name="trash" size={20} />
        </button>
      </div>
      <input className="input" aria-label="Task name" value={task.label} onChange={(e) => onChange({ label: e.target.value })} />
      <input className="input" aria-label="Note" placeholder="Note (optional)" value={task.note ?? ''} onChange={(e) => onChange({ note: e.target.value || undefined })} />
      {task.kind === 'workout' && (
        <div className="grid2">
          {num('Workouts per day', task.count, (n) => onChange({ count: Math.max(1, n) }))}
          {num('Minimum minutes', task.minMinutes, (n) => onChange({ minMinutes: n }))}
          {num('Must be outdoors', task.outdoorCount, (n) => onChange({ outdoorCount: n }))}
          {num('Recovery days a week', task.recoveryPerWeek, (n) => onChange({ recoveryPerWeek: Math.min(7, n) }))}
        </div>
      )}
      {task.kind === 'water' && num(`Daily target (${units})`, toDisplay(task.target), (n) => onChange({ target: fromDisplay(n) }))}
      {task.kind === 'reading' && num('Pages per day', task.target, (n) => onChange({ target: n }))}
      {task.kind === 'steps' && num('Steps per day', task.target, (n) => onChange({ target: n }), 500)}
    </div>
  )
}
