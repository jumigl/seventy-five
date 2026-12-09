import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { DoodleView } from '../components/Doodle'
import { Icon, useToast } from '../components/ui'
import type { AppData } from '../data'
import { db } from '../lib/db'
import { syncLetters } from '../sync'

/** Every saved note, doodle and high-five, from both of you, newest first. */
export function Letters({ data }: { data: AppData }) {
  const toast = useToast()
  const letters = useLiveQuery(() => db.letters.toArray(), [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const connected = !!(data.settings.notesRepo && data.settings.githubToken)

  const sync = async (quiet = false) => {
    setBusy(true)
    setError(undefined)
    try {
      const r = await syncLetters()
      if (!quiet) toast(r.pulled || r.uploaded ? `${r.pulled} new, ${r.uploaded} uploaded` : 'Up to date')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (connected) void sync(true)
    // Pull once when the page opens.
  }, [connected]) // eslint-disable-line react-hooks/exhaustive-deps

  const sorted = [...(letters ?? [])].sort((a, b) => b.msg.at - a.msg.at)
  const me = data.settings.myName

  return (
    <>
      <a className="iconbtn" href="#settings" aria-label="Back to Settings" style={{ marginLeft: -12 }}>
        <Icon name="left" />
      </a>
      <h1 style={{ font: '800 56px/0.95 var(--display)' }}>Notes and doodles</h1>
      {connected ? (
        <div className="row" style={{ marginTop: 'var(--s3)', justifyContent: 'space-between' }}>
          <span className="small muted">Saved in {data.settings.notesRepo}</span>
          <button className="btn ghost" disabled={busy} onClick={() => sync()}>
            {busy ? 'Syncing…' : 'Sync now'}
          </button>
        </div>
      ) : (
        <p className="muted" style={{ marginTop: 'var(--s3)' }}>
          Connect a GitHub repository under Settings, Saving notes and doodles, to keep and pull them here.
        </p>
      )}
      {error && <p className="small" style={{ color: 'var(--miss)', marginTop: 'var(--s2)' }}>{error}</p>}

      <section className="section">
        {letters && !sorted.length && <p className="muted">Nothing saved yet. Notes and doodles you send from Share my day will show up here.</p>}
        {sorted.map(({ path, msg, synced }) => {
          const when = new Date(msg.at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
          const from = msg.from ?? 'Someone'
          return (
            <article className="letter" key={path}>
              <p className="small muted">
                <strong style={{ color: msg.from === me ? 'var(--ink-2)' : 'var(--lane)' }}>{from}</strong>
                {msg.to ? ` to ${msg.to}` : ''}, {when}, Day {msg.day}
                {!synced && ', waiting to upload'}
              </p>
              {msg.t === 'five' && <p>🙌 High-five for Day {msg.day}</p>}
              {msg.note && <blockquote className="msg-note">{msg.note}</blockquote>}
              {msg.t === 'day' && msg.doodle && <DoodleView code={msg.doodle} label={`Doodle from ${from}`} />}
            </article>
          )
        })}
      </section>
    </>
  )
}
