import { useEventListener, useResizeObserver } from '@vueuse/core'
import type { Ref, ShallowRef } from 'vue'

import { SoundBoard } from '~/audio/sound-board'
import type { DriveAction } from '~/lib/drive-keys'
import { CAMERA_MODES } from '~/scene/camera-rig'
import type { ViewInsets } from '~/scene/camera-rig'
import { Stage } from '~/scene/stage'
import type { SceneTheme } from '~/scene/stage'
import type { RobotSim } from '~/sim/robot-sim'
import { heaviness } from '~/sim/robots'
import type { LegId, RobotId } from '~/sim/robots'
import { readServos } from '~/sim/servos'
import { Squad } from '~/sim/squad'

export interface FootState {
  readonly id: LegId
  readonly down: boolean
  readonly load: number
}

export interface Telemetry {
  readonly robot: RobotId
  readonly status: string
  /** cm/s */
  readonly speed: number
  /** Degrees clockwise from the starting direction, from 0 to 359. */
  readonly heading: number
  /** cm */
  readonly distance: number
  readonly sitting: boolean
  readonly feet: readonly FootState[]
}

export type StageError = 'unsupported' | 'lost'

const TELEMETRY_INTERVAL = 100
const DEGREES_PER_RADIAN = 180 / Math.PI

function describeMotion(sim: RobotSim): string {
  const forward = sim.forwardSpeed
  const strafe = sim.strafeSpeed

  const isRolling = sim.spec.wheels !== undefined

  if (sim.blocked) {
    return 'Blocked'
  }

  if (sim.pushing) {
    return 'Pushing'
  }

  if (sim.speed > 1) {
    const isSideways = Math.abs(strafe) > Math.abs(forward)
    const move = isRolling ? 'Driving' : 'Walking'
    const slide = isRolling ? 'Sliding' : 'Stepping'
    const sideways = strafe > 0 ? `${slide} right` : `${slide} left`
    const straight = forward > 0 ? `${move} forward` : `${move} back`
    return isSideways ? sideways : straight
  }

  if (Math.abs(sim.turnRate) > 0.05) {
    return sim.turnRate > 0 ? 'Turning left' : 'Turning right'
  }

  return sim.sitting ? 'Sitting' : 'Standing'
}

function readTelemetry(sim: RobotSim): Telemetry {
  const clockwise = Math.round(-sim.heading * DEGREES_PER_RADIAN)

  return {
    robot: sim.spec.id,
    status: describeMotion(sim),
    speed: sim.speed,
    heading: ((clockwise % 360) + 360) % 360,
    distance: sim.distance,
    sitting: sim.sitting,
    feet: sim.legs.map(({ mount, swing, load }) => ({ id: mount.id, down: swing < 0, load })),
  }
}

/** Connects the simulation, the 3D stage and the driver's input to the page. */
export function useHexapod(
  canvas: Readonly<ShallowRef<HTMLCanvasElement | null>>,
  insets: Readonly<Ref<ViewInsets>>,
  theme: Readonly<Ref<SceneTheme>>,
  onOpen: (dialog: 'help' | 'settings') => void,
) {
  const { settings, isDefault, restoreDefaults, silent, toggleMute } = useSettings()
  const squad = new Squad(settings.value.course, settings.value.robot)
  const sounds = new SoundBoard(settings.value)
  const telemetry = shallowRef(readTelemetry(squad.current))
  const stageError = shallowRef<StageError | null>(null)
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  let stage: Stage | null = null
  let lastTelemetry = 0

  // Reading 18 servos is only worth it while something on the page shows them.
  const servos = computed(() => {
    void telemetry.value
    return readServos(squad.current)
  })

  function updateTelemetry(): void {
    telemetry.value = readTelemetry(squad.current)
  }

  function handleFrame(): void {
    const now = performance.now()

    // The last frame before a rest always counts, so the page never shows an old value.
    if (squad.current.active && now - lastTelemetry < TELEMETRY_INTERVAL) {
      return
    }

    lastTelemetry = now
    updateTelemetry()
  }

  function toggleSit(): void {
    const sim = squad.current
    sim.sitting = !sim.sitting
    sounds.play(sim.sitting ? 'sit' : 'stand', {
      volume: 0.22,
      rate: 1 / heaviness(sim.spec),
    })
    updateTelemetry()
  }

  /** Puts all robots and everything that was knocked over back in place. */
  function reset(): void {
    squad.reset(settings.value.course)
    stage?.setCourse(settings.value.course)
    stage?.frame(true)
    updateTelemetry()
  }

  function selectRobot(id: RobotId): void {
    settings.value.robot = id
  }

  function nextCamera(): void {
    const index = CAMERA_MODES.indexOf(settings.value.camera)
    settings.value.camera = CAMERA_MODES[(index + 1) % CAMERA_MODES.length] ?? 'follow'
  }

  const actions: Readonly<Record<DriveAction, () => void>> = {
    sit: toggleSit,
    reset,
    camera: nextCamera,
    finish: () => {
      settings.value.finish = settings.value.finish === 'printed' ? 'load' : 'printed'
    },
    mute: toggleMute,
    mega: () => selectRobot('mega'),
    orbit: () => selectRobot('orbit'),
    scout: () => selectRobot('scout'),
    rex: () => selectRobot('rex'),
    strider: () => selectRobot('strider'),
    buggy: () => selectRobot('buggy'),
    titan: () => selectRobot('titan'),
    pinch: () => selectRobot('pinch'),
    pico: () => selectRobot('pico'),
    help: () => onOpen('help'),
    settings: () => onOpen('settings'),
  }

  const { heldKeys, pressKey, releaseKey, moveStick, readCommand } = useDriveInput((action) =>
    actions[action](),
  )

  function resize(): void {
    if (canvas.value && stage) {
      stage.resize(canvas.value.clientWidth, canvas.value.clientHeight, insets.value)
      stage.frame(true)
    }
  }

  onMounted(async () => {
    // Labels on the robots and the toys are drawn with the page's font.
    await Promise.allSettled([
      document.fonts.load('600 40px "Figtree Variable"'),
      document.fonts.load('500 22px "Figtree Variable"'),
    ])

    if (!canvas.value) {
      return
    }

    try {
      stage = new Stage({
        canvas: canvas.value,
        squad,
        readCommand,
        onStep: () => sounds.follow(squad.current, performance.now() / 1000),
        onFrame: handleFrame,
        onImpact: (kind, strength) => sounds.impact(kind, strength),
        onPickRobot: selectRobot,
        onContextLost: () => {
          stageError.value = 'lost'
        },
        reducedMotion: () => reducedMotion.matches,
      })
    } catch (error) {
      console.error('The 3D view could not start.', error)
      stageError.value = 'unsupported'
      return
    }

    stage.setTheme(theme.value)
    stage.setFinish(settings.value.finish)
    stage.setCameraMode(settings.value.camera)
    stage.setCourse(settings.value.course)
    resize()
    stage.start()
  })

  onBeforeUnmount(() => {
    stage?.dispose()
    stage = null
    sounds.dispose()
  })

  watch(
    settings,
    (value) => {
      const { gait, speed, stance, lift } = value
      squad.robots.forEach((sim) => {
        Object.assign(sim.settings, { gait, speed, stance, lift })
        sim.active = true
      })
      sounds.configure(value)
      sounds.unlock()
    },
    { deep: true, immediate: true },
  )
  watch(
    () => settings.value.robot,
    (id) => {
      squad.select(id)
      stage?.followCurrent()
      sounds.play('switch', { volume: 0.35 })
      updateTelemetry()
    },
  )
  watch(() => settings.value.course, reset)
  watch(
    () => settings.value.finish,
    (finish) => stage?.setFinish(finish),
  )
  watch(
    () => settings.value.camera,
    (mode) => stage?.setCameraMode(mode),
  )
  watch(theme, (value) => stage?.setTheme(value))
  watch(insets, resize)
  useResizeObserver(canvas, resize)

  // Browsers allow sound from the first key or click on.
  useEventListener(window, ['pointerup', 'keydown'], () => sounds.unlock())
  useEventListener(document, 'visibilitychange', () => sounds.setHidden(document.hidden))

  return {
    settings,
    isDefault,
    restoreDefaults,
    silent,
    toggleMute,
    telemetry,
    servos,
    stageError,
    heldKeys,
    pressKey,
    releaseKey,
    moveStick,
    reset,
  }
}
