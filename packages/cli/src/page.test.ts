import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { browserPath, pageFor, sharedAnalysisQuery } from './page'

let repo: string

function git(...args: string[]) {
  return execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'pulls-review-page-'))
  git('init', '-q', '-b', 'main')
  git('config', 'user.email', 'dev@example.com')
  git('config', 'user.name', 'Dev')
  writeFileSync(join(repo, 'a.ts'), 'one\n')
  git('add', '.')
  git('commit', '-q', '-m', 'init')
})

afterEach(() => {
  rmSync(repo, { recursive: true, force: true })
})

describe('pageFor', () => {
  it('opens the picker on the default branch, and the current branch anywhere else', async () => {
    expect(await pageFor(repo, undefined, false)).toBe('/')
    git('switch', '-q', '-c', 'feat/x')
    expect(await pageFor(repo, undefined, false)).toBe('/branch/feat/x')
  })

  it('keeps a valid branch name containing # in the browser path', async () => {
    git('switch', '-q', '-c', 'feature#topic')
    const opened = new URL(browserPath(await pageFor(repo, undefined, false)), 'http://localhost:3000')
    expect(opened.hash).toBe('')
    expect(decodeURIComponent(opened.pathname)).toBe('/branch/feature#topic')
  })

  it.each(['feature%topic', 'feat/x'])('keeps the %s branch path intact', async (branch) => {
    git('branch', branch)
    const opened = new URL(browserPath(await pageFor(repo, branch, false)), 'http://localhost:3000')
    expect(opened.hash).toBe('')
    expect(decodeURIComponent(opened.pathname)).toBe(`/branch/${branch}`)
  })

  it('maps an argument by its shape', async () => {
    git('branch', 'topic')
    expect(await pageFor(repo, 'main...topic', false)).toBe('/compare/main...topic')
    expect(await pageFor(repo, 'v1..v2', false)).toBe('/compare/v1..v2')
    expect(await pageFor(repo, 'topic', false)).toBe('/branch/topic')
    expect(await pageFor(repo, 'HEAD', false)).toBe('/commit/HEAD')
    expect(await pageFor(repo, 'topic', true)).toBe('/worktree')
  })

  it('opens a GitHub target on the site\'s route, without consulting git', async () => {
    expect(await pageFor(undefined, 'antfu/diffs#12', false)).toBe('/gh/antfu/diffs/12')
    expect(await pageFor(undefined, 'https://github.com/antfu/diffs/pull/12/files', false)).toBe('/gh/antfu/diffs/12')
    expect(await pageFor(repo, 'https://github.com/antfu/diffs/compare/main...feat/x', false)).toBe('/gh/antfu/diffs/compare/main...feat/x')
    expect(await pageFor(repo, 'https://github.com/antfu/diffs/commit/a1b2c3d', false)).toBe('/gh/antfu/diffs/commit/a1b2c3d')
    expect(await pageFor(repo, 'https://github.com/antfu/diffs', false)).toBe('/gh/antfu/diffs')
  })

  it('opens the GitHub picker outside a repository with no target', async () => {
    expect(await pageFor(undefined, undefined, false)).toBe('/')
  })

  it.each([
    ['branch', 'topic', false],
    ['commit', 'HEAD', false],
    ['range', 'main...topic', false],
    ['worktree', undefined, true],
  ])('explains the repository requirement for a local %s', async (_, target, worktree) => {
    await expect(pageFor(undefined, target, worktree)).rejects.toThrow(/inside the Git repository/)
  })

  it('rejects a revision that would read as an option', async () => {
    await expect(pageFor(repo, '--all', false)).rejects.toThrow(/Invalid revision/)
  })
})

describe('sharedAnalysisQuery', () => {
  it('adds nothing without --from', () => {
    expect(sharedAnalysisQuery('antfu/diffs#12', undefined)).toBe('')
    expect(sharedAnalysisQuery(undefined, undefined)).toBe('')
  })

  it('deep-links a pull request to a user\'s shared analysis, as the site\'s ?from= does', async () => {
    const page = browserPath(await pageFor(repo, 'https://github.com/antfu/diffs/pull/12', false)) + sharedAnalysisQuery('https://github.com/antfu/diffs/pull/12', 'github-actions[bot]')
    const opened = new URL(page, 'http://localhost:3000')
    expect(opened.pathname).toBe('/gh/antfu/diffs/12')
    expect(opened.searchParams.get('from')).toBe('github-actions[bot]')
  })

  it.each([
    ['a compare', 'https://github.com/antfu/diffs/compare/main...feat'],
    ['a repo', 'https://github.com/antfu/diffs'],
    ['a local branch', 'main'],
    ['no target', undefined],
  ])('rejects --from on %s, which carries no shared analyses', (_, arg) => {
    expect(() => sharedAnalysisQuery(arg, 'octocat')).toThrow(/only applies to a GitHub pull request/)
  })

  it('rejects an empty login', () => {
    expect(() => sharedAnalysisQuery('antfu/diffs#12', '')).toThrow(/needs a GitHub login/)
  })
})
