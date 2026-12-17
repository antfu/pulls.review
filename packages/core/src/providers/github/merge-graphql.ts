import type { CheckStep, MergeCommitMessage, MergeMethod, MergeStatus } from '../../types/merge-status'
import type { GithubClient } from './client'
import type { GithubCheckContextNode, GithubCheckRunNode, GithubMergeStatusJson } from './merge-normalize'
import { checkRunState, GITHUB_MERGE_METHOD, normalizeMergeStatus } from './merge-normalize'

const CHECK_CONTEXT_FIELDS = `
  __typename
  ... on CheckRun {
    id
    name
    status
    conclusion
    detailsUrl
    isRequired(pullRequestNumber: $number)
    checkSuite { app { name } workflowRun { databaseId workflow { name } } }
  }
  ... on StatusContext {
    id
    context
    state
    targetUrl
    description
    isRequired(pullRequestNumber: $number)
  }`

interface CheckContextsPage {
  pageInfo: { hasNextPage: boolean, endCursor: string | null }
  nodes: GithubCheckContextNode[]
}

interface StatusCheckRollupJson {
  id: string
  contexts: CheckContextsPage
}

interface MergeStatusQueryData {
  repository: (Omit<GithubMergeStatusJson, 'pullRequest'> & {
    pullRequest: (GithubMergeStatusJson['pullRequest'] & {
      commits: { nodes: { commit: { statusCheckRollup: StatusCheckRollupJson | null } }[] }
    }) | null
  }) | null
}

const MERGE_STATUS_QUERY = `
query MergeStatus($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) {
    viewerPermission
    mergeCommitAllowed
    squashMergeAllowed
    rebaseMergeAllowed
    autoMergeAllowed
    deleteBranchOnMerge
    pullRequest(number: $number) {
      id
      state
      isDraft
      isCrossRepository
      mergeable
      mergeStateStatus
      reviewDecision
      headRefName
      headRefOid
      baseRefName
      viewerCanUpdateBranch
      viewerCanEnableAutoMerge
      viewerCanDisableAutoMerge
      viewerCanMergeAsAdmin
      viewerCanUpdate
      autoMergeRequest { mergeMethod enabledBy { login } }
      mergedAt
      mergedBy { login }
      commits(last: 1) {
        nodes {
          commit {
            statusCheckRollup {
              id
              contexts(first: 100) {
                pageInfo { hasNextPage endCursor }
                nodes { ${CHECK_CONTEXT_FIELDS} }
              }
            }
          }
        }
      }
    }
  }
}`

const MORE_CHECKS_QUERY = `
query MoreChecks($rollup: ID!, $number: Int!, $cursor: String) {
  node(id: $rollup) {
    ... on StatusCheckRollup {
      contexts(first: 100, after: $cursor) {
        pageInfo { hasNextPage endCursor }
        nodes { ${CHECK_CONTEXT_FIELDS} }
      }
    }
  }
}`

async function fetchAllChecks(client: GithubClient, rollup: StatusCheckRollupJson, number: number): Promise<GithubCheckContextNode[]> {
  const checks = [...rollup.contexts.nodes]
  let page = rollup.contexts.pageInfo
  while (page.hasNextPage) {
    const more: { node: { contexts: CheckContextsPage } | null } = await client.graphql(MORE_CHECKS_QUERY, { rollup: rollup.id, number, cursor: page.endCursor })
    if (!more.node)
      break
    checks.push(...more.node.contexts.nodes)
    page = more.node.contexts.pageInfo
  }
  return checks
}

/**
 * The merge box state in one query, plus one more per extra 100 checks. GraphQL
 * is the only API that has the merge state, required checks and the viewer's
 * merge permissions together, so this needs a token like thread resolution does.
 */
export async function fetchMergeStatus(client: GithubClient, owner: string, repo: string, number: string): Promise<MergeStatus> {
  const data: MergeStatusQueryData = await client.graphql(MERGE_STATUS_QUERY, { owner, repo, number: Number(number) })
  const repository = data.repository
  const pullRequest = repository?.pullRequest
  if (!repository || !pullRequest)
    throw new Error(`Pull request ${owner}/${repo}#${number} not found`)
  const rollup = pullRequest.commits.nodes[0]?.commit.statusCheckRollup
  const [checks, canBypassRules] = await Promise.all([
    rollup ? fetchAllChecks(client, rollup, Number(number)) : [],
    fetchCanBypassRules(client, owner, repo, pullRequest.baseRefName),
  ])
  return normalizeMergeStatus({ ...repository, pullRequest }, checks, canBypassRules)
}

interface BranchRuleJson {
  ruleset_id: number
}

interface RulesetJson {
  enforcement: 'active' | 'evaluate' | 'disabled'
  /** `pull_requests_only` still lets the viewer merge a pull request past the rules. */
  current_user_can_bypass?: 'always' | 'pull_requests_only' | 'never' | 'exempt'
}

const BYPASS_ON_MERGE = new Set<RulesetJson['current_user_can_bypass']>(['always', 'pull_requests_only', 'exempt'])

/**
 * Whether the viewer can merge past every active ruleset on `branch`, as GitHub's own
 * "bypass rules" checkbox does. `false` when no ruleset applies (classic protection is
 * `viewerCanMergeAsAdmin`'s job) or when the rulesets can't be read.
 */
export async function fetchCanBypassRules(client: GithubClient, owner: string, repo: string, branch: string): Promise<boolean> {
  try {
    const rules: BranchRuleJson[] = await client.paginate(`/repos/${owner}/${repo}/rules/branches/${branch.split('/').map(encodeURIComponent).join('/')}`)
    const ids = [...new Set(rules.map(rule => rule.ruleset_id))]
    if (ids.length === 0)
      return false
    const rulesets: RulesetJson[] = await Promise.all(ids.map(async id => (await client.request(`/repos/${owner}/${repo}/rulesets/${id}`)).json()))
    const active = rulesets.filter(ruleset => ruleset.enforcement === 'active')
    return active.length > 0 && active.every(ruleset => BYPASS_ON_MERGE.has(ruleset.current_user_can_bypass))
  }
  catch {
    return false
  }
}

const CHECK_STEPS_QUERY = `
query CheckSteps($id: ID!) {
  node(id: $id) {
    ... on CheckRun {
      steps(first: 100) { nodes { number name status conclusion } }
    }
  }
}`

interface CheckStepsQueryData {
  node: { steps: { nodes: { number: number, name: string, status: GithubCheckRunNode['status'], conclusion: GithubCheckRunNode['conclusion'] }[] } } | null
}

export async function fetchCheckSteps(client: GithubClient, checkId: string): Promise<CheckStep[]> {
  const data: CheckStepsQueryData = await client.graphql(CHECK_STEPS_QUERY, { id: checkId })
  return (data.node?.steps.nodes ?? []).map(step => ({ number: step.number, name: step.name, state: checkRunState(step.status, step.conclusion) }))
}

export interface AutoMergeInput extends MergeCommitMessage {
  pullRequestId: string
  method: MergeMethod
  /** The head the viewer reviewed: GitHub refuses if the branch moved since. */
  headSha: string
}

const ENABLE_AUTO_MERGE_MUTATION = `
mutation EnableAutoMerge($pullRequestId: ID!, $mergeMethod: PullRequestMergeMethod!, $expectedHeadOid: GitObjectID!, $commitHeadline: String, $commitBody: String) {
  enablePullRequestAutoMerge(input: { pullRequestId: $pullRequestId, mergeMethod: $mergeMethod, expectedHeadOid: $expectedHeadOid, commitHeadline: $commitHeadline, commitBody: $commitBody }) {
    pullRequest { id }
  }
}`

export async function enableAutoMerge(client: GithubClient, input: AutoMergeInput): Promise<void> {
  await client.graphql(ENABLE_AUTO_MERGE_MUTATION, {
    pullRequestId: input.pullRequestId,
    mergeMethod: GITHUB_MERGE_METHOD[input.method],
    expectedHeadOid: input.headSha,
    commitHeadline: input.title ?? null,
    commitBody: input.body ?? null,
  })
}

const DISABLE_AUTO_MERGE_MUTATION = `
mutation DisableAutoMerge($pullRequestId: ID!) {
  disablePullRequestAutoMerge(input: { pullRequestId: $pullRequestId }) {
    pullRequest { id }
  }
}`

export async function disableAutoMerge(client: GithubClient, pullRequestId: string): Promise<void> {
  await client.graphql(DISABLE_AUTO_MERGE_MUTATION, { pullRequestId })
}

const READY_FOR_REVIEW_MUTATION = `
mutation ReadyForReview($pullRequestId: ID!) {
  markPullRequestReadyForReview(input: { pullRequestId: $pullRequestId }) {
    pullRequest { id }
  }
}`

const CONVERT_TO_DRAFT_MUTATION = `
mutation ConvertToDraft($pullRequestId: ID!) {
  convertPullRequestToDraft(input: { pullRequestId: $pullRequestId }) {
    pullRequest { id }
  }
}`

/** Draft state has no REST endpoint. */
export async function setDraft(client: GithubClient, pullRequestId: string, draft: boolean): Promise<void> {
  await client.graphql(draft ? CONVERT_TO_DRAFT_MUTATION : READY_FOR_REVIEW_MUTATION, { pullRequestId })
}
