import type { RobotId } from '~/sim/robots'

export type DriveKey = 'forward' | 'back' | 'turnLeft' | 'turnRight' | 'strafeLeft' | 'strafeRight'

export type DriveAction =
  'sit' | 'reset' | 'camera' | 'finish' | 'mute' | 'help' | 'settings' | RobotId

/** Both Shift keys count as this one. */
export const BOOST_CODE = 'ShiftLeft'

/** Physical keys, so the layout stays the same on AZERTY and other keyboards. */
export const DRIVE_KEYS: Readonly<Record<string, DriveKey>> = {
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'turnLeft',
  ArrowLeft: 'turnLeft',
  KeyD: 'turnRight',
  ArrowRight: 'turnRight',
  KeyQ: 'strafeLeft',
  KeyE: 'strafeRight',
}

export const ACTION_KEYS: Readonly<Record<string, DriveAction>> = {
  Space: 'sit',
  KeyR: 'reset',
  KeyF: 'finish',
  KeyC: 'camera',
  KeyM: 'mute',
  KeyH: 'help',
  KeyO: 'settings',
  Digit1: 'mega',
  Digit2: 'orbit',
  Digit3: 'scout',
  Digit4: 'rex',
  Digit5: 'strider',
  Digit6: 'buggy',
  Digit7: 'titan',
  Digit8: 'pinch',
  Digit9: 'pico',
}
