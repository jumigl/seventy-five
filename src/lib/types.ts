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

export type Source = 'manual' | 'apple' | 'fitbit'

export interface WorkoutEntry {
  id: string
  minutes: number
  type: string
  outdoor: boolean
  source: Source
  externalId?: string
}

export interface HealthSnapshot {
  steps?: number
  waterMl?: number
  source: Exclude<Source, 'manual'>
  syncedAt: number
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
  health?: HealthSnapshot
}

export interface Photo {
  id: string
  date: string
  blob: Blob
  createdAt: number
}

export interface FitbitAuth {
  accessToken: string
  refreshToken: string
  expiresAt: number
  userId: string
}

export interface Settings {
  id: 'settings'
  units: 'oz' | 'ml'
  shortcutName: string
  fitbitClientId?: string
  fitbit?: FitbitAuth
  lastBackupAt?: number
  weightUnit?: 'lb' | 'kg'
}

export interface TaskStatus {
  done: boolean
  /** 0..1 */
  progress: number
  detail: string
}

export interface LiftExercise {
  /** Shared across workouts so progress follows the exercise, e.g. leg press appears in both. */
  id: string
  name: string
  sets: number
  reps: number
  note: string
}

export interface LiftWorkout {
  id: string
  name: string
  exercises: LiftExercise[]
}

export interface LiftSet {
  weight?: number
  reps?: number
  done: boolean
}

export interface LiftSession {
  id: string
  /** YYYY-MM-DD, local */
  date: string
  workoutId: string
  startedAt: number
  finishedAt?: number
  /** Duration you confirmed when finishing; falls back to finishedAt - startedAt. */
  minutes?: number
  entries: { exerciseId: string; sets: LiftSet[] }[]
  /** Id of the 75 workout entry this session was logged as, if any. */
  dayWorkoutId?: string
}
