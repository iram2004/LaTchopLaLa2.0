import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Configuration PWA (manifest + service worker Workbox).
// Le plugin vite-plugin-pwa est charge s'il est installe ; sans lui, l'application
// fonctionne normalement mais n'est pas installable (aucun service worker genere).
const pwaOptions = {
  registerType: 'autoUpdate',
  includeAssets: ['latchoplala-logo.jpeg', 'icons/apple-touch-icon.png'],
  manifest: {
    name: 'LaTchopLaLa — Le bon goût, sans attendre',
    short_name: 'LaTchopLaLa',
    description: 'Commandez vos plats préférés et faites-vous livrer à Douala et Yaoundé.',
    lang: 'fr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  },
  workbox: {
    globPatterns: ['**/*.{js,css,html,svg,png,jpg,jpeg,webp}'],
    navigateFallback: '/index.html',
    navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//],
    runtimeCaching: [
      // Commandes, paiements, suivi : jamais en cache, toujours la donnee du serveur.
      { urlPattern: ({ url }) => url.pathname.startsWith('/api/'), handler: 'NetworkOnly' },
      {
        urlPattern: ({ url }) => url.pathname.startsWith('/uploads/'),
        handler: 'CacheFirst',
        options: {
          cacheName: 'photos-plats',
          expiration: { maxEntries: 100, maxAgeSeconds: 7 * 24 * 3600 },
        },
      },
      {
        urlPattern: ({ url }) => url.origin === 'https://images.unsplash.com',
        handler: 'StaleWhileRevalidate',
        options: {
          cacheName: 'images-illustrations',
          expiration: { maxEntries: 60, maxAgeSeconds: 30 * 24 * 3600 },
        },
      },
    ],
  },
};

async function loadPwaPlugin() {
  try {
    const { VitePWA } = await import('vite-plugin-pwa');
    return VitePWA(pwaOptions);
  } catch {
    console.warn(
      '[PWA] vite-plugin-pwa non installé : application non installable. ' +
        'Installez-le avec « npm install -D vite-plugin-pwa » pour activer la PWA.',
    );
    return null;
  }
}

export default defineConfig(async () => ({
  plugins: [react(), await loadPwaPlugin()].filter(Boolean),
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      '/uploads': 'http://localhost:4000',
    },
  },
}));
