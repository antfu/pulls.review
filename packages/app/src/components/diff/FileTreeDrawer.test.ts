import type { DiffsPayload, GroupedResult } from '@pulls.review/core/types'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import partiallyReviewed from '../../../test/fixtures/synthetic/partially-reviewed.json'
import { i18n } from '../../i18n'
import { createMockDiffsStore } from '../../stores/mock-diffs-store'
import FileTreeDrawer from './FileTreeDrawer.vue'

const wrappers: ReturnType<typeof mount>[] = []
let heightSpy: ReturnType<typeof vi.spyOn> | undefined
let widthSpy: ReturnType<typeof vi.spyOn> | undefined

afterEach(() => {
  wrappers.splice(0).forEach(wrapper => wrapper.unmount())
  heightSpy?.mockRestore()
  widthSpy?.mockRestore()
  heightSpy = undefined
  widthSpy = undefined
  document.body.innerHTML = ''
  document.body.style.overflow = ''
})

function mountDrawer(options: { open?: boolean, embedded?: boolean } = {}) {
  const { open = true, embedded = false } = options
  const store = createMockDiffsStore({
    diff: partiallyReviewed.diff as DiffsPayload,
    grouped: partiallyReviewed.grouped as GroupedResult,
    reviewed: partiallyReviewed.reviewedShas,
  })
  const host = document.createElement('div')
  document.body.append(host)
  const root = embedded ? host.attachShadow({ mode: 'open' }) : document
  const container = document.createElement('div')
  ;(embedded ? root : host).append(container)

  heightSpy = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(700)
  widthSpy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(336)

  const wrapper = mount(FileTreeDrawer, {
    props: {
      open,
      store,
      groups: store.groups,
      groupsVisable: [],
      filesVisible: [],
      hasDescription: true,
      descriptionVisible: false,
      document: root,
    },
    global: { plugins: [i18n] },
    attachTo: container,
  })
  wrappers.push(wrapper)
  return { wrapper, store, root }
}

describe('fileTreeDrawer', () => {
  it('renders dialog and virtual rows when opened from closed state, and closes on Escape', async () => {
    const { wrapper, store } = mountDrawer({ open: false })
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()

    await wrapper.setProps({ open: true })
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()

    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()
    expect(document.body.style.overflow).toBe('hidden')
    const firstFile = store.groups[0]!.files[0]!.path.split('/').pop()!
    expect(document.body.textContent).toContain(firstFile)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('update:open')?.[0]).toEqual([false])
  })

  it('stays inside ShadowRoot in embedded mode without locking host body scroll', async () => {
    const { wrapper, root } = mountDrawer({ open: true, embedded: true })
    await wrapper.vm.$nextTick()
    expect(root.querySelector('[role="dialog"]')).not.toBeNull()
    expect(document.body.style.overflow).toBe('')
  })

  it('emits selectGroup and closes when a group title is clicked', async () => {
    const { wrapper, store } = mountDrawer({ open: true })
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()
    const firstGroup = store.groups[0]!
    const buttons = [...document.body.querySelectorAll('button')]
    const groupButton = buttons.find(button => button.textContent?.includes(firstGroup.label))
    expect(groupButton).toBeTruthy()
    groupButton!.click()
    await wrapper.vm.$nextTick()

    expect(wrapper.emitted('selectGroup')?.[0]).toEqual([firstGroup.key])
    expect(wrapper.emitted('update:open')?.[0]).toEqual([false])
  })

  it('emits selectFile and closes when a file row is clicked', async () => {
    const { wrapper, store } = mountDrawer({ open: true })
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()
    const firstGroup = store.groups[0]!
    const firstFile = firstGroup.files[0]!
    const fileName = firstFile.path.split('/').pop()!
    const buttons = [...document.body.querySelectorAll('button')]
    const fileButton = buttons.find(button => button.textContent?.includes(fileName))
    expect(fileButton).toBeTruthy()
    fileButton!.click()
    await wrapper.vm.$nextTick()

    expect(wrapper.emitted('selectFile')?.[0]).toEqual([firstFile.sha, firstGroup.key, undefined])
    expect(wrapper.emitted('update:open')?.[0]).toEqual([false])
  })

  it('emits selectDescription and closes when Description is clicked', async () => {
    const { wrapper } = mountDrawer({ open: true })
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()
    const buttons = [...document.body.querySelectorAll('button')]
    const descButton = buttons.find(button => button.textContent?.includes('Description'))
    expect(descButton).toBeTruthy()
    descButton!.click()
    await wrapper.vm.$nextTick()

    expect(wrapper.emitted('selectDescription')).toHaveLength(1)
    expect(wrapper.emitted('update:open')?.[0]).toEqual([false])
  })
})
