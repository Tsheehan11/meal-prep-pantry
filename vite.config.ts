import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Relative paths let the same build run from any folder, such as GitHub Pages' /meal-prep-pantry/.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: { globPatterns: ['**/*.{js,css,html,woff2,wasm,json,svg,png}'] },
      manifest: {
        name: 'Meal Prep', short_name: 'Meal Prep', display: 'standalone', start_url: './', scope: './',
        description: 'Recipes scaled for meal prep, with a grocery list and a pantry that keeps itself up to date.',
        background_color: '#F2F5F4', theme_color: '#F2F5F4',
        icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
      },
    }),
  ],
})
