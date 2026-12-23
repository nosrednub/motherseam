// Print a 2D campaign level as text: npx tsx scripts/show-level.ts <world> <level number>
import { campaignLevel, WORLDS } from '../src/game/campaign';
const [w, i] = process.argv.slice(2).map(Number);
const lv = campaignLevel(w, i - 1, 'side').level;
const rows = lv.toJSON().layers[0].map((r) => [...r]);
for (let k = 0; k < lv.gold.length; k++) if (lv.gold[k]) rows[Math.floor(k / lv.w) % lv.h][k % lv.w] = '$';
for (const m of lv.wardens) rows[m.y][m.x] = m.kind![0].toUpperCase();
rows[lv.player.y][lv.player.x] = 'P';
console.log(WORLDS[w].id, i, lv.name); console.log(rows.map((r, y) => String(y).padStart(2) + ' ' + r.join('')).join('\n'));
