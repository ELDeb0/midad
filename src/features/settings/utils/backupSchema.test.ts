import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MIDAD_BACKUP_SCHEMA_VERSION,
  createBackupFilename,
  validateBackupJson,
} from './backupSchema.ts';

test('createBackupFilename produces clean timestamped .json name', () => {
  const name = createBackupFilename(new Date(2026, 11, 28, 9, 5));
  assert.equal(name, 'midad-backup-20261228-0905.json');
});

test('validateBackupJson accepts valid Midad backup and summarizes counts', () => {
  const json = JSON.stringify({
    app: 'midad',
    schemaVersion: MIDAD_BACKUP_SCHEMA_VERSION,
    exportedAt: 1700000000000,
    data: {
      bookmarks: [{id: 'bm:1'}],
      silkRibbons: [],
      notes: [{id: 'n1'}, {id: 'n2'}],
      khatmaPlans: [{id: 'k1'}],
      hifzSrs: [{id: 'h1'}],
      settings: null,
    },
  });
  const res = validateBackupJson(json);
  assert.equal(res.valid, true);
  assert.deepEqual(res.summary, {
    bookmarks: 1,
    notes: 2,
    khatmaPlans: 1,
    hifzItems: 1,
    adhkarEntries: 0,
    prayerDays: 0,
  });
});

test('validateBackupJson rejects invalid JSON, foreign files, and future schema versions', () => {
  assert.equal(validateBackupJson('{bad').valid, false);
  assert.equal(validateBackupJson(JSON.stringify({app: 'other', schemaVersion: 1, data: {}})).valid, false);
  assert.equal(
    validateBackupJson(
      JSON.stringify({
        app: 'midad',
        schemaVersion: 99,
        data: {bookmarks: [], silkRibbons: [], notes: [], khatmaPlans: [], hifzSrs: [], settings: null},
      })
    ).valid,
    false
  );
});
