import type { AgentMessage } from '@earendil-works/pi-agent-core'
import type { CheckStep, CommentThread, DiffsPayload, FileChange, GroupedResult, GroupSource, MergeCommitMessage, MergeMethod, MergeStatus, PendingReview, ReviewDraftTarget, ReviewSummary, ReviewVerdict } from '@pulls.review/core/types'
import type { ResolvedGroupWithChildren } from '../components/diff/group-utils'

/** A step of the running analysis, already worded in the UI language. */
export interface LlmProgress { step: number, message: string }

/**
 * LLM-specific analysis operations, isolated behind `DiffsStore.llm` so components can
 * gate the whole "AI" affordance on its presence rather than a separate boolean prop.
 * Owns operations only, not settings CRUD - API keys live in the app-wide
 * `settings.value.llm` singleton (`app/state/settings.ts`), edited by `SettingsPanel.vue`
 * independently of any one diff view.
 *
 * Built with `reactive()` (see `createDiffsStore`/`createMockDiffsStore`), like a Pinia
 * store - fields read directly (`store.llm.isSetup`), no `.value`.
 */
export interface DiffsStoreLlm {
  /** Whether a gateway token or vendor API key is configured (was `llmAvailable`). */
  readonly isSetup: boolean
  readonly isAnalyzing: boolean
  readonly progress: LlmProgress | undefined
  /** The current (or last failed) run's messages, streamed live; `[]` before the first run. */
  readonly transcript: AgentMessage[]
  readonly error: Error | undefined
  reanalyze: () => Promise<void>
  /** Stops the in-flight run (and any chat) - leaves `error` unset. */
  abort: () => void
  readonly chat: {
    readonly available: boolean
    readonly messages: AgentMessage[]
    readonly isStreaming: boolean
    readonly error: Error | undefined
    send: (text: string) => Promise<void>
    retry: () => Promise<void>
    stop: () => void
    clear: () => Promise<void>
  }
}

/**
 * GitHub PR review threads and review submission, isolated behind `DiffsStore.reviews`
 * the same way LLM analysis sits behind `DiffsStore.llm`: components gate the whole
 * review affordance on its presence (`undefined` = the source has no review lifecycle -
 * a source without `DiffSource.reviews`). Mutations post directly from the browser with
 * the user's own credentials; every mutation refetches so the view always reflects the source.
 */
export interface DiffsStoreReviews {
  readonly threads: CommentThread[]
  readonly summaries: ReviewSummary[]
  /** The viewer's unsubmitted review; new comments attach to it while it exists. */
  readonly pendingReview: PendingReview | undefined
  readonly pendingCommentCount: number
  readonly isLoading: boolean
  /** Login of the token's user - gates edit/delete to own comments. */
  readonly viewerLogin: string | undefined
  /**
   * Whether write UI shows at all. Classic PATs are gated on their scopes
   * (`repo`/`public_repo`); fine-grained PATs expose no scopes, so they start
   * optimistic and flip off on the first 403 (see `writeBlockedReason`).
   */
  readonly canWrite: boolean
  /** Set when a write got a 403 - explains why write UI disappeared mid-session. */
  readonly writeBlockedReason: string | undefined
  /** Global persisted toggle: render existing (submitted) threads inline. Pending drafts always render. */
  readonly showThreads: boolean
  setShowThreads: (value: boolean) => void
  load: () => Promise<void>
  /** `single` posts immediately; `review` starts (or adds to) the pending review. */
  addComment: (target: ReviewDraftTarget, body: string, mode: 'single' | 'review') => Promise<void>
  reply: (rootCommentId: number, body: string) => Promise<void>
  editComment: (commentId: number, body: string) => Promise<void>
  deleteComment: (commentId: number) => Promise<void>
  resolveThread: (threadId: string) => Promise<void>
  submitReview: (verdict: ReviewVerdict, body: string) => Promise<void>
  discardPendingReview: () => Promise<void>
}

/** A merge-box action in flight - one at a time, so the panel can show which. */
export type MergeAction = 'merge' | 'autoMerge' | 'disableAutoMerge' | 'updateBranch' | 'rerun' | 'draft' | 'ready' | 'close' | 'reopen'

/**
 * The merge box of a GitHub pull request behind `DiffsStore.merge` (a source with
 * `DiffSource.merging`): merge state, CI checks and the actions that move them.
 * Like `reviews`, every action refetches, so the panel always shows the source.
 */
export interface DiffsStoreMerge {
  /** `undefined` until the first fetch lands, or when it failed (`error`). */
  readonly status: MergeStatus | undefined
  readonly isLoading: boolean
  /** The last fetch or action failed; cleared by the next one. */
  readonly error: Error | undefined
  readonly busy: MergeAction | undefined
  /** The token may write here at all (same gating as `reviews.canWrite`). */
  readonly canWrite: boolean
  /** The viewer's last merge method, if the repository still allows it, else its first allowed one. */
  readonly preferredMethod: MergeMethod | undefined
  load: () => Promise<void>
  checkSteps: (checkId: string) => Promise<CheckStep[]>
  /** Merges at the head the viewer saw; `deleteBranch` also removes the head branch afterwards. */
  merge: (method: MergeMethod, message: MergeCommitMessage, deleteBranch: boolean) => Promise<void>
  enableAutoMerge: (method: MergeMethod, message: MergeCommitMessage) => Promise<void>
  disableAutoMerge: () => Promise<void>
  updateBranch: () => Promise<void>
  rerunFailedChecks: () => Promise<void>
  setDraft: (draft: boolean) => Promise<void>
  setState: (state: 'open' | 'closed') => Promise<void>
}

/** A shared analysis found in the PR's Conversation comments, offered for loading. */
export interface SharedAnalysisCandidate {
  login: string
  /** `html_url` of the comment. */
  url: string
  result: GroupedResult
  /** The viewer's own comment (e.g. from another browser). */
  own: boolean
  /** Analyzed at a head the loaded diff has since moved past. */
  stale: boolean
}

/**
 * Sharing an AI result as a PR comment and loading results others shared,
 * behind `DiffsStore.shared` (github only, like `reviews`). See plans/07.
 */
export interface DiffsStoreShared {
  /** Offered for loading, newest first; `[]` once loaded or dismissed. */
  readonly candidates: SharedAnalysisCandidate[]
  /** e.g. the `?from=` user has no shared analysis here. */
  readonly notice: string | undefined
  /** Login of the token's user - the comment is posted as them. */
  readonly viewerLogin: string | undefined
  /** Same gating as `reviews.canWrite`. */
  readonly canShare: boolean
  readonly isSharing: boolean
  readonly error: Error | undefined
  /** The viewer's own comment on this PR once known - the next share updates it. */
  readonly ownComment: { id: number, url: string } | undefined
  dismiss: () => void
  /** Loads that user's analysis - an offered candidate, or else by scanning the comments again (like `?from=`). */
  load: (login: string) => Promise<void>
  /** Posts (or updates) the viewer's comment with the current locally generated AI result. */
  share: () => Promise<void>
}

/**
 * Presentation-level settings every diff view component needs, grouped so they can be
 * read off the same `store` prop instead of threaded down as their own separate props.
 * `layout` is a shared app-wide preference (backed by the same persisted singleton
 * across every `DiffsStore` instance, like `state/dark.ts`'s `isDark`) - writing it
 * through one store's `ui.layout` updates it everywhere.
 */
export interface DiffsStoreUi {
  readonly layout: 'split' | 'unified'
  setLayout: (layout: 'split' | 'unified') => void
}

/**
 * One reactive store per loaded diff - created explicitly by `createDiffsStore` (real
 * data) or `createMockDiffsStore` (Storybook/tests), never a global singleton/registry.
 * Passed down as a single prop through the whole view tree; components call its methods
 * directly instead of emitting events that bubble back up to whoever created it.
 *
 * Built with `reactive()`, like a Pinia store - state fields read directly
 * (`store.diff`, `store.reviewed`), never as raw `Ref`s needing `.value`. That also
 * keeps it safe to pass through contexts that wrap values in their own `reactive()`
 * (e.g. Storybook args) without double-unwrapping.
 */
/** Full file content at the diff's base/head, for expanding a file past its hunks. */
export interface DiffsStoreFileContent {
  /** Each side is `undefined` when the file doesn't exist there (an added file's old side, a removed file's new side). */
  load: (file: FileChange) => Promise<{ old?: string, new?: string }>
}

export interface DiffsStore {
  readonly diff: DiffsPayload | undefined
  readonly grouped: GroupedResult | undefined
  readonly isLoading: boolean
  readonly error: Error | undefined
  /** Only meaningful once `diff`/`grouped` are loaded - a source with no live origin (paste) just never sets this. */
  readonly isStale: boolean
  /** A failed file-list upgrade left the cached review visible. Retry with load() at the saved SHA. */
  readonly fileListIncomplete: boolean
  readonly reviewed: Set<string>
  /**
   * Paths reviewed at an earlier `sha` that later commits replaced. Only meaningful for
   * a path whose current `sha` is not in `reviewed` (see `reviewStatus`).
   */
  readonly changedSinceReviewed: Set<string>
  /** Each group's `filePaths` resolved into real `FileChange`s, `[]` until `diff`/`grouped` are both loaded. */
  readonly groups: ResolvedGroupWithChildren[]
  /** The AI (`llm`/`web-llm`) result for the current diff, locally generated or loaded from a shared comment (`sharedBy` set). */
  readonly aiResult: GroupedResult | undefined
  /**
   * The AI result shown was produced for earlier commits than the ones rendered (or the
   * reverse of a refetch): the view must say so rather than present it as current.
   * Always `false` for a shared result, which the shared banner reports separately.
   */
  readonly analysisStale: boolean
  /** The displayed AI grouping leaves files uncovered after pagination. */
  readonly analysisIncomplete: boolean
  readonly analyzeMode: GroupSource
  /** Switches the active grouping. `none`/`rule-based` analyze immediately (free, instant); `llm` only switches the view - `llm.reanalyze` actually runs it. */
  setAnalyzeMode: (mode: GroupSource) => Promise<void>
  readonly ui: DiffsStoreUi
  /** `undefined` = LLM analysis isn't available in this environment (embed, or disabled). */
  readonly llm?: DiffsStoreLlm
  /** `undefined` = this source has no review threads (paste/local, or capability off). */
  readonly reviews?: DiffsStoreReviews
  /** `undefined` = this source has no merge box (anything but a GitHub pull request). */
  readonly merge?: DiffsStoreMerge
  /** `undefined` = this source has no PR comments to share into / load from. */
  readonly shared?: DiffsStoreShared
  /** The source is live (its head can move), so refetching it can bring new changes. */
  readonly canRefresh: boolean
  /** The credential a failed load can be retried with; `undefined` when none would help (a paste). */
  readonly auth?: 'github-token'
  /** `undefined` = this source can't fetch a file's full content (a paste has no live origin). */
  readonly fileContent?: DiffsStoreFileContent
  load: () => Promise<void>
  refresh: () => Promise<void>
  /** Marks (or unmarks) files by `sha`; either way clears their `changedSinceReviewed` flag. */
  setReviewed: (shas: string[], reviewed: boolean) => Promise<void>
}
