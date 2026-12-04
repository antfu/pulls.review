import { resolveThemes } from '@pierre/diffs'
import { describe, expect, it } from 'vitest'
import { extractGpuLexerPalette, spansToTokenLines } from './gpu-lexer-tokens'

describe('extractGpuLexerPalette', () => {
  it('extracts distinct colors for every styled class from pierre and shiki themes', async () => {
    const themes = await resolveThemes(['pierre-dark', 'pierre-light', 'vitesse-dark', 'github-light'], 'shiki-js')
    for (const theme of themes) {
      const palette = extractGpuLexerPalette(theme)
      expect(palette.plain).toEqual({})
      for (const cls of ['comment', 'string', 'number', 'keyword', 'type', 'function', 'constant'] as const) {
        expect(palette[cls].color, `${theme.name}.${cls}`).toBeTruthy()
      }
      expect(palette.comment.color).not.toBe(palette.keyword.color)
      expect(palette.string.color).not.toBe(palette.keyword.color)
    }
    const [pierreDark, , vitesseDark, githubLight] = themes
    // Themes with explicit operator/punctuation rules color operators; themes without
    // (like github-light) inherit foreground instead of borrowing bright keyword colors.
    expect(extractGpuLexerPalette(pierreDark!).operator.color).toBe('#636363')
    expect(extractGpuLexerPalette(vitesseDark!).operator.color).toBe('#666666')
    expect(extractGpuLexerPalette(githubLight!).operator.color).toBeUndefined()
  })

  it('prefers more specific TextMate scopes over generic parent scopes', async () => {
    const [pierreDark] = await resolveThemes(['pierre-dark'], 'shiki-js')
    const palette = extractGpuLexerPalette(pierreDark!)
    // In pierre-dark, `constant.numeric` is `#68cdf2`, whereas generic `constant` is `#ffd452`.
    expect(palette.number.color).toBe('#68cdf2')
    expect(palette.keyword.color).toBe('#ff678d')
    expect(palette.string.color).toBe('#5ecc71')
    expect(palette.comment.color).toBe('#737373')
  })
})

describe('spansToTokenLines', () => {
  const lightPalette = {
    plain: {},
    comment: { color: '#777', fontStyle: 1 },
    string: { color: '#0a0' },
    number: { color: '#00a' },
    keyword: { color: '#a00' },
    type: { color: '#0aa' },
    function: { color: '#a0a' },
    constant: { color: '#aa0' },
    operator: { color: '#555' },
  }
  const darkPalette = {
    plain: {},
    comment: { color: '#888', fontStyle: 1 },
    string: { color: '#0f0' },
    number: { color: '#00f' },
    keyword: { color: '#f00' },
    type: { color: '#0ff' },
    function: { color: '#f0f' },
    constant: { color: '#ff0' },
    operator: { color: '#aaa' },
  }

  it('emits dual-theme CSS variables matching @pierre/diffs conventions', () => {
    const code = 'const n = 42'
    const lines = spansToTokenLines(code, [
      { type: 'keyword', start: 0, end: 5 },
      { type: 'plain', start: 5, end: 8 },
      { type: 'operator', start: 8, end: 9 },
      { type: 'plain', start: 9, end: 10 },
      { type: 'number', start: 10, end: 12 },
    ], {
      palettes: { light: lightPalette, dark: darkPalette },
      defaultColor: false,
      cssVariablePrefix: '--diffs-token-',
    })

    expect(lines).toHaveLength(1)
    expect(lines[0]).toEqual([
      { content: 'const', offset: 0, htmlStyle: { '--diffs-token-light': '#a00', '--diffs-token-dark': '#f00' } },
      { content: ' n ', offset: 5 },
      { content: '=', offset: 8, htmlStyle: { '--diffs-token-light': '#555', '--diffs-token-dark': '#aaa' } },
      { content: ' ', offset: 9 },
      { content: '42', offset: 10, htmlStyle: { '--diffs-token-light': '#00a', '--diffs-token-dark': '#00f' } },
    ])
  })

  it('splits multi-line spans cleanly across LF and CRLF and preserves empty lines', () => {
    const code = '/* a\r\n\r\nb */\nconst x = 1\n'
    const lines = spansToTokenLines(code, [
      { type: 'comment', start: 0, end: 12 },
      { type: 'keyword', start: 13, end: 18 },
    ], {
      palettes: { light: lightPalette, dark: darkPalette },
      defaultColor: false,
      cssVariablePrefix: '--diffs-token-',
    })

    expect(lines).toHaveLength(5)
    expect(lines[0]).toEqual([
      {
        content: '/* a',
        offset: 0,
        htmlStyle: { '--diffs-token-light': '#777', '--diffs-token-dark': '#888', 'font-style': 'italic' },
      },
    ])
    expect(lines[1]).toEqual([])
    expect(lines[2]![0]!.content).toBe('b */')
    expect(lines[2]![0]!.offset).toBe(8)
    expect(lines[3]!.map(t => t.content).join('')).toBe('const x = 1')
    expect(lines[4]).toEqual([])
  })

  it('fills gaps with plain tokens and supports light-dark() mode', () => {
    const code = 'foo(1)'
    const lines = spansToTokenLines(code, [
      { type: 'function', start: 0, end: 3 },
      { type: 'number', start: 4, end: 5 },
    ], {
      palettes: { light: lightPalette, dark: darkPalette },
      defaultColor: 'light-dark()',
    })

    expect(lines[0]).toEqual([
      { content: 'foo', offset: 0, htmlStyle: { color: 'light-dark(#a0a, #f0f)' } },
      { content: '(', offset: 3 },
      { content: '1', offset: 4, htmlStyle: { color: 'light-dark(#00a, #00f)' } },
      { content: ')', offset: 5 },
    ])
  })

  it('returns one empty line for empty input', () => {
    expect(spansToTokenLines('', [], { palette: darkPalette })).toEqual([[]])
  })
})
