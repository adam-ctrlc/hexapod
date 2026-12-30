<script setup lang="ts">
import { Undo2 } from '@lucide/vue'

import type { FootState } from '~/composables/useHexapod'
import { SETTING_RANGES } from '~/composables/useSettings'
import type { Settings, SettingsTab } from '~/composables/useSettings'
import type { CameraMode } from '~/scene/camera-rig'
import { LOAD_GRADIENT } from '~/scene/load-ramp'
import type { Finish } from '~/scene/robot-model'
import { COURSE_IDS, COURSES } from '~/sim/courses'
import { GAIT_IDS, gaitOf, topSpeed } from '~/sim/gaits'
import { inRange, ROBOT_IDS, ROBOTS } from '~/sim/robots'
import type { ServoReading } from '~/sim/servos'

const settings = defineModel<Settings>({ required: true })
const tab = defineModel<SettingsTab>('tab', { required: true })

defineProps<{
  servos: readonly ServoReading[]
  feet: readonly FootState[]
  isDefault: boolean
}>()

const emit = defineEmits<{ restore: [] }>()

const ROBOT_CHOICES = ROBOT_IDS.map((id, index) => {
  const { name, summary, climb, mass } = ROBOTS[id]
  const speed = Math.max(...GAIT_IDS.map((gait) => topSpeed(gaitOf(gait, ROBOTS[id]), ROBOTS[id])))

  return {
    value: id,
    title: name,
    text: summary,
    facts: [
      `${mass.toFixed(mass < 1 ? 2 : 1)} kg`,
      `${speed.toFixed(0)} cm/s`,
      `Climbs ${climb.toFixed(1)} cm`,
    ],
    shortcut: String(index + 1),
  }
})

const COURSE_CHOICES = COURSE_IDS.map((id) => ({
  value: id,
  title: COURSES[id].name,
  text: COURSES[id].summary,
}))

const FINISH_OPTIONS: readonly { value: Finish; label: string }[] = [
  { value: 'printed', label: 'Printed' },
  { value: 'load', label: 'Load' },
]

const CAMERA_OPTIONS: readonly { value: CameraMode; label: string }[] = [
  { value: 'follow', label: 'Follow' },
  { value: 'free', label: 'Free' },
  { value: 'top', label: 'Top' },
]

const robot = computed(() => ROBOTS[settings.value.robot])
const gait = computed(() => gaitOf(settings.value.gait, robot.value))
const gaitOptions = computed(() =>
  GAIT_IDS.map((id) => ({ value: id, label: gaitOf(id, robot.value).name })),
)

const texts = computed(() => {
  const { speed, stance, lift } = settings.value

  return {
    speed: `${(topSpeed(gait.value, robot.value) * speed).toFixed(1)} cm/s`,
    stance: `${inRange(robot.value.bodyHeight, stance).toFixed(1)} cm`,
    lift: `${inRange(robot.value.stepHeight, lift).toFixed(1)} cm`,
  }
})
</script>

<template>
  <Tabs v-model="tab" class="gap-4">
    <TabsList class="w-full group-data-horizontal/tabs:h-9">
      <TabsTrigger value="robot">Robot</TabsTrigger>
      <TabsTrigger value="world">World</TabsTrigger>
      <TabsTrigger value="drive">Drive</TabsTrigger>
      <TabsTrigger value="servos">Servos</TabsTrigger>
      <TabsTrigger value="parts">Parts</TabsTrigger>
    </TabsList>

    <TabsContent value="robot">
      <ChoiceCards v-model="settings.robot" label="Robot" :choices="ROBOT_CHOICES">
        <template #picture="{ value }">
          <FeetMap :robot="value" class="h-18 sm:h-16" />
        </template>
      </ChoiceCards>
    </TabsContent>

    <TabsContent value="world">
      <ChoiceCards v-model="settings.course" label="World" :choices="COURSE_CHOICES">
        <template #picture="{ value }">
          <CourseMap :course="value" class="h-14 w-full sm:h-24" />
        </template>
      </ChoiceCards>
    </TabsContent>

    <TabsContent value="drive" class="grid gap-x-8 gap-y-4 sm:grid-cols-2">
      <div class="space-y-4">
        <div v-if="!robot.wheels">
          <SegmentedControl v-model="settings.gait" label="Gait" :options="gaitOptions" />
          <p class="mt-1.5 text-xs text-muted-foreground">{{ gait.summary }}</p>
        </div>

        <SettingSlider
          v-model="settings.speed"
          label="Speed"
          :text="texts.speed"
          v-bind="SETTING_RANGES.speed"
        />
        <SettingSlider
          v-model="settings.stance"
          label="Body height"
          :text="texts.stance"
          v-bind="SETTING_RANGES.share"
        />
        <SettingSlider
          v-if="!robot.wheels"
          v-model="settings.lift"
          label="Step height"
          :text="texts.lift"
          v-bind="SETTING_RANGES.share"
        />
      </div>

      <hr class="sm:hidden" />

      <div class="flex flex-col gap-4">
        <div>
          <SegmentedControl v-model="settings.finish" label="Finish" :options="FINISH_OPTIONS" />
          <div v-if="settings.finish === 'load'" class="mt-2.5">
            <div class="h-2 rounded-full" :style="{ backgroundImage: LOAD_GRADIENT }" />
            <p class="mt-1.5 flex justify-between text-xs text-muted-foreground">
              <span>Less load</span>
              <span>More load</span>
            </p>
            <p class="mt-1 text-xs text-muted-foreground">
              Follows the weight on each leg. It is a picture, not a stress analysis.
            </p>
          </div>
        </div>

        <SegmentedControl v-model="settings.camera" label="Camera" :options="CAMERA_OPTIONS" />

        <Button
          variant="outline"
          size="lg"
          class="mt-auto w-full"
          :disabled="isDefault"
          @click="emit('restore')"
        >
          <Undo2 />
          Restore defaults
        </Button>
      </div>
    </TabsContent>

    <TabsContent value="servos">
      <ServoTable :robot-name="robot.name" :servos="servos" :feet="feet" />
    </TabsContent>

    <TabsContent value="parts">
      <PartsList :robot="settings.robot" />
    </TabsContent>
  </Tabs>
</template>
