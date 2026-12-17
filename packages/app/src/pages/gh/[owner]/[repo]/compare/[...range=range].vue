<script setup lang="ts">
import { useRoute } from 'vue-router'
import GithubDiff from '../../../../../views/GithubDiff.vue'

definePage({ name: 'github-compare', params: { query: { from: {}, commit: {} } } })

const { owner, repo, range, from } = useRoute().params
</script>

<template>
  <GithubDiff :source-ref="{ kind: 'github-compare', owner, repo, ...range }" :from />
</template>
