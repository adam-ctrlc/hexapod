<template>
  <div class="relative h-full overflow-hidden" aria-busy="true" aria-label="Loading the robot">
    <Skeleton
      class="absolute top-3 left-3 h-9 w-40 rounded-full bg-foreground/10 sm:top-4 sm:left-4"
    />

    <div class="absolute top-3 right-3 flex gap-1.5 sm:top-4 sm:right-4">
      <Skeleton
        v-for="button in 5"
        :key="button"
        class="size-9 rounded-full bg-foreground/10 touch:first:hidden"
      />
    </div>

    <Skeleton
      class="absolute bottom-3 left-1/2 h-[9.625rem] w-[36.4rem] -translate-x-1/2 rounded-2xl bg-foreground/10 touch:hidden"
    />

    <div
      class="absolute inset-x-3 bottom-3 hidden grid-cols-[auto_1fr_auto] items-end gap-3 touch:grid"
    >
      <Skeleton
        class="col-span-3 mx-auto h-9 w-full rounded-full bg-foreground/10 sm:w-100 short:col-span-1 short:col-start-2 short:row-start-1"
      />
      <Skeleton class="col-start-1 size-34 rounded-full bg-foreground/10 short:row-start-1" />
      <Skeleton
        class="col-start-3 h-25.5 w-39 rounded-xl bg-foreground/10 min-[380px]:h-27.5 min-[380px]:w-42 short:row-start-1"
      />
    </div>
  </div>
</template>
