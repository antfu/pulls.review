<script setup lang="ts">
import type { MergeBlocker, MergeMethod } from '@pulls.review/core/types'
import type { DiffsStoreMerge } from '../../stores/types'
import ActionButton from '@antfu/design/components/Action/ActionButton.vue'
import ActionToggleGroup from '@antfu/design/components/Action/ActionToggleGroup.vue'
import FormCheckbox from '@antfu/design/components/Form/FormCheckbox.vue'
import FormTextarea from '@antfu/design/components/Form/FormTextarea.vue'
import FormTextInput from '@antfu/design/components/Form/FormTextInput.vue'
import { useIntervalFn } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppModal from '../AppModal.vue'
import MergeCheckRow from './MergeCheckRow.vue'
import { countChecks, isSettling, MERGE_SUMMARY_ICON, mergeSummary } from './merge-summary'

const props = defineProps<{
  open: boolean
  merge: DiffsStoreMerge
  document?: Document | ShadowRoot
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
}>()

/** How often an open panel refetches while checks run or mergeability is unknown. */
const POLL_INTERVAL_MS = 10_000

const { t } = useI18n()

const status = computed(() => props.merge.status)
const summary = computed(() => status.value && mergeSummary(status.value))
const viewer = computed(() => status.value?.viewer)
const isOpen = computed(() => status.value?.state === 'open')
const canAct = computed(() => props.merge.canWrite && !props.merge.busy)

const method = ref<MergeMethod>()
const editMessage = ref(false)
const title = ref('')
const body = ref('')
const deleteBranch = ref(true)
const bypass = ref(false)

watch(() => [props.open, props.merge.preferredMethod] as const, ([open, preferred]) => {
  if (open && (!method.value || !status.value?.methods.includes(method.value)))
    method.value = preferred
}, { immediate: true })

watch(() => props.open, (open) => {
  if (open)
    void props.merge.load()
  else
    bypass.value = false
})

const { pause, resume } = useIntervalFn(() => props.merge.load(), POLL_INTERVAL_MS, { immediate: false })
watch(() => props.open && !!status.value && isSettling(status.value), polling => polling ? resume() : pause(), { immediate: true })

const methodOptions = computed(() => (status.value?.methods ?? []).map(value => ({ value, label: t(`merge.method.${value}`) })))
const counts = computed(() => status.value ? countChecks(status.value) : {})
const countsText = computed(() => (['failure', 'pending', 'success', 'neutral', 'skipped'] as const)
  .flatMap(state => counts.value[state] ? [t(`merge.count.${state}`, { n: counts.value[state] })] : [])
  .join(' · '))
const rerunnable = computed(() => status.value?.checks.some(check => check.state === 'failure' && check.runId !== undefined) ?? false)
const canDeleteBranch = computed(() => !!status.value && !status.value.crossRepository && !status.value.deletesBranchOnMerge)
const canMergeNow = computed(() => !!status.value && (status.value.ready || bypass.value))
const offerAutoMerge = computed(() => !!status.value && !status.value.ready && !bypass.value
  && status.value.autoMergeAllowed && !!viewer.value?.canEnableAutoMerge)
const message = computed(() => editMessage.value ? { title: title.value, body: body.value } : {})

/** Icons for the blockers list; check blockers reuse the CI icons. */
const BLOCKER_ICON: Record<MergeBlocker, string> = {
  draft: 'i-ph:git-pull-request-duotone op-fade',
  conflicts: 'i-ph:warning-duotone text-red-600 dark:text-red-400',
  changes_requested: 'i-ph:x-circle-duotone text-red-600 dark:text-red-400',
  review_required: 'i-ph:eye-duotone text-amber-600 dark:text-amber-400',
  checks_failing: 'i-ph:x-bold text-red-600 dark:text-red-400',
  checks_pending: 'i-ph:circle-fill text-amber-500',
  behind: 'i-ph:git-branch-duotone text-amber-600 dark:text-amber-400',
  protected: 'i-ph:shield-warning-duotone text-amber-600 dark:text-amber-400',
  unknown: 'i-ph:spinner-gap animate-spin op-fade',
}
</script>

<template>
  <AppModal
    :title="$t('merge.title')"
    :open="open"
    :document="document"
    @update:open="emit('update:open', $event)"
  >
    <div class="w-full flex flex-col gap-4 p-3">
      <p v-if="!status && merge.isLoading" class="text-sm op-fade">
        {{ $t('merge.loading') }}
      </p>

      <template v-if="status && summary">
        <div class="flex items-center gap-2">
          <span :class="MERGE_SUMMARY_ICON[summary]" class="shrink-0 text-lg" aria-hidden="true" />
          <span class="font-semibold">{{ $t(`merge.headline.${summary}`) }}</span>
          <span v-if="status.state === 'merged' && status.mergedBy" class="text-sm op-fade">{{ $t('merge.mergedBy', { user: status.mergedBy }) }}</span>
        </div>

        <p v-if="status.autoMerge" class="text-sm op-fade">
          {{ status.autoMerge.enabledBy
            ? $t('merge.autoMergeBy', { user: status.autoMerge.enabledBy, method: $t(`merge.method.${status.autoMerge.method}`) })
            : $t('merge.autoMergeOn', { method: $t(`merge.method.${status.autoMerge.method}`) }) }}
        </p>

        <ul v-if="status.blockers.length" class="flex flex-col gap-1.5 text-sm">
          <li v-for="blocker in status.blockers" :key="blocker" class="flex items-center gap-2">
            <span :class="BLOCKER_ICON[blocker]" class="shrink-0" aria-hidden="true" />
            <span class="flex-1">{{ $t(`merge.blocker.${blocker}`) }}</span>
            <ActionButton
              v-if="blocker === 'behind' && viewer?.canUpdateBranch && merge.canWrite"
              size="sm"
              :loading="merge.busy === 'updateBranch'"
              :disabled="!canAct"
              @click="merge.updateBranch()"
            >
              {{ $t('merge.updateBranch') }}
            </ActionButton>
            <ActionButton
              v-if="blocker === 'draft' && viewer?.canUpdate && merge.canWrite"
              size="sm"
              :loading="merge.busy === 'ready'"
              :disabled="!canAct"
              @click="merge.setDraft(false)"
            >
              {{ $t('merge.readyForReview') }}
            </ActionButton>
          </li>
        </ul>

        <section class="flex flex-col gap-1">
          <div class="flex items-center gap-2 text-sm">
            <span class="font-medium">{{ $t('merge.checks') }}</span>
            <span class="flex-1 truncate text-xs op-fade">{{ countsText }}</span>
            <ActionButton
              v-if="rerunnable && merge.canWrite && viewer?.canMerge"
              size="sm"
              icon="i-ph:arrow-clockwise"
              :loading="merge.busy === 'rerun'"
              :disabled="!canAct"
              @click="merge.rerunFailedChecks()"
            >
              {{ $t('merge.rerunFailed') }}
            </ActionButton>
          </div>
          <ul v-if="status.checks.length" class="max-h-64 overflow-y-auto border border-base rounded-md px-2 py-1">
            <MergeCheckRow v-for="check in status.checks" :key="check.id" :check="check" :load-steps="merge.checkSteps" />
          </ul>
          <p v-else class="text-sm op-fade">
            {{ $t('merge.noChecks') }}
          </p>
        </section>

        <section v-if="isOpen && viewer?.canMerge && merge.canWrite" class="flex flex-col gap-2 border-t border-base pt-3">
          <template v-if="status.autoMerge">
            <div class="flex justify-end">
              <ActionButton
                v-if="viewer.canDisableAutoMerge"
                :loading="merge.busy === 'disableAutoMerge'"
                :disabled="!canAct"
                @click="merge.disableAutoMerge()"
              >
                {{ $t('merge.disableAutoMerge') }}
              </ActionButton>
            </div>
          </template>
          <template v-else-if="method">
            <ActionToggleGroup
              v-if="methodOptions.length > 1"
              :model-value="method"
              :options="methodOptions"
              @update:model-value="value => { if (value) method = value as MergeMethod }"
            />
            <FormCheckbox v-if="method !== 'rebase'" v-model="editMessage" :label="$t('merge.editMessage')" />
            <template v-if="editMessage && method !== 'rebase'">
              <FormTextInput v-model="title" :placeholder="$t('merge.titlePlaceholder')" />
              <FormTextarea v-model="body" :rows="4" :placeholder="$t('merge.bodyPlaceholder')" />
            </template>
            <FormCheckbox v-if="canDeleteBranch" v-model="deleteBranch" :label="$t('merge.deleteBranch', { branch: status.headRef })" />
            <FormCheckbox v-if="!status.ready && viewer.canMergeAsAdmin" v-model="bypass" :label="$t('merge.bypass')" />
            <div class="flex justify-end">
              <ActionButton
                v-if="offerAutoMerge"
                variant="primary"
                class="px3"
                :loading="merge.busy === 'autoMerge'"
                :disabled="!canAct"
                @click="merge.enableAutoMerge(method, message)"
              >
                {{ $t('merge.enableAutoMerge') }}
              </ActionButton>
              <ActionButton
                v-else
                variant="primary"
                class="px3"
                :loading="merge.busy === 'merge'"
                :disabled="!canAct || !canMergeNow"
                @click="merge.merge(method, message, canDeleteBranch && deleteBranch)"
              >
                {{ $t(`merge.mergeButton.${method}`) }}
              </ActionButton>
            </div>
          </template>
        </section>
        <p v-else-if="isOpen" class="border-t border-base pt-3 text-sm op-fade">
          {{ merge.canWrite ? $t('merge.noPermission') : $t('merge.tokenCannotWrite') }}
        </p>

        <div v-if="viewer?.canUpdate && merge.canWrite" class="flex flex-wrap items-center gap-2">
          <ActionButton
            v-if="isOpen && !status.draft"
            variant="text"
            size="sm"
            :loading="merge.busy === 'draft'"
            :disabled="!canAct"
            @click="merge.setDraft(true)"
          >
            {{ $t('merge.convertToDraft') }}
          </ActionButton>
          <div class="flex-auto" />
          <ActionButton
            v-if="isOpen"
            variant="text"
            size="sm"
            class="text-red-600 dark:text-red-400"
            :loading="merge.busy === 'close'"
            :disabled="!canAct"
            @click="merge.setState('closed')"
          >
            {{ $t('merge.close') }}
          </ActionButton>
          <ActionButton
            v-else-if="status.state === 'closed'"
            variant="text"
            size="sm"
            :loading="merge.busy === 'reopen'"
            :disabled="!canAct"
            @click="merge.setState('open')"
          >
            {{ $t('merge.reopen') }}
          </ActionButton>
        </div>
      </template>

      <p v-if="merge.error" class="text-sm text-red-600 dark:text-red-400">
        {{ merge.error.message }}
      </p>
    </div>
  </AppModal>
</template>
