import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { createDynamicResolver, experimental_createRouter, RouterView } from 'vue-router/experimental'
import App from './App.vue'

describe('app', () => {
  it('remounts the routed page when only a route param changes', async () => {
    let mounts = 0
    const Page = defineComponent({
      setup() {
        mounts++
        return () => h('div')
      },
    })
    const resolver = createDynamicResolver()
    resolver.addRoute({ name: 'pr', path: '/gh/:owner/:repo/:number', components: { default: Page } })
    const router = experimental_createRouter({ history: createMemoryHistory(), resolver })
    await router.push('/gh/a/b/1')
    mount(App, { global: { plugins: [router], components: { RouterView } } })
    await router.isReady()

    await router.push('/gh/a/b/2')
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(mounts).toBe(2)
  })
})
