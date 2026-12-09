import { DOODLE_COLORS, decodeDoodle, type Message } from './share'
import type { Letter } from './types'

/*
 * Keeps notes, doodles and high-fives in a private GitHub repo through the GitHub REST API, straight from
 * the phone. Each message is messages/<time>-<sender>-<id>.json; a doodle also gets doodles/<same>.svg so
 * it can be looked at on github.com.
 */

export interface RepoConfig {
  repo: string
  token: string
}

const API = 'https://api.github.com'
const DIR = 'messages'

const slug = (s?: string) => (s ?? 'someone').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'someone'

export function letterPath(m: Message, rand = Math.random().toString(36).slice(2, 6)): string {
  const t = new Date(m.at).toISOString().replace(/:/g, '-').replace(/\.\d+Z$/, 'Z')
  return `${DIR}/${t}-${slug(m.from)}-${rand}.json`
}

export const svgPath = (path: string) => path.replace(/^messages\//, 'doodles/').replace(/\.json$/, '.svg')

/** UTF-8 safe base64, which the contents API wants. */
export function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

export const fromBase64 = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)))

export function doodleSvg(code: string): string {
  const paths = decodeDoodle(code)
    .map((s) =>
      s.points.length === 1
        ? `<circle cx="${s.points[0][0]}" cy="${s.points[0][1]}" r="2.5" fill="${DOODLE_COLORS[s.color]}"/>`
        : `<polyline points="${s.points.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${DOODLE_COLORS[s.color]}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
    )
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="512" height="512"><rect width="256" height="256" fill="#f9faf7"/>${paths}</svg>`
}

export function commitMessage(m: Message): string {
  const who = m.from ?? 'Someone'
  if (m.t === 'five') return `High-five from ${who} for Day ${m.day}`
  const what = [m.note && 'note', m.doodle && 'doodle'].filter(Boolean).join(' and ') || 'update'
  return `Day ${m.day} ${what} from ${who}`
}

async function gh(cfg: RepoConfig, path: string, init?: RequestInit) {
  const res = await fetch(`${API}/repos/${cfg.repo}/contents/${path}`, {
    ...init,
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${cfg.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...init?.headers },
  })
  if (res.status === 404 && !init) return null
  // File names are unique per message, so "already exists" on a retry means an earlier try got through.
  if (res.status === 422 && init?.method === 'PUT') return null
  if (!res.ok) throw new Error(explain(res.status))
  return res.json()
}

function explain(status: number): string {
  if (status === 401) return 'GitHub didn’t accept the token. It may have expired: make a new one and paste it in Settings.'
  if (status === 403 || status === 404) return 'The token can’t reach that repository. Check the repository name and that the token has Contents read and write access to it.'
  if (status === 409) return 'GitHub rejected the file. Try again.'
  return `GitHub returned an error (${status}). Try again later.`
}

async function put(cfg: RepoConfig, path: string, content: string, message: string) {
  await gh(cfg, path, { method: 'PUT', body: JSON.stringify({ message, content: toBase64(content) }) })
}

export async function uploadLetter(cfg: RepoConfig, l: Letter): Promise<void> {
  if (l.msg.t === 'day' && l.msg.doodle) await put(cfg, svgPath(l.path), doodleSvg(l.msg.doodle), commitMessage(l.msg))
  await put(cfg, l.path, JSON.stringify(l.msg, null, 2) + '\n', commitMessage(l.msg))
}

/** Paths of every saved message in the repo. */
export async function listLetters(cfg: RepoConfig): Promise<string[]> {
  const items = ((await gh(cfg, DIR)) ?? []) as { path: string; type: string }[]
  return items.filter((x) => x.type === 'file' && x.path.endsWith('.json')).map((x) => x.path)
}

export async function fetchLetter(cfg: RepoConfig, path: string): Promise<Message> {
  const file = (await gh(cfg, path)) as { content: string }
  return JSON.parse(fromBase64(file.content)) as Message
}

/** Confirms the token can write to the repo before anything is saved. */
export async function checkRepo(cfg: RepoConfig): Promise<void> {
  const res = await fetch(`${API}/repos/${cfg.repo}`, { headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${cfg.token}` } })
  if (!res.ok) throw new Error(explain(res.status))
  const r = (await res.json()) as { permissions?: { push?: boolean } }
  if (r.permissions && !r.permissions.push) throw new Error('The token can read the repository but not save to it. Give it Contents read and write access.')
}
