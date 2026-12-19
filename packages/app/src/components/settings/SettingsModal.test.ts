import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { settingsCredentials } from '../../app-context'
import { i18n } from '../../i18n'
import { hasCliGithubTokenKey } from '../../local/local-rpc-key'
import { createRpcCredentials } from '../../local/rpc-backends'
import { settings } from '../../state/settings'
import { settingsModalTab } from '../../state/settingsModal'
import SettingsModal from './SettingsModal.vue'

describe('github settings', () => {
  let wrapper: ReturnType<typeof mount> | undefined

  beforeEach(() => {
    settings.value = { ...settings.value, githubToken: '', locale: 'en' }
    settingsModalTab.value = 'github'
  })

  afterEach(() => {
    wrapper?.unmount()
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  function openSettings(hasCliGithubToken?: () => Promise<boolean>) {
    wrapper = mount(SettingsModal, {
      props: { open: true },
      global: {
        provide: hasCliGithubToken ? { [hasCliGithubTokenKey as symbol]: hasCliGithubToken } : {},
        plugins: [i18n],
        stubs: { teleport: true },
      },
    })
    return wrapper
  }

  it('shows the CLI credential as configured without asking for a browser token', async () => {
    const cliToken = 'test-cli-token'
    const call = vi.fn().mockResolvedValue(cliToken)
    const credentials = createRpcCredentials({ call }, settingsCredentials)
    await expect(credentials.githubToken()).resolves.toBe(cliToken)
    const modal = openSettings(credentials.hasCliGithubToken)

    await vi.waitFor(() => expect(modal.text()).toContain('Using the GitHub token provided by the local CLI.'))

    expect(modal.find('input[type="password"]').exists()).toBe(false)
    expect(modal.get('[role="tab"][aria-selected="true"]').find('[title="Not set up yet"]').exists()).toBe(false)
    expect(settings.value.githubToken).toBe('')
    expect(modal.text()).not.toContain(cliToken)
    expect(call).toHaveBeenCalledTimes(1)
  })

  it('offers a browser token while signed out and uses gh after signing in', async () => {
    const call = vi.fn().mockResolvedValue(undefined)
    const credentials = createRpcCredentials({ call }, settingsCredentials)
    const modal = openSettings(credentials.hasCliGithubToken)

    await vi.waitFor(() => expect(modal.find('input[type="password"]').exists()).toBe(true))
    expect(modal.get('[role="tab"][aria-selected="true"]').find('[title="Not set up yet"]').exists()).toBe(true)

    call.mockResolvedValue('test-cli-token')
    await expect(credentials.githubToken()).resolves.toBe('test-cli-token')
  })

  it('picks up a gh login when Settings reopens after an anonymous request', async () => {
    const call = vi.fn().mockResolvedValue(undefined)
    const credentials = createRpcCredentials({ call }, settingsCredentials)
    const modal = openSettings(credentials.hasCliGithubToken)
    await modal.setProps({ open: false })
    await expect(credentials.githubToken()).resolves.toBeUndefined()

    call.mockResolvedValue('test-cli-token')
    await modal.setProps({ open: true })
    await vi.waitFor(() => expect(modal.text()).toContain('Using the GitHub token provided by the local CLI.'))
    await expect(credentials.githubToken()).resolves.toBe('test-cli-token')
  })

  it('ignores an older CLI status result after reopening settings', async () => {
    const first = Promise.withResolvers<boolean>()
    const second = Promise.withResolvers<boolean>()
    const readCliStatus = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const modal = openSettings(readCliStatus)

    await modal.setProps({ open: false })
    await modal.setProps({ open: true })
    second.resolve(true)
    await vi.waitFor(() => expect(modal.text()).toContain('Using the GitHub token provided by the local CLI.'))
    first.resolve(false)
    await flushPromises()

    expect(modal.find('input[type="password"]').exists()).toBe(false)
  })

  it('still offers a browser token on the website', () => {
    const modal = openSettings()

    expect(modal.find('input[type="password"]').exists()).toBe(true)
  })

  it('keeps a saved browser token editable while using the CLI credential', async () => {
    settings.value = { ...settings.value, githubToken: 'test-browser-token' }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      login: 'browser-user',
      avatar_url: 'https://example.com/avatar.png',
      name: null,
    })))
    const modal = openSettings(async () => true)

    await vi.waitFor(() => expect(modal.text()).toContain('Using the GitHub token provided by the local CLI.'))
    await vi.waitFor(() => expect(modal.text()).toContain('browser-user'))
    await modal.get('button[aria-label="Change token"]').trigger('click')

    expect(modal.find('input[type="password"]').exists()).toBe(true)
  })
})
