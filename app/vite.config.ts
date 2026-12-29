import { sentryVitePlugin } from '@sentry/vite-plugin';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import info from '../server/src/serverInfo.json' with { type: 'json' };

const isDemoMode = process.env.VITE_ENV === 'demo';
const isProdMode = process.env.VITE_ENV === 'prod';

const plugins = [react()];

// PWA: precache the app shell so it installs and loads offline-ish.
// API calls are never cached (live hardware data).
plugins.push(VitePWA({
  registerType: 'autoUpdate',
  injectRegister: 'auto',
  manifest: false, // use existing public/manifest.json
  workbox: {
    maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
    navigateFallbackDenylist: [/^\/api\//],
    runtimeCaching: [],
  },
}));

if (isProdMode) {
  plugins.push(sentryVitePlugin({
    org: 'free-sleep',
    project: 'app',
    release: {
      name: info.version,
    }
  }));
}

export default defineConfig({
  plugins,
  resolve: {
    tsconfigPaths: true,
  },
  server: {
    host: '0.0.0.0', // This makes the server accessible to other devices on the network
    port: 5173, // Optional: specify a port if you want something other than the default
  },
  build: {
    sourcemap: !isDemoMode,
    outDir: isDemoMode ? './dist/' : '../server/public/',
    rolldownOptions: {
      output: {
        entryFileNames: 'index.js', // Set the name for the JS entry file
        chunkFileNames: '[name]-[hash].js', // Names for dynamic imports
        assetFileNames: ({ names }) => {
          if (names.some(name => name.endsWith('.css'))) {
            return 'index.css';
          }
          return '[name]-[hash].[ext]';
        },
      },
    },
  },
});
