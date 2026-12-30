export interface ParsedAyahKey {
  surah: number;
  ayah: number;
}

export function parseAyahKey(key: string): ParsedAyahKey | null {
  const parts = key.split(':');
  if (parts.length !== 2) return null;
  const surah = Number(parts[0]);
  const ayah = Number(parts[1]);
  if (!Number.isInteger(surah) || !Number.isInteger(ayah) || surah < 1 || ayah < 1) {
    return null;
  }
  return {surah, ayah};
}

/**
 * Resolves a contiguous ordered list of ayah keys between startKey and endKey
 * based on the ordered list of loaded/available ayah keys.
 */
export function buildContiguousRange(
  startKey: string,
  endKey: string,
  orderedKeys: readonly string[]
): string[] {
  const iA = orderedKeys.indexOf(startKey);
  const iB = orderedKeys.indexOf(endKey);
  if (iA === -1 && iB === -1) return [];
  if (iA === -1) return [endKey];
  if (iB === -1) return [startKey];
  const from = Math.min(iA, iB);
  const to = Math.max(iA, iB);
  return orderedKeys.slice(from, to + 1);
}

/**
 * Steps cleanly to the previous (-1) or next (+1) ayah inside an ordered page/surah list.
 */
export function stepAyahKey(
  currentKey: string,
  direction: -1 | 1,
  orderedKeys: readonly string[]
): string | null {
  if (orderedKeys.length === 0) return null;
  const idx = orderedKeys.indexOf(currentKey);
  if (idx === -1) return orderedKeys[0];
  const target = idx + direction;
  if (target < 0 || target >= orderedKeys.length) return null;
  return orderedKeys[target];
}

/**
 * Formats a concise human-readable Arabic range label, e.g. "2:255" or "1:1–4".
 */
export function formatAyahRangeCode(keys: readonly string[]): string {
  if (keys.length === 0) return '';
  if (keys.length === 1) return keys[0];
  const first = parseAyahKey(keys[0]);
  const last = parseAyahKey(keys[keys.length - 1]);
  if (!first || !last) return `${keys[0]}–${keys[keys.length - 1]}`;
  if (first.surah === last.surah) {
    return `${first.surah}:${first.ayah}–${last.ayah}`;
  }
  return `${first.surah}:${first.ayah}–${last.surah}:${last.ayah}`;
}
