import { BarChart } from '../components/BarChart'
import type { AppData } from '../data'
import { formatShort } from '../lib/dates'
import { challengeProgress, challengeStats, fmtVolume, type Ctx } from '../lib/logic'

export function ProgressView({ data }: { data: AppData }) {
  const { ctx, todayKey, settings } = data
  if (!ctx) return null
  const c = ctx.challenge
  const p = challengeProgress(ctx, todayKey)
  const s = challengeStats(ctx, todayKey)
  const units = settings.units
  const water = c.tasks.find((t) => t.kind === 'water')
  const workout = c.tasks.find((t) => t.kind === 'workout')
  const reading = c.tasks.find((t) => t.kind === 'reading')
  const steps = c.tasks.find((t) => t.kind === 'steps')
  const hasSteps = s.series.some((d) => d.steps != null)
  const pct = s.countedDays ? Math.round((p.completed / s.countedDays) * 100) : 0
  const past = data.challenges.filter((x) => x.id !== c.id).reverse()

  return (
    <>
      <h1 style={{ font: '800 56px/0.95 var(--display)' }}>{c.name}</h1>
      <p className="muted" style={{ marginTop: 'var(--s2)' }}>
        Started {formatShort(c.startDate)}. {pct}% of days complete so far.
      </p>

      <div className="kpis section">
        <div>
          <div className="v num">{p.completed}</div>
          <div className="k">days complete</div>
        </div>
        <div>
          <div className="v num">{p.streak}</div>
          <div className="k">current streak</div>
        </div>
        <div>
          <div className="v num">{p.longest}</div>
          <div className="k">longest streak</div>
        </div>
      </div>

      <section className="section">
        <h2>How often you hit each task</h2>
        <div className="stack">
          {s.taskRates.map(({ task, rate, hits }) => (
            <div className="rate" key={task.id}>
              <span>{task.label}</span>
              <span className="muted small num" style={{ fontSize: 17 }}>
                {hits}/{s.countedDays}
              </span>
              <div className="track" role="img" aria-label={`${Math.round(rate * 100)} percent`}>
                <div style={{ width: `${rate * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="section">
        <h2>Totals</h2>
        <div className="totals">
          <Total v={fmtVolume(s.totalWaterMl, units)} k="water" />
          <Total v={s.totalPages.toLocaleString()} k="pages read" />
          <Total v={`${Math.floor(s.workoutMinutes / 60)} hr ${s.workoutMinutes % 60} min`} k={`across ${s.workoutCount} workouts`} />
          <Total v={String(s.outdoorCount)} k="outdoor workouts" />
          {s.avgSteps != null && <Total v={s.avgSteps.toLocaleString()} k="average daily steps" />}
          {s.books.length > 0 && <Total v={String(s.books.length)} k={s.books.length === 1 ? 'book' : 'books'} />}
        </div>
        {s.books.length > 0 && <p className="small muted" style={{ marginTop: 'var(--s3)' }}>{s.books.join(', ')}</p>}
      </section>

      {water && (
        <Chart title="Water per day">
          <BarChart
            label="Water per day"
            length={c.length}
            target={water.target}
            data={s.series.map((d) => ({ n: d.n, value: d.waterMl }))}
            format={(v) => fmtVolume(v, units)}
          />
        </Chart>
      )}
      {workout && (
        <Chart title="Workout minutes per day">
          <BarChart
            label="Workout minutes per day"
            length={c.length}
            target={(workout.minMinutes ?? 0) * (workout.count ?? 1) || undefined}
            data={s.series.map((d) => ({ n: d.n, value: d.workoutMinutes }))}
            format={(v) => `${v} min`}
          />
        </Chart>
      )}
      {reading && (
        <Chart title="Pages per day">
          <BarChart
            label="Pages per day"
            length={c.length}
            target={reading.target}
            data={s.series.map((d) => ({ n: d.n, value: d.pages }))}
            format={(v) => `${v} pages`}
          />
        </Chart>
      )}
      {(steps || hasSteps) && (
        <Chart title="Steps per day">
          <BarChart
            label="Steps per day"
            length={c.length}
            target={steps?.target}
            data={s.series.map((d) => ({ n: d.n, value: d.steps ?? 0 }))}
            format={(v) => `${v.toLocaleString()} steps`}
          />
        </Chart>
      )}

      {past.length > 0 && (
        <section className="section">
          <h2>Earlier attempts</h2>
          <div className="stack">
            {past.map((x) => {
              const xp = challengeProgress({ ...ctx, challenge: x } satisfies Ctx, x.endedOn ?? todayKey)
              return (
                <p key={x.id}>
                  <strong>{x.name}</strong>
                  {x.attempt > 1 && `, attempt ${x.attempt}`}
                  <span className="muted">
                    {' '}
                    from {formatShort(x.startDate)}: {xp.completed} days complete,{' '}
                    {x.status === 'completed' ? 'finished' : x.status === 'failed' ? `reset after a missed day` : 'ended'}.
                  </span>
                </p>
              )
            })}
          </div>
        </section>
      )}
    </>
  )
}

function Total({ v, k }: { v: string; k: string }) {
  return (
    <div>
      <div className="v num">{v}</div>
      <div className="k">{k}</div>
    </div>
  )
}

function Chart({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="section">
      <h2 style={{ marginBottom: 0 }}>{title}</h2>
      {children}
    </section>
  )
}
