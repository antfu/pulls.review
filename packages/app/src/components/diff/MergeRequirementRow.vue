<script setup lang="ts">
import type { RequirementTone } from './merge-summary'
import { REQUIREMENT_ICON } from './merge-summary'

defineProps<{
  tone: RequirementTone
  title: string
  /** One muted line under the title. */
  detail?: string
}>()
</script>

<template>
  <section class="flex flex-col gap-2 border-t border-base py-3">
    <div class="flex items-center gap-3">
      <span :class="REQUIREMENT_ICON[tone]" class="shrink-0 text-lg" aria-hidden="true" />
      <div class="min-w-0 flex flex-1 flex-col">
        <span class="text-sm font-medium">{{ title }}</span>
        <span v-if="detail" class="truncate text-xs op-fade">{{ detail }}</span>
      </div>
      <div class="flex shrink-0 items-center gap-1">
        <slot name="actions" />
      </div>
    </div>
    <slot />
  </section>
</template>
