<script setup lang="ts">
import type { DiffsStore } from '../../stores/types'
import DisplayDonut from '@antfu/design/components/Display/DisplayDonut.vue'
import { fileReviewKey } from '@pulls.review/core/types'
import { computed, ref } from 'vue'
import DiffReviewButton from './DiffReviewButton.vue'
import DiffStats from './DiffStats.vue'
import ReviewProgressModal from './ReviewProgressModal.vue'
import ReviewSubmitModal from './ReviewSubmitModal.vue'

const props = defineProps<{
  document?: Document | ShadowRoot
  store: DiffsStore
  compact?: boolean
}>()

// `store.diff` is guaranteed set - `DiffsPage` only renders the header once it is.
const files = computed(() => props.store.diff!.files)
const totalFiles = computed(() => files.value.length)
const reviewedCount = computed(() => files.value.filter(file => props.store.reviewed.has(fileReviewKey(file))).length)
const additions = computed(() => files.value.reduce((sum, file) => sum + file.additions, 0))
const deletions = computed(() => files.value.reduce((sum, file) => sum + file.deletions, 0))
const progress = computed(() => totalFiles.value === 0 ? 1 : reviewedCount.value / totalFiles.value)

const reviews = computed(() => props.store.reviews)
const reviewModalOpen = ref(false)
const progressModalOpen = ref(false)
</script>

<template>
  <div class="flex items-center gap-2 text-sm">
    <DiffStats v-if="!compact" :additions="additions" :deletions="deletions" />
    <button
      type="button"
      class="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 py-0.5 transition -mx-1.5 hover:bg-hover"
      :title="$t('reviewProgress.title')"
      :aria-expanded="progressModalOpen"
      @click="progressModalOpen = true"
    >
      <DisplayDonut :value="progress" :size="compact ? 16 : 18" :thickness="3" />
      <span v-if="compact" class="text-xs font-mono">{{ reviewedCount }}<span class="opacity-50">/{{ totalFiles }}</span></span>
      <span v-else>{{ reviewedCount }} <span class="text-xs opacity-50">{{ $t('pr.reviewedOf', { total: totalFiles }) }}</span></span>
    </button>
    <DiffReviewButton
      v-if="reviews?.canWrite"
      :pending-comment-count="reviews.pendingCommentCount"
      :compact="compact"
      @review="reviewModalOpen = true"
    />

    <ReviewSubmitModal
      v-if="reviews"
      v-model:open="reviewModalOpen"
      :reviews="reviews"
      :author-login="store.diff?.author?.name"
      :document="document"
    />
    <ReviewProgressModal
      v-model:open="progressModalOpen"
      :store="store"
      :document="document"
    />
  </div>
</template>
