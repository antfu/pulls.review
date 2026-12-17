import { createWebHistory } from 'vue-router'
import { handleHotUpdate, resolver } from 'vue-router/auto-resolver'
import { experimental_createRouter } from 'vue-router/experimental'

export const router = experimental_createRouter({
  // The `PR_LOCAL` build names its mount path in a `<base>` (see `vite.config.local.ts`).
  history: createWebHistory(import.meta.env.PR_LOCAL ? new URL(document.baseURI).pathname : undefined),
  resolver,
})

router.beforeEach((to) => {
  if (to.meta.local && !import.meta.env.PR_LOCAL)
    return false
})

if (import.meta.hot)
  handleHotUpdate(router)

declare module 'vue-router' {
  interface TypesConfig {
    Router: typeof router
  }
}
