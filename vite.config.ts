import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

function offlineAssetsManifest(): Plugin {
  return {
    name: 'kalike-offline-assets-manifest',
    generateBundle(_options, bundle) {
      const assets = Object.values(bundle)
        .filter((entry) => entry.type === 'chunk' || (entry.type === 'asset' && !entry.fileName.endsWith('.map')))
        .map((entry) => '/' + entry.fileName)
      this.emitFile({
        type: 'asset',
        fileName: 'offline-assets.json',
        source: JSON.stringify({ assets }),
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'KALIKE_')

  return {
    plugins: [react(), offlineAssetsManifest()],
    server: {
      proxy: { '/api': { target: env.KALIKE_API_PROXY_TARGET || 'http://127.0.0.1:3001', changeOrigin: true } },
    },
  }
})
