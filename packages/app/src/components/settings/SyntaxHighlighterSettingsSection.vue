<script setup lang="ts">
import type { SyntaxHighlighterEngine } from '../../state/syntax-highlighter'
import ActionToggleGroup from '@antfu/design/components/Action/ActionToggleGroup.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  effectiveSyntaxHighlighter,
  gpuLexerFallbackReason,
  isWebGpuSupported,
  setSyntaxHighlighter,
  syntaxHighlighter,
} from '../../state/syntax-highlighter'

const { t } = useI18n()

const engineOptions = [
  { value: 'gpu-lexer', label: 'gpu-lexer', icon: 'i-ph:lightning-duotone' },
  { value: 'highlights', label: 'Highlights', icon: 'i-ph:sparkle-duotone' },
  { value: 'shiki', label: 'Shiki', icon: 'i-ph:code-duotone' },
]

const hint = computed(() => {
  if (syntaxHighlighter.value === 'gpu-lexer')
    return t('settings.syntaxHighlighter.hints.gpuLexer')
  if (syntaxHighlighter.value === 'highlights')
    return t('settings.syntaxHighlighter.hints.highlights')
  return t('settings.syntaxHighlighter.hints.shiki')
})

const fallbackNotice = computed(() => {
  if (syntaxHighlighter.value !== 'gpu-lexer' || effectiveSyntaxHighlighter.value === 'gpu-lexer')
    return undefined
  if (!isWebGpuSupported())
    return t('settings.syntaxHighlighter.webGpuUnsupported')
  return t('settings.syntaxHighlighter.fallbackNotice', { reason: gpuLexerFallbackReason.value ?? '' })
})
</script>

<template>
  <div>
    <h3 class="mb-2 text-sm color-base font-medium">
      {{ $t('settings.syntaxHighlighter.label') }}
    </h3>
    <ActionToggleGroup
      :model-value="syntaxHighlighter"
      :options="engineOptions"
      @update:model-value="setSyntaxHighlighter($event as SyntaxHighlighterEngine)"
    />
    <p class="mt-2 text-xs color-muted">
      {{ hint }}
    </p>
    <p v-if="fallbackNotice" class="mt-1.5 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
      <span class="i-ph:warning-circle-duotone shrink-0" aria-hidden="true" />
      <span>{{ fallbackNotice }}</span>
    </p>
  </div>
</template>
