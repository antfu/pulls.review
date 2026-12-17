<script setup lang="ts">
import { useRoute } from 'vue-router'
import LocalDiff from '../../views/LocalDiff.vue'

definePage({ name: 'local-compare', meta: { local: true }, params: { query: { commit: {} } } })

const { range } = useRoute().params
</script>

<template>
  <LocalDiff :page="{ kind: 'compare', range }" />
</template>
