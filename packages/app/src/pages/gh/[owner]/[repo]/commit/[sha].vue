<script setup lang="ts">
import { useRoute } from 'vue-router'
import GithubDiff from '../../../../../views/GithubDiff.vue'

definePage({ name: 'github-commit', params: { query: { from: {}, commit: {} } } })

const { owner, repo, sha, from } = useRoute().params
</script>

<template>
  <GithubDiff :source-ref="{ kind: 'github-commit', owner, repo, sha }" :from />
</template>
