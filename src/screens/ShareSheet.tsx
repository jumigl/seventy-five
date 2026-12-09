import { useState } from 'react'
import { DoodlePad } from '../components/Doodle'
import { Sheet, useToast } from '../components/ui'
import type { AppData } from '../data'
import { saveSettings } from '../lib/db'
import { shareText } from '../lib/logic'
import { dayMessage, encodeDoodle, encodeMessage, messageUrl, type Stroke } from '../lib/share'
import { keepLetter } from '../sync'

/**
 * Send text with the link inside it through the iPhone share sheet (or copy it). Passing the link as the
 * text, not as `url`, keeps it to one iMessage bubble instead of a text plus a separate link preview.
 */
export async function sendLink(text: string, url: string, toast: (m: string) => void): Promise<boolean> {
  const body = `${text}\n${url}`
  try {
    if (navigator.share) await navigator.share({ text: body })
    else {
      await navigator.clipboard.writeText(body)
      toast('Copied. Paste it into a message.')
    }
    return true
  } catch (e) {
    if ((e as Error).name !== 'AbortError') toast("Couldn't share. Try again.")
    return false
  }
}

export function ShareSheet({ open, onClose, data }: { open: boolean; onClose: () => void; data: AppData }) {
  const toast = useToast()
  const { settings, ctx, todayKey } = data
  const [note, setNote] = useState('')
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [drawing, setDrawing] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!ctx) return null
  const text = shareText(ctx, todayKey)
  const extras = [note.trim() && 'note', strokes.length && 'doodle'].filter(Boolean)
  const teaser = extras.length ? `✉️ Tap for my ${extras.join(' and ')}:` : '🙌 Tap to send a high-five:'

  const send = async () => {
    setBusy(true)
    const msg = dayMessage(ctx, todayKey, {
      from: settings.myName,
      to: settings.partnerName,
      note: note.trim() || undefined,
      doodle: strokes.length ? encodeDoodle(strokes) : undefined,
    })
    const code = await encodeMessage(msg)
    setBusy(false)
    if (await sendLink(`${text}\n${teaser}`, messageUrl(code), toast)) {
      // Only notes and doodles are worth keeping; a bare day update isn't.
      if (msg.note || msg.doodle) void keepLetter(msg)
      setNote('')
      setStrokes([])
      setDrawing(false)
      onClose()
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Share my day">
      <div className="stack">
        <pre className="share-preview">{`${text}\n${teaser}\n`}<span className="muted">(link)</span></pre>
        {(!settings.myName || !settings.partnerName) && (
          <div className="grid2">
            <label className="field">
              <span>Your name</span>
              <input className="input" defaultValue={settings.myName ?? ''} onBlur={(e) => saveSettings({ myName: e.target.value.trim() || undefined })} />
            </label>
            <label className="field">
              <span>Sending to</span>
              <input className="input" defaultValue={settings.partnerName ?? ''} onBlur={(e) => saveSettings({ partnerName: e.target.value.trim() || undefined })} />
            </label>
          </div>
        )}
        <label className="field">
          <span>Note (only they see it, when they open the link)</span>
          <textarea className="input" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Say something nice" />
        </label>
        {drawing ? (
          <>
            <DoodlePad strokes={strokes} onChange={setStrokes} />
            <button
              className="btn ghost"
              onClick={() => {
                setStrokes([])
                setDrawing(false)
              }}
            >
              Remove doodle
            </button>
          </>
        ) : (
          <button className="btn ghost" onClick={() => setDrawing(true)}>
            Add a doodle
          </button>
        )}
        <button className="btn wide" disabled={busy} onClick={send}>
          Share
        </button>
      </div>
    </Sheet>
  )
}
