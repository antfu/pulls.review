import type { ReviewData, ReviewDraftTarget, ReviewVerdict } from './comment-threads'
import type { DiffsPayload } from './diff'
import type { CheckStep, MergeCommitMessage, MergeMethod, MergeStatus } from './merge-status'
import type { SharedAnalysis, SharedAnalysisComment } from './shared-analysis'
import * as v from 'valibot'
import { parseTarget } from '../local/target'

/** Identifies one diff, whatever produced it. Persisted on `DiffsPayload.ref`. */
export const SourceRefSchema = v.variant('kind', [
  v.object({ kind: v.literal('github-pr'), owner: v.string(), repo: v.string(), number: v.string() }),
  /** What `head` adds since it forked from `base` (`base...head`); either may be a branch, tag or sha. */
  v.object({ kind: v.literal('github-compare'), owner: v.string(), repo: v.string(), base: v.string(), head: v.string() }),
  v.object({ kind: v.literal('github-commit'), owner: v.string(), repo: v.string(), sha: v.string() }),
  v.object({ kind: v.literal('paste'), hash: v.string() }),
  /** A local repository (its root path) at a target in git revision syntax; `''` is the working tree. */
  v.object({ kind: v.literal('local'), repo: v.string(), target: v.string() }),
])
export type SourceRef = v.InferOutput<typeof SourceRefSchema>

/** The cache key for a ref - the only place a key is derived. */
export function serializeRef(ref: SourceRef): string {
  switch (ref.kind) {
    case 'github-pr':
      return `github:${ref.owner}/${ref.repo}#${ref.number}`
    case 'github-compare':
      return `github:${ref.owner}/${ref.repo}@${ref.base}...${ref.head}`
    case 'github-commit':
      return `github:${ref.owner}/${ref.repo}@${ref.sha}`
    case 'paste':
      return `paste:${ref.hash}`
    case 'local':
      // Both parts are free text (paths, `a...b`): escaped so no two refs normalize to one storage key.
      return `local:${encodeURIComponent(ref.repo)}@${encodeURIComponent(ref.target)}`
  }
}

/** A single commit is reached from the diff it belongs to, so it stays out of the recent list. */
export function isListed(ref: SourceRef): boolean {
  switch (ref.kind) {
    case 'github-commit':
      return false
    case 'local':
      return parseTarget(ref.target).kind !== 'commit'
    default:
      return true
  }
}

/** Secrets a source may need, read on every use so a token saved later applies at once. */
export interface Credentials {
  githubToken: () => Promise<string | undefined>
}

export function staticCredentials(githubToken?: string): Credentials {
  return { githubToken: async () => githubToken }
}

/**
 * One diff's origin, bound to its target and credentials. Optional members are
 * capabilities: a source without `fingerprint` is never checked for staleness.
 */
export interface DiffSource {
  /** Cache key, known before fetching (a paste hashes its text). */
  key: () => Promise<string>
  fetch: () => Promise<DiffsPayload>
  /** Replaces an older cached payload before display, if it needs upgrading. */
  upgradeCachedDiff?: (cached: DiffsPayload) => Promise<DiffsPayload> | undefined
  /** Cheap probe compared against the cached diff's head sha to detect new commits. */
  fingerprint?: () => Promise<string>
  /** A file's full content at one of the diff's `base`/`head` shas; `undefined` when the file doesn't exist there. */
  loadFile?: (path: string, sha: string) => Promise<string | undefined>
  /** Who the credentials act as, and whether they may write back; `undefined` when anonymous. */
  viewer?: () => Promise<Viewer | undefined>
  reviews?: ReviewsApi
  sharing?: SharingApi
  merging?: MergingApi
  /** The credential a failed load can be retried with, so the view can offer to enter it. */
  auth?: 'github-token'
}

export interface Viewer {
  login: string
  /** What the credentials claim; a write can still be refused (`writeForbidden`). */
  canWrite: boolean
}

/**
 * Review threads and review submission for a diff that has a review lifecycle.
 * Writes throw the `writeForbidden` diagnostic when the credentials may not write here.
 */
export interface ReviewsApi {
  fetch: () => Promise<ReviewData>
  /** `single` posts at once; `review` starts the viewer's pending review, or adds to `pendingReview` when given. */
  addComment: (input: { target: ReviewDraftTarget, body: string, mode: 'single' | 'review', headSha: string, pendingReview?: { nodeId: string } }) => Promise<void>
  reply: (rootCommentId: number, body: string) => Promise<void>
  editComment: (commentId: number, body: string) => Promise<void>
  deleteComment: (commentId: number) => Promise<void>
  resolveThread: (threadId: string) => Promise<void>
  /** Submits `pendingReview` when given, else a review with no draft comments. */
  submitReview: (verdict: ReviewVerdict, body: string, pendingReview?: { id: number }) => Promise<void>
  discardPendingReview: (pendingReview: { id: number }) => Promise<void>
}

/**
 * The merge box of a pull request: its merge state and CI checks, and the actions
 * that move it (merge, auto-merge, update branch, re-run checks, draft, close).
 * Writes throw `writeForbidden`, or `permissionMissing` when they need a token
 * permission beyond "Pull requests" (Contents for merging, Actions for re-runs).
 */
export interface MergingApi {
  fetch: () => Promise<MergeStatus>
  /** The steps of one check run, by `MergeCheck.id`. */
  checkSteps: (checkId: string) => Promise<CheckStep[]>
  /** `headSha` is the head the viewer saw: the merge is refused if the branch moved since. */
  merge: (input: MergeCommitMessage & { method: MergeMethod, headSha: string }) => Promise<void>
  enableAutoMerge: (input: MergeCommitMessage & { pullRequestId: string, method: MergeMethod, headSha: string }) => Promise<void>
  disableAutoMerge: (pullRequestId: string) => Promise<void>
  /** Merges the base branch into the head branch. */
  updateBranch: (headSha: string) => Promise<void>
  deleteBranch: (headRef: string) => Promise<void>
  /** Re-runs only the failed jobs of each workflow run. */
  rerunFailedChecks: (runIds: number[]) => Promise<void>
  setDraft: (pullRequestId: string, draft: boolean) => Promise<void>
  setState: (state: 'open' | 'closed') => Promise<void>
}

/** Shared AI analyses posted alongside a diff, one per user (see plans/07). */
export interface SharingApi {
  /** Newest first; best-effort, one request. */
  list: () => Promise<SharedAnalysisComment[]>
  /** Posts or updates `login`'s comment; `remembered` is the comment a previous share returned. */
  upsert: (login: string, analysis: SharedAnalysis, remembered?: { id: number }) => Promise<{ id: number, url: string }>
}
