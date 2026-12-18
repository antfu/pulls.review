import type { Options as VueRouterOptions } from 'vue-router/unplugin'
import { fileURLToPath } from 'node:url'

/** `@pulls.review/core/*` resolves to its source entries so the app needs no core build step. */
export const coreAlias = [
  {
    find: /^@pulls\.review\/core\/(.+)$/,
    replacement: `${fileURLToPath(new URL('../core/src/', import.meta.url))}$1.ts`,
  },
]

export const alias = [
  ...coreAlias,
  {
    find: /^(?:shiki|@shikijs\/themes|@pierre\/theme)(?:\/.*)?$/,
    replacement: fileURLToPath(new URL('./src/embed/shiki-noop.ts', import.meta.url)),
  },
]

/**
 * Compile-time feature flags, read as `import.meta.env.PR_*` (typed in `src/types/env.d.ts`).
 * Each is replaced with a literal at build time, so a branch on it is dead-code-eliminated
 * before module discovery - a dynamic `import()` inside a disabled branch is never bundled.
 */
export function features(flags: { llm: boolean, embed: boolean, local?: boolean }) {
  return {
    'import.meta.env.PR_LLM': JSON.stringify(flags.llm),
    'import.meta.env.PR_EMBED': JSON.stringify(flags.embed),
    'import.meta.env.PR_LOCAL': JSON.stringify(flags.local ?? false),
  }
}

/**
 * Every build with a router shares one route tree and one route map: the local-only pages
 * carry `meta: { local: true }` and a guard rejects them outside `PR_LOCAL` (`src/router.ts`).
 */
export const vueRouterOptions = {
  root: fileURLToPath(new URL('.', import.meta.url)),
  routesFolder: 'src/pages',
  dts: 'src/route-map.d.ts',
  caseSensitive: false,
  experimental: { paramParsers: true },
} satisfies VueRouterOptions
