import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { mockBlockedStatus, mockMergedStatus, mockMergeStatus, mockPendingStatus } from '../../../test/fixtures/mock-merge'
import { createMockMergeStore } from '../../stores/mock-diffs-store'
import DiffMergeButton from './DiffMergeButton.vue'

const meta: Meta<typeof DiffMergeButton> = {
  title: 'Diff/DiffMergeButton',
  component: DiffMergeButton,
  args: {
    merge: createMockMergeStore({ status: mockMergeStatus() }),
  },
}
export default meta

type Story = StoryObj<typeof DiffMergeButton>

export const Ready: Story = {}

export const Failing: Story = {
  args: { merge: createMockMergeStore({ status: mockBlockedStatus }) },
}

export const ChecksRunning: Story = {
  args: { merge: createMockMergeStore({ status: mockPendingStatus }) },
}

export const AutoMerge: Story = {
  args: { merge: createMockMergeStore({ status: { ...mockPendingStatus, autoMerge: { method: 'squash', enabledBy: 'octocat' } } }) },
}

export const Merged: Story = {
  args: { merge: createMockMergeStore({ status: mockMergedStatus }) },
}

export const Compact: Story = {
  args: { compact: true },
}
