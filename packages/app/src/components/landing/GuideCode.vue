<script setup lang="ts">
import type { ThemedToken } from '@pierre/diffs'
import { getSharedHighlighter } from '@pierre/diffs'
import { shallowRef, watch } from 'vue'
import { highlightCodeWithGpuLexer } from '../../highlighter/gpu-lexer-pool'
import { ensurePierreHighlighter } from '../../highlighter/pierre-highlighter'
import { effectiveSyntaxHighlighter, markGpuLexerUnavailable } from '../../state/syntax-highlighter'
import { syntaxTheme } from '../../state/syntax-theme'

const props = defineProps<{
  code: string
  lang: 'yaml' | 'shellscript'
}>()

const lines = shallowRef<ThemedToken[][]>()
let renderGeneration = 0

// Reuses the diff view's active highlighter and themes.
// `light-dark()` colors follow the `color-scheme` that `.dark` sets.
watch(
  [syntaxTheme, effectiveSyntaxHighlighter, () => props.code, () => props.lang] as const,
  async ([{ light, dark }, engine, code, lang]) => {
    const gen = ++renderGeneration
    if (engine === 'gpu-lexer') {
      try {
        const result = await highlightCodeWithGpuLexer(code, { light, dark })
        if (gen === renderGeneration)
          lines.value = result
        return
      }
      catch (err) {
        markGpuLexerUnavailable(err instanceof Error ? err.message : String(err))
      }
    }

    const preferredHighlighter = engine === 'highlights' ? 'highlights' : 'shiki-js'
    await ensurePierreHighlighter(preferredHighlighter)
    const highlighter = await getSharedHighlighter({
      themes: [light, dark],
      langs: [lang],
      preferredHighlighter,
    })
    if (gen !== renderGeneration)
      return
    lines.value = highlighter.codeToTokens(code, {
      lang,
      themes: { light, dark },
      defaultColor: 'light-dark()',
    }).tokens
  },
  { immediate: true },
)
</script>

<template>
  <pre class="mt-2 max-w-full overflow-x-auto border border-base rounded-md bg-code p-3 text-xs leading-relaxed"><code v-if="lines"><template v-for="(line, i) in lines" :key="i">{{ i ? '\n' : '' }}<span v-for="(token, j) in line" :key="j" :style="token.htmlStyle">{{ token.content }}</span></template></code><code v-else>{{ code }}</code></pre>
</template>
