<script setup lang="ts">
import ActionButton from '@antfu/design/components/Action/ActionButton.vue'
import DisplayNumberBadge from '@antfu/design/components/Display/DisplayNumberBadge.vue'

defineProps<{
  pendingCommentCount: number
  compact?: boolean
}>()

defineEmits<{
  review: []
}>()
</script>

<template>
  <div class="relative shrink-0" :class="pendingCommentCount > 0 ? 'mr-1.5' : undefined">
    <ActionButton
      size="sm"
      variant="action"
      icon="i-ph:chat-centered-text-duotone"
      :aria-label="$t('review.addReview')"
      :title="$t('review.addReview')"
      @click="$emit('review')"
    >
      <span :class="compact ? 'hidden sm:inline' : undefined">{{ $t('review.addReview') }}</span>
    </ActionButton>
    <DisplayNumberBadge v-if="pendingCommentCount > 0" :value="pendingCommentCount" class="absolute right--2 top--2" />
  </div>
</template>
