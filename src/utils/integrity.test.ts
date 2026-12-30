import test from 'node:test';
import assert from 'node:assert/strict';
import type {AyahRecord} from '../types';
import {
  canonicalizeAyahPayload,
  computeAyahChecksum,
  verifyAyahIntegrity,
} from './integrity';

test('canonicalizeAyahPayload normalizes whitespace and NFC consistently', () => {
  const p1 = canonicalizeAyahPayload('hafs', '1:1', '  بِسْمِ ٱللَّهِ  ');
  const p2 = canonicalizeAyahPayload('hafs', '1:1', 'بِسْمِ ٱللَّهِ');
  assert.equal(p1, p2);
});

test('verifyAyahIntegrity validates intact records and flags tampering', async () => {
  const text = 'قُلْ هُوَ ٱللَّهُ أَحَدٌ';
  const checksum = await computeAyahChecksum('hafs', '112:1', text);
  const validRecord: AyahRecord = {
    id: 'hafs:112:1',
    editionId: 'hafs',
    ayahKey: '112:1',
    surahNumber: 112,
    ayahNumber: 1,
    globalAyahNumber: 6222,
    textUthmani: text,
    textNormalized: 'قل هو الله احد',
    pageNumber: 604,
    juzNumber: 30,
    hizbNumber: 60,
    rubElHizbNumber: 240,
    manzilNumber: 7,
    rukuNumber: 1,
    sajdah: null,
    source: 'seed-kfgqpc',
    checksumSha256: checksum,
    cachedAt: 1000,
  };

  const passReport = await verifyAyahIntegrity([validRecord], 'edition', 'hafs');
  assert.equal(passReport.status, 'verified');
  assert.equal(passReport.validCount, 1);
  assert.deepEqual(passReport.mismatchedKeys, []);
  assert.ok(passReport.digestSha256.length >= 16);

  const tampered: AyahRecord = {
    ...validRecord,
    textUthmani: 'قُلْ هُوَ ٱللَّهُ أَحَد', // altered character
  };
  const failReport = await verifyAyahIntegrity([tampered], 'edition', 'hafs');
  assert.equal(failReport.status, 'mismatch');
  assert.deepEqual(failReport.mismatchedKeys, ['112:1']);
});

test('verifyAyahIntegrity returns empty status when given zero records', async () => {
  const report = await verifyAyahIntegrity([], 'page', 'p99');
  assert.equal(report.status, 'empty');
  assert.equal(report.totalAyahsChecked, 0);
});
