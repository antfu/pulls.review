import type { TokenPermission } from '../../diagnostics'
import type { MergingApi } from '../../types/source'
import type { GithubClient } from './client'
import type { PullRequestRef } from './shared-analysis-comment'
import { diagnostics } from '../../diagnostics'
import { GithubApiError } from './client'
import { disableAutoMerge, enableAutoMerge, fetchCheckSteps, fetchMergeStatus, setDraft } from './merge-graphql'
import { asWrite } from './writes'

/**
 * A 403 on a write that needs more than "Pull requests" access names the missing
 * permission. Unlike `writeForbidden`, it doesn't mean the token can't review here.
 */
async function needing<T>(permission: TokenPermission, task: () => Promise<T>): Promise<T> {
  try {
    return await task()
  }
  catch (err) {
    throw err instanceof GithubApiError && err.status === 403 ? diagnostics.permissionMissing({ reason: err.message, permission }) : err
  }
}

function refPath(ref: string): string {
  return ref.split('/').map(encodeURIComponent).join('/')
}

export function createGithubMergingApi(client: GithubClient, { owner, repo, number }: PullRequestRef): MergingApi {
  const pulls = `/repos/${owner}/${repo}/pulls/${number}`
  return {
    fetch: () => fetchMergeStatus(client, owner, repo, number),
    checkSteps: checkId => fetchCheckSteps(client, checkId),
    // `sha` makes GitHub refuse the merge if the head moved after the viewer looked.
    merge: ({ method, headSha, title, body }) => needing('contents', async () => {
      await client.request(`${pulls}/merge`, { method: 'PUT', body: {
        merge_method: method,
        sha: headSha,
        commit_title: title,
        commit_message: body,
      } })
    }),
    enableAutoMerge: input => asWrite(() => enableAutoMerge(client, input)),
    disableAutoMerge: pullRequestId => asWrite(() => disableAutoMerge(client, pullRequestId)),
    updateBranch: headSha => needing('contents', async () => {
      await client.request(`${pulls}/update-branch`, { method: 'PUT', body: { expected_head_sha: headSha } })
    }),
    deleteBranch: headRef => needing('contents', async () => {
      await client.request(`/repos/${owner}/${repo}/git/refs/heads/${refPath(headRef)}`, { method: 'DELETE' })
    }),
    rerunFailedChecks: runIds => needing('actions', async () => {
      await Promise.all([...new Set(runIds)].map(runId =>
        client.request(`/repos/${owner}/${repo}/actions/runs/${runId}/rerun-failed-jobs`, { method: 'POST' })))
    }),
    setDraft: (pullRequestId, draft) => asWrite(() => setDraft(client, pullRequestId, draft)),
    setState: state => asWrite(async () => {
      await client.request(pulls, { method: 'PATCH', body: { state } })
    }),
  }
}
