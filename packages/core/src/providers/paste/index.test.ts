import { describe, expect, it } from 'vitest'
import { computeContentHash } from '../../patch-parser'
import { fileReviewKey } from '../../types/diff'
import { createPasteSource } from './index'

const PATCH_TEXT = `diff --git a/README.md b/README.md
index e69de29..4b825dc 100644
--- a/README.md
+++ b/README.md
@@ -0,0 +1,1 @@
+hello
`

describe('paste source', () => {
  it('parses raw patch text into a DiffsPayload keyed by content hash', async () => {
    const source = createPasteSource(PATCH_TEXT)
    const diff = await source.fetch()
    expect(diff.ref).toEqual({ kind: 'paste', hash: expect.stringMatching(/^[0-9a-f]{64}$/) })
    expect(await source.key()).toBe(`paste:${diff.ref.kind === 'paste' && diff.ref.hash}`)
    expect(diff.title).toBe('Pasted diff')
    expect(diff.files).toHaveLength(1)
    expect(diff.files[0]!.path).toBe('README.md')
  })

  it('isolates only hunks followed by mail headers in a series without signatures', async () => {
    const message = [
      'From abcd123 Mon Sep 17 00:00:00 2001',
      'Subject: [PATCH] update README',
      '',
      '---',
      ' README.md | 1 +',
      ' 1 file changed, 1 insertion(+)',
      '',
      PATCH_TEXT,
    ].join('\n')
    const source = createPasteSource(message + message)
    const { files } = await source.fetch()
    expect(files.map(f => f.sha)).toEqual(['4b825dc', '4b825dc'])
    expect(files[0]!.reviewKey).toBeDefined()
    expect(files[1]!.reviewKey).toBeUndefined()
  })

  it('refreshes a version-one email and retains the reviewed real file after removing a quoted file', async () => {
    const mail = [
      'From abcd123 Mon Sep 17 00:00:00 2001',
      'Subject: [PATCH] update README',
      '',
      'diff --git a/example.txt b/example.txt',
      '@@ -1,5 +1,3 @@',
      ' line',
      '---',
      ' README.md | 1 +',
      ' 1 file changed, 1 insertion(+)',
      '',
      PATCH_TEXT,
      '-- ',
      '2.55.0',
    ].join('\n')
    const source = createPasteSource(mail)
    const current = await source.fetch()
    const real = current.files[0]!
    const previous = {
      ...current,
      cacheVersion: 1,
      files: [{ ...real, path: 'example.txt' }, { ...real, reviewKey: 'old-real-mark' }],
    }
    const refreshed = await source.fetch(previous)
    expect(refreshed.files.map(file => [file.path, file.reviewKey])).toEqual([['README.md', 'old-real-mark']])
  })

  it('carries both version-one marks through two mode changes of the same file', async () => {
    const header = 'From abcd123 Mon Sep 17 00:00:00 2001\nSubject: [PATCH] mode\n\n'
    const stat = '---\n a | 0\n 1 file changed, 0 insertions(+), 0 deletions(-)\n\n'
    const change = (from: string, to: string) => `diff --git a/a b/a\nold mode ${from}\nnew mode ${to}\n`
    const first = change('100644', '100755')
    const second = change('100755', '100644')
    const source = createPasteSource(header + stat + first + header + stat + second)
    const current = await source.fetch()
    const previous = {
      ...current,
      cacheVersion: 1,
      files: [
        { ...current.files[0]!, sha: await computeContentHash(`${first}${header.split('\n')[0]}\n`) },
        current.files[1]!,
      ],
    }
    expect(previous.files[0]!.sha).not.toBe(current.files[0]!.sha)
    expect((await source.fetch(previous)).files.map(fileReviewKey)).toEqual(previous.files.map(fileReviewKey))
  })

  it('uses a supplied title when given', async () => {
    expect((await createPasteSource(PATCH_TEXT, 'My diff').fetch()).title).toBe('My diff')
  })

  it('produces the same key for identical text (dedupes cache key)', async () => {
    expect(await createPasteSource(PATCH_TEXT).key()).toBe(await createPasteSource(PATCH_TEXT).key())
  })

  it('has no staleness check', () => {
    expect(createPasteSource(PATCH_TEXT).fingerprint).toBeUndefined()
  })
})
