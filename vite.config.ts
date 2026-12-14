import fs from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  root: 'web',
  // Shown in Settings: the release version in CI builds, package.json otherwise.
  define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(process.env.VERSION_NAME ?? pkg.version) },
  build: { outDir: '../dist', emptyOutDir: true, target: ['safari16', 'chrome109'] },
  server: {
    host: true,
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:8787', ws: true } },
  },
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      injectManifest: {
        rollupFormat: 'iife',
        globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
      },
      manifest: {
        id: '/',
        name: 'آشیونه ما',
        short_name: 'آشیونه ما',
        description: 'خونه‌ی کوچیک و دونفره‌ی ما',
        lang: 'fa',
        dir: 'rtl',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#fff8f3',
        theme_color: '#fff8f3',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'فرستادن قلب', url: '/hearts', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'لیست خرید', url: '/shopping', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
        ],
      },
    }),
  ],
});
