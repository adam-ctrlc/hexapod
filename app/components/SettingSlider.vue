<script setup lang="ts">
const model = defineModel<number>({ required: true })

defineProps<{
  label: string
  /** The value as the user should read it, with its unit. */
  text: string
  min: number
  max: number
  step: number
}>()

function update(values: number[] | undefined): void {
  const [value] = values ?? []

  if (value !== undefined) {
    model.value = value
  }
}
</script>

<template>
  <div>
    <div class="mb-2.5 flex justify-between">
      <span class="font-medium">{{ label }}</span>
      <span class="text-muted-foreground tabular-nums">{{ text }}</span>
    </div>
    <Slider
      :model-value="[model]"
      :min="min"
      :max="max"
      :step="step"
      :thumb-label="label"
      :thumb-text="text"
      @update:model-value="update"
    />
  </div>
</template>
