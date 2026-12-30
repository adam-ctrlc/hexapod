<script setup lang="ts">
import type { Component } from 'vue'

export interface KeySpec {
  /** `KeyboardEvent.code` of the key that this cap stands for. */
  readonly code: string
  /** The text on the key. Without it the icon fills the key. */
  readonly legend: string
  readonly label: string
  readonly icon?: Component
  /** Width in keys, for wide ones such as Shift. */
  readonly units?: number
}

const { spec } = defineProps<{ spec: KeySpec; held: boolean }>()

const emit = defineEmits<{ press: [code: string]; release: [code: string] }>()

const style = computed(() => ({ '--units': spec.units ?? 1 }))

function press(event: PointerEvent): void {
  if (event.button !== 0) {
    return
  }

  // Capture keeps the key held when the finger slides off it.
  if (event.currentTarget instanceof HTMLElement) {
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  emit('press', spec.code)
}
</script>

<template>
  <button
    type="button"
    :aria-label="spec.label"
    :title="spec.label"
    :data-held="held || undefined"
    :style="style"
    class="group/key h-(--key) w-[calc(var(--key)*var(--units)+var(--key-gap)*(var(--units)-1))] touch-none rounded-[9px] bg-keycap-side px-0.75 pt-0.5 pb-1.5 transition-[background-color,padding] duration-75 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring data-held:bg-[color-mix(in_oklab,var(--primary)_78%,black)] data-held:pt-1.5 data-held:pb-0.5"
    @pointerdown="press"
    @pointerup="emit('release', spec.code)"
    @pointercancel="emit('release', spec.code)"
    @lostpointercapture="emit('release', spec.code)"
    @contextmenu.prevent
    @keydown.enter.space.prevent="emit('press', spec.code)"
    @keyup.enter.space.prevent="emit('release', spec.code)"
    @blur="emit('release', spec.code)"
  >
    <span
      aria-hidden="true"
      :class="
        spec.legend ? 'items-start justify-between touch:flex-col' : 'items-center justify-center'
      "
      class="flex size-full rounded-md bg-keycap bg-linear-to-b from-white/15 to-black/4 px-1.5 py-1 text-foreground transition-colors duration-75 group-hover/key:bg-[color-mix(in_oklab,var(--keycap)_90%,var(--primary))] group-data-held/key:bg-primary group-data-held/key:text-primary-foreground touch:px-1"
    >
      <span v-if="spec.legend" class="text-xs leading-none font-semibold whitespace-nowrap">{{
        spec.legend
      }}</span>
      <component
        :is="spec.icon"
        v-if="spec.icon"
        :class="spec.legend ? 'size-3 shrink-0 self-end opacity-65 touch:size-4' : 'size-5'"
      />
    </span>
  </button>
</template>
