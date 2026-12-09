export type Tier = 'hard' | 'medium' | 'soft' | 'custom'
export type TaskKind = 'workout' | 'water' | 'reading' | 'check' | 'photo' | 'steps'

export interface TaskDef {
  id: string
  kind: TaskKind
  label: string
  note?: string
  /** workout: number of qualifying workouts required */
  count?: number
  /** workout: minimum minutes for a workout to count */
  minMinutes?: number
  /** workout: how many of the qualifying workouts must be outdoors */
  outdoorCount?: number
  /** workout: active-recovery days allowed per challenge week */
  recoveryPerWeek?: number
  /** water: millilitres, reading: pages, steps: steps */
  target?: number
}

export interface Challenge {
  id: string
  name: string
  tier: Tier
  /** YYYY-MM-DD, local */
  startDate: string
  length: number
  resetOnMiss: boolean
  tasks: TaskDef[]
  status: 'active' | 'completed' | 'failed' | 'ended'
  endedOn?: string
  attempt: number
  createdAt: number
  /** Missed days the user acknowledged and moved on from, keyed by date. `extend` means a day was added to the end. */
  misses?: Record<string, { extend: boolean }>
}

export interface WorkoutEntry {
  id: string
  minutes: number
  type: string
  outdoor: boolean
}

/** One record per calendar day, shared across challenge attempts. */
export interface DayLog {
  date: string
  checks: Record<string, boolean>
  waterMl: number
  pages: number
  book?: string
  workouts: WorkoutEntry[]
  recovery?: boolean
  notes?: string
  steps?: number
}

export interface Photo {
  id: string
  date: string
  blob: Blob
  createdAt: number
}

export interface Settings {
  id: 'settings'
  units: 'oz' | 'ml'
  lastBackupAt?: number
  weightUnit?: 'lb' | 'kg'
  /** Names used on shared links. */
  myName?: string
  partnerName?: string
  /** owner/name of the private GitHub repo that keeps notes and doodles. */
  notesRepo?: string
  /** Salted hash of the Photos tab PIN, if one is set. */
  photoPin?: import('./pin').PinRecord
  /** Fine-grained GitHub token for notesRepo only. Never included in backups. */
  githubToken?: string
  /** Your routines, rotated in order. Unset means the starter plan. */
  liftPlan?: LiftWorkout[]
}

export interface TaskStatus {
  done: boolean
  /** 0..1 */
  progress: number
  detail: string
}

/** weight: sets × reps with a load. reps: body weight, sets × reps. time: minutes, e.g. yoga or cardio. */
export type ExerciseKind = 'weight' | 'reps' | 'time'

export interface LiftExercise {
  /** Shared across routines so progress follows the exercise, e.g. leg press appears in both. */
  id: string
  name: string
  /** Defaults to 'weight'. */
  kind?: ExerciseKind
  sets: number
  reps: number
  /** time exercises: target minutes per set */
  minutes?: number
  note?: string
}

export interface LiftWorkout {
  id: string
  name: string
  exercises: LiftExercise[]
}

export interface LiftSet {
  weight?: number
  reps?: number
  minutes?: number
  done: boolean
}

export interface LiftSession {
  id: string
  /** YYYY-MM-DD, local */
  date: string
  workoutId: string
  /** Routine name when started; the plan can change later. */
  name?: string
  startedAt: number
  finishedAt?: number
  /** Duration you confirmed when finishing; falls back to finishedAt - startedAt. */
  minutes?: number
  /** `ex` snapshots the exercise as planned when the session started. Older sessions don't have it. */
  entries: { exerciseId: string; ex?: LiftExercise; sets: LiftSet[] }[]
  /** Id of the 75 workout entry this session was logged as, if any. */
  dayWorkoutId?: string
}

/** A note, doodle or high-five kept in the notes repo. `path` is its file there. */
export interface Letter {
  path: string
  msg: import('./share').Message
  /** False until it's been uploaded. */
  synced: boolean
}
