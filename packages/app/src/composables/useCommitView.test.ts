import type { DiffSource, DiffsPayload } from '@pulls.review/core/types'
import { createCacheRepositories } from '@pulls.review/core/cache'
import { createStorage } from 'unstorage'
import memoryDriver from 'unstorage/drivers/memory'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { createDiffsStore } from '../stores/diffs-store'
import { useCommitView } from './useCommitView'

const COMMITS = [
  { sha: 'aaa', message: 'one' },
  { sha: 'bbb', message: 'two' },
]

function source(payload: Omit<DiffsPayload, 'files'>): DiffSource {
  return {
    key: async () => JSON.stringify(payload.ref),
    fetch: async () => ({ ...payload, files: [] }),
  }
}

const parentPayload: Omit<DiffsPayload, 'files'> = {
  ref: { kind: 'paste', hash: 'parent' },
  title: 'parent',
  commits: COMMITS,
}

const scrollTo = vi.fn()
let scope = effectScope()
beforeEach(() => vi.stubGlobal('scrollTo', scrollTo))
afterEach(() => {
  scope.stop()
  vi.unstubAllGlobals()
  scrollTo.mockReset()
})

async function setup(initial?: string, commits: DiffsPayload['commits'] = COMMITS) {
  const cache = createCacheRepositories(createStorage({ driver: memoryDriver() }))
  const fetched: string[] = []
  const commit = ref(initial)
  scope = effectScope()
  const view = scope.run(() => {
    const parent = createDiffsStore(source({ ...parentPayload, commits }), { cache })
    parent.load()
    return useCommitView(
      commit,
      parent,
      (sha) => {
        fetched.push(sha)
        return source({ ref: { kind: 'paste', hash: sha }, title: `commit ${sha}` })
      },
      { cache },
    )
  })!
  await vi.waitFor(() => expect(view.store.value.diff).toBeDefined())
  return { view, commit, fetched }
}

describe('useCommitView', () => {
  it('shows the whole diff and lists its commits when no commit is selected', async () => {
    const { view } = await setup()

    expect(view.store.value.diff?.title).toBe('parent')
    expect(view.commitNav.value).toMatchObject({ commits: COMMITS, selected: undefined })
  })

  it('offers no navigation for a diff with a single commit', async () => {
    const { view } = await setup(undefined, [COMMITS[0]!])
    await vi.waitFor(() => expect(view.store.value.diff?.title).toBe('parent'))
    expect(view.commitNav.value).toBeUndefined()
  })

  it('opens the selected commit as its own diff and returns to the parent when cleared', async () => {
    const { view, fetched } = await setup('bbb')

    await vi.waitFor(() => expect(view.store.value.diff?.title).toBe('commit bbb'))
    expect(view.commitNav.value?.selected).toBe('bbb')
    expect(fetched).toEqual(['bbb'])

    view.commitNav.value!.select()
    await vi.waitFor(() => expect(view.store.value.diff?.title).toBe('parent'))
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 })
  })

  it('selecting a commit writes it back to the given ref', async () => {
    const { view, commit } = await setup()

    view.commitNav.value!.select('aaa')
    expect(commit.value).toBe('aaa')
    await vi.waitFor(() => expect(view.store.value.diff?.title).toBe('commit aaa'))
  })

  it('follows the ref when it changes from outside, as on history back', async () => {
    const { view, commit } = await setup('aaa')
    await vi.waitFor(() => expect(view.store.value.diff?.title).toBe('commit aaa'))

    commit.value = undefined
    await vi.waitFor(() => expect(view.store.value.diff?.title).toBe('parent'))
  })
})
