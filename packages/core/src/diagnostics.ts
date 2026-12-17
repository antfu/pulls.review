import { defineDiagnostics } from 'nostics'

/** A fine-grained token permission a write can need beyond "Pull requests". */
export type TokenPermission = 'contents' | 'actions'

/** GitHub's own name for each permission, as its token settings page shows it. */
export const TOKEN_PERMISSION_LABEL: Record<TokenPermission, string> = {
  contents: 'Contents: Read and write',
  actions: 'Actions: Read and write',
}

/**
 * Everything core reports to a person. Codes are stable so a UI can translate by
 * code (`diagnostic.name`); the English `why`/`fix` is what a terminal shows.
 */
export const diagnostics = defineDiagnostics({
  codes: {
    llmNotConfigured: {
      why: 'No LLM provider is configured.',
      fix: 'Set an API key or gateway token for the selected provider.',
    },
    agentSessionLost: {
      why: 'The agent no longer has this conversation.',
      fix: 'Re-analyze to chat.',
    },
    tokenRejected: {
      why: 'GitHub rejected the token.',
      fix: 'Check that the token is valid and has not expired.',
    },
    writeForbidden: {
      /** The source's own reason, e.g. GitHub's "Resource not accessible by personal access token". */
      why: (p: { reason: string }) => p.reason,
      fix: 'Use a token with the "repo" scope (classic token) or "Pull requests: Read and write" permission (fine-grained token).',
    },
    permissionMissing: {
      /** The source's own reason, e.g. GitHub's "Resource not accessible by personal access token". */
      why: (p: { reason: string, permission: TokenPermission }) => `${p.reason} (needs "${TOKEN_PERMISSION_LABEL[p.permission]}")`,
      fix: 'Use a token with the "repo" scope (classic token), or grant the named permission (fine-grained token).',
      data: (p: { reason: string, permission: TokenPermission }) => ({ permission: TOKEN_PERMISSION_LABEL[p.permission] }),
    },
    commentTooLarge: {
      why: (p: { n: number }) => `The analysis is too large to post as a comment (${p.n} characters).`,
      data: (p: { n: number }) => ({ n: p.n }),
    },
  },
})
