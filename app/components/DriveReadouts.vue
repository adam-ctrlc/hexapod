<script setup lang="ts">
import type { Telemetry } from '~/composables/useHexapod'

const { telemetry, stacked = false } = defineProps<{
  telemetry: Telemetry
  /** Puts a label above every value, one below the other. */
  stacked?: boolean
}>()

const readouts = computed(() => {
  const { speed, heading, distance } = telemetry
  const isLong = distance >= 1000

  return [
    { label: 'Speed', value: speed.toFixed(1), unit: 'cm/s' },
    { label: 'Heading', value: String(heading), unit: '°' },
    {
      label: 'Distance',
      value: isLong ? (distance / 100).toFixed(1) : distance.toFixed(0),
      unit: isLong ? 'm' : 'cm',
    },
  ]
})
</script>

<template>
  <dl
    :class="
      stacked ? 'grid w-20 gap-3.5' : 'flex items-center justify-between gap-2 whitespace-nowrap'
    "
  >
    <div v-for="readout in readouts" :key="readout.label">
      <dt :class="stacked ? 'mb-1 text-xs leading-none text-muted-foreground' : 'sr-only'">
        {{ readout.label }}
      </dt>
      <dd
        class="leading-none font-semibold whitespace-nowrap tabular-nums"
        :class="stacked ? 'text-base' : 'text-sm'"
      >
        {{ readout.value }}
        <span class="-ml-0.5 text-xs font-medium text-muted-foreground">{{ readout.unit }}</span>
      </dd>
    </div>
  </dl>
</template>
