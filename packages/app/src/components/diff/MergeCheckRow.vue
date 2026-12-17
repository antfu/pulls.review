<script setup lang="ts">
import type { CheckStep, MergeCheck } from '@pulls.review/core/types'
import ActionIconButton from '@antfu/design/components/Action/ActionIconButton.vue'
import DisplayBadge from '@antfu/design/components/Display/DisplayBadge.vue'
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
  <li class="flex flex-col">
    <div class="flex items-center gap-2 py-1 text-sm">
      <span :class="CHECK_STATE_ICON[check.state]" class="shrink-0 text-xs" :title="$t(`merge.checkState.${check.state}`)" />
      <component
        :is="expandable ? 'button' : 'span'"
        :type="expandable ? 'button' : undefined"
        class="min-w-0 flex flex-1 items-center gap-1.5 text-left"
        :class="expandable ? 'hover:underline' : undefined"
        :aria-expanded="expandable ? expanded : undefined"
        @click="expandable && toggle()"
      >
        <span v-if="expandable" :class="expanded ? 'i-ph:caret-down' : 'i-ph:caret-right'" class="shrink-0 text-xs op-fade" aria-hidden="true" />
        <span class="truncate">
          <span v-if="check.group" class="op-fade">{{ check.group }} / </span>{{ check.name }}
        </span>
        <span v-if="check.description" class="hidden truncate text-xs op-fade sm:inline">{{ check.description }}</span>
      </component>
      <DisplayBadge v-if="check.required" :text="$t('merge.required')" class="shrink-0 text-xs" />
      <ActionIconButton
        v-if="check.url"
        :href="check.url"
        target="_blank"
        rel="noopener"
        compact
        icon="i-ph:arrow-square-out"
        :label="$t('merge.details')"
        :tooltip="$t('merge.details')"
        class="shrink-0 text-sm op-fade hover:op-100"
      />
    </div>
    <div v-if="expanded" class="mb-1 ml-6 flex flex-col gap-0.5 border-l border-base pl-3 text-xs">
      <span v-if="loading" class="op-fade">{{ $t('merge.loadingSteps') }}</span>
      <span v-else-if="error" class="text-red-600 dark:text-red-400">{{ error }}</span>
      <span v-else-if="failedSteps.length === 0" class="op-fade">{{ $t('merge.noFailedSteps') }}</span>
      <a
        v-for="step in failedSteps"
        :key="step.number"
        :href="stepUrl(step)"
        target="_blank"
        rel="noopener"
        class="flex items-center gap-1.5 hover:underline"
      >
        <span :class="CHECK_STATE_ICON[step.state]" class="shrink-0" aria-hidden="true" />
        <span class="truncate">{{ step.name }}</span>
      </a>
    </div>
  </li>
</template>
