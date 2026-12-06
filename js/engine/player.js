import { GRID_PIXEL_WIDTH, GRID_PIXEL_HEIGHT } from './tilemap.js';
import {
  CORNER_SLIDE_MARGIN,
  CORNER_SLIDE_SPEED,
  circleIntersectsTileRect,
  moveWithTileCollision,
} from './collision.js';

export const PLAYER_RADIUS = 10;
export const PLAYER_MAX_SPEED = 192;
export const PLAYER_ACCEL = 1850;
export const PLAYER_FRICTION = 2050;
export const PLAYER_TURN_BOOST = 1.4;

export {
  CORNER_SLIDE_MARGIN,
  CORNER_SLIDE_SPEED,
  circleIntersectsTileRect,
  moveWithTileCollision,
};

const MIN_AIM_MOVE_SQ = 4;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Computes smooth sub-pixel velocity using isotropic vector-space acceleration,
 * extra reversal responsiveness, and crisp friction stopping.
 */
export function approachVelocity(
  vx,
  vy,
  dirX,
  dirY,
  moving,
  dt,
  {
    maxSpeed = PLAYER_MAX_SPEED,
    accel = PLAYER_ACCEL,
    friction = PLAYER_FRICTION,
    turnBoost = PLAYER_TURN_BOOST,
  } = {}
) {
  if (!Number.isFinite(dt) || dt <= 0) {
    return { vx, vy };
  }

  const targetVx = moving ? dirX * maxSpeed : 0;
  const targetVy = moving ? dirY * maxSpeed : 0;

  let rate = friction;
  if (moving) {
    const dot = vx * targetVx + vy * targetVy;
    rate = dot < 0 ? accel * turnBoost : accel;
  }

  const diffX = targetVx - vx;
  const diffY = targetVy - vy;
  const diffLen = Math.hypot(diffX, diffY);
  const maxStep = rate * dt;

  let nextVx = vx;
  let nextVy = vy;

  if (diffLen <= maxStep || diffLen === 0) {
    nextVx = targetVx;
    nextVy = targetVy;
  } else {
    nextVx += (diffX / diffLen) * maxStep;
    nextVy += (diffY / diffLen) * maxStep;
  }

  const speed = Math.hypot(nextVx, nextVy);
  if (speed > maxSpeed && speed > 0) {
    const scale = maxSpeed / speed;
    nextVx *= scale;
    nextVy *= scale;
  }

  if (!moving && Math.hypot(nextVx, nextVy) < 0.5) {
    nextVx = 0;
    nextVy = 0;
  }

  return { vx: nextVx, vy: nextVy };
}

/**
 * Player rescuer kinematic body with sub-pixel velocity, smooth accel/friction,
 * corner-sliding movement, and responsive headlamp aim tracking.
 */
export class PlayerRescuer {
  constructor({
    x = GRID_PIXEL_WIDTH * 0.5,
    y = GRID_PIXEL_HEIGHT * 0.5,
    radius = PLAYER_RADIUS,
    maxSpeed = PLAYER_MAX_SPEED,
    accel = PLAYER_ACCEL,
    friction = PLAYER_FRICTION,
    turnBoost = PLAYER_TURN_BOOST,
    facingAngle = 0,
  } = {}) {
    this.radius = radius;
    this.maxSpeed = maxSpeed;
    this.accel = accel;
    this.friction = friction;
    this.turnBoost = turnBoost;

    this.x = x;
    this.y = y;
    this.prevX = x;
    this.prevY = y;
    this.vx = 0;
    this.vy = 0;
    this.facingAngle = facingAngle;
    this.aimAngle = facingAngle;
    this.stepPhase = 0;
    this.distanceMoved = 0;
    this.slidingCorner = false;
    this.blockedX = false;
    this.blockedY = false;

    this._lastMouseX = null;
    this._lastMouseY = null;
    this._useMouseAim = false;
  }

  reset(x = GRID_PIXEL_WIDTH * 0.5, y = GRID_PIXEL_HEIGHT * 0.5, facingAngle = 0) {
    this.x = x;
    this.y = y;
    this.prevX = x;
    this.prevY = y;
    this.vx = 0;
    this.vy = 0;
    this.facingAngle = facingAngle;
    this.aimAngle = facingAngle;
    this.stepPhase = 0;
    this.distanceMoved = 0;
    this.slidingCorner = false;
    this.blockedX = false;
    this.blockedY = false;
    this._lastMouseX = null;
    this._lastMouseY = null;
    this._useMouseAim = false;
  }

  update(dt, tickInput, tileMap = null, { speedMultiplier = 1, moveResolver = null } = {}) {
    if (!Number.isFinite(dt) || dt <= 0) {
      return this.getSnapshot();
    }

    this.prevX = this.x;
    this.prevY = this.y;

    const move = tickInput && tickInput.move ? tickInput.move : { x: 0, y: 0, moving: false };
    const effectiveMaxSpeed = this.maxSpeed * clamp(speedMultiplier, 0.25, 2);

    const nextVel = approachVelocity(
      this.vx,
      this.vy,
      move.x,
      move.y,
      Boolean(move.moving),
      dt,
      {
        maxSpeed: effectiveMaxSpeed,
        accel: this.accel,
        friction: this.friction,
        turnBoost: this.turnBoost,
      }
    );

    this.vx = nextVel.vx;
    this.vy = nextVel.vy;

    const dx = this.vx * dt;
    const dy = this.vy * dt;

    const solver = typeof moveResolver === 'function' ? moveResolver : moveWithTileCollision;
    const resolved = solver(this.x, this.y, dx, dy, this.radius, tileMap, move, dt);

    this.x = resolved.x;
    this.y = resolved.y;
    this.blockedX = Boolean(resolved.blockedX);
    this.blockedY = Boolean(resolved.blockedY);
    this.slidingCorner = Boolean(resolved.slidingCorner);

    if (this.blockedX && !this.slidingCorner) {
      this.vx = 0;
    }
    if (this.blockedY && !this.slidingCorner) {
      this.vy = 0;
    }

    const stepDist = Math.hypot(this.x - this.prevX, this.y - this.prevY);
    this.distanceMoved += stepDist;
    if (stepDist > 0.05) {
      this.stepPhase = (this.stepPhase + stepDist * 0.14) % (Math.PI * 2);
    }

    if (move.moving) {
      this.facingAngle = Math.atan2(move.y, move.x);
    } else if (Math.hypot(this.vx, this.vy) > 12) {
      this.facingAngle = Math.atan2(this.vy, this.vx);
    }

    const mouse = tickInput ? tickInput.mouse : null;
    if (mouse && mouse.hasMoved && mouse.inside) {
      if (this._lastMouseX === null || this._lastMouseY === null) {
        this._lastMouseX = mouse.x;
        this._lastMouseY = mouse.y;
      } else {
        const mdx = mouse.x - this._lastMouseX;
        const mdy = mouse.y - this._lastMouseY;
        if (mdx * mdx + mdy * mdy >= MIN_AIM_MOVE_SQ) {
          this._useMouseAim = true;
          this._lastMouseX = mouse.x;
          this._lastMouseY = mouse.y;
        }
      }
    }

    if (this._useMouseAim && mouse && mouse.inside) {
      this.aimAngle = Math.atan2(mouse.y - this.y, mouse.x - this.x);
    } else {
      this.aimAngle = this.facingAngle;
    }

    return this.getSnapshot();
  }

  getRenderPosition(alpha = 1) {
    const t = clamp(alpha, 0, 1);
    return {
      x: this.prevX + (this.x - this.prevX) * t,
      y: this.prevY + (this.y - this.prevY) * t,
    };
  }

  getBounds() {
    return {
      x: this.x,
      y: this.y,
      radius: this.radius,
    };
  }

  getSnapshot() {
    return {
      x: this.x,
      y: this.y,
      prevX: this.prevX,
      prevY: this.prevY,
      vx: this.vx,
      vy: this.vy,
      speed: Math.hypot(this.vx, this.vy),
      radius: this.radius,
      facingAngle: this.facingAngle,
      aimAngle: this.aimAngle,
      stepPhase: this.stepPhase,
      slidingCorner: this.slidingCorner,
      blockedX: this.blockedX,
      blockedY: this.blockedY,
      moving: Math.hypot(this.vx, this.vy) > 1,
    };
  }
}
