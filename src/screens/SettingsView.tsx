import { useEffect, useRef, useState } from 'react'
import { useHash, useToast } from '../components/ui'
import { useLiveQuery } from 'dexie-react-hooks'
import { checkRepo } from '../lib/archive'
import { syncLetters } from '../sync'
import { Letters } from './Letters'
import { PinSettings } from './PhotoLock'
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
  const hash = useHash()
  const letterCount = useLiveQuery(() => db.letters.count(), [])
  const [repo, setRepo] = useState(settings.notesRepo ?? '')
  const [token, setToken] = useState('')
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    ;(async () => {
      const persisted = await requestPersistence()
      const est = await navigator.storage?.estimate?.()
      setStorage({ persisted, usedMb: est?.usage != null ? est.usage / 1e6 : undefined })
    })()
  }, [])


  if (hash === '#settings/notes') return <Letters data={data} />

  const connect = async () => {
    const cfg = { repo: repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, ''), token: token.trim() }
    setChecking(true)
    try {
      await checkRepo(cfg)
      await saveSettings({ notesRepo: cfg.repo, githubToken: cfg.token })
      setToken('')
      const r = await syncLetters()
      toast(`Connected. ${r.pulled} saved ${r.pulled === 1 ? 'message' : 'messages'} pulled down.`)
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setChecking(false)
    }
  }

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
        <a className="btn ghost wide" href="#settings/notes">
          Notes and doodles{letterCount ? ` (${letterCount})` : ''}
        </a>
      </section>

      <section className="section stack">
        <h2>Saving notes and doodles</h2>
        {settings.githubToken && settings.notesRepo ? (
          <>
            <p className="muted">
              Notes, doodles and high-fives you send are saved to <strong>{settings.notesRepo}</strong> on GitHub, and you can pull down
              everything either of you has saved.
            </p>
            <button className="btn ghost wide" onClick={() => saveSettings({ githubToken: undefined }).then(() => toast('Disconnected. Saved messages stay on this phone and on GitHub.'))}>
              Disconnect
            </button>
          </>
        ) : (
          <>
            <p className="muted">
              Save what you send to a private GitHub repository so it's kept even if a phone is lost, and so you can each pull down the
              other's. Set it up once on each phone:
            </p>
            <ol className="steps">
              <li>
                On GitHub, go to Settings › Developer settings › Personal access tokens › <strong>Fine-grained tokens</strong> and tap
                Generate new token.
              </li>
              <li>
                Under Repository access choose <strong>Only select repositories</strong> and pick the notes repository.
              </li>
              <li>
                Under Permissions › Repository permissions, set <strong>Contents</strong> to <em>Read and write</em>. Nothing else is needed.
              </li>
              <li>Pick an expiration (up to a year), generate it, and paste it below.</li>
            </ol>
            <label className="field">
              <span>Repository</span>
              <input className="input" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/repository" autoCapitalize="off" autoCorrect="off" />
            </label>
            <label className="field">
              <span>Token</span>
              <input className="input" type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" />
            </label>
            <button className="btn" disabled={checking || !repo.trim() || !token.trim()} onClick={connect}>
              {checking ? 'Checking…' : 'Connect'}
            </button>
            <p className="small muted">The token stays on this phone. It isn't included in backups.</p>
          </>
        )}
      </section>

      <section className="section stack">
        <h2>Photo PIN</h2>
        <p className="muted">
          {settings.photoPin
            ? 'The Photos tab asks for your PIN each time you open it.'
            : 'Ask for a 4-digit PIN each time the Photos tab opens.'}
        </p>
        <PinSettings pin={settings.photoPin} />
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
