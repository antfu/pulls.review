import type { GithubCheckContextNode, GithubMergeStatusJson } from './merge-normalize'
import { describe, expect, it } from 'vitest'
import { normalizeMergeStatus } from './merge-normalize'

function repository(pullRequest: Partial<GithubMergeStatusJson['pullRequest']> = {}, overrides: Partial<Omit<GithubMergeStatusJson, 'pullRequest'>> = {}): GithubMergeStatusJson {
  return {
    viewerPermission: 'WRITE',
    mergeCommitAllowed: true,
    squashMergeAllowed: true,
    rebaseMergeAllowed: false,
    autoMergeAllowed: true,
    deleteBranchOnMerge: false,
    ...overrides,
    pullRequest: {
      id: 'PR_1',
      state: 'OPEN',
      isDraft: false,
      isCrossRepository: false,
      mergeable: 'MERGEABLE',
      mergeStateStatus: 'CLEAN',
      reviewDecision: null,
      headRefName: 'feat/x',
      headRefOid: 'abc',
      baseRefName: 'main',
      viewerCanUpdateBranch: false,
      viewerCanEnableAutoMerge: true,
      viewerCanDisableAutoMerge: false,
      viewerCanMergeAsAdmin: false,
      viewerCanUpdate: true,
      autoMergeRequest: null,
      mergedAt: null,
      mergedBy: null,
      ...pullRequest,
    },
  }
}

function checkRun(name: string, status: 'COMPLETED' | 'IN_PROGRESS', conclusion: 'SUCCESS' | 'FAILURE' | 'CANCELLED' | null, isRequired = false): GithubCheckContextNode {
  return {
    __typename: 'CheckRun',
    id: `CR_${name}`,
    name,
    status,
    conclusion,
    detailsUrl: `https://github.com/o/r/actions/runs/7/job/${name}`,
    isRequired,
    checkSuite: { app: { name: 'GitHub Actions' }, workflowRun: { databaseId: 7, workflow: { name: 'CI' } } },
  }
}

describe('normalizeMergeStatus', () => {
  it('is ready when GitHub reports a clean merge state', () => {
    const status = normalizeMergeStatus(repository(), [checkRun('lint', 'COMPLETED', 'SUCCESS')])
    expect(status.ready).toBe(true)
    expect(status.blockers).toEqual([])
    expect(status.methods).toEqual(['merge', 'squash'])
    expect(status.viewer.canMerge).toBe(true)
  })

  it('keeps an optional failing check from blocking, like GitHub does for UNSTABLE', () => {
    const status = normalizeMergeStatus(repository({ mergeStateStatus: 'UNSTABLE' }), [checkRun('lint', 'COMPLETED', 'FAILURE')])
    expect(status.ready).toBe(true)
    expect(status.checks[0]).toMatchObject({ state: 'failure', required: false, runId: 7, group: 'CI', hasSteps: true })
  })

  it('names every blocker behind a BLOCKED state', () => {
    const status = normalizeMergeStatus(
      repository({ mergeStateStatus: 'BLOCKED', reviewDecision: 'REVIEW_REQUIRED' }),
      [checkRun('test', 'COMPLETED', 'CANCELLED', true), checkRun('build', 'IN_PROGRESS', null, true)],
    )
    expect(status.ready).toBe(false)
    expect(status.blockers).toEqual(['review_required', 'checks_failing'])
  })

  it('reports pending required checks when none failed', () => {
    const status = normalizeMergeStatus(repository({ mergeStateStatus: 'BLOCKED' }), [checkRun('build', 'IN_PROGRESS', null, true)])
    expect(status.blockers).toEqual(['checks_pending'])
  })

  it('falls back to a protection blocker when GitHub gives no reason', () => {
    expect(normalizeMergeStatus(repository({ mergeStateStatus: 'BLOCKED' }), []).blockers).toEqual(['protected'])
  })

  it('reports conflicts, drafts and a stale branch', () => {
    const status = normalizeMergeStatus(repository({ isDraft: true, mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY' }), [])
    expect(status.blockers).toEqual(['draft', 'conflicts'])
    expect(normalizeMergeStatus(repository({ mergeStateStatus: 'BEHIND' }), []).blockers).toEqual(['behind'])
  })

  it('waits while GitHub is still computing mergeability', () => {
    const status = normalizeMergeStatus(repository({ mergeable: 'UNKNOWN', mergeStateStatus: 'UNKNOWN' }), [])
    expect(status.ready).toBe(false)
    expect(status.blockers).toEqual(['unknown'])
  })

  it('has no blockers once the PR is merged', () => {
    const status = normalizeMergeStatus(repository({ state: 'MERGED', mergeable: 'UNKNOWN', mergedBy: { login: 'octocat' }, mergedAt: '2026-01-01T00:00:00Z' }), [])
    expect(status).toMatchObject({ state: 'merged', ready: false, blockers: [], mergedBy: 'octocat' })
  })

  it('sorts failures first and maps commit statuses', () => {
    const status = normalizeMergeStatus(repository(), [
      checkRun('a-ok', 'COMPLETED', 'SUCCESS'),
      { __typename: 'StatusContext', id: 'SC_1', context: 'deploy', state: 'ERROR', targetUrl: null, description: 'Failed', isRequired: false },
      checkRun('b-running', 'IN_PROGRESS', null),
    ])
    expect(status.checks.map(check => [check.name, check.state])).toEqual([['deploy', 'failure'], ['b-running', 'pending'], ['a-ok', 'success']])
    expect(status.checks[0]).toMatchObject({ hasSteps: false, description: 'Failed', url: undefined })
  })

  it('maps auto-merge and the viewer role', () => {
    const status = normalizeMergeStatus(
      repository({ autoMergeRequest: { mergeMethod: 'SQUASH', enabledBy: { login: 'octocat' } } }, { viewerPermission: 'READ' }),
      [],
    )
    expect(status.autoMerge).toEqual({ method: 'squash', enabledBy: 'octocat' })
    expect(status.viewer.canMerge).toBe(false)
    expect(status.viewer.canBypass).toBe(false)
  })

  it('lets a ruleset bypass actor merge past unmet requirements, like a classic-protection admin', () => {
    const blocked = repository({ mergeStateStatus: 'BLOCKED' })
    expect(normalizeMergeStatus(blocked, [], true).viewer.canBypass).toBe(true)
    expect(normalizeMergeStatus(repository({ mergeStateStatus: 'BLOCKED', viewerCanMergeAsAdmin: true }), []).viewer.canBypass).toBe(true)
  })
})
