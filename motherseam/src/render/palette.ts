// Per-world color palettes, tuned toward the classic digging-puzzler look.

import type { Theme } from '../core/level';
import { hex, type RGBA } from './pix';

export interface Palette {
  title: string;
  element: string;
  sky: [string, string, string]; // top, middle, bottom
  nebula: string;
  cloud: RGBA;
  starColor: string;
  stone: [RGBA, RGBA, RGBA, RGBA]; // dark, base, light, highlight
  brick: [RGBA, RGBA, RGBA, RGBA];
  mortar: RGBA;
  top: [RGBA, RGBA, RGBA]; // surface (grass / sand / steel / snow)
  accent: RGBA; // carvings, rivets, crystals
  ladder: [RGBA, RGBA]; // rail, shadow
  rope: [RGBA, RGBA];
  rock: [RGBA, RGBA, RGBA]; // island underside
  silhouette: string;
  hud: string;
}

export const PALETTES: Record<Theme, Palette> = {
  jungle: {
    title: 'Jungle Ruins',
    element: 'Earth',
    sky: ['#0a0c2e', '#2a2068', '#4a3a8a'],
    nebula: '#6a3aa0',
    cloud: hex('#d8e4ff', 150),
    starColor: '#fff6d0',
    stone: [hex('#4c4c30'), hex('#7d7c52'), hex('#a8a774'), hex('#cfcd98')],
    brick: [hex('#5a5434'), hex('#8e875a'), hex('#b2ab78'), hex('#d4cd96')],
    mortar: hex('#2e2c1a'),
    top: [hex('#3e8a22'), hex('#62b42e'), hex('#9ee04a')],
    accent: hex('#3a7a22'),
    ladder: [hex('#f0d040'), hex('#9a7a10')],
    rope: [hex('#4fa032'), hex('#25601a')],
    rock: [hex('#3a2a1a'), hex('#6a4a2a'), hex('#8e6a3e')],
    silhouette: '#1a1640',
    hud: '#8e875a',
  },
  temple: {
    title: 'Sunken Temple',
    element: 'Water',
    sky: ['#0c103a', '#1e2a78', '#3a4aa8'],
    nebula: '#4a3aa8',
    cloud: hex('#e8f0ff', 150),
    starColor: '#ffffff',
    stone: [hex('#8a6a30'), hex('#c49a50'), hex('#e2c27a'), hex('#fbe6a8')],
    brick: [hex('#9a7638'), hex('#d4ac62'), hex('#ecd08c'), hex('#fff0bc')],
    mortar: hex('#5a4018'),
    top: [hex('#c8a45a'), hex('#e6c880'), hex('#fff0c0')],
    accent: hex('#7a5420'),
    ladder: [hex('#d8442a'), hex('#7a1a10')],
    rope: [hex('#c8a060'), hex('#7a5a30')],
    rock: [hex('#4a3a2a'), hex('#7a6040'), hex('#a48660')],
    silhouette: '#161c50',
    hud: '#c49a50',
  },
  foundry: {
    title: 'Fire Foundry',
    element: 'Fire',
    sky: ['#140e0c', '#3a2a22', '#6a4a36'],
    nebula: '#8a4a22',
    cloud: hex('#8a7a6a', 140),
    starColor: '#ffb070',
    stone: [hex('#4a5058'), hex('#7c848e'), hex('#a8b0ba'), hex('#dfe6ee')],
    brick: [hex('#5a3a22'), hex('#8a5c34'), hex('#b07c48'), hex('#d8a468')],
    mortar: hex('#2a1a10'),
    top: [hex('#5c636c'), hex('#8a929c'), hex('#c8d0d8')],
    accent: hex('#e8c020'),
    ladder: [hex('#4a6ad8'), hex('#1a2a70')],
    rope: [hex('#9aa2ac'), hex('#4a5058')],
    rock: [hex('#2a2420'), hex('#4a3e34'), hex('#6a5a4a')],
    silhouette: '#1a120e',
    hud: '#7c848e',
  },
  frost: {
    title: 'Frost Spires',
    element: 'Air',
    sky: ['#050a22', '#12285a', '#2a5a8e'],
    nebula: '#2a8aa0',
    cloud: hex('#ffffff', 170),
    starColor: '#d8f4ff',
    stone: [hex('#3a6a9a'), hex('#5e96c4'), hex('#94c8ea'), hex('#e0f6ff')],
    brick: [hex('#4a7ca8'), hex('#7cb0d8'), hex('#a8d6f0'), hex('#eefaff')],
    mortar: hex('#22426a'),
    top: [hex('#bfe4f8'), hex('#e4f6ff'), hex('#ffffff')],
    accent: hex('#c8f0ff'),
    ladder: [hex('#e8eef6'), hex('#6a7a90')],
    rope: [hex('#c8d8e8'), hex('#6a7a90')],
    rock: [hex('#26344a'), hex('#46607e'), hex('#7090b0')],
    silhouette: '#0a1636',
    hud: '#5e96c4',
  },
};
