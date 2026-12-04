import type { DiffRendererInstance } from '@pierre/diffs/worker'
import type { FileChange } from '@pulls.review/core/types'
import type { GpuLexerSpan } from './gpu-lexer-tokens'
import { describe, expect, it, vi } from 'vitest'
import { buildFileDiff } from '../components/diff/file-diff-input'
import { GpuLexerPoolManager, highlightCodeWithGpuLexer } from './gpu-lexer-pool'

const file: FileChange = {
  path: 'example.ts',
  status: 'modified',
  additions: 1,
  deletions: 1,
  isBinary: false,
  sha: 'sha-1',
  hunks: [{
    header: '@@ -1,2 +1,2 @@',
    oldStart: 1,
    oldLines: 2,
    newStart: 1,
    newLines: 2,
    patch: ' const a = 1\n-const b = 2\n+const b = 3',
  }],
}

function fakeParse(code: string): Promise<GpuLexerSpan[]> {
  const spans: GpuLexerSpan[] = []
  for (const match of code.matchAll(/\bconst\b|\d+/g)) {
    spans.push({
      type: match[0] === 'const' ? 'keyword' : 'number',
      start: match.index,
      end: match.index + match[0].length,
      confidence: 1,
    })
  }
  return Promise.resolve(spans)
}

describe('gpuLexerPoolManager', () => {
  it('highlights a diff asynchronously and delivers dual-theme token styles', async () => {
    const parse = vi.fn(fakeParse)
    const pool = new GpuLexerPoolManager({
      theme: { light: 'pierre-light', dark: 'pierre-dark' },
      parse,
    })
    await pool.initialize()

    const diff = buildFileDiff(file)!
    const plain = pool.getPlainDiffAST(diff, 0, Infinity)
    expect(plain?.code.additionLines.length).toBeGreaterThan(0)

    const onHighlightSuccess = vi.fn()
    const renderer: DiffRendererInstance = {
      __id: 'test-renderer',
      onHighlightSuccess,
      onHighlightError: vi.fn(),
    }

    pool.highlightDiffAST(renderer, diff)
    await vi.waitFor(() => expect(onHighlightSuccess).toHaveBeenCalledTimes(1))

    expect(parse).toHaveBeenCalledTimes(2)
    const [, result] = onHighlightSuccess.mock.calls[0]!
    const firstAdditionLine: any = result.code.additionLines[0]
    const firstSpan = firstAdditionLine.children[0]
    expect(firstSpan.children[0].value).toBe('const')
    expect(firstSpan.properties.style).toContain('--diffs-token-light:#d32a61')
    expect(firstSpan.properties.style).toContain('--diffs-token-dark:#ff678d')

    // Subsequent request hits cache without calling gpu-lexer again.
    pool.highlightDiffAST(renderer, diff)
    expect(onHighlightSuccess).toHaveBeenCalledTimes(2)
    expect(parse).toHaveBeenCalledTimes(2)
  })

  it('clears cache and notifies subscribers when themes change', async () => {
    const parse = vi.fn(fakeParse)
    const pool = new GpuLexerPoolManager({
      theme: { light: 'pierre-light', dark: 'pierre-dark' },
      parse,
    })
    await pool.initialize()
    const subscriber = { onThemeChange: vi.fn() }
    pool.subscribeToThemeChanges(subscriber)

    const diff = buildFileDiff(file)!
    await pool.primeDiffHighlightCache(diff)
    expect(pool.getDiffResultCache(diff)).toBeDefined()

    await pool.setRenderOptions({ theme: { light: 'vitesse-light', dark: 'vitesse-dark' } })
    expect(pool.getDiffResultCache(diff)).toBeUndefined()
    expect(subscriber.onThemeChange).toHaveBeenCalledTimes(1)
  })

  it('marks pool failed and notifies subscribers to fall back when gpu-lexer throws', async () => {
    const onUnavailable = vi.fn()
    const pool = new GpuLexerPoolManager({
      theme: { light: 'pierre-light', dark: 'pierre-dark' },
      parse: () => Promise.reject(new Error('WebGPU unavailable')),
      onUnavailable,
    })
    await pool.initialize()
    const subscriber = { onThemeChange: vi.fn() }
    pool.subscribeToThemeChanges(subscriber)

    const renderer: DiffRendererInstance = {
      __id: 'test-renderer',
      onHighlightSuccess: vi.fn(),
      onHighlightError: vi.fn(),
    }
    pool.highlightDiffAST(renderer, buildFileDiff(file)!)

    await vi.waitFor(() => expect(onUnavailable).toHaveBeenCalledWith('WebGPU unavailable'))
    expect(pool.isWorkingPool()).toBe(false)
    expect(subscriber.onThemeChange).toHaveBeenCalledTimes(1)
    expect(renderer.onHighlightError).not.toHaveBeenCalled()
  })

  it('ignores stale results after cleanUpTasks', async () => {
    const resolvers: Array<(spans: GpuLexerSpan[]) => void> = []
    const pool = new GpuLexerPoolManager({
      theme: { light: 'pierre-light', dark: 'pierre-dark' },
      parse: () => new Promise<GpuLexerSpan[]>((resolve) => { resolvers.push(resolve) }),
    })
    await pool.initialize()

    const renderer: DiffRendererInstance = {
      __id: 'test-renderer',
      onHighlightSuccess: vi.fn(),
      onHighlightError: vi.fn(),
    }
    pool.highlightDiffAST(renderer, buildFileDiff(file)!)
    await vi.waitFor(() => expect(resolvers.length).toBeGreaterThan(0))
    pool.cleanUpTasks(renderer)
    for (const resolve of resolvers)
      resolve([])
    await Promise.resolve()
    await Promise.resolve()

    expect(renderer.onHighlightSuccess).not.toHaveBeenCalled()
  })
})

describe('highlightCodeWithGpuLexer', () => {
  it('highlights standalone code using light-dark() theme colors', async () => {
    const lines = await highlightCodeWithGpuLexer(
      'const n = 42',
      { light: 'pierre-light', dark: 'pierre-dark' },
      fakeParse,
    )
    expect(lines).toHaveLength(1)
    expect(lines[0]![0]).toMatchObject({
      content: 'const',
      htmlStyle: { color: 'light-dark(#d32a61, #ff678d)' },
    })
    expect(lines[0]!.at(-1)).toMatchObject({
      content: '42',
      htmlStyle: { color: 'light-dark(#1ca1c7, #68cdf2)' },
    })
  })
})
