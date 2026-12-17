import { splitRange } from '@pulls.review/core/github'
import { defineParamParser, miss } from 'vue-router/experimental'

/** A GitHub compare range, `base...head`; either side may be a branch with slashes. */
export const parser = defineParamParser<{ base: string, head: string }>({
  get: value => splitRange(value) ?? miss(),
  set: ({ base, head }) => `${base}...${head}`,
})
