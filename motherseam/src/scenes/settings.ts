// Settings: see and change every key binding, plus a couple of toggles.

import { drawText } from '@games/engine';
import { drawBackground } from '../render/background';
import { ACTIONS, bind, unbind, resetBindings, keyName, settings, saveSettings, type Action } from '../game/settings';
import { panel, titleText } from '../game/ui';
import { W, H, type Game, type Scene } from '../game/game';

// two columns of actions: label, then two key slots
const ROW_H = 16;
const TOP = 50;
const COL_X = [14, 326];
const LABEL_W = 132;
const SLOT_W = 76;
const PER_COL = Math.ceil(ACTIONS.length / 2);

function cellOf(i: number): [number, number] {
  return [COL_X[Math.floor(i / PER_COL)], TOP + (i % PER_COL) * ROW_H];
}

export class SettingsScene implements Scene {
  private capture: { action: Action; slot: number } | null = null;
  private msg = '';
  private msgT = 0;
  private hoverNote = '';

  constructor(
    private game: Game,
    /** Scene to return to (title, or a paused level). */
    private back: Scene,
  ) {}

  update(dt: number) {
    const input = this.game.input;
    const ui = this.game.ui;
    this.msgT -= dt;

    if (this.capture) {
      ui.manual();
      // the next key pressed becomes the binding; Escape cancels
      const codes = input.pressedCodes();
      if (codes.includes('Escape')) {
        this.capture = null;
        input.consume('Escape');
      } else if (codes.length) {
        const { action, slot } = this.capture;
        const code = codes[0];
        const stolen = bind(action, slot, code);
        const label = ACTIONS.find((a) => a.id === action)!.label;
        this.say(stolen ? `${keyName(code)} moved from ${ACTIONS.find((a) => a.id === stolen)!.label} to ${label}` : `${label}: ${keyName(code)}`);
        this.capture = null;
        input.consume(...codes);
      }
      return;
    }

    if (input.wasPressed('Escape')) return this.close();
    const b = settings().bindings;
    this.hoverNote = '';
    ACTIONS.forEach((a, i) => {
      const [cx, y] = cellOf(i);
      const slots = [cx + LABEL_W, cx + LABEL_W + SLOT_W + 4];
      if ((ui.hover(cx, y, LABEL_W + SLOT_W * 2 + 8, ROW_H) || slots.some((x) => ui.isFocused(x, y, SLOT_W, ROW_H - 2))) && a.note) this.hoverNote = `${a.label}: ${a.note}`;
      slots.forEach((x, slot) => {
        const code = b[a.id][slot];
        if (ui.button(x, y, SLOT_W, ROW_H - 2, code ? keyName(code) : '--')) this.capture = { action: a.id, slot: Math.min(slot, b[a.id].length) };
        // right-click (or Delete on the focused slot) clears it
        if (code && ((input.mouse.rightPressed && ui.hover(x, y, SLOT_W, ROW_H - 2)) || (ui.isFocused(x, y, SLOT_W, ROW_H - 2) && input.wasPressed('Delete', 'Backspace')))) {
          unbind(a.id, slot);
          this.say(`Cleared ${keyName(code)}`);
        }
      });
    });

    const s = settings();
    const by = TOP + PER_COL * ROW_H + 10;
    const bx = 120;
    if (ui.button(bx, by, 150, 18, `Dig guides: ${s.digGuides ? 'ON' : 'OFF'}`)) {
      s.digGuides = !s.digGuides;
      saveSettings();
    }
    if (ui.button(bx + 158, by, 110, 18, `Sound: ${s.muted ? 'OFF' : 'ON'}`)) {
      s.muted = !s.muted;
      this.game.synth.muted = s.muted;
      saveSettings();
    }
    if (ui.button(bx + 276, by, 116, 18, 'Reset keys')) {
      resetBindings();
      this.say('Keys reset to defaults');
    }
    if (ui.button(bx + 20, by + 22, 234, 18, `Developer mode: ${s.devMode ? 'ON' : 'OFF'}`, { selected: s.devMode })) {
      s.devMode = !s.devMode;
      saveSettings();
      this.say(s.devMode ? 'Developer mode on - see How to use' : 'Developer mode off');
    }
    if (ui.hover(bx + 20, by + 22, 234, 18)) this.hoverNote = 'Developer mode: every world and level open, level stats, skip levels, edit and fix campaign levels';
    if (ui.button(bx + 260, by + 22, 112, 18, 'How to use')) this.game.go(new DevGuideScene(this.game, this));
    if (ui.button(16, H - 30, 80, 22, 'Back')) this.close();
  }

  private say(text: string) {
    this.msg = text;
    this.msgT = 3;
  }

  private close() {
    this.game.go(this.back);
  }

  draw(ctx: CanvasRenderingContext2D) {
    drawBackground(ctx, 'frost', this.game.time, W, H);
    titleText(ctx, 'SETTINGS', W / 2, 10, 3);
    drawText(ctx, 'CLICK A KEY TO CHANGE IT - RIGHT-CLICK CLEARS.  KEYBOARD: ARROWS, ENTER, DELETE', W / 2, 38, { align: 'center', color: '#a8b0d0' });
    panel(ctx, 6, TOP - 6, W - 12, PER_COL * ROW_H + 40, 0.8);
    ACTIONS.forEach((a, i) => {
      const [cx, y] = cellOf(i);
      drawText(ctx, a.label + (a.note ? '*' : ''), cx, y + 4, { color: '#fff4c0' });
    });
    drawText(ctx, this.hoverNote || '* HOVER FOR NOTES', W / 2, H - 46, { align: 'center', color: '#8a90b0' });
    this.game.ui.draw(ctx);
    if (this.capture) {
      const label = ACTIONS.find((a) => a.id === this.capture!.action)!.label;
      panel(ctx, W / 2 - 150, H / 2 - 24, 300, 48, 0.95);
      drawText(ctx, `PRESS A KEY FOR: ${label.toUpperCase()}`, W / 2, H / 2 - 12, { align: 'center', color: '#ffe080' });
      drawText(ctx, 'ESC TO CANCEL', W / 2, H / 2 + 4, { align: 'center', color: '#8a8aa0' });
    }
    if (this.msgT > 0) drawText(ctx, this.msg, W / 2 + 40, H - 24, { align: 'center', color: '#80ff90' });
  }
}

// ---------------------------------------------------------------------------------------------

/** How developer mode works, with its on/off switch. */
export class DevGuideScene implements Scene {
  constructor(
    private game: Game,
    /** Scene to return to (settings, or level select). */
    private back: Scene,
  ) {}

  update() {
    const input = this.game.input;
    const ui = this.game.ui;
    const s = settings();
    if (input.wasPressed('Escape')) return this.game.go(this.back);
    if (ui.button(W / 2 - 117, H - 52, 234, 18, `Developer mode: ${s.devMode ? 'ON' : 'OFF'}`, { selected: s.devMode })) {
      s.devMode = !s.devMode;
      saveSettings();
    }
    if (ui.button(16, H - 30, 80, 22, 'Back')) this.game.go(this.back);
  }

  draw(ctx: CanvasRenderingContext2D) {
    drawBackground(ctx, 'frost', this.game.time, W, H);
    titleText(ctx, 'DEVELOPER MODE', W / 2, 10, 3);
    drawText(ctx, 'FOR TESTING LEVELS AND FIXING THEM. TURN IT ON OR OFF HERE OR IN SETTINGS.', W / 2, 38, { align: 'center', color: '#a8b0d0' });
    panel(ctx, 20, 50, W - 40, 242, 0.8);
    const lines: [string, string][] = [
      ['LEVELS', 'Every world and level is open, on both the 2D and Iso tracks.'],
      ['', 'Each level tile shows its difficulty (.02 easy to .96 hard).'],
      ['', 'H = hand-built level,  F = a level you have fixed.'],
      ['', 'Hover a level: its gold, how much needs digging, wardens, seed.'],
      ['PLAYING', 'N skips to the next level, H goes back one - no need to win.'],
      ['', 'L opens the level you are on in the editor.  Lives never run out.'],
      ['', 'The green line above the HUD shows difficulty, wardens and seed.'],
      ['FIXING', 'In the editor, Save fix replaces the campaign level with yours'],
      ['', '(on this computer). Check asks the solver and test runner if it'],
      ['', 'can be beaten; Test plays your edits; Play runs the saved level.'],
      ['', 'Revert throws your fix away and brings the original back.'],
      ['SHARING', 'Level select > Export fixes downloads them all as one file.'],
      ['', 'Fixes pasted into src/game/fixes.ts ship with the game.'],
    ];
    lines.forEach(([k, v], i) => {
      drawText(ctx, k, 34, 60 + i * 17, { color: '#80ffb0' });
      drawText(ctx, v, 104, 60 + i * 17, { color: '#e0e0f0' });
    });
    this.game.ui.draw(ctx);
  }
}
