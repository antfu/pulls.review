import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

async function load() {
  vi.resetModules()
  return import('./syntax-highlighter')
}

describe('syntax highlighter state', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('defaults to gpu-lexer preference and falls back to shiki when WebGPU is absent', async () => {
    vi.stubGlobal('navigator', {})
    const { effectiveSyntaxHighlighter, isWebGpuSupported, syntaxHighlighter } = await load()
    expect(syntaxHighlighter.value).toBe('gpu-lexer')
    expect(isWebGpuSupported()).toBe(false)
    expect(effectiveSyntaxHighlighter.value).toBe('shiki')
  })

  it('uses gpu-lexer when WebGPU is available', async () => {
    vi.stubGlobal('navigator', { gpu: {} })
    const { effectiveSyntaxHighlighter, isWebGpuSupported } = await load()
    expect(isWebGpuSupported()).toBe(true)
    expect(effectiveSyntaxHighlighter.value).toBe('gpu-lexer')
  })

  it('persists switching between gpu-lexer, highlights, and shiki', async () => {
    vi.stubGlobal('navigator', { gpu: {} })
    const { effectiveSyntaxHighlighter, setSyntaxHighlighter, syntaxHighlighter } = await load()

    setSyntaxHighlighter('highlights')
    expect(syntaxHighlighter.value).toBe('highlights')
    expect(effectiveSyntaxHighlighter.value).toBe('highlights')
    await nextTick()
    expect(localStorage.getItem('diffs:syntax-highlighter')).toBe('highlights')

    setSyntaxHighlighter('shiki')
    expect(syntaxHighlighter.value).toBe('shiki')
    expect(effectiveSyntaxHighlighter.value).toBe('shiki')

    setSyntaxHighlighter('gpu-lexer')
    expect(effectiveSyntaxHighlighter.value).toBe('gpu-lexer')
  })

  it('keeps highlights active even without WebGPU', async () => {
    vi.stubGlobal('navigator', {})
    localStorage.setItem('diffs:syntax-highlighter', 'highlights')
    const { effectiveSyntaxHighlighter, syntaxHighlighter } = await load()
    expect(syntaxHighlighter.value).toBe('highlights')
    expect(effectiveSyntaxHighlighter.value).toBe('highlights')
  })

  it('falls back to shiki when marked unavailable at runtime and clears on re-select', async () => {
    vi.stubGlobal('navigator', { gpu: {} })
    const {
      effectiveSyntaxHighlighter,
      gpuLexerFallbackReason,
      markGpuLexerUnavailable,
      setSyntaxHighlighter,
    } = await load()

    markGpuLexerUnavailable('WebGPU unavailable')
    expect(gpuLexerFallbackReason.value).toBe('WebGPU unavailable')
    expect(effectiveSyntaxHighlighter.value).toBe('shiki')

    setSyntaxHighlighter('gpu-lexer')
    expect(gpuLexerFallbackReason.value).toBeUndefined()
    expect(effectiveSyntaxHighlighter.value).toBe('gpu-lexer')
  })

  it('normalizes invalid stored values to gpu-lexer', async () => {
    localStorage.setItem('diffs:syntax-highlighter', 'unknown-engine')
    const { syntaxHighlighter } = await load()
    expect(syntaxHighlighter.value).toBe('gpu-lexer')
  })
})
