<script setup lang="ts">
import { RefreshCw } from '@lucide/vue'

import type { StageError } from '~/composables/useHexapod'

const { reason } = defineProps<{ reason: StageError }>()

const message = computed(() =>
  reason === 'lost'
    ? {
        title: 'The 3D view stopped',
        text: 'Your graphics card dropped the connection. Reload the page to carry on.',
      }
    : {
        title: 'The 3D view could not start',
        text: 'This browser has no WebGL 2, or it is turned off. Turn on hardware acceleration, then reload.',
      },
)

function reload(): void {
  window.location.reload()
}
</script>

<template>
  <div class="absolute inset-0 grid place-items-center bg-background p-6" role="alert">
    <div class="max-w-sm text-center">
      <h2 class="text-lg font-semibold">{{ message.title }}</h2>
      <p class="mt-1 text-muted-foreground">{{ message.text }}</p>
      <Button class="mt-5" size="lg" @click="reload">
        <RefreshCw />
        Reload
      </Button>
    </div>
  </div>
</template>
