import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { leanUltra } from './scripts/lean-ultra.ts'
import { lightTextures } from './scripts/light-textures.ts'
import { packedModels } from './scripts/packed-models.ts'
import { reviewFiles } from './scripts/review-plugin.ts'

export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 3002,
    strictPort: true,
    proxy: { '/rooms': { target: 'http://localhost:8787', ws: true } },
    watch: { ignored: ['**/.review/**'] },
  },
  build: {
    assetsInlineLimit: (file) => (/\.(avif|webp)$/.test(file) ? false : undefined),
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three', test: /[\\/]node_modules[\\/]three[\\/]/, priority: 2 },
            { name: 'ground', test: /[\\/]game[\\/]ground-scout\.ts$/, priority: 1 },
          ],
        },
      },
    },
  },
  plugins: [
    reviewFiles(),
    lightTextures(),
    packedModels(),
    leanUltra(),
    tanstackStart({
      prerender: {
        enabled: true,
        crawlLinks: false,
        autoStaticPathsDiscovery: false,
        failOnError: true,
      },
      pages: [{ path: '/' }],
      router: { routeTreeFileHeader: [] },
    }),
    react(),
  ],
})
