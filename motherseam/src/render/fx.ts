// Particles and floating text, kept in world (cell) coordinates so both views can draw them.

import { drawText } from '@games/engine';
import type { SimEvent } from '../core/sim';
import type { Palette } from './palette';
import { css } from './pix';

interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; max: number;
  color: string;
  size: number;
  grav: number;
  text?: string;
}

export type Project = (x: number, y: number, z: number) => [number, number];

interface Beam {
  a: [number, number, number];
  b: [number, number, number];
  life: number;
}

export class Fx {
  parts: Particle[] = [];
  beams: Beam[] = [];
  /** Explosion flashes: every blast cell glows for a moment. */
  flashes: { cells: [number, number, number][]; life: number }[] = [];
  shake = 0;

  add(p: Partial<Particle> & { x: number; y: number; z: number }) {
    this.parts.push({ vx: 0, vy: 0, vz: 0, life: 0.6, color: '#fff', size: 1, grav: 0, ...p, max: p.life ?? 0.6 } as Particle);
  }

  burst(x: number, y: number, z: number, n: number, colors: string[], o: { speed?: number; up?: number; grav?: number; life?: number; size?: number; iso?: boolean } = {}) {
    const { speed = 3, up = 2, grav = 14, life = 0.7, size = 1 } = o;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = Math.random() * speed;
      this.add({
        x: x + 0.5 + (Math.random() - 0.5) * 0.6,
        y: y + 0.5 + (Math.random() - 0.5) * 0.6,
        z: z + 0.5,
        vx: Math.cos(a) * s,
        vy: -Math.random() * up - 0.5,
        vz: o.iso ? Math.sin(a) * s : 0,
        grav,
        life: life * (0.6 + Math.random() * 0.6),
        color: colors[i % colors.length],
        size: Math.random() < 0.3 ? size + 1 : size,
      });
    }
  }

  text(x: number, y: number, z: number, text: string, color = '#ffe060') {
    this.add({ x: x + 0.5, y, z: z + 0.5, vy: -1.2, life: 1, color, text });
  }

  onEvent(e: SimEvent, pal: Palette, iso: boolean) {
    const { x, y, z } = e;
    const o = { iso };
    switch (e.type) {
      case 'dig': {
        // the digger's beam: from the runner's hand down into the block
        if (e.from) {
          const dx = Math.sign(x - e.from.x), dz = Math.sign(z - e.from.z);
          this.beams.push({ a: [e.from.x + 0.5 + dx * 0.3, e.from.y + 0.55, e.from.z + 0.5 + dz * 0.3], b: [x + 0.5, y + 0.45, z + 0.5], life: 0.25 });
        }
        this.burst(x, y - 0.3, z, 12, [css(pal.brick[1]), css(pal.brick[2]), css(pal.mortar)], { ...o, speed: 2.5, up: 4 });
        break;
      }
      case 'boom': {
        const cells = (e.cells ?? []).map((i) => [i % e.w!, Math.floor(i / e.w!) % e.h!, Math.floor(i / (e.w! * e.h!))] as [number, number, number]);
        this.flashes.push({ cells, life: 0.35 });
        for (const [cx, cy, cz] of cells) this.burst(cx, cy, cz, 6, ['#fff0a0', '#ffb020', '#ff6010', '#606060'], { ...o, speed: 3, up: 3, grav: 4, life: 0.6, size: 2 });
        this.shake = 0.3;
        break;
      }
      case 'bombDrop':
        this.burst(x, y + 0.3, z, 4, ['#d0d0d0'], { ...o, speed: 1, up: 1, life: 0.3 });
        break;
      case 'extraLife':
        this.text(x, y - 0.2, z, 'LIFE', '#80ff90');
        break;
      case 'mine':
        this.burst(x, y, z, 24, ['#fff0a0', '#ff6010', '#606060'], { ...o, speed: 4, up: 4, grav: 6, life: 0.7, size: 2 });
        this.shake = 0.2;
        break;
      case 'freeze':
        this.burst(x, y, z, 14, ['#a0f0ff', '#ffffff'], { ...o, speed: 2, up: 2, grav: 0, life: 0.6 });
        break;
      case 'pickup':
        this.burst(x, y, z, 10, ['#ffffff', '#80ff90'], { ...o, speed: 2, up: 2, grav: 4 });
        break;
      case 'trigger':
        this.burst(x, y - 0.5, z, 8, ['#ffffff', '#ffe060'], { ...o, speed: 1.5, up: 2, grav: 6, life: 0.4 });
        break;
      case 'phase':
        this.burst(x, y, z, 8, ['#c0f0ff', '#ffffff'], { ...o, speed: 1, up: 1, grav: 0, life: 0.5 });
        break;
      case 'noDig':
        this.burst(x, y - 0.45, z, 6, ['#9a9aaa', '#ffffff'], { ...o, speed: 1.5, up: 1.5, grav: 8, life: 0.3 });
        break;
      case 'refill':
        this.burst(x, y, z, 6, [css(pal.brick[2])], { ...o, speed: 1, up: 1, grav: 4, life: 0.4 });
        break;
      case 'crumble':
        this.burst(x, y, z, 14, [css(pal.brick[0]), css(pal.brick[1])], { ...o, speed: 1.5, up: 0.5, grav: 18 });
        break;
      case 'gold':
        this.burst(x, y, z, 14, ['#fff8c0', '#ffd030', '#ffffff'], { ...o, speed: 3, up: 3, grav: 6 });
        this.text(x, y - 0.2, z, '+250');
        break;
      case 'wardenDrop':
        this.burst(x, y, z, 6, ['#ffd030'], { ...o, speed: 1.5 });
        break;
      case 'trap':
        this.burst(x, y, z, 8, [css(pal.brick[1]), '#ffffff'], { ...o, speed: 1.5, up: 2 });
        this.text(x, y - 0.6, z, '+75', '#a0e0ff');
        break;
      case 'wardenDie':
        this.burst(x, y, z, 18, ['#c050ff', '#ffffff', '#8020c0'], { ...o, speed: 3, up: 3, grav: 2, life: 0.9 });
        break;
      case 'die':
        this.burst(x, y, z, 30, ['#ffffff', '#ff4030', '#ffd030'], { ...o, speed: 5, up: 5, grav: 10, life: 1.2, size: 2 });
        this.shake = 0.35;
        break;
      case 'splash':
        this.burst(x, y, z, 12, ['#a8ecff', '#63cff0', '#ffffff'], { ...o, speed: 2.5, up: 5, grav: 18 });
        break;
      case 'ignite':
        this.burst(x, y, z, 10, ['#ffb020', '#ff6a10', '#fff0a0'], { ...o, speed: 2, up: 3, grav: -2 });
        break;
      case 'burnout':
        this.burst(x, y, z, 14, ['#3a3030', '#6a5a50', '#ff6a10'], { ...o, speed: 1.5, up: 2, grav: -3, life: 1.2 });
        break;
      case 'steam':
        this.burst(x, y, z, 16, ['#ffffff', '#d8e8f0', '#b0c0d0'], { ...o, speed: 1.5, up: 3, grav: -4, life: 1.1, size: 2 });
        break;
      case 'land':
        this.burst(x, y + 0.4, z, 4, ['#d0c8b0'], { ...o, speed: 1.2, up: 0.5, grav: 3, life: 0.3 });
        break;
      case 'respawn':
        this.burst(x, y, z, 12, ['#ffffff', '#c080ff'], { ...o, speed: 2, up: 2, grav: 0, life: 0.6 });
        break;
      case 'exitOpen':
        this.text(x, y - 1, z, 'EXIT OPEN!', '#a8f0ff');
        break;
      case 'reveal':
        this.burst(x, y, z, 6, ['#ffffff', '#a8f0ff', '#ffe080'], { ...o, speed: 1.2, up: 1, grav: 0, life: 0.7 });
        break;
      case 'win':
        this.burst(x, y, z, 50, ['#ffd030', '#ff6aa0', '#6affd0', '#ffffff', '#6aa0ff'], { ...o, speed: 6, up: 7, grav: 9, life: 1.8, size: 2 });
        break;
    }
  }

  update(dt: number) {
    this.shake = Math.max(0, this.shake - dt);
    for (const b of this.beams) b.life -= dt;
    for (const f of this.flashes) f.life -= dt;
    this.flashes = this.flashes.filter((f) => f.life > 0);
    this.beams = this.beams.filter((b) => b.life > 0);
    for (const p of this.parts) {
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.life -= dt;
    }
    this.parts = this.parts.filter((p) => p.life > 0);
    if (this.parts.length > 1500) this.parts.splice(0, this.parts.length - 1500);
  }

  draw(ctx: CanvasRenderingContext2D, project: Project) {
    for (const f of this.flashes) {
      const a = f.life / 0.35;
      for (const [x, y, z] of f.cells) {
        const [sx, sy] = project(x + 0.5, y + 0.5, z + 0.5);
        ctx.fillStyle = `rgba(255,${Math.round(160 + 90 * a)},${Math.round(60 * a)},${0.85 * a})`;
        ctx.fillRect(Math.round(sx) - 7, Math.round(sy) - 7, 14, 14);
        ctx.fillStyle = `rgba(255,255,220,${a})`;
        ctx.fillRect(Math.round(sx) - 3, Math.round(sy) - 3, 6, 6);
      }
    }
    for (const b of this.beams) {
      const [x0, y0] = project(...b.a);
      const [x1, y1] = project(...b.b);
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let s = 0; s <= steps; s++) {
        const px = Math.round(x0 + ((x1 - x0) * s) / steps), py = Math.round(y0 + ((y1 - y0) * s) / steps);
        ctx.fillStyle = Math.random() < 0.3 ? '#ffffff' : '#60f0ff';
        ctx.fillRect(px - 1, py - 1, 2, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px, py, 1, 1);
      }
      ctx.fillStyle = 'rgba(160,250,255,0.6)';
      ctx.fillRect(Math.round(x1) - 3, Math.round(y1) - 3, 6, 6);
    }
    for (const p of this.parts) {
      const [sx, sy] = project(p.x, p.y, p.z);
      const a = Math.min(1, p.life / (p.max * 0.5));
      ctx.globalAlpha = a;
      if (p.text) drawText(ctx, p.text, sx, sy, { color: p.color, align: 'center' });
      else {
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.floor(sx), Math.floor(sy), p.size, p.size);
      }
    }
    ctx.globalAlpha = 1;
  }
}
