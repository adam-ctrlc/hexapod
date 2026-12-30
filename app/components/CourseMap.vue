<script setup lang="ts">
import { COURSES } from '~/sim/courses'
import type { CourseId } from '~/sim/courses'
import { roadLine } from '~/sim/roads'
import type { Road } from '~/sim/roads'

const { course } = defineProps<{ course: CourseId }>()

const DEGREES = 180 / Math.PI

/** Free space around the outermost things, in cm. */
const MARGIN = 14
/** An empty course still shows this much floor around the robot. */
const FLOOR = { left: -90, right: 240, top: -80, bottom: 80 } as const
/** The robot and small things are drawn at their real size in a view of this width. */
const PLAIN_WIDTH = 480

function roadPath(road: Road): string {
  const line = roadLine(road)
  let path = ''

  for (let index = 0; index < line.length; index += 2) {
    path += `${index === 0 ? 'M' : 'L'}${line[index]?.toFixed(0)} ${line[index + 1]?.toFixed(0)}`
  }

  return road.closed ? `${path}Z` : path
}

/** The course from above. The robot starts at the arrow and faces right. */
const map = computed(() => {
  const { blocks, props, spills, roads } = COURSES[course]
  let { left, right, top, bottom }: Record<keyof typeof FLOOR, number> = FLOOR

  function include(x: number, z: number, reachX: number, reachZ = reachX): void {
    left = Math.min(left, x - reachX)
    right = Math.max(right, x + reachX)
    top = Math.min(top, z - reachZ)
    bottom = Math.max(bottom, z + reachZ)
  }

  for (const { x, z, width, depth, angle = 0 } of blocks) {
    const cos = Math.abs(Math.cos(angle))
    const sin = Math.abs(Math.sin(angle))
    include(x, z, (width * cos + depth * sin) / 2, (width * sin + depth * cos) / 2)
  }

  for (const { x, z } of props) {
    include(x, z, 4)
  }

  for (const { x, z, radius } of spills) {
    include(x, z, radius)
  }

  for (const { points, width } of roads) {
    for (let index = 0; index < points.length; index += 2) {
      include(points[index] ?? 0, points[index + 1] ?? 0, width / 2)
    }
  }

  const width = right - left + MARGIN * 2
  const height = bottom - top + MARGIN * 2

  return {
    viewBox: `${left - MARGIN} ${top - MARGIN} ${width} ${height}`,
    scale: Math.max(1, width / PLAIN_WIDTH),
    roads: roads.map((road) => ({ path: roadPath(road), width: road.width })),
    blocks: blocks.map((block) => ({
      x: block.x - block.width / 2,
      y: block.z - block.depth / 2,
      width: block.width,
      height: block.depth,
      transform: `rotate(${(-(block.angle ?? 0) * DEGREES).toFixed(1)} ${block.x} ${block.z})`,
      opacity: Math.min(0.75, 0.22 + block.height * 0.025),
    })),
  }
})
</script>

<template>
  <svg :viewBox="map.viewBox" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <path
      v-for="(road, index) in map.roads"
      :key="index"
      :d="road.path"
      :stroke-width="road.width"
      stroke-linejoin="round"
      class="fill-none stroke-foreground/15"
    />
    <circle
      v-for="(spill, index) in COURSES[course].spills"
      :key="index"
      :cx="spill.x"
      :cy="spill.z"
      :r="spill.radius"
      class="fill-sky-600/45 dark:fill-sky-400/45"
    />
    <rect
      v-for="(block, index) in map.blocks"
      :key="index"
      :x="block.x"
      :y="block.y"
      :width="block.width"
      :height="block.height"
      :transform="block.transform"
      :opacity="block.opacity"
      rx="2"
      class="fill-foreground"
    />
    <circle
      v-for="(prop, index) in COURSES[course].props"
      :key="index"
      :cx="prop.x"
      :cy="prop.z"
      :r="prop.kind === 'beachBall' ? 10 : 4 * map.scale"
      class="fill-foreground/45"
    />
    <path
      d="M-12 -12 16 0-12 12-5 0Z"
      :transform="`scale(${map.scale * 1.2})`"
      class="fill-primary"
    />
  </svg>
</template>
