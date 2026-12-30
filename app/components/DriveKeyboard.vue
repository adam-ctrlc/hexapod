<script setup lang="ts">
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronsDown,
  ChevronsRight,
  ChevronsUp,
  CornerUpLeft,
  CornerUpRight,
  Palette,
  RotateCcw,
} from '@lucide/vue'

import type { KeySpec } from '~/components/KeyCap.vue'
import { BOOST_CODE } from '~/lib/drive-keys'

const { sitting } = defineProps<{ heldKeys: ReadonlySet<string>; sitting: boolean }>()

const emit = defineEmits<{ press: [code: string]; release: [code: string] }>()

const TOP_ROW: readonly KeySpec[] = [
  { code: 'KeyQ', legend: 'Q', label: 'Step left', icon: ArrowLeft },
  { code: 'KeyW', legend: 'W', label: 'Walk forward', icon: ArrowUp },
  { code: 'KeyE', legend: 'E', label: 'Step right', icon: ArrowRight },
  { code: 'KeyR', legend: 'R', label: 'Back to start', icon: RotateCcw },
]

const HOME_ROW: readonly KeySpec[] = [
  { code: 'KeyA', legend: 'A', label: 'Turn left', icon: CornerUpLeft },
  { code: 'KeyS', legend: 'S', label: 'Walk back', icon: ArrowDown },
  { code: 'KeyD', legend: 'D', label: 'Turn right', icon: CornerUpRight },
  { code: 'KeyF', legend: 'F', label: 'Printed or load finish', icon: Palette },
]

const bottomRow = computed<readonly KeySpec[]>(() => [
  {
    code: BOOST_CODE,
    legend: 'Shift',
    label: 'Hold for top speed',
    icon: ChevronsRight,
    units: 2,
  },
  {
    code: 'Space',
    legend: sitting ? 'Stand up' : 'Sit down',
    label: sitting ? 'Stand up' : 'Sit down',
    icon: sitting ? ChevronsUp : ChevronsDown,
    units: 2,
  },
])

const UP_KEY: KeySpec = { code: 'ArrowUp', legend: '↑', label: 'Walk forward' }

const ARROW_ROW: readonly KeySpec[] = [
  { code: 'ArrowLeft', legend: '←', label: 'Turn left' },
  { code: 'ArrowDown', legend: '↓', label: 'Walk back' },
  { code: 'ArrowRight', legend: '→', label: 'Turn right' },
]

const press = (code: string) => emit('press', code)
const release = (code: string) => emit('release', code)
</script>

<template>
  <div
    role="group"
    aria-label="Drive keys"
    class="flex shrink-0 items-end gap-3 [--key-gap:0.25rem] [--key:2.5rem]"
  >
    <div class="space-y-(--key-gap)">
      <div class="flex gap-(--key-gap)">
        <KeyCap
          v-for="spec in TOP_ROW"
          :key="spec.code"
          :spec="spec"
          :held="heldKeys.has(spec.code)"
          @press="press"
          @release="release"
        />
      </div>

      <div class="flex gap-(--key-gap)">
        <KeyCap
          v-for="spec in HOME_ROW"
          :key="spec.code"
          :spec="spec"
          :held="heldKeys.has(spec.code)"
          @press="press"
          @release="release"
        />
      </div>

      <div class="flex gap-(--key-gap)">
        <KeyCap
          v-for="spec in bottomRow"
          :key="spec.code"
          :spec="spec"
          :held="heldKeys.has(spec.code)"
          @press="press"
          @release="release"
        />
      </div>
    </div>

    <div class="flex flex-col items-center gap-(--key-gap)">
      <KeyCap :spec="UP_KEY" :held="heldKeys.has(UP_KEY.code)" @press="press" @release="release" />
      <div class="flex gap-(--key-gap)">
        <KeyCap
          v-for="spec in ARROW_ROW"
          :key="spec.code"
          :spec="spec"
          :held="heldKeys.has(spec.code)"
          @press="press"
          @release="release"
        />
      </div>
    </div>
  </div>
</template>
