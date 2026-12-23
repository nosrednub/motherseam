// Map simulation events to synthesized sound effects.

import type { Synth } from '@games/engine';
import type { SimEvent } from '../core/sim';

export function playEvent(s: Synth, e: SimEvent) {
  switch (e.type) {
    case 'dig':
      s.tone({ freq: 1800, to: 600, dur: 0.12, type: 'sawtooth', vol: 0.06 });
      s.noise(0.14, 0.25, 1600, 0.04, 300);
      s.tone({ freq: 190, to: 80, dur: 0.12, type: 'square', vol: 0.12 });
      break;
    case 'boom':
      s.noise(0.7, 0.45, 1800, 0, 80);
      s.tone({ freq: 90, to: 30, dur: 0.5, type: 'sawtooth', vol: 0.2 });
      break;
    case 'bombDrop':
      s.tone({ freq: 500, dur: 0.04, type: 'square', vol: 0.06 });
      s.tone({ freq: 700, dur: 0.04, type: 'square', vol: 0.06, delay: 0.08 });
      break;
    case 'pickup':
      s.arp([440, 660, 880], 0.04, { vol: 0.1, type: 'triangle' });
      break;
    case 'trigger':
      s.tone({ freq: 220, to: 330, dur: 0.12, type: 'square', vol: 0.1 });
      break;
    case 'leverReset':
      s.arp([1046, 784, 659], 0.07, { vol: 0.08, type: 'triangle' });
      break;
    case 'phase':
      s.tone({ freq: 900, to: 300, dur: 0.15, type: 'sine', vol: 0.05 });
      break;
    case 'extraLife':
      s.arp([523, 659, 784, 1047, 1319], 0.06, { vol: 0.12, type: 'square' });
      break;
    case 'powerOn':
      s.tone({ freq: 300, to: 1200, dur: 0.25, type: 'triangle', vol: 0.1 });
      break;
    case 'powerEnd':
      // three chimes, like the original
      s.arp([1568, 1568, 1568], 0.18, { vol: 0.08, type: 'triangle' });
      break;
    case 'mine':
      s.noise(0.5, 0.35, 1400, 0, 100);
      break;
    case 'freeze':
      s.tone({ freq: 2000, to: 400, dur: 0.35, type: 'sine', vol: 0.08 });
      break;
    case 'noDig':
      s.tone({ freq: 90, to: 70, dur: 0.08, type: 'square', vol: 0.08 });
      break;
    case 'gold':
      s.arp([988, 1319, 1976], 0.045, { vol: 0.12 });
      break;
    case 'wardenGold':
      s.tone({ freq: 700, dur: 0.05, vol: 0.06 });
      break;
    case 'trap':
      s.tone({ freq: 330, to: 140, dur: 0.18, type: 'square', vol: 0.12 });
      break;
    case 'wardenDie':
      s.tone({ freq: 420, to: 50, dur: 0.35, type: 'sawtooth', vol: 0.12 });
      break;
    case 'die':
      s.arp([659, 523, 392, 330, 262, 196], 0.08, { vol: 0.15, type: 'square' });
      s.noise(0.4, 0.2, 900, 0.1, 100);
      break;
    case 'exitOpen':
      s.arp([523, 659, 784, 1047], 0.08, { vol: 0.13, type: 'triangle' });
      break;
    case 'win':
      s.arp([523, 659, 784, 1047, 784, 1047, 1319], 0.09, { vol: 0.14, type: 'square' });
      break;
    case 'splash':
      s.noise(0.3, 0.2, 2600, 0, 300);
      break;
    case 'ignite':
      s.noise(0.35, 0.18, 700, 0, 2000);
      break;
    case 'burnout':
      s.noise(0.4, 0.12, 400);
      break;
    case 'steam':
      s.noise(0.5, 0.1, 5000, 0, 1200);
      break;
    case 'crumble':
      s.noise(0.3, 0.22, 500, 0, 120);
      break;
    case 'land':
      s.tone({ freq: 110, to: 70, dur: 0.06, type: 'triangle', vol: 0.12 });
      break;
    case 'refill':
      s.tone({ freq: 160, to: 240, dur: 0.08, type: 'triangle', vol: 0.06 });
      break;
    case 'respawn':
      s.tone({ freq: 200, to: 900, dur: 0.25, type: 'sine', vol: 0.08 });
      break;
  }
}
