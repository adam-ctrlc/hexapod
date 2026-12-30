<script setup lang="ts">
import SimulatorSkeleton from '~/components/SimulatorSkeleton.vue'

// The simulator needs WebGL and the user's saved settings, so it only runs in the browser.
// The skeleton holds its place in the prerendered page and while three.js loads.
const Simulator = defineAsyncComponent({
  loader: () => import('~/components/Simulator.vue'),
  loadingComponent: SimulatorSkeleton,
  delay: 0,
})
</script>

<template>
  <ClientOnly>
    <Simulator />

    <template #fallback>
      <SimulatorSkeleton />
    </template>
  </ClientOnly>
</template>
