import type { DiffsPayload, GroupedResult } from '@pulls.review/core/types'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { createDynamicResolver, experimental_createRouter, RouterLink } from 'vue-router/experimental'
import partiallyReviewed from '../../../test/fixtures/synthetic/partially-reviewed.json'
import { i18n } from '../../i18n'
import { createMockDiffsStore } from '../../stores/mock-diffs-store'
import DiffsHeader from './DiffsHeader.vue'

const wrappers: ReturnType<typeof mount>[] = []

afterEach(() => {
  wrappers.splice(0).forEach(wrapper => wrapper.unmount())
  vi.useRealTimers()
})

async function mountHeader(diffOverrides: Partial<DiffsPayload> = {}) {
  const resolver = createDynamicResolver()
  for (const [name, path] of [['/', '/'], ['/gh/[owner]/[repo]/', '/gh/:owner/:repo'], ['github-pr', '/gh/:owner/:repo/:number']])
    resolver.addRoute({ name, path, components: { default: { template: '<div />' } } })
  const router = experimental_createRouter({ history: createMemoryHistory(), resolver })
  await router.push('/gh/moeru-ai/airi/3856')
  await router.isReady()

  const baseDiff = partiallyReviewed.diff as DiffsPayload
  const diff: DiffsPayload = {
    ...baseDiff,
    ref: { kind: 'github-pr', owner: 'moeru-ai', repo: 'airi', number: '3856' },
    url: 'https://github.com/moeru-ai/airi/pull/3856',
    label: '#3856',
    ...diffOverrides,
  }
  const store = createMockDiffsStore({
    diff,
    grouped: partiallyReviewed.grouped as GroupedResult,
  })

  const wrapper = mount(DiffsHeader, {
    props: {
      store,
      groupsVisable: [],
      scrollY: 0,
    },
    global: {
      plugins: [i18n, router],
      components: { RouterLink },
      stubs: {
        NavControls: true,
        DiffGroupNav: true,
        DiffPrMeta: true,
        DiffAnalyzeButton: true,
        DiffShareButton: true,
      },
    },
  })
  wrappers.push(wrapper)
  return wrapper
}

describe('diffsHeader repository navigation and timestamps', () => {
  it('keeps site navigation in the breadcrumb: home, then the repository page', async () => {
    const wrapper = await mountHeader()

    const crumbs = wrapper.find('nav').findAll('a')
    expect(crumbs.map(link => link.attributes('href'))).toEqual(['/', '/gh/moeru-ai/airi'])
    expect(crumbs[1]!.text()).toContain('moeru-ai/airi')
    expect(crumbs[1]!.find('img').attributes('src')).toContain('github.com/moeru-ai.png')
    expect(crumbs.some(link => link.attributes('target') === '_blank')).toBe(false)
  })

  it('links the whole title to the pull request on GitHub', async () => {
    const wrapper = await mountHeader()

    const titleLink = wrapper.find('h1 a')
    expect(titleLink.attributes('href')).toBe('https://github.com/moeru-ai/airi/pull/3856')
    expect(titleLink.attributes('target')).toBe('_blank')
    expect(titleLink.attributes('rel')).toBe('noopener')
    expect(titleLink.text()).toContain('#3856')
    expect(titleLink.text()).toContain(partiallyReviewed.diff.title)
    expect(wrapper.findAll('h1 a')).toHaveLength(1)
  })

  it('does not make the pull request state icon a link', async () => {
    const wrapper = await mountHeader({ pullRequest: { state: 'open' } })

    const icon = wrapper.find('[title="open"]')
    expect(icon.exists()).toBe(true)
    expect(icon.element.closest('a')).toBeNull()
  })

  it('omits repository navigation for non-GitHub diffs', async () => {
    const wrapper = await mountHeader({
      ref: { kind: 'paste', hash: 'abc123' },
      url: undefined,
      label: undefined,
    })

    expect(wrapper.find('a[href^="/gh/"]').exists()).toBe(false)
    expect(wrapper.find('a[href^="https://github.com/moeru-ai/airi"]').exists()).toBe(false)
  })

  it('shows created time and hides redundant updated time when close to created time', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-17T12:00:00Z'))

    const wrapper = await mountHeader({
      createdAt: '2026-12-17T09:00:00Z',
      updatedAt: '2026-12-17T09:00:30Z',
    })

    const times = wrapper.findAll('time')
    expect(times).toHaveLength(1)
    expect(times[0]!.attributes('datetime')).toBe('2026-12-17T09:00:00.000Z')
    expect(times[0]!.text()).toBe('3 hours ago')
  })

  it('shows both created and updated times when updated meaningfully later', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-17T12:00:00Z'))

    const wrapper = await mountHeader({
      createdAt: '2026-12-14T12:00:00Z',
      updatedAt: '2026-12-17T11:40:00Z',
    })

    const times = wrapper.findAll('time')
    expect(times).toHaveLength(2)
    expect(times[0]!.attributes('datetime')).toBe('2026-12-14T12:00:00.000Z')
    expect(times[0]!.text()).toBe('3 days ago')
    expect(times[1]!.attributes('datetime')).toBe('2026-12-17T11:40:00.000Z')
    expect(times[1]!.text()).toBe('20 minutes ago')
    expect(wrapper.text()).toContain('updated 20 minutes ago')
  })

  it('omits updated time when created and updated format to the same relative string', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-17T12:00:00Z'))

    const wrapper = await mountHeader({
      createdAt: '2026-12-15T10:00:00Z',
      updatedAt: '2026-12-15T12:00:00Z',
    })

    const times = wrapper.findAll('time')
    expect(times).toHaveLength(1)
    expect(times[0]!.text()).toBe('2 days ago')
  })

  it('renders no timestamp when dates are missing or invalid', async () => {
    const wrapper = await mountHeader({
      createdAt: 'not-a-date',
      updatedAt: undefined,
    })

    expect(wrapper.findAll('time')).toHaveLength(0)
  })
})
