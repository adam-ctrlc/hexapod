<script setup lang="ts">
import { useElementSize, useMediaQuery } from '@vueuse/core'

import type { ViewInsets } from '~/scene/camera-rig'
import type { SettingsTab } from '~/composables/useSettings'
import type { SceneTheme } from '~/scene/stage'
import { ROBOTS } from '~/sim/robots'

const HEADER_SPACE = 56
const DECK_MARGIN = 16

const TOUCH_QUERY = '(pointer: coarse), (max-width: 639px)'
const SHORT_QUERY = '(max-height: 500px)'
/** On a phone on its side, only the readouts stand below the robot. */
const SHORT_DECK_HEIGHT = 36

const colorMode = useColorMode()
const theme = computed<SceneTheme>(() => (colorMode.value === 'dark' ? 'dark' : 'light'))

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const deck = useTemplateRef<HTMLElement>('deck')
const openDialog = shallowRef<'help' | 'settings' | 'sound' | null>(null)
const settingsTab = shallowRef<SettingsTab>('robot')

const { height: deckHeight } = useElementSize(deck, undefined, { box: 'border-box' })
const isTouch = useMediaQuery(TOUCH_QUERY)
const isShort = useMediaQuery(SHORT_QUERY)
const insets = computed<ViewInsets>(() => ({
  top: HEADER_SPACE,
  bottom: (isTouch.value && isShort.value ? SHORT_DECK_HEIGHT : deckHeight.value) + DECK_MARGIN,
}))

const {
  settings,
  isDefault,
  restoreDefaults,
  silent,
  toggleMute,
  telemetry,
  servos,
  stageError,
  heldKeys,
  pressKey,
  releaseKey,
  moveStick,
  reset,
} = useHexapod(canvas, insets, theme, (dialog) => {
  openDialog.value = dialog
})

function openRobots(): void {
  settingsTab.value = 'robot'
  openDialog.value = 'settings'
}

function closeDialog(): void {
  openDialog.value = null
}
</script>

<template>
  <main class="relative h-full overflow-hidden">
    <canvas
      ref="canvas"
      class="absolute inset-0 size-full cursor-grab touch-none active:cursor-grabbing"
      role="img"
      aria-label="3D view of the hexapod robots. Drag to look around, scroll to zoom and click a robot to drive it."
    />

    <StageError v-if="stageError" :reason="stageError" />

    <AppHeader
      class="absolute inset-x-3 top-3 sm:inset-x-4 sm:top-4"
      :robot-name="ROBOTS[telemetry.robot].name"
      :status="telemetry.status"
      :silent="silent"
      @reset="reset"
      @open-robots="openRobots"
      @open-sound="openDialog = 'sound'"
      @open-help="openDialog = 'help'"
      @open-settings="openDialog = 'settings'"
    />

    <div
      ref="deck"
      class="pointer-events-none absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))]"
      :class="
        isTouch
          ? 'right-[max(0.75rem,env(safe-area-inset-right))] left-[max(0.75rem,env(safe-area-inset-left))]'
          : 'left-1/2 w-max -translate-x-1/2'
      "
    >
      <TouchDeck
        v-if="isTouch"
        v-model:control="settings.touch"
        :telemetry="telemetry"
        :held-keys="heldKeys"
        @press="pressKey"
        @release="releaseKey"
        @stick="moveStick"
        @reset="reset"
      />
      <DriveDeck
        v-else
        class="pointer-events-auto"
        :telemetry="telemetry"
        :held-keys="heldKeys"
        @press="pressKey"
        @release="releaseKey"
      />
    </div>

    <SettingsDialog
      v-model:settings="settings"
      v-model:tab="settingsTab"
      :open="openDialog === 'settings'"
      :servos="openDialog === 'settings' ? servos : []"
      :feet="telemetry.feet"
      :is-default="isDefault"
      @update:open="closeDialog"
      @restore="restoreDefaults"
    />
    <SoundDialog
      v-model:settings="settings"
      :open="openDialog === 'sound'"
      :silent="silent"
      @update:open="closeDialog"
      @toggle-mute="toggleMute"
    />
    <HelpDialog :open="openDialog === 'help'" @update:open="closeDialog" />
    <PrintSheet />
  </main>
</template>
