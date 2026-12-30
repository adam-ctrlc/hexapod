<script setup lang="ts">
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronsDown,
  ChevronsUp,
  CornerUpLeft,
  CornerUpRight,
  Gauge,
  Joystick,
  Move,
  Palette,
  RotateCcw,
  Video,
} from '@lucide/vue'

import type { KeySpec } from '~/components/KeyCap.vue'
import type { Telemetry } from '~/composables/useHexapod'
import type { TouchControl } from '~/composables/useSettings'
import { BOOST_CODE } from '~/lib/drive-keys'

const control = defineModel<TouchControl>('control', { required: true })

const { telemetry } = defineProps<{
  telemetry: Telemetry
  heldKeys: ReadonlySet<string>
}>()

const emit = defineEmits<{
  press: [code: string]
  release: [code: string]
  stick: [x: number, y: number]
  reset: []
}>()

const ARROWS: readonly (KeySpec & { place: string })[] = [
  { code: 'ArrowUp', legend: '', label: 'Walk forward', icon: ArrowUp, place: 'col-start-2' },
  { code: 'ArrowLeft', legend: '', label: 'Turn left', icon: CornerUpLeft, place: 'col-start-1' },
  { code: 'ArrowDown', legend: '', label: 'Walk back', icon: ArrowDown, place: 'col-start-2' },
  {
    code: 'ArrowRight',
    legend: '',
    label: 'Turn right',
    icon: CornerUpRight,
    place: 'col-start-3',
  },
]

const actions = computed<readonly KeySpec[]>(() => [
  { code: 'KeyQ', legend: 'Step', label: 'Step left', icon: ArrowLeft },
  { code: 'KeyE', legend: 'Step', label: 'Step right', icon: ArrowRight },
  { code: 'KeyF', legend: 'Finish', label: 'Printed or load finish', icon: Palette },
  { code: BOOST_CODE, legend: 'Run', label: 'Hold for top speed', icon: Gauge },
  {
    code: 'Space',
    legend: telemetry.sitting ? 'Stand' : 'Sit',
    label: telemetry.sitting ? 'Stand up' : 'Sit down',
    icon: telemetry.sitting ? ChevronsUp : ChevronsDown,
  },
  { code: 'KeyC', legend: 'View', label: 'Next camera', icon: Video },
])

const isStick = computed(() => control.value === 'stick')

function switchControl(): void {
  control.value = isStick.value ? 'keys' : 'stick'
}

const press = (code: string) => emit('press', code)
const release = (code: string) => emit('release', code)
</script>

<template>
  <section
    aria-label="Drive"
    class="pointer-events-none grid grid-cols-[auto_1fr_auto] items-end gap-x-3 gap-y-3 [--key-gap:0.375rem] [--key:3rem] *:pointer-events-auto min-[380px]:[--key:3.25rem]"
  >
    <div
      class="col-span-3 flex justify-center gap-1.5 short:col-span-1 short:col-start-2 short:row-start-1"
    >
      <DriveReadouts
        :telemetry="telemetry"
        class="h-9 min-w-0 flex-1 rounded-full border bg-card/95 px-4 sm:max-w-80"
      />
      <TooltipProvider :delay-duration="300">
        <IconButton label="Back to start" class="shrink-0" @click="emit('reset')">
          <RotateCcw />
        </IconButton>
        <IconButton
          :label="isStick ? 'Use arrow keys' : 'Use the joystick'"
          class="shrink-0"
          @click="switchControl"
        >
          <Move v-if="isStick" />
          <Joystick v-else />
        </IconButton>
      </TooltipProvider>
    </div>

    <JoyStick
      v-if="isStick"
      class="col-start-1 short:row-start-1"
      @move="(x, y) => emit('stick', x, y)"
    />
    <div
      v-else
      role="group"
      aria-label="Arrow keys"
      class="col-start-1 grid grid-cols-3 gap-(--key-gap) short:row-start-1"
    >
      <KeyCap
        v-for="{ place, ...spec } in ARROWS"
        :key="spec.code"
        :class="place"
        :spec="spec"
        :held="heldKeys.has(spec.code)"
        @press="press"
        @release="release"
      />
    </div>

    <div
      role="group"
      aria-label="Moves"
      class="col-start-3 grid grid-cols-3 gap-(--key-gap) short:row-start-1"
    >
      <KeyCap
        v-for="spec in actions"
        :key="spec.code"
        :spec="spec"
        :held="heldKeys.has(spec.code)"
        @press="press"
        @release="release"
      />
    </div>
  </section>
</template>
