import type { MergingApi } from '@pulls.review/core/types'
import { diagnostics } from '@pulls.review/core/diagnostics'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockMergeStatus } from '../../test/fixtures/mock-merge'
import { lastMergeMethod } from '../state/merge-method'
import { createMergeStore } from './merge-store'
import { createWriteAccess } from './write-access'

function fakeApi(overrides: Partial<MergingApi> = {}): MergingApi {
  return {
    fetch: vi.fn(async () => mockMergeStatus()),
    checkSteps: vi.fn(async () => []),
    merge: vi.fn(async () => {}),
    enableAutoMerge: vi.fn(async () => {}),
    disableAutoMerge: vi.fn(async () => {}),
    updateBranch: vi.fn(async () => {}),
    deleteBranch: vi.fn(async () => {}),
    rerunFailedChecks: vi.fn(async () => {}),
    setDraft: vi.fn(async () => {}),
    setState: vi.fn(async () => {}),
    ...overrides,
  }
}

function makeStore(api: MergingApi, login: string | undefined) {
  const onStateChange = vi.fn(async () => {})
  const access = createWriteAccess(async () => login ? { login, canWrite: true } : undefined)
  return { store: createMergeStore(api, { access, onStateChange }), onStateChange }
}

beforeEach(() => {
  localStorage.clear()
  lastMergeMethod.value = null
})

describe('createMergeStore', () => {
  it('stays empty for an anonymous viewer, since the merge state needs a token', async () => {
    const api = fakeApi()
    const { store } = makeStore(api, undefined)
    await store.load()
    expect(api.fetch).not.toHaveBeenCalled()
    expect(store.status).toBeUndefined()
  })

  it('merges at the head the viewer saw, deletes the branch, and refreshes the diff', async () => {
    const api = fakeApi()
    const { store, onStateChange } = makeStore(api, 'octocat')
    await store.load()
    await store.merge('squash', { title: '  ', body: 'Body' }, true)
    expect(api.merge).toHaveBeenCalledWith({ method: 'squash', headSha: 'abc1234', title: undefined, body: 'Body' })
    expect(api.deleteBranch).toHaveBeenCalledWith('feat/merge-box')
    expect(onStateChange).toHaveBeenCalledOnce()
    expect(lastMergeMethod.value).toBe('squash')
    expect(store.busy).toBeUndefined()
  })

  it('never deletes a fork branch or one the repository deletes itself', async () => {
    const api = fakeApi({ fetch: vi.fn(async () => mockMergeStatus({ crossRepository: true })) })
    const { store } = makeStore(api, 'octocat')
    await store.load()
    await store.merge('merge', {}, true)
    expect(api.deleteBranch).not.toHaveBeenCalled()
  })

  it('keeps a merge that succeeded when deleting the branch fails', async () => {
    const api = fakeApi({
      deleteBranch: vi.fn(async () => {
        throw new Error('Reference does not exist')
      }),
    })
    const { store, onStateChange } = makeStore(api, 'octocat')
    await store.load()
    await store.merge('merge', {}, true)
    expect(store.error?.message).toBe('Reference does not exist')
    expect(onStateChange).toHaveBeenCalledOnce()
  })

  it('reports a missing token permission without turning off every write', async () => {
    const api = fakeApi({
      merge: vi.fn(async () => {
        throw diagnostics.permissionMissing({ reason: 'Resource not accessible by personal access token', permission: 'contents' })
      }),
    })
    const { store, onStateChange } = makeStore(api, 'octocat')
    await store.load()
    await store.merge('merge', {}, false)
    expect(store.error?.message).toContain('Contents: Read and write')
    expect(store.canWrite).toBe(true)
    expect(onStateChange).not.toHaveBeenCalled()
  })

  it('re-runs each failed workflow run that has an id', async () => {
    const api = fakeApi({
      fetch: vi.fn(async () => mockMergeStatus({
        checks: [
          { id: 'a', name: 'a', state: 'failure', required: false, runId: 7, hasSteps: true },
          { id: 'b', name: 'b', state: 'failure', required: false, hasSteps: false },
          { id: 'c', name: 'c', state: 'success', required: false, runId: 8, hasSteps: true },
        ],
      })),
    })
    const { store } = makeStore(api, 'octocat')
    await store.load()
    await store.rerunFailedChecks()
    expect(api.rerunFailedChecks).toHaveBeenCalledWith([7])
  })

  it('offers the last used method only where the repository allows it', async () => {
    lastMergeMethod.value = 'rebase'
    const { store } = makeStore(fakeApi({ fetch: vi.fn(async () => mockMergeStatus({ methods: ['squash', 'merge'] })) }), 'octocat')
    await store.load()
    expect(store.preferredMethod).toBe('squash')
  })
})
