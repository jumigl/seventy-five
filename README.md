# 75

A private, offline-first tracker for 75 Hard, 75 Medium, 75 Soft or your own variant. Built as an installable
web app (PWA) so it runs full-screen from the iPhone Home Screen without the App Store.

## What it does

- **Daily checklist** per challenge rules: workouts (count, minimum minutes, outdoor requirement, weekly
  recovery days), water, reading pages and book, yes/no habits, steps, progress photo.
- **Punch card** of all 75 days. Missed days are marked; 75 Hard offers a restart at Day 1.
- **Lift**: two alternating machine workouts. Log weight and reps per set; it remembers last time and tells you
  when to add weight (every set hits the target reps → +5 lb / +2.5 kg). Charts the heaviest set per exercise, and
  can log the session as a 75 workout.
- **Progress**: streaks, hit rate per task, totals, per-day charts for water, workout minutes, pages and steps.
- **Photos** are compressed and stored on the device only, with a before/after comparison slider and
  "Save to Photos" through the share sheet.
- **Apple Health** via an iOS Shortcut that copies today's steps, water and workouts for the app to paste in.
- **Fitbit** via the Fitbit Web API (OAuth 2.0 + PKCE, entirely in the browser; no server).
- **Backup/restore** to a JSON file, photos included.

## Data and privacy

There's no backend. Everything lives in IndexedDB on the device. The only network calls are to Fitbit, if you
connect it. Removing the Home Screen app deletes its data, so export a backup from Settings now and then.

## Development

```sh
npm install
npm run dev        # local dev server
npm run check      # type-check + lint + unit tests
npm run build      # production build in dist/
npm run preview    # serve the production build
```

Source layout:

| Path | Purpose |
| --- | --- |
| `src/lib/logic.ts` | Rules engine: task status, day completion, streaks, stats (pure, unit-tested) |
| `src/lib/health.ts` | Apple Shortcut parser, Fitbit OAuth + API client, merge into day logs |
| `src/lib/presets.ts` | Hard / Medium / Soft defaults |
| `src/lib/db.ts` | Dexie (IndexedDB) schema and helpers |
| `src/lib/files.ts` | Image compression, share/download, backup |
| `src/screens/*` | Today, Progress, Photos, Settings, Setup |

## Deploying

Any static HTTPS host works. Build with `BASE` set if the app lives under a sub-path:

```sh
BASE=/seventy-five/ npm run build
```

After deploying, register the deployed URL (exactly, with trailing slash) as the Redirect URL of your Fitbit app.
