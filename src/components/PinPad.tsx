import { useEffect, useState } from 'react'
import { Icon } from './ui'

/** Four dots and a phone-style keypad. Calls onDone with all four digits; `error` shakes and clears it. */
export function PinPad({ title, hint, error, disabled, onDone }: { title: string; hint?: string; error?: number; disabled?: boolean; onDone: (pin: string) => void }) {
  const [pin, setPin] = useState('')
  const [shake, setShake] = useState(false)

  // A new error (the parent bumps the number) clears the dots.
  useEffect(() => {
    if (!error) return
    setPin('')
    setShake(true)
    const t = setTimeout(() => setShake(false), 400)
    return () => clearTimeout(t)
  }, [error])

  const press = (d: string) => {
    if (disabled || pin.length >= 4) return
    const next = pin + d
    setPin(next)
    if (next.length === 4) setTimeout(() => onDone(next), 120)
  }

  // A hardware keyboard works too (on a Mac).
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1))
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  })

  return (
    <div className="pinpad">
      <h2>{title}</h2>
      <p className="small muted" style={{ minHeight: '1.45em' }}>{hint}</p>
      <div className={`pin-dots${shake ? ' shake' : ''}`} aria-label={`${pin.length} of 4 digits entered`} role="status">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={i < pin.length ? 'on' : ''} />
        ))}
      </div>
      <div className="keys">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} disabled={disabled} onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <span />
        <button disabled={disabled} onClick={() => press('0')}>
          0
        </button>
        <button aria-label="Delete" disabled={disabled || !pin} onClick={() => setPin((p) => p.slice(0, -1))}>
          <Icon name="left" />
        </button>
      </div>
    </div>
  )
}
