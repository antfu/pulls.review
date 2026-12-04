import { useLocalStorage } from '@vueuse/core'
import { computed, shallowRef } from 'vue'

export type SyntaxHighlighterEngine = 'gpu-lexer' | 'highlights' | 'shiki'

const VALID_ENGINES = new Set<SyntaxHighlighterEngine>(['gpu-lexer', 'highlights', 'shiki'])

export function isWebGpuSupported(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator && Boolean(navigator.gpu)
}

/**
 * The user's preferred syntax highlighter engine, persisted across reloads.
 * Defaults to `gpu-lexer` so WebGPU-capable browsers use it automatically,
 * while non-WebGPU environments fall back to Shiki transparently.
 */
export const storedSyntaxHighlighter = useLocalStorage<SyntaxHighlighterEngine>(
  'diffs:syntax-highlighter',
  'gpu-lexer',
)

/** Normalized preference - guards against hand-edited or stale localStorage values. */
export const syntaxHighlighter = computed<SyntaxHighlighterEngine>(() =>
  VALID_ENGINES.has(storedSyntaxHighlighter.value) ? storedSyntaxHighlighter.value : 'gpu-lexer',
)

/** Set if WebGPU initialization or a GPU parse fails at runtime. */
export const gpuLexerFallbackReason = shallowRef<string>()

/** The engine actually used to render diffs and code snippets right now. */
export const effectiveSyntaxHighlighter = computed<SyntaxHighlighterEngine>(() => {
  if (syntaxHighlighter.value === 'gpu-lexer')
    return isWebGpuSupported() && !gpuLexerFallbackReason.value ? 'gpu-lexer' : 'shiki'
  return syntaxHighlighter.value
})

export function setSyntaxHighlighter(engine: SyntaxHighlighterEngine): void {
  storedSyntaxHighlighter.value = engine
  if (engine === 'gpu-lexer')
    gpuLexerFallbackReason.value = undefined
}

export function markGpuLexerUnavailable(reason: string): void {
  gpuLexerFallbackReason.value = reason
}
