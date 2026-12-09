import { useEffect, useRef, useState } from 'react'
import { useToast } from '../components/ui'
import type { AppData } from '../data'
import { db, requestPersistence, saveSettings } from '../lib/db'
import { exportBackup, importBackup } from '../lib/files'
import { Toggle } from '../components/ui'

export function SettingsView({ data, onEditRules, onEnd }: { data: AppData; onEditRules: () => void; onEnd: () => void }) {
  const { settings } = data
  const toast = useToast()
  const [withPhotos, setWithPhotos] = useState(true)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [storage, setStorage] = useState<{ persisted: boolean; usedMb?: number }>()
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    ;(async () => {
      const persisted = await requestPersistence()
      const est = await navigator.storage?.estimate?.()
      setStorage({ persisted, usedMb: est?.usage != null ? est.usage / 1e6 : undefined })
    })()
  }, [])


  return (
    <>
      <h1 style={{ font: '800 56px/0.95 var(--display)' }}>Settings</h1>

      <section className="section stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span>Water units</span>
          <div className="seg" role="group" aria-label="Water units">
            {(['oz', 'ml'] as const).map((u) => (
              <button key={u} aria-pressed={settings.units === u} onClick={() => saveSettings({ units: u })}>
                {u === 'oz' ? 'Ounces' : 'Millilitres'}
              </button>
            ))}
          </div>
        </div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span>Weight units</span>
          <div className="seg" role="group" aria-label="Weight units">
            {(['lb', 'kg'] as const).map((u) => (
              <button key={u} aria-pressed={(settings.weightUnit ?? 'lb') === u} onClick={() => saveSettings({ weightUnit: u })}>
                {u === 'lb' ? 'Pounds' : 'Kilograms'}
              </button>
            ))}
          </div>
        </div>
      </section>

      {data.active && (
        <section className="section stack">
          <h2>Challenge</h2>
          <button className="btn ghost wide" onClick={onEditRules}>Edit rules for {data.active.name}</button>
          {confirmEnd ? (
            <button className="btn danger wide" onClick={onEnd}>End {data.active.name} now. Your logs are kept.</button>
          ) : (
            <button className="btn ghost wide" onClick={() => setConfirmEnd(true)}>End challenge</button>
          )}
        </section>
      )}

      <section className="section stack">
        <h2>Sharing</h2>
        <p className="muted">Shown on the links you send from Share my day.</p>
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
      </section>

      <section className="section stack">
        <h2>Workouts</h2>
        <p className="muted">Routines, exercises, sets and reps for the Workouts tab.</p>
        <a className="btn ghost wide" href="#lift/edit">Edit workout plan</a>
      </section>

      <section className="section stack">
        <h2>Backup</h2>
        <p className="muted">
          Everything is stored only on this device. Removing the app from your Home Screen deletes it, so export a backup now and then.
          {settings.lastBackupAt ? ` Last backup: ${new Date(settings.lastBackupAt).toLocaleDateString()}.` : ' No backup yet.'}
        </p>
        <Toggle label="Include photos" checked={withPhotos} onChange={setWithPhotos} />
        <button
          className="btn"
          onClick={() =>
            exportBackup(withPhotos)
              .then(() => toast('Backup exported'))
              .catch((e) => e.name !== 'AbortError' && toast(e.message))
          }
        >
          Export backup
        </button>
        <button className="btn ghost" onClick={() => fileRef.current?.click()}>Restore from backup</button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try {
              const r = await importBackup(f)
              toast(`Restored ${r.days} days and ${r.photos} photos`)
            } catch (err) {
              toast(err instanceof SyntaxError ? "That file isn't a 75 backup." : (err as Error).message)
            }
          }}
        />
        {storage && (
          <p className="small muted">
            {storage.usedMb != null && `Using ${storage.usedMb.toFixed(1)} MB. `}
            {storage.persisted ? 'Storage is protected from automatic clearing.' : 'Add the app to your Home Screen so iOS keeps its storage.'}
          </p>
        )}
      </section>

      <section className="section">
        <button
          className="btn danger wide"
          onClick={async () => {
            if (!confirm('Delete every challenge, log and photo on this device? This cannot be undone.')) return
            await Promise.all([db.challenges.clear(), db.days.clear(), db.photos.clear(), db.lifts.clear()])
            toast('All data deleted')
          }}
        >
          Delete all data
        </button>
      </section>
    </>
  )
}
