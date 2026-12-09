/** A 4-digit PIN for the Photos tab. Only a salted hash is stored. It's a privacy screen, not encryption. */

export interface PinRecord {
  salt: string
  hash: string
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')

async function digest(pin: string, salt: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`)))
}

export const isPin = (pin: string) => /^\d{4}$/.test(pin)

export async function makePin(pin: string): Promise<PinRecord> {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)).buffer)
  return { salt, hash: await digest(pin, salt) }
}

export async function checkPin(pin: string, rec: PinRecord): Promise<boolean> {
  return (await digest(pin, rec.salt)) === rec.hash
}

/** After this many wrong tries in a row, wait before trying again. */
export const MAX_TRIES = 5
export const LOCKOUT_MS = 30_000
