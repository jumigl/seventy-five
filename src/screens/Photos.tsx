import { useRef, useState } from 'react'
import { Sheet, useObjectUrl, useToast } from '../components/ui'
import type { AppData } from '../data'
import { formatShort } from '../lib/dates'
import { db } from '../lib/db'
import { shareOrDownload } from '../lib/files'
import { dayNumber, inChallenge } from '../lib/logic'
import type { Photo } from '../lib/types'

export function Photos({ data }: { data: AppData }) {
  const [viewing, setViewing] = useState<Photo | null>(null)
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const photos = [...data.photos].reverse()
  const c = data.active
  const tag = (p: Photo) => (c && inChallenge(c, p.date) ? `Day ${dayNumber(c, p.date)}` : formatShort(p.date))

  const byId = (id: string) => data.photos.find((p) => p.id === id)
  const pair =
    picked.length === 2
      ? ([byId(picked[0])!, byId(picked[1])!].sort((a, b) => a.date.localeCompare(b.date)) as [Photo, Photo])
      : data.photos.length >= 2
        ? ([data.photos[0], data.photos[data.photos.length - 1]] as [Photo, Photo])
        : null

  return (
    <>
      <h1 style={{ font: '800 56px/0.95 var(--display)' }}>Photos</h1>
      <p className="muted" style={{ marginTop: 'var(--s2)' }}>
        Stored only on this device. {data.photos.length} saved.
      </p>

      {pair && !picking && (
        <section className="section">
          <Compare a={pair[0]} b={pair[1]} labelA={tag(pair[0])} labelB={tag(pair[1])} />
          <button className="btn ghost" style={{ marginTop: 'var(--s3)' }} onClick={() => { setPicked([]); setPicking(true) }}>
            Choose photos to compare
          </button>
        </section>
      )}

      <section className="section">
        {picking && (
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 'var(--s3)' }}>
            <p>Pick two photos ({picked.length} of 2)</p>
            <button className="btn ghost" onClick={() => setPicking(false)}>{picked.length === 2 ? 'Compare' : 'Cancel'}</button>
          </div>
        )}
        {photos.length === 0 ? (
          <p className="muted">No photos yet. Add today's from the progress photo task on the Today tab.</p>
        ) : (
          <div className="pgrid">
            {photos.map((p) => (
              <Thumb
                key={p.id}
                photo={p}
                label={tag(p)}
                picked={picking && picked.includes(p.id)}
                onClick={() => {
                  if (!picking) return setViewing(p)
                  setPicked((cur) => (cur.includes(p.id) ? cur.filter((x) => x !== p.id) : [...cur, p.id].slice(-2)))
                }}
              />
            ))}
          </div>
        )}
      </section>

      <Sheet open={!!viewing} onClose={() => setViewing(null)} title={viewing ? `${tag(viewing)}, ${formatShort(viewing.date)}` : ''}>
        {viewing && <Viewer photo={viewing} onDeleted={() => setViewing(null)} />}
      </Sheet>
    </>
  )
}

function Thumb({ photo, label, picked, onClick }: { photo: Photo; label: string; picked: boolean; onClick: () => void }) {
  const url = useObjectUrl(photo.blob)
  return (
    <button className={picked ? 'picked' : ''} onClick={onClick} aria-pressed={picked} aria-label={`${label} photo`}>
      {url && <img src={url} alt="" loading="lazy" />}
      <span className="tag">{label}</span>
    </button>
  )
}

function Viewer({ photo, onDeleted }: { photo: Photo; onDeleted: () => void }) {
  const url = useObjectUrl(photo.blob)
  const toast = useToast()
  const [confirm, setConfirm] = useState(false)
  return (
    <div className="stack">
      {url && <img src={url} alt="" style={{ width: '100%', borderRadius: 'var(--radius)', display: 'block' }} />}
      <div className="row">
        <button
          className="btn"
          onClick={() => shareOrDownload(photo.blob, `75-${photo.date}.jpg`).catch(() => {})}
        >
          Save to Photos
        </button>
        {confirm ? (
          <button
            className="btn danger"
            onClick={async () => {
              await db.photos.delete(photo.id)
              toast('Photo deleted')
              onDeleted()
            }}
          >
            Tap again to delete
          </button>
        ) : (
          <button className="btn ghost" onClick={() => setConfirm(true)}>Delete</button>
        )}
      </div>
    </div>
  )
}

/** Before/after slider: drag anywhere on the image to move the divider. */
function Compare({ a, b, labelA, labelB }: { a: Photo; b: Photo; labelA: string; labelB: string }) {
  const ua = useObjectUrl(a.blob)
  const ub = useObjectUrl(b.blob)
  const [pos, setPos] = useState(0.5)
  const ref = useRef<HTMLDivElement>(null)
  const move = (x: number) => {
    const r = ref.current!.getBoundingClientRect()
    setPos(Math.min(1, Math.max(0, (x - r.left) / r.width)))
  }
  return (
    <div
      ref={ref}
      className="compare"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        move(e.clientX)
      }}
      onPointerMove={(e) => e.buttons && move(e.clientX)}
      role="slider"
      aria-label="Compare photos"
      aria-valuenow={Math.round(pos * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') setPos((p) => Math.max(0, p - 0.05))
        if (e.key === 'ArrowRight') setPos((p) => Math.min(1, p + 0.05))
      }}
    >
      {ub && <img src={ub} alt={labelB} />}
      {ua && <img src={ua} alt={labelA} style={{ clipPath: `inset(0 ${(1 - pos) * 100}% 0 0)` }} />}
      <div className="divider" style={{ left: `calc(${pos * 100}% - 1px)` }} />
      <span className="lbl" style={{ left: 'var(--s3)' }}>{labelA}</span>
      <span className="lbl" style={{ right: 'var(--s3)' }}>{labelB}</span>
    </div>
  )
}
