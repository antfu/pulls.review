<script setup lang="ts">
import type { DiffsStoreMerge } from '../../stores/types'
import ActionButton from '@antfu/design/components/Action/ActionButton.vue'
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
  <ActionButton
    v-if="summary"
    class="shrink-0 whitespace-nowrap"
    size="sm"
    :icon="MERGE_SUMMARY_ICON[summary]"
    :title="$t('merge.open')"
    :aria-label="`${$t('merge.open')}: ${$t(`merge.summary.${summary}`)}`"
    @click="$emit('open')"
  >
    <span :class="compact ? 'hidden sm:inline' : undefined">{{ $t(`merge.summary.${summary}`) }}</span>
  </ActionButton>
</template>
