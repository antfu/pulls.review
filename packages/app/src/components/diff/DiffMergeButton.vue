<script setup lang="ts">
import type { DiffsStoreMerge } from '../../stores/types'
import { computed } from 'vue'
import { MERGE_SUMMARY_ICON, mergeSummary } from './merge-summary'

const props = defineProps<{
  merge: DiffsStoreMerge
  compact?: boolean
}>()

defineEmits<{
  open: []
}>()

const summary = computed(() => props.merge.status && mergeSummary(props.merge.status))
</script>

<template>
  <button
    v-if="summary"
    type="button"
    class="flex shrink-0 items-center gap-1.5 whitespace-nowrap border border-base rounded-md px-2 py-0.5 text-sm transition hover:bg-hover"
    :title="$t('merge.open')"
    :aria-label="`${$t('merge.open')}: ${$t(`merge.summary.${summary}`)}`"
    @click="$emit('open')"
  >
    <span :class="MERGE_SUMMARY_ICON[summary]" class="shrink-0" aria-hidden="true" />
    <span :class="compact ? 'hidden sm:inline' : undefined">{{ $t(`merge.summary.${summary}`) }}</span>
  </button>
</template>
