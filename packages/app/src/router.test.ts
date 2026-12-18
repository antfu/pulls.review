import { describe, expect, it } from 'vitest'
import { router } from './router'

describe('router', () => {
  it('keeps the site off the pages that need the local server', async () => {
    await router.push('/gh/antfu/diffs')
    await router.push('/worktree')
    expect(router.currentRoute.value.path).toBe('/gh/antfu/diffs')
  })
})
