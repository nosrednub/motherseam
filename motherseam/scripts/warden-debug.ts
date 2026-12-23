// Debug one level with the warden-aware bot: npx tsx scripts/warden-debug.ts <world> <level>
import { WORLDS, campaignLevel, simOptsFor, type Track } from '../src/game/campaign';
import { autoplay } from '../src/core/bot';

const [worldId, trackArg] = process.argv[2].split(':');
const wi = WORLDS.findIndex((w) => w.id === worldId);
const track = (trackArg ?? 'side') as Track;
const i = Number(process.argv[3]) - 1;
const { level, difficulty } = campaignLevel(wi, i, track);
if (level.mode === 'side') {
  const j = level.toJSON();
  const rows = j.layers[0].map((r) => r.split(''));
  j.gold.forEach(([x, y]) => (rows[y][x] = '$'));
  j.wardens.forEach(([x, y]) => (rows[y][x] = 'M'));
  rows[j.player[1]][j.player[0]] = 'P';
  console.log(rows.map((r, k) => String(k).padStart(2) + ' ' + r.join('')).join('\n'));
}
const r = autoplay(level, {
  wardens: true,
  ...simOptsFor(difficulty),
  maxTime: 300,
  seed: process.argv[5] ?? undefined,
  onTick: (s) => {
    if (process.argv[4] && Math.round(s.time * 60) % 6 === 0)
      console.log(s.time.toFixed(2), 'P', s.player.x, s.player.y, s.player.z, s.wardens.map((m) => `M${m.x},${m.y}${m.trapped > 0 ? 'T' : ''}${m.alive ? '' : 'x'}`).join(' '));
  },
});
console.log(r.ok, r.reason, 'traps', r.traps, '\n' + r.trace.slice(-15).join('\n'));
