import type { CheckState, MergeBlocker, MergeCheck, MergeMethod, MergeStatus } from '../../types/merge-status'

/** GitHub's raw GraphQL shapes for the merge box, as `merge-graphql.ts` queries them. */

export type GithubMergeMethod = 'MERGE' | 'SQUASH' | 'REBASE'

export interface GithubCheckRunNode {
  __typename: 'CheckRun'
  id: string
  name: string
  status: 'QUEUED' | 'IN_PROGRESS' | 'COMPLETED' | 'WAITING' | 'PENDING' | 'REQUESTED'
  conclusion: 'ACTION_REQUIRED' | 'TIMED_OUT' | 'CANCELLED' | 'FAILURE' | 'SUCCESS' | 'NEUTRAL' | 'SKIPPED' | 'STARTUP_FAILURE' | 'STALE' | null
  detailsUrl: string | null
  isRequired: boolean
  checkSuite: {
    app: { name: string } | null
    workflowRun: { databaseId: number, workflow: { name: string } } | null
  } | null
}

export interface GithubStatusContextNode {
  __typename: 'StatusContext'
  id: string
  context: string
  state: 'EXPECTED' | 'ERROR' | 'FAILURE' | 'PENDING' | 'SUCCESS'
  targetUrl: string | null
  description: string | null
  isRequired: boolean
}

export type GithubCheckContextNode = GithubCheckRunNode | GithubStatusContextNode

export interface GithubMergeStatusJson {
  viewerPermission: 'ADMIN' | 'MAINTAIN' | 'WRITE' | 'TRIAGE' | 'READ' | null
  mergeCommitAllowed: boolean
  squashMergeAllowed: boolean
  rebaseMergeAllowed: boolean
  autoMergeAllowed: boolean
  deleteBranchOnMerge: boolean
  pullRequest: {
    id: string
    state: 'OPEN' | 'CLOSED' | 'MERGED'
    isDraft: boolean
    isCrossRepository: boolean
    mergeable: 'MERGEABLE' | 'CONFLICTING' | 'UNKNOWN'
    mergeStateStatus: 'BEHIND' | 'BLOCKED' | 'CLEAN' | 'DIRTY' | 'DRAFT' | 'HAS_HOOKS' | 'UNKNOWN' | 'UNSTABLE'
    reviewDecision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null
    headRefName: string
    headRefOid: string
    baseRefName: string
    viewerCanUpdateBranch: boolean
    viewerCanEnableAutoMerge: boolean
    viewerCanDisableAutoMerge: boolean
    viewerCanMergeAsAdmin: boolean
    viewerCanUpdate: boolean
    autoMergeRequest: { mergeMethod: GithubMergeMethod, enabledBy: { login: string } | null } | null
    mergedAt: string | null
    mergedBy: { login: string } | null
  }
}

const MERGE_METHOD: Record<GithubMergeMethod, MergeMethod> = {
  MERGE: 'merge',
  SQUASH: 'squash',
  REBASE: 'rebase',
}

export const GITHUB_MERGE_METHOD: Record<MergeMethod, GithubMergeMethod> = {
  merge: 'MERGE',
  squash: 'SQUASH',
  rebase: 'REBASE',
}

const CHECK_RUN_CONCLUSION: Record<NonNullable<GithubCheckRunNode['conclusion']>, CheckState> = {
  SUCCESS: 'success',
  NEUTRAL: 'neutral',
  SKIPPED: 'skipped',
  STALE: 'neutral',
  FAILURE: 'failure',
  TIMED_OUT: 'failure',
  CANCELLED: 'failure',
  ACTION_REQUIRED: 'failure',
  STARTUP_FAILURE: 'failure',
}

const STATUS_CONTEXT_STATE: Record<GithubStatusContextNode['state'], CheckState> = {
  SUCCESS: 'success',
  PENDING: 'pending',
  EXPECTED: 'pending',
  FAILURE: 'failure',
  ERROR: 'failure',
}

/** A check run or step: anything not completed is pending, whatever its conclusion says. */
export function checkRunState(status: GithubCheckRunNode['status'], conclusion: GithubCheckRunNode['conclusion']): CheckState {
  return status === 'COMPLETED' && conclusion ? CHECK_RUN_CONCLUSION[conclusion] : 'pending'
}

export function normalizeCheck(node: GithubCheckContextNode): MergeCheck {
  if (node.__typename === 'StatusContext') {
    return {
      id: node.id,
      name: node.context,
      state: STATUS_CONTEXT_STATE[node.state],
      required: node.isRequired,
      url: node.targetUrl ?? undefined,
      description: node.description ?? undefined,
      hasSteps: false,
    }
  }
  const run = node.checkSuite?.workflowRun
  return {
    id: node.id,
    name: node.name,
    group: run?.workflow.name ?? node.checkSuite?.app?.name,
    state: checkRunState(node.status, node.conclusion),
    required: node.isRequired,
    url: node.detailsUrl ?? undefined,
    runId: run?.databaseId,
    hasSteps: true,
  }
}

/** Failures first, then running checks, then the rest - the order a reviewer acts on them. */
const CHECK_ORDER: Record<CheckState, number> = { failure: 0, pending: 1, success: 2, neutral: 3, skipped: 4 }

function sortChecks(checks: MergeCheck[]): MergeCheck[] {
  return checks.toSorted((a, b) => CHECK_ORDER[a.state] - CHECK_ORDER[b.state] || a.name.localeCompare(b.name))
}

/**
 * What stops a merge, read from GitHub's own merge state plus the facts behind it.
 * `mergeStateStatus` says *whether* the PR is blocked; the other fields say *why*.
 * Check blockers only count required checks: a failing optional check leaves the
 * PR `UNSTABLE` but mergeable, like GitHub's own merge box.
 */
function blockersOf(pr: GithubMergeStatusJson['pullRequest'], checks: MergeCheck[]): MergeBlocker[] {
  const blockers: MergeBlocker[] = []
  if (pr.isDraft)
    blockers.push('draft')
  if (pr.mergeable === 'CONFLICTING')
    blockers.push('conflicts')
  if (pr.reviewDecision === 'CHANGES_REQUESTED')
    blockers.push('changes_requested')
  if (pr.reviewDecision === 'REVIEW_REQUIRED')
    blockers.push('review_required')
  const required = checks.filter(check => check.required)
  if (required.some(check => check.state === 'failure'))
    blockers.push('checks_failing')
  else if (required.some(check => check.state === 'pending'))
    blockers.push('checks_pending')
  if (pr.mergeStateStatus === 'BEHIND')
    blockers.push('behind')
  if (pr.mergeStateStatus === 'BLOCKED' && blockers.length === 0)
    blockers.push('protected')
  if ((pr.mergeable === 'UNKNOWN' || pr.mergeStateStatus === 'UNKNOWN') && blockers.length === 0)
    blockers.push('unknown')
  return blockers
}

const WRITE_PERMISSIONS = new Set<GithubMergeStatusJson['viewerPermission']>(['ADMIN', 'MAINTAIN', 'WRITE'])

/**
 * `canBypassRules`: the viewer may bypass every ruleset on the base branch. GraphQL's
 * `viewerCanMergeAsAdmin` only covers classic branch protection, so rulesets are read
 * separately (`fetchCanBypassRules`).
 */
export function normalizeMergeStatus(repository: GithubMergeStatusJson, checkNodes: GithubCheckContextNode[], canBypassRules = false): MergeStatus {
  const pr = repository.pullRequest
  const checks = sortChecks(checkNodes.map(normalizeCheck))
  const blockers = pr.state === 'OPEN' ? blockersOf(pr, checks) : []
  const methods: MergeMethod[] = []
  if (repository.mergeCommitAllowed)
    methods.push('merge')
  if (repository.squashMergeAllowed)
    methods.push('squash')
  if (repository.rebaseMergeAllowed)
    methods.push('rebase')
  const auto = pr.autoMergeRequest
  return {
    nodeId: pr.id,
    state: pr.state === 'OPEN' ? 'open' : pr.state === 'MERGED' ? 'merged' : 'closed',
    draft: pr.isDraft,
    headSha: pr.headRefOid,
    headRef: pr.headRefName,
    baseRef: pr.baseRefName,
    crossRepository: pr.isCrossRepository,
    ready: pr.state === 'OPEN' && blockers.length === 0,
    blockers,
    checks,
    methods,
    deletesBranchOnMerge: repository.deleteBranchOnMerge,
    autoMergeAllowed: repository.autoMergeAllowed,
    autoMerge: auto ? { method: MERGE_METHOD[auto.mergeMethod], enabledBy: auto.enabledBy?.login } : undefined,
    mergedBy: pr.mergedBy?.login,
    mergedAt: pr.mergedAt ?? undefined,
    viewer: {
      canMerge: WRITE_PERMISSIONS.has(repository.viewerPermission),
      canBypass: pr.viewerCanMergeAsAdmin || canBypassRules,
      canUpdateBranch: pr.viewerCanUpdateBranch,
      canEnableAutoMerge: pr.viewerCanEnableAutoMerge,
      canDisableAutoMerge: pr.viewerCanDisableAutoMerge,
      canUpdate: pr.viewerCanUpdate,
    },
  }
}
