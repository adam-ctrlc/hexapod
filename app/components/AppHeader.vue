<script setup lang="ts">
import {
  ChevronDown,
  Keyboard,
  Moon,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Volume2,
  VolumeX,
} from '@lucide/vue'

defineProps<{ robotName: string; status: string; silent: boolean }>()

const emit = defineEmits<{
  reset: []
  openRobots: []
  openSound: []
  openHelp: []
  openSettings: []
}>()

const colorMode = useColorMode()
const isDark = computed(() => colorMode.value === 'dark')

function toggleTheme(): void {
  colorMode.preference = isDark.value ? 'light' : 'dark'
}
</script>

<template>
  <header class="pointer-events-none flex items-start justify-between gap-2 sm:gap-4">
    <h1 class="sr-only">Hexapod</h1>
    <Button
      variant="outline"
      size="lg"
      class="pointer-events-auto min-w-0 shrink gap-1.5 bg-card/95 px-3 hover:bg-card sm:gap-2 sm:px-3.5 dark:bg-card/95 dark:hover:bg-accent"
      :aria-label="`${robotName}. Choose a robot`"
      @click="emit('openRobots')"
    >
      <span class="font-semibold">{{ robotName }}</span>
      <span class="truncate font-normal text-muted-foreground" role="status">{{ status }}</span>
      <ChevronDown class="text-muted-foreground" />
    </Button>

    <TooltipProvider :delay-duration="300">
      <div class="pointer-events-auto flex shrink-0 gap-1.5">
        <!-- Touch screens have this button next to the drive controls. -->
        <IconButton label="Back to start" shortcut="R" class="touch:hidden" @click="emit('reset')">
          <RotateCcw />
        </IconButton>
        <IconButton label="Sound" @click="emit('openSound')">
          <VolumeX v-if="silent" />
          <Volume2 v-else />
        </IconButton>
        <IconButton :label="isDark ? 'Light theme' : 'Dark theme'" @click="toggleTheme">
          <Sun v-if="isDark" />
          <Moon v-else />
        </IconButton>
        <IconButton label="Controls" shortcut="H" @click="emit('openHelp')">
          <Keyboard />
        </IconButton>
        <IconButton label="Settings" shortcut="O" @click="emit('openSettings')">
          <SlidersHorizontal />
        </IconButton>
      </div>
    </TooltipProvider>
  </header>
</template>
