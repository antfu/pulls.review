<script setup lang="ts">
import { onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useAppContext } from '../../../../app-context'
import PullsPage from '../../../../components/pulls/PullsPage.vue'
import { useDocumentTitle } from '../../../../composables/useDocumentTitle'
import { createPullRequestListStore } from '../../../../stores/pull-request-list-store'

const route = useRoute('/gh/[owner]/[repo]/')

// One store per repo: `App.vue` keys the page by path, so another repo remounts it.
const store = createPullRequestListStore({ owner: route.params.owner, repo: route.params.repo }, useAppContext())

useDocumentTitle(() => `${route.params.owner}/${route.params.repo}`)

onMounted(() => store.load())
</script>

<template>
  <main>
    <PullsPage :store="store" />
  </main>
</template>
