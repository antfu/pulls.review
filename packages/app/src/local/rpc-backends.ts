import type { Credentials, DiffSource } from '@pulls.review/core/types'
import type { Driver } from 'unstorage'
import type { LocalRpc } from './connection'
import { LOCAL_RPC } from '@pulls.review/core/local-rpc'
import { DiffsPayloadSchema } from '@pulls.review/core/types'
import * as v from 'valibot'

/** The server's cache directory as an unstorage driver: the browser's `CacheRepositories` run on it unchanged. */
export function createRpcDriver(rpc: LocalRpc): Driver {
  return {
    name: 'pulls-review-rpc',
    hasItem: async key => v.parse(v.nullable(v.string()), await rpc.call(LOCAL_RPC.storageGetItem, { key })) !== null,
    getItem: async key => v.parse(v.nullable(v.string()), await rpc.call(LOCAL_RPC.storageGetItem, { key })),
    setItem: async (key, value) => {
      await rpc.call(LOCAL_RPC.storageSetItem, { key, value })
    },
    removeItem: async (key) => {
      await rpc.call(LOCAL_RPC.storageRemoveItem, { key })
    },
    getKeys: async base => v.parse(v.array(v.string()), await rpc.call(LOCAL_RPC.storageGetKeys, { base })),
  }
}

/** Cache the CLI token once a GitHub request needs it. Settings only probes for its presence. */
export function createRpcCredentials(rpc: Pick<LocalRpc, 'call'>, fallback: Credentials) {
  let token: Promise<string | undefined> | undefined

  function readCliToken() {
    return rpc.call(LOCAL_RPC.githubToken)
      .then(value => v.parse(v.optional(v.string()), value ?? undefined))
  }

  return {
    async githubToken() {
      token ??= readCliToken()
      return await token ?? fallback.githubToken()
    },
    async hasCliGithubToken() {
      // Reopening Settings after an anonymous request can pick up a new gh login.
      if (token && !await token)
        token = undefined
      return !!(await (token ?? readCliToken()))
    },
  }
}

/** A local diff, run by the server's `git`. Its target may still be resolving (a branch's base). */
export function createRpcSource(rpc: LocalRpc, pending: Promise<string>): DiffSource {
  return {
    key: async () => v.parse(v.string(), await rpc.call(LOCAL_RPC.sourceKey, { target: await pending })),
    fetch: async () => v.parse(DiffsPayloadSchema, await rpc.call(LOCAL_RPC.sourceFetch, { target: await pending })),
    fingerprint: async () => v.parse(v.string(), await rpc.call(LOCAL_RPC.sourceFingerprint, { target: await pending })),
    loadFile: async (path, sha) => v.parse(v.optional(v.string()), await rpc.call(LOCAL_RPC.sourceLoadFile, { target: await pending, path, sha }) ?? undefined),
  }
}
