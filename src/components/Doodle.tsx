import { useRef, useState } from 'react'
import { DOODLE_COLORS, DOODLE_MAX_POINTS, decodeDoodle, type Stroke } from '../lib/share'

const SIZE = 256

function Strokes({ strokes }: { strokes: Stroke[] }) {
  return (
    <>
      {strokes.map((s, i) =>
        s.points.length === 1 ? (
          <circle key={i} cx={s.points[0][0]} cy={s.points[0][1]} r={2.5} fill={DOODLE_COLORS[s.color]} />
        ) : (
          <polyline
            key={i}
            points={s.points.map((p) => p.join(',')).join(' ')}
            fill="none"
            stroke={DOODLE_COLORS[s.color]}
            strokeWidth={5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ),
      )}
    </>
  )
}

/** Read-only doodle from a shared link. */
export function DoodleView({ code, label }: { code: string; label: string }) {
  const strokes = decodeDoodle(code)
  return (
    <svg className="doodle" viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={label}>
      <Strokes strokes={strokes} />
    </svg>
  )
}

/** Finger-drawing pad. Points are kept on a 256×256 grid so they fit in a link. */
export function DoodlePad({ strokes, onChange }: { strokes: Stroke[]; onChange: (s: Stroke[]) => void }) {
  const [color, setColor] = useState(0)
  const drawing = useRef(false)
  const used = strokes.reduce((t, s) => t + s.points.length, 0)
  const full = used >= DOODLE_MAX_POINTS

  const at = (e: React.PointerEvent<SVGSVGElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * SIZE, ((e.clientY - r.top) / r.height) * SIZE]
  }

  return (
    <div className="stack">
      <svg
        className="doodle pad"
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="img"
        aria-label="Drawing pad"
        onPointerDown={(e) => {
          if (full) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drawing.current = true
          onChange([...strokes, { color, points: [at(e)] }])
        }}
        onPointerMove={(e) => {
          if (!drawing.current || full) return
          const p = at(e)
          const last = strokes[strokes.length - 1]
          const prev = last.points[last.points.length - 1]
          // Skip tiny moves; they add size to the link without changing the drawing.
          if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) < 2.5) return
          onChange([...strokes.slice(0, -1), { ...last, points: [...last.points, p] }])
        }}
        onPointerUp={() => (drawing.current = false)}
        onPointerCancel={() => (drawing.current = false)}
      >
        <Strokes strokes={strokes} />
      </svg>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row" role="group" aria-label="Pen color">
          {DOODLE_COLORS.map((c, i) => (
            <button key={c} className="swatch" style={{ background: c }} aria-pressed={color === i} aria-label={`Color ${i + 1}`} onClick={() => setColor(i)} />
          ))}
        </div>
        <div className="row">
          <button className="btn ghost" disabled={!strokes.length} onClick={() => onChange(strokes.slice(0, -1))}>
            Undo
          </button>
          <button className="btn ghost" disabled={!strokes.length} onClick={() => onChange([])}>
            Clear
          </button>
        </div>
      </div>
      {full && <p className="small muted">The doodle is full. Undo a stroke to keep drawing.</p>}
    </div>
  )
}
