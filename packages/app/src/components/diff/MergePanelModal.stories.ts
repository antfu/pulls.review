import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { mockBlockedStatus, mockMergedStatus, mockMergeStatus, mockPendingStatus } from '../../../test/fixtures/mock-merge'
import { createMockMergeStore } from '../../stores/mock-diffs-store'
import MergePanelModal from './MergePanelModal.vue'

const steps = [
  { number: 1, name: 'Set up job', state: 'success' as const },
  { number: 4, name: 'Run pnpm test', state: 'failure' as const },
]

const meta: Meta<typeof MergePanelModal> = {
  title: 'Diff/MergePanelModal',
  component: MergePanelModal,
  args: {
    open: true,
    merge: createMockMergeStore({ status: mockMergeStatus(), steps }),
  },
}
export default meta

type Story = StoryObj<typeof MergePanelModal>

export const ReadyToMerge: Story = {}

export const Blocked: Story = {
  args: { merge: createMockMergeStore({ status: mockBlockedStatus, steps }) },
}

export const ChecksRunningWithAutoMerge: Story = {
  args: { merge: createMockMergeStore({ status: mockPendingStatus }) },
}

export const AutoMergeEnabled: Story = {
  args: { merge: createMockMergeStore({ status: { ...mockPendingStatus, autoMerge: { method: 'squash', enabledBy: 'octocat' } } }) },
}

export const AdminCanBypass: Story = {
  args: {
    merge: createMockMergeStore({
      status: { ...mockBlockedStatus, viewer: { ...mockBlockedStatus.viewer, canMergeAsAdmin: true } },
    }),
  },
}

export const Draft: Story = {
  args: { merge: createMockMergeStore({ status: mockMergeStatus({ draft: true, ready: false, blockers: ['draft'] }) }) },
}

export const ReadOnlyViewer: Story = {
  args: {
    merge: createMockMergeStore({
      status: mockMergeStatus({ viewer: { ...mockMergeStatus().viewer, canMerge: false, canUpdate: false } }),
    }),
  },
}

export const ActionFailed: Story = {
  args: {
    merge: createMockMergeStore({
      status: mockMergeStatus(),
      error: new Error('Resource not accessible by personal access token (needs "Contents: Read and write")'),
    }),
  },
}

export const Merged: Story = {
  args: { merge: createMockMergeStore({ status: mockMergedStatus }) },
}
