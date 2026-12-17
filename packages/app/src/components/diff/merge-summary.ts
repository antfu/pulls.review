import type { CheckState, MergeBlocker, MergeStatus } from '@pulls.review/core/types'

/** The one-word state the header badge shows, worded by `merge.summary.<key>`. */
export type MergeSummary = 'merged' | 'closed' | 'autoMerge' | 'ready' | 'failing' | 'pending' | 'notReady'

/** Blockers a reviewer can only fix by changing code or the review: they read as red. */
const FAILING_BLOCKERS = new Set<MergeBlocker>(['conflicts', 'changes_requested', 'checks_failing'])
const PENDING_BLOCKERS = new Set<MergeBlocker>(['checks_pending', 'unknown'])

export function mergeSummary(status: MergeStatus): MergeSummary {
  if (status.state !== 'open')
    return status.state
  if (status.autoMerge)
    return 'autoMerge'
  if (status.ready)
    return 'ready'
  if (status.blockers.some(blocker => FAILING_BLOCKERS.has(blocker)))
    return 'failing'
  if (status.blockers.some(blocker => PENDING_BLOCKERS.has(blocker)))
    return 'pending'
  return 'notReady'
}

/** GitHub's own glyphs and colors, matching the pull request list's CI icons. */
export const MERGE_SUMMARY_ICON: Record<MergeSummary, string> = {
  merged: 'i-ph:git-merge-duotone color-purple-500',
  closed: 'i-ph:git-pull-request-duotone color-error-500',
  autoMerge: 'i-ph:clock-countdown-duotone text-green-600 dark:text-green-400',
  ready: 'i-ph:check-circle-duotone text-green-600 dark:text-green-400',
  failing: 'i-ph:x-circle-duotone text-red-600 dark:text-red-400',
  pending: 'i-ph:circle-fill text-amber-500',
  notReady: 'i-ph:minus-circle-duotone op-fade',
}

export const CHECK_STATE_ICON: Record<CheckState, string> = {
  success: 'i-ph:check-bold text-green-600 dark:text-green-400',
  failure: 'i-ph:x-bold text-red-600 dark:text-red-400',
  pending: 'i-ph:circle-fill text-amber-500 animate-pulse',
  neutral: 'i-ph:square-fill op-fade',
  skipped: 'i-ph:prohibit op-fade',
}

/** Counts per state, for the checks summary line; only states that occur. */
export function countChecks(status: MergeStatus): Partial<Record<CheckState, number>> {
  const counts: Partial<Record<CheckState, number>> = {}
  for (const check of status.checks)
    counts[check.state] = (counts[check.state] ?? 0) + 1
  return counts
}

/** Checks are still running or GitHub is still computing mergeability: worth polling. */
export function isSettling(status: MergeStatus): boolean {
  return status.state === 'open' && (status.checks.some(check => check.state === 'pending') || status.blockers.includes('unknown'))
}
