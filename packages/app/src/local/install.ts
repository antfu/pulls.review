import type { App } from 'vue'
import type { Router } from 'vue-router'
import { createCacheRepositories } from '@pulls.review/core/cache'
import { createStorage } from 'unstorage'
import { createApp } from 'vue'
import { browserLlmRunner } from '../analyze/browser-llm-runner'
import { localAgentsKey } from '../analyze/local-agents'
import { installAppContext, settingsCredentials } from '../app-context'
import { i18n } from '../i18n'
import { createAgentLlmRunner, createLocalAgents } from './agent-runner'
import { connectLocal } from './connection'
import { hasCliGithubTokenKey, localRpcKey } from './local-rpc-key'
import LocalAuthGate from './LocalAuthGate.vue'
import { localRoutes } from './pages'
import { createRpcCredentials, createRpcDriver } from './rpc-backends'

/** Until the server trusts this tab, every RPC call fails: ask for the terminal's code first. */
async function ensureTrusted(client: Awaited<ReturnType<typeof connectLocal>>['client']): Promise<void> {
  // `--open` lands the tab with the code in the URL, which `connectDevframe` exchanges
  // itself; a stored token from an earlier visit also settles this quickly. It rejects on timeout.
  if (await client.ensureTrusted(2000).catch(() => false))
    return
  const host = document.createElement('div')
  document.body.append(host)
  await new Promise<void>((resolve) => {
    const gate = createApp(LocalAuthGate, { client, onTrusted: resolve }).use(i18n)
    gate.mount(host)
  })
  host.remove()
}

/**
 * Wires a `PR_LOCAL` build to the `pulls.review` server: the cache lives in the repo
 * (over RPC), the GitHub token comes from the server's environment, a local agent CLI
 * can run the analysis, `/` picks refs and `/compare`, `/branch`, `/worktree` and
 * `/commit` review them.
 */
export async function installLocal(app: App, router: Router): Promise<void> {
  const { client, rpc } = await connectLocal()
  await ensureTrusted(client)

  const credentials = createRpcCredentials(rpc, settingsCredentials)
  installAppContext(app, {
    cache: createCacheRepositories(createStorage({ driver: createRpcDriver(rpc) })),
    credentials,
    llm: createAgentLlmRunner(rpc, browserLlmRunner),
  })
  app.provide(localRpcKey, rpc)
  app.provide(hasCliGithubTokenKey, credentials.hasCliGithubToken)
  app.provide(localAgentsKey, createLocalAgents(rpc))

  for (const route of localRoutes(() => import('../pages-local/diff.vue')))
    router.addRoute(route)
  // The ref picker replaces the site's landing page.
  router.removeRoute('home')
  router.addRoute({ path: '/', component: () => import('../pages-local/index.vue') })
}
