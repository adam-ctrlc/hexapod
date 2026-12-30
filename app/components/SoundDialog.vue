<script setup lang="ts">
import { Volume2, VolumeX } from '@lucide/vue'

import type { StepSound } from '~/audio/sound-board'
import { SETTING_RANGES } from '~/composables/useSettings'
import type { Settings } from '~/composables/useSettings'

const open = defineModel<boolean>('open', { required: true })
const settings = defineModel<Settings>('settings', { required: true })

defineProps<{ silent: boolean }>()

const emit = defineEmits<{ toggleMute: [] }>()

const STEP_OPTIONS: readonly { value: StepSound; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'taps', label: 'Taps' },
  { value: 'notes', label: 'Notes' },
]

const STEP_NOTES: Readonly<Record<StepSound, string>> = {
  off: 'Walking is silent. Hits, splashes and falling things still make a sound.',
  taps: 'Every foot taps on the floor.',
  notes: 'Every foot plays a note that fits the music.',
}

// While everything is muted, both switches are off. Turning one on brings back only that one.
const musicOn = computed({
  get: () => settings.value.musicOn && !settings.value.muted,
  set: (on) => {
    Object.assign(settings.value, { musicOn: on, effectsOn: effectsOn.value, muted: false })
  },
})
const effectsOn = computed({
  get: () => settings.value.effectsOn && !settings.value.muted,
  set: (on) => {
    Object.assign(settings.value, { musicOn: musicOn.value, effectsOn: on, muted: false })
  },
})
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="gap-5 sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Sound</DialogTitle>
        <DialogDescription class="sr-only">
          Volume of the music and the sound effects.
        </DialogDescription>
      </DialogHeader>

      <SoundChannel
        v-model:on="musicOn"
        v-model:volume="settings.music"
        label="Background music"
        v-bind="SETTING_RANGES.volume"
      />

      <hr />

      <SoundChannel
        v-model:on="effectsOn"
        v-model:volume="settings.effects"
        label="Sound effects"
        v-bind="SETTING_RANGES.volume"
      >
        <SegmentedControl v-model="settings.steps" label="Footsteps" :options="STEP_OPTIONS" />
        <p class="mt-1.5 text-xs text-muted-foreground">{{ STEP_NOTES[settings.steps] }}</p>
      </SoundChannel>

      <Button variant="outline" size="lg" class="w-full" @click="emit('toggleMute')">
        <Volume2 v-if="silent" />
        <VolumeX v-else />
        {{ silent ? 'Unmute' : 'Mute all' }}
        <Kbd class="hidden sm:inline-flex">M</Kbd>
      </Button>
    </DialogContent>
  </Dialog>
</template>
