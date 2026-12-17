<script setup lang="ts">
import type { LocalPage } from '../../local/pages'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import LocalDiff from '../../views/LocalDiff.vue'

definePage({ name: 'local-commit', meta: { local: true }, params: { query: { commit: {} } } })

const route = useRoute('local-commit')
const page = computed<LocalPage>(() => ({ kind: 'commit', sha: route.params.sha }))
</script>

<template>
  <LocalDiff :page :commit="route.params.commit" />
</template>
