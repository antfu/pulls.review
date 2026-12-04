import type { DiffsTheme, ThemedToken } from '@pierre/diffs'

export type GpuLexerSpan = Awaited<ReturnType<typeof import('gpu-lexer').parse>>[number]
export type GpuLexerClassName = GpuLexerSpan['type']

export interface TokenAppearance {
  color?: string
  fontStyle?: number
}

export type GpuLexerPalette = Record<GpuLexerClassName, TokenAppearance>

export interface SpansToTokenLinesOptions {
  /** Single-theme palette when rendering with one active theme. */
  palette?: GpuLexerPalette
  /** Multi-theme palettes (e.g. `{ light, dark }`) for dual-theme rendering. */
  palettes?: Record<string, GpuLexerPalette>
  /** Matches Shiki / `@pierre/diffs` `defaultColor`: `false` emits CSS variables, `'light-dark()'` emits `light-dark(...)`. */
  defaultColor?: string | false
  /** Prefix for CSS variable token colors (e.g. `'--diffs-token-'`). */
  cssVariablePrefix?: string
}

interface ScopeCandidate {
  scope: string
  /** Minimum dot-separated segments a matching rule must declare (prevents e.g. `keyword.operator` falling back to bare `keyword`). */
  minDepth?: number
}

interface TextMateRule {
  scopes: string[]
  foreground?: string
  fontStyle?: number
}

interface TokenStylePatch {
  color?: string
  fontStyle?: number
  htmlStyle?: Record<string, string>
}

const STYLED_CLASSES = [
  'comment',
  'string',
  'number',
  'keyword',
  'type',
  'function',
  'constant',
  'operator',
] as const satisfies readonly Exclude<GpuLexerClassName, 'plain'>[]

/**
 * Representative TextMate scopes per `gpu-lexer` class, aligned with `gpu-lexer`'s
 * Shiki training taxonomy. Using specific leaf scopes first lets TextMate's prefix
 * matching pick the most specific rule defined by each theme.
 */
const CLASS_SCOPES: Record<Exclude<GpuLexerClassName, 'plain'>, readonly (string | ScopeCandidate)[]> = {
  comment: ['comment.line.double-slash', 'comment.block', 'comment', 'punctuation.definition.comment'],
  string: ['string.quoted.double', 'string.quoted', 'string', 'constant.other.symbol'],
  number: ['constant.numeric.decimal', 'constant.numeric.integer', 'constant.numeric', 'constant'],
  keyword: ['keyword.control.flow', 'keyword.control', 'keyword', 'storage.type', 'storage'],
  type: ['entity.name.type.class', 'entity.name.type', 'entity.name.class', 'support.type', 'support.class', 'entity.name'],
  function: ['entity.name.function', 'support.function', 'entity.name.method', 'entity.name'],
  constant: ['constant.other', 'support.constant', 'variable.other.constant', 'constant', 'constant.language'],
  // `gpu-lexer` merges operators and general punctuation (`()`, `{}`, `,`, `;`) into
  // `operator`. Prefer punctuation or explicit `keyword.operator` rules; if a theme
  // defines neither, leave `operator` uncolored (inheriting foreground) instead of
  // falling back to bare `keyword` and tinting every bracket in keyword colors.
  operator: [
    'punctuation',
    { scope: 'keyword.operator', minDepth: 2 },
    { scope: 'keyword.operator.assignment', minDepth: 2 },
  ],
}

const FONT_STYLE_BITS: Record<string, number> = {
  italic: 1,
  bold: 2,
  underline: 4,
  strikethrough: 8,
}

const paletteCache = new WeakMap<DiffsTheme, GpuLexerPalette>()

function parseFontStyle(raw?: string): number | undefined {
  if (!raw)
    return undefined
  let bits = 0
  for (const part of raw.trim().split(/\s+/))
    bits |= FONT_STYLE_BITS[part] ?? 0
  return bits || undefined
}

function splitRuleScopes(scope: string | string[] | undefined): string[] {
  if (!scope)
    return []
  const items = Array.isArray(scope) ? scope : [scope]
  const out: string[] = []
  for (const item of items) {
    for (const part of item.split(',')) {
      const trimmed = part.trim()
      if (trimmed)
        out.push(trimmed)
    }
  }
  return out
}

function scopeSpecificity(ruleScope: string, targetScope: string): number {
  if (ruleScope.includes(' '))
    return 0
  if (ruleScope === targetScope || targetScope.startsWith(`${ruleScope}.`))
    return ruleScope.split('.').length
  return 0
}

function bestRuleScore(rule: TextMateRule, target: string, minDepth: number): number {
  let score = 0
  for (const ruleScope of rule.scopes) {
    const s = scopeSpecificity(ruleScope, target)
    if (s >= minDepth && s > score)
      score = s
  }
  return score
}

function matchCandidate(rules: readonly TextMateRule[], candidate: string | ScopeCandidate): TokenAppearance | undefined {
  const target = typeof candidate === 'string' ? candidate : candidate.scope
  const minDepth = typeof candidate === 'string' ? 1 : (candidate.minDepth ?? 1)
  let bestFgScore = 0
  let foreground: string | undefined
  let bestStyleScore = 0
  let fontStyle: number | undefined

  for (const rule of rules) {
    const score = bestRuleScore(rule, target, minDepth)
    if (score === 0)
      continue
    if (rule.foreground && score >= bestFgScore) {
      bestFgScore = score
      foreground = rule.foreground
    }
    if (rule.fontStyle !== undefined && score >= bestStyleScore) {
      bestStyleScore = score
      fontStyle = rule.fontStyle
    }
  }

  if (!foreground)
    return undefined
  return fontStyle !== undefined ? { color: foreground, fontStyle } : { color: foreground }
}

function resolveScopeAppearance(
  rules: readonly TextMateRule[],
  candidates: readonly (string | ScopeCandidate)[],
): TokenAppearance {
  for (const candidate of candidates) {
    const matched = matchCandidate(rules, candidate)
    if (matched)
      return matched
  }
  return {}
}

/**
 * Extracts a 9-class `gpu-lexer` palette from any `@pierre/diffs` theme by matching
 * each visual class against the theme's TextMate `tokenColors` / `settings`.
 */
export function extractGpuLexerPalette(theme: DiffsTheme): GpuLexerPalette {
  const cached = paletteCache.get(theme)
  if (cached)
    return cached

  const rawSettings = theme.textmate?.settings ?? theme.textmate?.tokenColors ?? []
  const rules: TextMateRule[] = []
  for (const entry of rawSettings) {
    const scopes = splitRuleScopes(entry.scope)
    if (scopes.length === 0 || !entry.settings)
      continue
    const foreground = entry.settings.foreground
    const fontStyle = parseFontStyle(entry.settings.fontStyle)
    if (foreground || fontStyle !== undefined)
      rules.push({ scopes, foreground, fontStyle })
  }

  const palette: GpuLexerPalette = {
    plain: {},
    comment: {},
    string: {},
    number: {},
    keyword: {},
    type: {},
    function: {},
    constant: {},
    operator: {},
  }

  for (const cls of STYLED_CLASSES)
    palette[cls] = resolveScopeAppearance(rules, CLASS_SCOPES[cls])

  paletteCache.set(theme, palette)
  return palette
}

function emptyClassStyles(): Record<GpuLexerClassName, TokenStylePatch> {
  return {
    plain: {},
    comment: {},
    string: {},
    number: {},
    keyword: {},
    type: {},
    function: {},
    constant: {},
    operator: {},
  }
}

function buildLightDarkPatch(
  palettes: Record<string, GpuLexerPalette>,
  cls: Exclude<GpuLexerClassName, 'plain'>,
): TokenStylePatch {
  const lightColor = palettes.light?.[cls]?.color
  const darkColor = palettes.dark?.[cls]?.color
  if (lightColor && darkColor)
    return { htmlStyle: Object.freeze({ color: `light-dark(${lightColor}, ${darkColor})` }) }
  const singleColor = lightColor ?? darkColor
  return singleColor ? { htmlStyle: Object.freeze({ color: singleColor }) } : {}
}

function buildCssVarPatch(
  entries: [string, GpuLexerPalette][],
  prefix: string,
  cls: Exclude<GpuLexerClassName, 'plain'>,
): TokenStylePatch {
  const htmlStyle: Record<string, string> = {}
  let sharedFontStyle: number | undefined

  for (const [key, palette] of entries) {
    const rule = palette[cls]
    if (rule?.color)
      htmlStyle[`${prefix}${key}`] = rule.color
    const styleBits = rule?.fontStyle ?? 0
    sharedFontStyle = sharedFontStyle === undefined ? styleBits : sharedFontStyle & styleBits
  }

  if (sharedFontStyle && (sharedFontStyle & 1) !== 0)
    htmlStyle['font-style'] = 'italic'
  if (sharedFontStyle && (sharedFontStyle & 2) !== 0)
    htmlStyle['font-weight'] = 'bold'

  return Object.keys(htmlStyle).length > 0 ? { htmlStyle: Object.freeze(htmlStyle) } : {}
}

function buildClassStyles(options: SpansToTokenLinesOptions): Record<GpuLexerClassName, TokenStylePatch> {
  const styles = emptyClassStyles()

  if (options.palettes) {
    const entries = Object.entries(options.palettes)
    const prefix = options.cssVariablePrefix ?? '--shiki-'
    const useLightDark = options.defaultColor === 'light-dark()'
    for (const cls of STYLED_CLASSES) {
      styles[cls] = useLightDark
        ? buildLightDarkPatch(options.palettes, cls)
        : buildCssVarPatch(entries, prefix, cls)
    }
    return styles
  }

  if (options.palette) {
    for (const cls of STYLED_CLASSES) {
      const rule = options.palette[cls]
      if (rule?.color || rule?.fontStyle !== undefined)
        styles[cls] = { color: rule.color, fontStyle: rule.fontStyle }
    }
  }

  return styles
}

function createToken(content: string, offset: number, patch: TokenStylePatch): ThemedToken {
  const token: ThemedToken = { content, offset }
  if (patch.htmlStyle)
    token.htmlStyle = patch.htmlStyle
  if (patch.color)
    token.color = patch.color
  if (patch.fontStyle !== undefined)
    token.fontStyle = patch.fontStyle
  return token
}

function appendCodeSlice(
  lines: ThemedToken[][],
  code: string,
  start: number,
  end: number,
  patch: TokenStylePatch,
): void {
  let pos = start
  while (pos < end) {
    const nl = code.indexOf('\n', pos)
    const hasNewline = nl !== -1 && nl < end
    const segEnd = hasNewline ? nl : end
    const cleanEnd = segEnd > pos && code.charCodeAt(segEnd - 1) === 13 ? segEnd - 1 : segEnd
    if (cleanEnd > pos)
      lines[lines.length - 1]!.push(createToken(code.slice(pos, cleanEnd), pos, patch))
    if (!hasNewline)
      break
    lines.push([])
    pos = nl + 1
  }
}

/**
 * Converts `gpu-lexer`'s flat UTF-16 spans over `code` into per-line `ThemedToken[][]`
 * matching `@pierre/diffs` and Shiki's token representation.
 */
export function spansToTokenLines(
  code: string,
  spans: readonly Pick<GpuLexerSpan, 'type' | 'start' | 'end'>[],
  options: SpansToTokenLinesOptions,
): ThemedToken[][] {
  const styles = buildClassStyles(options)
  const lines: ThemedToken[][] = [[]]
  let cursor = 0
  const length = code.length

  for (const span of spans) {
    const start = Math.max(cursor, Math.min(span.start, length))
    const end = Math.max(start, Math.min(span.end, length))
    if (start > cursor)
      appendCodeSlice(lines, code, cursor, start, styles.plain)
    if (end > start)
      appendCodeSlice(lines, code, start, end, styles[span.type])
    cursor = end
  }
  if (cursor < length)
    appendCodeSlice(lines, code, cursor, length, styles.plain)

  return lines
}
