import type { RoutableRef } from './source-routes'
import { describe, expect, it } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { resolver } from 'vue-router/auto-resolver'
import { experimental_createRouter } from 'vue-router/experimental'
import { githubPullsUrl, githubUrlForRef, parentForRef, routeForRef, routeFromGithubUrl } from './source-routes'

const router = experimental_createRouter({ history: createMemoryHistory(), resolver })

describe('source routes', () => {
  it.each<[RoutableRef, string]>([
    [{ kind: 'github-pr', owner: 'antfu', repo: 'diffs', number: '12' }, '/gh/antfu/diffs/12'],
    [{ kind: 'github-compare', owner: 'antfu', repo: 'diffs', base: 'main', head: 'feat/nested-branch' }, '/gh/antfu/diffs/compare/main...feat/nested-branch'],
    [{ kind: 'github-compare', owner: 'antfu', repo: 'diffs', base: 'v1.0.0', head: 'a1b2c3d' }, '/gh/antfu/diffs/compare/v1.0.0...a1b2c3d'],
    [{ kind: 'github-commit', owner: 'antfu', repo: 'diffs', sha: 'a1b2c3d4' }, '/gh/antfu/diffs/commit/a1b2c3d4'],
  ])('opens %o at %s', (ref, path) => {
    expect(router.resolve(routeForRef(ref)).fullPath).toBe(path)
    expect(router.resolve(path).name).toBe(ref.kind)
    expect(router.resolve(parentForRef(ref)!.route).fullPath).toBe('/gh/antfu/diffs')
    expect(parentForRef(ref)).toMatchObject({
      label: 'antfu/diffs',
      url: 'https://github.com/antfu/diffs',
      owner: 'antfu',
      repo: 'diffs',
    })
    // The github.com page it falls back to opens the same page again when pasted.
    expect(router.resolve(routeFromGithubUrl(githubUrlForRef(ref))!).fullPath).toBe(path)
  })

  it('escapes a branch name on the github.com compare link', () => {
    const ref: RoutableRef = { kind: 'github-compare', owner: 'antfu', repo: 'diffs', base: 'main', head: 'feat/#1' }
    expect(githubUrlForRef(ref)).toBe('https://github.com/antfu/diffs/compare/main...feat/%231')
    expect(routeFromGithubUrl(githubUrlForRef(ref))).toMatchObject({ params: { range: { base: 'main', head: 'feat/#1' } } })
  })

  it('links a repo page back to its pull request list on github.com', () => {
    expect(githubPullsUrl('antfu', 'diffs')).toBe('https://github.com/antfu/diffs/pulls')
    expect(router.resolve(routeFromGithubUrl(githubPullsUrl('antfu', 'diffs'))!).fullPath).toBe('/gh/antfu/diffs')
  })

  it('does not take a non-numeric segment for a pull request', () => {
    expect(router.resolve('/gh/antfu/diffs/main').matched).toEqual([])
  })

  it('reads both sides of a compare range from its route', () => {
    expect(router.resolve('/gh/antfu/diffs/compare/main...feat/x')).toMatchObject({ name: 'github-compare', params: { range: { base: 'main', head: 'feat/x' } } })
    expect(router.resolve('/gh/antfu/diffs/compare/main').matched).toEqual([])
  })

  it('reads the shared analysis author and the selected commit from the query', () => {
    expect(router.resolve('/gh/antfu/diffs/12?from=bot&commit=abc').params).toMatchObject({ number: 12, from: 'bot', commit: 'abc' })
  })

  it('keeps the shared analysis author when it opens or leaves a commit', () => {
    const ref: RoutableRef = { kind: 'github-pr', owner: 'antfu', repo: 'diffs', number: '12' }
    expect(router.resolve(routeForRef(ref, { from: 'bot', commit: 'aaa' })).fullPath).toBe('/gh/antfu/diffs/12?from=bot&commit=aaa')
    expect(router.resolve(routeForRef(ref, { from: 'bot' })).fullPath).toBe('/gh/antfu/diffs/12?from=bot')
  })

  it('gives a paste no route and no parent', () => {
    expect(routeForRef({ kind: 'paste', hash: 'abc' })).toBeUndefined()
    expect(parentForRef({ kind: 'paste', hash: 'abc' })).toBeUndefined()
  })

  it('reads PR, compare, commit, repo and PR-list URLs from github.com', () => {
    const path = (text: string) => router.resolve(routeFromGithubUrl(text)!).fullPath
    expect(path('https://github.com/antfu/diffs/pull/12/files')).toBe('/gh/antfu/diffs/12')
    expect(path('https://github.com/antfu/diffs/compare/main...feat/x')).toBe('/gh/antfu/diffs/compare/main...feat/x')
    expect(path('https://github.com/antfu/diffs/commit/a1b2c3d?diff=split')).toBe('/gh/antfu/diffs/commit/a1b2c3d')
    expect(path('github.com/antfu/diffs')).toBe('/gh/antfu/diffs')
    expect(path('https://github.com/antfu/diffs/pulls')).toBe('/gh/antfu/diffs')
    expect(path('antfu/diffs#12')).toBe('/gh/antfu/diffs/12')
    expect(routeFromGithubUrl('https://github.com/antfu/diffs/compare/main')).toBeUndefined()
    expect(routeFromGithubUrl('https://example.com/antfu/diffs')).toBeUndefined()
  })
})
