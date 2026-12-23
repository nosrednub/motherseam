// Difficulty curve: run the warden-aware bot over every campaign level and report win rates.
// Usage: npx tsx scripts/warden-curve.ts
import { WORLDS, TRACKS, TRACK_NAMES } from '../src/game/campaign';
import { measureCurve, worldRate } from '../test/curve';

const t0 = performance.now();
const bands = measureCurve();
for (const track of TRACKS) {
  console.log(`=== ${TRACK_NAMES[track]} track ===`);
  for (const w of WORLDS) {
    console.log(`${w.name}  (avg ${Math.round(worldRate(bands, w.id, track) * 100)}%)`);
    for (const b of bands.filter((x) => x.world === w.id && x.track === track))
      console.log(`  ${String(b.from).padStart(2)}-${String(b.to).padEnd(2)} win ${String(Math.round((b.wins / b.runs) * 100)).padStart(3)}%  ${JSON.stringify(b.causes)}`);
  }
}
console.log(`(${((performance.now() - t0) / 1000).toFixed(1)}s)`);
