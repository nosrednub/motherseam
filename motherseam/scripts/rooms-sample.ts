// Sample generated side levels: how many come from puzzle rooms, their thinking score, and build time.
// npx tsx scripts/rooms-sample.ts [count] [theme]
import { Rng } from '@games/engine';
import { generate, puzzleTarget } from '../src/core/generator';
import { puzzleStats } from '../src/core/solver';
import { buildRoomLevel } from '../src/core/rooms';
import type { Level } from '../src/core/level';

function toRows(lv: Level): string[] {
  const rows = lv.toJSON().layers[0].map((r) => [...r]);
  for (let i = 0; i < lv.gold.length; i++) if (lv.gold[i]) rows[Math.floor(i / lv.w) % lv.h][i % lv.w] = '$';
  for (const m of lv.wardens) rows[m.y][m.x] = 'M';
  rows[lv.player.y][lv.player.x] = 'P';
  return rows.map((r) => r.join(''));
}

const n = Number(process.argv[2] ?? 6);
const theme = (process.argv[3] ?? 'jungle') as 'jungle';
for (const diff of [0.05, 0.3, 0.6, 0.9]) {
  let rooms = 0, total = 0, score = 0;
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    const lv = generate({ theme, mode: 'side', difficulty: diff, seed: `sample-${diff}-${i}`, hazard: 1, stone: 1 });
    total++;
    if (lv.w === 28 && lv.h === 16 && lv.name !== 'Fallback') {
      const st = puzzleStats(lv);
      score += st.score;
      if (i === 0) console.log(toRows(lv).join('\n'), '\n', st.digGold.length, 'dig gold,', st.oneWay, 'one-way,', st.traps, 'traps');
    }
    rooms++;
  }
  console.log(`diff ${diff}: target ${puzzleTarget(diff).toFixed(1)}, mean score ${(score / rooms).toFixed(2)}, ${((performance.now() - t0) / n).toFixed(0)} ms/level`);
}
// raw room-builder yield
let ok = 0;
const rng = new Rng('yield');
for (let i = 0; i < 200; i++) if (buildRoomLevel(rng, theme, 0.5, { crumble: true, trap: true, lava: false, water: false, fans: false })) ok++;
console.log('room builder yield at 0.5:', ok, '/ 200');
