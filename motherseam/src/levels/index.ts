// Every world's designed 2D chapters, in campaign order (keyed by world id).

import type { Chapter, Designed } from './design';
import { CH0 as JUNGLE_0 } from './jungle/ch00';
import { CH1 as JUNGLE_1 } from './jungle/ch01';
import { CH2 as JUNGLE_2 } from './jungle/ch02';
import { CH3 as JUNGLE_3 } from './jungle/ch03';
import { CH4 as JUNGLE_4 } from './jungle/ch04';
import { CH5 as JUNGLE_5 } from './jungle/ch05';
import { CH6 as JUNGLE_6 } from './jungle/ch06';
import { CH7 as JUNGLE_7 } from './jungle/ch07';
import { CH8 as JUNGLE_8 } from './jungle/ch08';
import { CH9 as JUNGLE_9 } from './jungle/ch09';
import { CH10 as JUNGLE_10 } from './jungle/ch10';
import { CH11 as JUNGLE_11 } from './jungle/ch11';
import { CH0 as TEMPLE_0 } from './temple/ch00';
import { CH1 as TEMPLE_1 } from './temple/ch01';
import { CH2 as TEMPLE_2 } from './temple/ch02';
import { CH3 as TEMPLE_3 } from './temple/ch03';
import { CH4 as TEMPLE_4 } from './temple/ch04';
import { CH5 as TEMPLE_5 } from './temple/ch05';
import { CH6 as TEMPLE_6 } from './temple/ch06';
import { CH7 as TEMPLE_7 } from './temple/ch07';
import { CH8 as TEMPLE_8 } from './temple/ch08';
import { CH9 as TEMPLE_9 } from './temple/ch09';
import { CH10 as TEMPLE_10 } from './temple/ch10';
import { CH0 as FOUNDRY_0 } from './foundry/ch00';
import { CH1 as FOUNDRY_1 } from './foundry/ch01';
import { CH2 as FOUNDRY_2 } from './foundry/ch02';
import { CH3 as FOUNDRY_3 } from './foundry/ch03';
import { CH4 as FOUNDRY_4 } from './foundry/ch04';
import { CH5 as FOUNDRY_5 } from './foundry/ch05';
import { CH6 as FOUNDRY_6 } from './foundry/ch06';
import { CH7 as FOUNDRY_7 } from './foundry/ch07';
import { CH8 as FOUNDRY_8 } from './foundry/ch08';
import { CH9 as FOUNDRY_9 } from './foundry/ch09';
import { CH10 as FOUNDRY_10 } from './foundry/ch10';
import { CH0 as FROST_0 } from './frost/ch00';
import { CH1 as FROST_1 } from './frost/ch01';
import { CH2 as FROST_2 } from './frost/ch02';
import { CH3 as FROST_3 } from './frost/ch03';
import { CH4 as FROST_4 } from './frost/ch04';
import { CH5 as FROST_5 } from './frost/ch05';
import { CH6 as FROST_6 } from './frost/ch06';
import { CH7 as FROST_7 } from './frost/ch07';
import { CH8 as FROST_8 } from './frost/ch08';
import { CH9 as FROST_9 } from './frost/ch09';
import { CH10 as FROST_10 } from './frost/ch10';

export const DESIGNED: Record<string, Chapter[]> = {
  earth: [JUNGLE_0, JUNGLE_1, JUNGLE_2, JUNGLE_3, JUNGLE_4, JUNGLE_5, JUNGLE_6, JUNGLE_7, JUNGLE_8, JUNGLE_9, JUNGLE_10, JUNGLE_11],
  water: [TEMPLE_0, TEMPLE_1, TEMPLE_2, TEMPLE_3, TEMPLE_4, TEMPLE_5, TEMPLE_6, TEMPLE_7, TEMPLE_8, TEMPLE_9, TEMPLE_10],
  fire: [FOUNDRY_0, FOUNDRY_1, FOUNDRY_2, FOUNDRY_3, FOUNDRY_4, FOUNDRY_5, FOUNDRY_6, FOUNDRY_7, FOUNDRY_8, FOUNDRY_9, FOUNDRY_10],
  air: [FROST_0, FROST_1, FROST_2, FROST_3, FROST_4, FROST_5, FROST_6, FROST_7, FROST_8, FROST_9, FROST_10],
};

/** A world's designed levels in order, chapter after chapter. */
export function designedLevels(world: string): Designed[] {
  return (DESIGNED[world] ?? []).flatMap((c) => c.levels);
}

/** The chapter a level falls in (by its place in the world). */
export function chapterOf(world: string, index: number): { chapter: Chapter; number: number } | null {
  let n = index;
  const chapters = DESIGNED[world] ?? [];
  for (let c = 0; c < chapters.length; c++) {
    if (n < chapters[c].levels.length) return { chapter: chapters[c], number: c + 1 };
    n -= chapters[c].levels.length;
  }
  return null;
}
