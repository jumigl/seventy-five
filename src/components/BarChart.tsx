import { useState } from 'react'

export interface BarDatum {
  n: number
  value: number
}

/**
 * Single-series bar chart, one bar per challenge day. Bars that meet the target are drawn in the
 * accent, the rest in muted grey, so "hit" is readable without the target line too. Tap or hover a bar to
 * read its exact value.
 */
export function BarChart({
  data,
  length,
  target,
  format,
  label,
}: {
  data: BarDatum[]
  length: number
  target?: number
  format: (v: number) => string
  label: string
}) {
  const [active, setActive] = useState<number | null>(null)
  const W = 340
  const H = 140
  const top = 8
  const bottom = 18
  const plotH = H - top - bottom
  const max = Math.max(target ?? 0, ...data.map((d) => d.value), 1) * 1.08
  const slot = W / length
  const gap = slot > 6 ? 2 : 1
  const bw = Math.max(1, slot - gap)
  const y = (v: number) => top + plotH - (v / max) * plotH
  const cur = active != null ? data.find((d) => d.n === active) : data[data.length - 1]

  const pick = (clientX: number, el: SVGSVGElement) => {
    const r = el.getBoundingClientRect()
    const n = Math.floor(((clientX - r.left) / r.width) * length) + 1
    setActive(Math.max(1, Math.min(data.length, n)))
  }

  return (
    <figure style={{ margin: 0 }}>
      <div className="readout" aria-live="polite">
        {cur ? `Day ${cur.n}: ${format(cur.value)}` : ' '}
      </div>
      <svg
        className="chart"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={label}
        onPointerDown={(e) => pick(e.clientX, e.currentTarget)}
        onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons) && pick(e.clientX, e.currentTarget)}
        onPointerLeave={() => setActive(null)}
      >
        <line className="grid" x1="0" x2={W} y1={y(0)} y2={y(0)} />
        {data.map((d) => {
          const h = Math.max(0, y(0) - y(d.value))
          const x = (d.n - 1) * slot + gap / 2
          const r = Math.min(4, bw / 2, h)
          const hit = target != null && d.value >= target
          // Rounded top corners only; the bar stays square on the baseline.
          const path = h > 0 ? `M${x},${y(0)} V${y(d.value) + r} Q${x},${y(d.value)} ${x + r},${y(d.value)} H${x + bw - r} Q${x + bw},${y(d.value)} ${x + bw},${y(d.value) + r} V${y(0)} Z` : ''
          return path ? <path key={d.n} className={`mark${hit ? ' hit' : ''}`} d={path} opacity={active == null || active === d.n ? 1 : 0.45} /> : null
        })}
        {target != null && <line className="target" x1="0" x2={W} y1={y(target)} y2={y(target)} />}
        {active != null && <line className="hl" x1={(active - 0.5) * slot} x2={(active - 0.5) * slot} y1={top} y2={y(0)} strokeWidth="1" />}
        {[1, Math.ceil(length / 2), length].map((n) => (
          <text key={n} className="axis" x={Math.min(W - 2, Math.max(2, (n - 0.5) * slot))} y={H - 4} textAnchor={n === 1 ? 'start' : n === length ? 'end' : 'middle'}>
            Day {n}
          </text>
        ))}
      </svg>
    </figure>
  )
}
