<script setup lang="ts">
import type { DiffsStore } from '../../stores/types'
import ActionButton from '@antfu/design/components/Action/ActionButton.vue'
import DisplayDonut from '@antfu/design/components/Display/DisplayDonut.vue'
import { computed, ref } from 'vue'
import DiffMergeButton from './DiffMergeButton.vue'
import DiffReviewButton from './DiffReviewButton.vue'
import DiffStats from './DiffStats.vue'
import MergePanelModal from './MergePanelModal.vue'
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
const reviewedCount = computed(() => files.value.filter(file => props.store.reviewed.has(file.sha)).length)
const additions = computed(() => files.value.reduce((sum, file) => sum + file.additions, 0))
const deletions = computed(() => files.value.reduce((sum, file) => sum + file.deletions, 0))
const progress = computed(() => totalFiles.value === 0 ? 1 : reviewedCount.value / totalFiles.value)

const reviews = computed(() => props.store.reviews)
const reviewModalOpen = ref(false)
const progressModalOpen = ref(false)

// On github.com the page's own merge box sits right next to the embed, so only the site shows one.
const merge = computed(() => import.meta.env.PR_EMBED ? undefined : props.store.merge)
const mergeModalOpen = ref(false)
</script>

<template>
  <div class="flex items-center gap-2 text-sm">
    <DiffStats v-if="!compact" :additions="additions" :deletions="deletions" />
    <ActionButton
      class="shrink-0 whitespace-nowrap"
      size="sm"
      :title="$t('reviewProgress.title')"
      :aria-expanded="progressModalOpen"
      @click="progressModalOpen = true"
    >
      <DisplayDonut :value="progress" :size="compact ? 16 : 18" :thickness="3" />
      <span v-if="compact" class="text-xs font-mono">{{ reviewedCount }}<span class="opacity-50">/{{ totalFiles }}</span></span>
      <span v-else>{{ reviewedCount }} <span class="text-xs opacity-50">{{ $t('pr.reviewedOf', { total: totalFiles }) }}</span></span>
    </ActionButton>
    <!-- Facts come first, then every action as one run: the caller's actions, review, merge. -->
    <slot />
    <DiffReviewButton
      v-if="reviews?.canWrite"
      :pending-comment-count="reviews.pendingCommentCount"
      :compact="compact"
      @review="reviewModalOpen = true"
    />
    <DiffMergeButton
      v-if="merge"
      :merge="merge"
      :compact="compact"
      @open="mergeModalOpen = true"
    />

    <ReviewSubmitModal
      v-if="reviews"
      v-model:open="reviewModalOpen"
      :reviews="reviews"
      :author-login="store.diff?.author?.name"
      :document="document"
    />
    <MergePanelModal
      v-if="merge"
      v-model:open="mergeModalOpen"
      :merge="merge"
      :document="document"
    />
    <ReviewProgressModal
      v-model:open="progressModalOpen"
      :store="store"
      :document="document"
    />
  </div>
</template>
