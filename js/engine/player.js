import { TILE_SIZE, GRID_PIXEL_WIDTH, GRID_PIXEL_HEIGHT } from './tilemap.js';

export const PLAYER_RADIUS = 10;
export const PLAYER_MAX_SPEED = 185;
export const PLAYER_ACCEL = 1750;
export const PLAYER_FRICTION = 1950;
export const PLAYER_TURN_BOOST = 1.4;
export const CORNER_SLIDE_MARGIN = 11;
export const CORNER_SLIDE_SPEED = 165;

const COLLISION_SKIN = 0.01;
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
 * Tests circle-vs-tile AABB intersection and returns push-out normal and penetration.
 */
export function circleIntersectsTileRect(cx, cy, radius, col, row, tileSize = TILE_SIZE) {
  const rx = col * tileSize;
  const ry = row * tileSize;
  const closestX = clamp(cx, rx, rx + tileSize);
  const closestY = clamp(cy, ry, ry + tileSize);

  const dx = cx - closestX;
  const dy = cy - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= radius * radius) {
    return { hit: false, nx: 0, ny: 0, penetration: 0 };
  }

  const dist = Math.sqrt(distSq);
  if (dist > 1e-6) {
    return {
      hit: true,
      nx: dx / dist,
      ny: dy / dist,
      penetration: radius - dist,
    };
  }

  // Circle center is inside the tile rect; push out via shortest face
  const leftDist = cx - rx;
  const rightDist = rx + tileSize - cx;
  const topDist = cy - ry;
  const bottomDist = ry + tileSize - cy;
  const minDist = Math.min(leftDist, rightDist, topDist, bottomDist);

  if (minDist === leftDist) return { hit: true, nx: -1, ny: 0, penetration: radius + leftDist };
  if (minDist === rightDist) return { hit: true, nx: 1, ny: 0, penetration: radius + rightDist };
  if (minDist === topDist) return { hit: true, nx: 0, ny: -1, penetration: radius + topDist };
  return { hit: true, nx: 0, ny: 1, penetration: radius + bottomDist };
}

function resolveAxisX(x, y, dx, radius, tileMap) {
  if (dx === 0) {
    return { x, blocked: false, hitCol: null };
  }

  const tileSize = tileMap.tileSize;
  const nextX = x + dx;
  const minRow = Math.floor((y - radius + COLLISION_SKIN) / tileSize);
  const maxRow = Math.floor((y + radius - COLLISION_SKIN) / tileSize);

  if (dx > 0) {
    const startCol = Math.floor((x + radius - COLLISION_SKIN) / tileSize);
    const endCol = Math.floor((nextX + radius - COLLISION_SKIN) / tileSize);
    for (let col = startCol; col <= endCol; col++) {
      for (let row = minRow; row <= maxRow; row++) {
        if (tileMap.isSolid(col, row)) {
          const limitX = col * tileSize - radius;
          return { x: Math.min(nextX, limitX), blocked: true, hitCol: col };
        }
      }
    }
  } else {
    const startCol = Math.floor((x - radius + COLLISION_SKIN) / tileSize);
    const endCol = Math.floor((nextX - radius + COLLISION_SKIN) / tileSize);
    for (let col = startCol; col >= endCol; col--) {
      for (let row = minRow; row <= maxRow; row++) {
        if (tileMap.isSolid(col, row)) {
          const limitX = (col + 1) * tileSize + radius;
          return { x: Math.max(nextX, limitX), blocked: true, hitCol: col };
        }
      }
    }
  }

  return { x: nextX, blocked: false, hitCol: null };
}

function resolveAxisY(x, y, dy, radius, tileMap) {
  if (dy === 0) {
    return { y, blocked: false, hitRow: null };
  }

  const tileSize = tileMap.tileSize;
  const nextY = y + dy;
  const minCol = Math.floor((x - radius + COLLISION_SKIN) / tileSize);
  const maxCol = Math.floor((x + radius - COLLISION_SKIN) / tileSize);

  if (dy > 0) {
    const startRow = Math.floor((y + radius - COLLISION_SKIN) / tileSize);
    const endRow = Math.floor((nextY + radius - COLLISION_SKIN) / tileSize);
    for (let row = startRow; row <= endRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        if (tileMap.isSolid(col, row)) {
          const limitY = row * tileSize - radius;
          return { y: Math.min(nextY, limitY), blocked: true, hitRow: row };
        }
      }
    }
  } else {
    const startRow = Math.floor((y - radius + COLLISION_SKIN) / tileSize);
    const endRow = Math.floor((nextY - radius + COLLISION_SKIN) / tileSize);
    for (let row = startRow; row >= endRow; row--) {
      for (let col = minCol; col <= maxCol; col++) {
        if (tileMap.isSolid(col, row)) {
          const limitY = (row + 1) * tileSize + radius;
          return { y: Math.max(nextY, limitY), blocked: true, hitRow: row };
        }
      }
    }
  }

  return { y: nextY, blocked: false, hitRow: null };
}

function tryHorizontalCornerSlide(x, y, hitCol, radius, tileMap, slideStep, slideMargin) {
  const tileSize = tileMap.tileSize;
  const minRow = Math.floor((y - radius + COLLISION_SKIN) / tileSize);
  const maxRow = Math.floor((y + radius - COLLISION_SKIN) / tileSize);
  if (minRow === maxRow) {
    return { y, slid: false };
  }

  const topBlocked = tileMap.isSolid(hitCol, minRow);
  const bottomBlocked = tileMap.isSolid(hitCol, maxRow);
  const curCol = Math.floor(x / tileSize);

  if (topBlocked && !bottomBlocked && !tileMap.isSolid(curCol, maxRow)) {
    const seamY = (minRow + 1) * tileSize;
    const overlap = seamY - (y - radius);
    if (overlap > 0 && overlap <= slideMargin) {
      const targetY = seamY + radius + COLLISION_SKIN;
      const step = Math.min(targetY - y, slideStep);
      const test = resolveAxisY(x, y, step, radius, tileMap);
      return { y: test.y, slid: test.y > y };
    }
  }

  if (bottomBlocked && !topBlocked && !tileMap.isSolid(curCol, minRow)) {
    const seamY = maxRow * tileSize;
    const overlap = (y + radius) - seamY;
    if (overlap > 0 && overlap <= slideMargin) {
      const targetY = seamY - radius - COLLISION_SKIN;
      const step = Math.max(targetY - y, -slideStep);
      const test = resolveAxisY(x, y, step, radius, tileMap);
      return { y: test.y, slid: test.y < y };
    }
  }

  return { y, slid: false };
}

function tryVerticalCornerSlide(x, y, hitRow, radius, tileMap, slideStep, slideMargin) {
  const tileSize = tileMap.tileSize;
  const minCol = Math.floor((x - radius + COLLISION_SKIN) / tileSize);
  const maxCol = Math.floor((x + radius - COLLISION_SKIN) / tileSize);
  if (minCol === maxCol) {
    return { x, slid: false };
  }

  const leftBlocked = tileMap.isSolid(minCol, hitRow);
  const rightBlocked = tileMap.isSolid(maxCol, hitRow);
  const curRow = Math.floor(y / tileSize);

  if (leftBlocked && !rightBlocked && !tileMap.isSolid(maxCol, curRow)) {
    const seamX = (minCol + 1) * tileSize;
    const overlap = seamX - (x - radius);
    if (overlap > 0 && overlap <= slideMargin) {
      const targetX = seamX + radius + COLLISION_SKIN;
      const step = Math.min(targetX - x, slideStep);
      const test = resolveAxisX(x, y, step, radius, tileMap);
      return { x: test.x, slid: test.x > x };
    }
  }

  if (rightBlocked && !leftBlocked && !tileMap.isSolid(minCol, curRow)) {
    const seamX = maxCol * tileSize;
    const overlap = (x + radius) - seamX;
    if (overlap > 0 && overlap <= slideMargin) {
      const targetX = seamX - radius - COLLISION_SKIN;
      const step = Math.max(targetX - x, -slideStep);
      const test = resolveAxisX(x, y, step, radius, tileMap);
      return { x: test.x, slid: test.x < x };
    }
  }

  return { x, slid: false };
}

function depenetrateCircleCorners(x, y, radius, tileMap) {
  const tileSize = tileMap.tileSize;
  const minCol = Math.floor((x - radius) / tileSize);
  const maxCol = Math.floor((x + radius) / tileSize);
  const minRow = Math.floor((y - radius) / tileSize);
  const maxRow = Math.floor((y + radius) / tileSize);

  let nextX = x;
  let nextY = y;

  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      if (!tileMap.isSolid(col, row)) {
        continue;
      }

      const hit = circleIntersectsTileRect(nextX, nextY, radius, col, row, tileSize);
      if (!hit.hit) {
        continue;
      }

      // Suppress internal seam normals when the neighbor in the push direction is also solid
      let nx = hit.nx;
      let ny = hit.ny;
      if (nx > 0.1 && tileMap.isSolid(col + 1, row)) nx = 0;
      if (nx < -0.1 && tileMap.isSolid(col - 1, row)) nx = 0;
      if (ny > 0.1 && tileMap.isSolid(col, row + 1)) ny = 0;
      if (ny < -0.1 && tileMap.isSolid(col, row - 1)) ny = 0;

      const normLen = Math.hypot(nx, ny);
      if (normLen > 1e-6) {
        nextX += (nx / normLen) * hit.penetration;
        nextY += (ny / normLen) * hit.penetration;
      }
    }
  }

  return { x: nextX, y: nextY };
}

/**
 * Moves a circular rescuer body through a TileMap with sub-stepping,
 * corner-sliding forgiveness around tight 1-tile corners, and seam-safe depenetration.
 */
export function moveWithTileCollision(
  x,
  y,
  dx,
  dy,
  radius,
  tileMap,
  inputDir = { x: 0, y: 0 },
  dt = 1 / 60,
  {
    slideMargin = CORNER_SLIDE_MARGIN,
    slideSpeed = CORNER_SLIDE_SPEED,
  } = {}
) {
  if (!tileMap) {
    return {
      x: clamp(x + dx, radius, GRID_PIXEL_WIDTH - radius),
      y: clamp(y + dy, radius, GRID_PIXEL_HEIGHT - radius),
      blockedX: false,
      blockedY: false,
      slidingCorner: false,
    };
  }

  const totalDist = Math.hypot(dx, dy);
  const maxStepDist = Math.max(2, radius * 0.45);
  const subSteps = Math.max(1, Math.ceil(totalDist / maxStepDist));
  const stepDx = dx / subSteps;
  const stepDy = dy / subSteps;
  const slideStep = (slideSpeed * dt) / subSteps;

  let curX = x;
  let curY = y;
  let blockedX = false;
  let blockedY = false;
  let slidingCorner = false;

  for (let i = 0; i < subSteps; i++) {
    // 1. Horizontal step + corner-slide assist when squeezing into horizontal shaft
    const resX = resolveAxisX(curX, curY, stepDx, radius, tileMap);
    curX = resX.x;
    if (resX.blocked) {
      let slidThisStep = false;
      if (Math.abs(inputDir.y || 0) < 0.35 && resX.hitCol !== null) {
        const slideY = tryHorizontalCornerSlide(
          curX,
          curY,
          resX.hitCol,
          radius,
          tileMap,
          slideStep,
          slideMargin
        );
        if (slideY.slid) {
          curY = slideY.y;
          slidThisStep = true;
          slidingCorner = true;
          const retryX = resolveAxisX(curX, curY, stepDx * 0.5, radius, tileMap);
          curX = retryX.x;
        }
      }
      if (!slidThisStep) {
        blockedX = true;
      }
    }

    // 2. Vertical step + corner-slide assist when squeezing into vertical shaft
    const resY = resolveAxisY(curX, curY, stepDy, radius, tileMap);
    curY = resY.y;
    if (resY.blocked) {
      let slidThisStep = false;
      if (Math.abs(inputDir.x || 0) < 0.35 && resY.hitRow !== null) {
        const slideX = tryVerticalCornerSlide(
          curX,
          curY,
          resY.hitRow,
          radius,
          tileMap,
          slideStep,
          slideMargin
        );
        if (slideX.slid) {
          curX = slideX.x;
          slidThisStep = true;
          slidingCorner = true;
          const retryY = resolveAxisY(curX, curY, stepDy * 0.5, radius, tileMap);
          curY = retryY.y;
        }
      }
      if (!slidThisStep) {
        blockedY = true;
      }
    }

    // 3. Seam-safe corner rounding pass
    const rounded = depenetrateCircleCorners(curX, curY, radius, tileMap);
    curX = clamp(rounded.x, radius, tileMap.pixelWidth - radius);
    curY = clamp(rounded.y, radius, tileMap.pixelHeight - radius);
  }

  return {
    x: curX,
    y: curY,
    blockedX,
    blockedY,
    slidingCorner,
  };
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
