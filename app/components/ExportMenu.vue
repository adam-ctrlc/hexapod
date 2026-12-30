<script setup lang="ts">
import { Download } from '@lucide/vue'

import { EXPORT_FORMATS, exportSheet } from '~/lib/export'
import type { ExportFormat, ExportSheet } from '~/lib/export'

const { count, noun, readSheet } = defineProps<{
  count: number
  noun: string
  /** Called when the user picks a format, so the file holds the values of that moment. */
  readSheet: () => ExportSheet
}>()

const FORMAT_LABELS: Readonly<Record<ExportFormat, string>> = {
  csv: 'CSV',
  xlsx: 'Excel',
  pdf: 'PDF',
  txt: 'Text',
}

const busy = shallowRef(false)
const result = shallowRef('')
const failed = shallowRef(false)

const summary = computed(() => {
  if (result.value) {
    return result.value
  }

  return count > 0 ? `${count} ${noun}` : 'Nothing to export yet'
})

async function run(format: ExportFormat): Promise<void> {
  busy.value = true
  failed.value = false
  result.value = ''

  try {
    await exportSheet(readSheet(), format)
    result.value = format === 'pdf' ? 'Sent to print' : `Saved as ${FORMAT_LABELS[format]}`
  } catch (error) {
    console.error('Export failed.', error)
    failed.value = true
    result.value = 'Export failed. Try again.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="flex items-center justify-between gap-3">
    <p :class="failed ? 'text-destructive' : 'text-muted-foreground'" role="status">
      {{ summary }}
    </p>

    <DropdownMenu>
      <DropdownMenuTrigger as-child>
        <Button variant="outline" size="lg" :disabled="busy || count === 0">
          <Download />
          {{ busy ? 'Exporting...' : 'Export' }}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="min-w-32">
        <DropdownMenuItem v-for="format in EXPORT_FORMATS" :key="format" @select="run(format)">
          {{ FORMAT_LABELS[format] }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
</template>
