<script setup lang="ts">
import { useRoute } from 'vue-router'
import LocalDiff from '../../views/LocalDiff.vue'

definePage({ name: 'local-branch', meta: { local: true }, params: { query: { commit: {} } } })

const { branch } = useRoute().params
</script>

<template>
  <LocalDiff :page="{ kind: 'branch', branch }" />
</template>
