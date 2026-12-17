<script setup lang="ts">
import type { LocalPage } from '../../local/pages'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import LocalDiff from '../../views/LocalDiff.vue'

definePage({ name: 'local-branch', meta: { local: true }, params: { query: { commit: {} } } })

const route = useRoute('local-branch')
const page = computed<LocalPage>(() => ({ kind: 'branch', branch: route.params.branch }))
</script>

<template>
  <LocalDiff :page :commit="route.params.commit" />
</template>
