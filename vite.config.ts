import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const configDir = path.dirname(fileURLToPath(import.meta.url));

function cleanEnvValue(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim();
}

function loadFirebaseAppletFallback(): Record<string, string> {
  const result: Record<string, string> = {};
  const configPath = path.resolve(configDir, 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    try {
      const raw = fs.readFileSync(configPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          const cleaned = cleanEnvValue(v);
          if (cleaned) result[k] = cleaned;
        }
      }
    } catch {
      // Ignore malformed local JSON fallback
    }
  }

  const envMap: Array<[string, string[]]> = [
    ['apiKey', ['VITE_FIREBASE_API_KEY', 'FIREBASE_API_KEY']],
    ['authDomain', ['VITE_FIREBASE_AUTH_DOMAIN', 'FIREBASE_AUTH_DOMAIN']],
    ['projectId', ['VITE_FIREBASE_PROJECT_ID', 'FIREBASE_PROJECT_ID']],
    ['storageBucket', ['VITE_FIREBASE_STORAGE_BUCKET', 'FIREBASE_STORAGE_BUCKET']],
    ['messagingSenderId', ['VITE_FIREBASE_MESSAGING_SENDER_ID', 'FIREBASE_MESSAGING_SENDER_ID']],
    ['appId', ['VITE_FIREBASE_APP_ID', 'FIREBASE_APP_ID']],
    [
      'firestoreDatabaseId',
      [
        'VITE_FIREBASE_DATABASE_ID',
        'VITE_FIREBASE_FIRESTORE_DATABASE_ID',
        'FIREBASE_DATABASE_ID',
        'FIREBASE_FIRESTORE_DATABASE_ID',
      ],
    ],
    [
      'recaptchaSiteKey',
      ['VITE_FIREBASE_APPCHECK_SITE_KEY', 'FIREBASE_APPCHECK_SITE_KEY'],
    ],
  ];

  for (const [targetKey, candidates] of envMap) {
    if (result[targetKey]) continue;
    for (const envName of candidates) {
      const val = cleanEnvValue(process.env[envName]);
      if (val) {
        result[targetKey] = val;
        break;
      }
    }
  }

  return result;
}

export default defineConfig(() => {
  return {
    base: '/',
    build: {
      outDir: 'dist',
      sourcemap: false,
    },
    define: {
      __MIDAD_FIREBASE_FALLBACK__: JSON.stringify(loadFirebaseAppletFallback()),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: ['favicon.svg', 'icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png'],
        manifest: {
          id: '/',
          name: 'مِداد | Midad — المصحف الرقمي الهادئ',
          short_name: 'مِداد',
          description: 'مصحف رقمي هادئ يعمل دون اتصال، خالٍ من الإعلانات والتتبع، بروح الحبر والورق.',
          lang: 'ar',
          dir: 'rtl',
          theme_color: '#111312',
          background_color: '#111312',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          importScripts: ['/sw-notifications.js'],
          cleanupOutdatedCaches: true,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/assets\//,
            /\.(?:js|mjs|css|woff2?|ttf|eot|json|webmanifest|png|jpe?g|svg|webp|ico|xml|txt)$/i,
          ],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          runtimeCaching: [
            {
              urlPattern: ({request}) => request.mode === 'navigate',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'midad-app-shell',
                networkTimeoutSeconds: 3,
                expiration: {
                  maxEntries: 8,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              urlPattern: ({url}) => url.pathname.startsWith('/assets/'),
              handler: 'CacheFirst',
              options: {
                cacheName: 'midad-static-assets',
                expiration: {
                  maxEntries: 200,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'midad-google-fonts-css',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'midad-google-fonts-files',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/api\.(quran\.com|alquran\.cloud)\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'midad-quran-api',
                expiration: {
                  maxEntries: 1200,
                  maxAgeSeconds: 60 * 60 * 24 * 90,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: process.env.DISABLE_HMR !== 'true',
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(configDir, 'dist');
          const srcAssets = path.resolve(configDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react', 'zustand', 'dexie', 'framer-motion'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(configDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
