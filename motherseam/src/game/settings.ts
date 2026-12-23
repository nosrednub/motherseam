// Player settings: remappable controls and a few toggles, kept in localStorage.

import type { Input } from '@games/engine';
import type { Key } from '../core/sim';

export type Action =
  | 'left' | 'right' | 'up' | 'down'
  | 'digLeft' | 'digRight' | 'digAhead'
  | 'digIsoLeft' | 'digIsoRight' | 'digIsoUp' | 'digIsoDown'
  | 'rise' | 'drop' | 'turn'
  | 'use' | 'bomb' | 'bombNext' | 'pickup'
  | 'rotLeft' | 'rotRight'
  | 'pause' | 'restart' | 'zoom' | 'look' | 'minimap' | 'mute';

export const ACTIONS: { id: Action; label: string; note?: string }[] = [
  { id: 'left', label: 'Move left' },
  { id: 'right', label: 'Move right' },
  { id: 'up', label: 'Up / climb' },
  { id: 'down', label: 'Down / climb down' },
  { id: 'digLeft', label: 'Dig left', note: 'iso: screen-left on your line; hold+arrow aims' },
  { id: 'digRight', label: 'Dig right', note: 'iso: screen-right on your line; hold+arrow aims' },
  { id: 'digAhead', label: 'Dig facing' },
  { id: 'digIsoLeft', label: 'Iso dig LEFT way', note: 'LR2 4-way dig' },
  { id: 'digIsoRight', label: 'Iso dig RIGHT way', note: 'LR2 4-way dig' },
  { id: 'digIsoUp', label: 'Iso dig UP way', note: 'LR2 4-way dig' },
  { id: 'digIsoDown', label: 'Iso dig DOWN way', note: 'LR2 4-way dig' },
  { id: 'rise', label: 'Rise / swim up', note: 'iso' },
  { id: 'drop', label: 'Drop / dive', note: 'iso' },
  { id: 'turn', label: 'Turn in place (hold)', note: 'iso' },
  { id: 'use', label: 'Use lever / power-up' },
  { id: 'bomb', label: 'Drop bomb', note: '1-6 pick type' },
  { id: 'bombNext', label: 'Next bomb type' },
  { id: 'pickup', label: 'Drop / swap power-up', note: 'Use fires the power-up you hold' },
  { id: 'pause', label: 'Pause' },
  { id: 'restart', label: 'Restart (-1 life)' },
  { id: 'zoom', label: 'Zoom', note: 'iso: 2x; big 2D level: whole level' },
  { id: 'look', label: 'Look around (hold)', note: 'big 2D level: hold and use the arrows to scout' },
  { id: 'minimap', label: 'Minimap on/off', note: 'big 2D level' },
  { id: 'rotLeft', label: 'Iso turn view left' },
  { id: 'rotRight', label: 'Iso turn view right' },
  { id: 'mute', label: 'Mute' },
];

export type Bindings = Record<Action, string[]>;

export const DEFAULT_BINDINGS: Bindings = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  digLeft: ['KeyQ', 'KeyZ'],
  digRight: ['KeyE', 'KeyX'],
  digAhead: [],
  // the classic "advanced" dig: one key per direction (unbound until you pick keys)
  digIsoLeft: [],
  digIsoRight: [],
  digIsoUp: [],
  digIsoDown: [],
  rise: ['KeyR', 'PageUp'],
  drop: ['KeyF', 'PageDown'],
  turn: ['ShiftLeft', 'ShiftRight'],
  use: ['Space', 'KeyC'],
  bomb: ['ControlLeft', 'KeyB'],
  bombNext: ['Tab'],
  pickup: ['KeyG'],
  pause: ['Escape', 'KeyP'],
  restart: ['Backspace'],
  zoom: ['KeyV'],
  look: ['KeyT'],
  minimap: ['KeyO'],
  rotLeft: ['BracketLeft', 'Comma'],
  rotRight: ['BracketRight', 'Period'],
  mute: ['KeyM'],
};

export interface Settings {
  bindings: Bindings;
  /** Highlight the bricks you can dig right now. */
  digGuides: boolean;
  muted: boolean;
  /** Developer mode: every level open, level stats, skip keys, and the editor fixes campaign levels. */
  devMode: boolean;
  /** Show the minimap on levels bigger than the screen. */
  minimap: boolean;
}

const KEY = 'lre.settings.v1';
let current: Settings | null = null;

export function settings(): Settings {
  if (current) return current;
  let saved: Partial<Settings> = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    saved = {};
  }
  const bindings = { ...structuredClone(DEFAULT_BINDINGS), ...(saved.bindings ?? {}) };
  // an action added since these settings were saved gets its default keys, unless the player has put them to other use
  for (const a of Object.keys(DEFAULT_BINDINGS) as Action[]) {
    if (saved.bindings?.[a]) continue;
    const taken = Object.entries(saved.bindings ?? {}).flatMap(([b, codes]) => (b === a ? [] : (codes as string[])));
    bindings[a] = bindings[a].filter((c) => !taken.includes(c));
  }
  // settings saved before Use existed had Space on "dig facing"; Space is Use now (as in the iso classics)
  if (!saved.bindings?.use && bindings.digAhead.includes('Space')) bindings.digAhead = bindings.digAhead.filter((c) => c !== 'Space');
  current = { bindings, digGuides: saved.digGuides ?? true, muted: saved.muted ?? false, devMode: saved.devMode ?? false, minimap: saved.minimap ?? true };
  return current;
}

export function saveSettings() {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings()));
  } catch {
    // storage blocked: settings last for this session only
  }
}

export function resetBindings() {
  settings().bindings = structuredClone(DEFAULT_BINDINGS);
  saveSettings();
}

/** Bind `code` to slot `slot` of `action`, removing it from any other action. Returns the action it was taken from. */
export function bind(action: Action, slot: number, code: string): Action | null {
  const b = settings().bindings;
  let stolen: Action | null = null;
  for (const a of Object.keys(b) as Action[]) {
    if (a === action) continue;
    if (b[a].includes(code)) {
      b[a] = b[a].filter((c) => c !== code);
      stolen = a;
    }
  }
  const list = b[action].filter((c) => c !== code);
  list.splice(slot, 0, code);
  b[action] = list.slice(0, 2);
  saveSettings();
  return stolen;
}

export function unbind(action: Action, slot: number) {
  const b = settings().bindings;
  b[action] = b[action].filter((_, i) => i !== slot);
  saveSettings();
}

export const ctl = {
  down: (input: Input, a: Action) => input.isDown(...settings().bindings[a]),
  pressed: (input: Input, a: Action) => input.wasPressed(...settings().bindings[a]),
  order: (input: Input, a: Action) => input.pressOrder(...settings().bindings[a]),
};

/** Movement keys currently held, most recently pressed first. */
export function heldDirs(input: Input): Key[] {
  const keys = (['left', 'right', 'up', 'down', 'rise', 'drop'] as const).map((k) => [k, ctl.order(input, k)] as const);
  return keys
    .filter(([, o]) => o > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k);
}

const NAMES: Record<string, string> = {
  ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', ArrowUp: 'UP', ArrowDown: 'DOWN', Space: 'SPACE', Escape: 'ESC',
  Enter: 'ENTER', Backspace: 'BKSP', Tab: 'TAB', ShiftLeft: 'L-SHIFT', ShiftRight: 'R-SHIFT', ControlLeft: 'L-CTRL',
  ControlRight: 'R-CTRL', AltLeft: 'L-ALT', AltRight: 'R-ALT', MetaLeft: 'L-CMD', MetaRight: 'R-CMD', PageUp: 'PG UP',
  PageDown: 'PG DN', Home: 'HOME', End: 'END', Delete: 'DEL', Insert: 'INS', CapsLock: 'CAPS', Minus: '-', Equal: '=',
  BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\',
  Backquote: '`',
};

export function keyName(code: string): string {
  if (NAMES[code]) return NAMES[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'NUM ' + code.slice(6);
  return code.toUpperCase();
}

/** "Q/Z" style label for an action's keys. */
export function keysFor(a: Action): string {
  return settings().bindings[a].map(keyName).join('/') || '--';
}

/** The primary key for an action, e.g. "Q". */
export function firstKey(a: Action): string {
  const c = settings().bindings[a][0];
  return c ? keyName(c) : '--';
}
