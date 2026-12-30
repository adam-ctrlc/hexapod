import type { PropKind } from '~/sim/courses'
import type { RobotSim, Leg } from '~/sim/robot-sim'
import { heaviness } from '~/sim/robots'

import { LOOP_PADDING, MOTOR_SECONDS, MUSIC_SECONDS, stepNote } from './score'

export const STEP_SOUNDS = ['off', 'taps', 'notes'] as const

/** `taps` plays the steps as feet on a wooden floor, and `notes` as music. */
export type StepSound = (typeof STEP_SOUNDS)[number]

export interface SoundSettings {
  /** Silences everything and keeps the other settings for later. */
  muted: boolean
  musicOn: boolean
  /** Volume of the music from 0 to 1. */
  music: number
  effectsOn: boolean
  /** Volume of everything else from 0 to 1. */
  effects: number
  steps: StepSound
}

const EFFECT_NAMES = [
  'step-1',
  'step-2',
  'step-3',
  'note',
  'wood',
  'plastic',
  'tin',
  'ball',
  'splash',
  'squeak',
  'bump',
  'stand',
  'sit',
  'switch',
  'motor',
] as const

type EffectName = (typeof EFFECT_NAMES)[number]
type SoundName = EffectName | 'music'

const TAPS = ['step-1', 'step-2', 'step-3'] as const satisfies readonly EffectName[]

const IMPACT_SOUNDS: Readonly<Record<PropKind, { name: EffectName; rate: number }>> = {
  tennisBall: { name: 'ball', rate: 1.5 },
  beachBall: { name: 'ball', rate: 0.8 },
  cube: { name: 'wood', rate: 1 },
  cone: { name: 'plastic', rate: 0.6 },
  can: { name: 'tin', rate: 1 },
  domino: { name: 'plastic', rate: 1.15 },
  bottle: { name: 'plastic', rate: 0.5 },
  cup: { name: 'plastic', rate: 1.5 },
  carton: { name: 'wood', rate: 0.6 },
  fruit: { name: 'ball', rate: 1.2 },
  duck: { name: 'squeak', rate: 1 },
  barrel: { name: 'tin', rate: 0.5 },
  tire: { name: 'ball', rate: 0.65 },
}

/** The note that the `note` file was made with. */
const NOTE_PITCH = 72

/** The same thing hitting twice within this time sounds like one hit. */
const REPEAT_SECONDS = 0.04
const VOLUME_RESPONSE = 0.06

/** Joint speed at which the servos are at their loudest, in radians per second for one leg. */
const FULL_MOTOR_SPEED = 5

interface PlayOptions {
  readonly volume?: number
  readonly rate?: number
  /** From -1 on the left to 1 on the right. */
  readonly pan?: number
}

function jointSum({ angles }: Leg): number {
  return angles.coxa + angles.femur * 1.7 + angles.tibia * 2.3
}

/**
 * Plays the music and the sounds of the robot. Browsers only allow sound after the first key
 * or click, so nothing loads before `unlock`.
 */
export class SoundBoard {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private musicGain: GainNode | null = null
  private effectsGain: GainNode | null = null
  private motorGain: GainNode | null = null
  private motor: AudioBufferSourceNode | null = null
  private musicStart = 0
  private musicRequested = false
  private disposed = false

  private readonly buffers = new Map<SoundName, AudioBuffer>()
  private readonly lastPlayed = new Map<EffectName, number>()

  private sim: RobotSim | null = null
  private wasBlocked = false
  private readonly wasUp = new Uint8Array(6)
  private readonly wasWet = new Uint8Array(6)
  private readonly joints = new Float64Array(6)
  private lastStep = 0

  constructor(private settings: Readonly<SoundSettings>) {}

  /** Call this on a key press or a click. It is safe to call it again. */
  unlock(): void {
    if (this.disposed || this.settings.muted || !navigator.userActivation.hasBeenActive) {
      return
    }

    if (!this.context) {
      this.start()
    } else if (this.context.state === 'suspended' && !document.hidden) {
      void this.context.resume()
    }
  }

  configure(settings: Readonly<SoundSettings>): void {
    this.settings = settings
    this.applyVolumes()
    this.requestMusic()
  }

  /** Pauses everything while the page is in the background. */
  setHidden(hidden: boolean): void {
    if (this.context) {
      void (hidden ? this.context.suspend() : this.context.resume())
    }
  }

  dispose(): void {
    this.disposed = true
    void this.context?.close()
    this.context = null
  }

  play(name: EffectName, { volume = 1, rate = 1, pan = 0 }: PlayOptions = {}): void {
    const buffer = this.buffers.get(name)

    if (
      !this.context ||
      !this.effectsGain ||
      !buffer ||
      !this.settings.effectsOn ||
      this.settings.muted
    ) {
      return
    }

    const source = this.context.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate

    const gain = this.context.createGain()
    gain.gain.value = volume

    const panner = this.context.createStereoPanner()
    panner.pan.value = pan

    source.connect(gain).connect(panner).connect(this.effectsGain)
    source.start()
  }

  /** Something loose was hit. `strength` goes from 0 to 1. */
  impact(kind: PropKind, strength: number): void {
    const { name, rate } = IMPACT_SOUNDS[kind]
    const now = this.context?.currentTime ?? 0

    if (now - (this.lastPlayed.get(name) ?? -1) < REPEAT_SECONDS) {
      return
    }

    this.lastPlayed.set(name, now)
    this.play(name, {
      volume: 0.12 + strength * 0.6,
      rate: rate * (0.94 + Math.random() * 0.12),
      pan: Math.random() * 0.5 - 0.25,
    })
  }

  /** Listens to the robot after every step: feet that land, moving servos and bumps. */
  follow(sim: RobotSim, seconds: number): void {
    const dt = seconds - this.lastStep
    this.lastStep = seconds

    if (sim !== this.sim) {
      this.sim = sim
      this.wasBlocked = sim.blocked
      sim.legs.forEach((leg, index) => {
        this.wasUp[index] = Number(leg.swing >= 0)
        this.wasWet[index] = Number(leg.spill !== null)
        this.joints[index] = jointSum(leg)
      })
      return
    }

    let travel = 0

    sim.legs.forEach((leg, index) => {
      const isUp = leg.swing >= 0

      const landed = this.wasUp[index] === 1 && !isUp
      const isWet = leg.spill !== null

      if (isWet && (landed || (sim.spec.wheels && this.wasWet[index] === 0))) {
        this.splash(sim)
      } else if (landed) {
        this.land(leg, sim)
      }

      this.wasWet[index] = Number(isWet)

      const joints = jointSum(leg)
      travel += Math.abs(joints - (this.joints[index] ?? joints))
      this.wasUp[index] = Number(isUp)
      this.joints[index] = joints
    })

    if (sim.blocked && !this.wasBlocked) {
      this.play('bump', { volume: 0.5, rate: 1 / heaviness(sim.spec) })
    }

    this.wasBlocked = sim.blocked
    const jointSpeed = dt > 0 ? travel / dt / sim.legs.length : 0
    const { wheels } = sim.spec
    this.driveMotor(wheels ? (sim.speed / wheels.topSpeed) * FULL_MOTOR_SPEED : jointSpeed, sim)
  }

  private splash({ spec }: RobotSim): void {
    const weight = heaviness(spec)
    this.play('splash', {
      volume: 0.4 * weight,
      rate: (0.9 + Math.random() * 0.3) / weight,
      pan: Math.random() * 0.4 - 0.2,
    })
  }

  private land(leg: Leg, sim: RobotSim): void {
    if (this.settings.steps === 'off') {
      return
    }

    const weight = heaviness(sim.spec)
    const pan = Math.sign(leg.mount.z) * 0.35
    const tap = TAPS[Math.floor(Math.random() * TAPS.length)] ?? 'step-1'
    const withNotes = this.settings.steps === 'notes'

    this.play(tap, {
      volume: (withNotes ? 0.3 : 0.55) * weight,
      rate: (0.95 + Math.random() * 0.1) / weight,
      pan,
    })

    if (withNotes) {
      const elapsed = Math.max(0, (this.context?.currentTime ?? 0) - this.musicStart)
      const note = stepNote(leg.mount.id, elapsed % MUSIC_SECONDS)
      this.play('note', { volume: 0.26, rate: 2 ** ((note - NOTE_PITCH) / 12), pan })
    }
  }

  private driveMotor(jointSpeed: number, { spec }: RobotSim): void {
    if (!this.context || !this.motorGain || !this.motor) {
      return
    }

    const now = this.context.currentTime
    const effort = Math.min(1, jointSpeed / FULL_MOTOR_SPEED)
    const rate = (0.75 + effort * 0.7) / heaviness(spec)
    this.motorGain.gain.setTargetAtTime(effort * 0.09, now, VOLUME_RESPONSE)
    this.motor.playbackRate.setTargetAtTime(rate, now, VOLUME_RESPONSE)
  }

  private start(): void {
    const context = new AudioContext()
    const limiter = context.createDynamicsCompressor()
    limiter.threshold.value = -10
    limiter.ratio.value = 6

    this.context = context
    this.master = context.createGain()
    this.musicGain = context.createGain()
    this.effectsGain = context.createGain()
    this.motorGain = context.createGain()
    this.motorGain.gain.value = 0

    this.musicGain.connect(this.master)
    this.motorGain.connect(this.effectsGain)
    this.effectsGain.connect(this.master)
    this.master.connect(limiter).connect(context.destination)
    this.applyVolumes()

    // Effects first: they are small, and the first step should already make a sound.
    void Promise.all(EFFECT_NAMES.map((name) => this.load(context, name))).then(() => {
      if (this.motorGain) {
        this.motor = this.loop('motor', MOTOR_SECONDS, this.motorGain)
      }
    })
    this.requestMusic()
  }

  /** The music is the largest file, so it only loads for people who want to hear it. */
  private requestMusic(): void {
    const { context } = this

    if (!context || this.musicRequested || this.settings.muted || !this.settings.musicOn) {
      return
    }

    this.musicRequested = true
    void this.load(context, 'music').then(() => {
      if (this.musicGain && this.loop('music', MUSIC_SECONDS, this.musicGain)) {
        this.musicStart = context.currentTime
      }
    })
  }

  private async load(context: AudioContext, name: SoundName): Promise<void> {
    try {
      const response = await fetch(`/sounds/${name}.m4a`)

      if (!response.ok) {
        throw new Error(`The server answered ${response.status}`)
      }

      this.buffers.set(name, await context.decodeAudioData(await response.arrayBuffer()))
    } catch (error) {
      if (!this.disposed) {
        console.warn(`The sound "${name}" could not be loaded.`, error)
      }
    }
  }

  private loop(name: SoundName, length: number, output: GainNode): AudioBufferSourceNode | null {
    const buffer = this.buffers.get(name)

    if (!this.context || !buffer || this.disposed) {
      return null
    }

    const source = this.context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.loopStart = LOOP_PADDING
    source.loopEnd = LOOP_PADDING + length
    source.connect(output)
    source.start(0, LOOP_PADDING)

    return source
  }

  private applyVolumes(): void {
    if (!this.context) {
      return
    }

    const now = this.context.currentTime
    const { muted, musicOn, music, effectsOn, effects } = this.settings
    const musicVolume = musicOn ? music * music * 0.7 : 0
    const effectsVolume = effectsOn ? effects * effects : 0
    this.master?.gain.setTargetAtTime(muted ? 0 : 1, now, VOLUME_RESPONSE)
    // Loudness is not linear, so a squared volume feels even along the slider.
    this.musicGain?.gain.setTargetAtTime(musicVolume, now, VOLUME_RESPONSE)
    this.effectsGain?.gain.setTargetAtTime(effectsVolume, now, VOLUME_RESPONSE)
  }
}
