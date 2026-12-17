import type { MergeCheck, MergeStatus } from '@pulls.review/core/types'

/** Synthetic merge-box states for stories and tests. */

export function mockCheck(name: string, state: MergeCheck['state'], extra: Partial<MergeCheck> = {}): MergeCheck {
  return {
    id: `CR_${name}`,
    name,
    group: 'CI',
    state,
    required: false,
    url: `https://github.com/example/repo/actions/runs/1/job/${name}`,
    runId: 1,
    hasSteps: true,
    ...extra,
  }
}

export function mockMergeStatus(overrides: Partial<MergeStatus> = {}): MergeStatus {
  return {
    nodeId: 'PR_mock',
    state: 'open',
    draft: false,
    headSha: 'abc1234',
    headRef: 'feat/merge-box',
    baseRef: 'main',
    crossRepository: false,
    ready: true,
    blockers: [],
    checks: [
      mockCheck('lint', 'success'),
      mockCheck('typecheck', 'success'),
      mockCheck('test', 'success', { required: true }),
    ],
    methods: ['merge', 'squash', 'rebase'],
    deletesBranchOnMerge: false,
    autoMergeAllowed: true,
    viewer: {
      canMerge: true,
      canBypass: false,
      canUpdateBranch: true,
      canEnableAutoMerge: true,
      canDisableAutoMerge: true,
      canUpdate: true,
    },
    ...overrides,
  }
}

export const mockBlockedStatus = mockMergeStatus({
  ready: false,
  blockers: ['review_required', 'checks_failing', 'behind'],
  checks: [
    mockCheck('test', 'failure', { required: true }),
    mockCheck('e2e', 'pending'),
    mockCheck('lint', 'success'),
    { id: 'SC_deploy', name: 'Deploy preview', state: 'success', required: false, url: 'https://example.com/preview', description: 'Deployed', hasSteps: false },
  ],
})

export const mockPendingStatus = mockMergeStatus({
  ready: false,
  blockers: ['checks_pending'],
  checks: [
    mockCheck('test', 'pending', { required: true }),
    mockCheck('lint', 'success'),
  ],
})

export const mockMergedStatus = mockMergeStatus({
  state: 'merged',
  ready: false,
  mergedBy: 'octocat',
  mergedAt: '2026-01-01T00:00:00Z',
})
