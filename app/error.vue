<script setup lang="ts">
import type { NuxtError } from '#app'

const { error } = defineProps<{ error: NuxtError }>()

const isMissing = computed(() => error.statusCode === 404)
</script>

<template>
  <main class="grid h-full place-items-center p-6">
    <div class="max-w-sm text-center">
      <p class="text-5xl font-semibold tabular-nums">{{ error.statusCode }}</p>
      <h1 class="mt-3 text-lg font-semibold">
        {{ isMissing ? 'This page does not exist' : 'Something went wrong' }}
      </h1>
      <p class="mt-1 text-muted-foreground">
        {{ isMissing ? 'The robot is on the home page.' : 'Go back and try again.' }}
      </p>
      <Button class="mt-5" size="lg" @click="clearError({ redirect: '/' })">Open the robot</Button>
    </div>
  </main>
</template>
