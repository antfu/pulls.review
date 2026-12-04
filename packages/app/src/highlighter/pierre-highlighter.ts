import { disposeHighlighter, getHighlighterType } from '@pierre/diffs'

export type PierreHighlighterTarget = 'shiki-js' | 'highlights'

let switching: Promise<void> = Promise.resolve()

/**
 * `@pierre/diffs` allows only one shared highlighter backend (`shiki-js` or `highlights`)
 * at a time and throws if a second is requested before the first is disposed. Serialize
 * disposal across all mounted diffs and code blocks so engine switches never race.
 */
export function ensurePierreHighlighter(target: PierreHighlighterTarget): Promise<void> {
  const current = getHighlighterType()
  if (!current || current === target)
    return switching
  const next = switching.then(async () => {
    const active = getHighlighterType()
    if (active && active !== target)
      await disposeHighlighter()
  })
  switching = next.catch(() => {})
  return next
}
