import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: { globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg,webmanifest}'] },
      manifest: {
        name: '知缺 KnowledgeLoop',
        short_name: '知缺',
        description: '单门课程的个人学习闭环 Agent（纯浏览器应用）',
        theme_color: '#1c1c1c',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
      },
    }),
  ],
  resolve: {
    alias: {
      '@core': fileURLToPath(new URL('./src/core', import.meta.url)),
      '@storage': fileURLToPath(new URL('./src/storage', import.meta.url)),
      '@llm': fileURLToPath(new URL('./src/llm', import.meta.url)),
      '@agents': fileURLToPath(new URL('./src/agents', import.meta.url)),
      '@features': fileURLToPath(new URL('./src/features', import.meta.url)),
      '@services': fileURLToPath(new URL('./src/services', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    exclude: ['**/node_modules/**', '**/dist/**', 'packages/**'],
    setupFiles: ['tests/setup.ts'],
  },
})
