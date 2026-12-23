// A fixed-resolution pixel canvas that scales up crisply to fill its container.

export interface Screen {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  scale: number;
  /** Convert a client (mouse) position to native pixel coordinates. */
  toNative(clientX: number, clientY: number): { x: number; y: number };
}

export function createScreen(container: HTMLElement, width: number, height: number): Screen {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.imageRendering = 'pixelated';
  canvas.style.display = 'block';
  container.appendChild(canvas);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const screen: Screen = {
    canvas,
    ctx,
    width,
    height,
    scale: 1,
    toNative(clientX, clientY) {
      const r = canvas.getBoundingClientRect();
      return {
        x: ((clientX - r.left) / r.width) * width,
        y: ((clientY - r.top) / r.height) * height,
      };
    },
  };

  const fit = () => {
    const cw = container.clientWidth;
    const ch = container.clientHeight;
    let s = Math.min(cw / width, ch / height);
    // Prefer whole-number scaling so pixels stay square; fall back to fractional on small windows.
    if (s >= 2) s = Math.floor(s);
    screen.scale = s;
    canvas.style.width = `${Math.floor(width * s)}px`;
    canvas.style.height = `${Math.floor(height * s)}px`;
  };
  window.addEventListener('resize', fit);
  fit();
  return screen;
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return c;
}

export function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  return c.getContext('2d', { willReadFrequently: true })!;
}
