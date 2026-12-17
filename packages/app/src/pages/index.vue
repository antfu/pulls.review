<script setup lang="ts">
import { defineAsyncComponent } from 'vue'

// The flag is a compile-time literal: each build bundles only its own landing page.
const Home = import.meta.env.PR_LOCAL
  ? defineAsyncComponent(() => import('../views/LocalHome.vue'))
  : defineAsyncComponent(() => import('../views/WebHome.vue'))
</script>

<template>
  <Home />
</template>
