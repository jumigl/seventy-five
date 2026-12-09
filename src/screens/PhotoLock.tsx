import { useEffect, useState, type ReactNode } from 'react'
import { PinPad } from '../components/PinPad'
import { useToast } from '../components/ui'
import { db, saveSettings } from '../lib/db'
import { LOCKOUT_MS, MAX_TRIES, checkPin, makePin, type PinRecord } from '../lib/pin'

/**
 * Asks for the PIN each time the Photos tab opens, and again when the app comes back from the background.
 * Unlocking lasts only while you stay on the tab.
 */
export function PhotoLock({ pin, children }: { pin?: PinRecord; children: ReactNode }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState(0)
  const [tries, setTries] = useState(0)
  const [waitUntil, setWaitUntil] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [forgot, setForgot] = useState(false)
  const [confirmErase, setConfirmErase] = useState(false)

  useEffect(() => {
    const lock = () => document.visibilityState === 'hidden' && setOpen(false)
    document.addEventListener('visibilitychange', lock)
    return () => document.removeEventListener('visibilitychange', lock)
  }, [])

  // Tick while locked out so the countdown updates.
  useEffect(() => {
    if (waitUntil <= now) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [waitUntil, now])

  if (!pin || open) return <>{children}</>

  const lockedOut = waitUntil > now
  const attempt = async (entered: string) => {
    if (await checkPin(entered, pin)) {
      setTries(0)
      setOpen(true)
      return
    }
    const n = tries + 1
    setTries(n)
    setError((e) => e + 1)
    if (n >= MAX_TRIES) {
      setTries(0)
      setWaitUntil(Date.now() + LOCKOUT_MS)
      setNow(Date.now())
    }
  }

  const hint = lockedOut
    ? `Too many tries. Try again in ${Math.ceil((waitUntil - now) / 1000)} seconds.`
    : tries
      ? `Wrong PIN. ${MAX_TRIES - tries} ${MAX_TRIES - tries === 1 ? 'try' : 'tries'} left before a short wait.`
      : 'Photos are locked.'

  return (
    <div className="stack">
      <PinPad title="Enter your PIN" hint={hint} error={error} disabled={lockedOut} onDone={attempt} />
      {forgot ? (
        <div className="banner alert">
          <p>
            There's no way to recover the PIN. You can erase every photo on this phone and remove the PIN, then restore photos from a
            backup if you have one.
          </p>
          {confirmErase ? (
            <button
              className="btn danger wide"
              onClick={async () => {
                await db.photos.clear()
                await saveSettings({ photoPin: undefined })
                toast('Photos erased and PIN removed')
              }}
            >
              Erase all photos and remove the PIN
            </button>
          ) : (
            <div className="row">
              <button className="btn ghost" onClick={() => setConfirmErase(true)}>
                Erase photos
              </button>
              <button className="btn ghost" onClick={() => setForgot(false)}>
                Cancel
              </button>
            </div>
          )}
        </div>
      ) : (
        <button className="btn ghost" style={{ alignSelf: 'center', marginInline: 'auto', display: 'flex' }} onClick={() => setForgot(true)}>
          Forgot PIN?
        </button>
      )}
    </div>
  )
}

/** Set, change or remove the PIN, from Settings. */
export function PinSettings({ pin }: { pin?: PinRecord }) {
  const toast = useToast()
  const [step, setStep] = useState<'idle' | 'current' | 'new' | 'confirm' | 'remove'>('idle')
  const [first, setFirst] = useState('')
  const [error, setError] = useState(0)
  const [hint, setHint] = useState<string>()

  const reset = () => {
    setStep('idle')
    setFirst('')
    setHint(undefined)
  }

  const onDone = async (entered: string) => {
    if (step === 'current' || step === 'remove') {
      if (!pin || !(await checkPin(entered, pin))) {
        setHint('Wrong PIN.')
        setError((e) => e + 1)
        return
      }
      if (step === 'remove') {
        await saveSettings({ photoPin: undefined })
        toast('PIN removed')
        return reset()
      }
      setHint(undefined)
      return setStep('new')
    }
    if (step === 'new') {
      setFirst(entered)
      setHint(undefined)
      return setStep('confirm')
    }
    if (entered !== first) {
      setFirst('')
      setHint("Those didn't match. Start again.")
      setError((e) => e + 1)
      return setStep('new')
    }
    await saveSettings({ photoPin: await makePin(entered) })
    toast(pin ? 'PIN changed' : 'Photos are now locked with a PIN')
    reset()
  }

  if (step !== 'idle') {
    const title = { current: 'Enter your current PIN', remove: 'Enter your PIN to remove it', new: 'Choose a 4-digit PIN', confirm: 'Enter it again' }[step]
    return (
      <div className="stack">
        <PinPad key={step} title={title} hint={hint} error={error} onDone={onDone} />
        <button className="btn ghost wide" onClick={reset}>
          Cancel
        </button>
      </div>
    )
  }

  return pin ? (
    <div className="row">
      <button className="btn ghost" onClick={() => setStep('current')}>
        Change PIN
      </button>
      <button className="btn ghost" onClick={() => setStep('remove')}>
        Remove PIN
      </button>
    </div>
  ) : (
    <button className="btn ghost wide" onClick={() => setStep('new')}>
      Set a PIN
    </button>
  )
}
