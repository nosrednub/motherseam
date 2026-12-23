// A big 2D level of any size, for proving the sim, solver, bot and views work past 28 x 16.
// A switchback tower: floors every four rows joined by ladders at alternate ends, each floor
// split by a gap with a rope over it, gold along every floor, and the door at the top.

/** The map as levelFromRows rows. `wardens` puts a chaser on every other floor (for looking at it in the game). */
export function bigRows(w: number, h: number, opts: { wardens?: boolean } = {}): string[] {
  const g = Array.from({ length: h }, () => Array<string>(w).fill(' '));
  for (let x = 0; x < w; x++) g[h - 1][x] = '@';
  // the solid row of each floor, bottom up; you walk on the row above it
  const floors: number[] = [];
  for (let y = h - 1; y >= 3; y -= 4) floors.push(y);
  const ladderX = (k: number) => (k % 2 === 0 ? w - 3 : 2);
  for (let k = 0; k + 1 < floors.length; k++) {
    const upper = floors[k + 1];
    for (let x = 0; x < w; x++) g[upper][x] = '#';
    // a gap in the middle of the floor, with a rope to cross it by
    const mid = Math.floor(w / 2);
    for (let x = mid - 2; x <= mid + 2; x++) {
      g[upper][x] = ' ';
      g[upper - 1][x] = '-';
    }
    const lx = ladderX(k);
    for (let y = upper - 1; y <= floors[k] - 1; y++) g[y][lx] = 'H';
  }
  // gold along every floor, clear of ladders and ropes
  floors.forEach((fy, k) => {
    const row = fy - 1;
    for (let x = 5; x < w - 4; x += 9) if (g[row][x] === ' ' && g[fy][x] !== ' ') g[row][x] = '$';
    if (opts.wardens && k % 2 === 1) {
      const mx = Math.floor(w / 2) + (k % 4 === 1 ? 8 : -8);
      if (g[row][mx] === ' ' && g[fy][mx] !== ' ') g[row][mx] = 'M';
    }
  });
  // the door at the far end of the top floor from where its ladder arrives
  const top = floors[floors.length - 1] - 1;
  const arrive = ladderX(floors.length - 2);
  const ex = arrive < w / 2 ? w - 2 : 1;
  g[top][ex] = 'E';
  g[h - 2][1] = 'P';
  return g.map((r) => r.join(''));
}
