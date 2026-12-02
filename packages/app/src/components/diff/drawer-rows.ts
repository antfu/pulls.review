import type { FileChange } from '@pulls.review/core/types'
import type { FileListLayout } from '../../state/file-list'
import type { ResolvedGroupWithChildren, ResolvedNote } from './group-utils'
import { fileRows } from './file-rows'

export type DrawerRow
  = | {
    key: 'description'
    type: 'description'
  }
  | {
    key: string
    type: 'group'
    group: ResolvedGroupWithChildren
    depth: 0 | 1
    parentKey?: string
    collapsed: boolean
    hasContent: boolean
  }
  | {
    key: string
    type: 'folder'
    groupKey: string
    depth: number
    name: string
    files: FileChange[]
  }
  | {
    key: string
    type: 'file'
    groupKey: string
    parentKey?: string
    depth: number
    name: string
    file: FileChange
    notes?: ResolvedNote[]
  }
  | {
    key: string
    type: 'missing'
    groupKey: string
    depth: number
    name: string
  }

function appendGroupFiles(
  rows: DrawerRow[],
  group: ResolvedGroupWithChildren,
  layout: FileListLayout,
  baseDepth: number,
  parentKey?: string,
) {
  for (const row of fileRows(group.files, group.missing, layout)) {
    if (row.type === 'folder') {
      rows.push({
        key: `${group.key}:${row.key}`,
        type: 'folder',
        groupKey: group.key,
        depth: baseDepth + row.depth,
        name: row.name,
        files: row.files!,
      })
    }
    else if (row.type === 'file' && row.file) {
      rows.push({
        key: `${group.key}:${row.key}`,
        type: 'file',
        groupKey: group.key,
        parentKey,
        depth: baseDepth + row.depth,
        name: row.name,
        file: row.file,
        notes: group.notes.get(row.file.sha),
      })
    }
    else if (row.type === 'missing') {
      rows.push({
        key: `${group.key}:${row.key}`,
        type: 'missing',
        groupKey: group.key,
        depth: baseDepth + row.depth,
        name: row.name,
      })
    }
  }
}

/**
 * Flattens all groups, subgroups, and their file trees into one virtualizable list
 * for the narrow-screen file tree drawer.
 */
export function buildDrawerRows(
  groups: ResolvedGroupWithChildren[],
  layout: FileListLayout,
  collapsedGroups: ReadonlySet<string>,
  hasDescription: boolean,
): DrawerRow[] {
  const rows: DrawerRow[] = []

  if (hasDescription)
    rows.push({ key: 'description', type: 'description' })

  for (const group of groups) {
    const collapsed = collapsedGroups.has(group.key)
    const hasContent = group.files.length > 0 || group.missing.length > 0 || group.children.length > 0
    rows.push({
      key: `group:${group.key}`,
      type: 'group',
      group,
      depth: 0,
      collapsed,
      hasContent,
    })

    if (collapsed)
      continue

    appendGroupFiles(rows, group, layout, 0)

    for (const child of group.children) {
      const childAsGroup: ResolvedGroupWithChildren = { ...child, children: [] }
      const childCollapsed = collapsedGroups.has(child.key)
      const childHasContent = child.files.length > 0 || child.missing.length > 0
      rows.push({
        key: `group:${child.key}`,
        type: 'group',
        group: childAsGroup,
        depth: 1,
        parentKey: group.key,
        collapsed: childCollapsed,
        hasContent: childHasContent,
      })

      if (!childCollapsed)
        appendGroupFiles(rows, childAsGroup, layout, 1, group.key)
    }
  }

  return rows
}
