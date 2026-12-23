// Saved progress and custom levels, kept in localStorage.

import type { LevelJSON } from '../core/level';

export interface Progress {
  unlocked: Record<string, number>; // world id -> highest playable level index
  done: Record<string, number>; // seed -> best score
}

export interface CustomLevel {
  id: string;
  name: string;
  updated: number;
  level: LevelJSON;
}

const PROGRESS_KEY = 'lre.progress.v2';
const CUSTOM_KEY = 'lre.custom.v1';
const FIXES_KEY = 'lre.fixes.v1';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: progress just won't persist
  }
}

export function loadProgress(): Progress {
  const p = read<Progress>(PROGRESS_KEY, { unlocked: {}, done: {} });
  p.unlocked ??= {};
  p.done ??= {};
  return p;
}

export function saveProgress(p: Progress) {
  write(PROGRESS_KEY, p);
}

export function loadCustom(): CustomLevel[] {
  return read<CustomLevel[]>(CUSTOM_KEY, []);
}

export function saveCustom(list: CustomLevel[]) {
  write(CUSTOM_KEY, list);
}

export function upsertCustom(level: LevelJSON, id?: string): string {
  const list = loadCustom();
  const realId = id ?? `lvl-${Date.now().toString(36)}`;
  const existing = list.find((l) => l.id === realId);
  if (existing) {
    existing.level = level;
    existing.name = level.name;
    existing.updated = Date.now();
  } else list.unshift({ id: realId, name: level.name, updated: Date.now(), level });
  saveCustom(list);
  return realId;
}

export function deleteCustom(id: string) {
  saveCustom(loadCustom().filter((l) => l.id !== id));
}

// ---- campaign level fixes (developer mode): a hand-edited level replaces the generated one ----

/** Fixed campaign levels saved on this computer, keyed by level seed (e.g. "earth-12", "earth-iso-3"). */
export function loadFixes(): Record<string, LevelJSON> {
  return read<Record<string, LevelJSON>>(FIXES_KEY, {});
}

export function saveFix(seed: string, level: LevelJSON) {
  write(FIXES_KEY, { ...loadFixes(), [seed]: level });
}

export function deleteFix(seed: string) {
  const all = loadFixes();
  delete all[seed];
  write(FIXES_KEY, all);
}
