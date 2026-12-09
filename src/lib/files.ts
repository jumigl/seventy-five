import { db, getSettings, saveSettings } from './db'
import type { Challenge, DayLog, LiftSession, Photo, Settings } from './types'

/** Downscale to a long edge of 1600px JPEG — ~300 KB per photo, so 75 days fits comfortably. */
export async function compressImage(file: Blob, maxEdge = 1600, quality = 0.85): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not process that image.'))), 'image/jpeg', quality),
  )
}

/** Hand a file to the iOS share sheet ("Save Image", "Save to Files", AirDrop…), or download it on desktop. */
export async function shareOrDownload(blob: Blob, filename: string): Promise<void> {
  const file = new File([blob], filename, { type: blob.type })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e
    }
  }
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const blobToDataUrl = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(b)
  })

interface BackupFile {
  app: 'seventy-five'
  version: 1
  exportedAt: string
  challenges: Challenge[]
  days: DayLog[]
  settings: Settings
  photos: (Omit<Photo, 'blob'> & { dataUrl: string })[]
  /** Added later; older backups don't have it. */
  lifts?: LiftSession[]
}

export async function exportBackup(includePhotos: boolean): Promise<void> {
  // The GitHub token stays on this phone.
  const { githubToken: _token, ...settings } = await getSettings()
  const photos = includePhotos ? await db.photos.toArray() : []
  const data: BackupFile = {
    app: 'seventy-five',
    version: 1,
    exportedAt: new Date().toISOString(),
    challenges: await db.challenges.toArray(),
    days: await db.days.toArray(),
    lifts: await db.lifts.toArray(),
    settings,
    photos: await Promise.all(photos.map(async ({ blob, ...p }) => ({ ...p, dataUrl: await blobToDataUrl(blob) }))),
  }
  const stamp = data.exportedAt.slice(0, 10)
  await shareOrDownload(new Blob([JSON.stringify(data)], { type: 'application/json' }), `75-backup-${stamp}.json`)
  await saveSettings({ lastBackupAt: Date.now() })
}

/** Merge a backup into this device. Records with the same id/date are replaced by the backup's copy. */
export async function importBackup(file: File): Promise<{ days: number; photos: number }> {
  const data = JSON.parse(await file.text()) as BackupFile
  if (data.app !== 'seventy-five') throw new Error("That file isn't a 75 backup.")
  const photos: Photo[] = await Promise.all(
    data.photos.map(async ({ dataUrl, ...p }) => ({ ...p, blob: await (await fetch(dataUrl)).blob() })),
  )
  await db.transaction('rw', [db.challenges, db.days, db.photos, db.settings, db.lifts], async () => {
    await db.challenges.bulkPut(data.challenges)
    await db.days.bulkPut(data.days)
    await db.photos.bulkPut(photos)
    await db.lifts.bulkPut(data.lifts ?? [])
    const cur = await getSettings()
    await db.settings.put({ ...cur, ...data.settings, githubToken: cur.githubToken, id: 'settings' })
  })
  return { days: data.days.length, photos: photos.length }
}
