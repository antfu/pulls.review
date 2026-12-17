import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { mockCheck } from '../../../test/fixtures/mock-merge'
import MergeCheckRow from './MergeCheckRow.vue'

const meta: Meta<typeof MergeCheckRow> = {
  title: 'Diff/MergeCheckRow',
  component: MergeCheckRow,
  args: {
    check: mockCheck('test', 'failure', { required: true }),
    loadSteps: async () => [
      { number: 1, name: 'Set up job', state: 'success' },
      { number: 4, name: 'Run pnpm test', state: 'failure' },
    ],
  },
  render: args => ({
    components: { MergeCheckRow },
    setup: () => ({ args }),
    template: '<ul class="w-120"><MergeCheckRow v-bind="args" /></ul>',
  }),
}
export default meta

type Story = StoryObj<typeof MergeCheckRow>

export const FailedWithSteps: Story = {}

export const Running: Story = {
  args: { check: mockCheck('e2e', 'pending') },
}

export const CommitStatus: Story = {
  args: { check: { id: 'SC_deploy', name: 'Deploy preview', state: 'success', required: false, url: 'https://example.com/preview', description: 'Deployed', hasSteps: false } },
}
