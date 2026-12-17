import * as v from 'valibot'

/**
 * Everything the merge box at the bottom of a GitHub pull request page shows:
 * whether the PR can merge, what blocks it, its CI checks, and what the viewer
 * may do about it. Schema-first like `diff.ts`; the github provider maps
 * GitHub's enums at the boundary so the view never sees them.
 */

export const MergeMethodSchema = v.picklist(['merge', 'squash', 'rebase'])
export type MergeMethod = v.InferOutput<typeof MergeMethodSchema>

/** One check's outcome, folded from a check run's status + conclusion or a commit status's state. */
export const CheckStateSchema = v.picklist(['success', 'failure', 'pending', 'neutral', 'skipped'])
export type CheckState = v.InferOutput<typeof CheckStateSchema>

export const MergeCheckSchema = v.object({
  /** GraphQL node id - the key for loading a check run's steps. */
  id: v.string(),
  name: v.string(),
  /** The workflow (Actions) or app that reported it, when known. */
  group: v.optional(v.string()),
  state: CheckStateSchema,
  /** Branch protection requires it to pass before merging. */
  required: v.boolean(),
  url: v.optional(v.string()),
  description: v.optional(v.string()),
  /** The Actions workflow run, for re-running its failed jobs; absent for other apps and commit statuses. */
  runId: v.optional(v.number()),
  /** Only a check run has steps; a commit status has none. */
  hasSteps: v.boolean(),
})
export type MergeCheck = v.InferOutput<typeof MergeCheckSchema>

export const CheckStepSchema = v.object({
  number: v.number(),
  name: v.string(),
  state: CheckStateSchema,
})
export type CheckStep = v.InferOutput<typeof CheckStepSchema>

/** Why the PR can't merge right now, in the order the merge box lists them. */
export const MergeBlockerSchema = v.picklist([
  'draft',
  'conflicts',
  'changes_requested',
  'review_required',
  'checks_failing',
  'checks_pending',
  'behind',
  /** Branch protection blocks it for a reason GitHub doesn't name (e.g. unresolved conversations, a required signature). */
  'protected',
  /** GitHub is still computing mergeability. */
  'unknown',
])
export type MergeBlocker = v.InferOutput<typeof MergeBlockerSchema>

export const MergeStatusSchema = v.object({
  /** GraphQL node id of the pull request - the input of every GraphQL mutation. */
  nodeId: v.string(),
  state: v.picklist(['open', 'closed', 'merged']),
  draft: v.boolean(),
  headSha: v.string(),
  headRef: v.string(),
  baseRef: v.string(),
  /** The head branch lives in a fork, so this repository can't delete it. */
  crossRepository: v.boolean(),
  /** Nothing blocks a merge; failing checks that aren't required leave this `true`. */
  ready: v.boolean(),
  blockers: v.array(MergeBlockerSchema),
  checks: v.array(MergeCheckSchema),
  /** Methods the repository allows, in the order GitHub offers them. */
  methods: v.array(MergeMethodSchema),
  /** The repository deletes head branches itself after a merge. */
  deletesBranchOnMerge: v.boolean(),
  autoMergeAllowed: v.boolean(),
  autoMerge: v.optional(v.object({
    method: MergeMethodSchema,
    enabledBy: v.optional(v.string()),
  })),
  mergedBy: v.optional(v.string()),
  mergedAt: v.optional(v.string()),
  /** What the viewer's repository role allows; a token can still be refused a write. */
  viewer: v.object({
    canMerge: v.boolean(),
    /**
     * May merge while requirements are unmet: an admin under classic branch protection,
     * or a bypass actor of every ruleset on the base branch.
     */
    canBypass: v.boolean(),
    canUpdateBranch: v.boolean(),
    canEnableAutoMerge: v.boolean(),
    canDisableAutoMerge: v.boolean(),
    /** Can edit the PR: close, reopen, toggle draft. */
    canUpdate: v.boolean(),
  }),
})
export type MergeStatus = v.InferOutput<typeof MergeStatusSchema>

/** The commit message fields of a merge; omitted fields take the repository's defaults. */
export interface MergeCommitMessage {
  title?: string
  body?: string
}
