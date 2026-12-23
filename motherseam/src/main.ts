import { createScreen, startLoop, Input, Synth, drawText } from '@games/engine';
import { UI } from './game/ui';
import { W, H, type Game, type Scene } from './game/game';
import { TitleScene } from './scenes/menus';
import { PlayScene } from './scenes/play';
import { settings } from './game/settings';
import { bindDialogs, dialogOpen } from './game/dialog';
import { panel } from './game/ui';

const app = document.getElementById('app')!;
const screen = createScreen(app, W, H);
const input = new Input(window, screen);
bindDialogs(input);
// embedded in another page (a shared artifact), keys only reach the game once it has been clicked
app.addEventListener('mousedown', () => window.focus());
const synth = new Synth();
synth.muted = settings().muted;
const unlock = () => synth.unlock();
window.addEventListener('keydown', unlock);
window.addEventListener('mousedown', unlock);

const game: Game = {
  screen,
  input,
  synth,
  ui: new UI(input),
  time: 0,
  scene: null as unknown as Scene,
  go(scene) {
    this.scene = scene;
    input.consume('Enter', 'Space', 'Escape');
  },
};
game.scene = new TitleScene(game);
if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game;

startLoop(
  (dt) => {
    game.time += dt;
    input.beginFrame();
    game.ui.begin();
    game.scene.update(dt);
    game.ui.end();
    input.endFrame();
  },
  () => {
    screen.ctx.imageSmoothingEnabled = false;
    game.scene.draw(screen.ctx);
    if (!document.hasFocus() && !dialogOpen()) {
      // in a level it sits in the gap in the status bar, clear of the map and the level's name
      const [cx, y] = game.scene instanceof PlayScene ? [388, H - 19] : [W / 2, 4];
      panel(screen.ctx, cx - 70, y, 140, 16, 0.85);
      drawText(screen.ctx, 'CLICK TO PLAY', cx, y + 4, { align: 'center', color: '#ffe080' });
    }
  },
);
