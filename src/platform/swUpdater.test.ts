import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  CHUNK_RELOAD_COOLDOWN_KEY,
  CHUNK_RELOAD_COOLDOWN_MS,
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
});
