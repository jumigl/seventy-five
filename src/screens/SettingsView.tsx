import { useEffect, useRef, useState } from 'react'
import { useToast } from '../components/ui'
import type { AppData } from '../data'
import { db, requestPersistence, saveSettings } from '../lib/db'
import { exportBackup, importBackup } from '../lib/files'
import { decodeConnection, fitbitAuthorizeUrl, redirectUri } from '../lib/health'
import { Toggle } from '../components/ui'

export function SettingsView({ data, onEditRules, onEnd }: { data: AppData; onEditRules: () => void; onEnd: () => void }) {
  const { settings } = data
  const toast = useToast()
  const [withPhotos, setWithPhotos] = useState(true)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [code, setCode] = useState('')
  const [storage, setStorage] = useState<{ persisted: boolean; usedMb?: number }>()
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    ;(async () => {
      const persisted = await requestPersistence()
      const est = await navigator.storage?.estimate?.()
      setStorage({ persisted, usedMb: est?.usage != null ? est.usage / 1e6 : undefined })
    })()
  }, [])

  const connectFitbit = async () => {
    const id = settings.fitbitClientId?.trim()
    if (!id) return toast('Enter your Fitbit Client ID first.')
    location.href = await fitbitAuthorizeUrl(id)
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
        <h2>Apple Health</h2>
        <p className="muted">
          Web apps can't read Apple Health directly, so a Shortcut copies today's numbers for you to paste in. Set it up once:
        </p>
        <ol className="steps">
          <li>Open the Shortcuts app, tap <strong>+</strong>, and name the shortcut <code>{settings.shortcutName}</code>.</li>
          <li>
            Add <strong>Find Health Samples</strong>: Type is <em>Steps</em>, Start Date is <em>Today</em>. Then add{' '}
            <strong>Calculate Statistics</strong>, set to <em>Sum</em>.
          </li>
          <li>
            Add another <strong>Find Health Samples</strong> for <em>Water</em>, Start Date is <em>Today</em>, followed by{' '}
            <strong>Calculate Statistics</strong> set to <em>Sum</em>.
          </li>
          <li>
            Add <strong>Find Health Samples</strong> for <em>Workouts</em>, Start Date is <em>Today</em>. Add{' '}
            <strong>Repeat with Each</strong>, and inside it a <strong>Text</strong> action:
            <br />
            <code>workout: [Repeat Item › Type] | [Repeat Item › Duration]</code>
            <br />
            <span className="small muted">Tap Repeat Item to choose the property. If Type isn't offered, use Name.</span>
          </li>
          <li>
            After the repeat, add a <strong>Text</strong> action with these lines, inserting the variables shown:
            <pre className="small" style={{ whiteSpace: 'pre-wrap', margin: 'var(--s2) 0 0' }}>
              <code>
                {'date: [Current Date › ISO 8601, date only]\nsteps: [first Statistics]\nwater: [second Statistics] fl oz\n[Repeat Results]'}
              </code>
            </pre>
            <span className="small muted">Use mL instead of fl oz if your Health app shows water in millilitres.</span>
          </li>
          <li>Finish with <strong>Copy to Clipboard</strong>.</li>
        </ol>
        <p className="muted">
          Daily use: on the Today tab tap <strong>Run Shortcut</strong>, come back, then tap <strong>Paste Apple Health</strong>.
          Workouts from the Shortcut are added once, even if you paste twice.
        </p>
        <label className="field">
          <span>Shortcut name</span>
          <input className="input" defaultValue={settings.shortcutName} onBlur={(e) => saveSettings({ shortcutName: e.target.value.trim() || '75 Sync' })} />
        </label>
      </section>

      <section className="section stack">
        <h2>Fitbit</h2>
        {settings.fitbit ? (
          <>
            <p>Connected. Use <strong>Sync Fitbit</strong> on the Today tab to pull in steps, water and workouts.</p>
            <button className="btn ghost" onClick={() => saveSettings({ fitbit: undefined }).then(() => toast('Fitbit disconnected'))}>
              Disconnect Fitbit
            </button>
          </>
        ) : (
          <>
            <ol className="steps">
              <li>
                On a computer, go to <code>dev.fitbit.com/apps/new</code> and register an app. Choose <em>Personal</em> as the
                OAuth 2.0 application type and <em>Read Only</em> access.
              </li>
              <li>
                Set the Redirect URL to exactly <code style={{ wordBreak: 'break-all' }}>{redirectUri()}</code>. Any URL works for the
                other website fields.
              </li>
              <li>Copy the <em>OAuth 2.0 Client ID</em> into the box below, then tap Connect Fitbit.</li>
            </ol>
            <label className="field">
              <span>OAuth 2.0 Client ID</span>
              <input
                className="input"
                defaultValue={settings.fitbitClientId ?? ''}
                autoCapitalize="characters"
                autoCorrect="off"
                onBlur={(e) => saveSettings({ fitbitClientId: e.target.value.trim() || undefined })}
              />
            </label>
            <button className="btn" onClick={connectFitbit}>Connect Fitbit</button>
            <details>
              <summary className="muted" style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center' }}>
                Connected in Safari but not here?
              </summary>
              <div className="stack">
                <p className="small muted">After signing in, Safari shows a connection code. Paste it here.</p>
                <input className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Connection code" />
                <button
                  className="btn ghost"
                  disabled={!code.trim()}
                  onClick={async () => {
                    try {
                      const { clientId, auth } = decodeConnection(code)
                      await saveSettings({ fitbitClientId: clientId, fitbit: auth })
                      setCode('')
                      toast('Fitbit connected')
                    } catch (e) {
                      toast((e as Error).message)
                    }
                  }}
                >
                  Use code
                </button>
              </div>
            </details>
          </>
        )}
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
