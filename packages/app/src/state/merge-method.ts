import type { MergeMethod } from '@pulls.review/core/types'
import { useLocalStorage } from '@vueuse/core'

/**
 * The merge method the viewer picked last, offered first on the next pull request
 * whose repository allows it. Same ambient-singleton pattern as `layout.ts`.
 */
export const lastMergeMethod = useLocalStorage<MergeMethod | null>('diffs:merge-method', null)
