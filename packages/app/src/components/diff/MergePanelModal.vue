<script setup lang="ts">
import type { MergeMethod } from '@pulls.review/core/types'
import type { DiffsStoreMerge } from '../../stores/types'
import type { MergeRequirement } from './merge-summary'
import ActionButton from '@antfu/design/components/Action/ActionButton.vue'
import ActionIconButton from '@antfu/design/components/Action/ActionIconButton.vue'
import FormCheckbox from '@antfu/design/components/Form/FormCheckbox.vue'
import FormTextarea from '@antfu/design/components/Form/FormTextarea.vue'
import FormTextInput from '@antfu/design/components/Form/FormTextInput.vue'
import OverlayDropdown from '@antfu/design/components/Overlay/OverlayDropdown.vue'
import OverlayDropdownItem from '@antfu/design/components/Overlay/OverlayDropdownItem.vue'
import OverlayDropdownRadioGroup from '@antfu/design/components/Overlay/OverlayDropdownRadioGroup.vue'
import OverlayDropdownRadioItem from '@antfu/design/components/Overlay/OverlayDropdownRadioItem.vue'
import { useIntervalFn } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppModal from '../AppModal.vue'
import { countChecks, isSettling, MERGE_SUMMARY_ICON, mergeRequirements, mergeSummary, needsAttention } from './merge-summary'
import MergeCheckRow from './MergeCheckRow.vue'
import MergeRequirementRow from './MergeRequirementRow.vue'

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
const requirements = computed(() => status.value ? mergeRequirements(status.value) : [])
const viewer = computed(() => status.value?.viewer)
const isOpen = computed(() => status.value?.state === 'open')
const canAct = computed(() => props.merge.canWrite && !props.merge.busy)

const method = ref<MergeMethod>()
const editMessage = ref(false)
const title = ref('')
const body = ref('')
const deleteBranch = ref(true)
const bypass = ref(false)
/** `undefined` until the viewer toggles it: then failing or running checks decide. */
const checksOpen = ref<boolean>()
const showAllChecks = ref(false)

watch(() => [props.open, props.merge.preferredMethod] as const, ([open, preferred]) => {
  if (open && (!method.value || !status.value?.methods.includes(method.value)))
    method.value = preferred
}, { immediate: true })

watch(() => props.open, (open) => {
  if (open) {
    void props.merge.load()
    return
  }
  bypass.value = false
  checksOpen.value = undefined
  showAllChecks.value = false
})

const { pause, resume } = useIntervalFn(() => props.merge.load(), POLL_INTERVAL_MS, { immediate: false })
watch(() => props.open && !!status.value && isSettling(status.value), polling => polling ? resume() : pause(), { immediate: true })

const counts = computed(() => status.value ? countChecks(status.value) : {})
const attentionChecks = computed(() => status.value?.checks.filter(needsAttention) ?? [])
const quietChecks = computed(() => status.value?.checks.filter(check => !needsAttention(check)) ?? [])
const checksExpanded = computed(() => checksOpen.value ?? attentionChecks.value.length > 0)
const visibleChecks = computed(() => showAllChecks.value || attentionChecks.value.length === 0 ? status.value?.checks ?? [] : attentionChecks.value)
const rerunnable = computed(() => status.value?.checks.some(check => check.state === 'failure' && check.runId !== undefined) ?? false)

function checksTitle(): string {
  const failing = counts.value.failure ?? 0
  const running = counts.value.pending ?? 0
  if (failing)
    return t('merge.checksTitle.failure', { n: failing }, failing)
  if (running)
    return t('merge.checksTitle.pending', { n: running }, running)
  return t('merge.checksTitle.success')
}

/** What the title doesn't already say: the counts of the other states. */
function checksDetail(): string {
  const lead = counts.value.failure ? 'failure' : counts.value.pending ? 'pending' : undefined
  return (['failure', 'pending', 'success', 'neutral', 'skipped'] as const)
    .flatMap(state => state !== lead && counts.value[state] ? [t(`merge.count.${state}`, { n: counts.value[state] })] : [])
    .join(' · ')
}

function rowTitle(row: MergeRequirement): string {
  if (row.key === 'checks')
    return checksTitle()
  return row.blocker ? t(`merge.blocker.${row.blocker}`) : t('merge.branchClean')
}

const canDeleteBranch = computed(() => !!status.value && !status.value.crossRepository && !status.value.deletesBranchOnMerge)
const offerBypass = computed(() => !!status.value && !status.value.ready && !!viewer.value?.canBypass)
const canMergeNow = computed(() => !!status.value && (status.value.ready || bypass.value))
const offerAutoMerge = computed(() => !!status.value && !status.value.ready && !bypass.value
  && status.value.autoMergeAllowed && !!viewer.value?.canEnableAutoMerge)
const message = computed(() => editMessage.value ? { title: title.value, body: body.value } : {})
// A rebase keeps each commit's own message, so there is nothing to edit.
const canEditMessage = computed(() => method.value !== 'rebase')
const showMergeBox = computed(() => isOpen.value && !!viewer.value?.canMerge && props.merge.canWrite)
const showMoreMenu = computed(() => isOpen.value && !!viewer.value?.canUpdate && props.merge.canWrite)

function submit() {
  if (!method.value)
    return
  if (offerAutoMerge.value)
    void props.merge.enableAutoMerge(method.value, message.value)
  else
    void props.merge.merge(method.value, message.value, canDeleteBranch.value && deleteBranch.value)
}
</script>

<template>
  <AppModal
    :title="$t('merge.title')"
    :open="open"
    :document="document"
    @update:open="emit('update:open', $event)"
  >
    <div class="w-full flex flex-col px-4 pb-4 pt-3">
      <p v-if="!status && merge.isLoading" class="py-2 text-sm op-fade">
        {{ $t('merge.loading') }}
      </p>

      <template v-if="status && summary">
        <div class="flex items-start gap-3 pb-3">
          <span :class="MERGE_SUMMARY_ICON[summary]" class="mt-0.5 shrink-0 text-xl" aria-hidden="true" />
          <div class="min-w-0 flex flex-col gap-0.5">
            <span class="font-semibold">{{ $t(`merge.headline.${summary}`) }}</span>
            <span v-if="status.state === 'merged' && status.mergedBy" class="text-sm op-fade">{{ $t('merge.mergedBy', { user: status.mergedBy }) }}</span>
            <span v-else-if="status.autoMerge" class="text-sm op-fade">
              {{ status.autoMerge.enabledBy
                ? $t('merge.autoMergeBy', { user: status.autoMerge.enabledBy, method: $t(`merge.method.${status.autoMerge.method}`) })
                : $t('merge.autoMergeOn', { method: $t(`merge.method.${status.autoMerge.method}`) }) }}
            </span>
          </div>
        </div>

        <div v-if="isOpen" class="flex flex-col border-t border-base divide-y divide-base">
          <MergeRequirementRow
            v-for="row in requirements"
            :key="row.key"
            :tone="row.tone"
            :title="rowTitle(row)"
            :detail="row.key === 'checks' ? checksDetail() : undefined"
          >
            <template #actions>
              <ActionButton
                v-if="row.blocker === 'behind' && viewer?.canUpdateBranch && merge.canWrite"
                size="sm"
                :loading="merge.busy === 'updateBranch'"
                :disabled="!canAct"
                @click="merge.updateBranch()"
              >
                {{ $t('merge.updateBranch') }}
              </ActionButton>
              <ActionButton
                v-if="row.blocker === 'draft' && viewer?.canUpdate && merge.canWrite"
                size="sm"
                :loading="merge.busy === 'ready'"
                :disabled="!canAct"
                @click="merge.setDraft(false)"
              >
                {{ $t('merge.readyForReview') }}
              </ActionButton>
              <template v-if="row.key === 'checks'">
                <ActionButton
                  v-if="rerunnable && merge.canWrite && viewer?.canMerge"
                  size="sm"
                  variant="text"
                  icon="i-ph:arrow-clockwise"
                  :loading="merge.busy === 'rerun'"
                  :disabled="!canAct"
                  @click="merge.rerunFailedChecks()"
                >
                  {{ $t('merge.rerunFailed') }}
                </ActionButton>
                <ActionIconButton
                  :icon="checksExpanded ? 'i-ph:caret-up' : 'i-ph:caret-down'"
                  :label="checksExpanded ? $t('merge.hideChecks') : $t('merge.showChecks')"
                  :tooltip="checksExpanded ? $t('merge.hideChecks') : $t('merge.showChecks')"
                  :aria-expanded="checksExpanded"
                  @click="checksOpen = !checksExpanded"
                />
              </template>
            </template>

            <div v-if="row.key === 'checks' && checksExpanded" class="ml-8">
              <ul class="max-h-72 overflow-y-auto">
                <MergeCheckRow v-for="check in visibleChecks" :key="check.id" :check="check" :load-steps="merge.checkSteps" />
              </ul>
              <button
                v-if="!showAllChecks && attentionChecks.length > 0 && quietChecks.length > 0"
                type="button"
                class="mt-1 text-xs op-fade hover:underline hover:op-100"
                @click="showAllChecks = true"
              >
                {{ $t('merge.moreChecks', { n: quietChecks.length }) }}
              </button>
            </div>
          </MergeRequirementRow>
        </div>

        <div v-if="showMergeBox" class="flex flex-col gap-3 border-t border-base pt-4">
          <template v-if="status.autoMerge">
            <div class="flex justify-end">
              <ActionButton
                v-if="viewer?.canDisableAutoMerge"
                :loading="merge.busy === 'disableAutoMerge'"
                :disabled="!canAct"
                @click="merge.disableAutoMerge()"
              >
                {{ $t('merge.disableAutoMerge') }}
              </ActionButton>
            </div>
          </template>
          <template v-else-if="method">
            <div v-if="editMessage && canEditMessage" class="flex flex-col gap-2">
              <FormTextInput v-model="title" :placeholder="$t('merge.titlePlaceholder')" />
              <FormTextarea v-model="body" :rows="3" :placeholder="$t('merge.bodyPlaceholder')" />
            </div>
            <div v-if="offerBypass || canDeleteBranch" class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <FormCheckbox v-if="offerBypass" v-model="bypass" :label="$t('merge.bypass')" />
              <FormCheckbox v-if="canDeleteBranch" v-model="deleteBranch" :label="$t('merge.deleteBranch', { branch: status.headRef })" />
            </div>
            <div class="flex items-center gap-2">
              <OverlayDropdown v-if="showMoreMenu">
                <template #trigger>
                  <ActionIconButton icon="i-ph:dots-three-bold" :label="$t('merge.more')" :tooltip="$t('merge.more')" />
                </template>
                <OverlayDropdownItem v-if="!status.draft" icon="i-ph:git-pull-request-duotone" @select="merge.setDraft(true)">
                  {{ $t('merge.convertToDraft') }}
                </OverlayDropdownItem>
                <OverlayDropdownItem icon="i-ph:x-circle-duotone" class="text-red-600 dark:text-red-400" @select="merge.setState('closed')">
                  {{ $t('merge.close') }}
                </OverlayDropdownItem>
              </OverlayDropdown>
              <div class="flex-auto" />
              <ActionButton
                v-if="canEditMessage"
                variant="text"
                size="sm"
                @click="editMessage = !editMessage"
              >
                {{ editMessage ? $t('merge.useDefaultMessage') : $t('merge.editMessage') }}
              </ActionButton>
              <div class="flex items-center">
                <ActionButton
                  variant="primary"
                  class="px3"
                  :class="status.methods.length > 1 ? 'rounded-r-none' : undefined"
                  :loading="merge.busy === 'merge' || merge.busy === 'autoMerge'"
                  :disabled="!canAct || (!offerAutoMerge && !canMergeNow)"
                  @click="submit()"
                >
                  {{ offerAutoMerge ? $t('merge.enableAutoMergeWith', { method: $t(`merge.method.${method}`) }) : $t(`merge.mergeButton.${method}`) }}
                </ActionButton>
                <OverlayDropdown v-if="status.methods.length > 1">
                  <template #trigger>
                    <ActionButton
                      variant="primary"
                      class="rounded-l-none border-l border-white/30 px-1.5"
                      icon="i-ph:caret-down"
                      :aria-label="$t('merge.chooseMethod')"
                      :title="$t('merge.chooseMethod')"
                      :disabled="!canAct"
                    />
                  </template>
                  <OverlayDropdownRadioGroup :model-value="method" @update:model-value="value => { if (value) method = value as MergeMethod }">
                    <OverlayDropdownRadioItem v-for="value in status.methods" :key="value" :value="value">
                      {{ $t(`merge.method.${value}`) }}
                    </OverlayDropdownRadioItem>
                  </OverlayDropdownRadioGroup>
                </OverlayDropdown>
              </div>
            </div>
          </template>
        </div>
        <p v-else-if="isOpen" class="border-t border-base pt-3 text-sm op-fade">
          {{ merge.canWrite ? $t('merge.noPermission') : $t('merge.tokenCannotWrite') }}
        </p>
        <div v-else-if="status.state === 'closed' && viewer?.canUpdate && merge.canWrite" class="flex justify-end border-t border-base pt-3">
          <ActionButton
            :loading="merge.busy === 'reopen'"
            :disabled="!canAct"
            @click="merge.setState('open')"
          >
            {{ $t('merge.reopen') }}
          </ActionButton>
        </div>
      </template>

      <p v-if="merge.error" class="pt-3 text-sm text-red-600 dark:text-red-400">
        {{ merge.error.message }}
      </p>
    </div>
  </AppModal>
</template>
