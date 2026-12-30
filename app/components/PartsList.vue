<script setup lang="ts">
import { BUILD_PARTS } from '~/lib/build-parts'
import type { BuildPart } from '~/lib/build-parts'
import { createSheet } from '~/lib/export'
import type { ExportColumn, ExportSheet } from '~/lib/export'
import { ROBOTS } from '~/sim/robots'
import type { RobotId } from '~/sim/robots'

const { robot } = defineProps<{ robot: RobotId }>()

interface PartRow extends BuildPart {
  readonly group: string
}

const COLUMNS: readonly ExportColumn<PartRow>[] = [
  { header: 'Group', value: ({ group }) => group, width: 20 },
  { header: 'Part', value: ({ name }) => name, width: 42 },
  { header: 'Quantity', value: ({ count }) => count, width: 10, format: '0' },
  { header: 'Notes', value: ({ note }) => note ?? '', width: 60 },
]

const name = computed(() => ROBOTS[robot].name)
const groups = computed(() => BUILD_PARTS[robot])
const rows = computed<readonly PartRow[]>(() =>
  groups.value.flatMap(({ title, parts }) => parts.map((part) => ({ ...part, group: title }))),
)

function readSheet(): ExportSheet {
  return createSheet(`${name.value} parts`, `hexapod-${robot}-parts`, COLUMNS, rows.value)
}
</script>

<template>
  <div class="space-y-4">
    <h2 class="font-medium">What you need to build {{ name }}</h2>

    <div class="-mb-1 gap-8 sm:columns-2">
      <section
        v-for="group in groups"
        :key="group.title"
        class="break-inside-avoid pb-5"
        :class="{ 'sm:break-before-column': group.title === 'Power' }"
      >
        <h3 class="mb-1 text-xs text-muted-foreground">{{ group.title }}</h3>
        <ul class="divide-y">
          <li v-for="part in group.parts" :key="part.name" class="flex gap-3 py-2">
            <span class="w-7 shrink-0 text-right font-semibold tabular-nums">
              {{ part.count }}<span class="font-medium text-muted-foreground">×</span>
            </span>
            <span class="min-w-0">
              {{ part.name }}
              <span v-if="part.note" class="block text-xs text-muted-foreground">
                {{ part.note }}
              </span>
            </span>
          </li>
        </ul>
      </section>
    </div>

    <p class="text-xs text-muted-foreground">
      Never power the servos from the 5 V pin of a board. Use the converter, and connect all
      grounds. The robots here are models without print files, so check every size before you buy.
    </p>

    <ExportMenu :count="rows.length" noun="different parts" :read-sheet="readSheet" />
  </div>
</template>
