import type { SourceRef } from '@pulls.review/core/types'
import type { RouteLocationRaw } from 'vue-router'
import { encodeRef, parseGithubUrl } from '@pulls.review/core/github'

/**
 * The one place that maps diff refs to app routes. Components link through
 * these helpers instead of spelling out `/gh/...` paths.
 */

/** Every ref kind with a page of its own in this build. */
export type RoutableRef = Extract<SourceRef, { kind: 'github-pr' | 'github-compare' | 'github-commit' }>

/** The query params every diff page declares. */
export interface DiffQuery {
  from?: string
  commit?: string
}

export function routeForRef(ref: RoutableRef, query?: DiffQuery): RouteLocationRaw
export function routeForRef(ref: SourceRef, query?: DiffQuery): RouteLocationRaw | undefined
export function routeForRef(ref: SourceRef, query: DiffQuery = {}): RouteLocationRaw | undefined {
  switch (ref.kind) {
    case 'github-pr':
      return { name: 'github-pr', params: { owner: ref.owner, repo: ref.repo, number: Number(ref.number), ...query } }
    case 'github-compare':
      return { name: 'github-compare', params: { owner: ref.owner, repo: ref.repo, range: { base: ref.base, head: ref.head }, ...query } }
    case 'github-commit':
      return { name: 'github-commit', params: { owner: ref.owner, repo: ref.repo, sha: ref.sha, ...query } }
    case 'paste':
      // Deliberately unroutable: a paste has no live source to reopen from a link.
      return undefined
    case 'local':
      // Only the local server can open it (plans/09).
      return undefined
  }
}

export function repoRoute(owner: string, repo: string): RouteLocationRaw {
  return { name: '/gh/[owner]/[repo]/', params: { owner, repo } }
}

export function githubRepoUrl(owner: string, repo: string): string {
  return `https://github.com/${owner}/${repo}`
}

/** The github.com page a diff page mirrors, for example to go back to when it cannot load. */
export function githubUrlForRef(ref: RoutableRef): string {
  const repo = githubRepoUrl(ref.owner, ref.repo)
  switch (ref.kind) {
    case 'github-pr':
      return `${repo}/pull/${ref.number}`
    case 'github-compare':
      return `${repo}/compare/${encodeRef(ref.base)}...${encodeRef(ref.head)}`
    case 'github-commit':
      return `${repo}/commit/${encodeRef(ref.sha)}`
  }
}

/** The github.com pull request list of a repo, mirrored by its `/gh/:owner/:repo` page. */
export function githubPullsUrl(owner: string, repo: string): string {
  return `${githubRepoUrl(owner, repo)}/pulls`
}

/** Where a diff sits, e.g. its repo's PR list - `undefined` for a ref with no parent view. */
export function parentForRef(ref: SourceRef): { route: RouteLocationRaw, label: string, url: string, owner: string, repo: string } | undefined {
  return ref.kind === 'paste' || ref.kind === 'local'
    ? undefined
    : {
        route: repoRoute(ref.owner, ref.repo),
        label: `${ref.owner}/${ref.repo}`,
        url: githubRepoUrl(ref.owner, ref.repo),
        owner: ref.owner,
        repo: ref.repo,
      }
}

/**
 * A pasted github.com URL (or `owner/repo#123`) as an app route: a PR, compare or
 * commit opens its diff, a bare repo (or its `/pulls`) the PR list.
 */
export function routeFromGithubUrl(text: string): RouteLocationRaw | undefined {
  const location = parseGithubUrl(text)
  if (!location)
    return undefined
  return location.kind === 'github-repo' ? repoRoute(location.owner, location.repo) : routeForRef(location)
}
