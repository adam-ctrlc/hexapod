<script setup lang="ts">
import type { HTMLAttributes } from 'vue'

import { cn } from '~/lib/utils'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  label: string
  shortcut?: string
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <Tooltip>
    <TooltipTrigger as-child>
      <Button
        v-bind="$attrs"
        variant="outline"
        size="icon-lg"
        :aria-label="label"
        :class="
          cn(
            'relative bg-card/95 after:absolute after:-inset-1 hover:bg-card dark:bg-card/95 dark:hover:bg-accent',
            props.class,
          )
        "
      >
        <slot />
      </Button>
    </TooltipTrigger>
    <TooltipContent side="bottom" :side-offset="6" :collision-padding="12">
      {{ label }}
      <Kbd v-if="shortcut">{{ shortcut }}</Kbd>
    </TooltipContent>
  </Tooltip>
</template>
