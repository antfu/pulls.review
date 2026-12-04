import type {
  CodeToTokensOptions,
  DiffsHighlighter,
  DiffsTheme,
  DiffsThemeNames,
  FileDiffMetadata,
  HighlighterTypes,
  HunkExpansionRegion,
  RenderDiffOptions,
  RenderDiffResult,
  ThemedDiffResult,
  ThemedToken,
  ThemesType,
  TokensResult,
} from '@pierre/diffs'
import type { DiffRendererInstance, WorkerPoolManager, WorkerRenderingOptions } from '@pierre/diffs/worker'
import type { GpuLexerSpan } from './gpu-lexer-tokens'
import { areDiffRenderOptionsEqual, DEFAULT_THEMES, renderDiffWithHighlighter, resolveThemes } from '@pierre/diffs'
import { watch } from 'vue'
import { markGpuLexerUnavailable } from '../state/syntax-highlighter'
import { syntaxTheme } from '../state/syntax-theme'
import { extractGpuLexerPalette, spansToTokenLines } from './gpu-lexer-tokens'

export type GpuLexerParseFn = (code: string) => Promise<GpuLexerSpan[]>

interface ThemeSubscriber {
  onThemeChange: () => void
}

type DiffsHighlighterAdapter = Pick<DiffsHighlighter, 'name' | 'getTheme' | 'codeToTokens'>

/**
 * `@pierre/diffs` types `renderDiffWithHighlighter` with the nominal `DiffsHighlighter`
 * abstract class (whose constructor acquires the global highlighter lock), even though it
 * only invokes `name`, `getTheme`, and `codeToTokens`.
 */
function asDiffsHighlighter(adapter: DiffsHighlighterAdapter): DiffsHighlighter {
  // eslint-disable-next-line slop/no-chained-type-assertions -- nominal abstract class with protected fields
  return adapter as unknown as DiffsHighlighter
}

const DEFAULT_CACHE_SIZE = 100

let gpuParseLoader: Promise<GpuLexerParseFn> | undefined

async function defaultParse(code: string): Promise<GpuLexerSpan[]> {
  gpuParseLoader ??= import('gpu-lexer').then(mod => mod.parse)
  const parse = await gpuParseLoader
  return parse(code)
}

function themeNamesFor(theme: DiffsThemeNames | ThemesType): string[] {
  return typeof theme === 'string' ? [theme] : [theme.light, theme.dark]
}

export interface GpuLexerPoolOptions {
  theme?: DiffsThemeNames | ThemesType
  cacheSize?: number
  parse?: GpuLexerParseFn
  onUnavailable?: (reason: string) => void
}

/**
 * Async highlighter manager compatible with `@pierre/diffs`'s `WorkerPoolManager` contract,
 * backed by `gpu-lexer` (WebGPU) instead of Shiki Web Workers.
 *
 * `@pierre/diffs` calls `getPlainDiffAST` synchronously for an immediate first paint,
 * then calls `highlightDiffAST` asynchronously; when `gpu-lexer` resolves, we assemble
 * the highlighted HAST through `renderDiffWithHighlighter` and deliver it via
 * `instance.onHighlightSuccess`, preserving inline word diffs, annotations, themes,
 * and virtualization.
 */
export class GpuLexerPoolManager {
  private readonly parseFn: GpuLexerParseFn
  private readonly onUnavailable?: (reason: string) => void
  private readonly cacheSize: number
  private renderOptions: RenderDiffOptions
  private renderOptionsVersion = 0
  private initialized = false
  private initializing: Promise<void> | undefined
  private failed = false
  private terminated = false

  private readonly themes = new Map<string, DiffsTheme>()
  private readonly themeSubscribers = new Set<ThemeSubscriber>()
  private readonly keyedCache = new Map<string, RenderDiffResult>()
  private weakCache = new WeakMap<FileDiffMetadata, RenderDiffResult>()
  private readonly activeInstances = new Map<DiffRendererInstance, number>()
  private nextTaskToken = 0

  constructor(options: GpuLexerPoolOptions = {}) {
    this.parseFn = options.parse ?? defaultParse
    this.onUnavailable = options.onUnavailable
    this.cacheSize = options.cacheSize ?? DEFAULT_CACHE_SIZE
    this.renderOptions = {
      theme: options.theme ?? DEFAULT_THEMES,
      useTokenTransformer: false,
      tokenizeMaxLineLength: 1000,
      lineDiffType: 'word-alt',
      maxLineDiffLength: 1000,
    }
  }

  isWorkingPool(): boolean {
    return !this.failed && !this.terminated
  }

  shouldHighlightOnMainThread(): boolean {
    return false
  }

  isInitialized(): boolean {
    return this.initialized && this.hasThemes(this.renderOptions.theme)
  }

  getPreferredHighlighter(): HighlighterTypes {
    return 'shiki-js'
  }

  getDiffRenderOptions(): RenderDiffOptions {
    return this.renderOptions
  }

  subscribeToThemeChanges(subscriber: ThemeSubscriber): () => void {
    this.themeSubscribers.add(subscriber)
    return () => this.unsubscribeToThemeChanges(subscriber)
  }

  unsubscribeToThemeChanges(subscriber: ThemeSubscriber): void {
    this.themeSubscribers.delete(subscriber)
  }

  initialize(): Promise<void> {
    if (this.isInitialized())
      return Promise.resolve()
    this.initializing ??= this.ensureThemes(this.renderOptions.theme)
      .then(() => {
        this.initialized = true
      })
      .finally(() => {
        this.initializing = undefined
      })
    return this.initializing
  }

  async setRenderOptions(partial: Partial<WorkerRenderingOptions>): Promise<void> {
    const nextOptions: RenderDiffOptions = {
      ...this.renderOptions,
      ...partial,
    }
    if (areDiffRenderOptionsEqual(this.renderOptions, nextOptions))
      return
    this.renderOptions = nextOptions
    this.renderOptionsVersion++
    this.clearCaches()
    await this.ensureThemes(nextOptions.theme)
    this.initialized = true
    this.notifyThemeSubscribers()
  }

  getDiffResultCache(diff: FileDiffMetadata): RenderDiffResult | undefined {
    const cached = diff.cacheKey != null
      ? this.keyedCache.get(diff.cacheKey)
      : this.weakCache.get(diff)
    if (!cached || !areDiffRenderOptionsEqual(cached.options, this.renderOptions))
      return undefined
    return cached
  }

  setDiffResultCache(cacheKey: string | undefined, entry: RenderDiffResult): boolean {
    if (cacheKey == null || !areDiffRenderOptionsEqual(entry.options, this.renderOptions))
      return false
    this.storeKeyedCache(cacheKey, entry)
    return true
  }

  evictDiffFromCache(cacheKey: string): boolean {
    return this.keyedCache.delete(cacheKey)
  }

  cleanUpTasks(instance: DiffRendererInstance): void {
    this.activeInstances.delete(instance)
  }

  getPlainDiffAST(
    diff: FileDiffMetadata,
    startingLine: number,
    totalLines: number,
    expandedHunks?: Map<number, HunkExpansionRegion> | true,
    collapsedContextThreshold?: number,
  ): ThemedDiffResult | undefined {
    if (!this.hasThemes(this.renderOptions.theme)) {
      void this.initialize()
      return undefined
    }
    return renderDiffWithHighlighter(
      diff,
      this.createHighlighter(new Map()),
      this.renderOptions,
      {
        forcePlainText: true,
        startingLine,
        totalLines,
        expandedHunks,
        collapsedContextThreshold,
      },
    )
  }

  highlightDiffAST(instance: DiffRendererInstance, diff: FileDiffMetadata): void {
    const cached = this.getDiffResultCache(diff)
    if (cached) {
      instance.onHighlightSuccess(diff, cached.result, cached.options)
      return
    }
    if (!this.isWorkingPool())
      return

    const token = ++this.nextTaskToken
    const optionsVersion = this.renderOptionsVersion
    this.activeInstances.set(instance, token)

    void this.highlightDiff(diff, optionsVersion)
      .then((entry) => {
        if (!entry)
          return
        if (this.activeInstances.get(instance) !== token)
          return
        if (this.renderOptionsVersion !== optionsVersion || !this.isWorkingPool())
          return
        this.activeInstances.delete(instance)
        instance.onHighlightSuccess(diff, entry.result, entry.options)
      })
      .catch((error) => {
        if (this.activeInstances.get(instance) === token)
          this.activeInstances.delete(instance)
        this.handleGpuError(error)
      })
  }

  async primeDiffHighlightCache(diff: FileDiffMetadata): Promise<void> {
    if (!this.isWorkingPool())
      return
    const optionsVersion = this.renderOptionsVersion
    try {
      await this.highlightDiff(diff, optionsVersion)
    }
    catch (error) {
      this.handleGpuError(error)
    }
  }

  resetFailure(): void {
    this.failed = false
  }

  terminate(): void {
    this.terminated = true
    this.activeInstances.clear()
    this.themeSubscribers.clear()
    this.clearCaches()
  }

  private async highlightDiff(
    diff: FileDiffMetadata,
    optionsVersion: number,
  ): Promise<RenderDiffResult | undefined> {
    const options = this.renderOptions
    await this.ensureThemes(options.theme)
    if (this.renderOptionsVersion !== optionsVersion || !this.isWorkingPool())
      return undefined

    const codes = this.collectDiffCodes(diff, options)
    const spanLists = await Promise.all(codes.map(code => this.parseFn(code)))
    if (this.renderOptionsVersion !== optionsVersion || !this.isWorkingPool())
      return undefined

    const spansByCode = new Map<string, GpuLexerSpan[]>()
    for (let i = 0; i < codes.length; i++)
      spansByCode.set(codes[i]!, spanLists[i]!)

    const result = renderDiffWithHighlighter(
      diff,
      this.createHighlighter(spansByCode),
      options,
    )
    const entry: RenderDiffResult = { result, options }
    this.storeDiffCache(diff, entry)
    return entry
  }

  /**
   * Dry-runs `renderDiffWithHighlighter` with `lineDiffType: 'none'` and empty tokens
   * so we capture the exact bucket strings pierre will request without duplicating
   * inline diffing or HAST construction.
   */
  private collectDiffCodes(diff: FileDiffMetadata, options: RenderDiffOptions): string[] {
    const codes: string[] = []
    const seen = new Set<string>()
    const collector = asDiffsHighlighter({
      name: 'shiki-js',
      getTheme: name => this.getTheme(name),
      codeToTokens: (code: string): TokensResult => {
        if (code.length > 0 && !seen.has(code)) {
          seen.add(code)
          codes.push(code)
        }
        return { tokens: [] }
      },
    })

    renderDiffWithHighlighter(
      diff,
      collector,
      { ...options, lineDiffType: 'none' },
      { forcePlainText: false, lazyLineAST: true },
    )
    return codes
  }

  private createHighlighter(spansByCode: Map<string, GpuLexerSpan[]>): DiffsHighlighter {
    return asDiffsHighlighter({
      name: 'shiki-js',
      getTheme: name => this.getTheme(name),
      codeToTokens: (code: string, options: CodeToTokensOptions): TokensResult => {
        if (options.lang === 'text')
          return { tokens: spansToTokenLines(code, [], {}) }

        const spans = spansByCode.get(code) ?? []
        if (options.themes) {
          const palettes: Record<string, ReturnType<typeof extractGpuLexerPalette>> = {}
          for (const [key, themeName] of Object.entries(options.themes))
            palettes[key] = extractGpuLexerPalette(this.getTheme(themeName))
          return {
            tokens: spansToTokenLines(code, spans, {
              palettes,
              defaultColor: options.defaultColor,
              cssVariablePrefix: options.cssVariablePrefix,
            }),
          }
        }
        const palette = options.theme ? extractGpuLexerPalette(this.getTheme(options.theme)) : undefined
        return {
          tokens: spansToTokenLines(code, spans, { palette }),
        }
      },
    })
  }

  private getTheme(name: string): DiffsTheme {
    const theme = this.themes.get(name)
    if (!theme)
      throw new Error(`Theme "${name}" has not been resolved for gpu-lexer`)
    return theme
  }

  private hasThemes(theme: DiffsThemeNames | ThemesType): boolean {
    return themeNamesFor(theme).every(name => this.themes.has(name))
  }

  private async ensureThemes(theme: DiffsThemeNames | ThemesType): Promise<void> {
    const missing = themeNamesFor(theme).filter(name => !this.themes.has(name))
    if (missing.length === 0)
      return
    const resolved = await resolveThemes(missing, 'shiki-js')
    for (const entry of resolved)
      this.themes.set(entry.name, entry)
  }

  private storeDiffCache(diff: FileDiffMetadata, entry: RenderDiffResult): void {
    if (diff.cacheKey != null)
      this.storeKeyedCache(diff.cacheKey, entry)
    else
      this.weakCache.set(diff, entry)
  }

  private storeKeyedCache(cacheKey: string, entry: RenderDiffResult): void {
    if (this.keyedCache.has(cacheKey))
      this.keyedCache.delete(cacheKey)
    this.keyedCache.set(cacheKey, entry)
    if (this.keyedCache.size > this.cacheSize) {
      const oldest = this.keyedCache.keys().next().value
      if (oldest !== undefined)
        this.keyedCache.delete(oldest)
    }
  }

  private clearCaches(): void {
    this.keyedCache.clear()
    this.weakCache = new WeakMap()
  }

  private handleGpuError(error: unknown): void {
    if (this.failed)
      return
    this.failed = true
    const reason = error instanceof Error ? error.message : String(error)
    this.onUnavailable?.(reason)
    this.notifyThemeSubscribers()
  }

  private notifyThemeSubscribers(): void {
    for (const subscriber of this.themeSubscribers)
      subscriber.onThemeChange()
  }
}

let sharedPool: GpuLexerPoolManager | undefined

/**
 * Shared `GpuLexerPoolManager` synced with the app's `syntaxTheme` preference.
 * Cast to `WorkerPoolManager` for `@pierre/diffs`'s `FileDiff`/`VirtualizedFileDiff`.
 */
export function getGpuLexerPool(): WorkerPoolManager {
  if (!sharedPool) {
    sharedPool = new GpuLexerPoolManager({
      theme: { ...syntaxTheme.value },
      onUnavailable: markGpuLexerUnavailable,
    })
    watch(syntaxTheme, (next) => {
      void sharedPool?.setRenderOptions({ theme: { ...next } })
    })
  }
  sharedPool.resetFailure()
  // eslint-disable-next-line slop/no-chained-type-assertions -- WorkerPoolManager is a nominal class with private fields
  return sharedPool as unknown as WorkerPoolManager
}

/**
 * Highlights a standalone code snippet (e.g. `GuideCode.vue`) with `gpu-lexer`
 * using `light-dark()` colors derived from the active syntax themes.
 */
export async function highlightCodeWithGpuLexer(
  code: string,
  themes: ThemesType,
  parseFn: GpuLexerParseFn = defaultParse,
): Promise<ThemedToken[][]> {
  const [resolvedThemes, spans] = await Promise.all([
    resolveThemes([themes.light, themes.dark], 'shiki-js'),
    parseFn(code),
  ])
  const byName = new Map(resolvedThemes.map(t => [t.name, t]))
  const light = byName.get(themes.light)
  const dark = byName.get(themes.dark)
  if (!light || !dark)
    throw new Error(`Unable to resolve themes "${themes.light}" / "${themes.dark}"`)
  return spansToTokenLines(code, spans, {
    palettes: {
      light: extractGpuLexerPalette(light),
      dark: extractGpuLexerPalette(dark),
    },
    defaultColor: 'light-dark()',
  })
}
