import type { ModelOption } from '@pulls.review/core/llm'
import type { AgentCli, AgentCliEvent, AgentRunInput } from './types'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { analysisJsonSchema } from '@pulls.review/core/llm'
import * as v from 'valibot'
import { readVersion, spawnJsonLines } from './process'
import { assistantMessage, toolCall, toolResultMessage } from './types'

/** Session-only settings: allow reading files, deny all mutations, shell commands, web and MCP tools. */
const READ_ONLY_SETTINGS = JSON.stringify({
  agentMode: '',
  toolPermission: 'request-review',
  permissions: {
    allow: ['read_file(*)'],
    deny: [
      'write_file(*)',
      'command(*)',
      'unsandboxed(*)',
      'read_url(*)',
      'execute_url(*)',
      'mcp(*)',
    ],
  },
})

const ToolError = v.object({
  type: v.optional(v.string()),
  message: v.string(),
})

const ToolInfo = v.object({
  name: v.optional(v.string()),
  parameters: v.optional(v.unknown()),
  output: v.optional(v.string()),
  error: v.optional(ToolError),
})

const InitPayload = v.object({
  model: v.optional(v.string()),
})

const StepUpdatePayload = v.object({
  conversation_id: v.optional(v.string()),
  step_index: v.number(),
  state: v.string(),
  step_type: v.string(),
  tool_name: v.optional(v.string()),
  text_delta: v.optional(v.string()),
  tool_info: v.optional(ToolInfo),
})

const ResultPayload = v.object({
  conversation_id: v.optional(v.string()),
  status: v.string(),
  response: v.optional(v.string()),
  error: v.optional(v.string()),
  structured_output: v.optional(v.unknown()),
})

/** `agy --input-format stream-json --output-format stream-json`: one NDJSON event per line. */
const Line = v.variant('event', [
  v.object({ event: v.literal('init'), conversation_id: v.string(), init: InitPayload }),
  v.object({ event: v.literal('step_update'), step_update: StepUpdatePayload }),
  v.object({ event: v.literal('result'), result: ResultPayload }),
])
type AgyLine = v.InferOutput<typeof Line>

/** Parses `agy models` output (`<slug>\t<Display Name>` or `<slug>  <Display Name>` per line). */
export function parseAntigravityModels(stdout: string): ModelOption[] {
  return stdout.split('\n').flatMap((line) => {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('{') || /^(?:error:|fetching\b)/i.test(trimmed))
      return []
    const sep = trimmed.search(/\s/)
    const id = sep === -1 ? trimmed : trimmed.slice(0, sep)
    const name = sep === -1 ? id : trimmed.slice(sep).trim() || id
    return [{ id, name }]
  })
}

async function listModels(): Promise<ModelOption[]> {
  const { stdout } = await promisify(execFile)('agy', ['models'], { maxBuffer: 1024 * 1024 })
  return parseAntigravityModels(stdout)
}

function args({ model, resume, structured, sessionDir }: AgentRunInput): string[] {
  // `-p` takes its prompt as a CLI argument rather than stdin; streaming input mode avoids ARG_MAX.
  const list = [
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--disable-slash-commands',
    '--settings',
    READ_ONLY_SETTINGS,
  ]
  if (sessionDir)
    list.push('--add-dir', sessionDir)
  if (structured)
    list.push('--json-schema', JSON.stringify(analysisJsonSchema()))
  if (model)
    list.push('--model', model)
  if (resume)
    list.push('--conversation', resume)
  return list
}

interface RunState {
  model: string
  session?: string
  errorText: string
  finalSent: boolean
  textByStep: Map<number, string>
  emittedTools: Set<number>
}

function ensureSession(id: string | undefined, model: string | undefined, state: RunState): AgentCliEvent[] {
  if (!id || id === state.session)
    return []
  state.session = id
  return [{ kind: 'session', id, model }]
}

function stepEvents(step: v.InferOutput<typeof StepUpdatePayload>, state: RunState): AgentCliEvent[] {
  const events = ensureSession(step.conversation_id, undefined, state)
  if (step.step_type === 'agent_response') {
    if (step.text_delta)
      state.textByStep.set(step.step_index, (state.textByStep.get(step.step_index) ?? '') + step.text_delta)
    if (step.state === 'DONE') {
      const text = state.textByStep.get(step.step_index)
      state.textByStep.delete(step.step_index)
      if (text)
        events.push({ kind: 'message', message: assistantMessage('antigravity', state.model, [{ type: 'text', text }]) })
    }
    return events
  }
  if (step.step_type !== 'tool')
    return events

  const callId = `tool-${step.step_index}`
  const toolName = step.tool_info?.name ?? step.tool_name ?? 'tool'
  if (!state.emittedTools.has(step.step_index)) {
    state.emittedTools.add(step.step_index)
    events.push({ kind: 'message', message: assistantMessage('antigravity', state.model, [toolCall(callId, toolName, step.tool_info?.parameters)]) })
  }
  if (step.state === 'DONE') {
    const failed = Boolean(step.tool_info?.error)
    const output = failed ? (step.tool_info?.error?.message ?? 'Tool failed') : (step.tool_info?.output ?? '')
    events.push({ kind: 'message', message: toolResultMessage(callId, toolName, output, failed) })
  }
  return events
}

function lineEvents(line: AgyLine, state: RunState, requestedModel: string | undefined): AgentCliEvent[] {
  switch (line.event) {
    case 'init': {
      const model = line.init.model ?? requestedModel
      if (model)
        state.model = model
      return ensureSession(line.conversation_id, model, state)
    }
    case 'step_update':
      return stepEvents(line.step_update, state)
    case 'result': {
      const res = line.result
      const events = ensureSession(res.conversation_id, undefined, state)
      state.finalSent = true
      if (res.status !== 'SUCCESS') {
        state.errorText = res.error || res.response || `Antigravity ended with status ${res.status}`
        events.push({ kind: 'final', text: state.errorText, isError: true })
      }
      else {
        events.push({ kind: 'final', text: res.response || undefined, structured: res.structured_output })
      }
      return events
    }
  }
}

/** Antigravity CLI (`agy`) in headless stream-json mode with read-only permissions. */
export const antigravity: AgentCli = {
  name: 'antigravity',
  label: 'Antigravity',
  detect: () => readVersion('agy'),
  models: () => listModels().catch(() => []),
  async* run(input: AgentRunInput): AsyncGenerator<AgentCliEvent> {
    const state: RunState = {
      model: input.model ?? 'default',
      errorText: '',
      finalSent: false,
      textByStep: new Map(),
      emittedTools: new Set(),
    }
    const stdin = `${JSON.stringify({ event: 'user', message: { content: `${input.system}\n\n${input.prompt}` } })}\n`
    for await (const item of spawnJsonLines('agy', args(input), { cwd: input.cwd, signal: input.signal, stdin })) {
      if ('exit' in item) {
        if (item.exit.code !== 0 && !input.signal.aborted && !state.finalSent)
          yield { kind: 'final', text: state.errorText || item.exit.stderr, isError: true }
        const sessionLost = /conversation\s+["']?[^"'\s]+["']?\s+not found/i.test(`${state.errorText}\n${item.exit.stderr}`)
        yield { kind: 'exit', ...item.exit, sessionLost }
        return
      }
      const parsed = v.safeParse(Line, item.line)
      if (parsed.success)
        yield* lineEvents(parsed.output, state, input.model)
    }
  },
}
