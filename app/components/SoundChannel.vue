<script setup lang="ts">
import { Switch } from '~/components/ui/switch'

const on = defineModel<boolean>('on', { required: true })
const volume = defineModel<number>('volume', { required: true })

defineProps<{
  label: string
  min: number
  max: number
  step: number
}>()

const id = useId()
const text = computed(() => (on.value ? `${Math.round(volume.value * 100)}%` : 'Off'))

function setVolume([value]: number[] = []): void {
  if (value !== undefined) {
    volume.value = value
  }
}
</script>

<template>
  <section>
    <div class="flex items-center gap-3">
      <label :for="id" class="flex-1 cursor-pointer font-medium">{{ label }}</label>
      <span class="text-muted-foreground tabular-nums">{{ text }}</span>
      <Switch :id="id" v-model="on" />
    </div>
    <Slider
      class="mt-3.5"
      :model-value="[volume]"
      :min="min"
      :max="max"
      :step="step"
      :disabled="!on"
      :thumb-label="`${label} volume`"
      :thumb-text="text"
      @update:model-value="setVolume"
    />
    <div v-if="on && $slots.default" class="mt-5">
      <slot />
    </div>
  </section>
</template>
