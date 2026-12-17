/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// BASE_PATH задається при збірці для GitHub Pages (/<repo>/); локально і на Cloudflare — «/».
const base = process.env.BASE_PATH ?? '/'
// VITE_TARGET=itch — збірка для itch.io: гра у фреймі на домені itch, тож без
// сервіс-воркера й маніфесту, у власну теку, щоб не затерти збірку для сайту.
const itch = process.env.VITE_TARGET === 'itch'

export default defineConfig({
  base,
  build: { outDir: itch ? 'dist-itch' : 'dist' },
  plugins: [
    react(),
    VitePWA({
      disable: itch,
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Mausritter Journey',
        short_name: 'MR Journey',
        description: 'Оракул і лист персонажа для настільної гри «Маусріттер»',
        lang: 'uk',
        theme_color: '#1F2A44',
        background_color: '#1F2A44',
        display: 'standalone',
        orientation: 'any',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,webp,woff2,json}'],
        // Шрифти лише для кирилиці й латиниці; деванагарі, грецька тощо не потрібні офлайн.
        globIgnores: ['**/*-{devanagari,greek,greek-ext,vietnamese}-*.woff2'],
        // PixiJS великий; дозволяємо кешувати бандли до 5 МБ.
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
  server: { host: true },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
