import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  hijackReviewLinks,
  keepToggleTab,
  mountTabPanel,
  PANEL_OPEN_CLASS,
  parseReviewLink,
  setPanelOpenWidth,
  syncToggleTab,
  TAB_ACTIVE_CLASS,
  TAB_PANEL_ID,
  unmountTabPanel,
  watchLocation,
} from './githubIntegration'

const pr = { owner: 'antfu', repo: 'pulls.review', number: '38' }

afterEach(() => {
  document.body.innerHTML = ''
  setPanelOpenWidth(undefined)
  unmountTabPanel()
})

function renderTabBar() {
  document.body.innerHTML = `<nav><a aria-current="page" class="TabNavLink selected__abc" href="/antfu/pulls.review/pull/38">Conversation</a><a class="TabNavLink" href="/antfu/pulls.review/pull/38/files" id="prs-files-anchor-tab">Files changed</a></nav>`
}

describe('toggle tab', () => {
  it('inserts a button with the icon before "Files changed" and updates it in place', () => {
    renderTabBar()
    const onToggle = vi.fn()

    syncToggleTab({ label: 'Review Changes', hasSharedResult: false, sharedResultTitle: 'AI analysis available' }, onToggle)
    const button = document.getElementById('diffs-toggle-tab')!
    const dot = button.querySelector<HTMLElement>('.pulls-review-tab-dot')!

    expect(button.nextElementSibling?.id).toBe('prs-files-anchor-tab')
    expect(button.className).toBe('TabNavLink')
    expect(button.querySelector('svg')).not.toBeNull()
    expect(button.textContent).toBe('Review Changes')
    expect(dot.hidden).toBe(true)

    syncToggleTab({ label: 'Änderungen reviewen', hasSharedResult: true, sharedResultTitle: 'KI-Analyse verfügbar' }, onToggle)

    expect(document.querySelectorAll('#diffs-toggle-tab')).toHaveLength(1)
    expect(button.textContent).toBe('Änderungen reviewen')
    expect(dot.hidden).toBe(false)
    expect(dot.title).toBe('KI-Analyse verfügbar')

    button.click()
    expect(onToggle).toHaveBeenCalledOnce()
  })

  it('does nothing without a "Files changed" tab', () => {
    syncToggleTab({ label: 'Review Changes', hasSharedResult: false, sharedResultTitle: '' }, vi.fn())
    expect(document.getElementById('diffs-toggle-tab')).toBeNull()
  })

  it('strips selected classes from "Files changed", reflects active state, and deactivates on sibling tab clicks', () => {
    document.body.innerHTML = `
      <nav>
        <a id="conv-tab" href="/antfu/pulls.review/pull/38"><span>Conversation</span></a>
        <a class="TabNavLink selected__NLIm71 selected" href="/antfu/pulls.review/pull/38/files" id="prs-files-anchor-tab">Files changed</a>
      </nav>
    `
    const onSelect = vi.fn()
    const onDeactivate = vi.fn()

    syncToggleTab({ label: 'Review Changes', active: true, hasSharedResult: false, sharedResultTitle: '' }, onSelect, onDeactivate)
    const button = document.getElementById('diffs-toggle-tab')!

    expect(button.className).toBe('TabNavLink')
    expect(button.getAttribute('aria-current')).toBe('page')

    // Clicking our own tab selects it, without firing deactivate.
    button.click()
    expect(onSelect).toHaveBeenCalledOnce()
    expect(onDeactivate).not.toHaveBeenCalled()

    // Opening a sibling tab in a new browser tab (Cmd/Ctrl-click) keeps our tab active.
    const convSpan = document.querySelector('#conv-tab span')!
    convSpan.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0, metaKey: true }))
    expect(onDeactivate).not.toHaveBeenCalled()

    // Normal click on a sibling tab deactivates our tab.
    convSpan.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }))
    expect(onDeactivate).toHaveBeenCalledOnce()

    syncToggleTab({ label: 'Review Changes', active: false, hasSharedResult: false, sharedResultTitle: '' }, onSelect, onDeactivate)
    expect(button.hasAttribute('aria-current')).toBe(false)
  })
})

describe('tab panel mount', () => {
  it('mounts inline inside GitHub SplitPageLayout and cleans up on unmount', () => {
    document.body.innerHTML = `
      <div id="diff-comparison-viewer-container">
        <div class="wrapper">
          <header data-component="SplitPageLayout.Header">
            <nav><a id="prs-files-anchor-tab" href="/antfu/pulls.review/pull/38/files">Files changed</a></nav>
          </header>
          <div id="gh-tab-content">Conversation timeline</div>
        </div>
      </div>
    `
    const mount = mountTabPanel(['.test { color: red; }'])!
    expect(mount).toBeDefined()
    expect(mount.host.id).toBe(TAB_PANEL_ID)
    expect(mount.host.previousElementSibling?.getAttribute('data-component')).toBe('SplitPageLayout.Header')
    expect(mount.shadowRoot.querySelector('style')?.textContent).toBe('.test { color: red; }')
    expect(document.body.classList.contains(TAB_ACTIVE_CLASS)).toBe(true)
    // Pure CSS hides GitHub's React content sibling; its attributes stay untouched.
    expect(document.getElementById('gh-tab-content')!.hasAttribute('data-pulls-review-tab-hidden')).toBe(false)

    unmountTabPanel()
    expect(document.body.classList.contains(TAB_ACTIVE_CLASS)).toBe(false)
    expect(document.getElementById(TAB_PANEL_ID)).toBeNull()
  })

  it('hides fallback content siblings while leaving embed hosts intact, and reuses an existing mount', () => {
    document.body.innerHTML = `
      <nav id="tabs"><a id="prs-files-anchor-tab" href="/antfu/pulls.review/pull/38/files">Files changed</a></nav>
      <div id="page">Conversation</div>
      <div id="pulls-review-embed"></div>
    `
    const mount = mountTabPanel(['.a {}'])!
    expect(mount.host.previousElementSibling?.id).toBe('tabs')
    expect(document.getElementById('page')!.hasAttribute('data-pulls-review-tab-hidden')).toBe(true)
    expect(document.getElementById('pulls-review-embed')!.hasAttribute('data-pulls-review-tab-hidden')).toBe(false)

    // Re-attaching after detachment reuses the same ShadowRoot/container.
    mount.host.remove()
    const reattached = mountTabPanel(['.a {}'], mount)!
    expect(reattached).toBe(mount)
    expect(reattached.host.isConnected).toBe(true)

    unmountTabPanel()
    expect(document.getElementById('page')!.hasAttribute('data-pulls-review-tab-hidden')).toBe(false)
    expect(document.getElementById(TAB_PANEL_ID)).toBeNull()
  })
})

describe('keepToggleTab', () => {
  const settle = () => new Promise(resolve => setTimeout(resolve, 0))
  const sync = () => syncToggleTab({ label: 'Review Changes', hasSharedResult: false, sharedResultTitle: '' }, vi.fn())

  it('re-inserts the button when the page re-renders the tab bar, until stopped', async () => {
    renderTabBar()
    sync()
    const stop = keepToggleTab(sync)

    renderTabBar()
    await settle()
    expect(document.querySelectorAll('#diffs-toggle-tab')).toHaveLength(1)
    expect(document.getElementById('diffs-toggle-tab')!.nextElementSibling?.id).toBe('prs-files-anchor-tab')

    stop()
    renderTabBar()
    await settle()
    expect(document.getElementById('diffs-toggle-tab')).toBeNull()
  })

  it('leaves an existing button alone', async () => {
    renderTabBar()
    sync()
    const button = document.getElementById('diffs-toggle-tab')!
    const stop = keepToggleTab(sync)

    document.body.append(document.createElement('div'))
    await settle()
    expect(document.getElementById('diffs-toggle-tab')).toBe(button)
    stop()
  })

  it('re-syncs when the active inline tab panel disappears from the DOM', async () => {
    document.body.innerHTML = `<nav><a id="prs-files-anchor-tab" href="/antfu/pulls.review/pull/38/files">Files changed</a></nav><div id="page"></div>`
    let active = true
    const onSync = vi.fn(() => {
      syncToggleTab({ label: 'Review Changes', active, hasSharedResult: false, sharedResultTitle: '' }, vi.fn())
      if (active && !document.getElementById(TAB_PANEL_ID))
        mountTabPanel([])
    })
    onSync()
    const stop = keepToggleTab(onSync, () => active)

    document.getElementById(TAB_PANEL_ID)!.remove()
    await settle()
    expect(onSync).toHaveBeenCalledTimes(2)
    expect(document.getElementById(TAB_PANEL_ID)).not.toBeNull()

    active = false
    unmountTabPanel()
    await settle()
    expect(onSync).toHaveBeenCalledTimes(2)
    stop()
  })
})

describe('watchLocation', () => {
  const settle = () => new Promise(resolve => setTimeout(resolve, 0))

  /** React Router style: `pushState`, then render - no navigation event of any kind. */
  function navigate(path: string) {
    history.pushState(null, '', path)
    document.body.append(document.createElement('div'))
  }

  it('reports each new pathname once, as the page re-renders after pushState', async () => {
    history.replaceState(null, '', '/antfu/pulls.review/pull/38')
    const onChange = vi.fn()
    const stop = watchLocation(onChange)

    navigate('/antfu/pulls.review/pull/39')
    await settle()
    expect(onChange).toHaveBeenCalledExactlyOnceWith('/antfu/pulls.review/pull/39')

    document.body.append(document.createElement('div'))
    await settle()
    expect(onChange).toHaveBeenCalledOnce()

    navigate('/antfu/pulls.review/pulls')
    await settle()
    expect(onChange).toHaveBeenLastCalledWith('/antfu/pulls.review/pulls')

    stop()
    navigate('/antfu/pulls.review/pull/40')
    await settle()
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('reports back/forward navigation immediately', () => {
    history.replaceState(null, '', '/antfu/pulls.review/pull/38')
    const onChange = vi.fn()
    const stop = watchLocation(onChange)

    history.replaceState(null, '', '/antfu/pulls.review')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(onChange).toHaveBeenCalledExactlyOnceWith('/antfu/pulls.review')
    stop()
  })
})

describe('setPanelOpenWidth', () => {
  it('shrinks <html> to the remaining space while open and restores it when closed', () => {
    setPanelOpenWidth(800)
    expect(document.body.classList.contains(PANEL_OPEN_CLASS)).toBe(true)
    expect(document.documentElement.style.width).toBe('calc(100% - 800px)')
    expect(document.documentElement.style.maxWidth).toBe('calc(100% - 800px)')

    setPanelOpenWidth(undefined)
    expect(document.body.classList.contains(PANEL_OPEN_CLASS)).toBe(false)
    expect(document.documentElement.style.width).toBe('')
    expect(document.documentElement.style.maxWidth).toBe('')
  })
})

describe('parseReviewLink', () => {
  it('reads the PR and the ?from= login, decoded', () => {
    expect(parseReviewLink('https://pulls.review/gh/antfu/pulls.review/38?from=github-actions%5Bbot%5D'))
      .toEqual({ ...pr, from: 'github-actions[bot]' })
    expect(parseReviewLink('https://pulls.review/gh/antfu/pulls.review/38')).toEqual({ ...pr, from: undefined })
  })

  it('ignores other pages and origins', () => {
    expect(parseReviewLink('https://pulls.review/gh/antfu/pulls.review')).toBeUndefined()
    expect(parseReviewLink('https://pulls.review/')).toBeUndefined()
    expect(parseReviewLink('https://example.com/gh/antfu/pulls.review/38')).toBeUndefined()
  })
})

describe('hijackReviewLinks', () => {
  function link(href: string) {
    const anchor = document.createElement('a')
    anchor.href = href
    anchor.textContent = href
    return anchor
  }

  /** Whether the page would have followed the link: the hijack runs on the anchor itself, before this bubbles here. */
  function click(anchor: HTMLAnchorElement): boolean {
    let followed = true
    const stopNavigation = (event: Event) => {
      followed = !event.defaultPrevented
      event.preventDefault()
    }
    document.addEventListener('click', stopNavigation)
    anchor.dispatchEvent(new MouseEvent('click', { cancelable: true, bubbles: true }))
    document.removeEventListener('click', stopNavigation)
    return followed
  }

  const settle = () => new Promise(resolve => setTimeout(resolve, 0))

  it('opens same-PR links in the drawer and appends a new-tab icon, leaving other links alone', () => {
    const same = link('https://pulls.review/gh/antfu/pulls.review/38?from=github-actions[bot]')
    const other = link('https://pulls.review/gh/antfu/pulls.review/37?from=antfu')
    document.body.append(same, other)
    const onOpen = vi.fn()
    const stop = hijackReviewLinks({ pr: () => pr, onOpen, launchLabel: () => 'Open in pulls.review' })

    expect(click(same)).toBe(false)
    expect(onOpen).toHaveBeenCalledWith({ ...pr, from: 'github-actions[bot]' })

    const launch = same.nextElementSibling as HTMLAnchorElement
    expect(launch.className).toBe('pulls-review-launch')
    expect(launch.href).toBe(same.href)
    expect(launch.target).toBe('_blank')
    expect(launch.getAttribute('aria-label')).toBe('Open in pulls.review')
    expect(click(launch)).toBe(true)

    expect(click(other)).toBe(true)
    expect(other.nextElementSibling).toBeNull()
    stop()
  })

  it('picks up links rendered later, once each, until stopped', async () => {
    const onOpen = vi.fn()
    const stop = hijackReviewLinks({ pr: () => pr, onOpen, launchLabel: () => '' })

    const late = link('https://pulls.review/gh/antfu/pulls.review/38?from=antfu')
    document.body.append(late)
    await settle()
    document.body.append(document.createElement('div'))
    await settle()

    expect(document.querySelectorAll('.pulls-review-launch')).toHaveLength(1)
    click(late)
    expect(onOpen).toHaveBeenCalledOnce()

    stop()
    document.body.append(link('https://pulls.review/gh/antfu/pulls.review/38'))
    await settle()
    expect(document.querySelectorAll('.pulls-review-launch')).toHaveLength(1)
  })
})
