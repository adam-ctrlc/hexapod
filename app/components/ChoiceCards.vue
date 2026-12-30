<script setup lang="ts" generic="Value extends string">
export interface Choice<Id extends string> {
  readonly value: Id
  readonly title: string
  readonly text: string
  /** Short facts below the text. */
  readonly facts?: readonly string[]
  readonly shortcut?: string
}

const model = defineModel<Value>({ required: true })

defineProps<{
  label: string
  choices: readonly Choice<Value>[]
}>()

defineSlots<{ picture(props: { value: Value }): unknown }>()

const name = useId()
</script>

<template>
  <fieldset class="grid gap-2 sm:grid-cols-3">
    <legend class="sr-only">{{ label }}</legend>
    <label
      v-for="choice in choices"
      :key="choice.value"
      class="flex cursor-pointer items-center gap-3 rounded-xl bg-muted/60 p-3 transition-colors hover:bg-muted active:bg-muted/80 has-checked:bg-primary/15 has-focus-visible:ring-2 has-focus-visible:ring-ring sm:flex-col sm:items-stretch dark:has-checked:bg-primary/20"
    >
      <input v-model="model" type="radio" :name="name" :value="choice.value" class="sr-only" />
      <span class="flex w-22 shrink-0 justify-center sm:w-full">
        <slot name="picture" :value="choice.value" />
      </span>
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="flex items-center gap-2 font-medium">
          {{ choice.title }}
          <Kbd v-if="choice.shortcut">{{ choice.shortcut }}</Kbd>
        </span>
        <span class="mt-0.5 block text-xs text-muted-foreground">{{ choice.text }}</span>
        <span
          v-if="choice.facts"
          class="mt-auto flex flex-wrap gap-x-3 pt-1.5 text-xs tabular-nums"
        >
          <span v-for="fact in choice.facts" :key="fact">{{ fact }}</span>
        </span>
      </span>
    </label>
  </fieldset>
</template>
