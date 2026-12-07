import { useState } from 'react'

export interface LineDatum {
  label: string
  value: number
  detail: string
}

/** Single-series line over sessions (evenly spaced). Tap or hover to read a point. */
export function LineChart({ data, label, format }: { data: LineDatum[]; label: string; format: (v: number) => string }) {
  const [active, setActive] = useState<number | null>(null)
  const W = 340
  const H = 150
  const padL = 4
  const padR = 8
  const top = 14
  const bottom = 18
  const lo = Math.min(...data.map((d) => d.value))
  const hi = Math.max(...data.map((d) => d.value))
  const span = hi - lo || Math.max(hi * 0.2, 1)
  const min = lo - span * 0.25
  const max = hi + span * 0.15
  const x = (i: number) => padL + (data.length === 1 ? (W - padL - padR) / 2 : (i / (data.length - 1)) * (W - padL - padR))
  const y = (v: number) => top + (1 - (v - min) / (max - min)) * (H - top - bottom)
  const cur = data[active ?? data.length - 1]

  const pick = (clientX: number, el: SVGSVGElement) => {
    const r = el.getBoundingClientRect()
    const px = ((clientX - r.left) / r.width) * W
    let best = 0
    data.forEach((_, i) => {
      if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i
    })
    setActive(best)
  }

  return (
    <figure style={{ margin: 0 }}>
      <div className="readout" aria-live="polite">
        {cur ? `${cur.label}: ${cur.detail}` : ' '}
      </div>
      <svg
        className="chart"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${label}. ${data.map((d) => `${d.label} ${format(d.value)}`).join(', ')}`}
        onPointerDown={(e) => pick(e.clientX, e.currentTarget)}
        onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons) && pick(e.clientX, e.currentTarget)}
        onPointerLeave={() => setActive(null)}
      >
        {/* Lifts usually climb left to right, so the top value sits on the left and the bottom one on the right, clear of the line. */}
        {[lo, hi].filter((v, i, a) => a.indexOf(v) === i).map((v) => (
          <g key={v}>
            <line className="grid" x1={0} x2={W} y1={y(v)} y2={y(v)} />
            <text className="axis" x={v === hi && hi !== lo ? 2 : W - 2} y={y(v) - 5} textAnchor={v === hi && hi !== lo ? 'start' : 'end'}>{format(v)}</text>
          </g>
        ))}
        {data.length > 1 && <polyline className="line" points={data.map((d, i) => `${x(i)},${y(d.value)}`).join(' ')} strokeLinejoin="round" />}
        {active != null && <line className="hl" x1={x(active)} x2={x(active)} y1={top} y2={H - bottom} strokeWidth="1" />}
        {data.map((d, i) => (
          <circle key={i} className="dot" cx={x(i)} cy={y(d.value)} r={active === i || (active == null && i === data.length - 1) ? 5.5 : 4} />
        ))}
        <text className="axis" x={padL} y={H - 4} textAnchor="start">{data[0]?.label}</text>
        {data.length > 1 && <text className="axis" x={W - padR} y={H - 4} textAnchor="end">{data[data.length - 1].label}</text>}
      </svg>
    </figure>
  )
}
