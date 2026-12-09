# 75

A private, offline-first tracker for 75 Hard, 75 Medium, 75 Soft or your own variant. Built as an installable
web app (PWA) so it runs full-screen from the iPhone Home Screen without the App Store.

## What it does

- **Daily checklist** per challenge rules: workouts (count, minimum minutes, outdoor requirement, weekly
  recovery days), water, reading pages and book, yes/no habits, steps, progress photo.
- **Punch card** of all 75 days. Missed days are marked; 75 Hard offers a restart at Day 1.
- **Workouts**: your own rotating routines (starts with two machine workouts). Exercises can be weights, body
  weight or timed (yoga, cardio). Log each set; it remembers last time and tells you when to add weight (every set
  hits the target reps → +5 lb / +2.5 kg) or reps. Charts progress per exercise and can log the session as a 75 workout.
- **Share my day**: a short text (day, streak, book) plus a link that can carry a private note and a doodle. Opening
  the link shows the sender's day and lets you send back a high-five. Everything rides in the link's `#` fragment,
  which browsers never send to a server.
- **Notes and doodles archive** (optional): notes, doodles and high-fives you send are saved to a private GitHub
  repository through the GitHub API (fine-grained token, Contents read/write on that one repo), and either phone can
  pull everything back. Doodles are also saved as SVG files you can view on github.com. Unsent saves queue and retry.
- **Progress**: streaks, hit rate per task, totals, per-day charts for water, workout minutes, pages and steps.
- **Photos** are compressed and stored on the device only, optionally behind a 4-digit PIN (a privacy screen, not
  encryption), with a before/after comparison slider and
  "Save to Photos" through the share sheet.
- **Backup/restore** to a JSON file, photos included.

## Data and privacy

There's no backend. Everything lives in IndexedDB on the device; the only network calls are to GitHub, and only if you
set up the notes archive. Removing the Home Screen app deletes its data, so export a backup from Settings now and then.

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
| `src/lib/presets.ts` | Hard / Medium / Soft defaults |
| `src/lib/db.ts` | Dexie (IndexedDB) schema and helpers |
| `src/lib/files.ts` | Image compression, share/download, backup |
| `src/screens/*` | Today, Progress, Photos, Settings, Setup |

## Deploying

Any static HTTPS host works. Build with `BASE` set if the app lives under a sub-path:

```sh
BASE=/seventy-five/ npm run build
```
