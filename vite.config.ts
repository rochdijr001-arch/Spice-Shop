// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import type { Plugin } from "vite";
import { VitePWA, type VitePWAOptions } from "vite-plugin-pwa";

/**
 * vite-plugin-pwa expects one build. TanStack Start builds the client, the server and the
 * worker separately: generate the manifest and the service worker for the client build
 * only, inside the client output folder (wherever the hosting puts it).
 */
function clientPwa(options: Partial<VitePWAOptions>): Plugin[] {
  const plugins = VitePWA({
    ...options,
    integration: {
      configureOptions(viteConfig, opts) {
        opts.outDir = viteConfig.environments?.["client"]?.build?.outDir ?? viteConfig.build.outDir;
      },
    },
  });
  return plugins.map((plugin) =>
    plugin.name === "vite-plugin-pwa:build"
      ? { ...plugin, applyToEnvironment: (env) => env.name === "client" }
      : plugin,
  );
}

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    plugins: [
      // Installable app (PWA). The service worker keeps the app's files on the device so the
      // till opens without internet; sales made offline are handled by src/lib/offline.ts.
      // Registered by hand in src/routes/__root.tsx (the pages are server-rendered).
      clientPwa({
        injectRegister: false,
        registerType: "autoUpdate",
        includeAssets: ["favicon.ico", "apple-touch-icon.png", "pwa-icon.svg"],
        manifest: {
          id: "/",
          name: "Spice Shop — Caisse et stock",
          short_name: "Spice Shop",
          description: "Caisse, stock, crédits clients et rapports pour une boutique d'épices.",
          lang: "fr",
          start_url: "/",
          scope: "/",
          display: "standalone",
          orientation: "any",
          background_color: "#fbf6ee",
          theme_color: "#c2410c",
          categories: ["business", "productivity"],
          icons: [
            { src: "/pwa-192x192.png", sizes: "192x192", type: "image/png" },
            { src: "/pwa-512x512.png", sizes: "512x512", type: "image/png" },
            {
              src: "/maskable-512x512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable",
            },
          ],
        },
        workbox: {
          globPatterns: ["**/*.{js,css,ico,png,svg,webp,woff2}"],
          // Server-rendered pages: no index.html to fall back to; pages are cached as visited.
          navigateFallback: null,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          runtimeCaching: [
            {
              urlPattern: ({ request }) => request.mode === "navigate",
              handler: "NetworkFirst",
              options: {
                cacheName: "pages",
                networkTimeoutSeconds: 4,
                expiration: { maxEntries: 40 },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/,
              handler: "StaleWhileRevalidate",
              options: {
                cacheName: "fonts",
                expiration: { maxEntries: 30, maxAgeSeconds: 365 * 24 * 3600 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              // Product photos and shop logo (Supabase Storage, public bucket).
              urlPattern: /\/storage\/v1\/object\/public\/product-images\/.*/,
              handler: "CacheFirst",
              options: {
                cacheName: "images",
                expiration: { maxEntries: 400, maxAgeSeconds: 60 * 24 * 3600 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
      }),
    ],
  },
});
