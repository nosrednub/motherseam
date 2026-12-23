// Shared game context and the scene interface.

import type { Input, Screen, Synth } from '@games/engine';
import type { UI } from './ui';

export const W = 640;
export const H = 360;

export interface Scene {
  update(dt: number): void;
  draw(ctx: CanvasRenderingContext2D): void;
}

export interface Game {
  screen: Screen;
  input: Input;
  synth: Synth;
  ui: UI;
  time: number;
  scene: Scene;
  go(scene: Scene): void;
}
