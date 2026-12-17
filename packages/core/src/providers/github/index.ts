import type { Credentials, DiffSource, SourceRef } from '../../types/source'
import type { GithubTokenMeta } from './token-meta'
import { serializeRef } from '../../types/source'
import { fetchDiffText, fetchFileContentAtRef, fetchMergeBase, fetchPullRequest, fetchPullRequestCommits, fetchPullRequestFiles } from './api'
import { createGithubClient } from './client'
import { createGithubMergingApi } from './merging'
import { normalizePullRequest } from './normalize'
import { createGithubCommitSource, createGithubCompareSource } from './refs'
import { createGithubReviewsApi } from './reviews'
import { createGithubSharingApi } from './sharing'
import { fetchGithubTokenMeta } from './token-meta'

export interface GithubSourceOptions {
  /** Looks up who a token is; the app passes a cached lookup so a page load costs no `/user` call. */
  tokenMeta?: (token: string) => Promise<Pick<GithubTokenMeta, 'login' | 'scopes'> | undefined>
}

/** Classic PATs are gated on their scopes; fine-grained PATs expose none, so they start optimistic. */
function scopesAllowWrite(scopes: string[]): boolean {
  return scopes.length === 0 || scopes.includes('repo') || scopes.includes('public_repo')
}

/** A GitHub PR offers every capability a source can. */
export type GithubPullRequestSource = DiffSource & Required<Pick<DiffSource, 'fingerprint' | 'loadFile' | 'viewer' | 'reviews' | 'sharing' | 'merging'>>

export function createGithubPullRequestSource({ owner, repo, number }: { owner: string, repo: string, number: string }, credentials?: Credentials, { tokenMeta = fetchGithubTokenMeta }: GithubSourceOptions = {}): GithubPullRequestSource {
  const client = createGithubClient(credentials)
  const key = serializeRef({ kind: 'github-pr', owner, repo, number })
  return {
    key: async () => key,
    async fetch() {
      const pullRequest = fetchPullRequest(client, owner, repo, number)
      const [pr, mergeBase, files, commits] = await Promise.all([
        pullRequest,
        // The PR patch is against the merge base, not `base.sha` (the base branch tip).
        pullRequest.then(pr => fetchMergeBase(client, owner, repo, pr.base.sha, pr.head.sha)),
        fetchPullRequestFiles(client, owner, repo, number),
        fetchPullRequestCommits(client, owner, repo, number),
      ])
      return normalizePullRequest(owner, repo, number, pr, mergeBase, files, commits, {
        loadDiffText: () => fetchDiffText(client, `/repos/${owner}/${repo}/pulls/${number}`),
        loadFileContent: (path, ref) => fetchFileContentAtRef(client, owner, repo, path, ref),
      })
    },
    fingerprint: async () => (await fetchPullRequest(client, owner, repo, number)).head.sha,
    loadFile: (path, sha) => fetchFileContentAtRef(client, owner, repo, path, sha),
    async viewer() {
      const token = await client.token()
      const meta = token ? await tokenMeta(token) : undefined
      return meta && { login: meta.login, canWrite: scopesAllowWrite(meta.scopes) }
    },
    reviews: createGithubReviewsApi(client, { owner, repo, number }),
    sharing: createGithubSharingApi(client, { owner, repo, number }),
    merging: createGithubMergingApi(client, { owner, repo, number }),
    auth: 'github-token',
  }
}

/** Every ref kind GitHub serves. */
export type GithubRef = Extract<SourceRef, { kind: 'github-pr' | 'github-compare' | 'github-commit' }>

export function createGithubSource(ref: GithubRef, credentials?: Credentials, options?: GithubSourceOptions): DiffSource {
  switch (ref.kind) {
    case 'github-pr':
      return createGithubPullRequestSource(ref, credentials, options)
    case 'github-compare':
      return createGithubCompareSource(ref, credentials)
    case 'github-commit':
      return createGithubCommitSource(ref, credentials)
  }
}
