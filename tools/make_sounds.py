# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.5.5"]
# ///
"""Makes every sound of the simulator from math alone, with no recordings.

Run it from the project folder. It needs ffmpeg on the PATH:

    uv run tools/make_sounds.py

Add names to make only those files, such as `splash squeak`.

The files go to public/sounds. The chords and the timing of the music must match
app/audio/score.ts, because the robots' steps play notes from the current chord.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
import wave
from collections.abc import Callable
from pathlib import Path
from typing import Final

import numpy as np
from numpy.typing import NDArray

type Signal = NDArray[np.float64]

RATE: Final = 44_100
OUTPUT: Final = Path(__file__).resolve().parent.parent / "public" / "sounds"

BEATS_PER_MINUTE: Final = 84
BEAT: Final = 60 / BEATS_PER_MINUTE
BAR: Final = BEAT * 4

# A loop file repeats itself for this long at both ends. An encoder may shift the audio by a
# few milliseconds, and the loop still has no gap when it starts and ends inside the padding.
LOOP_PADDING: Final = 0.25

random = np.random.default_rng(20_261_230)


def seconds(duration: float) -> Signal:
    return np.arange(round(duration * RATE), dtype=np.float64) / RATE


def pitch(note: float) -> float:
    """The frequency of a MIDI note number."""
    return 440.0 * 2.0 ** ((note - 69) / 12)


def fade(signal: Signal, start: float = 0.002, end: float = 0.01) -> Signal:
    """Softens both ends, so a sound never starts or stops with a click."""
    shaped = signal.copy()
    rise = min(round(start * RATE), shaped.size // 2)
    fall = min(round(end * RATE), shaped.size // 2)
    shaped[:rise] *= np.linspace(0, 1, rise, dtype=np.float64)
    shaped[shaped.size - fall :] *= np.linspace(1, 0, fall, dtype=np.float64)

    return shaped


def band(signal: Signal, low: float, high: float) -> Signal:
    """Keeps the frequencies between low and high, with soft edges."""
    spectrum = np.fft.rfft(signal)
    frequencies = np.fft.rfftfreq(signal.size, 1 / RATE)
    keep = 1 / (1 + (low / np.maximum(frequencies, 1e-3)) ** 6)
    keep *= 1 / (1 + (frequencies / high) ** 6)

    return np.fft.irfft(spectrum * keep, signal.size)


def noise(duration: float, low: float, high: float) -> Signal:
    raw = band(random.standard_normal(round(duration * RATE)), low, high)

    return raw / np.abs(raw).max()


def ring(duration: float, partials: list[tuple[float, float, float]]) -> Signal:
    """Adds up fading sine waves. Each partial is a frequency, a loudness and a decay time."""
    time = seconds(duration)
    signal = np.zeros(time.size, dtype=np.float64)

    for frequency, loudness, decay in partials:
        signal += loudness * np.sin(2 * np.pi * frequency * time) * np.exp(-time / decay)

    return signal


def sweep(duration: float, start: float, end: float, bend: float = 3.0) -> Signal:
    """The phase of a tone that glides from one frequency to another."""
    time = seconds(duration)
    frequency = end + (start - end) * np.exp(-time * bend / duration)

    return 2 * np.pi * np.cumsum(frequency) / RATE


# --- Instruments ---------------------------------------------------------------------------


def kalimba(note: float, duration: float = 1.6) -> Signal:
    base = pitch(note)
    tone = ring(
        duration,
        [(base, 1.0, 0.42), (base * 2.0, 0.16, 0.2), (base * 5.42, 0.14, 0.06)],
    )
    pluck = noise(duration, 1_800, 6_000) * np.exp(-seconds(duration) / 0.006)

    return fade(tone + 0.12 * pluck, 0.001, 0.08)


def electric_piano(note: float, duration: float) -> Signal:
    time = seconds(duration)
    base = pitch(note)
    bell = 0.35 * np.exp(-time / 0.12) * np.sin(2 * np.pi * base * 14 * time)
    warmth = (0.9 * np.exp(-time / 0.5) + 0.25) * np.sin(2 * np.pi * base * time)
    tone = np.sin(2 * np.pi * base * time + warmth + bell * 0.4)

    return fade(tone * np.exp(-time / 1.5), 0.006, 0.18)


def bass(note: float, duration: float) -> Signal:
    time = seconds(duration)
    base = pitch(note)
    tone = np.sin(2 * np.pi * base * time) + 0.28 * np.sin(4 * np.pi * base * time)

    return fade(np.tanh(1.5 * tone) * np.exp(-time / 0.9), 0.006, 0.06)


def kick() -> Signal:
    time = seconds(0.32)

    return fade(np.sin(sweep(0.32, 125, 44, 9)) * np.exp(-time / 0.1), 0.001, 0.05)


def snare() -> Signal:
    time = seconds(0.22)
    skin = np.sin(sweep(0.22, 230, 175)) * np.exp(-time / 0.045)

    return fade(0.5 * skin + 0.6 * noise(0.22, 1_100, 7_500) * np.exp(-time / 0.06), 0.001)


def hat(decay: float) -> Signal:
    time = seconds(0.12)

    return fade(noise(0.12, 7_000, 15_000) * np.exp(-time / decay), 0.001)


# --- Music ---------------------------------------------------------------------------------

# One chord per bar: a bass note and four notes above it.
CHORDS: Final[tuple[tuple[int, tuple[int, int, int, int]], ...]] = (
    (41, (57, 60, 64, 67)),  # F
    (40, (55, 59, 62, 64)),  # Em
    (38, (53, 57, 60, 64)),  # Dm
    (36, (55, 59, 62, 64)),  # C
    (41, (57, 60, 64, 67)),  # F
    (40, (55, 59, 62, 67)),  # Em
    (45, (55, 60, 64, 67)),  # Am
    (43, (55, 59, 62, 69)),  # G
)

# Melody notes as bar, beat and MIDI note.
MELODY: Final[tuple[tuple[int, float, int], ...]] = (
    (0, 0.0, 76), (0, 1.5, 79), (0, 2.5, 81),
    (1, 0.5, 79), (1, 2.0, 74), (1, 3.0, 76),
    (2, 0.0, 77), (2, 1.5, 76), (2, 2.5, 72),
    (3, 0.5, 74), (3, 2.0, 71), (3, 3.5, 67),
    (4, 0.0, 69), (4, 1.0, 72), (4, 2.5, 76),
    (5, 0.5, 74), (5, 2.0, 79),
    (6, 0.0, 76), (6, 1.5, 72), (6, 2.5, 74), (6, 3.5, 76),
    (7, 1.0, 74), (7, 2.5, 71),
    (8, 0.0, 84), (8, 1.5, 81), (8, 2.5, 79),
    (9, 0.5, 79), (9, 1.5, 76), (9, 3.0, 74),
    (10, 0.0, 77), (10, 1.0, 81), (10, 2.5, 76),
    (11, 0.5, 74), (11, 2.0, 76), (11, 3.5, 79),
    (12, 0.0, 81), (12, 1.5, 79), (12, 2.5, 76),
    (13, 0.5, 74), (13, 1.5, 71), (13, 3.0, 74),
    (14, 0.0, 72), (14, 1.5, 76), (14, 2.5, 79),
    (15, 0.5, 74), (15, 2.0, 71), (15, 3.0, 74),
)
BARS: Final = 16


class Mix:
    """A stereo loop. A sound that runs past the end goes on at the start."""

    def __init__(self, duration: float) -> None:
        self.samples: Signal = np.zeros((2, round(duration * RATE)), dtype=np.float64)

    def add(self, signal: Signal, at: float, volume: float, pan: float = 0.0) -> None:
        length = self.samples.shape[1]
        places = (np.arange(signal.size, dtype=np.int64) + round(at * RATE)) % length
        np.add.at(self.samples[0], places, signal * volume * np.sqrt((1 - pan) / 2))
        np.add.at(self.samples[1], places, signal * volume * np.sqrt((1 + pan) / 2))

    def with_reverb(self, amount: float, decay: float) -> Signal:
        """Folds the whole loop with a fading noise. The FFT wraps around, so the loop holds."""
        length = self.samples.shape[1]
        time = seconds(length / RATE)
        wet = np.empty_like(self.samples)

        for side in range(2):
            tail = random.standard_normal(length) * np.exp(-time / decay)
            tail = band(tail, 250, 5_000)
            tail /= np.sqrt(np.sum(tail**2))
            spectrum = np.fft.rfft(self.samples[side]) * np.fft.rfft(tail)
            wet[side] = np.fft.irfft(spectrum, length)

        return self.samples + amount * wet


def make_music() -> Signal:
    drums = Mix(BARS * BAR)
    tones = Mix(BARS * BAR)

    for bar in range(BARS):
        start = bar * BAR
        root, chord = CHORDS[bar % len(CHORDS)]

        # Chords land on the first beat, then once more just before the third.
        for order, note in enumerate(chord):
            spread = order * 0.012
            pan = -0.45 + order * 0.3
            tones.add(electric_piano(note, BEAT * 2.4), start + spread, 0.13, pan)
            tones.add(electric_piano(note, BEAT * 1.6), start + BEAT * 2.5 + spread, 0.085, pan)

        tones.add(bass(root, BEAT * 1.4), start, 0.36)
        tones.add(bass(root, BEAT * 0.6), start + BEAT * 1.75, 0.22)
        tones.add(bass(root + 7, BEAT * 0.9), start + BEAT * 2.5, 0.28)

        for beat in (0.0, 1.75, 2.5):
            drums.add(kick(), start + beat * BEAT, 0.5 if beat == 0 else 0.36)

        for beat in (1.0, 3.0):
            drums.add(snare(), start + beat * BEAT + 0.012, 0.17)

        # The second of every two hats comes late, which gives the beat its swing.
        for eighth in range(8):
            late = 0.09 * BEAT if eighth % 2 else 0.0
            loudness = 0.05 if eighth % 2 else 0.075
            drums.add(hat(0.018), start + eighth * BEAT / 2 + late, loudness, 0.25)

    for bar, beat, note in MELODY:
        at = bar * BAR + beat * BEAT
        tones.add(kalimba(note), at, 0.2, 0.2)
        tones.add(kalimba(note), at + BEAT * 0.75, 0.06, -0.5)
        tones.add(kalimba(note), at + BEAT * 1.5, 0.025, 0.5)

    mixed = tones.with_reverb(0.3, 0.55) + drums.with_reverb(0.08, 0.25)

    return np.tanh(mixed * 1.25)


# --- Effects -------------------------------------------------------------------------------


def make_step(variant: int) -> Signal:
    """A rubber foot on a wooden floor: a short click over a hollow knock."""
    body = 172 + variant * 13
    knock = ring(0.2, [(body, 0.9, 0.032), (body * 2.32, 0.4, 0.018), (body * 4.1, 0.16, 0.01)])
    time = seconds(0.2)
    click = noise(0.2, 1_500, 5_500) * np.exp(-time / 0.004)
    scuff = noise(0.2, 500, 2_400) * np.exp(-time / 0.022)

    return fade(knock + 0.4 * click + 0.12 * scuff, 0.0008, 0.05)


def make_motor() -> Signal:
    """One second of servo whine that repeats without a seam: only whole frequencies."""
    time = seconds(1.0)
    wobble = 0.35 * np.sin(2 * np.pi * 7 * time)
    whine = np.zeros(time.size, dtype=np.float64)

    for harmonic, loudness in ((1, 0.5), (2, 1.0), (3, 0.45), (5, 0.3), (8, 0.16), (11, 0.08)):
        whine += loudness * np.sin(2 * np.pi * 96 * harmonic * time + wobble * harmonic)

    gears = band(random.standard_normal(time.size), 900, 3_200)
    gears *= 0.6 + 0.4 * np.sign(np.sin(2 * np.pi * 96 * time))

    return whine + 1.1 * gears / np.abs(gears).max()


def make_wood() -> Signal:
    return fade(
        ring(0.25, [(620, 0.9, 0.028), (1_480, 0.5, 0.016), (2_650, 0.2, 0.009)])
        + 0.25 * noise(0.25, 1_500, 6_000) * np.exp(-seconds(0.25) / 0.004),
        0.0006,
    )


def make_plastic() -> Signal:
    return fade(
        ring(0.16, [(1_350, 0.7, 0.014), (2_900, 0.5, 0.009), (4_700, 0.25, 0.006)])
        + 0.35 * noise(0.16, 2_500, 9_000) * np.exp(-seconds(0.16) / 0.003),
        0.0005,
    )


def make_tin() -> Signal:
    return fade(
        ring(
            0.7,
            [(870, 0.6, 0.12), (1_390, 0.5, 0.16), (2_260, 0.4, 0.1), (3_740, 0.25, 0.07)],
        )
        + 0.3 * noise(0.7, 2_000, 8_000) * np.exp(-seconds(0.7) / 0.005),
        0.0005,
        0.1,
    )


def make_ball() -> Signal:
    time = seconds(0.3)
    thump = np.sin(sweep(0.3, 210, 105, 5)) * np.exp(-time / 0.05)

    return fade(thump + 0.12 * noise(0.3, 400, 1_800) * np.exp(-time / 0.012), 0.001, 0.05)


def make_splash() -> Signal:
    """A foot in shallow water: a wet slap, then a few drops that fall back."""
    duration = 0.55
    time = seconds(duration)
    slap = noise(duration, 700, 6_500) * np.exp(-time / 0.045)
    wash = noise(duration, 350, 2_600) * np.exp(-time / 0.13) * np.minimum(time / 0.02, 1)
    signal = 0.75 * slap + 0.6 * wash

    # Every drop traps a bubble of air, and its pitch rises while the bubble gets smaller.
    for _ in range(7):
        length = 0.05 + random.random() * 0.05
        start = 500 + random.random() * 900
        drop = np.sin(sweep(length, start, start * 1.8)) * np.exp(-seconds(length) / 0.016)
        first = round((0.05 + random.random() * 0.35) * RATE)
        signal[first : first + drop.size] += (0.15 + random.random() * 0.2) * drop

    return fade(signal, 0.002, 0.08)


def make_squeak() -> Signal:
    """A rubber duck: air rushes through a small whistle, first in and then out."""
    parts: list[Signal] = []

    for start, end, length in ((900, 1_350, 0.12), (1_250, 820, 0.16)):
        phase = sweep(length, start, end)
        reed = np.sin(phase) + 0.45 * np.sin(2 * phase) + 0.3 * np.sin(3 * phase)
        air = 0.12 * noise(length, 1_500, 6_000)
        shape = np.sin(np.pi * seconds(length) / length) ** 0.6
        parts.append(fade((reed + air) * shape, 0.004, 0.02))
        parts.append(np.zeros(round(0.025 * RATE), dtype=np.float64))

    return np.concatenate(parts)


def make_bump() -> Signal:
    time = seconds(0.4)
    thud = np.sin(sweep(0.4, 130, 58, 5)) * np.exp(-time / 0.09)
    rattle = ring(0.4, [(410, 0.25, 0.05), (735, 0.16, 0.035)])

    return fade(thud + rattle + 0.2 * noise(0.4, 300, 1_500) * np.exp(-time / 0.02), 0.001, 0.08)


def make_glide(start: float, end: float) -> Signal:
    """All servos move together when the robot stands up or sits down."""
    duration = 0.75
    phase = sweep(duration, start, end, 2.2)
    whine = np.sin(phase) + 0.5 * np.sin(2 * phase) + 0.3 * np.sin(3 * phase)
    whine += 0.5 * noise(duration, 700, 2_600)

    return fade(whine * np.sin(np.pi * seconds(duration) / duration) ** 0.7, 0.03, 0.12)


def make_jingle(notes: tuple[int, ...]) -> Signal:
    gap = 0.085
    signal = np.zeros(round((gap * len(notes) + 1.1) * RATE), dtype=np.float64)

    for order, note in enumerate(notes):
        tone = kalimba(note, 1.0)
        start = round(order * gap * RATE)
        signal[start : start + tone.size] += tone

    return signal


# --- Files ---------------------------------------------------------------------------------


def pad_loop(loop: Signal) -> Signal:
    padding = round(LOOP_PADDING * RATE)

    return np.concatenate((loop[..., -padding:], loop, loop[..., :padding]), axis=-1)


def save(name: str, signal: Signal, bitrate: str = "96k", peak: float = 0.85) -> None:
    channels = np.atleast_2d(signal)
    scaled = channels / np.abs(channels).max() * peak
    samples = np.round(scaled * np.iinfo(np.int16).max).astype("<i2")
    target = OUTPUT / f"{name}.m4a"

    with tempfile.TemporaryDirectory() as folder:
        source = Path(folder) / f"{name}.wav"

        with wave.open(str(source), "wb") as file:
            file.setnchannels(samples.shape[0])
            file.setsampwidth(2)
            file.setframerate(RATE)
            file.writeframes(samples.T.tobytes())

        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", str(source)]
            + ["-map_metadata", "-1", "-c:a", "aac", "-b:a", bitrate, str(target)],
            check=True,
        )

    print(f"{target.name:<14} {samples.shape[1] / RATE:6.2f} s {target.stat().st_size / 1024:7.1f} kB")


EFFECTS: Final[dict[str, Callable[[], Signal]]] = {
    "step-1": lambda: make_step(0),
    "step-2": lambda: make_step(1),
    "step-3": lambda: make_step(2),
    "note": lambda: kalimba(72),
    "wood": make_wood,
    "plastic": make_plastic,
    "tin": make_tin,
    "ball": make_ball,
    "splash": make_splash,
    "squeak": make_squeak,
    "bump": make_bump,
    "stand": lambda: make_glide(150, 330),
    "sit": lambda: make_glide(330, 140),
    "switch": lambda: make_jingle((72, 76, 79, 84)),
}


def main() -> None:
    if shutil.which("ffmpeg") is None:
        sys.exit("ffmpeg is missing. It turns the sounds into small files that browsers can play.")

    OUTPUT.mkdir(parents=True, exist_ok=True)

    wanted = sys.argv[1:]

    if unknown := set(wanted) - EFFECTS.keys():
        sys.exit(f"There is no sound called {', '.join(sorted(unknown))}.")

    for name in wanted or EFFECTS:
        save(name, EFFECTS[name]())

    if wanted:
        return

    save("motor", pad_loop(make_motor()), peak=0.6)
    save("music", pad_loop(make_music()), bitrate="128k")


if __name__ == "__main__":
    main()
