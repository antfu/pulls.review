import type { EffectScope, Ref } from 'vue'
import type { DiffsStore } from '../stores/types'
import type { EmbedPr } from './githubIntegration'
import { createGithubPullRequestSource } from '@pulls.review/core/github'
import { computed, effectScope, onScopeDispose, shallowRef, watch } from 'vue'
import { useAppContext } from '../app-context'
import { resolveStoredTokenMeta } from '../composables/useGithubTokenMeta'
import { createDiffsStore } from '../stores/diffs-store'

/**
 * Owns one eagerly-loaded `DiffsStore` per PR so the tab/drawer dot can light up before
 * either surface opens, and switching between tab and drawer keeps review/AI state intact.
 */
export function useEmbedPrStore(pr: Ref<EmbedPr | undefined>) {
  const { cache, credentials } = useAppContext()
  const prKey = computed(() => pr.value && `${pr.value.owner}/${pr.value.repo}#${pr.value.number}`)
  const store = shallowRef<DiffsStore>()
  let scope: EffectScope | undefined

  function dispose() {
    scope?.stop()
    scope = undefined
    store.value = undefined
  }

  watch(prKey, () => {
    dispose()
    const current = pr.value
    if (!current)
      return
    scope = effectScope()
    const next = scope.run(() => createDiffsStore(
      createGithubPullRequestSource(current, credentials, { tokenMeta: resolveStoredTokenMeta }),
      { cache },
    ))!
    store.value = next
    void next.load()
  }, { immediate: true })

  onScopeDispose(dispose)

  const hasSharedResult = computed(() => {
    const current = store.value
    return !!current?.shared?.candidates.length || !!current?.aiResult?.sharedBy
  })

  return {
    prKey,
    store,
    hasSharedResult,
  }
}
