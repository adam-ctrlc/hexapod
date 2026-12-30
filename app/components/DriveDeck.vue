<script setup lang="ts">
import type { Telemetry } from '~/composables/useHexapod'

defineProps<{
  telemetry: Telemetry
  heldKeys: ReadonlySet<string>
}>()

const emit = defineEmits<{ press: [code: string]; release: [code: string] }>()
</script>

<template>
  <section
    aria-label="Drive"
    class="flex items-center gap-5 rounded-2xl border bg-card/95 p-3 pr-5"
  >
    <DriveKeyboard
      :held-keys="heldKeys"
      :sitting="telemetry.sitting"
      @press="(code) => emit('press', code)"
      @release="(code) => emit('release', code)"
    />
    <FeetMap :robot="telemetry.robot" :feet="telemetry.feet" class="h-28 shrink-0" />
    <DriveReadouts :telemetry="telemetry" stacked />
  </section>
</template>
