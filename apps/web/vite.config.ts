import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const dossier = (relatif: string) => fileURLToPath(new URL(relatif, import.meta.url));

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // Service worker actif aussi en développement, pour tester l'installation sur téléphone.
      devOptions: { enabled: true },
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'iRAP Médenine',
        short_name: 'iRAP',
        description: 'Évaluation de la sécurité des routes (méthode iRAP) – collecte et validation',
        lang: 'fr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#12406b',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Les appels à l'API ne passent jamais par le cache de la PWA.
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  server: {
    host: true, // visible sur le réseau local (téléphone en Wi-Fi)
    port: 5173,
    proxy: { '/api': 'http://localhost:3000' },
    // Sans cette liste, Vite sert tout le dépôt à qui connaît l'adresse, data/photos compris, sans aucune connexion.
    fs: { allow: [dossier('.'), dossier('../../packages/shared'), dossier('../../node_modules')] },
    // Tunnels HTTPS pour tester la caméra et le GPS sur un vrai téléphone.
    allowedHosts: ['.trycloudflare.com', '.ngrok-free.app', '.ngrok.app'],
  },
});
