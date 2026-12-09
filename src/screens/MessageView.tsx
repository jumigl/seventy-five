import { useEffect, useState } from 'react'
import { DoodleView } from '../components/Doodle'
import { useToast } from '../components/ui'
import { decodeMessage, encodeMessage, messageUrl, type DayMessage, type FiveMessage, type Message } from '../lib/share'
import { keepLetter } from '../sync'
import { sendLink } from './ShareSheet'

/** What you see when you tap a link someone shared. Works in Safari too: nothing here needs saved data. */
export function MessageView({ code, onClose }: { code: string; onClose: () => void }) {
  const [msg, setMsg] = useState<Message>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    decodeMessage(code).then(setMsg, (e: Error) => setError(e.message))
  }, [code])

  if (error)
    return (
      <div className="stack">
        <h1 className="msg-title">Hmm.</h1>
        <p>{error}</p>
        <button className="btn" onClick={onClose}>Open my 75</button>
      </div>
    )
  if (!msg) return null
  return msg.t === 'day' ? <DayView m={msg} onClose={onClose} /> : <FiveView m={msg} onClose={onClose} />
}

const CELL: Record<string, string> = { d: 'done', m: 'missed', e: 'excused', t: 'today' }

function DayView({ m, onClose }: { m: DayMessage; onClose: () => void }) {
  const toast = useToast()
  const [reply, setReply] = useState('')
  const [sent, setSent] = useState(false)
  const who = m.from ?? 'Your partner'

  const highFive = async () => {
    const five: FiveMessage = { t: 'five', from: m.to, to: m.from, at: Date.now(), day: m.day, note: reply.trim() || undefined }
    const ok = await sendLink(`🙌 High-five for Day ${m.day}! Tap to see it:`, messageUrl(await encodeMessage(five)), toast)
    if (ok) {
      setSent(true)
      // Saved only where the notes repo is set up (the Home Screen app, not Safari).
      void keepLetter(five)
    }
  }

  return (
    <div className="msg">
      <p className="muted">{m.from ? `From ${m.from}` : 'Shared with you'}</p>
      <h1 className="msg-title">
        Day {m.day} <span className="of">of {m.len}</span>
      </h1>
      <p className="msg-stats">
        {m.streak > 0 && <>🔥 {m.streak}-day streak. </>}
        {m.done} of {m.total} done today.
        {m.book && (
          <>
            <br />📖 {m.book}
            {m.pages ? `, ${m.pages} ${m.pages === 1 ? 'page' : 'pages'} today` : ''}
          </>
        )}
      </p>

      <div className="mini-punch" role="img" aria-label={`${who}'s days so far`}>
        {Array.from({ length: m.len }, (_, i) => (
          <span key={i} className={CELL[m.grid[i]] ?? ''} />
        ))}
      </div>

      {m.note && <blockquote className="msg-note">{m.note}</blockquote>}
      {m.doodle && <DoodleView code={m.doodle} label={`A doodle from ${who}`} />}

      <section className="section stack">
        {sent ? (
          <p className="up">High-five sent 🙌</p>
        ) : (
          <>
            <input className="input" value={reply} maxLength={200} onChange={(e) => setReply(e.target.value)} placeholder="Add a message (optional)" aria-label="Message with your high-five" />
            <button className="btn wide hi5" onClick={highFive}>
              🙌 Send {who === 'Your partner' ? 'a' : who} a high-five
            </button>
          </>
        )}
        <button className="btn ghost wide" onClick={onClose}>
          Open my 75
        </button>
      </section>
    </div>
  )
}

const CONFETTI = ['🎉', '✨', '🙌', '❤️', '💪', '⭐']

function FiveView({ m, onClose }: { m: FiveMessage; onClose: () => void }) {
  const [pieces] = useState(() =>
    Array.from({ length: 28 }, (_, i) => ({ e: CONFETTI[i % CONFETTI.length], left: Math.random() * 100, delay: Math.random() * 0.8, dur: 1.8 + Math.random() * 1.4 })),
  )
  return (
    <div className="msg five">
      <div className="confetti" aria-hidden="true">
        {pieces.map((p, i) => (
          <span key={i} style={{ left: `${p.left}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s` }}>
            {p.e}
          </span>
        ))}
      </div>
      <div className="hand" aria-hidden="true">🙌</div>
      <h1 className="msg-title" style={{ fontSize: 44 }}>
        {m.from ?? 'Your partner'} high-fived your Day {m.day}
      </h1>
      {m.note && <blockquote className="msg-note">{m.note}</blockquote>}
      <button className="btn wide section" onClick={onClose}>
        Open my 75
      </button>
    </div>
  )
}
