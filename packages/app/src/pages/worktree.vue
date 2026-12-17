<script setup lang="ts">
import { useRoute } from 'vue-router'
import LocalDiff from '../views/LocalDiff.vue'

definePage({ name: 'local-worktree', meta: { local: true }, params: { query: { commit: {} } } })

const route = useRoute('local-worktree')
</script>

<template>
  <LocalDiff :page="{ kind: 'worktree' }" :commit="route.params.commit" />
</template>
