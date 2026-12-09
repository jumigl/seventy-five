import { fetchLetter, letterPath, listLetters, uploadLetter, type RepoConfig } from './lib/archive'
import { db, getSettings } from './lib/db'
import type { Message } from './lib/share'

export async function repoConfig(): Promise<RepoConfig | undefined> {
  const s = await getSettings()
  return s.notesRepo && s.githubToken ? { repo: s.notesRepo, token: s.githubToken } : undefined
}

/** Keep a sent message locally right away; upload it if the notes repo is set up. */
export async function keepLetter(msg: Message): Promise<void> {
  const cfg = await repoConfig()
  if (!cfg) return
  const letter = { path: letterPath(msg), msg, synced: false }
  await db.letters.put(letter)
  try {
    await uploadLetter(cfg, letter)
    await db.letters.update(letter.path, { synced: true })
  } catch {
    // Stays queued; syncLetters retries it.
  }
}

let running: Promise<{ uploaded: number; pulled: number }> | undefined

/** Upload anything queued, then pull down anything new (including what your partner saved). */
export function syncLetters(): Promise<{ uploaded: number; pulled: number }> {
  running ??= (async () => {
    const cfg = await repoConfig()
    if (!cfg) throw new Error('Set up the notes repository in Settings first.')
    let uploaded = 0
    for (const l of await db.letters.filter((x) => !x.synced).toArray()) {
      await uploadLetter(cfg, l)
      await db.letters.update(l.path, { synced: true })
      uploaded++
    }
    const have = new Set(await db.letters.toCollection().primaryKeys())
    const missing = (await listLetters(cfg)).filter((p) => !have.has(p))
    for (const path of missing) await db.letters.put({ path, msg: await fetchLetter(cfg, path), synced: true })
    return { uploaded, pulled: missing.length }
  })().finally(() => (running = undefined))
  return running
}
