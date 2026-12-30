import rawDataset from '../../../data/mutashabihat.json';

export interface MutashabihatAyahEntry {
  ayahKey: string;
  surahNameAr: string;
  pageNumber: number;
  textUthmani: string;
}

export interface MutashabihatGroup {
  id: string;
  titleAr: string;
  noteAr: string;
  ayahs: MutashabihatAyahEntry[];
}

export const MUTASHABIHAT_COVERAGE_NOTE_AR: string = rawDataset.coverageNoteAr;

const GROUPS: MutashabihatGroup[] = rawDataset.groups as MutashabihatGroup[];

const AYAH_INDEX = new Map<string, MutashabihatGroup[]>();
for (const group of GROUPS) {
  for (const entry of group.ayahs) {
    const existing = AYAH_INDEX.get(entry.ayahKey) ?? [];
    existing.push(group);
    AYAH_INDEX.set(entry.ayahKey, existing);
  }
}

export function getMutashabihatForAyah(ayahKey: string): MutashabihatGroup[] {
  return AYAH_INDEX.get(ayahKey) ?? [];
}

export function hasMutashabihat(ayahKey: string): boolean {
  return AYAH_INDEX.has(ayahKey);
}

export function listAllMutashabihatGroups(): readonly MutashabihatGroup[] {
  return GROUPS;
}
