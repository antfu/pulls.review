<script setup lang="ts">
import type { GroupSource } from '@pulls.review/core/types'
import type { CommitNav } from '../../composables/useCommitView'
import type { DiffsStore } from '../../stores/types'
import ActionIconButton from '@antfu/design/components/Action/ActionIconButton.vue'
import ActionToggleGroup from '@antfu/design/components/Action/ActionToggleGroup.vue'
import DisplayDate from '@antfu/design/components/Display/DisplayDate.vue'
import DisplayDonut from '@antfu/design/components/Display/DisplayDonut.vue'
import { ACTIONS_BOT_LOGIN } from '@pulls.review/core/github'
import { computed, useTemplateRef, watch } from 'vue'
import { vTooltip } from 'vue-afloat'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router/experimental'
import { scrollToElement } from '../../composables/scrollToFile'
import { formatTimeAgo } from '../../i18n/time-ago'
import { parentForRef } from '../../source-routes'
import { isWide, showGroupSidebar } from '../../state/group-nav'
import { scrollBehavior } from '../../state/smooth-scroll'
import GithubAvatar from '../GithubAvatar.vue'
import NavControls from '../NavControls.vue'
import { CATEGORY_COLOR_CLASS } from './category-icons'
import DiffCollapseMenu from './DiffCollapseMenu.vue'
import DiffCommitSelector from './DiffCommitSelector.vue'
import DiffGroupNav from './DiffGroupNav.vue'
import DiffGroupNavToggle from './DiffGroupNavToggle.vue'
import DiffHeaderActions from './DiffHeaderActions.vue'
import DiffPrMeta from './DiffPrMeta.vue'
import DiffReviewThreadsToggle from './DiffReviewThreadsToggle.vue'
import DiffStats from './DiffStats.vue'
import FileListLayoutToggle from './FileListLayoutToggle.vue'
import { countGroupFiles, groupProgress } from './group-utils'
import GroupCategoryIcon from './GroupCategoryIcon.vue'
import PrStatusIcon from './PrStatusIcon.vue'

const props = defineProps<{
  document?: Document | ShadowRoot
  store: DiffsStore
  groupsVisable: string[]
  scrollY: number
  descriptionVisible?: boolean
  /** Present when the diff has several commits; `selected` means one of them is being read on its own. */
  commitNav?: CommitNav
}>()

defineEmits<{
  selectDescription: []
  openFiles: []
}>()

const { t, locale } = useI18n()

// `store.diff` is guaranteed set - `DiffsPage` only renders this component once it is.
const meta = computed(() => props.store.diff!)
const hasDescription = computed(() => !!meta.value.description?.trim())
const groups = computed(() => props.store.groups)
// The embedded view keys off the compile-time `PR_EMBED` flag instead of a runtime flag
// threaded down from the store.
const isEmbedded = import.meta.env.PR_EMBED

const aiResult = computed(() => props.store.aiResult)
const analyzeOptions = computed(() => [
  { value: 'rule-based', label: t('pr.rules') },
  { value: aiResult.value?.source ?? 'llm', label: t('pr.ai'), icon: 'i-ph-sparkle-duotone' },
])

const parent = computed(() => parentForRef(meta.value.ref))

function parseTimestamp(value?: string): number | undefined {
  if (!value)
    return undefined
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : undefined
}

const createdMs = computed(() => parseTimestamp(meta.value.createdAt))
const updatedMs = computed(() => parseTimestamp(meta.value.updatedAt))
const createdAgo = computed(() => createdMs.value !== undefined ? formatTimeAgo(new Date(createdMs.value), locale.value) : undefined)
const updatedAgo = computed(() => updatedMs.value !== undefined ? formatTimeAgo(new Date(updatedMs.value), locale.value) : undefined)
const showUpdatedAt = computed(() => {
  if (updatedMs.value === undefined || !updatedAgo.value)
    return false
  if (createdMs.value === undefined)
    return true
  return updatedMs.value - createdMs.value >= 60_000 && updatedAgo.value !== createdAgo.value
})

// Only a GitHub account comes with an avatar - a commit author unlinked to one is a bare git name with no profile.
const authorUrl = computed(() => {
  const author = meta.value.author
  if (!author?.avatarUrl)
    return undefined
  const bot = author.name.match(/^(.+)\[bot\]$/)?.[1]
  return bot ? `https://github.com/apps/${bot}` : `https://github.com/${author.name}`
})

const reviews = computed(() => props.store.reviews)
const totalAdditions = computed(() => meta.value.files.reduce((sum, file) => sum + file.additions, 0))
const totalDeletions = computed(() => meta.value.files.reduce((sum, file) => sum + file.deletions, 0))

const headerEl = useTemplateRef<HTMLElement>('headerEl')
const mobileBarEl = useTemplateRef<HTMLElement>('mobileBarEl')
const mobileTabsEl = useTemplateRef<HTMLElement>('mobileTabsEl')

// On wide screens the full header sticks; on narrow screens the PR details scroll away
// and only the compact nav bar sticks at the top.
const stickyEl = computed(() => isWide.value ? headerEl.value : mobileBarEl.value)
defineExpose({ stickyEl })

function scrollToGroup(key: string) {
  scrollToElement((props.document ?? document).getElementById(`group-${key}`))
}

// Keep the currently visible group pill in view inside the narrow horizontal tab strip
// without triggering any vertical page scroll.
watch(() => props.descriptionVisible ? 'description' : props.groupsVisable[0], (activeKey) => {
  const container = mobileTabsEl.value
  if (!container || !activeKey || typeof container.scrollTo !== 'function')
    return
  const target = container.querySelector<HTMLElement>(`[data-mobile-tab="${CSS.escape(activeKey)}"]`)
  if (!target)
    return
  const left = target.offsetLeft - (container.clientWidth - target.clientWidth) / 2
  container.scrollTo({ left: Math.max(0, left), behavior: scrollBehavior.value })
})
</script>

<template>
  <header
    ref="headerEl"
    class="z-nav flex flex-col gap-2 bg-base px-3 py-2 lg:sticky lg:left-0 lg:right-0 lg:top-0 lg:border-b lg:px-4 lg:transition-all"
    :class="isWide && (scrollY > 20 ? 'border-base shadow-sm' : 'border-transparent')"
  >
    <div class="mxa max-w-500 w-full flex flex-col gap-1.5">
      <!--
        Where this page sits on the site, not where the reader came from: a PR is often
        opened from a link elsewhere, so there is no "back". Links here stay on the site;
        links in the title and the details below go to GitHub and carry the out-arrow.
      -->
      <nav v-if="!isEmbedded" class="min-w-0 flex items-center gap-1.5 text-sm">
        <RouterLink
          v-tooltip="$t('load.goHome')"
          to="/"
          :aria-label="$t('load.goHome')"
          class="flex shrink-0 op-fade transition hover:op-100"
        >
          <span class="i-ph-house-line-duotone" aria-hidden="true" />
        </RouterLink>
        <template v-if="parent">
          <span class="op-mute" aria-hidden="true">/</span>
          <RouterLink
            v-tooltip="$t('pr.viewPullRequests')"
            :to="parent.route"
            class="min-w-0 flex items-center gap-1.5 op-fade transition hover:underline hover:op-100"
          >
            <GithubAvatar :login="parent.owner" :size="16" />
            <span class="truncate">{{ parent.label }}</span>
          </RouterLink>
        </template>
      </nav>

      <div class="flex flex-col gap-1.5 sm:flex-row sm:items-start lg:items-center sm:justify-between sm:gap-2">
        <div class="min-w-0 flex flex-1 items-start gap-2">
          <ActionIconButton
            v-if="commitNav?.selected"
            icon="i-ph:arrow-left"
            :label="$t('commits.back')" :tooltip="$t('commits.back')"
            class="mt-0.5 shrink-0 text-sm"
            @click="commitNav.select()"
          />
          <span v-else-if="meta.pullRequest?.state" class="mt-1 flex shrink-0">
            <PrStatusIcon :state="meta.pullRequest.state" />
          </span>
          <h1 class="min-w-0 flex-1 break-words text-base font-semibold leading-snug lg:text-lg">
            <a v-if="meta.url" :href="meta.url" target="_blank" rel="noopener" class="hover:underline">
              {{ meta.title }}
              <span v-if="meta.label" class="ml-1 text-sm font-normal op-fade lg:text-base">{{ meta.label }}</span>
              <span class="i-ph:arrow-square-out ml-1 inline-block align-middle text-[0.75em] op-mute" aria-hidden="true" />
            </a>
            <template v-else>
              {{ meta.title }}
              <span v-if="meta.label" class="ml-1 text-sm font-normal op-fade lg:text-base">{{ meta.label }}</span>
            </template>
          </h1>
        </div>

        <div class="flex shrink-0 items-center gap-1.5">
          <ActionIconButton
            v-if="store.canRefresh"
            icon="i-ph:arrows-clockwise-duotone"
            :label="$t('common.refresh')" :tooltip="$t('common.refresh')"
            class="shrink-0 text-sm" @click="store.refresh()"
          />
          <div
            v-if="aiResult"
            class="flex shrink-0 items-center gap-1.5 text-sm"
          >
            <ActionToggleGroup
              :model-value="store.analyzeMode"
              :options="analyzeOptions"
              @update:model-value="store.setAnalyzeMode($event as GroupSource)"
            />
          </div>

          <DiffReviewThreadsToggle
            v-if="reviews"
            :show-threads="reviews.showThreads"
            @update:show-threads="reviews.setShowThreads($event)"
          />
          <div class="shrink-0">
            <NavControls :document="document">
              <DiffCollapseMenu :store="store" />
              <!-- On narrow screens the tree/list toggle lives inside the file tree drawer. -->
              <div class="hidden lg:block">
                <FileListLayoutToggle />
              </div>
              <!-- The sidebar only exists at `lg` and up, so the choice is only offered there. -->
              <div class="hidden lg:block">
                <DiffGroupNavToggle />
              </div>
            </NavControls>
          </div>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span v-if="meta.author" class="flex items-center gap-1.5">
          <span class="op-fade">{{ $t('pr.by') }}</span>
          <GithubAvatar :login="meta.author.name" :avatar-url="meta.author.avatarUrl" :size="16" />
          <a v-if="authorUrl" :href="authorUrl" target="_blank" rel="noopener" class="inline-flex items-center gap-0.5 op-fade hover:underline">
            {{ meta.author.name }}
            <span class="i-ph:arrow-square-out text-[0.85em] op-mute" aria-hidden="true" />
          </a>
          <span v-else class="op-fade">{{ meta.author.name }}</span>
        </span>
        <span v-if="createdAgo || showUpdatedAt" class="flex items-center gap-1.5 op-fade">
          <span class="i-ph:clock-duotone shrink-0" aria-hidden="true" />
          <DisplayDate v-if="createdAgo && meta.createdAt" :date="meta.createdAt">
            {{ createdAgo }}
          </DisplayDate>
          <span v-if="createdAgo && showUpdatedAt" aria-hidden="true">·</span>
          <i18n-t v-if="showUpdatedAt && meta.updatedAt" keypath="pr.updatedAt" tag="span" scope="global">
            <template #time>
              <DisplayDate :date="meta.updatedAt">
                {{ updatedAgo }}
              </DisplayDate>
            </template>
          </i18n-t>
        </span>
        <span v-if="meta.base && meta.head && !isEmbedded" class="max-w-full flex flex-wrap items-center gap-1 font-mono">
          <span class="max-w-full truncate border border-base rounded bg-code px-2 py-0.5 text-xs font-mono">{{ meta.base.ref }}</span>
          ←
          <span class="max-w-full truncate border border-base rounded bg-code px-2 py-0.5 text-xs font-mono">{{ meta.head.ref }}</span>
        </span>
        <DiffCommitSelector v-if="commitNav" :nav="commitNav" />
        <DiffStats v-if="!isWide" :additions="totalAdditions" :deletions="totalDeletions" />
        <span v-if="aiResult?.sharedBy && store.analyzeMode !== 'rule-based'" class="flex items-center gap-1.5 border border-base rounded px2" :title="aiResult.model">
          <template v-if="aiResult.sharedBy === ACTIONS_BOT_LOGIN">
            {{ $t('pr.sharedAnalysis') }}
          </template>
          <template v-else>
            {{ $t('pr.sharedBy') }}
            <GithubAvatar :login="aiResult.sharedBy" :size="16" />
            {{ aiResult.sharedBy }}
          </template>
        </span>
        <span v-if="store.analysisStale && store.analyzeMode !== 'rule-based'" class="flex items-center gap-1.5 border border-base rounded px2 text-amber-700 dark:text-amber-400" :title="$t('share.staleTitle')">
          <span class="i-ph:warning-circle-duotone shrink-0" aria-hidden="true" />
          {{ $t('share.staleTitle') }}
        </span>
        <!-- On narrow screens the AI actions end this row. On wide screens they follow the groups: after the tabs, or under the sidebar list. -->
        <DiffHeaderActions v-if="!isWide" class="ml-auto" :store="store" :document="document" />
        <div v-else-if="showGroupSidebar" class="ml-auto flex items-center gap-2">
          <DiffPrMeta :store="store" :document="document" />
        </div>
      </div>
      <div v-if="isWide && !showGroupSidebar" class="flex items-center gap-2 pt-2 text-sm">
        <DiffGroupNav
          class="flex-auto"
          :groups="groups"
          :groups-visable="groupsVisable"
          :reviewed="store.reviewed"
          :has-description="hasDescription"
          :description-visible="descriptionVisible"
          @select="scrollToGroup"
          @select-description="$emit('selectDescription')"
        >
          <!-- The AI actions follow the tabs: the analysis is what splits the diff into them. -->
          <DiffHeaderActions class="self-center" :store="store" :document="document" />
          <div class="ml-auto flex items-center gap-2 self-end pt-2">
            <DiffPrMeta :store="store" :document="document" />
          </div>
        </DiffGroupNav>
      </div>
    </div>
  </header>

  <nav
    v-if="!isWide"
    ref="mobileBarEl"
    class="bg-base/95 sticky left-0 right-0 top-0 z-nav border-b border-base px-3 py-1.5 backdrop-blur-sm transition-shadow"
    :class="scrollY > 20 ? 'shadow-sm' : ''"
  >
    <div class="mxa max-w-500 w-full flex items-center gap-2 text-sm">
      <button
        type="button"
        class="flex shrink-0 items-center gap-1.5 border border-base rounded-md bg-base px-2 py-1 text-xs color-base transition-colors hover:bg-active"
        :aria-label="$t('file.openFileTree')"
        :title="$t('file.openFileTree')"
        @click="$emit('openFiles')"
      >
        <span class="i-ph:sidebar-simple-duotone text-sm" aria-hidden="true" />
        <span class="hidden sm:inline">{{ $t('file.files') }}</span>
      </button>

      <div
        ref="mobileTabsEl"
        class="scrollbar-none min-w-0 flex flex-1 items-center gap-1 overflow-x-auto"
      >
        <button
          v-if="hasDescription"
          type="button"
          data-mobile-tab="description"
          class="flex shrink-0 items-center gap-1 whitespace-nowrap border border-b-2 border-base rounded-t px-2 py-1 text-xs color-base transition-all hover:bg-active"
          :class="descriptionVisible ? 'border-b-current bg-active op-100' : 'op-fade hover:op-100'"
          :aria-current="descriptionVisible ? 'location' : undefined"
          @click="$emit('selectDescription')"
        >
          <span class="i-ph:text-align-left" aria-hidden="true" />
          <span>{{ $t('pr.description') }}</span>
        </button>
        <button
          v-for="group in groups"
          :key="group.key"
          type="button"
          :data-mobile-tab="group.key"
          class="flex shrink-0 items-center gap-1 whitespace-nowrap border border-b-2 border-base rounded-t px-2 py-1 text-xs transition-all hover:bg-active"
          :class="[
            CATEGORY_COLOR_CLASS[group.category],
            groupsVisable.includes(group.key) ? 'border-b-current bg-active op-100' : 'op-fade hover:op-100',
          ]"
          :aria-current="groupsVisable.includes(group.key) ? 'location' : undefined"
          @click="scrollToGroup(group.key)"
        >
          <GroupCategoryIcon
            :category="group.category"
            class="text-xs"
            :class="groupsVisable.includes(group.key) ? '' : 'saturate-0'"
          />
          <span class="color-base">{{ group.label }}</span>
          <span class="text-[11px] color-base op-mute">{{ countGroupFiles(group) }}</span>
          <DisplayDonut
            v-if="groupProgress(group, store.reviewed) !== 0"
            :value="groupProgress(group, store.reviewed)"
            :size="12"
            :thickness="2"
            class="color-base"
          />
        </button>
      </div>

      <DiffPrMeta class="shrink-0" compact :store="store" :document="document" />
    </div>
  </nav>
</template>
