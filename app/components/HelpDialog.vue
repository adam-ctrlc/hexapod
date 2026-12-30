<script setup lang="ts">
const open = defineModel<boolean>('open', { required: true })

interface Shortcut {
  readonly keys: readonly string[]
  readonly action: string
}

const DRIVING: readonly Shortcut[] = [
  { keys: ['W', '↑'], action: 'Walk forward' },
  { keys: ['S', '↓'], action: 'Walk back' },
  { keys: ['A', '←'], action: 'Turn left' },
  { keys: ['D', '→'], action: 'Turn right' },
  { keys: ['Q'], action: 'Step left' },
  { keys: ['E'], action: 'Step right' },
  { keys: ['Shift'], action: 'Hold for top speed' },
]

const OTHER: readonly Shortcut[] = [
  { keys: ['Space'], action: 'Sit down or stand up' },
  { keys: ['1', '–', '9'], action: 'Drive another robot' },
  { keys: ['C'], action: 'Next camera' },
  { keys: ['F'], action: 'Printed or load finish' },
  { keys: ['M'], action: 'Mute or unmute everything' },
  { keys: ['R'], action: 'Put everything back' },
  { keys: ['O'], action: 'Settings' },
]

const GROUPS = [
  { title: 'Drive', shortcuts: DRIVING },
  { title: 'Robot and view', shortcuts: OTHER },
]
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Controls</DialogTitle>
        <DialogDescription>
          Drag the view to look around, scroll or pinch to zoom. Click a parked robot to drive it.
        </DialogDescription>
      </DialogHeader>

      <div class="grid gap-x-10 gap-y-4 sm:grid-cols-2">
        <section v-for="group in GROUPS" :key="group.title">
          <h3 class="mb-1.5 font-medium">{{ group.title }}</h3>
          <ul class="space-y-1.5">
            <li
              v-for="shortcut in group.shortcuts"
              :key="shortcut.action"
              class="flex items-center justify-between"
            >
              <span class="text-muted-foreground">{{ shortcut.action }}</span>
              <KbdGroup>
                <Kbd v-for="key in shortcut.keys" :key="key">{{ key }}</Kbd>
              </KbdGroup>
            </li>
          </ul>
        </section>
      </div>

      <p class="text-muted-foreground">
        On a touch screen, push the joystick to walk and turn, or switch to arrow keys. A gamepad
        works too: the left stick walks, the right stick turns, the bottom button sits and the right
        shoulder button runs.
      </p>
    </DialogContent>
  </Dialog>
</template>
