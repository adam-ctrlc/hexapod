import { useLocalStorage } from '@vueuse/core'

import { STEP_SOUNDS } from '~/audio/sound-board'
import type { SoundSettings } from '~/audio/sound-board'
import { CAMERA_MODES } from '~/scene/camera-rig'
import type { CameraMode } from '~/scene/camera-rig'
import type { Finish } from '~/scene/robot-model'
import { COURSE_IDS } from '~/sim/courses'
import type { CourseId } from '~/sim/courses'
import { GAIT_IDS } from '~/sim/gaits'
import type { DriveSettings } from '~/sim/robot-sim'
import { ROBOT_IDS } from '~/sim/robots'
import type { RobotId } from '~/sim/robots'

export const TOUCH_CONTROLS = ['stick', 'keys'] as const

/** What a touch screen shows for walking and turning. */
export type TouchControl = (typeof TOUCH_CONTROLS)[number]

export interface Settings extends DriveSettings, SoundSettings {
  robot: RobotId
  course: CourseId
  finish: Finish
  camera: CameraMode
  touch: TouchControl
}

export type SettingsTab = 'robot' | 'world' | 'drive' | 'servos' | 'parts'

export interface SettingRange {
  readonly min: number
  readonly max: number
  readonly step: number
}

/** Heights and volumes are shares from 0 to 1, so they fit every robot. */
export const SETTING_RANGES = {
  speed: { min: 0.2, max: 1, step: 0.05 },
  share: { min: 0, max: 1, step: 0.05 },
  volume: { min: 0.05, max: 1, step: 0.05 },
} as const satisfies Record<string, SettingRange>

const DEFAULTS: Readonly<Settings> = {
  robot: 'mega',
  course: 'workshop',
  gait: 'tripod',
  speed: 0.6,
  stance: 0.55,
  lift: 0.45,
  finish: 'printed',
  camera: 'follow',
  touch: 'stick',
  muted: false,
  musicOn: true,
  music: 0.8,
  effectsOn: true,
  effects: 0.7,
  steps: 'off',
}

/** What "Restore defaults" on the Drive tab brings back. */
const DRIVE_KEYS = [
  'gait',
  'speed',
  'stance',
  'lift',
  'finish',
  'camera',
] as const satisfies readonly (keyof Settings)[]

const FINISHES: readonly Finish[] = ['printed', 'load']

function pick<T>(allowed: readonly T[], value: T, fallback: T): T {
  return allowed.includes(value) ? value : fallback
}

function limit(value: number, { min, max }: SettingRange, fallback: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
}

/** Settings that stay after a reload. Stored values are checked, since anyone can edit them. */
export function useSettings() {
  const settings = useLocalStorage<Settings>(
    'hexapod-settings-3',
    { ...DEFAULTS },
    { mergeDefaults: true },
  )
  const stored = settings.value

  settings.value = {
    robot: pick(ROBOT_IDS, stored.robot, DEFAULTS.robot),
    course: pick(COURSE_IDS, stored.course, DEFAULTS.course),
    gait: pick(GAIT_IDS, stored.gait, DEFAULTS.gait),
    speed: limit(stored.speed, SETTING_RANGES.speed, DEFAULTS.speed),
    stance: limit(stored.stance, SETTING_RANGES.share, DEFAULTS.stance),
    lift: limit(stored.lift, SETTING_RANGES.share, DEFAULTS.lift),
    finish: pick(FINISHES, stored.finish, DEFAULTS.finish),
    camera: pick(CAMERA_MODES, stored.camera, DEFAULTS.camera),
    touch: pick(TOUCH_CONTROLS, stored.touch, DEFAULTS.touch),
    muted: stored.muted === true,
    // Before there were switches, a volume of zero meant off.
    musicOn: stored.musicOn && stored.music > 0,
    music: limit(stored.music || DEFAULTS.music, SETTING_RANGES.volume, DEFAULTS.music),
    effectsOn: stored.effectsOn && stored.effects > 0,
    effects: limit(stored.effects || DEFAULTS.effects, SETTING_RANGES.volume, DEFAULTS.effects),
    steps: pick(STEP_SOUNDS, stored.steps, DEFAULTS.steps),
  }

  const isDefault = computed(() => DRIVE_KEYS.every((key) => settings.value[key] === DEFAULTS[key]))

  function restoreDefaults(): void {
    const { gait, speed, stance, lift, finish, camera } = DEFAULTS
    Object.assign(settings.value, { gait, speed, stance, lift, finish, camera })
  }

  /** True when nothing makes a sound. */
  const silent = computed(() => {
    const { muted, musicOn, effectsOn } = settings.value
    return muted || !(musicOn || effectsOn)
  })

  /** Mutes everything, or brings back what was on before. */
  function toggleMute(): void {
    if (!silent.value) {
      settings.value.muted = true
      return
    }

    const nothingToBringBack = !settings.value.musicOn && !settings.value.effectsOn

    if (nothingToBringBack) {
      Object.assign(settings.value, { musicOn: true, effectsOn: true })
    }

    settings.value.muted = false
  }

  return { settings, isDefault, restoreDefaults, silent, toggleMute }
}
