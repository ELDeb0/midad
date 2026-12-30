import type {AyahRecord, IntegrityReport} from '../types';

/**
 * Canonicalizes ayah content for deterministic checksum calculation.
 * Avoids mutable metadata (cachedAt) so re-fetched verified editions match identically.
 */
export function canonicalizeAyahPayload(
  editionId: string,
  ayahKey: string,
  textUthmani: string
): string {
  return `${editionId}|${ayahKey}|${textUthmani.normalize('NFC').trim()}`;
}

/**
 * Computes a lowercase hex SHA-256 digest using Web Crypto API when available,
 * with a pure TypeScript SHA-256-free FNV-1a 64-bit fallback only for legacy environments.
 */
export async function sha256Hex(payload: string): Promise<string> {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const encoder = new TextEncoder();
    const bytes = encoder.encode(payload);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return fallbackDeterministicDigest(payload);
}

/**
 * Deterministic 64-bit FNV-1a digest fallback (zero external dependencies)
 * used only when SubtleCrypto is unavailable (e.g., insecure HTTP test contexts).
 */
export function fallbackDeterministicDigest(payload: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const encoder = new TextEncoder();
  const bytes = encoder.encode(payload);
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= BigInt(bytes[i]);
    hash = BigInt.asUintN(64, hash * prime);
  }
  return `fnv64:${hash.toString(16).padStart(16, '0')}`;
}

/**
 * Computes the checksum for a single ayah record.
 */
export async function computeAyahChecksum(
  editionId: string,
  ayahKey: string,
  textUthmani: string
): Promise<string> {
  return sha256Hex(canonicalizeAyahPayload(editionId, ayahKey, textUthmani));
}

/**
 * Verifies a collection of stored AyahRecords against their stored SHA-256 checksums
 * and produces a composite edition/page integrity digest.
 */
export async function verifyAyahIntegrity(
  records: AyahRecord[],
  scope: IntegrityReport['scope'],
  targetId: string
): Promise<IntegrityReport> {
  if (records.length === 0) {
    return {
      scope,
      targetId,
      totalAyahsChecked: 0,
      validCount: 0,
      mismatchedKeys: [],
      digestSha256: '',
      verifiedAt: Date.now(),
      status: 'empty',
    };
  }

  const sorted = [...records].sort((a, b) => a.globalAyahNumber - b.globalAyahNumber);
  const mismatchedKeys: string[] = [];
  const compositeParts: string[] = [];

  for (const record of sorted) {
    const computed = await computeAyahChecksum(
      record.editionId,
      record.ayahKey,
      record.textUthmani
    );
    compositeParts.push(`${record.ayahKey}:${computed}`);
    if (record.checksumSha256 && record.checksumSha256 !== computed) {
      mismatchedKeys.push(record.ayahKey);
    }
  }

  const digestSha256 = await sha256Hex(compositeParts.join('\n'));
  const validCount = sorted.length - mismatchedKeys.length;

  return {
    scope,
    targetId,
    totalAyahsChecked: sorted.length,
    validCount,
    mismatchedKeys,
    digestSha256,
    verifiedAt: Date.now(),
    status: mismatchedKeys.length === 0 ? 'verified' : 'mismatch',
  };
}
