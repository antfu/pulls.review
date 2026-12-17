<script setup lang="ts">
import type { LocalPage } from '../local/pages'
import ActionButton from '@antfu/design/components/Action/ActionButton.vue'
import FeedbackEmptyState from '@antfu/design/components/Feedback/FeedbackEmptyState.vue'
import FeedbackLoading from '@antfu/design/components/Feedback/FeedbackLoading.vue'
import { computed, inject, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAppContext } from '../app-context'
import DiffsPage from '../components/diff/DiffsPage.vue'
import { useCommitView } from '../composables/useCommitView'
import { useDocumentTitle } from '../composables/useDocumentTitle'
import { localRpcKey } from '../local/local-rpc-key'
import { routeForPage, targetFor } from '../local/pages'
import { createRpcSource } from '../local/rpc-backends'
import { createDiffsStore } from '../stores/diffs-store'

const props = defineProps<{ page: LocalPage, commit?: string }>()

// Only the `PR_LOCAL` build routes here, after `installLocal` provides the RPC client.
const rpc = inject(localRpcKey)!
const { cache, llm } = useAppContext()
const router = useRouter()

const commit = computed({
  get: () => props.commit,
  set: sha => router.push(routeForPage(props.page, sha)),
})

// Read once: another page is another path, which remounts this one.
const parent = createDiffsStore(createRpcSource(rpc, targetFor(props.page, rpc)), { cache, llm })
const { store, commitNav, selected } = useCommitView(commit, parent, sha => createRpcSource(rpc, Promise.resolve(sha)), { cache, llm })

useDocumentTitle(() => store.value.diff?.title ?? router.resolve(routeForPage(props.page)).path)

onMounted(() => parent.load())
</script>

<template>
  <main>
    <!-- Keyed by commit: another diff starts with fresh collapse state and virtualizer. -->
    <DiffsPage :key="selected ?? ''" :store="store" :commit-nav="commitNav">
      <template #loading>
        <FeedbackLoading :text="$t('local.loading')" />
      </template>
      <template #error="{ error: err, retry }">
        <FeedbackEmptyState icon="i-ph:warning-duotone" :title="$t('local.loadFailed')">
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
  </main>
</template>
