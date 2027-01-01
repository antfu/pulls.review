import type { DevframeScopedClientRpc } from 'devframe/client'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { LOCAL_DEVFRAME_ID, LOCAL_RPC } from '@pulls.review/core/local-rpc'
import { createDevServer } from 'devframe/adapters/dev'
import { connectDevframe } from 'devframe/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import devframe from './devframe'

type Client = Awaited<ReturnType<typeof connectDevframe>>
type Rpc = DevframeScopedClientRpc<typeof LOCAL_DEVFRAME_ID>

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pulls-review-server-'))
  const profile = join(dir, 'profile')
  mkdirSync(profile)
  vi.stubEnv('HOME', profile)
  vi.stubEnv('USERPROFILE', profile)
  vi.stubEnv('XDG_CACHE_HOME', join(profile, 'xdg-cache'))
  vi.stubEnv('LOCALAPPDATA', join(profile, 'local-app-data'))
  vi.stubEnv('DEVFRAME_DISABLE_INSTANCE_REGISTRY', '1')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  rmSync(dir, { recursive: true, force: true })
})

async function withServer(cwd: string, use: (rpc: Rpc) => Promise<void>) {
  const workingDirectory = vi.spyOn(process, 'cwd').mockReturnValue(cwd)
  const server = await createDevServer({ ...devframe, clientAssets: undefined }, {
    host: '127.0.0.1',
    port: 0,
    openBrowser: false,
    auth: false,
  }).finally(() => workingDirectory.mockRestore())
  let client: Client | undefined
  try {
    vi.stubGlobal('location', new URL(server.origin))
    const metaBaseUrl = new URL('/__connection.json', server.origin).href
    const response = await fetch(metaBaseUrl)
    expect(response.ok).toBe(true)
    client = await connectDevframe({
      connection: { connectionMeta: await response.json(), metaBaseUrl },
      simpleAuth: false,
      callTimeout: 3000,
    })
    await use(client.scope(LOCAL_DEVFRAME_ID).rpc)
  }
  finally {
    client?.close?.()
    await server.close()
  }
}

describe('cli server', () => {
  it('starts outside Git and keeps review marks across restarts from different directories', async () => {
    const first = join(dir, 'first')
    const second = join(dir, 'second')
    mkdirSync(first)
    mkdirSync(second)
    const key = 'review:example-blob'
    const value = JSON.stringify({ sha: 'example-blob', reviewedAt: 1 })

    await withServer(first, async (rpc) => {
      expect(await rpc.call(LOCAL_RPC.repoInfo)).toBeNull()
      expect(await rpc.call(LOCAL_RPC.storageGetItem, { key })).toBeNull()
      await rpc.call(LOCAL_RPC.storageSetItem, { key, value })
    })
    await withServer(second, async (rpc) => {
      expect(await rpc.call(LOCAL_RPC.storageGetItem, { key })).toBe(value)
      await expect(rpc.call(LOCAL_RPC.sourceFetch, { target: '' })).rejects.toThrow(/inside the Git repository/)
    })
  })

  it('serves the working tree and saves review marks in the repository cache', async () => {
    const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, stdio: 'pipe' })
    git('init', '-q', '-b', 'main')
    writeFileSync(join(dir, 'example.txt'), 'before\n')
    git('add', 'example.txt')
    git('-c', 'user.name=Dev', '-c', 'user.email=dev@example.com', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'Initial commit')
    writeFileSync(join(dir, 'example.txt'), 'after\n')

    const key = 'review:example-blob'
    const value = JSON.stringify({ sha: 'example-blob', reviewedAt: 1 })
    await withServer(dir, async (rpc) => {
      expect(await rpc.call(LOCAL_RPC.repoInfo)).toMatchObject({ currentBranch: 'main' })
      expect(await rpc.call(LOCAL_RPC.sourceFetch, { target: '' })).toMatchObject({
        files: [{ path: 'example.txt', hunks: [{ patch: expect.stringContaining('+after') }] }],
      })
      await rpc.call(LOCAL_RPC.storageSetItem, { key, value })
    })
    expect(readFileSync(join(dir, '.git', 'pulls-review', 'review', 'example-blob'), 'utf8')).toBe(value)
  })
})
