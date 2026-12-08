import type { Driver } from 'unstorage'
import { execFile } from 'node:child_process'
import { homedir } from 'node:os'
import { posix, resolve, win32 } from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'
import fsDriver from 'unstorage/drivers/fs'

/**
 * The fs driver maps every `:` of a key to a directory, so `a:b` (a file) and `a:b:c`
 * (needing `a/b/` as a directory) can't both exist. Keys stay one directory per
 * collection prefix (`pr-meta:`, `review:`, ...) with the rest escaped into one file name.
 */
export function flatKeys(driver: Driver): Driver {
  const encode = (key: string) => {
    const [head = '', ...rest] = key.split(':')
    return rest.length ? `${head}:${encodeURIComponent(rest.join(':'))}` : head
  }
  // The fs driver lists keys as paths (`pr-meta/<file>`).
  const decode = (key: string) => {
    const [head = '', ...rest] = key.split(/[:/]/)
    return rest.length ? `${head}:${decodeURIComponent(rest.join(':'))}` : head
  }
  return {
    ...driver,
    hasItem: (key, opts) => driver.hasItem(encode(key), opts),
    getItem: (key, opts) => driver.getItem(encode(key), opts),
    setItem: (key, value, opts) => driver.setItem?.(encode(key), value, opts),
    removeItem: (key, opts) => driver.removeItem?.(encode(key), opts),
    getKeys: async (base, opts) => (await driver.getKeys(encode(base.replace(/:$/, '')), opts)).map(decode),
  }
}

/** `<git-common-dir>/pulls-review` when Git can identify a repository. */
export async function repoCacheDir(cwd: string): Promise<string | undefined> {
  try {
    const { stdout } = await promisify(execFile)('git', ['rev-parse', '--git-common-dir'], {
      cwd,
      env: { ...process.env, LC_ALL: 'C' },
    })
    return resolve(cwd, stdout.trim(), 'pulls-review')
  }
  catch (error) {
    const { code, stderr } = error as NodeJS.ErrnoException & { stderr?: string }
    if (code === 'ENOENT' || stderr?.startsWith('fatal: not a git repository (or any'))
      return undefined
    throw error
  }
}

export function userCacheDir(platform = process.platform, env = process.env, home = homedir()): string {
  if (platform === 'darwin')
    return posix.join(home, 'Library', 'Caches', 'pulls.review')
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA
    const base = localAppData && win32.isAbsolute(localAppData) ? localAppData : win32.join(home, 'AppData', 'Local')
    return win32.join(base, 'pulls.review', 'Cache')
  }
  const xdg = env.XDG_CACHE_HOME
  const base = xdg && posix.isAbsolute(xdg) ? xdg : posix.join(home, '.cache')
  return posix.join(base, 'pulls.review')
}

export function createCacheDriver(base: string): Driver {
  return flatKeys(fsDriver({ base }))
}
