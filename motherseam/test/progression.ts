// Progression checks for the iso adventure: a realm (or a chain of linked realms) can't trap you.
// It plays out every order a player could take keys and relics in, using the solver's movement graph
// on the overworld with the gates of each moment applied, and proves:
//   - every door leads to a vault that exists, and every vault has a door;
//   - clearing the main path in order works: each main vault can be reached in turn, collecting the
//     keys and relics on the way, and the core can be reached at the end;
//   - each side vault can be reached once its key or relic is held (and not before);
//   - you can always walk back: from anywhere you can get to, there's a way back to the start;
//   - no key strands you: however you spend your keys, the main path and the core can still be finished.
import { buildGraph, type Graph } from '../src/core/solver';
import { applyGates, type Overworld, type Relic, type Vec3 } from '../src/adventure/overworld';
import type { Prize, VaultKind } from '../src/adventure/vaults';

export interface VaultMeta {
  id: string;
  realm: string;
  kind: VaultKind;
  reward?: Prize;
  requires?: Prize[];
}

interface State {
  /** Reward vaults whose reward has been taken. */
  taken: string[];
  /** Key gates opened. */
  opened: string[];
}

const keyOf = (s: State) => `${[...s.taken].sort().join(',')}|${[...s.opened].sort().join(',')}`;

/** Breadth-first over a graph from several cells at once (forward, or backward with `rev`). */
function flood(g: Graph, from: number[], rev?: Int32Array[]): Uint8Array {
  const seen = new Uint8Array(g.n);
  const q: number[] = [];
  for (const f of from) if (f >= 0 && !seen[f]) (seen[f] = 1), q.push(f);
  for (let qi = 0; qi < q.length; qi++) {
    const i = q[qi];
    const next = rev ? rev[i] : g.edges.subarray(g.start[i], g.start[i + 1]);
    for (const j of next)
      if (!seen[j]) {
        seen[j] = 1;
        q.push(j);
      }
  }
  return seen;
}

function reverse(g: Graph): Int32Array[] {
  const lists: number[][] = Array.from({ length: g.n }, () => []);
  for (let i = 0; i < g.n; i++) for (let k = g.start[i]; k < g.start[i + 1]; k++) lists[g.edges[k]].push(i);
  return lists.map((l) => Int32Array.from(l));
}

export function checkProgression(realms: Overworld[], vaults: VaultMeta[], start: { realm: string; relics?: Relic[] }): string[] {
  const problems: string[] = [];
  const byId = new Map(realms.map((r) => [r.realm, r]));
  const home = byId.get(start.realm);
  if (!home) return [`no realm ${start.realm}`];
  const vault = new Map(vaults.map((v) => [v.id, v]));
  const doorOf = new Map<string, { realm: Overworld; at: Vec3 }>();
  for (const r of realms)
    for (const d of r.doors) {
      if (!vault.has(d.vault)) problems.push(`${r.realm}: a door at ${d.at.x},${d.at.y},${d.at.z} leads to a vault that doesn't exist (${d.vault})`);
      else if (vault.get(d.vault)!.realm !== r.realm) problems.push(`${r.realm}: the door to ${d.vault} is in the wrong realm`);
      if (doorOf.has(d.vault)) problems.push(`${d.vault} has two doors`);
      doorOf.set(d.vault, { realm: r, at: d.at });
    }
  for (const v of vaults) if (!doorOf.has(v.id)) problems.push(`${v.id} has no door`);
  for (const r of realms) for (const l of r.links) if (!byId.has(l.to)) problems.push(`${r.realm}: a link leads to ${l.to}, which isn't here`);
  if (problems.length) return problems;

  const relicsOf = (s: State): Relic[] => [...(start.relics ?? []), ...s.taken.flatMap((id) => { const rw = vault.get(id)!.reward; return rw && 'relic' in rw ? [rw.relic] : []; })];
  const gateById = new Map(realms.flatMap((r) => r.gates.map((g) => [g.id, g] as const)));
  /** Keys in hand: those the key vaults gave, less those spent on gates. */
  const keysOf = (s: State): string[] => {
    const held = s.taken.flatMap((id) => { const rw = vault.get(id)!.reward; return rw && 'key' in rw ? [rw.key] : []; });
    for (const g of s.opened) {
      const k = held.indexOf(gateById.get(g)?.key ?? '');
      if (k >= 0) held.splice(k, 1);
    }
    return held;
  };

  // each realm's movement graph, for each set of open gates
  const graphs = new Map<string, { g: Graph; rev?: Int32Array[] }>();
  const graphOf = (r: Overworld, s: State) => {
    const relics = relicsOf(s);
    const k = `${r.realm}|${r.gates.map((g) => (g.kind === 'key' ? s.opened.includes(g.id) : relics.includes(g.kind)) ? 1 : 0).join('')}`;
    let e = graphs.get(k);
    if (!e) graphs.set(k, (e = { g: buildGraph(applyGates(r, { opened: s.opened, relics }), false, false) }));
    return e;
  };
  const cell = (r: Overworld, p: Vec3) => r.level.idx(p.x, p.y, p.z);

  /** Where you can get to in every realm, starting from the start realm's spawn. */
  const reachCache = new Map<string, Map<string, Uint8Array>>();
  const reachable = (s: State): Map<string, Uint8Array> => {
    const key = keyOf(s);
    const hit = reachCache.get(key);
    if (hit) return hit;
    const sources = new Map<string, number[]>([[home.realm, [cell(home, home.spawn)]]]);
    const out = new Map<string, Uint8Array>();
    for (let changed = true; changed; ) {
      changed = false;
      for (const r of realms) {
        const src = sources.get(r.realm);
        if (!src) continue;
        const seen = flood(graphOf(r, s).g, src);
        const before = out.get(r.realm);
        if (before && before.every((v, i) => v === seen[i])) continue;
        out.set(r.realm, seen);
        for (const l of r.links)
          if (seen[cell(r, l.at)]) {
            const to = byId.get(l.to)!;
            const list = sources.get(to.realm) ?? [];
            const a = cell(to, l.arrive);
            if (!list.includes(a)) {
              list.push(a);
              sources.set(to.realm, list);
              changed = true;
            }
          }
      }
    }
    reachCache.set(key, out);
    return out;
  };

  const doorReachable = (s: State, id: string) => {
    const d = doorOf.get(id)!;
    return !!reachable(s).get(d.realm.realm)?.[cell(d.realm, d.at)];
  };
  /** A gate you can stand beside to open. */
  const gateReachable = (s: State, r: Overworld, gid: string) => {
    const seen = reachable(s).get(r.realm);
    if (!seen) return false;
    const g = r.gates.find((x) => x.id === gid)!;
    return g.cells.some(({ at }) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => r.level.inside(at.x + dx, at.y, at.z + dz) && seen[r.level.idx(at.x + dx, at.y, at.z + dz)]));
  };

  const moves = (s: State): [string, State][] => {
    const out: [string, State][] = [];
    for (const v of vaults)
      if (v.reward && !s.taken.includes(v.id) && doorReachable(s, v.id)) out.push([`clear ${v.id}`, { ...s, taken: [...s.taken, v.id] }]);
    const keys = keysOf(s);
    for (const r of realms)
      for (const g of r.gates)
        if (g.kind === 'key' && keys.includes(g.key ?? '') && !s.opened.includes(g.id) && gateReachable(s, r, g.id)) out.push([`open ${g.id}`, { ...s, opened: [...s.opened, g.id] }]);
    return out;
  };

  // every state a player can get into, and how
  const init: State = { taken: [], opened: [] };
  const states = new Map<string, { s: State; next: string[]; how: string }>();
  const q: State[] = [init];
  states.set(keyOf(init), { s: init, next: [], how: 'the start' });
  for (let qi = 0; qi < q.length; qi++) {
    if (states.size > 20000) return ['too many key and relic orders to check'];
    const s = q[qi];
    const me = states.get(keyOf(s))!;
    for (const [label, n] of moves(s)) {
      const k = keyOf(n);
      me.next.push(k);
      if (!states.has(k)) {
        states.set(k, { s: n, next: [], how: `${me.how}, ${label}` });
        q.push(n);
      }
    }
  }
  const all = [...states.values()];

  // 1. the main path in order, then the core
  const path = [...vaults.filter((v) => v.kind === 'main'), ...vaults.filter((v) => v.kind === 'core')];
  let cur = init;
  for (const v of path) {
    // the nearest state from here (taking keys and relics, opening gates) where its door can be reached
    const seen = new Set([keyOf(cur)]);
    const bq = [cur];
    let found: State | null = null;
    for (let i = 0; i < bq.length && !found; i++) {
      if (doorReachable(bq[i], v.id)) found = bq[i];
      else
        for (const [, n] of moves(bq[i]))
          if (!seen.has(keyOf(n))) {
            seen.add(keyOf(n));
            bq.push(n);
          }
    }
    if (!found) {
      problems.push(`${v.kind} vault ${v.id} can't be reached after ${states.get(keyOf(cur))?.how ?? 'the vaults before it'}`);
      break;
    }
    cur = v.reward && !found.taken.includes(v.id) ? { ...found, taken: [...found.taken, v.id] } : found;
  }

  // 2. every vault can be reached at some point, and those that need a key or relic (side vaults, the
  //    core) only once it's held
  for (const v of vaults) {
    const where = all.filter(({ s }) => doorReachable(s, v.id));
    if (!where.length) {
      problems.push(`${v.kind} vault ${v.id} can never be reached`);
      continue;
    }
    for (const need of v.requires ?? []) {
      if ('treasure' in need) continue;
      if ('relic' in need) {
        const early = where.find(({ s }) => !relicsOf(s).includes(need.relic));
        if (early) problems.push(`${v.id} can be reached without the ${need.relic} (${early.how})`);
      } else {
        const early = where.find(({ s }) => !s.opened.some((g) => gateById.get(g)?.key === need.key));
        if (early) problems.push(`${v.id} can be reached without key ${need.key} (${early.how})`);
      }
    }
  }

  // 3. no key strands you: from every state, the main path and the core can still be finished
  const finished = (s: State) => path.every((v) => doorReachable(s, v.id));
  const good = new Set(all.filter(({ s }) => finished(s)).map(({ s }) => keyOf(s)));
  for (let changed = true; changed; ) {
    changed = false;
    for (const e of all) {
      const k = keyOf(e.s);
      if (!good.has(k) && e.next.some((n) => good.has(n))) {
        good.add(k);
        changed = true;
      }
    }
  }
  for (const e of all) if (!good.has(keyOf(e.s))) {
    problems.push(`stranded: after ${e.how} the main path can't be finished`);
    break;
  }

  // 4. you can always walk back to the start
  const backFrom = new Map<string, Uint8Array>();
  for (const e of all) {
    const fwd = reachable(e.s);
    // where you can get back home from: the start realm's spawn, and the links that lead there
    backFrom.clear();
    const targets = new Map<string, number[]>([[home.realm, [cell(home, home.spawn)]]]);
    for (let changed = true; changed; ) {
      changed = false;
      for (const r of realms) {
        const t = targets.get(r.realm);
        if (!t) continue;
        const gr = graphOf(r, e.s);
        gr.rev ??= reverse(gr.g);
        const seen = flood(gr.g, t, gr.rev);
        backFrom.set(r.realm, seen);
        for (const o of realms)
          for (const l of o.links)
            if (l.to === r.realm && seen[cell(r, l.arrive)]) {
              const list = targets.get(o.realm) ?? [];
              const c = cell(o, l.at);
              if (!list.includes(c)) {
                list.push(c);
                targets.set(o.realm, list);
                changed = true;
              }
            }
      }
    }
    for (const r of realms) {
      const f = fwd.get(r.realm), b = backFrom.get(r.realm);
      if (!f) continue;
      // a cell with no way on is somewhere you die (over lava, off the edge), not somewhere you're stuck
      const g = graphOf(r, e.s).g;
      const stuck = f.findIndex((v, i) => v && !b?.[i] && g.start[i + 1] > g.start[i]);
      if (stuck >= 0) {
        const { w, h } = r.level;
        problems.push(`no way back: in ${r.realm} from ${stuck % w},${Math.floor(stuck / w) % h},${Math.floor(stuck / (w * h))} (${e.how})`);
        return problems;
      }
    }
  }
  return problems;
}
