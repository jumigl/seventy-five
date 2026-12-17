import { useEffect, useRef, useState } from 'react'
import { celebration, type Celebration } from '../lib/logic'

const PIECES = { day: 18, milestone: 50, finish: 90 }
const EMOJI = { day: ['✨', '🎉', '⭐'], milestone: ['🎉', '✨', '⭐', '💪', '🔥', '❤️'], finish: ['🎉', '🏆', '✨', '⭐', '💪', '🔥', '❤️', '🥳'] }
/** How long it stays up. The finish stays until tapped. */
const STAY = { day: 2400, milestone: 5000, finish: 0 }

/** Dates already celebrated this session, so unchecking and rechecking doesn't throw a second party. */
const seen = new Set<string>()

/**
 * Watches the day being viewed and throws confetti the moment its last task is checked off.
 * Opening a day that's already complete doesn't count, only the change from not done to done.
 */
export function Celebrate({ date, n, length, complete, streak }: { date: string; n: number; length: number; complete: boolean; streak?: number }) {
  const prev = useRef({ date, complete })
  const [show, setShow] = useState<(Celebration & { key: number; streak?: number }) | null>(null)

  useEffect(() => {
    const was = prev.current
    prev.current = { date, complete }
    if (was.date !== date || was.complete || !complete || seen.has(date)) return
    seen.add(date)
    setShow({ ...celebration(n, length), key: Date.now(), streak })
  }, [date, complete, n, length, streak])

  useEffect(() => {
    if (!show || !STAY[show.size]) return
    const t = setTimeout(() => setShow(null), STAY[show.size])
    return () => clearTimeout(t)
  }, [show])

  if (!show) return null
  return <Party key={show.key} c={show} streak={show.streak} onClose={() => setShow(null)} />
}

function Party({ c, streak, onClose }: { c: Celebration; streak?: number; onClose: () => void }) {
  const [pieces] = useState(() =>
    Array.from({ length: PIECES[c.size] }, (_, i) => ({
      e: EMOJI[c.size][i % EMOJI[c.size].length],
      left: Math.random() * 100,
      delay: Math.random() * (c.size === 'day' ? 0.4 : 1.2),
      dur: 1.6 + Math.random() * (c.size === 'day' ? 0.8 : 1.6),
      size: c.size === 'day' ? 20 : 22 + Math.random() * 14,
    })),
  )
  const big = c.size !== 'day'
  return (
    <div className={`party ${c.size}`} onClick={onClose} role="status">
      <div className="confetti" aria-hidden="true">
        {pieces.map((p, i) => (
          <span key={i} style={{ left: `${p.left}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, fontSize: p.size }}>
            {p.e}
          </span>
        ))}
      </div>
      <div className="party-card">
        <div className="party-emoji" aria-hidden="true">{c.emoji}</div>
        <p className="party-title">{c.title}</p>
        {streak && streak > 1 && <p className="party-sub">🔥 {streak}-day streak</p>}
        {big && <p className="party-tap">Tap to close</p>}
      </div>
    </div>
  )
}
