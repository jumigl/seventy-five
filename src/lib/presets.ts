import type { TaskDef, TaskKind, Tier } from './types'

export const GALLON_ML = 3785
export const ML_PER_OZ = 29.5735

export interface Preset {
  tier: Tier
  name: string
  summary: string
  resetOnMiss: boolean
  tasks: TaskDef[]
}

const t = (task: Omit<TaskDef, 'id'> & { id?: string }): TaskDef => ({ id: task.id ?? task.kind, ...task })

export const PRESETS: Preset[] = [
  {
    tier: 'hard',
    name: '75 Hard',
    summary: 'Two workouts, a gallon of water, no alcohol, no cheat meals. Miss anything and you restart at Day 1.',
    resetOnMiss: true,
    tasks: [
      t({ kind: 'workout', label: 'Two 45-minute workouts', note: 'One must be outdoors', count: 2, minMinutes: 45, outdoorCount: 1 }),
      t({ kind: 'water', label: 'Drink a gallon of water', target: GALLON_ML }),
      t({ kind: 'reading', label: 'Read 10 pages', note: 'Nonfiction', target: 10 }),
      t({ id: 'diet', kind: 'check', label: 'Follow your diet', note: 'No cheat meals' }),
      t({ id: 'alcohol', kind: 'check', label: 'No alcohol' }),
      t({ kind: 'photo', label: 'Take a progress photo' }),
    ],
  },
  {
    tier: 'medium',
    name: '75 Medium',
    summary: 'One 45-minute workout, 3 litres of water, a healthy diet and 10 minutes of mindfulness.',
    resetOnMiss: false,
    tasks: [
      t({ kind: 'workout', label: '45-minute workout', count: 1, minMinutes: 45, outdoorCount: 0 }),
      t({ kind: 'water', label: 'Drink 3 litres of water', target: 3000 }),
      t({ kind: 'reading', label: 'Read 10 pages', target: 10 }),
      t({ id: 'diet', kind: 'check', label: 'Eat healthy', note: 'Alcohol only on social occasions' }),
      t({ id: 'mind', kind: 'check', label: '10 minutes of mindfulness' }),
      t({ kind: 'photo', label: 'Take a progress photo' }),
    ],
  },
  {
    tier: 'soft',
    name: '75 Soft',
    summary: 'One 45-minute workout with a weekly recovery day, 3 litres of water, eat well, drink only socially.',
    resetOnMiss: false,
    tasks: [
      t({ kind: 'workout', label: '45-minute workout', note: 'One active-recovery day a week', count: 1, minMinutes: 45, outdoorCount: 0, recoveryPerWeek: 1 }),
      t({ kind: 'water', label: 'Drink 3 litres of water', target: 3000 }),
      t({ kind: 'reading', label: 'Read 10 pages', note: 'Any book', target: 10 }),
      t({ id: 'diet', kind: 'check', label: 'Eat well', note: 'Drink only on social occasions' }),
    ],
  },
]

export function presetFor(tier: Tier): Preset {
  if (tier === 'custom') {
    const soft = PRESETS[2]
    return { ...soft, tier: 'custom', name: 'My 75', summary: 'Start from 75 Soft and make it yours.' }
  }
  return PRESETS.find((p) => p.tier === tier)!
}

export function newTask(kind: TaskKind): TaskDef {
  const id = `${kind}-${Math.random().toString(36).slice(2, 8)}`
  switch (kind) {
    case 'workout':
      return { id, kind, label: '45-minute workout', count: 1, minMinutes: 45, outdoorCount: 0 }
    case 'water':
      return { id, kind, label: 'Drink water', target: 3000 }
    case 'reading':
      return { id, kind, label: 'Read 10 pages', target: 10 }
    case 'steps':
      return { id, kind, label: 'Walk 10,000 steps', target: 10000 }
    case 'photo':
      return { id, kind, label: 'Take a progress photo' }
    case 'check':
      return { id, kind, label: 'New habit' }
  }
}
