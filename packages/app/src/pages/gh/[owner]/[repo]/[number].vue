<script setup lang="ts">
import { useRoute } from 'vue-router'
import GithubDiff from '../../../../views/GithubDiff.vue'

definePage({
  name: 'github-pr',
  params: { path: { number: { re: /\d+/ } }, query: { from: {}, commit: {} } },
})

const { owner, repo, number, from } = useRoute().params
</script>

<template>
  <GithubDiff :source-ref="{ kind: 'github-pr', owner, repo, number }" :from />
</template>
