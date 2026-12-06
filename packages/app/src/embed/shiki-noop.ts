/**
 * Aliased over `shiki`, `shiki/*`, `@shikijs/themes/*`, and `@pierre/theme/*`
 * (`vite.config.shared.ts`).
 *
 * This app always requests `@pierre/diffs`'s `highlights` (`@pierre/highlights`)
 * WebAssembly highlighter, which loads its own themes from `@pierre/highlights/themes/*`.
 * `@pierre/diffs`'s Shiki backend branches and `@pierre/theming/themes`'s TextMate theme
 * loaders never run at runtime (only the theme metadata catalog is read). Replacing them
 * with no-op stubs keeps every Shiki grammar, engine, and TextMate theme out of both the
 * main app's chunks and the self-contained embed IIFE (`inlineDynamicImports: true`).
 */
function shikiDisabled(): never {
  throw new Error('Shiki is disabled in this build; use preferredHighlighter: "highlights".')
}

export const bundledLanguages = {}
export const bundledThemes = {}
export const INITIAL = undefined
export const EncodedTokenMetadata = {}

export const createHighlighterCore = shikiDisabled
export const createCssVariablesTheme = shikiDisabled
export const createJavaScriptRegexEngine = shikiDisabled
export const createOnigurumaEngine = shikiDisabled
export const normalizeTheme = shikiDisabled

export default undefined
