import { fileURLToPath } from 'node:url'
import Vue from '@vitejs/plugin-vue'
import { createJiti } from 'jiti'
import { defineConfig } from 'vite'
import { getSha } from './scripts/build-userscript'
import { features, alias as sharedAlias } from './vite.config.shared'

const jiti = createJiti(import.meta.url)

/**
 * Packages that MUST NOT end up in the embed: github.com's CSP blocks model providers,
 * so LLM analysis/chat is compiled out (`PR_LLM: false`), and syntax highlighting uses
 * `@pierre/highlights` exclusively so Shiki grammars/engines would be dead weight.
 */
const FORBIDDEN_MODULES = /\/node_modules\/(?:@earendil-works\/pi-[^/]+|@ai-sdk\/[^/]+|ai|@anthropic-ai\/sdk|openai|shiki|@shikijs\/[^/]+|@pierre\/theme)\//

/**
 * Separate build target from `vite.config.ts`: a single self-contained IIFE bundle
 * defining the `<pulls-review-embed-panel>` custom element and exposing `PullsReviewEmbed.mountEmbedPanel()`,
 * for the userscript to `@require`.
 * See `src/embed/main.ts`. No `unocss/vite` plugin - its CSS is a pre-generated,
 * shadow-root-safe file instead (`build:embed:css`, see scripts/build-embed-css.ts).
 *
 * `inlineDynamicImports: true` (required so the userscript's single `@require` has no
 * further script-src fetches to make on GitHub's CSP) forces the bundler to inline every
 * dynamic import it can statically discover regardless of whether a given runtime path
 * actually reaches it, so anything unused here has to be cut before bundling, not after:
 * - The Shiki alias (`vite.config.shared.ts`) stubs out `shiki` and `shiki/*` since all
 *   diffs and code blocks use `@pierre/highlights` (`preferredHighlighter: 'highlights'`).
 * - `PR_LLM: false` compiles out the branches holding the `import()`s of the pi runtime
 *   and `@ai-sdk/gateway`; `generateBundle` below fails the build if any still slips in.
 * Neither applies to the main site, which code-splits each into its own lazily-fetched chunk.
 */
export default defineConfig({
  plugins: [
    Vue(),
    {
      name: 'embed-plugin',
      async buildStart() {
        await (jiti.import('./scripts/build-embed-css') as Promise<typeof import('./scripts/build-embed-css')>)
          .then(m => m.buildEmbedCSS())
      },
      generateBundle(_, bundle) {
        const forbidden = Object.values(bundle)
          .flatMap(chunk => chunk.type === 'chunk' ? chunk.moduleIds : [])
          .filter(id => FORBIDDEN_MODULES.test(id))
        if (forbidden.length)
          throw new Error(`embed bundle must not ship forbidden SDKs/Shiki, found:\n${forbidden.join('\n')}`)
      },
      async buildEnd() {
        await (jiti.import('./scripts/build-userscript') as Promise<typeof import('./scripts/build-userscript')>)
          .then(m => m.buildUserscript())
      },
    },
  ],
  resolve: {
    alias: sharedAlias,
  },
  define: {
    ...features({ llm: false, embed: true }),
    // The same sha the userscript's `@require` URL carries - see `src/embed/userscript-update.ts`.
    'import.meta.env.PR_EMBED_SHA': JSON.stringify(getSha()),
  },
  publicDir: false,
  build: {
    outDir: 'public/embed',
    emptyOutDir: false,
    rollupOptions: {
      input: fileURLToPath(new URL('./src/embed/main.ts', import.meta.url)),
      // Vite drops entry exports outside library mode; keep `mountEmbedPanel`.
      preserveEntrySignatures: 'exports-only',
      output: {
        format: 'iife',
        // Exposes `mountEmbedPanel` to the userscript, which runs in the same scope as its `@require`s.
        name: 'PullsReviewEmbed',
        entryFileNames: 'diffs-embed.js',
        inlineDynamicImports: true,
      },
    },
  },
})
