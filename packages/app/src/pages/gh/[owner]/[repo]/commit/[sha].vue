<script setup lang="ts">
import type { RoutableRef } from '../../../../../source-routes'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import GithubDiff from '../../../../../views/GithubDiff.vue'

definePage({ name: 'github-commit', params: { query: { from: {}, commit: {} } } })

const route = useRoute('github-commit')
const sourceRef = computed<RoutableRef>(() => ({ kind: 'github-commit', owner: route.params.owner, repo: route.params.repo, sha: route.params.sha }))
</script>

<template>
  <GithubDiff :source-ref :from="route.params.from" :commit="route.params.commit" />
</template>
