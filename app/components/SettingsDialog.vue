<script setup lang="ts">
import type { FootState } from '~/composables/useHexapod'
import type { Settings, SettingsTab } from '~/composables/useSettings'
import type { ServoReading } from '~/sim/servos'

const open = defineModel<boolean>('open', { required: true })
const settings = defineModel<Settings>('settings', { required: true })
const tab = defineModel<SettingsTab>('tab', { required: true })

defineProps<{
  servos: readonly ServoReading[]
  feet: readonly FootState[]
  isDefault: boolean
}>()

const emit = defineEmits<{ restore: [] }>()
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Settings</DialogTitle>
        <DialogDescription class="sr-only">
          Robot, world, gait, speed, posture, view, servo angles and parts.
        </DialogDescription>
      </DialogHeader>

      <ControlPanel
        v-model="settings"
        v-model:tab="tab"
        :servos="servos"
        :feet="feet"
        :is-default="isDefault"
        @restore="emit('restore')"
      />
    </DialogContent>
  </Dialog>
</template>
