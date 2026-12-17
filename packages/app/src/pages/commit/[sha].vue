<script setup lang="ts">
import { useRoute } from 'vue-router'
import LocalDiff from '../../views/LocalDiff.vue'

definePage({ name: 'local-commit', meta: { local: true }, params: { query: { commit: {} } } })

const { sha } = useRoute().params
</script>

<template>
  <LocalDiff :page="{ kind: 'commit', sha }" />
</template>
