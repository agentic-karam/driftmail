import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  server: { proxy: { "/api": "http://localhost:8787" } },
  preview: { proxy: { "/api": "http://localhost:8787" } },
  build: { target: "es2020", sourcemap: true, chunkSizeWarningLimit: 1600 },
  plugins: [
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "script-defer",
      includeAssets: ["icons/apple-touch-icon.png"],
      manifest: {
        name: "Driftmail",
        short_name: "Driftmail",
        description: "An asynchronous message-in-a-bottle roguelite.",
        theme_color: "#06121F",
        background_color: "#06121F",
        display: "standalone",
        orientation: "any",
        start_url: "/",
        scope: "/",
        categories: ["games"],
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // Precache the whole shell including the lazy Phaser chunk, so offline practice runs work.
        globPatterns: ["**/*.{js,css,html,png,svg,webmanifest}"],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          { urlPattern: /\/api\/leaderboards/, handler: "StaleWhileRevalidate", options: { cacheName: "boards" } },
        ],
      },
    }),
  ],
});
