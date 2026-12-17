<script setup lang="ts">
import type { LocalPage } from '../../local/pages'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import LocalDiff from '../../views/LocalDiff.vue'

definePage({ name: 'local-compare', meta: { local: true }, params: { query: { commit: {} } } })

const route = useRoute('local-compare')
const page = computed<LocalPage>(() => ({ kind: 'compare', range: route.params.range }))
</script>

<template>
  <LocalDiff :page :commit="route.params.commit" />
</template>
