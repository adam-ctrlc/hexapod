<script setup lang="ts">
const emit = defineEmits<{
  /** Both run from -1 to 1. Right and up are positive. */
  move: [x: number, y: number]
}>()

/** The knob moves this far from the middle, as a share of the base's width. */
const REACH = 0.3

const base = useTemplateRef<HTMLElement>('base')
const x = shallowRef(0)
const y = shallowRef(0)
const held = shallowRef(false)

const knobStyle = computed(() => ({
  left: `${50 + x.value * REACH * 100}%`,
  top: `${50 - y.value * REACH * 100}%`,
}))

function setPosition(nextX: number, nextY: number): void {
  x.value = nextX
  y.value = nextY
  emit('move', nextX, nextY)
}

function follow(event: PointerEvent): void {
  if (!held.value || !base.value) {
    return
  }

  const { left, top, width, height } = base.value.getBoundingClientRect()
  const offsetX = (event.clientX - left - width / 2) / (width * REACH)
  const offsetY = (top + height / 2 - event.clientY) / (height * REACH)
  // The knob stays inside its circle, however far the thumb goes.
  const scale = 1 / Math.max(1, Math.hypot(offsetX, offsetY))
  setPosition(offsetX * scale, offsetY * scale)
}

function grab(event: PointerEvent): void {
  if (event.button !== 0 || held.value) {
    return
  }

  base.value?.setPointerCapture(event.pointerId)
  held.value = true
  follow(event)
}

function release(): void {
  if (held.value) {
    held.value = false
    setPosition(0, 0)
  }
}

onBeforeUnmount(release)
</script>

<template>
  <div
    ref="base"
    role="group"
    aria-label="Joystick. Push up or down to walk, and to the side to turn"
    :data-held="held || undefined"
    class="group/stick relative size-34 touch-none rounded-full border bg-card/85 select-none"
    @pointerdown="grab"
    @pointermove="follow"
    @pointerup="release"
    @pointercancel="release"
    @lostpointercapture="release"
    @contextmenu.prevent
  >
    <svg
      viewBox="0 0 100 100"
      class="absolute inset-0 fill-none stroke-muted-foreground/55 stroke-[2.5]"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M45 12 50 7l5 5" />
      <path d="M45 88l5 5 5-5" />
      <path d="M11 55c0-5 2-8 7-8M14.5 43.5 18 47l-3.500 3.500" transform="matrix(-1 0 0 1 25 0)" />
      <path d="M11 55c0-5 2-8 7-8M14.5 43.5 18 47l-3.500 3.500" transform="translate(75 0)" />
    </svg>
    <span
      :style="knobStyle"
      class="absolute size-14 -translate-1/2 rounded-full bg-keycap-side pb-1 transition-[top,left,background-color] duration-150 group-data-held/stick:bg-[color-mix(in_oklab,var(--primary)_78%,black)] group-data-held/stick:duration-0"
    >
      <span
        class="block size-full rounded-full bg-keycap bg-linear-to-b from-white/15 to-black/4 transition-colors duration-75 group-data-held/stick:bg-primary"
      />
    </span>
  </div>
</template>
