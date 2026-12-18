import Vue from '@vitejs/plugin-vue'
import UnoCSS from 'unocss/vite'
import { defineConfig } from 'vite'
import VueRouter from 'vue-router/vite'
import { alias, features, vueRouterOptions } from './vite.config.shared'

export default defineConfig({
  plugins: [
    VueRouter(vueRouterOptions),
    Vue(),
    UnoCSS(),
  ],
  resolve: {
    alias,
  },
  define: features({ llm: true, embed: false }),
})
