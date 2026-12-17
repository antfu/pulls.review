<script setup lang="ts">
import type { RoutableRef } from '../../../../../source-routes'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import GithubDiff from '../../../../../views/GithubDiff.vue'

definePage({ name: 'github-compare', params: { query: { from: {}, commit: {} } } })

const route = useRoute('github-compare')
const sourceRef = computed<RoutableRef>(() => ({ kind: 'github-compare', owner: route.params.owner, repo: route.params.repo, ...route.params.range }))
</script>

<template>
  <GithubDiff :source-ref :from="route.params.from" :commit="route.params.commit" />
</template>
