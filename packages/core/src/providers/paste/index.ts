import type { DiffsPayload, FileChange } from '../../types/diff'
import type { DiffSource } from '../../types/source'
import { computeContentHash, parsePatch } from '../../patch-parser'
import { repeatedFilePaths } from '../../review-paths'
import { fileReviewKey } from '../../types/diff'
import { serializeRef } from '../../types/source'

const CACHE_VERSION = 2

// Compare what was available for review. Raw chunk hashes can change when a boundary
// moves, and a Git blob SHA can stay the same even though the old hunk was incomplete.
function reviewContent(file: FileChange): string {
  return JSON.stringify([file.path, file.previousPath, file.status, file.additions, file.deletions, file.isBinary, file.truncated, file.hunks])
}

function groupByReviewContent(files: FileChange[]): Map<string, FileChange[]> {
  const groups = new Map<string, FileChange[]>()
  for (const file of files) {
    const content = reviewContent(file)
    const group = groups.get(content)
    if (group)
      group.push(file)
    else
      groups.set(content, [file])
  }
  return groups
}

function restoreReviewKeys(files: FileChange[], previous: DiffsPayload, scope: string): FileChange[] {
  const repeated = repeatedFilePaths(previous.files, files)
  // In unversioned imports a truncated occurrence can acquire the exact content
  // and blob of its neighbour after repair. Never borrow that neighbour's mark.
  const eligible = previous.cacheVersion === undefined
    ? files.filter(file => !(file.reviewKey && repeated.has(file.path)))
    : files
  const prior = groupByReviewContent(previous.files)
  const inherited = new Map<FileChange, string>()
  for (const [content, group] of groupByReviewContent(eligible)) {
    const old = prior.get(content)
    if (!old)
      continue
    for (const [i, file] of group.entries()) {
      const counterpart = old.length === group.length ? old[i] : undefined
      // Version one already distinguished corrected occurrences. In the same
      // input their order survives, even when an index-less file's raw hash changes.
      if (counterpart && (previous.cacheVersion === 1 || group.length === 1 || counterpart.sha === file.sha)) {
        inherited.set(file, fileReviewKey(counterpart))
      }
      else if (old.every(candidate => fileReviewKey(candidate) === file.sha)) {
        // An unscoped blob mark already covers every such occurrence.
        inherited.set(file, file.sha)
      }
    }
  }
  return files.map((file, index) => {
    const key = inherited.get(file) ?? `${scope}:${index}`
    return key === fileReviewKey(file) ? file : { ...file, reviewKey: key }
  })
}

/** A pasted or uploaded patch: no live source, so no staleness check. */
export function createPasteSource(text: string, title?: string): DiffSource {
  const hash = computeContentHash(text)
  return {
    key: async () => serializeRef({ kind: 'paste', hash: await hash }),
    cacheVersion: CACHE_VERSION,
    async fetch(previous) {
      const contentHash = await hash
      const cached = previous?.ref.kind === 'paste' && previous.ref.hash === contentHash ? previous : undefined
      // Identical bytes at the current parser version have identical files. Reuse
      // their review keys on explicit refresh as well as on an ordinary cache hit.
      let files: FileChange[]
      if (cached?.cacheVersion === CACHE_VERSION) {
        files = cached.files
      }
      else {
        // Derive isolated keys from the input even after eviction. A cached
        // file with identical review content can carry its original mark forward.
        const scope = `paste:${contentHash}:v${CACHE_VERSION}`
        files = await parsePatch(text, scope)
        if (cached)
          files = restoreReviewKeys(files, cached, scope)
      }
      return {
        cacheVersion: CACHE_VERSION,
        ref: { kind: 'paste', hash: contentHash },
        title: title ?? 'Pasted diff',
        description: '',
        files,
      }
    },
  }
}
