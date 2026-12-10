import type { DiffsPayload, GroupedResult } from '@pulls.review/core/types'
import { describe, expect, it } from 'vitest'
import nestedGroups from '../../../test/fixtures/synthetic/nested-groups.json'
import partiallyReviewed from '../../../test/fixtures/synthetic/partially-reviewed.json'
import staleAnalysis from '../../../test/fixtures/synthetic/stale-analysis.json'
import { createMockDiffsStore } from '../../stores/mock-diffs-store'
import { buildDrawerRows } from './drawer-rows'

describe('buildDrawerRows', () => {
  it('flattens description, groups, folders, and files in tree layout', () => {
    const store = createMockDiffsStore({
      diff: partiallyReviewed.diff as DiffsPayload,
      grouped: partiallyReviewed.grouped as GroupedResult,
    })

    const rows = buildDrawerRows(store.groups, 'tree', new Set(), true)
    expect(rows[0]).toEqual({ key: 'description', type: 'description' })
    expect(rows.some(row => row.type === 'group')).toBe(true)
    expect(rows.some(row => row.type === 'folder')).toBe(true)
    expect(rows.filter(row => row.type === 'file')).toHaveLength(partiallyReviewed.diff.files.length)
  })

  it('omits folder rows in list layout', () => {
    const store = createMockDiffsStore({
      diff: partiallyReviewed.diff as DiffsPayload,
      grouped: partiallyReviewed.grouped as GroupedResult,
    })

    const rows = buildDrawerRows(store.groups, 'list', new Set(), false)
    expect(rows.some(row => row.type === 'description')).toBe(false)
    expect(rows.some(row => row.type === 'folder')).toBe(false)
    expect(rows.filter(row => row.type === 'file')).toHaveLength(partiallyReviewed.diff.files.length)
  })

  it('hides child groups and files when a group is collapsed', () => {
    const store = createMockDiffsStore({
      diff: nestedGroups.diff as DiffsPayload,
      grouped: nestedGroups.grouped as GroupedResult,
    })

    const firstGroup = store.groups[0]!
    const expanded = buildDrawerRows(store.groups, 'tree', new Set(), false)
    const collapsed = buildDrawerRows(store.groups, 'tree', new Set([firstGroup.key]), false)

    expect(expanded.filter(row => row.type === 'group' && row.depth === 1).length).toBeGreaterThan(0)
    expect(collapsed.filter(row => row.type === 'group' && row.parentKey === firstGroup.key)).toHaveLength(0)
    expect(collapsed.filter(row => row.type === 'file' && (row.groupKey === firstGroup.key || row.parentKey === firstGroup.key))).toHaveLength(0)
  })

  it('includes missing file rows for stale analysis', () => {
    const store = createMockDiffsStore({
      diff: staleAnalysis.diff as DiffsPayload,
      grouped: staleAnalysis.grouped as GroupedResult,
    })

    const rows = buildDrawerRows(store.groups, 'tree', new Set(), false)
    expect(rows.some(row => row.type === 'missing')).toBe(true)
  })
})
