import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEveryAyahUrl,
  buildSurahStreamUrl,
  normalizeHttpsServerUrl,
  reciterCatalog,
  VERIFIED_AYAH_SYNCED_RECITERS,
} from './reciterCatalog';
import {audioRepository} from './audioRepository';
import {groupRecitersByBaseName} from '../features/audio/utils/reciterSearch';

test('normalizeHttpsServerUrl upgrades http://, collapses duplicate slashes, and enforces trailing slash', () => {
  assert.equal(
    normalizeHttpsServerUrl('http://cdn.mp3quran.net/audio//islam-sobhi/r1'),
    'https://cdn.mp3quran.net/audio/islam-sobhi/r1/'
  );
  assert.equal(
    normalizeHttpsServerUrl('https://server8.mp3quran.net/afs///'),
    'https://server8.mp3quran.net/afs/'
  );
  assert.equal(
    normalizeHttpsServerUrl('//cdn.mp3quran.net/audio/hazza-balushi/r1/'),
    'https://cdn.mp3quran.net/audio/hazza-balushi/r1/'
  );
  assert.equal(normalizeHttpsServerUrl(''), null);
  assert.equal(normalizeHttpsServerUrl('ftp://example.com/a'), null);
});

test('buildSurahStreamUrl produces clean 3-digit padded MP3 URLs with no double slashes', () => {
  assert.equal(
    buildSurahStreamUrl('https://cdn.mp3quran.net/audio/islam-sobhi/r1///', 1),
    'https://cdn.mp3quran.net/audio/islam-sobhi/r1/001.mp3'
  );
  assert.equal(
    buildSurahStreamUrl('https://cdn.mp3quran.net/audio/islam-sobhi/r1', 114),
    'https://cdn.mp3quran.net/audio/islam-sobhi/r1/114.mp3'
  );
});

test('buildEveryAyahUrl enforces exact SSSAAA.mp3 zero-padding and never emits 1:1.mp3', () => {
  assert.equal(
    buildEveryAyahUrl('Alafasy_128kbps', 1, 1),
    'https://everyayah.com/data/Alafasy_128kbps/001001.mp3'
  );
  assert.equal(
    buildEveryAyahUrl('/Warsh/warsh_ibrahim_aldosary_128kbps/', 114, 6),
    'https://everyayah.com/data/Warsh/warsh_ibrahim_aldosary_128kbps/114006.mp3'
  );
  assert.equal(
    buildEveryAyahUrl('https://verses.quran.com/Alafasy/mp3/', 2, 255),
    'https://verses.quran.com/Alafasy/mp3/002255.mp3'
  );
});

test('all 46 verified EveryAyah reciters preserve their real bitrate suffix and never 404 via _64kbps rewrite', () => {
  assert.equal(VERIFIED_AYAH_SYNCED_RECITERS.length, 46);
  for (const r of VERIFIED_AYAH_SYNCED_RECITERS) {
    const track = audioRepository.resolveAyahTrack(1, 1, r.id, r.defaultBitrate);
    assert.ok(track.url.endsWith(`/${r.providerPath}/001001.mp3`), `Unexpected URL for ${r.id}: ${track.url}`);
    assert.equal(track.url.includes('1:1.mp3'), false);
    assert.equal(track.url.startsWith('https://'), true);
    // Low-bitrate classics must keep their exact folders
    if (r.id === 'banna') assert.ok(track.url.includes('Mahmoud_Ali_Al_Banna_32kbps'));
    if (r.id === 'ghamadi') assert.ok(track.url.includes('Ghamadi_40kbps'));
    if (r.id === 'mustafa-ismail') assert.ok(track.url.includes('Mustafa_Ismail_48kbps'));
    if (r.id === 'akhdar') assert.ok(track.url.includes('Ibrahim_Akhdar_32kbps'));
    if (r.id === 'nabil-rifai') assert.ok(track.url.includes('Nabil_Rifa3i_48kbps'));
    if (r.id === 'parhizgar') assert.ok(track.url.includes('Parhizgar_48kbps'));
  }
  // abdulbasit mujawwad must NOT advertise broken 64kbps folder
  const ab = reciterCatalog.getById('abdulbasit');
  assert.deepEqual(ab.availableBitrates, [128]);
});

test('resolveSurahStreamUrl strictly rejects missing Surahs on partial MP3Quran moshafs', () => {
  const partial = reciterCatalog.list().find((r) => r.provider === 'mp3quran' && (r.surahTotal ?? 114) < 114);
  assert.ok(partial && partial.surahList);
  const missingSurah = Array.from({length: 114}, (_, i) => i + 1).find(
    (s) => !partial.surahList!.includes(s)
  );
  assert.ok(missingSurah);
  assert.equal(reciterCatalog.resolveSurahStreamUrl(partial, missingSurah), null);
  const presentSurah = partial.surahList[0];
  const url = reciterCatalog.resolveSurahStreamUrl(partial, presentSurah);
  assert.ok(url && url.startsWith('https://') && url.endsWith(`/${String(presentSurah).padStart(3, '0')}.mp3`));
});

test('core iconic reciters include verified HTTPS alternate mirrors without known dead endpoints', () => {
  const alafasyMirrors = reciterCatalog.resolveMirrorUrls(reciterCatalog.getById('alafasy'), 1, 1);
  assert.ok(alafasyMirrors.some((u) => u.includes('verses.quran.com/Alafasy/mp3/001001.mp3')));
  assert.ok(alafasyMirrors.some((u) => u.includes('cdn.islamic.network/quran/audio/128/ar.alafasy/1.mp3')));

  const abMirrors = reciterCatalog.resolveMirrorUrls(reciterCatalog.getById('abdulbasit'), 1, 1);
  assert.ok(abMirrors.some((u) => u.includes('verses.quran.com/AbdulBaset/Mujawwad/mp3/001001.mp3')));
  assert.equal(abMirrors.some((u) => u.includes('ar.abdulbasitmujawwad')), false);

  const husaryMirrors = reciterCatalog.resolveMirrorUrls(reciterCatalog.getById('husary'), 1, 1);
  assert.ok(husaryMirrors.some((u) => u.includes('cdn.islamic.network/quran/audio/128/ar.husary/1.mp3')));
  assert.equal(husaryMirrors.some((u) => u.includes('verses.quran.com/Husary/mp3')), false);
});

test('groupRecitersByBaseName sorts temporarily unavailable reciters below healthy ones', () => {
  const sample = [
    reciterCatalog.getById('alafasy'),
    reciterCatalog.getById('husary'),
    reciterCatalog.getById('minshawi'),
  ];
  const groups = groupRecitersByBaseName(
    sample,
    new Set(['alafasy']),
    new Set(),
    new Set(['alafasy'])
  );
  assert.equal(groups[groups.length - 1].primaryVariant.id, 'alafasy');
  assert.equal(groups[groups.length - 1].isUnavailable, true);
});
