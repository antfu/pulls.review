import { defineParamParser, miss } from 'vue-router/experimental'

/** A git revision or range, as the local server takes it: any non-empty text. */
export const parser = defineParamParser<string>({
  get: value => value || miss(),
  set: value => value,
})
