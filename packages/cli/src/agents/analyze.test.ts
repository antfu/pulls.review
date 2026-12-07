import type { AgentStreamEvent } from '@pulls.review/core/local-rpc'
import type { DiffsPayload } from '@pulls.review/core/types'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AGENT_SESSION_LOST } from '@pulls.review/core/local-rpc'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installFakeAgents } from '../../test/fake-agents'
import { runAgentAnalysis } from './analyze'
import { parseAntigravityModels } from './antigravity'
import { runAgentChat } from './chat'
import { claude } from './claude'
import { agents, detectAgents } from './index'
import { opencode } from './opencode'
import { pi } from './pi'

const diff: DiffsPayload = {
  ref: { kind: 'local', repo: '/repo', target: 'main...feat' },
  title: 'Add the thing',
  files: [
    { path: 'a.ts', sha: 'a1', status: 'added', additions: 1, deletions: 0, isBinary: false, hunks: [{ header: '@@ -0,0 +1 @@', oldStart: 0, oldLines: 0, newStart: 1, newLines: 1, patch: '+thing' }] },
    { path: 'b.test.ts', sha: 'b1', status: 'added', additions: 1, deletions: 0, isBinary: false, hunks: [{ header: '@@ -0,0 +1 @@', oldStart: 0, oldLines: 0, newStart: 1, newLines: 1, patch: '+test' }] },
  ],
}

let fake: ReturnType<typeof installFakeAgents>
let dir: string
let events: AgentStreamEvent[]

const options = () => ({ diff, locale: 'en' as const, cwd: dir, patchDir: join(dir, 'patches'), emit: (event: AgentStreamEvent) => events.push(event), signal: new AbortController().signal })
const kinds = () => events.map(event => event.kind)
const result = () => events.find(event => event.kind === 'result')?.result

beforeEach(() => {
  fake = installFakeAgents()
  dir = mkdtempSync(join(tmpdir(), 'pulls-review-agent-run-'))
  events = []
})

afterEach(() => {
  fake.restore()
  rmSync(dir, { recursive: true, force: true })
})

describe('detectAgents', () => {
  it('lists the CLIs on PATH with their versions', async () => {
    fake.replay('claude-analysis.jsonl')
    expect(await detectAgents()).toEqual([
      { name: 'claude', label: 'Claude Code', version: '0.0.0-fake', models: expect.arrayContaining([{ id: 'sonnet', name: 'Sonnet (latest)' }]) },
      { name: 'opencode', label: 'OpenCode', version: '0.0.0-fake', models: [] },
      { name: 'pi', label: 'Pi', version: '0.0.0-fake', models: [] },
      { name: 'codex', label: 'Codex', version: '0.0.0-fake', models: [] },
      { name: 'antigravity', label: 'Antigravity', version: '0.0.0-fake', models: [] },
    ])
  })
})

describe('antigravity', () => {
  it('parses `agy models` slug and display name columns', () => {
    expect(parseAntigravityModels([
      'gemini-4-neon-xhigh\tGemini 4 Neon (XHigh)',
      'gemini-4-neon-high            Gemini 4 Neon (High)',
      'custom-slug',
      '{"event":"init"}',
      'Fetching available models...',
      'Error: Please sign in to view available models.',
      '',
    ].join('\n'))).toEqual([
      { id: 'gemini-4-neon-xhigh', name: 'Gemini 4 Neon (XHigh)' },
      { id: 'gemini-4-neon-high', name: 'Gemini 4 Neon (High)' },
      { id: 'custom-slug', name: 'custom-slug' },
    ])
  })

  it('analyzes in read-only stream-json mode with json-schema and streams tool progress', async () => {
    fake.replay('antigravity-analysis.jsonl')
    await runAgentAnalysis({ ...options(), cli: agents.antigravity, model: 'gemini-4-neon-high' })

    const [call] = fake.calls()
    expect(call!.args).toEqual(expect.arrayContaining([
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--disable-slash-commands',
      '--settings',
      '--add-dir',
      join(dir, 'patches'),
      '--json-schema',
      '--model',
      'gemini-4-neon-high',
    ]))
    expect(call!.args).not.toContain('--conversation')
    const settings = JSON.parse(call!.args[call!.args.indexOf('--settings') + 1]!)
    expect(settings.permissions.deny).toEqual(expect.arrayContaining(['write_file(*)', 'command(*)', 'mcp(*)']))

    const input = JSON.parse(call!.stdin.trim())
    expect(input.event).toBe('user')
    expect(input.message.content).toContain('<schema>')
    expect(input.message.content).toContain('---MANIFEST---')
    expect(realpathSync(call!.cwd)).toBe(realpathSync(dir))

    expect(result()).toMatchObject({ model: 'antigravity/gemini-4-neon-high', groups: [{ key: 'thing', filePaths: ['a.ts', 'b.test.ts'] }] })
    expect(events.filter(event => event.kind === 'progress').map(event => event.progress)).toContainEqual({ step: 1, kind: 'reading', paths: ['b.test.ts'] })
    const transcript = events.findLast(event => event.kind === 'messages')!.messages
    expect(transcript.map(message => message.role)).toEqual(['system', 'user', 'assistant', 'toolResult', 'assistant'])
    expect(transcript.at(-1)).toMatchObject({ role: 'assistant', content: [{ type: 'text', text: 'One group.' }] })
    expect(events.at(-1)).toEqual({ kind: 'end', stopReason: 'done', agent: { agent: 'antigravity', id: 'sess-agy-1', model: 'gemini-4-neon-high' } })
  })

  it('resumes the same conversation to correct missing paths', async () => {
    fake.replay('antigravity-analysis-missing.jsonl', 'antigravity-analysis.jsonl')
    await runAgentAnalysis({ ...options(), cli: agents.antigravity })

    const retry = fake.calls()[1]!
    expect(retry.args).toContain('--conversation')
    expect(retry.args[retry.args.indexOf('--conversation') + 1]).toBe('sess-agy-1')
    expect(retry.args).toContain('--json-schema')
    expect(JSON.parse(retry.stdin.trim()).message.content).toContain('Missing paths: b.test.ts')
    expect(result()?.groups[0]?.filePaths).toEqual(['a.ts', 'b.test.ts'])
  })

  it('continues chat without json-schema and applies a requested regrouping', async () => {
    const session = { messages: [], chatStartIndex: 0, agent: { agent: 'antigravity' as const, id: 'sess-agy-1' } }
    fake.replay('antigravity-chat-answer.jsonl', 'antigravity-chat-regroup.jsonl')

    await runAgentChat({ ...options(), cli: agents.antigravity, session, text: 'why?' })
    expect(fake.calls()[0]!.args).not.toContain('--json-schema')
    expect(kinds()).not.toContain('result')
    expect(events.findLast(event => event.kind === 'messages')!.messages.at(-1)).toMatchObject({ role: 'assistant', content: [{ type: 'text', text: 'Because the implementation and test change together.' }] })

    events = []
    await runAgentChat({ ...options(), cli: agents.antigravity, session, text: 'group together' })
    expect(JSON.parse(fake.calls()[1]!.stdin.trim()).message.content).toContain('<chat>')
    expect(result()?.groups[0]?.filePaths).toEqual(['a.ts', 'b.test.ts'])
    expect(events.findLast(event => event.kind === 'messages')!.messages.at(-1)).toMatchObject({ role: 'toolResult', toolName: 'update_grouping', isError: false })
  })

  it('reports error results from the stream', async () => {
    fake.replay('antigravity-error.jsonl')
    await expect(runAgentAnalysis({ ...options(), cli: agents.antigravity })).rejects.toThrow('Authentication required')
  })

  it('reports a lost conversation from stream-json', async () => {
    fake.replay('antigravity-session-lost.jsonl')
    fake.exitWith(1)
    const session = { messages: [], chatStartIndex: 0, agent: { agent: 'antigravity' as const, id: 'sess-agy-1' } }
    await expect(runAgentChat({ ...options(), cli: agents.antigravity, session, text: 'why?' })).rejects.toMatchObject({ code: AGENT_SESSION_LOST })
  })

  it('stops Antigravity when aborted', async () => {
    fake.replay('antigravity-analysis.jsonl')
    process.env.FAKE_AGENT_SLEEP = '5000'
    const controller = new AbortController()
    const run = runAgentAnalysis({ ...options(), cli: agents.antigravity, signal: controller.signal })
    await new Promise(resolve => setTimeout(resolve, 200))
    controller.abort()
    await expect(run).rejects.toThrow('Aborted')
    delete process.env.FAKE_AGENT_SLEEP
  })
})

describe('codex', () => {
  it('analyzes with a read-only sandbox and streams command progress and the grouping', async () => {
    fake.replay('codex-analysis.jsonl')
    await runAgentAnalysis({ ...options(), cli: agents.codex, model: 'my-model' })
    const [call] = fake.calls()
    expect(call!.args).toEqual(['exec', '--json', '--sandbox', 'read-only', '-c', 'approval_policy="never"', '--skip-git-repo-check', '--model', 'my-model', '-'])
    expect(call!.stdin).toContain('<schema>')
    expect(call!.stdin).toContain('---MANIFEST---')
    expect(realpathSync(call!.cwd)).toBe(realpathSync(dir))
    expect(result()).toMatchObject({ model: 'codex/my-model', groups: [{ key: 'thing', filePaths: ['a.ts', 'b.test.ts'] }] })
    expect(events.filter(event => event.kind === 'progress').map(event => event.progress)).toContainEqual({ step: 1, kind: 'reading', paths: ['cat b.test.ts'] })
    const transcript = events.findLast(event => event.kind === 'messages')!.messages
    expect(transcript.map(message => message.role)).toEqual(['system', 'user', 'assistant', 'toolResult', 'assistant'])
    expect(events.at(-1)).toEqual({ kind: 'end', stopReason: 'done', agent: { agent: 'codex', id: 'sess-codex-1', model: 'my-model' } })
  })

  it('resumes the same thread to correct missing paths', async () => {
    fake.replay('codex-analysis-missing.jsonl', 'codex-analysis.jsonl')
    await runAgentAnalysis({ ...options(), cli: agents.codex })
    expect(fake.calls()[1]!.args).toEqual(['exec', '--json', '--sandbox', 'read-only', '-c', 'approval_policy="never"', '--skip-git-repo-check', 'resume', 'sess-codex-1', '-'])
    expect(fake.calls()[1]!.stdin).toContain('Missing paths: b.test.ts')
    expect(result()?.groups[0]?.filePaths).toEqual(['a.ts', 'b.test.ts'])
  })

  it('continues chat and applies a requested regrouping', async () => {
    const session = { messages: [], chatStartIndex: 0, agent: { agent: 'codex' as const, id: 'sess-codex-1' } }
    fake.replay('codex-chat-answer.jsonl', 'codex-chat-regroup.jsonl')
    await runAgentChat({ ...options(), cli: agents.codex, session, text: 'why?' })
    expect(kinds()).not.toContain('result')
    expect(events.findLast(event => event.kind === 'messages')!.messages.at(-1)).toMatchObject({ role: 'assistant', content: [{ type: 'text', text: 'Because the implementation and test change together.' }] })
    events = []
    await runAgentChat({ ...options(), cli: agents.codex, session, text: 'group together' })
    expect(fake.calls()[1]!.stdin).toContain('<chat>')
    expect(result()?.groups[0]?.filePaths).toEqual(['a.ts', 'b.test.ts'])
    expect(events.findLast(event => event.kind === 'messages')!.messages.at(-1)).toMatchObject({ role: 'toolResult', toolName: 'update_grouping', isError: false })
  })

  it('reports failed turns even when the process exits successfully', async () => {
    fake.replay('codex-error.jsonl')
    await expect(runAgentAnalysis({ ...options(), cli: agents.codex })).rejects.toThrow('Authentication failed')
  })

  it('reports a lost session from JSONL', async () => {
    fake.replay('codex-session-lost.jsonl')
    fake.exitWith(1)
    const session = { messages: [], chatStartIndex: 0, agent: { agent: 'codex' as const, id: 'sess-codex-1' } }
    await expect(runAgentChat({ ...options(), cli: agents.codex, session, text: 'why?' })).rejects.toMatchObject({ code: AGENT_SESSION_LOST })
  })

  it('stops Codex when aborted', async () => {
    fake.replay('codex-analysis.jsonl')
    process.env.FAKE_AGENT_SLEEP = '5000'
    const controller = new AbortController()
    const run = runAgentAnalysis({ ...options(), cli: agents.codex, signal: controller.signal })
    await new Promise(resolve => setTimeout(resolve, 200))
    controller.abort()
    await expect(run).rejects.toThrow('Aborted')
    delete process.env.FAKE_AGENT_SLEEP
  })

  it('is registered as a local agent', () => {
    expect(agents).toHaveProperty('codex.name', 'codex')
  })
})

describe('runAgentAnalysis', () => {
  it('runs claude headless with the schema and read-only tools, and streams its session, transcript and progress', async () => {
    fake.replay('claude-analysis.jsonl')

    await runAgentAnalysis({ ...options(), cli: claude, model: 'sonnet' })

    const [call] = fake.calls()
    expect(call!.args).toEqual(expect.arrayContaining(['-p', '--output-format', 'stream-json', '--json-schema', '--allowedTools', 'Read', '--model', 'sonnet']))
    expect(call!.args).not.toContain('--resume')
    expect(call!.args[call!.args.indexOf('--system-prompt') + 1]).toContain(join(dir, 'patches'))
    expect(call!.stdin).toContain('---MANIFEST---')
    expect(realpathSync(call!.cwd)).toBe(realpathSync(dir))

    expect(kinds()).toEqual(['messages', 'progress', 'messages', 'progress', 'messages', 'messages', 'progress', 'progress', 'result', 'end'])
    expect(events.filter(event => event.kind === 'progress').map(event => event.progress)).toEqual([
      { step: 1, kind: 'thinking' },
      { step: 1, kind: 'reading', paths: ['b.test.ts'] },
      { step: 1, kind: 'thinking' },
      { step: 2, kind: 'organizing' },
    ])
    const transcript = events.findLast(event => event.kind === 'messages')!.messages
    expect(transcript.map(message => message.role)).toEqual(['system', 'user', 'assistant', 'toolResult', 'assistant'])
    expect(result()).toMatchObject({ source: 'llm', model: 'claude/claude-sonnet-4-5', locale: 'en', groups: [{ key: 'thing', filePaths: ['a.ts', 'b.test.ts'] }] })
    expect(events.at(-1)).toEqual({ kind: 'end', stopReason: 'done', agent: { agent: 'claude', id: 'sess-claude-1', model: 'claude-sonnet-4-5' } })
  })

  it('asks once more, in the same session, when the grouping misses a path', async () => {
    fake.replay('claude-analysis-missing.jsonl', 'claude-analysis.jsonl')

    await runAgentAnalysis({ ...options(), cli: claude })

    const calls = fake.calls()
    expect(calls).toHaveLength(2)
    expect(calls[1]!.args).toContain('--resume')
    expect(calls[1]!.args[calls[1]!.args.indexOf('--resume') + 1]).toBe('sess-claude-1')
    expect(calls[1]!.stdin).toMatch(/^Missing paths: b\.test\.ts/)
    expect(result()?.groups[0]?.filePaths).toEqual(['a.ts', 'b.test.ts'])
  })

  it('gives up after the second miss with the issues as the error', async () => {
    fake.replay('claude-analysis-missing.jsonl')

    await expect(runAgentAnalysis({ ...options(), cli: claude })).rejects.toThrow(/Missing paths: b\.test\.ts/)
    expect(fake.calls()).toHaveLength(2)
  })

  it('fails with what the CLI reported when the run errors', async () => {
    fake.replay('claude-api-error.jsonl')
    fake.exitWith(1)

    await expect(runAgentAnalysis({ ...options(), cli: claude })).rejects.toThrow('API Error: 400 Not a valid API key for this workspace')
  })

  it('runs opencode with the schema in the prompt and reads the grouping from its last fenced JSON', async () => {
    fake.replay('opencode-analysis.jsonl')

    await runAgentAnalysis({ ...options(), cli: opencode, model: 'vercel/anthropic/claude-sonnet-4.5' })

    const [call] = fake.calls()
    expect(call!.args).toEqual(['run', '--format', 'json', '--agent', 'plan', '--model', 'vercel/anthropic/claude-sonnet-4.5'])
    expect(call!.stdin).toContain('<schema>')
    expect(call!.stdin).toContain('---MANIFEST---')
    expect(events.filter(event => event.kind === 'progress').map(event => event.progress)).toContainEqual({ step: 1, kind: 'reading', paths: ['/repo/b.test.ts'] })
    expect(result()).toMatchObject({ model: 'opencode/vercel/anthropic/claude-sonnet-4.5', groups: [{ key: 'thing' }] })
  })

  it('runs pi with its existing credentials, a persistent session and read-only tools', async () => {
    fake.replay('pi-analysis.jsonl')
    const previous = { provider: process.env.PI_PROVIDER, model: process.env.PI_MODEL }
    process.env.PI_PROVIDER = 'session-provider'
    process.env.PI_MODEL = 'session-model'
    try {
      await runAgentAnalysis({ ...options(), cli: pi })
    }
    finally {
      if (previous.provider === undefined)
        delete process.env.PI_PROVIDER
      else
        process.env.PI_PROVIDER = previous.provider
      if (previous.model === undefined)
        delete process.env.PI_MODEL
      else
        process.env.PI_MODEL = previous.model
    }

    const [call] = fake.calls()
    expect(call!.args).toEqual(expect.arrayContaining(['--mode', 'json', '--session-id', expect.any(String), '--tools', 'read,grep,find,ls', '--session-dir', join(dir, 'patches'), '--provider', 'session-provider', '--model', 'session-model']))
    expect(call!.args).not.toContain('--api-key')
    expect(call!.args).not.toContain('--no-extensions')
    expect(call!.args[call!.args.indexOf('--system-prompt') + 1]).toContain('<schema>')
    expect(call!.stdin).toContain('---MANIFEST---')
    expect(result()).toMatchObject({ model: 'pi/anthropic/claude-sonnet-4-5', groups: [{ key: 'thing' }] })
    expect(events.at(-1)).toEqual({ kind: 'end', stopReason: 'done', agent: { agent: 'pi', id: 'sess-pi-1', model: 'anthropic/claude-sonnet-4-5' } })
  })

  it('runs a GitHub diff in a scratch directory, not the repository', async () => {
    fake.replay('opencode-analysis.jsonl')

    await runAgentAnalysis({ ...options(), cli: opencode, diff: { ...diff, ref: { kind: 'github-pr', owner: 'o', repo: 'r', number: '1' } } })

    expect(fake.calls()[0]!.stdin).toContain('The patch is all there is')
  })

  it('stops the CLI when aborted', async () => {
    fake.replay('claude-analysis.jsonl')
    process.env.FAKE_AGENT_SLEEP = '5000'
    const controller = new AbortController()
    const run = runAgentAnalysis({ ...options(), cli: claude, signal: controller.signal })
    await new Promise(resolve => setTimeout(resolve, 200))
    controller.abort()

    await expect(run).rejects.toThrow('Aborted')
    delete process.env.FAKE_AGENT_SLEEP
  })
})

describe('runAgentChat', () => {
  const session = { messages: [{ role: 'user' as const, content: 'analyze', timestamp: 0 }], chatStartIndex: 1, agent: { agent: 'opencode', id: 'ses_oc1' } }

  it('resumes the agent session with the question and keeps a plain answer as the reply', async () => {
    fake.replay('opencode-chat-answer.jsonl')

    await runAgentChat({ ...options(), cli: opencode, session, text: 'why?' })

    const [call] = fake.calls()
    expect(call!.args).toEqual(['run', '--format', 'json', '--agent', 'plan', '--session', 'ses_oc1'])
    expect(call!.stdin).toContain('<chat>')
    expect(call!.stdin).toMatch(/why\?$/)
    expect(kinds()).not.toContain('result')
    const transcript = events.findLast(event => event.kind === 'messages')!.messages
    expect(transcript.map(message => message.role)).toEqual(['user', 'user', 'assistant'])
    expect(events.at(-1)).toEqual({ kind: 'end', stopReason: 'done', agent: { agent: 'opencode', id: 'ses_oc1' } })
  })

  it('resumes a pi session for follow-up chat', async () => {
    fake.replay('pi-chat-answer.jsonl')
    const piSession = { ...session, agent: { agent: 'pi' as const, id: 'sess-pi-1' } }

    await runAgentChat({ ...options(), cli: pi, session: piSession, text: 'why?' })

    const [call] = fake.calls()
    expect(call!.args).toEqual(expect.arrayContaining(['--mode', 'json', '--session', 'sess-pi-1']))
    expect(call!.args).not.toContain('--session-id')
    expect(events.at(-1)).toEqual({ kind: 'end', stopReason: 'done', agent: { agent: 'pi', id: 'sess-pi-1', model: 'anthropic/claude-sonnet-4-5' } })
  })

  it('reports a pi session created in a different scratch directory as lost', async () => {
    fake.replay()
    fake.exitWith(0, 'Session found in different project: /tmp/old-scratch\n')
    const piSession = { ...session, agent: { agent: 'pi' as const, id: 'sess-pi-1' } }

    await expect(runAgentChat({ ...options(), cli: pi, session: piSession, text: 'why?' })).rejects.toMatchObject({ code: AGENT_SESSION_LOST })
  })

  it('applies a fenced grouping in the reply like update_grouping', async () => {
    fake.replay('opencode-chat-regroup.jsonl')

    await runAgentChat({ ...options(), cli: opencode, session, text: 'split the tests out' })

    expect(result()?.groups.map(group => group.key)).toEqual(['thing', 'tests'])
    const transcript = events.findLast(event => event.kind === 'messages')!.messages
    expect(transcript.at(-2)).toMatchObject({ role: 'assistant', content: [{ type: 'text', text: 'Split as asked.' }] })
    expect(transcript.at(-1)).toMatchObject({ role: 'toolResult', toolName: 'update_grouping', isError: false, content: [{ type: 'text', text: 'Grouping updated: 2 groups.' }] })
  })

  it('re-sends the last user message on a retry', async () => {
    fake.replay('opencode-chat-answer.jsonl')

    await runAgentChat({ ...options(), cli: opencode, session: { ...session, messages: [...session.messages, { role: 'user', content: 'why?', timestamp: 1 }] } })

    expect(fake.calls()[0]!.stdin).toMatch(/why\?$/)
  })

  it('reports a session the CLI no longer has', async () => {
    fake.replay()
    fake.exitWith(1, 'Error: Session not found\n')

    await expect(runAgentChat({ ...options(), cli: opencode, session, text: 'why?' })).rejects.toMatchObject({ code: AGENT_SESSION_LOST })
  })

  it('refuses a session started with another provider', async () => {
    await expect(runAgentChat({ ...options(), cli: claude, session, text: 'why?' })).rejects.toThrow(/not started with Claude Code/)
  })
})
