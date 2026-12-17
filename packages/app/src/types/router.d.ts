import 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    /** Needs the `pulls.review` server: only the `PR_LOCAL` build opens it. */
    local?: boolean
  }
}
