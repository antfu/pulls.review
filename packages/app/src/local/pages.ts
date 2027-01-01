import type { RouteLocationRaw } from 'vue-router'
import type { LocalRpc } from './connection'
import { LOCAL_REPO_REQUIRED, LOCAL_RPC } from '@pulls.review/core/local-rpc'
import * as v from 'valibot'

/** What a local review page shows; the server holds no target, every page names its own. */
export type LocalPage
  = | { kind: 'compare', range: string }
    | { kind: 'branch', branch: string }
    | { kind: 'worktree' }
    | { kind: 'commit', sha: string }

export const RepoInfoSchema = v.object({
  currentBranch: v.optional(v.string()),
  defaultBranch: v.optional(v.object({ name: v.string(), ref: v.string() })),
  branches: v.array(v.string()),
  tags: v.array(v.string()),
  commits: v.array(v.object({ sha: v.string(), subject: v.string() })),
})
export type RepoInfo = v.InferOutput<typeof RepoInfoSchema>

export async function readRepoInfo(rpc: LocalRpc): Promise<RepoInfo | null> {
  return v.parse(v.nullable(RepoInfoSchema), await rpc.call(LOCAL_RPC.repoInfo))
}

/** `commit` opens one commit of the page's diff on its own. */
export function routeForPage(page: LocalPage, commit?: string): RouteLocationRaw {
  switch (page.kind) {
    case 'compare':
      return { name: 'local-compare', params: { range: page.range, commit } }
    case 'branch':
      return { name: 'local-branch', params: { branch: page.branch, commit } }
    case 'worktree':
      return { name: 'local-worktree', params: { commit } }
    case 'commit':
      return { name: 'local-commit', params: { sha: page.sha, commit } }
  }
}

/** The git target a page reviews: a branch is what it adds since forking from the default branch. */
export async function targetFor(page: LocalPage, rpc: LocalRpc): Promise<string> {
  switch (page.kind) {
    case 'compare':
      return page.range
    case 'branch': {
      const repo = await readRepoInfo(rpc)
      if (!repo)
        throw new Error(LOCAL_REPO_REQUIRED)
      const base = repo.defaultBranch
      if (!base)
        throw new Error('No default branch (origin/HEAD, main or master) to compare against.')
      return `${base.ref}...${page.branch}`
    }
    case 'worktree':
      return ''
    case 'commit':
      return page.sha
  }
}
