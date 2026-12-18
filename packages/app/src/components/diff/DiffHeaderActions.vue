<script setup lang="ts">
import type { DiffsStore } from '../../stores/types'
import { computed } from 'vue'
import DiffAnalyzeButton from './DiffAnalyzeButton.vue'
import DiffShareButton from './DiffShareButton.vue'

const props = defineProps<{
  store: DiffsStore
  document?: Document | ShadowRoot
}>()

// Share is for results the viewer generated - a loaded shared result is credited, not re-shared.
const canShareResult = computed(() => props.store.shared && props.store.llm && props.store.aiResult && !props.store.aiResult.sharedBy)
</script>

<!-- The actions on the AI analysis, kept as one group next to the groups it produces. -->
<template>
  <div v-if="store.llm" class="flex shrink-0 items-center gap-1.5">
    <DiffAnalyzeButton :store="store" :document="document" />
    <DiffShareButton v-if="canShareResult" :store="store" :document="document" />
  </div>
</template>
