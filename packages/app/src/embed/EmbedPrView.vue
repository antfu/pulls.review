<script setup lang="ts">
import type { DiffsStore } from '../stores/types'
import ActionButton from '@antfu/design/components/Action/ActionButton.vue'
import FeedbackEmptyState from '@antfu/design/components/Feedback/FeedbackEmptyState.vue'
import FeedbackLoading from '@antfu/design/components/Feedback/FeedbackLoading.vue'
import DiffsPage from '../components/diff/DiffsPage.vue'

// Renders the embedded PR diff view for a shared store created by `useEmbedPrStore`.
// Embedded-only UI keys off the compile-time `import.meta.env.PR_EMBED` flag directly.
defineProps<{
  document?: Document | ShadowRoot
  store: DiffsStore
  windowScroll?: boolean
}>()
</script>

<template>
  <DiffsPage
    :document
    :store="store"
    :window-scroll="windowScroll"
  >
    <template #loading>
      <FeedbackLoading :text="$t('pr.loading')" />
    </template>
    <template #error="{ error: err, retry }">
      <FeedbackEmptyState
        icon="i-ph:warning-duotone"
        :title="$t('pr.loadFailed')"
      >
        <template #hint>
          {{ err.message }}
        </template>
        <template #actions>
          <ActionButton variant="primary" @click="retry">
            {{ $t('common.retry') }}
          </ActionButton>
        </template>
      </FeedbackEmptyState>
    </template>
  </DiffsPage>
</template>
