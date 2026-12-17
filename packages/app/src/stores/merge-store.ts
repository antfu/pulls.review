import type { MergeCommitMessage, MergeMethod, MergeStatus, MergingApi } from '@pulls.review/core/types'
import type { DiffsStoreMerge, MergeAction } from './types'
import type { WriteAccess } from './write-access'
import { computed, reactive, ref } from 'vue'
import { localizeError } from '../i18n/core-messages'
import { lastMergeMethod } from '../state/merge-method'

export interface MergeStoreOptions {
  access: WriteAccess
  /** The PR's own state changed (merged, closed, reopened, draft): the diff header shows it, so it refetches. */
  onStateChange: () => Promise<void>
}

/** Fields the viewer left empty take the repository's defaults. */
function messageInput(message: MergeCommitMessage): MergeCommitMessage {
  return { title: message.title?.trim() || undefined, body: message.body?.trim() || undefined }
}

/**
 * The merge sub-store behind `DiffsStore.merge` - same `reactive()` construction as
 * `createReviewsStore`, created by `createDiffsStore` for a source with
 * `DiffSource.merging`. Errors land in `error` instead of throwing, since the panel
 * shows them in place.
 */
export function createMergeStore(api: MergingApi, opts: MergeStoreOptions): DiffsStoreMerge {
  const { access } = opts
  const status = ref<MergeStatus>()
  const isLoading = ref(false)
  const error = ref<Error>()
  const busy = ref<MergeAction>()

  const preferredMethod = computed(() => {
    const methods = status.value?.methods ?? []
    const last = lastMergeMethod.value
    return last && methods.includes(last) ? last : methods[0]
  })

  async function refetch() {
    status.value = await api.fetch()
  }

  /** The merge state needs GraphQL, so it needs a token: anonymous viewers get no merge box. */
  async function load() {
    isLoading.value = true
    try {
      await access.resolve()
      if (!access.viewerLogin.value)
        return
      await refetch()
      error.value = undefined
    }
    catch (err) {
      error.value = localizeError(err)
    }
    finally {
      isLoading.value = false
    }
  }

  /** Runs one action at a time, then refetches whatever happened. */
  async function run(action: MergeAction, task: (current: MergeStatus) => Promise<void>, changesState = false) {
    const current = status.value
    if (!current || busy.value)
      return
    busy.value = action
    error.value = undefined
    let done = false
    try {
      await access.write(() => task(current))
      done = true
    }
    catch (err) {
      error.value = localizeError(err)
    }
    try {
      await refetch()
      if (done && changesState)
        await opts.onStateChange()
    }
    catch (err) {
      error.value ??= localizeError(err)
    }
    finally {
      busy.value = undefined
    }
  }

  async function merge(method: MergeMethod, message: MergeCommitMessage, deleteBranch: boolean) {
    lastMergeMethod.value = method
    await run('merge', async (current) => {
      await api.merge({ ...messageInput(message), method, headSha: current.headSha })
      // The merge stands even if the branch can't be deleted: report it, don't undo it.
      if (deleteBranch && !current.crossRepository && !current.deletesBranchOnMerge) {
        try {
          await api.deleteBranch(current.headRef)
        }
        catch (err) {
          error.value = localizeError(err)
        }
      }
    }, true)
  }

  async function enableAutoMerge(method: MergeMethod, message: MergeCommitMessage) {
    lastMergeMethod.value = method
    await run('autoMerge', current => api.enableAutoMerge({ ...messageInput(message), pullRequestId: current.nodeId, method, headSha: current.headSha }))
  }

  async function rerunFailedChecks() {
    await run('rerun', current => api.rerunFailedChecks(current.checks.flatMap(check => check.state === 'failure' && check.runId !== undefined ? [check.runId] : [])))
  }

  return reactive({
    status,
    isLoading,
    error,
    busy,
    canWrite: access.canWrite,
    preferredMethod,
    load,
    checkSteps: (checkId: string) => api.checkSteps(checkId),
    merge,
    enableAutoMerge,
    disableAutoMerge: () => run('disableAutoMerge', current => api.disableAutoMerge(current.nodeId)),
    updateBranch: () => run('updateBranch', current => api.updateBranch(current.headSha)),
    rerunFailedChecks,
    setDraft: (draft: boolean) => run(draft ? 'draft' : 'ready', current => api.setDraft(current.nodeId, draft), true),
    setState: (state: 'open' | 'closed') => run(state === 'closed' ? 'close' : 'reopen', () => api.setState(state), true),
  }) as DiffsStoreMerge
}
