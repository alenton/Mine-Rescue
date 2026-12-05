import {
  GRID_COLS,
  GRID_ROWS,
  TILE_SIZE,
  TILE_TYPES,
  TileMap,
} from '../engine/tilemap.js';
import { RESCUE_MODES } from '../engine/workers.js';
import { BULKHEAD_MODES } from '../engine/hazards.js';
import { CANISTER_KINDS } from '../engine/oxygen.js';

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

  for (const c of config.canisters || []) {
    if (!map.inBounds(c.col, c.row) || map.isSolid(c.col, c.row)) {
      throw new Error(`Level ${config.id} canister "${c.id || ''}" spawns in solid wall.`);
    }
    if (!visited[map.toIndex(c.col, c.row)]) {
      throw new Error(`Level ${config.id} canister "${c.id || ''}" is unreachable.`);
    }
  }

  if (config.tectonicShifts && Array.isArray(config.tectonicShifts.events)) {
    for (const evt of config.tectonicShifts.events) {
      for (const cellCoord of [...(evt.closeCells || []), ...(evt.openCells || []), ...(evt.crackCells || [])]) {
        if (!map.inBounds(cellCoord.col, cellCoord.row)) {
          throw new Error(`Level ${config.id} shift event "${evt.id}" has out-of-bounds cell.`);
        }
      }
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

const LEVEL_2 = Object.freeze({
  id: 2,
  sectorCode: 'S-02',
  name: 'Faultline Gate',
  difficultyLabel: 'ELEVATED',
  briefingNote:
    'Timed bulkheads guard the fault. Rescuing a miner triggers a cave-in sealing the entry path—escape via the unstable south loop.',
  timeLimit: 65,
  structuralIntegrity: 100,
  rescueMode: RESCUE_MODES.ESCORT,
  stabilizeDuration: 0.9,
  autoProximityPickup: true,
  stressMultiplier: 0.85,
  collapseDamage: 12,
  boulderCount: 3,
  playerSpawn: Object.freeze({ col: 4, row: 9, facingAngle: 0 }),
  workers: Object.freeze([
    Object.freeze({ id: 'L2-W1', name: 'Miner Orin', col: 24, row: 4 }),
    Object.freeze({ id: 'L2-W2', name: 'Miner Lyra', col: 24, row: 15 }),
  ]),
  canisters: Object.freeze([
    Object.freeze({
      id: 'L2-C1',
      col: 13,
      row: 2,
      kind: CANISTER_KINDS.OXYGEN_STABILIZER,
      timeBonus: 10,
      integrityBonus: 10,
      stressRelief: 0.3,
    }),
  ]),
  bulkheads: Object.freeze([
    Object.freeze({
      id: 'L2-BH-A',
      channel: 'A',
      mode: BULKHEAD_MODES.INTERVAL,
      interval: 4.8,
      telegraphDuration: 1.35,
      phaseOffset: 0,
      initialOpen: true,
      cells: Object.freeze([
        Object.freeze({ col: 11, row: 9 }),
        Object.freeze({ col: 11, row: 10 }),
      ]),
    }),
    Object.freeze({
      id: 'L2-BH-B',
      channel: 'B',
      mode: BULKHEAD_MODES.INTERVAL,
      interval: 5.2,
      telegraphDuration: 1.4,
      phaseOffset: 2.2,
      initialOpen: false,
      cells: Object.freeze([
        Object.freeze({ col: 16, row: 15 }),
        Object.freeze({ col: 16, row: 16 }),
      ]),
    }),
  ]),
  tectonicShifts: Object.freeze({
    enabled: true,
    trigger: 'on_rescue',
    shiftOn: 'pickup',
    minRescues: 1,
    warningDuration: 1.8,
    maxShifts: 1,
    events: Object.freeze([
      Object.freeze({
        id: 'L2-POST-RESCUE-SHIFT',
        description: 'FAULTLINE COLLAPSE — ENTRY SEALED, SOUTH LOOP BREACHED',
        closeCells: Object.freeze([
          Object.freeze({ col: 8, row: 9, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 8, row: 10, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 9, row: 9, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 9, row: 10, intoTile: TILE_TYPES.WALL }),
        ]),
        openCells: Object.freeze([
          Object.freeze({ col: 8, row: 15, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.52 }),
          Object.freeze({ col: 8, row: 16, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.34 }),
          Object.freeze({ col: 9, row: 15, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.52 }),
          Object.freeze({ col: 9, row: 16, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.34 }),
        ]),
      }),
    ]),
  }),
  cellOverrides: Object.freeze({
    '11,9': Object.freeze({ gateChannel: 'A', gateOpen: true }),
    '11,10': Object.freeze({ gateChannel: 'A', gateOpen: true }),
    '16,15': Object.freeze({ gateChannel: 'B', gateOpen: false }),
    '16,16': Object.freeze({ gateChannel: 'B', gateOpen: false }),
    '14,2': Object.freeze({ stress: 0.52 }),
    '15,2': Object.freeze({ stress: 0.56 }),
    '16,2': Object.freeze({ stress: 0.52 }),
    '19,3': Object.freeze({ stress: 0.50 }),
    '20,3': Object.freeze({ stress: 0.54 }),
    '21,3': Object.freeze({ stress: 0.50 }),
    '18,9': Object.freeze({ stress: 0.52 }),
    '19,9': Object.freeze({ stress: 0.56 }),
    '20,9': Object.freeze({ stress: 0.52 }),
    '18,10': Object.freeze({ stress: 0.36 }),
    '19,10': Object.freeze({ stress: 0.40 }),
    '20,10': Object.freeze({ stress: 0.36 }),
    '11,15': Object.freeze({ stress: 0.51 }),
    '12,15': Object.freeze({ stress: 0.55 }),
    '13,15': Object.freeze({ stress: 0.51 }),
    '11,16': Object.freeze({ stress: 0.30 }),
    '12,16': Object.freeze({ stress: 0.34 }),
    '13,16': Object.freeze({ stress: 0.30 }),
    '19,15': Object.freeze({ stress: 0.50 }),
    '20,15': Object.freeze({ stress: 0.54 }),
    '19,16': Object.freeze({ stress: 0.32 }),
    '20,16': Object.freeze({ stress: 0.35 }),
  }),
  layout: Object.freeze([
    '##############################', // 00: Top border (HUD)
    '#.......#########............#', // 01: Upper east drift; ceiling over O2 canister spur
    '#..P....#####.~~~............#', // 02: Emergency Canister (13, 2) behind unstable ceiling (14..16, 2)
    '#.......#########..~~~.......#', // 03: Unstable ceiling ridge (19..21, 3) above NE vault
    '#.......####....P............#', // 04: Support Pillar (16, 4) & Miner Orin (24, 4)
    '#.......####.................#', // 05: NE Vault lower lane
    '#....P..###########..#####...#', // 06: NE doorway (19..20, 6..7) & East Flank (26..28, 6..7)
    '#.......###########..#####...#', // 07:
    '#.......####.................#', // 08: Safe upper flank of Central East Hub
    '#EE........G......~~~........#', // 09: Lift (1..2); Spawn (4,9); Entry (8..9,9); Bulkhead A (11,9); Unstable (18..20,9)
    '#EE........G......~~~........#', // 10: Lift (1..2); Entry (8..9,10); Bulkhead A (11,10); Unstable (18..20,10)
    '#.......####.................#', // 11: Safe lower flank of Central East Hub
    '#....P..###############......#', // 12: Divider separating Central Hub from South Loop; East Flank (23..28)
    '#.......###############......#', // 13:
    '#.......######P########......#', // 14: Support Pillar (14, 14) overlooking South Unstable Loop
    '#.......##.~~~..G..~~........#', // 15: Post-rescue breach (8..9,15); Unstable (11..13,15 & 19..20,15); Bulkhead B (16,15); Miner Lyra (24,15)
    '#.......##.~~~..G..~~........#', // 16: Post-rescue breach (8..9,16); Unstable (11..13,16 & 19..20,16); Bulkhead B (16,16)
    '#.......###############......#', // 17: Solid southern sill below Bulkhead B (prevents bypass)
    '#.......###############......#', // 18:
    '##############################', // 19: Bottom border (HUD)
  ]),
});

validateLevelConfig(LEVEL_2);

export const LEVELS = [LEVEL_1, LEVEL_2];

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
