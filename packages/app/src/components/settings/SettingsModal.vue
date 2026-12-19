<script setup lang="ts">
import { inject, ref, watch } from 'vue'
import { useGithubTokenMeta } from '../../composables/useGithubTokenMeta'
import { useLlmModels } from '../../composables/useLlmModels'
import { hasCliGithubTokenKey } from '../../local/local-rpc-key'
import { settings } from '../../state/settings'
import { settingsModalTab } from '../../state/settingsModal'
import AppModal from '../AppModal.vue'
import SettingsPanel from './SettingsPanel.vue'

const props = defineProps<{
  open: boolean
  document?: Document | ShadowRoot
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
}>()

const githubToken = useGithubTokenMeta()
const llmModels = useLlmModels()
const hasCliGithubToken = inject(hasCliGithubTokenKey, undefined)
const cliGithubTokenStatus = ref<'checking' | 'available' | undefined>(hasCliGithubToken ? 'checking' : undefined)

watch(() => props.open, async (open, _, onCleanup) => {
  if (!open || !hasCliGithubToken)
    return

  let active = true
  onCleanup(() => {
    active = false
  })
  cliGithubTokenStatus.value = 'checking'
  const available = await hasCliGithubToken().catch(() => false)
  if (active)
    cliGithubTokenStatus.value = available ? 'available' : undefined
}, { immediate: true })
</script>

<template>
  <AppModal
    :title="$t('common.settings')"
    :open="open"
    padding="none"
    body-class="min-h-180"
    :document="document"
    @update:open="emit('update:open', $event ?? false)"
  >
    <SettingsPanel
      v-model:tab="settingsModalTab"
      :github-token-set="!!settings.githubToken"
      :github-token-meta="githubToken.meta.value"
      :github-token-busy="githubToken.busy.value"
      :github-token-error="githubToken.error.value"
      :cli-github-token-status="cliGithubTokenStatus"
      :llm-settings="settings.llm"
      :models="llmModels.models.value"
      :models-loading="llmModels.loading.value"
      :models-error="llmModels.error.value"
      @save-github-token="githubToken.saveToken($event)"
      @update:llm-settings="settings = { ...settings, llm: $event }"
    />
  </AppModal>
</template>
