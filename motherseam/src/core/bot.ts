// Autoplay bot: plays a level through the real simulation (not the solver's model) using the
// solver's movement graph to plan. If it finishes, the level is genuinely beatable.
// With wardens on, it plays like a cautious human: routes around wardens, digs traps for ones
// walking toward it on a brick floor, runs across trapped ones, and dodges when cornered.

import { Level, T, POWER } from './level';
import { S, support, forEachMove, isPassable } from './rules';
import { Sim, BREATH_MAX, type Key, type PlayerInput } from './sim';
import { buildGraph, reach, solve, triggerSpots, withReachableTriggersFired, DIG, type Graph } from './solver';

export interface AutoResult {
  ok: boolean;
  reason: string;
  time: number;
  /** Moves that had to bypass the keyboard mapping (a sign the controls can't express a path). */
  ambiguous: string[];
  /** The last few decisions, for debugging a failure. */
  trace: string[];
  /** Wardens the bot trapped in holes. */
  traps: number;
}

interface Step {
  to: number;
  dig: boolean;
  /** Which kind of dig (DIG), when `dig`. */
  kind: number;
}

export function autoplay(
  level: Level,
  opts: { wardens?: boolean; wardenSlow?: number; wardenSmart?: number; seed?: string; maxTime?: number; dt?: number; onTick?: (sim: Sim) => void; /** A designed level's reference route: gold to take, and places to stand (to sink through a cracked floor, say), in order. */ order?: [number, number, number][] } = {},
): AutoResult {
  const lv = level.clone();
  if (!opts.wardens) lv.wardens = [];
  const sim = new Sim(lv, { wardenSlow: opts.wardenSlow, wardenSmart: opts.wardenSmart, seed: opts.seed });
  // the bot doesn't plan on sinking through cracked floors (see sinkStep for when it has to)
  /** Levels with thick brick to get through: plan deep digs too. */
  const deep = level.mode === 'side' && !!solve(level).needsDeep;
  let g = buildGraph(level, true, false, deep);
  /** For choosing targets: the map as it would be with every lever we can get to pulled (a gate is only shut for now). */
  const planGraph = (l: Level) => {
    const fired = withReachableTriggersFired(l, deep);
    return fired ? buildGraph(fired, true, false, deep) : null;
  };
  let gPlan = planGraph(level) ?? g;
  const { w, h } = level;
  const dt = opts.dt ?? 1 / 60;
  const maxTime = opts.maxTime ?? 400;
  const idx = (x: number, y: number, z: number) => (z * h + y) * w + x;
  const xyz = (i: number) => ({ x: i % w, y: Math.floor(i / w) % h, z: Math.floor(i / (w * h)) });
  let reachCache = new Map<number, Uint8Array>();
  /** Re-plan on the live map after phase blocks change (holes count as the bricks they'll become). */
  const snapshot = () => {
    const snap = sim.lv.clone();
    for (let i = 0; i < snap.tiles.length; i++) if (snap.tiles[i] === T.HOLE) snap.tiles[i] = T.BRICK;
    return snap;
  };
  /** The map with sinking through cracked floors allowed, built only when nothing else gets us on. */
  let gSink: Graph | null = null;
  const rebuild = () => {
    const snap = snapshot();
    g = buildGraph(snap, true, false, deep);
    gPlan = planGraph(snap) ?? g;
    gSink = null;
    reachCache = new Map();
  };
  const usedByBot = new Set<number>();
  /**
   * A lever, switch or plate we haven't tried yet: true if we just used it, else the first step toward one
   * (null if there's none to go for). Timed levers can be pulled again once they've run out.
   */
  const tryTrigger = (input: PlayerInput, cur: number): true | Step | null => {
    const spots = triggerSpots(sim.lv).filter(
      (s) => (sim.lv.tiles[s.trigger] === T.LEVER || !usedByBot.has(s.trigger)) && !sim.isTriggerUsed(s.trigger) && sim.leverTime(s.trigger) <= 0,
    );
    if (!spots.length) return null;
    const here = spots.find((s) => s.spot === cur && s.face);
    const p = sim.player;
    if (here) {
      const [dx, dz] = here.face!;
      if (p.fdx !== dx || p.fdz !== dz) input.turn = keyFor(sim.mode, dx, 0, dz);
      input.use = true;
      usedByBot.add(here.trigger);
      note('use trigger');
      return true;
    }
    const step = firstStep(g, cur, new Set(spots.map((s) => s.spot)));
    if (step) note('-> trigger');
    return step;
  };
  const reachOf = (i: number) => {
    let r = reachCache.get(i);
    if (!r) reachCache.set(i, (r = reach(gPlan, i)));
    return r;
  };
  const exits: number[] = [];
  for (let i = 0; i < g.n; i++) if (level.tiles[i] === T.EXIT) exits.push(i);

  const ambiguous: string[] = [];
  let lastWait = '';
  /** Record why we're standing still (only when the reason changes, to keep the trace readable). */
  const wait = (why: string) => {
    if (why !== lastWait) note(`wait (${why})`);
    lastWait = why;
  };
  const trace: string[] = [];
  const note = (msg: string) => {
    trace.push(`${sim.time.toFixed(2)} ${fmt(sim.player)} ${msg}`);
    if (trace.length > 30) trace.shift();
  };
  let failure = '';
  /** The rest of a multi-dig move under way: each step is a dig or a move, taken from a known cell. */
  let macro: { act: 'dig' | 'move' | 'dive'; d: [number, number]; at: number }[] = [];
  let deathCause = '';
  let lastCell = -1;
  let lastChange = 0;
  let traps = 0;
  let blockedSince = -1;
  let distField: Int16Array = new Int16Array(g.n);

  /** Steps each cell is from the nearest free warden (trapped wardens count once they're about to climb out). */
  const wardenDistances = (): Int16Array => {
    const dist = new Int16Array(g.n).fill(999);
    const q: number[] = [];
    const seed = (x: number, y: number, z: number) => {
      if (!sim.lv.inside(x, y, z)) return;
      const i = idx(x, y, z);
      if (dist[i] === 0) return;
      dist[i] = 0;
      q.push(i);
    };
    // blind/walking wardens only threaten the path ahead of them (you can follow right behind a blue warden)
    const tracked: [number, number][] = [];
    for (const m of sim.wardens) {
      if (!m.alive) continue;
      if (m.trapped > 0) {
        if (m.trapped < 0.5) seed(m.x, m.y - 1, m.z);
        continue;
      }
      if (m.wardenKind === 'patrol' || (m.wardenKind === 'wanderer' && !m.chasing)) {
        let { x, y, z, fdx, fdz } = m;
        tracked.push([idx(x, y, z), 0]);
        if (m.moving) tracked.push([idx(m.fx, m.fy, m.fz), 0]);
        for (let k = 1; k <= 3; k++) {
          const mv = sim.patrolMove(x, y, z, fdx, fdz);
          if (!mv) break;
          x += mv[0]; y += mv[1]; z += mv[2];
          if (mv[0] || mv[2]) { fdx = mv[0]; fdz = mv[2]; }
          if (sim.lv.inside(x, y, z)) tracked.push([idx(x, y, z), k]);
        }
        continue;
      }
      seed(m.x, m.y, m.z);
      if (m.moving) seed(m.fx, m.fy, m.fz);
    }
    for (const [i, d] of tracked) dist[i] = Math.min(dist[i], d);
    const blocked = (x: number, y: number, z: number) => sim.isDeadly(x, y, z);
    for (let qi = 0; qi < q.length; qi++) {
      const c = q[qi];
      if (dist[c] >= 12) continue;
      const { x, y, z } = xyz(c);
      forEachMove(sim, x, y, z, blocked, (nx, ny, nz) => {
        const j = idx(nx, ny, nz);
        if (dist[j] <= dist[c] + 1) return;
        dist[j] = dist[c] + 1;
        q.push(j);
      });
    }
    return dist;
  };

  /** When we first found ourselves standing on a warden's head (-1: we aren't). */
  let headSince = -1;
  /** When we first held off a deep dig because of a warden (-1: we haven't). */
  let deepWait = -1;
  /** Could a free warden walk to this cell within so many seconds? */
  const wardenArrives = (cell: number, seconds: number): boolean => {
    const steps = Math.ceil(seconds / 0.21);
    const dist = new Map<number, number>();
    const q: number[] = [];
    for (const m of sim.wardens) if (m.alive && m.trapped <= 0) { const i = idx(m.x, m.y, m.z); dist.set(i, 0); q.push(i); }
    for (let qi = 0; qi < q.length; qi++) {
      const c = q[qi];
      if (c === cell) return true;
      if (dist.get(c)! >= steps) continue;
      const { x, y, z } = xyz(c);
      forEachMove(sim, x, y, z, (a, b, d) => sim.isDeadly(a, b, d), (nx, ny, nz) => {
        const j = idx(nx, ny, nz);
        if (!dist.has(j)) { dist.set(j, dist.get(c)! + 1); q.push(j); }
      });
    }
    return false;
  };

  /** Dig a hole in front of a warden walking toward us along a brick floor. */
  const tryTrap = (input: PlayerInput): boolean => {
    const p = sim.player;
    const st = support(sim, p.x, p.y, p.z);
    if (st !== S.STAND && st !== S.LADDER) return false;
    for (const m of sim.wardens) {
      if (!m.alive || m.trapped > 0 || m.y !== p.y) continue;
      if (m.moving && m.fy !== m.y) continue;
      let dx = 0, dz = 0, gap = 0;
      if (m.z === p.z && m.x !== p.x) { dx = Math.sign(m.x - p.x); gap = Math.abs(m.x - p.x); }
      else if (sim.mode === 'iso' && m.x === p.x && m.z !== p.z) { dz = Math.sign(m.z - p.z); gap = Math.abs(m.z - p.z); }
      else continue;
      if (gap < 2 || gap > 10) continue;
      // the warden has to be able to walk straight at us
      let clear = true;
      for (let k = 1; k < gap; k++) {
        const cx = p.x + dx * k, cz = p.z + dz * k;
        if (sim.lv.get(cx, p.y, cz) !== T.EMPTY || support(sim, cx, p.y, cz) !== S.STAND) clear = false;
      }
      if (!clear || !sim.canDigAt(p, dx, dz)) continue;
      if (sim.mode === 'iso') {
        if (p.fdx !== dx || p.fdz !== dz) input.turn = keyFor('iso', dx, 0, dz);
        input.digLeft = true;
      } else {
        input.digLeft = dx < 0;
        input.digRight = dx > 0;
      }
      traps++;
      note(`trap toward ${dx},${dz}`);
      return true;
    }
    return false;
  };

  /** Move to a spot a few steps from a warden, where it will come at us and can be trapped. */
  const hunt = (input: PlayerInput) => {
    const p = sim.player;
    const cur = idx(p.x, p.y, p.z);
    if (distField[cur] <= 3) return evade(input);
    const near: number[] = [];
    for (let i = 0; i < g.n; i++) if (distField[i] >= 3 && distField[i] <= 5) near.push(i);
    // walkers that aren't chasing yet only threaten their track: go stand a few cells off so a
    // purple warden spots us and comes out (or a blue one paces toward us)
    for (const m of sim.wardens) {
      if (!m.alive || m.trapped > 0 || m.wardenKind === 'chaser' || m.chasing) continue;
      for (let i = 0; i < g.n; i++) {
        const c = xyz(i);
        const d = Math.abs(c.x - m.x) + Math.abs(c.z - m.z) + Math.abs(c.y - m.y) * 2;
        if (d >= 4 && d <= 5 && distField[i] > 2) near.push(i);
      }
    }
    if (near.includes(cur)) return wait('hunt: in position'); // wait for it to line up
    const s1 = firstStep(g, cur, new Set(near), (j) => distField[j] <= 2) ?? firstStep(g, cur, new Set(near), (j) => distField[j] <= 0);
    if (!s1) return wait('hunt: no way near'), evade(input);
    note('hunt');
    const to = xyz(s1.to);
    press(input, [to.x - p.x, to.y - p.y, to.z - p.z]);
  };

  /** How many warden-free cells we could reach within a few steps of this one. */
  const freedom = (from: number): number => {
    const seen = new Set([from]);
    let frontier = [from];
    for (let depth = 0; depth < 4; depth++) {
      const next: number[] = [];
      for (const c of frontier)
        for (let k = g.start[c]; k < g.start[c + 1]; k++) {
          const j = g.edges[k];
          if (seen.has(j) || distField[j] <= 1) continue;
          seen.add(j);
          next.push(j);
        }
      frontier = next;
    }
    return seen.size;
  };

  /** No safe route: step wherever puts the most distance between us and the wardens. */
  const evade = (input: PlayerInput) => {
    const p = sim.player;
    // an alcove next to us (or under us) beats running: wardens can't see us in there
    if (sim.lv.get(p.x, p.y, p.z) === T.HIDE) return wait('hiding');
    for (const key of KEYS) {
      const pv = sim.previewLegal(key);
      if (pv && sim.lv.get(p.x + pv[0], p.y + pv[1], p.z + pv[2]) === T.HIDE) {
        note('duck into alcove');
        input.dirs = [key];
        return;
      }
    }
    const hereDist = distField[idx(p.x, p.y, p.z)];
    if (hereDist > 3) return wait('evade: not close yet'); // hold still and let it line up for a trap
    let best = hereDist * 4 + freedom(idx(p.x, p.y, p.z));
    let bestKey: Key | null = null;
    for (const key of KEYS) {
      const pv = sim.previewLegal(key);
      if (!pv) continue;
      const nx = p.x + pv[0], ny = p.y + pv[1], nz = p.z + pv[2];
      if (!sim.lv.inside(nx, ny, nz) || danger(sim, nx, ny, nz, 1.0)) continue;
      if (sim.lv.get(nx, ny, nz) === T.HOLE || sim.lv.get(nx, ny + 1, nz) === T.HOLE) continue;
      if (pv[1] === 0 && support(sim, nx, ny, nz) === S.FALL) continue;
      // prefer distance from wardens, then room to keep running (avoid corners)
      const d = distField[idx(nx, ny, nz)] * 4 + freedom(idx(nx, ny, nz));
      if (d > best) {
        best = d;
        bestKey = key;
      }
    }
    if (bestKey) {
      note(`evade ${bestKey}`);
      input.dirs = [bestKey];
    }
  };

  /** Gold we can take next without cutting ourselves off from the rest (or the exit). */
  /** Cells the runner has stood in (for the reference route's waypoints). */
  const stood = new Set<number>();
  const targets = (): number[] => {
    // a reference route: the next stop on it - gold still there, or a place we haven't stood yet
    if (opts.order)
      for (const [x, y, z] of opts.order) {
        const i = idx(x, y, z);
        if (level.gold[i] ? sim.lv.gold[i] : !stood.has(i)) return [i];
      }
    const gold: number[] = [];
    for (let i = 0; i < g.n; i++) if (sim.lv.gold[i]) gold.push(i);
    if (!gold.length) return exits;
    return gold.filter((gi) => {
      const r = reachOf(gi);
      return gold.every((o) => o === gi || r[o]) && exits.some((e) => r[e]);
    });
  };

  /** Dig the brick down and to one side (iso: turning to face it first). */
  const digToward = (input: PlayerInput, dx: number, dz: number) => {
    const p = sim.player;
    if (sim.mode === 'iso' && (p.fdx !== dx || p.fdz !== dz)) input.turn = keyFor(sim.mode, dx, 0, dz);
    if (sim.mode === 'side') {
      input.digLeft = dx < 0;
      input.digRight = dx > 0;
    } else input.digLeft = true;
  };

  /** Carry on with a multi-dig move; false if there isn't one (or it went wrong and we should re-plan). */
  const runMacro = (input: PlayerInput): boolean => {
    if (!macro.length) return false;
    const p = sim.player;
    const m = macro[0];
    if (idx(p.x, p.y, p.z) !== m.at) {
      if (support(sim, p.x, p.y, p.z) === S.FALL) return true; // still dropping into place
      note(`  gave up multi-dig: at ${fmt(p)}, expected ${fmt(xyz(m.at))}`);
      macro = [];
      return false;
    }
    macro.shift();
    const [dx, dz] = m.d;
    if (m.act === 'dig') {
      if (sim.lv.get(p.x + dx, p.y + 1, p.z + dz) === T.BRICK) {
        if (!sim.canDigAt(p, dx, dz)) {
          note('  gave up multi-dig: can\'t dig there');
          macro = [];
          return false;
        }
        digToward(input, dx, dz);
      }
    } else if (m.act === 'dive') press(input, [0, 1, 0], true);
    else press(input, [dx, 0, dz], true);
    note(`  ${m.act} ${dx || dz}`);
    return true;
  };

  const decide = (input: PlayerInput) => {
    if (runMacro(input)) return;
    const p = sim.player;
    const cur = idx(p.x, p.y, p.z);
    if (!p.moving) stood.add(cur);
    const s = support(sim, p.x, p.y, p.z);
    if (s === S.FALL) return; // gravity has it
    // while invisible, masked or bouncing in a boulder, wardens can't hurt us: ignore them
    const safe = (sim.playerUnseen() && !sim.playerHidden()) || sim.invulnerable(); // an alcove only works while you stay in it
    const withWardens = sim.wardens.some((m) => m.alive) && !safe;
    distField = withWardens ? wardenDistances() : distField.fill(999);
    // a warden closing in and a protective power-up in hand: fire it
    if (withWardens && [POWER.GHOSTLIGHT, POWER.BOULDER, POWER.MASK].includes(sim.power as never) && distField[cur] <= 3) {
      input.use = true;
      note('power-up');
      return;
    }
    if (withWardens && sim.lv.get(p.x, p.y, p.z) === T.HIDE && sim.wardens.some((m) => m.alive && m.trapped <= 0 && Math.abs(m.x - p.x) + Math.abs(m.y - p.y) + Math.abs(m.z - p.z) <= 2))
      return wait('hiding until it passes');
    // landed on a warden's head: safe up there, but it won't walk off from under us. Hop off and run for it
    const rider = deep && withWardens && s === S.STAND && sim.lv.inside(p.x, p.y + 1, p.z) && sim.standOn(p.x, p.y + 1, p.z) && isPassable(sim.lv.get(p.x, p.y + 1, p.z)) && sim.lv.get(p.x, p.y + 1, p.z) !== T.HOLE;
    if (!rider) headSince = -1;
    else if (headSince < 0) headSince = sim.time;
    else if (sim.time - headSince > 2) {
      const side = (['left', 'right'] as Key[]).filter((k) => sim.previewLegal(k));
      const from = (k: Key) => idx(p.x + sim.previewLegal(k)![0], p.y, p.z);
      side.sort((a, b) => distField[from(b)] * 4 + freedom(from(b)) - distField[from(a)] * 4 - freedom(from(a)));
      if (side.length) {
        note('hop off');
        input.dirs = [side[0]];
        return;
      }
    }
    if (withWardens && tryTrap(input)) return;
    // low on air: head for the nearest place we can breathe
    const underwater = sim.lv.get(p.x, p.y, p.z) === T.WATER;
    if (underwater && p.breath < 2.2) {
      const air = firstStep(g, cur, new Set(Array.from({ length: g.n }, (_, i) => i).filter((i) => sim.lv.tiles[i] !== T.WATER && g.start[i + 1] > g.start[i])));
      if (air) return press(input, [xyz(air.to).x - p.x, xyz(air.to).y - p.y, xyz(air.to).z - p.z]);
    }
    let goal = targets();
    if (!goal.length && sim.lv.goldCount() > 0) goal = Array.from({ length: g.n }, (_, i) => i).filter((i) => sim.lv.gold[i] > 0);
    if (!goal.length) {
      // a warden is carrying the last gold: go set up a trap for it
      if (sim.goldLeft > 0 && withWardens) return hunt(input);
      failure = `no safe target from ${fmt(xyz(cur))}`;
      return;
    }
    // keep two steps clear of free wardens; if we've been boxed in a while, accept a closer pass
    const waited = blockedSince >= 0 ? sim.time - blockedSince : 0;
    const margin = waited > 6 ? 0 : waited > 3 ? 1 : 2;
    let step = firstStep(g, cur, new Set(goal), withWardens ? (j) => distField[j] <= margin : undefined);
    if (step) blockedSince = -1;
    else if (blockedSince < 0) blockedSince = sim.time;
    if (!step && !firstStep(g, cur, new Set(goal))) {
      // the way is shut: go and pull a lever (the route there may need digging, so it's an ordinary step)
      const t = tryTrigger(input, cur);
      if (t === true) return;
      if (t) step = t;
    }
    if (!step && !firstStep(g, cur, new Set(goal))) {
      // the only way on is to stand on a cracked floor and let it drop us: head for the spot, then wait
      gSink ??= buildGraph(snapshot(), true, true, deep);
      const s = firstStep(gSink, cur, new Set(goal));
      if (s) {
        const to = xyz(s.to);
        if (to.x === p.x && to.z === p.z && to.y > p.y && sim.lv.get(p.x, p.y + 1, p.z) === T.CRUMBLE) return wait('sinking through the cracked floor');
        step = s;
      }
    }
    if (!step && withWardens) {
      // an alcove we can reach is the safest place to let a warden go by
      const hides = new Set<number>();
      for (let i = 0; i < g.n; i++) if (sim.lv.tiles[i] === T.HIDE) hides.add(i);
      if (hides.size && !hides.has(cur)) {
        const toHide = firstStep(g, cur, hides, (j) => distField[j] <= 1);
        if (toHide) {
          note('-> alcove');
          const to = xyz(toHide.to);
          return press(input, [to.x - p.x, to.y - p.y, to.z - p.z]);
        }
      }
      if (hides.has(cur)) return wait('hiding');
    }
    if (!step) {
      // a warden is camping on our route: after a moment, go meet it and trap it
      if (withWardens) return blockedSince >= 0 && sim.time - blockedSince > 2 ? hunt(input) : evade(input);
      // standing on a crumbling floor (which the planner won't count on): it's about to give way
      if (sim.lv.get(p.x, p.y + 1, p.z) === T.CRUMBLE) return wait('floor crumbling');
      failure = `no path from ${fmt(xyz(cur))} (gold left ${sim.goldLeft})`;
      return;
    }
    const to = xyz(step.to);
    const dx = Math.sign(to.x - p.x), dz = Math.sign(to.z - p.z);
    note(`-> ${fmt(to)}${step.dig ? ' (dig)' : ''}`);
    lastWait = '';
    const here = danger(sim, p.x, p.y, p.z, 0.6);
    // if an old hole would make us fall further than planned, wait for it to fill back in
    if (step.dig || support(sim, to.x, to.y, to.z) === S.FALL || to.y > p.y) {
      let y = step.dig ? p.y + 1 : to.y;
      while (y + 1 < h && support(sim, to.x, y, to.z) === S.FALL && y < to.y) y++;
      if (y === to.y && y + 1 < h && support(sim, to.x, y, to.z) === S.FALL && sim.lv.get(to.x, y + 1, to.z) === T.HOLE) return here ? escape(input) : wait('old hole below landing');
      // follow the whole drop on the live map: an open hole anywhere down it would catch us
      if (!step.dig) {
        let ly = to.y;
        while (ly + 1 < h && support(sim, to.x, ly, to.z) === S.FALL) {
          ly++;
          if (sim.lv.get(to.x, ly, to.z) === T.HOLE) return here ? escape(input) : wait('old hole down the drop');
        }
      }
    }
    // anything we're about to fall through or land in must stay fire-free for a while
    if (to.y > p.y + 1 || step.dig || support(sim, to.x, to.y, to.z) === S.FALL) {
      for (let y = p.y; y <= to.y; y++) if (danger(sim, to.x, y, to.z, 1.2)) return here ? escape(input) : wait('fire on fall path');
    }
    if (step.kind === DIG.DEEP) {
      if (here) return escape(input);
      // the plan was timed on solid brick: let our old holes fill in before starting
      if (sim.lv.tiles.includes(T.HOLE)) return wait('old holes before a deep dig');
      // a deep dig pins us in one spot for seconds: see to any warden that could get here first
      const plan = g.deep!.get(`${cur}:${step.to}`)!;
      if (withWardens && wardenArrives(cur, plan.time)) {
        if (deepWait < 0) deepWait = sim.time;
        if (sim.time - deepWait < 12) return hunt(input);
      }
      deepWait = -1;
      macro = plan.acts.map((a) => ({ act: a.act, d: [a.dx, 0] as [number, number], at: a.at }));
      runMacro(input);
      return;
    }
    if (step.dig) {
      if (here) return escape(input); // never stand in a jet's path while digging
      const tx = p.x + dx, ty = p.y + 1, tz = p.z + dz;
      const t = sim.lv.get(tx, ty, tz);
      if (t === T.BRICK) {
        if (!sim.canDigAt(p, dx, dz)) return evade(input); // a warden is standing where we'd dig
        digToward(input, dx, dz);
        // the multi-dig moves are a short fixed sequence from here
        const at = (ox: number, oy: number, oz: number) => idx(p.x + ox, p.y + oy, p.z + oz);
        const fwd: [number, number] = [dx, dz], back: [number, number] = [-dx, -dz];
        if (step.kind === DIG.DIVE) macro = [{ act: 'move', d: fwd, at: at(0, 0, 0) }, { act: 'dive', d: fwd, at: at(dx, 1, dz) }];
        else if (step.kind === DIG.STEP_OUT) macro = [{ act: 'move', d: fwd, at: at(0, 0, 0) }, { act: 'move', d: fwd, at: at(dx, 1, dz) }];
        else if (step.kind === DIG.TWICE)
          macro = [{ act: 'move', d: fwd, at: at(0, 0, 0) }, { act: 'dig', d: fwd, at: at(dx, 1, dz) }, { act: 'move', d: fwd, at: at(dx, 1, dz) }];
        else if (step.kind === DIG.STAIRS)
          macro = [
            { act: 'move', d: back, at: at(0, 0, 0) },
            { act: 'dig', d: fwd, at: at(-dx, 0, -dz) },
            { act: 'move', d: fwd, at: at(-dx, 0, -dz) },
            { act: 'dig', d: fwd, at: at(0, 1, 0) },
            { act: 'move', d: fwd, at: at(0, 1, 0) },
          ];
      } else if (t === T.HOLE) {
        if (distField[idx(p.x + dx, p.y, p.z + dz)] <= 2) return evade(input);
        press(input, [dx, 0, dz], true);
      }
      return;
    }
    const d: [number, number, number] = [to.x - p.x, to.y - p.y, to.z - p.z];
    // take a full breath before diving
    if (!underwater && sim.lv.get(to.x, to.y, to.z) === T.WATER && p.breath < BREATH_MAX - 0.1) return wait('catching breath');
    // wait out fire ahead; if where we're standing is about to burn too, back off somewhere safe
    if (danger(sim, to.x, to.y, to.z, 1.0)) return here ? escape(input) : wait('fire ahead');
    // don't stroll into an old hole we dug unless we're meant to fall
    if (d[1] === 0 && sim.lv.get(to.x, to.y + 1, to.z) === T.HOLE && !sim.standOn(to.x, to.y + 1, to.z)) return here ? escape(input) : wait('old hole ahead');
    if (distField[step.to] <= 1) return evade(input);
    press(input, d);
  };

  /** Step to any neighbouring cell that's safe to stand in. */
  const escape = (input: PlayerInput) => {
    const p = sim.player;
    for (const key of KEYS) {
      const pv = sim.previewLegal(key);
      if (!pv) continue;
      const nx = p.x + pv[0], ny = p.y + pv[1], nz = p.z + pv[2];
      if (!sim.lv.inside(nx, ny, nz) || danger(sim, nx, ny, nz, 1.0)) continue;
      if (support(sim, nx, ny, nz) === S.FALL) continue;
      note(`escape ${key}`);
      input.dirs = [key];
      return;
    }
  };

  // find a key that makes exactly this move; if none does, the controls can't express it
  const press = (input: PlayerInput, d: [number, number, number], intoHole = false) => {
    const p = sim.player;
    const nx = p.x + d[0], ny = p.y + d[1], nz = p.z + d[2];
    // shared safety: never walk next to a free warden or over an empty hole (unless we mean to drop in)
    if (sim.lv.inside(nx, ny, nz)) {
      if (distField[idx(nx, ny, nz)] <= 1) return wait('press: warden next to target');
      if (!intoHole && d[1] === 0 && sim.lv.get(nx, ny + 1, nz) === T.HOLE && !sim.standOn(nx, ny + 1, nz)) return wait('press: open hole ahead');
    }
    for (const key of KEYS) {
      const pv = sim.previewLegal(key);
      if (pv && pv[0] === d[0] && pv[1] === d[1] && pv[2] === d[2]) {
        input.dirs = [key];
        return;
      }
    }
    input.raw = d;
    ambiguous.push(`no key moves ${d.join(',')} at ${fmt(sim.player)}`);
  };

  for (let t = 0; t < maxTime; t += dt) {
    if (sim.status === 'won') return { ok: true, reason: 'won', time: sim.time, ambiguous, trace, traps };
    if (sim.status !== 'playing') return { ok: false, reason: `died (${deathCause}) at ${fmt(sim.player)}`, time: sim.time, ambiguous, trace, traps };
    const input: PlayerInput = { dirs: [], digLeft: false, digRight: false };
    const p = sim.player;
    if (!p.moving && p.busy <= 0) decide(input);
    // while standing still, hold a key that goes nowhere so side winds can't shove us
    if (!input.dirs.length && !input.raw && sim.wind(p.x, p.y, p.z) >= 0 && sim.wind(p.x, p.y, p.z) !== 2) {
      const still = KEYS.find((k) => !sim.previewKey(k));
      if (still) input.dirs = [still];
    }
    if (failure) return { ok: false, reason: failure, time: sim.time, ambiguous, trace, traps };
    sim.update(dt, input);
    opts.onTick?.(sim);
    for (const e of sim.events) if (e.type === 'die') deathCause = e.cause ?? '?';
    if (sim.events.some((e) => e.type === 'phase' || e.type === 'reveal' || e.type === 'crumble')) rebuild();
    sim.events.length = 0;
    const cell = idx(p.x, p.y, p.z);
    if (cell !== lastCell) {
      lastCell = cell;
      lastChange = t;
    } else if (t - lastChange > 30) {
      return { ok: false, reason: `stuck at ${fmt(p)} for 30s`, time: sim.time, ambiguous, trace, traps };
    }
  }
  return { ok: false, reason: 'out of time', time: sim.time, ambiguous, trace, traps };
}

function fmt(p: { x: number; y: number; z: number }) {
  return `${p.x},${p.y},${p.z}`;
}

const KEYS: Key[] = ['left', 'right', 'up', 'down', 'rise', 'drop'];

export function keyFor(mode: 'side' | 'iso', dx: number, dy: number, dz: number): Key {
  if (dx < 0) return 'left';
  if (dx > 0) return 'right';
  if (dy < 0 || (mode === 'iso' && dz < 0)) return 'up';
  return 'down';
}

/** Will this cell be on fire within `within` seconds? */
function danger(sim: Sim, x: number, y: number, z: number, within: number): boolean {
  if (sim.isDeadly(x, y, z)) return true;
  for (let k = 1; k <= 2; k++) {
    if (!sim.lv.inside(x, y + k, z)) break;
    const i = sim.lv.idx(x, y + k, z);
    if (sim.lv.tiles[i] === T.JET) return sim.jetTimeToFire(i) < within;
    if (sim.lv.tiles[i] !== T.EMPTY) break;
  }
  return false;
}

/** BFS to the nearest goal; returns the first step. */
function firstStep(g: Graph, from: number, goals: Set<number>, avoid?: (i: number) => boolean): Step | null {
  if (goals.has(from)) return null;
  const prev = new Int32Array(g.n).fill(-1);
  const prevEdge = new Int32Array(g.n).fill(-1);
  prev[from] = from;
  const q = [from];
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi];
    if (goals.has(c)) {
      let n = c;
      while (prev[n] !== from) n = prev[n];
      const kind = g.digEdge[prevEdge[n]];
      return { to: n, dig: kind > 0, kind };
    }
    for (let k = g.start[c]; k < g.start[c + 1]; k++) {
      const j = g.edges[k];
      if (prev[j] !== -1 || avoid?.(j)) continue;
      prev[j] = c;
      prevEdge[j] = k;
      q.push(j);
    }
  }
  return null;
}
