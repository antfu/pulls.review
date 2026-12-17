import { describe, expect, it } from 'vitest'
import { mockBlockedStatus, mockCheck, mockMergedStatus, mockMergeStatus, mockPendingStatus } from '../../../test/fixtures/mock-merge'
import { countChecks, isSettling, mergeRequirements, mergeSummary } from './merge-summary'

describe('mergeSummary', () => {
  it('names the state the header badge shows', () => {
    expect(mergeSummary(mockMergeStatus())).toBe('ready')
    expect(mergeSummary(mockBlockedStatus)).toBe('failing')
    expect(mergeSummary(mockPendingStatus)).toBe('pending')
    expect(mergeSummary(mockMergedStatus)).toBe('merged')
    expect(mergeSummary(mockMergeStatus({ state: 'closed', ready: false }))).toBe('closed')
    expect(mergeSummary(mockMergeStatus({ ready: false, blockers: ['review_required'] }))).toBe('notReady')
  })

  it('shows auto-merge over the blockers it waits on', () => {
    expect(mergeSummary({ ...mockPendingStatus, autoMerge: { method: 'squash' } })).toBe('autoMerge')
  })
})

describe('countChecks', () => {
  it('counts only states that occur', () => {
    expect(countChecks(mockBlockedStatus)).toEqual({ failure: 1, pending: 1, success: 2 })
  })
})

describe('isSettling', () => {
  it('polls while checks run or mergeability is unknown, and never after a merge', () => {
    expect(isSettling(mockPendingStatus)).toBe(true)
    expect(isSettling(mockMergeStatus({ ready: false, blockers: ['unknown'] }))).toBe(true)
    expect(isSettling(mockMergeStatus())).toBe(false)
    expect(isSettling({ ...mockMergedStatus, checks: [mockCheck('late', 'pending')] })).toBe(false)
  })
})

describe('mergeRequirements', () => {
  it('lists review, checks and branch rows the way GitHub does', () => {
    expect(mergeRequirements(mockBlockedStatus)).toEqual([
      { key: 'review', tone: 'pending', blocker: 'review_required' },
      { key: 'checks', tone: 'failure' },
      { key: 'branch', tone: 'pending', blocker: 'behind' },
    ])
  })

  it('shows a clean branch and passing checks as success', () => {
    expect(mergeRequirements(mockMergeStatus())).toEqual([
      { key: 'checks', tone: 'success' },
      { key: 'branch', tone: 'success' },
    ])
  })

  it('puts the draft first and drops the checks row when there are none', () => {
    expect(mergeRequirements(mockMergeStatus({ checks: [], ready: false, blockers: ['draft', 'conflicts'] }))).toEqual([
      { key: 'draft', tone: 'neutral', blocker: 'draft' },
      { key: 'branch', tone: 'failure', blocker: 'conflicts' },
    ])
  })
})
