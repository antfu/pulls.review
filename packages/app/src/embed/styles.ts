import type { InjectionKey } from 'vue'

/** Compiled shadow-root CSS provided by `main.ts` so the inline tab panel can share it. */
export const embedStylesKey: InjectionKey<string[]> = Symbol('pulls-review-embed-styles')
