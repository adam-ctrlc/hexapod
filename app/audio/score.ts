import type { LegId } from '~/sim/robots'

/**
 * The timing and the chords of the music. They must match `tools/make_sounds.py`, which
 * makes the sound files.
 */
const BEATS_PER_MINUTE = 84
const BAR_SECONDS = 240 / BEATS_PER_MINUTE
const BARS = 16

/** Both loop files repeat themselves for this long at each end. */
export const LOOP_PADDING = 0.25
export const MUSIC_SECONDS = BARS * BAR_SECONDS
export const MOTOR_SECONDS = 1

/** One chord per bar, as MIDI note numbers. */
const CHORDS: readonly Uint8Array[] = [
  Uint8Array.of(57, 60, 64, 67),
  Uint8Array.of(55, 59, 62, 64),
  Uint8Array.of(53, 57, 60, 64),
  Uint8Array.of(55, 59, 62, 64),
  Uint8Array.of(57, 60, 64, 67),
  Uint8Array.of(55, 59, 62, 67),
  Uint8Array.of(55, 60, 64, 67),
  Uint8Array.of(55, 59, 62, 69),
]

/** The two sets of legs that step together in the tripod gait each get their own notes. */
const LEG_TONES: Readonly<Record<LegId, { readonly tone: number; readonly octave: number }>> = {
  L1: { tone: 2, octave: 1 },
  R2: { tone: 0, octave: 1 },
  L3: { tone: 1, octave: 0 },
  R1: { tone: 3, octave: 1 },
  L2: { tone: 1, octave: 1 },
  R3: { tone: 2, octave: 0 },
}

/** The MIDI note that a leg plays at a moment in the music, so steps always fit the chord. */
export function stepNote(leg: LegId, musicSeconds: number): number {
  const chord = CHORDS[Math.floor(musicSeconds / BAR_SECONDS) % CHORDS.length]
  const { tone, octave } = LEG_TONES[leg]

  return (chord?.[tone] ?? 60) + 12 * octave
}
