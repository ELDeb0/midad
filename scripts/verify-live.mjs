/**
 * Optional manual pre-launch live verification (NOT executed during Vercel builds).
 * Verifies live upstream Quran API completeness (114 Surahs / 6,236 Ayahs / 114:6)
 * and Al-Husary Al-Mu'allim audio stream reachability.
 */
import assert from 'node:assert/strict';

const QURAN_COM_BASE = 'https://api.quran.com/api/v4';
const HUSARY_BASE = 'https://everyayah.com/data/Husary_Muallim_128kbps';

async function checkJson(url) {
  const res = await fetch(url);
  assert.ok(res.ok, `HTTP ${res.status} for ${url}`);
  return res.json();
}

async function main() {
  console.log('=== Midad Live Upstream Verification ===');

  const chaptersJson = await checkJson(`${QURAN_COM_BASE}/chapters?language=ar`);
  const chapters = chaptersJson.chapters ?? [];
  assert.equal(chapters.length, 114, `Expected 114 chapters, got ${chapters.length}`);
  const totalVerses = chapters.reduce((acc, ch) => acc + Number(ch.verses_count || 0), 0);
  assert.equal(totalVerses, 6236, `Expected 6236 total verses, got ${totalVerses}`);
  console.log(`[PASS] Live chapters API: ${chapters.length} Surahs, ${totalVerses} Ayahs`);

  const s114Json = await checkJson(`${QURAN_COM_BASE}/verses/by_chapter/114?per_page=20&fields=text_uthmani`);
  const v114 = s114Json.verses ?? [];
  assert.equal(v114.length, 6, `Expected 6 ayahs for Surah 114, got ${v114.length}`);
  assert.equal(v114[5].verse_key, '114:6');
  console.log(`[PASS] Live Surah 114 API: 6 ayahs, last=${v114[5].verse_key} (${v114[5].text_uthmani})`);

  for (const file of ['001001.mp3', '002286.mp3', '018110.mp3', '114006.mp3']) {
    const url = `${HUSARY_BASE}/${file}`;
    const res = await fetch(url, {method: 'HEAD'});
    assert.ok(res.ok, `Audio unreachable (${res.status}): ${url}`);
    console.log(`[PASS] Live Husary stream ${file}: HTTP ${res.status} (${res.headers.get('content-type') || 'unknown'})`);
  }

  console.log('=== LIVE VERIFICATION PASSED ===');
}

main().catch((err) => {
  console.error('[LIVE VERIFY FAIL]', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
