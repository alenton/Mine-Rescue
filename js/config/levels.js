import {
  GRID_COLS,
  GRID_ROWS,
  TILE_SIZE,
  TILE_TYPES,
  TileMap,
} from '../engine/tilemap.js';
import { RESCUE_MODES } from '../engine/workers.js';
import { BULKHEAD_MODES } from '../engine/hazards.js';

export const TOTAL_LEVELS = 12;

function toWorldCenter(col, row) {
  return {
    col,
    row,
    x: col * TILE_SIZE + TILE_SIZE * 0.5,
    y: row * TILE_SIZE + TILE_SIZE * 0.5,
  };
}

/**
 * Validates level geometry, entity spawns, and BFS corridor connectivity.
 */
export function validateLevelConfig(config) {
  if (!config || typeof config !== 'object') {
    throw new TypeError('Level config must be an object.');
  }
  if (!Number.isInteger(config.id) || config.id < 1 || config.id > TOTAL_LEVELS) {
    throw new RangeError(`Level id must be integer 1..${TOTAL_LEVELS}, got "${config.id}".`);
  }

  const map = TileMap.fromLayout(config.layout, config.cellOverrides || null);
  const extractionTiles = map.findTilesByType(TILE_TYPES.EXTRACTION);
  if (extractionTiles.length === 0) {
    throw new Error(`Level ${config.id} must define at least one EXTRACTION tile.`);
  }

  const spawn = config.playerSpawn;
  if (!spawn || !map.inBounds(spawn.col, spawn.row) || map.isSolid(spawn.col, spawn.row)) {
    throw new Error(`Level ${config.id} playerSpawn must be in bounds and walkable.`);
  }

  if (!Array.isArray(config.workers) || config.workers.length === 0) {
    throw new Error(`Level ${config.id} must place at least one trapped worker.`);
  }

  // BFS reachability from playerSpawn across walkable tiles
  const visited = new Uint8Array(GRID_COLS * GRID_ROWS);
  const queue = [{ col: spawn.col, row: spawn.row }];
  visited[map.toIndex(spawn.col, spawn.row)] = 1;

  while (queue.length > 0) {
    const cur = queue.shift();
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dc, dr] of dirs) {
      const nc = cur.col + dc;
      const nr = cur.row + dr;
      if (!map.inBounds(nc, nr)) continue;
      const idx = map.toIndex(nc, nr);
      if (visited[idx]) continue;
      // Consider gates passable for structural topology checks (since gates cycle/open)
      const cell = map.getCell(nc, nr);
      const structurallyPassable = !map.isSolid(nc, nr) || cell.type === TILE_TYPES.GATE;
      if (structurallyPassable) {
        visited[idx] = 1;
        queue.push({ col: nc, row: nr });
      }
    }
  }

  const extReachable = extractionTiles.some((e) => visited[e.index] === 1);
  if (!extReachable) {
    throw new Error(`Level ${config.id} extraction shaft is unreachable from playerSpawn.`);
  }

  for (const w of config.workers) {
    if (!map.inBounds(w.col, w.row) || map.isSolid(w.col, w.row)) {
      throw new Error(`Level ${config.id} worker "${w.id || w.name}" spawns in solid wall.`);
    }
    if (!visited[map.toIndex(w.col, w.row)]) {
      throw new Error(`Level ${config.id} worker "${w.id || w.name}" is unreachable.`);
    }
  }

  return true;
}

const LEVEL_1 = Object.freeze({
  id: 1,
  sectorCode: 'S-01',
  name: 'Upper Drift',
  difficultyLabel: 'ONBOARDING',
  briefingNote:
    'Locate 2 trapped miners using your headlamp and [SPACE] Sonar. Avoid lingering on fractured unstable ceilings.',
  timeLimit: 90,
  structuralIntegrity: 100,
  rescueMode: RESCUE_MODES.ESCORT,
  stabilizeDuration: 0.9,
  autoProximityPickup: true,
  stressMultiplier: 0.85,
  collapseDamage: 10,
  boulderCount: 2,
  playerSpawn: Object.freeze({ col: 4, row: 9, facingAngle: 0 }),
  workers: Object.freeze([
    Object.freeze({ id: 'L1-W1', name: 'Miner Vega', col: 24, row: 4 }),
    Object.freeze({ id: 'L1-W2', name: 'Miner Kael', col: 25, row: 15 }),
  ]),
  canisters: Object.freeze([]),
  bulkheads: Object.freeze([]),
  tectonicShifts: null,
  // 3 clearly telegraphed unstable segments:
  // 1) North Upper Shortcut: (10..12, 4)
  // 2) Central Main-Drift Segment: (10..12, 9..10)
  // 3) South-East Overhang: (17..19, 15..16)
  cellOverrides: Object.freeze({
    '10,4': Object.freeze({ stress: 0.54 }),
    '11,4': Object.freeze({ stress: 0.58 }),
    '12,4': Object.freeze({ stress: 0.54 }),
    '10,9': Object.freeze({ stress: 0.55 }),
    '11,9': Object.freeze({ stress: 0.62 }),
    '12,9': Object.freeze({ stress: 0.55 }),
    '10,10': Object.freeze({ stress: 0.52 }),
    '11,10': Object.freeze({ stress: 0.58 }),
    '12,10': Object.freeze({ stress: 0.52 }),
    '17,15': Object.freeze({ stress: 0.54 }),
    '18,15': Object.freeze({ stress: 0.60 }),
    '19,15': Object.freeze({ stress: 0.54 }),
    '17,16': Object.freeze({ stress: 0.52 }),
    '18,16': Object.freeze({ stress: 0.56 }),
    '19,16': Object.freeze({ stress: 0.52 }),
  }),
  layout: Object.freeze([
    '##############################', // 00: Top border (HUD)
    '#............................#', // 01: Upper perimeter drift
    '#.........#######............#', // 02: North rock pillar divider
    '#.........#######............#', // 03:
    '#.....P...~~~................#', // 04: Unstable segment 1 (10..12, 4) + Worker 1 (24, 4)
    '#.........#######P...........#', // 05: Pillar (17, 5) beside NE room
    '#...#####........######......#', // 06: Clear sightline ribbing
    '#...#####........######......#', // 07:
    '#............................#', // 08: Safe upper flank of main drift
    '#EE.......~~~................#', // 09: Extraction Lift (1..2, 9..10); Spawn (4, 9); Segment 2 (10..12, 9)
    '#EE.......~~~................#', // 10: Segment 2 (10..12, 10)
    '#............................#', // 11: Safe lower flank of main drift
    '#...#####........######......#', // 12:
    '#...#####........######......#', // 13:
    '#.........#######............#', // 14: Safe approach above SE pocket
    '#................~~~.........#', // 15: Unstable segment 3 (17..19, 15) + Worker 2 (25, 15)
    '#................~~~.........#', // 16: Unstable segment 3 (17..19, 16)
    '#.........#######............#', // 17:
    '#............................#', // 18: Safe southern bypass corridor
    '##############################', // 19: Bottom border (HUD)
  ]),
});

validateLevelConfig(LEVEL_1);

export const LEVELS = [LEVEL_1];

export function hasLevelConfig(levelIndex) {
  return LEVELS.some((lvl) => lvl.id === levelIndex);
}

export function getLevelConfig(levelIndex) {
  const found = LEVELS.find((lvl) => lvl.id === levelIndex);
  if (!found) {
    return null;
  }
  return {
    ...found,
    totalWorkers: found.workers.length,
    playerSpawn: { ...toWorldCenter(found.playerSpawn.col, found.playerSpawn.row), facingAngle: found.playerSpawn.facingAngle || 0 },
    workers: found.workers.map((w) => ({ ...w, ...toWorldCenter(w.col, w.row) })),
    canisters: (found.canisters || []).map((c) => ({ ...c, ...toWorldCenter(c.col, c.row) })),
    bulkheads: (found.bulkheads || []).map((b) => ({ ...b })),
  };
}

export function buildLevelTileMap(levelConfig) {
  if (!levelConfig || !levelConfig.layout) {
    return TileMap.createBlank(TILE_TYPES.EMPTY, true);
  }
  return TileMap.fromLayout(levelConfig.layout, levelConfig.cellOverrides || null);
}

export { BULKHEAD_MODES };
