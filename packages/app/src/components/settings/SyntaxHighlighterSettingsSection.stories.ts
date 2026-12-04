import type { Meta, StoryObj } from '@storybook/vue3-vite'
import SyntaxHighlighterSettingsSection from './SyntaxHighlighterSettingsSection.vue'

const meta: Meta<typeof SyntaxHighlighterSettingsSection> = {
  title: 'Settings/SyntaxHighlighterSettingsSection',
  component: SyntaxHighlighterSettingsSection,
}
export default meta

type Story = StoryObj<typeof SyntaxHighlighterSettingsSection>

export const Default: Story = {}
