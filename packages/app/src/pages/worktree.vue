<script setup lang="ts">
import LocalDiff from '../views/LocalDiff.vue'

definePage({ name: 'local-worktree', meta: { local: true }, params: { query: { commit: {} } } })
</script>

<template>
  <LocalDiff :page="{ kind: 'worktree' }" />
</template>
