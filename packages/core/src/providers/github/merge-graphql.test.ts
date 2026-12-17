import type { GithubClient } from './client'
import { describe, expect, it } from 'vitest'
import { fetchCanBypassRules } from './merge-graphql'

function client(rules: { ruleset_id: number }[], rulesets: Record<number, object>): GithubClient {
  return {
    token: async () => 't',
    paginate: async <T>() => rules as T[],
    request: async (path: string) => new Response(JSON.stringify(rulesets[Number(path.split('/').pop())])),
    graphql: async () => {
      throw new Error('unused')
    },
  }
}

describe('fetchCanBypassRules', () => {
  it('is true only when the viewer may bypass every active ruleset', async () => {
    const rules = [{ ruleset_id: 1 }, { ruleset_id: 1 }, { ruleset_id: 2 }]
    expect(await fetchCanBypassRules(client(rules, {
      1: { enforcement: 'active', current_user_can_bypass: 'always' },
      2: { enforcement: 'active', current_user_can_bypass: 'pull_requests_only' },
    }), 'o', 'r', 'main')).toBe(true)
    expect(await fetchCanBypassRules(client(rules, {
      1: { enforcement: 'active', current_user_can_bypass: 'always' },
      2: { enforcement: 'active', current_user_can_bypass: 'never' },
    }), 'o', 'r', 'main')).toBe(false)
  })

  it('ignores rulesets that only evaluate, and is false when none applies', async () => {
    expect(await fetchCanBypassRules(client([{ ruleset_id: 1 }], { 1: { enforcement: 'evaluate', current_user_can_bypass: 'never' } }), 'o', 'r', 'main')).toBe(false)
    expect(await fetchCanBypassRules(client([], {}), 'o', 'r', 'main')).toBe(false)
  })
})
