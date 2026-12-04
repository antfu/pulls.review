import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, shallowRef } from 'vue'
import { i18n } from '../i18n'
import { createMockDiffsStore } from '../stores/mock-diffs-store'
import EmbedApp from './EmbedApp.ce.vue'
import { PANEL_OPEN_CLASS, setPanelOpenWidth, TAB_ACTIVE_CLASS, TAB_PANEL_ID, unmountTabPanel } from './githubIntegration'
import { embedStylesKey } from './styles'

const mockStore = createMockDiffsStore({})

vi.mock('../app-context', () => ({
  useAppContext: () => ({
    credentials: { githubToken: shallowRef<string>() },
    cache: {},
  }),
}))

vi.mock('./useEmbedPrStore', () => ({
  useEmbedPrStore: (pr: { value?: { owner: string, repo: string, number: string } }) => ({
    prKey: {
      get value() {
        return pr.value && `${pr.value.owner}/${pr.value.repo}#${pr.value.number}`
      },
    },
    store: shallowRef(mockStore),
    hasSharedResult: shallowRef(false),
  }),
}))

vi.mock('./userscript-update', () => ({
  USERSCRIPT_URL: 'https://pulls.review/pulls-review-github.user.js',
  useUserscriptUpdate: () => ({ updateAvailable: shallowRef(false) }),
}))

const wrappers: ReturnType<typeof mount>[] = []

beforeEach(() => {
  history.replaceState(null, '', '/antfu/pulls.review/pull/38')
  document.body.innerHTML = `
    <div id="diff-comparison-viewer-container">
      <div class="wrapper">
        <header data-component="SplitPageLayout.Header">
          <nav>
            <a id="conv-tab" aria-current="page" href="/antfu/pulls.review/pull/38">Conversation</a>
            <a id="prs-files-anchor-tab" class="TabNavLink" href="/antfu/pulls.review/pull/38/files">Files changed</a>
          </nav>
        </header>
        <div id="gh-tab-content">Conversation timeline</div>
      </div>
    </div>
  `
})

afterEach(() => {
  wrappers.splice(0).forEach(wrapper => wrapper.unmount())
  document.body.innerHTML = ''
  setPanelOpenWidth(undefined)
  unmountTabPanel()
})

function mountEmbed() {
  const host = document.createElement('div')
  document.body.append(host)
  const shadow = host.attachShadow({ mode: 'open' })
  const container = document.createElement('div')
  shadow.append(container)
  const wrapper = mount(EmbedApp, {
    attachTo: container,
    global: {
      plugins: [i18n],
      provide: {
        [embedStylesKey as symbol]: ['.embed-test { display: block; }'],
      },
      stubs: {
        EmbedPrView: {
          name: 'EmbedPrView',
          props: {
            store: Object,
            document: Object,
            windowScroll: Boolean,
          },
          template: '<div data-testid="embed-pr-view" :data-window-scroll="String(windowScroll)" />',
        },
        SettingsModal: true,
      },
    },
  })
  wrappers.push(wrapper)
  return wrapper
}

describe('embedApp tab vs drawer mode', () => {
  it('opens full tab content when clicking the inserted tab and closes when clicking a sibling tab', async () => {
    mountEmbed()
    await nextTick()

    const insertedTab = document.getElementById('diffs-toggle-tab')!
    expect(insertedTab).not.toBeNull()

    insertedTab.click()
    await nextTick()

    expect(document.body.classList.contains(TAB_ACTIVE_CLASS)).toBe(true)
    expect(document.body.classList.contains(PANEL_OPEN_CLASS)).toBe(false)
    expect(document.documentElement.style.width).toBe('')
    expect(insertedTab.getAttribute('aria-current')).toBe('page')

    const tabPanel = document.getElementById(TAB_PANEL_ID)!
    expect(tabPanel).not.toBeNull()
    const rendered = tabPanel.shadowRoot!.querySelector('[data-testid="embed-pr-view"]')
    expect(rendered).not.toBeNull()
    expect(rendered!.getAttribute('data-window-scroll')).toBe('true')

    document.getElementById('conv-tab')!.click()
    await nextTick()

    expect(document.body.classList.contains(TAB_ACTIVE_CLASS)).toBe(false)
    expect(insertedTab.hasAttribute('aria-current')).toBe(false)
    expect(document.getElementById(TAB_PANEL_ID)).toBeNull()
  })

  it('keeps the side drawer on the right-edge button and switches cleanly to full tab when clicking the inserted tab', async () => {
    const wrapper = mountEmbed()
    await nextTick()

    const edgeButton = wrapper.find('button')
    await edgeButton.trigger('click')
    await nextTick()

    expect(document.body.classList.contains(PANEL_OPEN_CLASS)).toBe(true)
    expect(document.body.classList.contains(TAB_ACTIVE_CLASS)).toBe(false)
    expect(wrapper.find('[data-testid="embed-pr-view"]').attributes('data-window-scroll')).toBe('false')

    document.getElementById('diffs-toggle-tab')!.click()
    await nextTick()

    expect(document.body.classList.contains(PANEL_OPEN_CLASS)).toBe(false)
    expect(document.body.classList.contains(TAB_ACTIVE_CLASS)).toBe(true)
    expect(document.getElementById(TAB_PANEL_ID)).not.toBeNull()
  })

  it('exits tab mode when navigating to another PR tab URL', async () => {
    mountEmbed()
    await nextTick()

    document.getElementById('diffs-toggle-tab')!.click()
    await nextTick()
    expect(document.body.classList.contains(TAB_ACTIVE_CLASS)).toBe(true)

    history.pushState(null, '', '/antfu/pulls.review/pull/38/commits')
    document.body.append(document.createElement('div'))
    await new Promise(resolve => setTimeout(resolve, 0))
    await nextTick()

    expect(document.body.classList.contains(TAB_ACTIVE_CLASS)).toBe(false)
    expect(document.getElementById(TAB_PANEL_ID)).toBeNull()
  })
})
