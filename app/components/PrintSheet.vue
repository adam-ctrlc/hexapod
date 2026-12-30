<script setup lang="ts">
import { printedSheet } from '~/lib/export'
</script>

<template>
  <Teleport to="body">
    <section v-if="printedSheet" class="hidden p-8 text-black print:block">
      <h1 class="text-xl font-semibold">{{ printedSheet.title }}</h1>
      <table class="mt-4 w-full border-collapse text-sm tabular-nums">
        <thead>
          <tr>
            <th
              v-for="header in printedSheet.headers"
              :key="header"
              class="border-b border-black py-1.5 text-left font-semibold"
            >
              {{ header }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, index) in printedSheet.rows" :key="index" class="break-inside-avoid">
            <td v-for="(cell, column) in row" :key="column" class="border-b border-gray-300 py-1.5">
              {{ cell }}
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  </Teleport>
</template>
