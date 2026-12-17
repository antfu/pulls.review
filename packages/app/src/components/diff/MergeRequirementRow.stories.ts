import type { Meta, StoryObj } from '@storybook/vue3-vite'
import MergeRequirementRow from './MergeRequirementRow.vue'

const meta: Meta<typeof MergeRequirementRow> = {
  title: 'Diff/MergeRequirementRow',
  component: MergeRequirementRow,
  args: {
    tone: 'failure',
    title: '2 failing checks',
    detail: '18 passed · 3 skipped',
  },
}
export default meta

type Story = StoryObj<typeof MergeRequirementRow>

export const Failing: Story = {}

export const Pending: Story = {
  args: { tone: 'pending', title: 'An approving review is required', detail: undefined },
}

export const Passing: Story = {
  args: { tone: 'success', title: 'No conflicts with the base branch', detail: undefined },
}
