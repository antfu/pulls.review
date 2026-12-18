import { describe, expect, it } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { resolver } from 'vue-router/auto-resolver'
import { experimental_createRouter } from 'vue-router/experimental'
import { routeForPage } from './pages'

const router = experimental_createRouter({ history: createMemoryHistory(), resolver })

describe('local page routes', () => {
  it('opens one commit of a page with ?commit=', () => {
    expect(router.resolve(routeForPage({ kind: 'worktree' }, 'aaa')).fullPath).toBe('/worktree?commit=aaa')
    expect(router.resolve(routeForPage({ kind: 'branch', branch: 'feat/x' }, 'aaa')).fullPath).toBe('/branch/feat/x?commit=aaa')
    expect(router.resolve(routeForPage({ kind: 'worktree' })).fullPath).toBe('/worktree')
  })

  it('preserves a valid branch name containing #', () => {
    const route = router.resolve(routeForPage({ kind: 'branch', branch: 'feature#topic' }))
    expect(route).toMatchObject({ hash: '', params: { branch: 'feature#topic' } })
  })

  it('preserves # in a local compare range', () => {
    const route = router.resolve(routeForPage({ kind: 'compare', range: 'main...feature#topic' }))
    expect(route).toMatchObject({ hash: '', params: { range: 'main...feature#topic' } })
  })

  it.each([['branch', '/branch/feat/x'], ['compare', '/compare/main...feat/x']] as const)('keeps the slashes of a %s route readable', (kind, path) => {
    const page = kind === 'branch' ? { kind, branch: 'feat/x' } : { kind, range: 'main...feat/x' }
    expect(router.resolve(routeForPage(page)).fullPath).toBe(path)
  })

  it.each(['/branch/', '/compare/'])('opens no page for an empty %s', (path) => {
    expect(router.resolve(path).matched).toEqual([])
  })

  it.each(['feature%topic', 'feat/x'])('preserves the %s branch route', (branch) => {
    const route = router.resolve(routeForPage({ kind: 'branch', branch }))
    expect(route).toMatchObject({ params: { branch } })
  })
})
