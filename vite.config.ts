import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'chrome86',
    cssTarget: 'chrome86',
    assetsInlineLimit: 2000,
    rollupOptions: { output: { manualChunks: { react: ['react', 'react-dom'] } } },
  },
  server: { host: '127.0.0.1' },
})
