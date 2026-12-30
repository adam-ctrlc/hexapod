<script setup lang="ts">
import type { FootState } from '~/composables/useHexapod'
import { createSheet } from '~/lib/export'
import type { ExportColumn, ExportSheet } from '~/lib/export'
import type { ServoReading } from '~/sim/servos'

type Unit = 'angle' | 'pulse'

const { robotName, servos, feet } = defineProps<{
  robotName: string
  servos: readonly ServoReading[]
  feet: readonly FootState[]
}>()

const unit = shallowRef<Unit>('angle')
const legLabel = computed(() => (servos[0]?.joint === 'Steering' ? 'Wheel' : 'Leg'))

const UNIT_OPTIONS: readonly { value: Unit; label: string }[] = [
  { value: 'angle', label: 'Degrees' },
  { value: 'pulse', label: 'Pulse (µs)' },
]

const columns = computed<readonly ExportColumn<ServoReading>[]>(() => [
  { header: legLabel.value, value: (servo) => servo.leg, width: 6 },
  { header: 'Position', value: (servo) => servo.legName, width: 14 },
  { header: 'Joint', value: (servo) => servo.joint, width: 8 },
  { header: 'Angle (degrees)', value: (servo) => servo.angle, width: 16, format: '0.0' },
  { header: 'Pulse (µs)', value: (servo) => servo.pulse, width: 12, format: '0' },
])

const joints = computed(() => [...new Set(servos.map(({ joint }) => joint))])

const rows = computed(() =>
  feet.map(({ id, down }) => ({
    id,
    down,
    servos: servos.filter((servo) => servo.leg === id),
  })),
)

function show(servo: ServoReading): string {
  return unit.value === 'angle' ? servo.angle.toFixed(1) : String(servo.pulse)
}

function readSheet(): ExportSheet {
  return createSheet(
    `${robotName} servos`,
    `hexapod-${robotName.toLowerCase()}-servos`,
    columns.value,
    servos,
  )
}
</script>

<template>
  <div class="space-y-4">
    <SegmentedControl v-model="unit" label="Show" :options="UNIT_OPTIONS" />

    <Table class="tabular-nums">
      <TableHeader>
        <TableRow>
          <TableHead class="h-8 px-0">{{ legLabel }}</TableHead>
          <TableHead v-for="joint in joints" :key="joint" class="h-8 px-0 text-right">
            {{ joint }}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="row in rows" :key="row.id">
          <TableCell class="px-0 font-medium">
            <span
              class="mr-1.5 inline-block size-2 rounded-full border"
              :class="row.down ? 'border-primary bg-primary' : 'border-muted-foreground'"
              :title="row.down ? 'On the floor' : 'In the air'"
            />
            {{ row.id }}
          </TableCell>
          <TableCell v-for="servo in row.servos" :key="servo.joint" class="px-0 text-right">
            {{ show(servo) }}
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>

    <p class="text-xs text-muted-foreground">
      Measured from each servo's middle position (1500 µs). Check the direction and the end stops of
      your own servos before you send these to a real robot.
    </p>

    <ExportMenu :count="servos.length" noun="servos" :read-sheet="readSheet" />
  </div>
</template>
