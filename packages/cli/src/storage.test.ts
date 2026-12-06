import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStorage } from 'unstorage'
import fsDriver from 'unstorage/drivers/fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { flatKeys, userCacheDir } from './storage'

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pulls-review-cache-'))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('flatKeys', () => {
  it('stores keys that would need one path as both a file and a directory', async () => {
    const storage = createStorage({ driver: flatKeys(fsDriver({ base: dir })) })
    await storage.setItem('pr-meta:github:o/r@main...feat', 'a')
    await storage.setItem('pr-meta:github:o/r@main...feat/x', 'b')
    await storage.setItem('review:sha', 'c')

    expect(await storage.getItem('pr-meta:github:o/r@main...feat')).toBe('a')
    expect(await storage.getItem('pr-meta:github:o/r@main...feat/x')).toBe('b')
    expect((await storage.getKeys('pr-meta:')).sort()).toEqual(['pr-meta:github:o:r@main...feat', 'pr-meta:github:o:r@main...feat:x'])
    await storage.removeItem('review:sha')
    expect(await storage.getKeys('review:')).toEqual([])
  })
})

describe('userCacheDir', () => {
  it('uses Library/Caches on macOS', () => {
    expect(userCacheDir('darwin', {}, '/Users/dev')).toBe('/Users/dev/Library/Caches/pulls.review')
  })

  it('uses XDG_CACHE_HOME on Linux when it is absolute', () => {
    expect(userCacheDir('linux', { XDG_CACHE_HOME: '/var/cache/dev' }, '/home/dev')).toBe('/var/cache/dev/pulls.review')
  })

  it.each([undefined, '', 'relative/cache'])('uses ~/.cache when XDG_CACHE_HOME is %s', (xdg) => {
    expect(userCacheDir('linux', { XDG_CACHE_HOME: xdg }, '/home/dev')).toBe('/home/dev/.cache/pulls.review')
  })

  it('uses LOCALAPPDATA on Windows', () => {
    expect(userCacheDir('win32', { LOCALAPPDATA: 'D:/AppData' }, 'C:/Users/dev'))
      .toBe(String.raw`D:\AppData\pulls.review\Cache`)
  })

  it('uses the profile\'s local AppData directory when LOCALAPPDATA is absent', () => {
    expect(userCacheDir('win32', {}, 'C:/Users/dev')).toBe(String.raw`C:\Users\dev\AppData\Local\pulls.review\Cache`)
  })
})
