<script setup lang="ts" generic="Value extends string">
const model = defineModel<Value>({ required: true })

const { options } = defineProps<{
  label: string
  options: readonly { readonly value: Value; readonly label: string }[]
}>()

const labelId = useId()

/** A second press on the active option sends nothing, and one option must always stay on. */
function select(value: unknown): void {
  const option = options.find((candidate) => candidate.value === value)

  if (option) {
    model.value = option.value
  }
}
</script>

<template>
  <div>
    <p :id="labelId" class="mb-1.5 font-medium">{{ label }}</p>
    <ToggleGroup
      type="single"
      :model-value="model"
      :spacing="0.5"
      :aria-labelledby="labelId"
      class="h-9 w-full bg-muted p-0.75"
      @update:model-value="select"
    >
      <ToggleGroupItem
        v-for="option in options"
        :key="option.value"
        :value="option.value"
        class="h-full flex-1 text-muted-foreground hover:bg-transparent hover:text-foreground active:opacity-70 data-[state=on]:bg-card data-[state=on]:text-foreground dark:data-[state=on]:bg-foreground/15"
      >
        {{ option.label }}
      </ToggleGroupItem>
    </ToggleGroup>
  </div>
</template>
