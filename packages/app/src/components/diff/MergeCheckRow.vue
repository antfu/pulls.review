<script setup lang="ts">
import type { CheckStep, MergeCheck } from '@pulls.review/core/types'
import ActionIconButton from '@antfu/design/components/Action/ActionIconButton.vue'
import { computed, ref } from 'vue'
import { localizeError } from '../../i18n/core-messages'
import { CHECK_STATE_ICON } from './merge-summary'

const props = defineProps<{
  check: MergeCheck
  loadSteps: (checkId: string) => Promise<CheckStep[]>
}>()

const expanded = ref(false)
const steps = ref<CheckStep[]>()
const loading = ref(false)
const error = ref<string>()

// Only a failed check run has steps worth opening; a commit status has none at all.
const expandable = computed(() => props.check.hasSteps && props.check.state === 'failure')
const failedSteps = computed(() => steps.value?.filter(step => step.state === 'failure') ?? [])

/** Opens the job log at a step, the way GitHub's own step links do. */
function stepUrl(step: CheckStep): string | undefined {
  return props.check.url && `${props.check.url}#step:${step.number}:1`
}

async function toggle() {
  expanded.value = !expanded.value
  if (!expanded.value || steps.value || loading.value)
    return
  loading.value = true
  error.value = undefined
  try {
    steps.value = await props.loadSteps(props.check.id)
  }
  catch (err) {
    error.value = localizeError(err).message
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <li class="group flex flex-col">
    <div class="flex items-center gap-2 rounded px-1 py-1 text-sm -mx-1 hover:bg-hover">
      <span :class="CHECK_STATE_ICON[check.state]" class="w-4 shrink-0 text-xs" :title="$t(`merge.checkState.${check.state}`)" />
      <component
        :is="expandable ? 'button' : 'span'"
        :type="expandable ? 'button' : undefined"
        class="min-w-0 flex flex-1 items-baseline gap-2 text-left"
        :aria-expanded="expandable ? expanded : undefined"
        @click="expandable && toggle()"
      >
        <span class="truncate">{{ check.name }}</span>
        <span v-if="check.group" class="shrink-0 text-xs op-mute">{{ check.group }}</span>
        <span v-if="check.required" class="shrink-0 text-xs op-fade">· {{ $t('merge.required') }}</span>
        <span v-if="expandable" :class="expanded ? 'i-ph:caret-up' : 'i-ph:caret-down'" class="shrink-0 self-center text-xs op-mute" aria-hidden="true" />
      </component>
      <span v-if="check.description" class="hidden max-w-60 truncate text-xs op-mute sm:inline">{{ check.description }}</span>
      <ActionIconButton
        v-if="check.url"
        :href="check.url"
        target="_blank"
        rel="noopener"
        compact
        icon="i-ph:arrow-square-out"
        :label="$t('merge.details')"
        :tooltip="$t('merge.details')"
        class="shrink-0 text-sm op-0 transition-opacity focus-visible:op-100 group-hover:op-100"
      />
    </div>
    <div v-if="expanded" class="mb-1 ml-3 flex flex-col gap-0.5 border-l border-base pl-4 text-xs">
      <span v-if="loading" class="op-fade">{{ $t('merge.loadingSteps') }}</span>
      <span v-else-if="error" class="text-red-600 dark:text-red-400">{{ error }}</span>
      <span v-else-if="failedSteps.length === 0" class="op-fade">{{ $t('merge.noFailedSteps') }}</span>
      <a
        v-for="step in failedSteps"
        :key="step.number"
        :href="stepUrl(step)"
        target="_blank"
        rel="noopener"
        class="flex items-center gap-1.5 py-0.5 hover:underline"
      >
        <span :class="CHECK_STATE_ICON[step.state]" class="shrink-0" aria-hidden="true" />
        <span class="truncate font-mono">{{ step.name }}</span>
      </a>
    </div>
  </li>
</template>
