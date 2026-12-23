// List levels the warden-aware bot loses: npx tsx scripts/warden-fails.ts <world> [from] [to]
import { WORLDS, campaignLevel, simOptsFor, type Track } from '../src/game/campaign';
import { autoplay } from '../src/core/bot';

const [worldId, trackArg] = process.argv[2].split(':');
const wi = WORLDS.findIndex((w) => w.id === worldId);
const track = (trackArg ?? 'side') as Track;
const from = Number(process.argv[3] ?? 1), to = Number(process.argv[4] ?? WORLDS[wi].count[track]);
for (let i = from - 1; i < to; i++) {
  const { level, difficulty } = campaignLevel(wi, i, track);
  for (const seed of ['a', 'b', 'c']) {
    const r = autoplay(level, { wardens: true, ...simOptsFor(difficulty), seed, maxTime: 300 });
    if (!r.ok) console.log(`${i + 1}${seed} ${level.mode} wardens=${level.wardens.length}: ${r.reason} | ${r.trace.slice(-4).join(' | ')}`);
  }
}
