<script setup lang="ts">
import type { FootState } from '~/composables/useHexapod'
import { neutralFoot, ROBOTS } from '~/sim/robots'
import type { RobotId } from '~/sim/robots'

const { robot, feet = undefined } = defineProps<{
  robot: RobotId
  /** Without this, all feet are shown as standing. */
  feet?: readonly FootState[]
}>()

/** The robot from above with its front at the top. Every robot fills the same space. */
const VIEW_RADIUS = 27

/** A box with cut corners, for robots whose legs do not outline the body. */
const OVAL = [
  [-0.6, -1],
  [0.6, -1],
  [1, -0.8],
  [1, 0.8],
  [0.6, 1],
  [-0.6, 1],
  [-1, 0.8],
  [-1, -0.8],
] as const

const shape = computed(() => {
  const spec = ROBOTS[robot]
  const legs = spec.mounts.map((mount) => {
    const foot = neutralFoot(spec, mount)
    return { id: mount.id, hipX: mount.z, hipY: -mount.x, footX: foot.z, footY: -foot.x }
  })
  const size = spec.body
  const furthest = Math.max(
    size ? size.length / 2 + 3 : 0,
    ...legs.flatMap(({ footX, footY }) => [Math.abs(footX), Math.abs(footY)]),
  )
  const scale = (VIEW_RADIUS - 4) / furthest

  // The left legs run from front to back, so the right ones close the outline in reverse.
  const half = legs.length / 2
  const outline = size
    ? OVAL.map(([x, y]) => [(x * size.width) / 2, (y * size.length) / 2] as const)
    : [...legs.slice(0, half), ...legs.slice(half).reverse()].map(
        ({ hipX, hipY }) => [hipX, hipY] as const,
      )
  const body = outline
    .map(([x, y]) => `${(x * scale).toFixed(1)},${(y * scale).toFixed(1)}`)
    .join(' ')
  const front = Math.min(...outline.map(([, y]) => y)) * scale

  return {
    body,
    nose: `M-2.6 ${front - 1.6} 0 ${front - 4.8} 2.6 ${front - 1.6}Z`,
    legs: legs.map(({ id, hipX, hipY, footX, footY }) => ({
      id,
      hipX: hipX * scale,
      hipY: hipY * scale,
      footX: footX * scale,
      footY: footY * scale,
    })),
  }
})

const legs = computed(() =>
  shape.value.legs.map((leg) => {
    const foot = feet?.find(({ id }) => id === leg.id)
    const load = foot?.load ?? 1 / 6
    // A third of the weight, the most that a tripod step puts on one foot, fills the pad.
    return { ...leg, down: foot?.down ?? true, radius: 1.6 + Math.min(1, load * 3) * 1.8 }
  }),
)

const summary = computed(() => {
  const count = legs.value.filter(({ down }) => down).length
  return `${count} of ${legs.value.length} feet on the floor`
})
</script>

<template>
  <svg viewBox="-27 -26 54 52" role="img" :aria-label="summary">
    <g class="fill-muted-foreground/35 stroke-transparent">
      <polygon :points="shape.body" />
      <path :d="shape.nose" />
    </g>
    <g v-for="leg in legs" :key="leg.id">
      <line
        :x1="leg.hipX"
        :y1="leg.hipY"
        :x2="leg.footX"
        :y2="leg.footY"
        class="stroke-muted-foreground/45"
        stroke-width="1.6"
        stroke-linecap="round"
      />
      <circle
        :cx="leg.footX"
        :cy="leg.footY"
        :r="leg.down ? leg.radius : 2.2"
        :class="leg.down ? 'fill-primary' : 'fill-card stroke-muted-foreground'"
        stroke-width="1"
      />
    </g>
  </svg>
</template>
