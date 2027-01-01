import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CHUNK_RELOAD_COOLDOWN_KEY,
  CHUNK_RELOAD_COOLDOWN_MS,
  UPDATE_FAILURE_RECOVERY_MS,
  UPDATE_FALLBACK_TIMEOUT_MS,
  UPDATING_FLAG_KEY,
  UPDATING_OVERLAY_ID,
  buildCleanUpdateUrl,
  canAttemptChunkReload,
  isAppShellCacheName,
  isChunkLoadError,
} from './swUpdater';

describe('swUpdater safety guarantees', () => {
  it('deletes ONLY obsolete app-shell caches and NEVER touches Quran/Audio/Tafsir/Font caches', () => {
    assert.equal(isAppShellCacheName('workbox-precache-v2-https://midad.app/'), true);
    assert.equal(isAppShellCacheName('midad-app-shell'), true);
    assert.equal(isAppShellCacheName('midad-static-assets'), true);

    assert.equal(isAppShellCacheName('midad-quran-api'), false);
    assert.equal(isAppShellCacheName('midad-audio-cache-v1'), false);
    assert.equal(isAppShellCacheName('midad-tafsir-offline'), false);
    assert.equal(isAppShellCacheName('midad-google-fonts-files'), false);
    assert.equal(isAppShellCacheName('midad-translation-en'), false);
  });

  it('detects stale dynamic import / chunk load errors across browsers', () => {
    assert.equal(isChunkLoadError(new Error('Failed to fetch dynamically imported module: /assets/Foo.js')), true);
    assert.equal(isChunkLoadError(new Error('Importing a module script failed.')), true);
    const e = new Error('loading chunk 12 failed');
    e.name = 'ChunkLoadError';
    assert.equal(isChunkLoadError(e), true);
    assert.equal(isChunkLoadError(new Error('Network offline')), false);
  });

  it('builds one-shot ?v_upd=<ts> update URL preserving path and hash', () => {
    const out = buildCleanUpdateUrl('https://midad.app/read/page/2?foo=1#ayah', 1700000000000);
    assert.equal(out, 'https://midad.app/read/page/2?foo=1&v_upd=1700000000000#ayah');
  });

  it('enforces 30s sessionStorage cooldown to prevent reload loops', () => {
    const store = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    const t0 = 1_000_000;
    assert.equal(canAttemptChunkReload(fakeStorage, t0), true);
    fakeStorage.setItem(CHUNK_RELOAD_COOLDOWN_KEY, String(t0));
    assert.equal(canAttemptChunkReload(fakeStorage, t0 + 5_000), false);
    assert.equal(canAttemptChunkReload(fakeStorage, t0 + CHUNK_RELOAD_COOLDOWN_MS + 1), true);
  });

  it('locks required pure-DOM overlay ID, loop flag, and 3s/8s recovery timeouts', () => {
    assert.equal(UPDATING_OVERLAY_ID, 'midad-updating-overlay');
    assert.equal(UPDATING_FLAG_KEY, 'midad:updating_ts');
    assert.equal(UPDATE_FALLBACK_TIMEOUT_MS, 3000);
    assert.equal(UPDATE_FAILURE_RECOVERY_MS, 8000);
  });

  it('ships inline zero-React splash and boot watchdog directly inside index.html', () => {
    const html = fs.readFileSync('index.html', 'utf8');
    assert.ok(html.includes('id="midad-boot-splash"'));
    assert.ok(html.includes('جاري تحميل المصحف...'));
    assert.ok(html.includes('window.__MIDAD_MOUNTED__ = false'));
    assert.ok(html.includes('id="midad-watchdog-reload"'));
    assert.ok(html.includes('9000'));
  });

  it('prevents vercel.json from rewriting missing static assets to /index.html', () => {
    const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8')) as {
      headers: Array<{source: string; headers: Array<{key: string; value: string}>}>;
      rewrites: Array<{source: string; destination: string}>;
    };
    const rewriteSrc = vercel.rewrites[0]?.source ?? '';
    for (const ext of ['js', 'mjs', 'css', 'woff2', 'svg', 'png', 'webp', 'json', 'xml', 'txt']) {
      assert.ok(rewriteSrc.includes(ext) || (ext === 'woff2' && rewriteSrc.includes('woff2?')), `Missing ${ext} exclusion`);
    }
    const noCacheHeader = vercel.headers.find((h) => h.source.includes('sw\\.js'));
    assert.ok(noCacheHeader?.headers.some((x) => x.key === 'Cache-Control' && x.value.includes('no-store')));
  });
});
