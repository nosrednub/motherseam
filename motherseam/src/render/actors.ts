// Pick the right animation frame for a runner or warden.

import { T } from '../core/level';
import { S } from '../core/rules';
import type { Actor, Sim } from '../core/sim';
import type { Art } from './art';

export interface Frame {
  img: HTMLCanvasElement;
  dy: number; // extra vertical offset (e.g. bobbing in water)
}

export function actorFrame(art: Art, sim: Sim, a: Actor, facingRight?: boolean): Frame {
  const set = a.kind === 'player' ? art.runner : art.wardens[a.color % art.wardens.length];
  const right = facingRight ?? (sim.mode === 'iso' ? a.fdx > 0 || a.fdz < 0 : a.fdx >= 0);
  const side = right ? 'right' : 'left';
  const pick = (name: string, rate: number) => {
    const frames = set[name][side];
    return frames[Math.floor(a.anim * rate) % frames.length];
  };
  let dy = 0;
  const here = sim.lv.get(a.x, a.y, a.z);
  const below = sim.lv.get(a.x, a.y + 1, a.z);
  if (!a.moving && here !== T.WATER && below === T.WATER && a.state === S.SURFACE) dy = 6 + Math.round(Math.sin(a.anim * 4));

  let img: HTMLCanvasElement;
  if (a.kind === 'warden' && a.trapped > 0) img = pick('climb', 6);
  else if (a.busy > 0) img = set.dig[side][0];
  else if (a.moving) {
    switch (a.moveKind) {
      case 'walk': img = pick('run', 12); break;
      case 'climb':
      case 'escape': img = here === T.LADDER || sim.lv.get(a.fx, a.fy, a.fz) === T.LADDER ? pick('climb', 9) : pick('climb', 6); break;
      case 'bar': img = pick('bar', 8); break;
      case 'fall': img = pick('fall', 8); break;
      case 'swim': img = pick('swim', 5); break;
      default: img = sim.wind(a.x, a.y, a.z) === 2 ? pick('fall', 6) : set.stand[side][0];
    }
  } else {
    switch (a.state) {
      case S.LADDER: img = set.climb[side][0]; break;
      case S.BAR: img = set.bar[side][0]; break;
      case S.WATER: img = pick('swim', 3); break;
      case S.SURFACE: img = pick('swim', 3); break;
      case S.WIND: img = pick('fall', 4); break;
      default: img = set.stand[side][0];
    }
  }
  return { img, dy };
}
