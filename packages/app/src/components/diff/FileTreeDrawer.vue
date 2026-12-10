<script setup lang="ts">
import type { FileChange } from '@pulls.review/core/types'
import type { DiffsStore } from '../../stores/types'
import type { DrawerRow } from './drawer-rows'
import type { ResolvedGroupWithChildren } from './group-utils'
import ActionIconButton from '@antfu/design/components/Action/ActionIconButton.vue'
import DisplayDonut from '@antfu/design/components/Display/DisplayDonut.vue'
import DisplayFileIcon from '@antfu/design/components/Display/DisplayFileIcon.vue'
import DisplayFilePath from '@antfu/design/components/Display/DisplayFilePath.vue'
import { fileReviewKey } from '@pulls.review/core/types'
import { useVirtualizer } from '@tanstack/vue-virtual'
import { computed, inject, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'
import { isDark as defaultIsDark, isDarkKey } from '../../state/dark'
import { fileListLayout } from '../../state/file-list'
import CriticalMark from './CriticalMark.vue'
import DiffStats from './DiffStats.vue'
import { buildDrawerRows } from './drawer-rows'
import FileListLayoutToggle from './FileListLayoutToggle.vue'
import FileStatus from './FileStatus.vue'
import { countGroupFiles, fileIsCritical, groupIsCritical, groupProgress } from './group-utils'
import GroupCategoryIcon from './GroupCategoryIcon.vue'
import { reviewStatus } from './review-status'
import ReviewCheckbox from './ReviewCheckbox.vue'
import { isTestFile } from './test-files'
import TestMark from './TestMark.vue'

const props = defineProps<{
  open: boolean
  store: DiffsStore
  groups: ResolvedGroupWithChildren[]
  groupsVisable: string[]
  filesVisible: string[]
  hasDescription?: boolean
  descriptionVisible?: boolean
  document?: Document | ShadowRoot
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  'selectGroup': [key: string]
  'selectFile': [sha: string, groupKey: string, parentKey?: string]
  'selectDescription': []
}>()

const isDark = inject(isDarkKey, defaultIsDark)
// Keep the drawer inside the embed panel's transformed stacking context; on the main site
// teleport to `body` so it clears any ancestor stacking context.
const isShadow = computed(() => props.document instanceof ShadowRoot)

const files = computed(() => props.store.diff?.files ?? [])
const totalFiles = computed(() => files.value.length)
const reviewedCount = computed(() => files.value.filter(file => props.store.reviewed.has(fileReviewKey(file))).length)
const overallProgress = computed(() => totalFiles.value === 0 ? 1 : reviewedCount.value / totalFiles.value)

const collapsedGroups = ref(new Set<string>())
function toggleGroup(key: string) {
  const next = new Set(collapsedGroups.value)
  if (next.has(key))
    next.delete(key)
  else
    next.add(key)
  collapsedGroups.value = next
}

const rows = computed(() => buildDrawerRows(
  props.groups,
  fileListLayout.value,
  collapsedGroups.value,
  !!props.hasDescription,
))

const scrollElRef = useTemplateRef<HTMLDivElement>('scrollEl')
const virtualizer = useVirtualizer(computed(() => {
  // Read `scrollElRef.value` synchronously so Vue re-runs this computed when the
  // drawer's `<aside v-if="open">` mounts and attaches the scroll container.
  const scrollElement = scrollElRef.value
  return {
    count: rows.value.length,
    getScrollElement: () => scrollElement,
    estimateSize: index => rows.value[index]?.type === 'group' ? 36 : 30,
    initialRect: { width: 336, height: 700 },
    overscan: 15,
  }
}))

function folderStatus(folderFiles: FileChange[]): 'reviewed' | 'partial' | 'unreviewed' {
  const count = folderFiles.filter(file => props.store.reviewed.has(fileReviewKey(file))).length
  if (count === 0)
    return 'unreviewed'
  return count === folderFiles.length ? 'reviewed' : 'partial'
}

function fileRowClass(file: FileChange): string {
  if (props.filesVisible.includes(fileReviewKey(file)))
    return 'bg-active'
  return isTestFile(file.path) ? 'bg-green:8' : ''
}

function close() {
  emit('update:open', false)
}

function onSelectDescription() {
  close()
  emit('selectDescription')
}

function onSelectGroup(key: string) {
  close()
  emit('selectGroup', key)
}

function onSelectFile(row: Extract<DrawerRow, { type: 'file' }>) {
  close()
  emit('selectFile', fileReviewKey(row.file), row.groupKey, row.parentKey)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape')
    close()
}

let previousBodyOverflow: string | undefined
function lockBodyScroll() {
  if (isShadow.value || typeof document === 'undefined')
    return
  previousBodyOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
}

function unlockBodyScroll() {
  if (previousBodyOverflow === undefined || typeof document === 'undefined')
    return
  document.body.style.overflow = previousBodyOverflow
  previousBodyOverflow = undefined
}

function scrollToActiveRow() {
  const activeFileIndex = rows.value.findIndex(
    row => row.type === 'file' && props.filesVisible.includes(fileReviewKey(row.file)),
  )
  const targetIndex = activeFileIndex >= 0
    ? activeFileIndex
    : rows.value.findIndex(row => row.type === 'group' && props.groupsVisable.includes(row.group.key))
  if (targetIndex >= 0)
    virtualizer.value.scrollToIndex(targetIndex, { align: 'center' })
}

watch(() => props.open, (isOpen) => {
  if (isOpen) {
    document.addEventListener('keydown', onKeydown)
    lockBodyScroll()
    nextTick(() => scrollToActiveRow())
  }
  else {
    document.removeEventListener('keydown', onKeydown)
    unlockBodyScroll()
  }
}, { immediate: true })

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  unlockBodyScroll()
})
</script>

<template>
  <Teleport to="body" :disabled="isShadow">
    <div class="contents" :class="{ dark: isDark }">
      <Transition
        enter-active-class="transition-opacity duration-200 ease-out"
        enter-from-class="opacity-0"
        leave-active-class="transition-opacity duration-150 ease-in"
        leave-to-class="opacity-0"
      >
        <div
          v-if="open"
          class="fixed inset-0 z-drawer-backdrop bg-[#ddd]/40 backdrop-blur-sm dark:bg-black/40"
          aria-hidden="true"
          @click="close"
        />
      </Transition>

      <Transition
        enter-active-class="transition-transform duration-200 ease-out"
        enter-from-class="-translate-x-full"
        leave-active-class="transition-transform duration-150 ease-in"
        leave-to-class="-translate-x-full"
      >
        <aside
          v-if="open"
          role="dialog"
          aria-modal="true"
          :aria-label="$t('file.files')"
          class="fixed inset-y-0 left-0 z-drawer-content max-w-[85vw] w-84 flex flex-col border-r border-base bg-base color-base shadow-xl outline-none"
        >
          <header class="flex shrink-0 items-center justify-between gap-2 border-b border-base px-3 py-2">
            <div class="min-w-0 flex items-center gap-2">
              <span class="i-ph:tree-view-duotone shrink-0 text-base op-fade" aria-hidden="true" />
              <h2 class="truncate text-sm font-semibold">
                {{ $t('file.files') }}
              </h2>
              <span
                class="flex shrink-0 items-center gap-1.5 text-xs op-fade"
                :title="$t('group.filesReviewed', { reviewed: reviewedCount, total: totalFiles })"
              >
                <DisplayDonut :value="overallProgress" :size="14" :thickness="2.5" />
                <span class="font-mono">{{ reviewedCount }}/{{ totalFiles }}</span>
              </span>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <FileListLayoutToggle />
              <ActionIconButton
                icon="i-ph:x"
                :label="$t('common.close')"
                @click="close"
              />
            </div>
          </header>

          <div ref="scrollEl" class="min-h-0 flex-1 overflow-auto p-2">
            <div :style="{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }">
              <div
                v-for="entry in virtualizer.getVirtualItems().map(item => ({ item, row: rows[item.index]! }))"
                :key="entry.row.key"
                class="flex items-center"
                :style="{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: `${entry.item.size}px`,
                  transform: `translateY(${entry.item.start}px)`,
                }"
              >
                <button
                  v-if="entry.row.type === 'description'"
                  type="button"
                  class="w-full flex items-center gap-2 rounded px-2 py-1 text-left text-sm color-base transition-colors"
                  :class="descriptionVisible ? 'bg-active op-100' : 'op-fade hover:bg-hover hover:op-100'"
                  @click="onSelectDescription"
                >
                  <span class="i-ph:text-align-left shrink-0" aria-hidden="true" />
                  <span class="truncate">{{ $t('pr.description') }}</span>
                </button>

                <div
                  v-else-if="entry.row.type === 'group'"
                  class="w-full flex items-center gap-1 rounded pr-1.5 text-sm transition-colors"
                  :class="[
                    groupsVisable.includes(entry.row.group.key) ? 'bg-active' : 'hover:bg-hover',
                    entry.row.depth ? 'pl-4' : 'pl-0.5',
                  ]"
                >
                  <ActionIconButton
                    v-if="entry.row.hasContent"
                    compact
                    class="shrink-0 text-xs op-mute hover:op-100"
                    :icon="entry.row.collapsed ? 'i-ph:caret-right' : 'i-ph:caret-down'"
                    :aria-expanded="!entry.row.collapsed"
                    :label="$t('group.toggle')"
                    @click.stop="toggleGroup(entry.row.group.key)"
                  />
                  <span v-else class="w-5 shrink-0" aria-hidden="true" />
                  <button
                    type="button"
                    class="min-w-0 flex flex-1 items-center gap-1.5 py-1 text-left font-medium"
                    @click="onSelectGroup(entry.row.group.key)"
                  >
                    <GroupCategoryIcon :category="entry.row.group.category" class="shrink-0 text-sm" />
                    <span class="truncate" :title="entry.row.group.label">{{ entry.row.group.label }}</span>
                    <CriticalMark v-if="groupIsCritical(entry.row.group)" class="shrink-0 text-sm" />
                    <span class="shrink-0 text-xs font-normal op-mute">{{ countGroupFiles(entry.row.group) }}</span>
                  </button>
                  <DisplayDonut
                    v-if="groupProgress(entry.row.group, store.reviewed) !== 0"
                    :value="groupProgress(entry.row.group, store.reviewed)"
                    :size="14"
                    :thickness="2"
                    class="shrink-0"
                  />
                </div>

                <div
                  v-else-if="entry.row.type === 'folder'"
                  class="w-full flex items-center gap-1.5 rounded pr-1.5 text-sm"
                  :style="{ paddingLeft: `${0.75 + entry.row.depth * 0.75}rem` }"
                >
                  <ReviewCheckbox
                    :status="folderStatus(entry.row.files)"
                    :aria-label="$t('file.markFolderReviewed', { name: entry.row.name })"
                    @update="store.setReviewed(entry.row.files.map(fileReviewKey), $event)"
                  />
                  <DisplayFileIcon directory :path="entry.row.name" class="shrink-0 op-fade" />
                  <span class="truncate op-fade">{{ entry.row.name }}</span>
                </div>

                <div
                  v-else-if="entry.row.type === 'file'"
                  class="w-full flex items-center gap-1.5 rounded pr-1.5 text-sm transition-colors hover:bg-hover"
                  :class="fileRowClass(entry.row.file)"
                  :style="{ paddingLeft: `${0.75 + entry.row.depth * 0.75}rem` }"
                >
                  <ReviewCheckbox
                    :status="reviewStatus(store, entry.row.file)"
                    :aria-label="$t('file.markReviewed')"
                    @update="store.setReviewed([fileReviewKey(entry.row.file)], $event)"
                  />
                  <button
                    type="button"
                    class="min-w-0 flex flex-1 items-center gap-1.5 py-0.5 text-left"
                    :title="reviewStatus(store, entry.row.file) === 'changed' ? $t('file.changedSinceReviewed') : entry.row.file.path"
                    @click="onSelectFile(entry.row)"
                  >
                    <DisplayFilePath :path="entry.row.name" :dim="fileListLayout === 'list'" class="min-w-0 flex-1" />
                    <TestMark v-if="isTestFile(entry.row.file.path)" class="shrink-0 text-sm" />
                    <CriticalMark v-if="fileIsCritical(entry.row.notes)" class="shrink-0 text-sm" />
                    <DiffStats :additions="entry.row.file.additions" :deletions="entry.row.file.deletions" class="shrink-0" />
                    <FileStatus :status="entry.row.file.status" class="shrink-0" />
                  </button>
                </div>

                <div
                  v-else-if="entry.row.type === 'missing'"
                  class="w-full flex items-center gap-1.5 rounded pr-1.5 text-sm op-50"
                  :style="{ paddingLeft: `${0.75 + entry.row.depth * 0.75}rem` }"
                  :title="$t('file.noLongerInDiff')"
                >
                  <span class="w-4 shrink-0" aria-hidden="true" />
                  <DisplayFilePath :path="entry.row.name" :dim="fileListLayout === 'list'" class="min-w-0 flex-1 line-through" />
                  <span class="shrink-0 text-xs">{{ $t('file.removed') }}</span>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </Transition>
    </div>
  </Teleport>
</template>
