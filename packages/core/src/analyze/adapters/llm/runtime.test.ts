import type { DiffsPayload } from '../../../types/diff'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createChatSession } from './chat'
import { runLlmAnalysis } from './index'
import { resolveModel } from './model'
import { createCorsSafeFetch } from './runtime'
import { defaultLlmSettings } from './settings'

function sentHeaders(provider: string, headers: Record<string, string>): Headers {
  const spy = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}'))
  vi.stubGlobal('fetch', spy)
  void createCorsSafeFetch(provider)('https://example.test/v1/messages', { method: 'POST', headers })
  return new Headers(spy.mock.calls[0][1]?.headers)
}

const HEADERS = {
  'x-api-key': 'key',
  'anthropic-version': '2023-06-01',
  'x-stainless-os': 'MacOS',
  'x-stainless-retry-count': '0',
  'anthropic-dangerous-direct-browser-access': 'true',
}

describe('createCorsSafeFetch', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('strips telemetry and the browser-access opt-in for the Vercel AI Gateway', () => {
    const headers = sentHeaders('vercel-ai-gateway', HEADERS)
    expect([...headers.keys()].sort()).toEqual(['anthropic-version', 'x-api-key'])
  })

  it('keeps the browser-access opt-in for direct Anthropic calls', () => {
    const headers = sentHeaders('anthropic', HEADERS)
    expect(headers.get('anthropic-dangerous-direct-browser-access')).toBe('true')
    expect(headers.has('x-stainless-os')).toBe(false)
    expect(headers.get('x-api-key')).toBe('key')
  })
})

const diff: DiffsPayload = {
  ref: { kind: 'paste', hash: 'openai-protocol-fixture' },
  title: 'Document the setup',
  files: [{
    path: 'README.md',
    status: 'added',
    additions: 1,
    deletions: 0,
    sha: 'readme',
    isBinary: false,
    hunks: [{ header: '@@ -0,0 +1 @@', oldStart: 0, oldLines: 0, newStart: 1, newLines: 1, patch: '+Setup instructions' }],
  }],
}

const grouping = {
  overallSummary: 'Documents setup.',
  groups: [{ key: 'docs', label: 'Documentation', category: 'docs', filePaths: ['README.md'] }],
}

const openaiSettings = {
  ...defaultLlmSettings,
  provider: 'openai-compatible' as const,
  openaiApiKey: 'sk-fixture',
}

function responsesStream(item: Record<string, unknown>, delta: Record<string, unknown>) {
  const events = [
    { type: 'response.output_item.added', output_index: 0, item: { ...item, ...('arguments' in item ? { arguments: '' } : { content: [] }), status: 'in_progress' } },
    { output_index: 0, item_id: item.id, ...delta },
    { type: 'response.output_item.done', output_index: 0, item },
    { type: 'response.completed', response: { status: 'completed', output: [item] } },
  ]
  return new Response(events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''), {
    headers: { 'Content-Type': 'text/event-stream' },
  })
}

function functionCall(name: string, callId: string, args: object) {
  const json = JSON.stringify(args)
  return responsesStream(
    { type: 'function_call', name, id: `fc_${callId}`, call_id: callId, arguments: json, status: 'completed' },
    { type: 'response.function_call_arguments.delta', delta: json },
  )
}

describe('openai-compatible protocol', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('uses Chat Completions when the settings omit a protocol', async () => {
    const fetchModel = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(
      { error: { message: 'Fixture received the request' } },
      { status: 400 },
    ))
    vi.stubGlobal('fetch', fetchModel)

    await expect(runLlmAnalysis(diff, resolveModel(openaiSettings)!, 'en')).rejects.toThrow('Fixture received the request')
    expect(fetchModel).toHaveBeenCalledExactlyOnceWith('https://api.openai.com/v1/chat/completions', expect.objectContaining({ method: 'POST' }))
  })

  it('round trips tool results and continues the analysis transcript through Responses', async () => {
    const followUp = 'The new README contains setup instructions.'
    const fetchModel = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(functionCall('read_diffs', 'call_read', { paths: ['README.md'] }))
      .mockResolvedValueOnce(functionCall('submit_grouping', 'call_group', grouping))
      .mockResolvedValueOnce(responsesStream(
        { type: 'message', id: 'msg_follow_up', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: followUp, annotations: [] }] },
        { type: 'response.output_text.delta', content_index: 0, delta: followUp },
      ))
    vi.stubGlobal('fetch', fetchModel)
    const resolved = resolveModel({ ...openaiSettings, openaiProtocol: 'responses', openaiModel: 'gpt-6.1-sol' })!

    const { result, transcript } = await runLlmAnalysis(diff, resolved, 'en')
    expect(result).toMatchObject(grouping)

    const chat = createChatSession({ diff, resolved, locale: 'en', messages: transcript, onGroupingUpdate: vi.fn() })
    await chat.prompt('What changed in the README?')
    expect(chat.state.messages.at(-1)).toMatchObject({ role: 'assistant', content: [{ type: 'text', text: followUp }] })

    expect(fetchModel.mock.calls.map(([url]) => url)).toEqual(Array.from({ length: 3 }).fill('https://api.openai.com/v1/responses'))
    const [initial, afterRead, afterChat] = fetchModel.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))
    expect(initial.tools).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'function', name: 'read_diffs' }),
      expect.objectContaining({ type: 'function', name: 'submit_grouping' }),
    ]))
    expect(afterRead.input).toContainEqual({
      type: 'function_call_output',
      call_id: 'call_read',
      output: expect.stringContaining('+Setup instructions'),
    })
    expect(afterChat.input).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'function_call_output', call_id: 'call_group' }),
      expect.objectContaining({ role: 'user', content: expect.arrayContaining([expect.objectContaining({ text: 'What changed in the README?' })]) }),
    ]))
  })
})
