import type { CheckState, MergeBlocker, MergeCheck, MergeStatus } from '@pulls.review/core/types'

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
  pending: 'i-ph:clock-duotone text-amber-600 dark:text-amber-400',
  notReady: 'i-ph:minus-circle-duotone op-fade',
}

export const CHECK_STATE_ICON: Record<CheckState, string> = {
  success: 'i-ph:check-bold text-green-600 dark:text-green-400',
  failure: 'i-ph:x-bold text-red-600 dark:text-red-400',
  // Running is the one live state, so it is the one that moves.
  pending: 'i-ph:circle-notch text-amber-600 dark:text-amber-400 animate-spin',
  neutral: 'i-ph:minus op-mute',
  skipped: 'i-ph:minus op-mute',
}

/** How a requirement row reads: color is the only status signal on the panel. */
export type RequirementTone = 'success' | 'failure' | 'pending' | 'neutral'

export const REQUIREMENT_ICON: Record<RequirementTone, string> = {
  success: 'i-ph:check-circle-duotone text-green-600 dark:text-green-400',
  failure: 'i-ph:x-circle-duotone text-red-600 dark:text-red-400',
  pending: 'i-ph:clock-duotone text-amber-600 dark:text-amber-400',
  neutral: 'i-ph:info-duotone op-fade',
}

/**
 * One row of the merge panel, as GitHub's merge box has them: the PR's draft state,
 * its review, its checks and its branch. `blocker` words the row when one applies.
 */
export interface MergeRequirement {
  key: 'draft' | 'review' | 'checks' | 'branch' | 'protected'
  tone: RequirementTone
  blocker?: MergeBlocker
}

export function mergeRequirements(status: MergeStatus): MergeRequirement[] {
  const has = (blocker: MergeBlocker) => status.blockers.includes(blocker)
  const rows: MergeRequirement[] = []
  if (has('draft'))
    rows.push({ key: 'draft', tone: 'neutral', blocker: 'draft' })
  if (has('changes_requested'))
    rows.push({ key: 'review', tone: 'failure', blocker: 'changes_requested' })
  else if (has('review_required'))
    rows.push({ key: 'review', tone: 'pending', blocker: 'review_required' })
  if (status.checks.length > 0) {
    const states = new Set(status.checks.map(check => check.state))
    rows.push({ key: 'checks', tone: states.has('failure') ? 'failure' : states.has('pending') ? 'pending' : 'success' })
  }
  if (has('conflicts'))
    rows.push({ key: 'branch', tone: 'failure', blocker: 'conflicts' })
  else if (has('behind'))
    rows.push({ key: 'branch', tone: 'pending', blocker: 'behind' })
  else if (has('unknown'))
    rows.push({ key: 'branch', tone: 'pending', blocker: 'unknown' })
  else
    rows.push({ key: 'branch', tone: 'success' })
  if (has('protected'))
    rows.push({ key: 'protected', tone: 'neutral', blocker: 'protected' })
  return rows
}

/** Checks worth a look first: failing and running ones. The rest sit behind "N more". */
export function needsAttention(check: MergeCheck): boolean {
  return check.state === 'failure' || check.state === 'pending'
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
