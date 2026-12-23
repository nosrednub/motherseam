// The 2D camera for levels bigger than the screen: it glides after the runner, looks a little
// ahead the way they're going, and can be pushed around by hand to scout the level. Pure numbers
// (world pixels in, a view centre out), so it is easy to test.

/** How far ahead the camera looks, in pixels, along each axis. */
export const LEAD_X = 56;
export const LEAD_Y = 32;
/** How quickly the camera catches up with where it wants to be (per second; higher is snappier). */
export const FOLLOW_RATE = 5;
/** How quickly the look-ahead swings round when the runner turns. */
export const LEAD_RATE = 2.2;
/** The runner is never let closer than this to the edge of the view. */
export const EDGE_MARGIN = 40;
/** Look-around pan speed, pixels per second. */
export const PAN_SPEED = 360;
/** A jump bigger than this (a restart, a teleport) snaps the camera instead of gliding. */
const SNAP_DIST = 6 * 16;

export class FollowCam {
  /** View centre, in world pixels. */
  x = 0;
  y = 0;
  /** Current look-ahead offset. */
  leadX = 0;
  leadY = 0;
  private dirX = 0;
  private dirY = 0;
  private lastX = NaN;
  private lastY = NaN;
  /** True while the player is panning by hand. */
  looking = false;

  constructor(
    /** View size in pixels. */
    public vw: number,
    public vh: number,
    /** Map size in pixels. */
    public mw: number,
    public mh: number,
  ) {}

  /** Jump straight to the runner (level start, restart). */
  snap(tx: number, ty: number) {
    this.lastX = tx;
    this.lastY = ty;
    this.leadX = this.leadY = 0;
    this.dirX = this.dirY = 0;
    this.looking = false;
    this.x = this.clampX(tx);
    this.y = this.clampY(ty);
  }

  /**
   * Follow the runner, whose centre is at (tx, ty) in world pixels. `pan` is the look-around
   * input (-1..1 on each axis) while the look key is held, or null.
   */
  update(dt: number, tx: number, ty: number, pan: { x: number; y: number } | null = null) {
    if (!Number.isFinite(this.lastX) || Math.hypot(tx - this.lastX, ty - this.lastY) > SNAP_DIST) {
      this.snap(tx, ty);
      return;
    }
    // which way the runner is heading: sideways it remembers, up and down it forgets once they stop
    const mx = tx - this.lastX, my = ty - this.lastY;
    if (Math.abs(mx) > 0.01) this.dirX = Math.sign(mx);
    this.dirY = Math.abs(my) > 0.01 ? Math.sign(my) : 0;
    this.lastX = tx;
    this.lastY = ty;
    const kl = 1 - Math.exp(-LEAD_RATE * dt);
    this.leadX += (this.dirX * LEAD_X - this.leadX) * kl;
    this.leadY += (this.dirY * LEAD_Y - this.leadY) * kl;

    if (pan) {
      // scouting: the camera goes where the arrows push it, anywhere on the map
      this.looking = true;
      this.x = this.clampX(this.x + pan.x * PAN_SPEED * dt);
      this.y = this.clampY(this.y + pan.y * PAN_SPEED * dt);
      return;
    }
    this.looking = false;
    const k = 1 - Math.exp(-FOLLOW_RATE * dt);
    let x = this.x + (this.clampX(tx + this.leadX) - this.x) * k;
    let y = this.y + (this.clampY(ty + this.leadY) - this.y) * k;
    // however fast they fall, the runner stays on screen
    const mxr = Math.max(0, this.vw / 2 - EDGE_MARGIN), myr = Math.max(0, this.vh / 2 - EDGE_MARGIN);
    x = Math.max(tx - mxr, Math.min(tx + mxr, x));
    y = Math.max(ty - myr, Math.min(ty + myr, y));
    this.x = this.clampX(x);
    this.y = this.clampY(y);
  }

  /** Keep the view inside the map (or centred on it, if the map is narrower than the view). */
  clampX(x: number): number {
    return clampAxis(x, this.vw, this.mw);
  }
  clampY(y: number): number {
    return clampAxis(y, this.vh, this.mh);
  }

  /** Where the map's top-left corner goes on screen: whole pixels, so the art stays crisp. */
  offset(): { ox: number; oy: number } {
    return {
      ox: this.mw <= this.vw ? Math.floor((this.vw - this.mw) / 2) : Math.round(this.vw / 2 - this.x),
      oy: this.mh <= this.vh ? Math.floor((this.vh - this.mh) / 2) : Math.round(this.vh / 2 - this.y),
    };
  }
}

function clampAxis(c: number, view: number, map: number): number {
  if (map <= view) return map / 2;
  return Math.max(view / 2, Math.min(map - view / 2, c));
}

/**
 * The zoom that shows a whole map in the view. Crisp fractions (1/2, 1/3, 1/4...) are used when
 * they fill most of the screen; otherwise the exact fit. Never more than 1.
 */
export function fitZoom(mw: number, mh: number, vw: number, vh: number): number {
  const s = Math.min(vw / mw, vh / mh);
  if (s >= 1) return 1;
  const crisp = 1 / Math.ceil(1 / s);
  return crisp >= s * 0.75 ? crisp : s;
}

/** Pixels per cell for a minimap that fits `box`: whole pixels (up to `max`) when they fit, else a fraction. */
export function minimapScale(w: number, h: number, boxW: number, boxH: number, max = 3): number {
  const s = Math.min(boxW / w, boxH / h);
  return s >= 1 ? Math.min(max, Math.floor(s)) : s;
}
