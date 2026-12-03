import {
  GRID_COLS,
  GRID_ROWS,
  TILE_SIZE,
  GRID_PIXEL_WIDTH,
  GRID_PIXEL_HEIGHT,
  TILE_TYPES,
} from './tilemap.js';

export const CORNER_SLIDE_MARGIN = 11;
export const CORNER_SLIDE_SPEED = 165;

const COLLISION_SKIN = 0.01;
const RAY_EPSILON = 1e-6;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function normalizeAngle(angle) {
  let a = angle % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Tests axis-aligned bounding box overlap and returns minimum separation info.
 */
export function aabbIntersects(a, b) {
  const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);

  if (overlapX <= 0 || overlapY <= 0) {
    return { hit: false, nx: 0, ny: 0, overlapX: 0, overlapY: 0, penetration: 0 };
  }

  const centerAx = a.x + a.width * 0.5;
  const centerAy = a.y + a.height * 0.5;
  const centerBx = b.x + b.width * 0.5;
  const centerBy = b.y + b.height * 0.5;

  if (overlapX < overlapY) {
    const nx = centerAx < centerBx ? -1 : 1;
    return { hit: true, nx, ny: 0, overlapX, overlapY, penetration: overlapX };
  }

  const ny = centerAy < centerBy ? -1 : 1;
  return { hit: true, nx: 0, ny, overlapX, overlapY, penetration: overlapY };
}

/**
 * Tests circle vs arbitrary AABB rectangle and computes push-out normal + penetration.
 */
export function circleIntersectsAabb(cx, cy, radius, rect) {
  const closestX = clamp(cx, rect.x, rect.x + rect.width);
  const closestY = clamp(cy, rect.y, rect.y + rect.height);

  const dx = cx - closestX;
  const dy = cy - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= radius * radius) {
    return { hit: false, nx: 0, ny: 0, penetration: 0, closestX, closestY };
  }

  const dist = Math.sqrt(distSq);
  if (dist > RAY_EPSILON) {
    return {
      hit: true,
      nx: dx / dist,
      ny: dy / dist,
      penetration: radius - dist,
      closestX,
      closestY,
    };
  }

  const leftDist = cx - rect.x;
  const rightDist = rect.x + rect.width - cx;
  const topDist = cy - rect.y;
  const bottomDist = rect.y + rect.height - cy;
  const minDist = Math.min(leftDist, rightDist, topDist, bottomDist);

  if (minDist === leftDist) {
    return { hit: true, nx: -1, ny: 0, penetration: radius + leftDist, closestX, closestY };
  }
  if (minDist === rightDist) {
    return { hit: true, nx: 1, ny: 0, penetration: radius + rightDist, closestX, closestY };
  }
  if (minDist === topDist) {
    return { hit: true, nx: 0, ny: -1, penetration: radius + topDist, closestX, closestY };
  }
  return { hit: true, nx: 0, ny: 1, penetration: radius + bottomDist, closestX, closestY };
}

/**
 * Tests circle-vs-circle intersection.
 */
export function circleIntersectsCircle(x1, y1, r1, x2, y2, r2) {
  const dx = x1 - x2;
  const dy = y1 - y2;
  const sumR = r1 + r2;
  const distSq = dx * dx + dy * dy;

  if (distSq >= sumR * sumR) {
    return { hit: false, distance: Math.sqrt(distSq), nx: 0, ny: 0, penetration: 0 };
  }

  const distance = Math.sqrt(distSq);
  if (distance > RAY_EPSILON) {
    return {
      hit: true,
      distance,
      nx: dx / distance,
      ny: dy / distance,
      penetration: sumR - distance,
    };
  }

  return { hit: true, distance: 0, nx: 1, ny: 0, penetration: sumR };
}

/**
 * Tests circle vs tile cell AABB intersection.
 */
export function circleIntersectsTileRect(cx, cy, radius, col, row, tileSize = TILE_SIZE) {
  return circleIntersectsAabb(cx, cy, radius, {
    x: col * tileSize,
    y: row * tileSize,
    width: tileSize,
    height: tileSize,
  });
}

/**
 * Resolves a world-space AABB against all overlapping solid tiles in TileMap.
 */
export function resolveAabbAgainstTileMap(rect, tileMap) {
  if (!tileMap) {
    return {
      x: clamp(rect.x, 0, GRID_PIXEL_WIDTH - rect.width),
      y: clamp(rect.y, 0, GRID_PIXEL_HEIGHT - rect.height),
      hitX: false,
      hitY: false,
      collidedTiles: [],
    };
  }

  const tileSize = tileMap.tileSize;
  let x = rect.x;
  let y = rect.y;
  let hitX = false;
  let hitY = false;
  const collidedTiles = [];

  for (let pass = 0; pass < 3; pass++) {
    const minCol = Math.floor((x + COLLISION_SKIN) / tileSize);
    const maxCol = Math.floor((x + rect.width - COLLISION_SKIN) / tileSize);
    const minRow = Math.floor((y + COLLISION_SKIN) / tileSize);
    const maxRow = Math.floor((y + rect.height - COLLISION_SKIN) / tileSize);

    let best = null;
    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        if (!tileMap.isSolid(col, row)) {
          continue;
        }
        const overlap = aabbIntersects(
          { x, y, width: rect.width, height: rect.height },
          { x: col * tileSize, y: row * tileSize, width: tileSize, height: tileSize }
        );
        if (overlap.hit && (!best || overlap.penetration < best.overlap.penetration)) {
          best = { col, row, overlap };
        }
      }
    }

    if (!best) {
      break;
    }

    x += best.overlap.nx * best.overlap.penetration;
    y += best.overlap.ny * best.overlap.penetration;
    if (best.overlap.nx !== 0) hitX = true;
    if (best.overlap.ny !== 0) hitY = true;
    collidedTiles.push({ col: best.col, row: best.row });
  }

  return {
    x: clamp(x, 0, tileMap.pixelWidth - rect.width),
    y: clamp(y, 0, tileMap.pixelHeight - rect.height),
    hitX,
    hitY,
    collidedTiles,
  };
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

/**
 * Resolves residual circle-vs-tile corner penetrations while suppressing internal wall seam snags.
 */
export function resolveSolidTileCollisions(x, y, radius, tileMap) {
  if (!tileMap) {
    return {
      x: clamp(x, radius, GRID_PIXEL_WIDTH - radius),
      y: clamp(y, radius, GRID_PIXEL_HEIGHT - radius),
    };
  }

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

      let nx = hit.nx;
      let ny = hit.ny;
      if (nx > 0.1 && tileMap.isSolid(col + 1, row)) nx = 0;
      if (nx < -0.1 && tileMap.isSolid(col - 1, row)) nx = 0;
      if (ny > 0.1 && tileMap.isSolid(col, row + 1)) ny = 0;
      if (ny < -0.1 && tileMap.isSolid(col, row - 1)) ny = 0;

      const normLen = Math.hypot(nx, ny);
      if (normLen > RAY_EPSILON) {
        nextX += (nx / normLen) * hit.penetration;
        nextY += (ny / normLen) * hit.penetration;
      }
    }
  }

  return {
    x: clamp(nextX, radius, tileMap.pixelWidth - radius),
    y: clamp(nextY, radius, tileMap.pixelHeight - radius),
  };
}

/**
 * Moves a circular body through a TileMap with sub-stepping, solid wall AABB resolution,
 * 1-tile shaft corner-sliding forgiveness, and seam-safe corner rounding.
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

    const rounded = resolveSolidTileCollisions(curX, curY, radius, tileMap);
    curX = rounded.x;
    curY = rounded.y;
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
 * Returns all tile cells physically intersecting an entity circle.
 */
export function getOverlappingTiles(cx, cy, radius, tileMap) {
  if (!tileMap) {
    return [];
  }
  const tileSize = tileMap.tileSize;
  const minCol = Math.floor((cx - radius) / tileSize);
  const maxCol = Math.floor((cx + radius) / tileSize);
  const minRow = Math.floor((cy - radius) / tileSize);
  const maxRow = Math.floor((cy + radius) / tileSize);

  const hits = [];
  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      const cell = tileMap.getCell(col, row);
      if (!cell) {
        continue;
      }
      const overlap = circleIntersectsTileRect(cx, cy, radius, col, row, tileSize);
      if (overlap.hit) {
        hits.push({ cell, ...overlap });
      }
    }
  }
  return hits;
}

/**
 * Returns tiles within a circular world-space radius (used for unstable floor/ceiling stress proximity).
 */
export function getTilesWithinRadius(cx, cy, worldRadius, tileMap, predicate = null) {
  if (!tileMap || worldRadius < 0) {
    return [];
  }
  const tileSize = tileMap.tileSize;
  const minCol = Math.floor((cx - worldRadius) / tileSize);
  const maxCol = Math.floor((cx + worldRadius) / tileSize);
  const minRow = Math.floor((cy - worldRadius) / tileSize);
  const maxRow = Math.floor((cy + worldRadius) / tileSize);

  const results = [];
  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      const cell = tileMap.getCell(col, row);
      if (!cell) {
        continue;
      }
      if (predicate && !predicate(cell)) {
        continue;
      }
      const hit = circleIntersectsTileRect(cx, cy, worldRadius, col, row, tileSize);
      if (hit.hit) {
        const centerX = col * tileSize + tileSize * 0.5;
        const centerY = row * tileSize + tileSize * 0.5;
        results.push({
          cell,
          distance: Math.hypot(centerX - cx, centerY - cy),
          penetration: hit.penetration,
        });
      }
    }
  }
  return results;
}

/**
 * Checks whether an entity circle is trapped/crushed inside a solid collapsed tile or closed gate.
 */
export function checkGeometryCrush(cx, cy, radius, tileMap, minPenetrationRatio = 0.35) {
  if (!tileMap) {
    return { crushed: false, tile: null, penetration: 0 };
  }

  const centerInfo = tileMap.worldToTile(cx, cy);
  if (centerInfo.inBounds && tileMap.isSolid(centerInfo.col, centerInfo.row)) {
    const cell = tileMap.getCell(centerInfo.col, centerInfo.row);
    return { crushed: true, tile: cell, penetration: radius };
  }

  const minPen = radius * minPenetrationRatio;
  const overlapping = getOverlappingTiles(cx, cy, radius, tileMap);
  for (const item of overlapping) {
    if (tileMap.isSolid(item.cell.col, item.cell.row) && item.penetration >= minPen) {
      return { crushed: true, tile: item.cell, penetration: item.penetration };
    }
  }

  return { crushed: false, tile: null, penetration: 0 };
}

/**
 * Checks whether an entity overlaps active lethal hazards (falling rocks, debris, shockwaves, hazard AABBs).
 */
export function checkHazardOverlaps(entity, hazards = [], tileMap = null) {
  if (!entity || !Array.isArray(hazards) || hazards.length === 0) {
    return { hit: false, hits: [], safeZoneProtected: false };
  }

  const ex = entity.x;
  const ey = entity.y;
  const er = typeof entity.radius === 'number' ? entity.radius : 10;

  // Reinforced extraction shafts protect against overhead rockfalls
  if (tileMap) {
    const centerTile = tileMap.worldToTile(ex, ey);
    if (centerTile.inBounds && tileMap.isSafeZone(centerTile.col, centerTile.row)) {
      return { hit: false, hits: [], safeZoneProtected: true };
    }
  }

  const hits = [];
  for (const hazard of hazards) {
    if (!hazard || hazard.active === false || hazard.lethal === false) {
      continue;
    }

    let result;
    if (typeof hazard.width === 'number' && typeof hazard.height === 'number') {
      result = circleIntersectsAabb(ex, ey, er, hazard);
    } else {
      const hr = typeof hazard.radius === 'number' ? hazard.radius : 8;
      result = circleIntersectsCircle(ex, ey, er, hazard.x, hazard.y, hr);
    }

    if (result.hit) {
      hits.push({ hazard, ...result });
    }
  }

  return {
    hit: hits.length > 0,
    hits,
    safeZoneProtected: false,
  };
}

/**
 * Checks extraction zone overlap against reinforced extraction tiles (Type 4)
 * or optional custom extraction zone rectangles.
 */
export function checkExtractionZoneOverlap(entity, tileMap, customZones = null) {
  if (!entity) {
    return { inZone: false, fullyInside: false, tiles: [], customZones: [] };
  }

  const ex = entity.x;
  const ey = entity.y;
  const er = typeof entity.radius === 'number' ? entity.radius : 10;

  const matchedTiles = [];
  let fullyInside = false;

  if (tileMap) {
    const centerTile = tileMap.worldToTile(ex, ey);
    if (centerTile.inBounds && tileMap.isExtractionZone(centerTile.col, centerTile.row)) {
      fullyInside = true;
    }

    const overlapping = getOverlappingTiles(ex, ey, er, tileMap);
    for (const item of overlapping) {
      if (tileMap.isExtractionZone(item.cell.col, item.cell.row)) {
        matchedTiles.push(item.cell);
      }
    }
  }

  const matchedCustom = [];
  if (Array.isArray(customZones)) {
    for (const zone of customZones) {
      if (!zone) continue;
      if (typeof zone.width === 'number' && typeof zone.height === 'number') {
        if (circleIntersectsAabb(ex, ey, er, zone).hit) {
          matchedCustom.push(zone);
          if (
            ex >= zone.x &&
            ex <= zone.x + zone.width &&
            ey >= zone.y &&
            ey <= zone.y + zone.height
          ) {
            fullyInside = true;
          }
        }
      } else if (typeof zone.radius === 'number') {
        const res = circleIntersectsCircle(ex, ey, er, zone.x, zone.y, zone.radius);
        if (res.hit) {
          matchedCustom.push(zone);
          if (res.distance <= zone.radius) {
            fullyInside = true;
          }
        }
      }
    }
  }

  return {
    inZone: matchedTiles.length > 0 || matchedCustom.length > 0,
    fullyInside,
    tiles: matchedTiles,
    customZones: matchedCustom,
  };
}

/**
 * Checks proximity & overlap against trapped workers for auto-proximity pickup and [E] extraction.
 */
export function checkWorkerOverlaps(
  entity,
  workers = [],
  { autoPickupRadius = 20, interactRadius = 36 } = {}
) {
  const autoHits = [];
  const interactHits = [];
  if (!entity || !Array.isArray(workers)) {
    return { autoHits, interactHits, nearest: null };
  }

  const ex = entity.x;
  const ey = entity.y;
  let nearest = null;
  let nearestDist = Infinity;

  for (const worker of workers) {
    if (!worker || worker.extracted || worker.rescued || worker.carried) {
      continue;
    }
    const wr = typeof worker.radius === 'number' ? worker.radius : 9;
    const dist = Math.hypot(worker.x - ex, worker.y - ey);

    if (dist <= autoPickupRadius + wr) {
      autoHits.push({ worker, distance: dist });
    }
    if (dist <= interactRadius + wr) {
      interactHits.push({ worker, distance: dist });
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = worker;
      }
    }
  }

  return { autoHits, interactHits, nearest };
}

/**
 * Finds the nearest intact support pillar within bracing range.
 */
export function findNearestBraceablePillar(entity, tileMap, maxDistance = 42) {
  if (!entity || !tileMap) {
    return null;
  }
  const pillars = tileMap.findTilesByType(TILE_TYPES.PILLAR);
  let best = null;
  let bestDist = Infinity;

  for (const cell of pillars) {
    if (cell.destroyed || cell.braced) {
      continue;
    }
    const center = tileMap.tileToWorldCenter(cell.col, cell.row);
    const dist = Math.hypot(center.x - entity.x, center.y - entity.y);
    if (dist <= maxDistance && dist < bestDist) {
      bestDist = dist;
      best = { cell, distance: dist, x: center.x, y: center.y };
    }
  }
  return best;
}

/**
 * Exact Amanatides & Woo 2D grid DDA raycast across TileMap.
 */
export function castTileRay(
  originX,
  originY,
  angle,
  maxDistance,
  tileMap,
  {
    blocksFn = null,
    includeHitTileInVisited = true,
  } = {}
) {
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);

  if (!tileMap || maxDistance <= 0) {
    const endX = originX + dirX * Math.max(0, maxDistance);
    const endY = originY + dirY * Math.max(0, maxDistance);
    return {
      hit: false,
      x: endX,
      y: endY,
      distance: Math.max(0, maxDistance),
      col: null,
      row: null,
      nx: 0,
      ny: 0,
      visitedTiles: [],
    };
  }

  const tileSize = tileMap.tileSize;
  const isBlocked = blocksFn || ((col, row) => tileMap.blocksLight(col, row));

  let col = Math.floor(originX / tileSize);
  let row = Math.floor(originY / tileSize);

  const visitedTiles = [];
  const seen = new Set();
  const markVisited = (c, r) => {
    if (!tileMap.inBounds(c, r)) return;
    const idx = tileMap.toIndex(c, r);
    if (!seen.has(idx)) {
      seen.add(idx);
      visitedTiles.push({ col: c, row: r, index: idx });
    }
  };

  if (tileMap.inBounds(col, row)) {
    markVisited(col, row);
    if (isBlocked(col, row)) {
      return {
        hit: true,
        x: originX,
        y: originY,
        distance: 0,
        col,
        row,
        nx: 0,
        ny: 0,
        visitedTiles,
      };
    }
  }

  const stepX = dirX > RAY_EPSILON ? 1 : dirX < -RAY_EPSILON ? -1 : 0;
  const stepY = dirY > RAY_EPSILON ? 1 : dirY < -RAY_EPSILON ? -1 : 0;

  const tDeltaX = stepX !== 0 ? tileSize / Math.abs(dirX) : Infinity;
  const tDeltaY = stepY !== 0 ? tileSize / Math.abs(dirY) : Infinity;

  let tMaxX = Infinity;
  if (stepX > 0) {
    tMaxX = ((col + 1) * tileSize - originX) / dirX;
  } else if (stepX < 0) {
    tMaxX = (col * tileSize - originX) / dirX;
  }

  let tMaxY = Infinity;
  if (stepY > 0) {
    tMaxY = ((row + 1) * tileSize - originY) / dirY;
  } else if (stepY < 0) {
    tMaxY = (row * tileSize - originY) / dirY;
  }

  let distance = 0;
  let lastNx = 0;
  let lastNy = 0;
  const maxIterations = GRID_COLS + GRID_ROWS + 8;

  for (let iter = 0; iter < maxIterations; iter++) {
    if (tMaxX < tMaxY) {
      if (tMaxX > maxDistance) {
        break;
      }
      distance = tMaxX;
      tMaxX += tDeltaX;
      col += stepX;
      lastNx = -stepX;
      lastNy = 0;
    } else {
      if (tMaxY > maxDistance) {
        break;
      }
      distance = tMaxY;
      tMaxY += tDeltaY;
      row += stepY;
      lastNx = 0;
      lastNy = -stepY;
    }

    if (!tileMap.inBounds(col, row)) {
      return {
        hit: true,
        x: originX + dirX * distance,
        y: originY + dirY * distance,
        distance,
        col,
        row,
        nx: lastNx,
        ny: lastNy,
        visitedTiles,
      };
    }

    if (isBlocked(col, row)) {
      if (includeHitTileInVisited) {
        markVisited(col, row);
      }
      return {
        hit: true,
        x: originX + dirX * distance,
        y: originY + dirY * distance,
        distance,
        col,
        row,
        nx: lastNx,
        ny: lastNy,
        visitedTiles,
      };
    }

    markVisited(col, row);
  }

  return {
    hit: false,
    x: originX + dirX * maxDistance,
    y: originY + dirY * maxDistance,
    distance: maxDistance,
    col: null,
    row: null,
    nx: 0,
    ny: 0,
    visitedTiles,
  };
}

/**
 * Checks line-of-sight between two world points through TileMap occlusion.
 */
export function hasLineOfSight(
  x1,
  y1,
  x2,
  y2,
  tileMap,
  {
    blocksFn = null,
    includeTargetTile = false,
    maxDistance = Infinity,
  } = {}
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);

  if (dist > maxDistance) {
    return { clear: false, distance: dist, hitX: x1, hitY: y1, hitCol: null, hitRow: null };
  }
  if (dist <= RAY_EPSILON || !tileMap) {
    return { clear: true, distance: dist, hitX: x2, hitY: y2, hitCol: null, hitRow: null };
  }

  const angle = Math.atan2(dy, dx);
  const ray = castTileRay(x1, y1, angle, dist, tileMap, { blocksFn });

  if (!ray.hit) {
    return { clear: true, distance: dist, hitX: x2, hitY: y2, hitCol: null, hitRow: null };
  }

  if (includeTargetTile) {
    const targetTile = tileMap.worldToTile(x2, y2);
    if (ray.col === targetTile.col && ray.row === targetTile.row) {
      return {
        clear: true,
        distance: ray.distance,
        hitX: ray.x,
        hitY: ray.y,
        hitCol: ray.col,
        hitRow: ray.row,
      };
    }
  }

  const clear = ray.distance >= dist - 0.5;
  return {
    clear,
    distance: clear ? dist : ray.distance,
    hitX: clear ? x2 : ray.x,
    hitY: clear ? y2 : ray.y,
    hitCol: clear ? null : ray.col,
    hitRow: clear ? null : ray.row,
  };
}

/**
 * Computes a raycast visibility polygon and illuminated tile set for the rescuer headlamp cone
 * plus a tight local ambient visibility halo around the player.
 */
export function computeHeadlampVisibility(
  originX,
  originY,
  aimAngle,
  tileMap,
  {
    fov = 0.9,
    range = 250,
    rayCount = 44,
    ambientRadius = 48,
    ambientRays = 20,
  } = {}
) {
  const halfFov = fov * 0.5;
  const conePolygon = [{ x: originX, y: originY }];
  const visibleTileSet = new Set();

  const safeRays = Math.max(4, rayCount);
  for (let i = 0; i <= safeRays; i++) {
    const t = i / safeRays;
    const angle = aimAngle - halfFov + t * fov;
    const ray = castTileRay(originX, originY, angle, range, tileMap);
    conePolygon.push({
      x: ray.x,
      y: ray.y,
      distance: ray.distance,
      hit: ray.hit,
    });
    for (const tile of ray.visitedTiles) {
      visibleTileSet.add(tile.index);
    }
  }

  const ambientPolygon = [];
  if (ambientRadius > 0) {
    const ringCount = Math.max(8, ambientRays);
    for (let i = 0; i < ringCount; i++) {
      const angle = (i / ringCount) * Math.PI * 2;
      const ray = castTileRay(originX, originY, angle, ambientRadius, tileMap);
      ambientPolygon.push({ x: ray.x, y: ray.y, distance: ray.distance });
      for (const tile of ray.visitedTiles) {
        visibleTileSet.add(tile.index);
      }
    }
  }

  const isPointLit = (px, py, includeTargetTile = false) => {
    const dx = px - originX;
    const dy = py - originY;
    const dist = Math.hypot(dx, dy);

    if (dist <= ambientRadius) {
      return hasLineOfSight(originX, originY, px, py, tileMap, { includeTargetTile }).clear;
    }

    if (dist > range) {
      return false;
    }

    const angleDiff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - aimAngle));
    if (angleDiff > halfFov) {
      return false;
    }

    return hasLineOfSight(originX, originY, px, py, tileMap, { includeTargetTile }).clear;
  };

  return {
    originX,
    originY,
    aimAngle,
    fov,
    range,
    ambientRadius,
    conePolygon,
    ambientPolygon,
    visibleTileSet,
    isPointLit,
  };
}

function getSonarTransmissionCost(cell) {
  switch (cell.type) {
    case TILE_TYPES.EMPTY:
    case TILE_TYPES.EXTRACTION:
      return 1.0;
    case TILE_TYPES.UNSTABLE:
      return cell.collapsed ? 3.2 : 1.15;
    case TILE_TYPES.WEAK_WALL:
      return cell.collapsed ? 1.1 : 2.3;
    case TILE_TYPES.GATE:
      return cell.gateOpen ? 1.0 : 2.2;
    case TILE_TYPES.PILLAR:
      return cell.destroyed ? 1.05 : 1.75;
    case TILE_TYPES.WALL:
      return 4.0;
    default:
      return 4.0;
  }
}

/**
 * Propagates a seismic sonar wave through the subterranean grid, modeling tunnel acoustic travel,
 * barrier damping, wall reflection echoes, and timed discovery of workers/hazards/exits.
 */
export function propagateSonar(
  originX,
  originY,
  tileMap,
  {
    workers = [],
    hazards = [],
  } = {},
  {
    maxRadius = 360,
    waveSpeed = 380,
  } = {}
) {
  if (!tileMap) {
    return {
      originX,
      originY,
      maxRadius,
      waveSpeed,
      revealedCells: new Map(),
      echoes: [],
      detectedWorkers: [],
      detectedHazards: [],
    };
  }

  const start = tileMap.worldToTile(originX, originY);
  const maxTileBudget = maxRadius / tileMap.tileSize;
  const bestCost = new Float64Array(tileMap.cols * tileMap.rows).fill(Infinity);
  const revealedCells = new Map();
  const echoes = [];

  if (start.inBounds) {
    const startIdx = tileMap.toIndex(start.col, start.row);
    bestCost[startIdx] = 0;

    // Simple priority queue via sorted insertion (grid <= 600 cells)
    const queue = [{ col: start.col, row: start.row, cost: 0 }];
    const dirs = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, Math.SQRT2],
      [1, -1, Math.SQRT2],
      [-1, 1, Math.SQRT2],
      [-1, -1, Math.SQRT2],
    ];

    while (queue.length > 0) {
      const current = queue.shift();
      const curIdx = tileMap.toIndex(current.col, current.row);
      if (current.cost > bestCost[curIdx]) {
        continue;
      }

      const cell = tileMap.getCell(current.col, current.row);
      const center = tileMap.tileToWorldCenter(current.col, current.row);
      const euclideanDist = Math.hypot(center.x - originX, center.y - originY);
      const effectiveDist = Math.max(euclideanDist, current.cost * tileMap.tileSize);
      const strength = clamp(1 - current.cost / maxTileBudget, 0, 1);

      if (strength > 0) {
        const entry = {
          cell,
          col: current.col,
          row: current.row,
          x: center.x,
          y: center.y,
          acousticCost: current.cost,
          distance: effectiveDist,
          delay: effectiveDist / waveSpeed,
          strength,
        };
        revealedCells.set(curIdx, entry);

        if (
          cell.type === TILE_TYPES.UNSTABLE ||
          cell.type === TILE_TYPES.WEAK_WALL ||
          cell.type === TILE_TYPES.EXTRACTION ||
          cell.type === TILE_TYPES.GATE ||
          cell.type === TILE_TYPES.PILLAR ||
          cell.type === TILE_TYPES.WALL
        ) {
          echoes.push(entry);
        }
      }

      for (const [dc, dr, stepMult] of dirs) {
        const nc = current.col + dc;
        const nr = current.row + dr;
        if (!tileMap.inBounds(nc, nr)) {
          continue;
        }
        const neighbor = tileMap.getCell(nc, nr);
        const stepCost = stepMult * getSonarTransmissionCost(neighbor);
        const nextCost = current.cost + stepCost;
        if (nextCost > maxTileBudget) {
          continue;
        }

        const nIdx = tileMap.toIndex(nc, nr);
        if (nextCost < bestCost[nIdx]) {
          bestCost[nIdx] = nextCost;
          let inserted = false;
          for (let i = 0; i < queue.length; i++) {
            if (nextCost < queue[i].cost) {
              queue.splice(i, 0, { col: nc, row: nr, cost: nextCost });
              inserted = true;
              break;
            }
          }
          if (!inserted) {
            queue.push({ col: nc, row: nr, cost: nextCost });
          }
        }
      }
    }
  }

  const detectedWorkers = [];
  for (const worker of workers || []) {
    if (!worker || worker.extracted) continue;
    const tile = tileMap.worldToTile(worker.x, worker.y);
    if (!tile.inBounds) continue;
    const cellInfo = revealedCells.get(tileMap.toIndex(tile.col, tile.row));
    if (cellInfo && cellInfo.strength > 0.05) {
      const dist = Math.hypot(worker.x - originX, worker.y - originY);
      detectedWorkers.push({
        worker,
        x: worker.x,
        y: worker.y,
        distance: dist,
        delay: cellInfo.delay,
        strength: cellInfo.strength,
      });
    }
  }

  const detectedHazards = [];
  for (const hazard of hazards || []) {
    if (!hazard || hazard.active === false) continue;
    const hx = typeof hazard.width === 'number' ? hazard.x + hazard.width * 0.5 : hazard.x;
    const hy = typeof hazard.height === 'number' ? hazard.y + hazard.height * 0.5 : hazard.y;
    const tile = tileMap.worldToTile(hx, hy);
    if (!tile.inBounds) continue;
    const cellInfo = revealedCells.get(tileMap.toIndex(tile.col, tile.row));
    if (cellInfo && cellInfo.strength > 0.05) {
      detectedHazards.push({
        hazard,
        x: hx,
        y: hy,
        distance: Math.hypot(hx - originX, hy - originY),
        delay: cellInfo.delay,
        strength: cellInfo.strength,
      });
    }
  }

  return {
    originX,
    originY,
    maxRadius,
    waveSpeed,
    revealedCells,
    echoes,
    detectedWorkers,
    detectedHazards,
  };
}
