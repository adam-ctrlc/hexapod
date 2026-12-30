import { useEventListener } from '@vueuse/core'

import { ACTION_KEYS, BOOST_CODE, DRIVE_KEYS } from '~/lib/drive-keys'
import type { DriveAction, DriveKey } from '~/lib/drive-keys'
import type { DriveCommand } from '~/sim/robot-sim'

const STICK_DEAD_ZONE = 0.15
const GAMEPAD_SIT_BUTTON = 0
const GAMEPAD_BOOST_BUTTON = 5

/** Dialogs and menus use the arrow keys and Space themselves. */
const POPUPS = '[role=dialog], [role=menu]'

function readStick(value: number | undefined): number {
  const amount = value ?? 0
  const size = Math.abs(amount)

  if (size < STICK_DEAD_ZONE) {
    return 0
  }

  return Math.sign(amount) * Math.min(1, (size - STICK_DEAD_ZONE) / (1 - STICK_DEAD_ZONE))
}

function clampAxis(value: number): number {
  return Math.min(1, Math.max(-1, value))
}

/** Merges the keyboard, the on-screen keys and a gamepad into one drive command. */
export function useDriveInput(onAction: (action: DriveAction) => void) {
  /** Codes of all keys held down now, on the real keyboard or on the screen. */
  const heldKeys = shallowRef<ReadonlySet<string>>(new Set())

  const directions = computed(() => {
    const held = new Set<DriveKey>()

    for (const code of heldKeys.value) {
      const direction = DRIVE_KEYS[code]

      if (direction) {
        held.add(direction)
      }
    }

    return held
  })

  const command: DriveCommand = { forward: 0, strafe: 0, turn: 0, boost: false }
  let gamepadSit = false
  /** Where the joystick on the screen is. Right and up are positive. */
  let stickX = 0
  let stickY = 0

  function moveStick(x: number, y: number): void {
    stickX = readStick(x)
    stickY = readStick(y)
  }

  function pressKey(code: string): void {
    if (heldKeys.value.has(code)) {
      return
    }

    heldKeys.value = new Set(heldKeys.value).add(code)
    const action = ACTION_KEYS[code]

    if (action) {
      onAction(action)
    }
  }

  function releaseKey(code: string): void {
    if (heldKeys.value.has(code)) {
      const next = new Set(heldKeys.value)
      next.delete(code)
      heldKeys.value = next
    }
  }

  function releaseAll(): void {
    heldKeys.value = new Set()
    moveStick(0, 0)
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Shift') {
      pressKey(BOOST_CODE)
      return
    }

    if (event.ctrlKey || event.metaKey || event.altKey) {
      return
    }

    const target = event.target instanceof Element ? event.target : null
    const isDrive = event.code in DRIVE_KEYS

    const isMute = ACTION_KEYS[event.code] === 'mute'

    if ((target?.closest(POPUPS) && !isMute) || !(isDrive || event.code in ACTION_KEYS)) {
      return
    }

    // Space on a focused button presses that button.
    if (event.code === 'Space' && target?.closest('button, a')) {
      return
    }

    event.preventDefault()

    if (!event.repeat) {
      pressKey(event.code)
    }
  }

  function handleKeyUp(event: KeyboardEvent): void {
    // macOS sends no key up for keys that are released while Command is held.
    if (event.key === 'Meta') {
      releaseAll()
      return
    }

    releaseKey(event.key === 'Shift' ? BOOST_CODE : event.code)
  }

  /** After a mouse or touch press, gives the keyboard back to the robot. */
  function handlePointerUp(): void {
    requestAnimationFrame(() => {
      const active = document.activeElement

      if (active instanceof HTMLElement && active !== document.body && !active.closest(POPUPS)) {
        active.blur()
      }
    })
  }

  function readGamepad(): void {
    const gamepad = navigator.getGamepads().find((candidate) => candidate?.connected)

    if (!gamepad) {
      return
    }

    command.strafe = clampAxis(command.strafe + readStick(gamepad.axes[0]))
    command.forward = clampAxis(command.forward - readStick(gamepad.axes[1]))
    command.turn = clampAxis(command.turn - readStick(gamepad.axes[2]))
    command.boost ||= gamepad.buttons[GAMEPAD_BOOST_BUTTON]?.pressed ?? false

    const sit = gamepad.buttons[GAMEPAD_SIT_BUTTON]?.pressed ?? false

    if (sit && !gamepadSit) {
      onAction('sit')
    }

    gamepadSit = sit
  }

  /** Called once per frame. It fills and returns the same object every time. */
  function readCommand(): DriveCommand {
    const held = directions.value
    const axis = (positive: DriveKey, negative: DriveKey): number =>
      Number(held.has(positive)) - Number(held.has(negative))

    command.forward = clampAxis(axis('forward', 'back') + stickY)
    command.strafe = axis('strafeRight', 'strafeLeft')
    command.turn = clampAxis(axis('turnLeft', 'turnRight') - stickX)
    command.boost = heldKeys.value.has(BOOST_CODE)
    readGamepad()

    return command
  }

  useEventListener(window, 'keydown', handleKeyDown)
  useEventListener(window, 'keyup', handleKeyUp)
  useEventListener(window, 'pointerup', handlePointerUp)
  useEventListener(window, 'blur', releaseAll)
  useEventListener(document, 'visibilitychange', releaseAll)

  return { heldKeys, pressKey, releaseKey, moveStick, readCommand }
}
