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
 * Computes 4-connected BFS reachability from `(startCol, startRow)` across walkable tiles
 * (treating dynamic `GATE` tiles as structurally passable since they cycle open).
 */
export function computeReachableCells(map, startCol, startRow, { allowGates = true } = {}) {
  const visited = new Uint8Array(GRID_COLS * GRID_ROWS);
  if (!map || !map.inBounds(startCol, startRow)) {
    return visited;
  }

  const queue = [{ col: startCol, row: startRow }];
  visited[map.toIndex(startCol, startRow)] = 1;

  while (queue.length > 0) {
    const cur = queue.shift();
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = cur.col + dc;
      const nr = cur.row + dr;
      if (!map.inBounds(nc, nr)) continue;
      const idx = map.toIndex(nc, nr);
      if (visited[idx]) continue;
      const cell = map.getCell(nc, nr);
      const structurallyPassable =
        !map.isSolid(nc, nr) || (allowGates && cell.type === TILE_TYPES.GATE);
      if (structurallyPassable) {
        visited[idx] = 1;
        queue.push({ col: nc, row: nr });
      }
    }
  }

  return visited;
}

function assertExplicitLayoutDimensions(layout, levelId) {
  if (!Array.isArray(layout) || layout.length !== GRID_ROWS) {
    throw new RangeError(
      `Level ${levelId} layout must have exact ${GRID_ROWS} rows (${GRID_COLS}x${GRID_ROWS}), got ${Array.isArray(layout) ? layout.length : typeof layout}.`
    );
  }
  for (let row = 0; row < GRID_ROWS; row++) {
    const rowData = layout[row];
    const rowLen = typeof rowData === 'string' || Array.isArray(rowData) || rowData instanceof Uint8Array
      ? rowData.length
      : -1;
    if (rowLen !== GRID_COLS) {
      throw new RangeError(
        `Level ${levelId} row ${row} must be exact width ${GRID_COLS} (${GRID_COLS}x${GRID_ROWS}), got ${rowLen}.`
      );
    }
  }
}

/**
 * Validates level geometry (`30x20`), valid spawn & extraction tiles, matching worker counts,
 * bulkhead/canister placements, and BFS corridor reachability (initial and post-shift).
 */
export function validateLevelConfig(config, { verifyPostShifts = true } = {}) {
  if (!config || typeof config !== 'object') {
    throw new TypeError('Level config must be an object.');
  }
  if (!Number.isInteger(config.id) || config.id < 1 || config.id > TOTAL_LEVELS) {
    throw new RangeError(`Level id must be integer 1..${TOTAL_LEVELS}, got "${config.id}".`);
  }
  if (typeof config.timeLimit !== 'number' || !Number.isFinite(config.timeLimit) || config.timeLimit <= 0) {
    throw new RangeError(`Level ${config.id} timeLimit must be a positive number.`);
  }

  assertExplicitLayoutDimensions(config.layout, config.id);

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
  if (typeof config.totalWorkers === 'number' && config.totalWorkers !== config.workers.length) {
    throw new Error(
      `Level ${config.id} worker count mismatch: workers.length=${config.workers.length} vs totalWorkers=${config.totalWorkers}.`
    );
  }

  const seenWorkerIds = new Set();
  const visited = computeReachableCells(map, spawn.col, spawn.row);

  if (!extractionTiles.some((e) => visited[e.index] === 1)) {
    throw new Error(`Level ${config.id} extraction shaft is unreachable from playerSpawn.`);
  }

  if (config.extractionCycle && config.extractionCycle.enabled) {
    const shafts = config.extractionCycle.shafts;
    if (!Array.isArray(shafts) || shafts.length < 2) {
      throw new Error(`Level ${config.id} extractionCycle requires at least 2 shafts.`);
    }
    for (const shaft of shafts) {
      if (!Array.isArray(shaft.cells) || shaft.cells.length === 0) {
        throw new Error(`Level ${config.id} extraction shaft "${shaft.id || ''}" has no cells.`);
      }
      let shaftReachable = false;
      for (const cellCoord of shaft.cells) {
        if (!map.inBounds(cellCoord.col, cellCoord.row)) {
          throw new Error(`Level ${config.id} extraction shaft cell out of bounds.`);
        }
        const cell = map.getCell(cellCoord.col, cellCoord.row);
        if (cell.type === TILE_TYPES.WALL) {
          throw new Error(`Level ${config.id} extraction shaft cell (${cellCoord.col},${cellCoord.row}) is in a solid wall.`);
        }
        if (visited[cell.index] === 1) {
          shaftReachable = true;
        }
      }
      if (!shaftReachable) {
        throw new Error(`Level ${config.id} alternating extraction shaft "${shaft.id || ''}" is unreachable.`);
      }
    }
  }

  for (const w of config.workers) {
    const wKey = w.id || w.name;
    if (w.id) {
      if (seenWorkerIds.has(w.id)) {
        throw new Error(`Level ${config.id} has duplicate worker id "${w.id}".`);
      }
      seenWorkerIds.add(w.id);
    }
    if (!map.inBounds(w.col, w.row) || map.isSolid(w.col, w.row)) {
      throw new Error(`Level ${config.id} worker "${wKey}" spawns in solid wall.`);
    }
    if (!visited[map.toIndex(w.col, w.row)]) {
      throw new Error(`Level ${config.id} worker "${wKey}" is unreachable from playerSpawn.`);
    }
  }

  for (const c of config.canisters || []) {
    if (!map.inBounds(c.col, c.row) || map.isSolid(c.col, c.row)) {
      throw new Error(`Level ${config.id} canister "${c.id || ''}" spawns in solid wall.`);
    }
    if (!visited[map.toIndex(c.col, c.row)]) {
      throw new Error(`Level ${config.id} canister "${c.id || ''}" is unreachable from playerSpawn.`);
    }
  }

  for (const bh of config.bulkheads || []) {
    for (const c of bh.cells || []) {
      if (!map.inBounds(c.col, c.row)) {
        throw new Error(`Level ${config.id} bulkhead "${bh.id}" has out-of-bounds cell.`);
      }
    }
    if (bh.wallSwap) {
      for (const c of [...(bh.wallSwap.openAsWallCells || []), ...(bh.wallSwap.closeAsWallCells || [])]) {
        if (!map.inBounds(c.col, c.row)) {
          throw new Error(`Level ${config.id} bulkhead "${bh.id}" wallSwap cell is out of bounds.`);
        }
      }
    }
  }

  const shiftEvents =
    config.tectonicShifts && Array.isArray(config.tectonicShifts.events)
      ? config.tectonicShifts.events
      : [];

  let simMap = verifyPostShifts && shiftEvents.length > 0 ? map.clone() : null;
  for (let s = 0; s < shiftEvents.length; s++) {
    const evt = shiftEvents[s];
    for (const cellCoord of [...(evt.closeCells || []), ...(evt.openCells || []), ...(evt.crackCells || [])]) {
      if (!map.inBounds(cellCoord.col, cellCoord.row)) {
        throw new Error(`Level ${config.id} shift event "${evt.id}" has out-of-bounds cell.`);
      }
    }
    if (simMap) {
      for (const c of evt.closeCells || []) {
        simMap.setTile(c.col, c.row, Number.isInteger(c.intoTile) ? c.intoTile : TILE_TYPES.WALL);
      }
      for (const c of evt.openCells || []) {
        simMap.setTile(c.col, c.row, Number.isInteger(c.intoTile) ? c.intoTile : TILE_TYPES.UNSTABLE);
      }
      for (const c of evt.crackCells || []) {
        simMap.shatterWeakWall(c.col, c.row);
      }
      const postVisited = computeReachableCells(simMap, spawn.col, spawn.row);
      const extAfter = simMap.findTilesByType(TILE_TYPES.EXTRACTION);
      if (!extAfter.some((e) => postVisited[e.index] === 1)) {
        throw new Error(`Level ${config.id} extraction unreachable after shift "${evt.id}".`);
      }
      for (const w of config.workers) {
        if (!postVisited[simMap.toIndex(w.col, w.row)]) {
          throw new Error(`Level ${config.id} worker "${w.id || w.name}" unreachable after shift "${evt.id}".`);
        }
      }
    }
  }

  return {
    valid: true,
    id: config.id,
    sectorCode: config.sectorCode || `S-${String(config.id).padStart(2, '0')}`,
    name: config.name || `Sector ${config.id}`,
    dimensions: `${GRID_COLS}x${GRID_ROWS}`,
    workerCount: config.workers.length,
    extractionCount: extractionTiles.length,
    canisterCount: (config.canisters || []).length,
    bulkheadCount: (config.bulkheads || []).length,
    shiftCount: shiftEvents.length,
  };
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

const LEVEL_3 = Object.freeze({
  id: 3,
  sectorCode: 'S-03',
  name: 'Crumbly Seam',
  difficultyLabel: 'HAZARDOUS',
  briefingNote:
    'Fractured coal seams trigger chain-reaction cave-ins when one tile collapses. Brace [E] support pillars to halt cascades.',
  timeLimit: 75,
  structuralIntegrity: 100,
  rescueMode: RESCUE_MODES.ESCORT,
  stabilizeDuration: 0.9,
  autoProximityPickup: true,
  stressMultiplier: 0.96,
  chainReactionStress: 0.54,
  chainReactionDelay: 0.14,
  collapseDamage: 8,
  boulderCount: 3,
  playerSpawn: Object.freeze({ col: 4, row: 9, facingAngle: 0 }),
  workers: Object.freeze([
    Object.freeze({ id: 'L3-W1', name: 'Miner Hale', col: 23, row: 4 }),
    Object.freeze({ id: 'L3-W2', name: 'Miner Sera', col: 24, row: 15 }),
  ]),
  canisters: Object.freeze([
    Object.freeze({
      id: 'L3-C1',
      col: 27,
      row: 2,
      kind: CANISTER_KINDS.OXYGEN_STABILIZER,
      timeBonus: 10,
      integrityBonus: 10,
      stressRelief: 0.3,
    }),
  ]),
  bulkheads: Object.freeze([]),
  tectonicShifts: null,
  cellOverrides: Object.freeze({
    // Upper crumbly chain seam with pre-stressed cascade triggers (10..18, 2..3)
    '10,2': Object.freeze({ stress: 0.58 }),
    '11,2': Object.freeze({ stress: 0.74 }),
    '12,2': Object.freeze({ stress: 0.72 }),
    '13,2': Object.freeze({ stress: 0.58 }),
    '14,2': Object.freeze({ stress: 0.60 }),
    '15,2': Object.freeze({ stress: 0.66 }),
    '16,2': Object.freeze({ stress: 0.74 }),
    '17,2': Object.freeze({ stress: 0.66 }),
    '18,2': Object.freeze({ stress: 0.58 }),
    '10,3': Object.freeze({ stress: 0.56 }),
    '11,3': Object.freeze({ stress: 0.72 }),
    '12,3': Object.freeze({ stress: 0.74 }),
    '14,3': Object.freeze({ stress: 0.60 }),
    '15,3': Object.freeze({ stress: 0.68 }),
    '16,3': Object.freeze({ stress: 0.70 }),
    '17,3': Object.freeze({ stress: 0.62 }),
    '18,3': Object.freeze({ stress: 0.54 }),
    // Canister spur
    '25,2': Object.freeze({ stress: 0.58 }),
    '26,2': Object.freeze({ stress: 0.64 }),
    // Central crumbly seam (11..17, 8 & 10)
    '11,8': Object.freeze({ stress: 0.58 }),
    '12,8': Object.freeze({ stress: 0.66 }),
    '13,8': Object.freeze({ stress: 0.62 }),
    '14,8': Object.freeze({ stress: 0.55 }),
    '15,8': Object.freeze({ stress: 0.62 }),
    '16,8': Object.freeze({ stress: 0.66 }),
    '17,8': Object.freeze({ stress: 0.56 }),
    '11,10': Object.freeze({ stress: 0.54 }),
    '12,10': Object.freeze({ stress: 0.62 }),
    '13,10': Object.freeze({ stress: 0.58 }),
    '14,10': Object.freeze({ stress: 0.54 }),
    '15,10': Object.freeze({ stress: 0.60 }),
    '16,10': Object.freeze({ stress: 0.64 }),
    '17,10': Object.freeze({ stress: 0.54 }),
    // Lower crumbly chain seam (10..18, 15..16)
    '10,15': Object.freeze({ stress: 0.54 }),
    '11,15': Object.freeze({ stress: 0.64 }),
    '12,15': Object.freeze({ stress: 0.72 }),
    '13,15': Object.freeze({ stress: 0.62 }),
    '15,15': Object.freeze({ stress: 0.64 }),
    '16,15': Object.freeze({ stress: 0.72 }),
    '17,15': Object.freeze({ stress: 0.62 }),
    '18,15': Object.freeze({ stress: 0.54 }),
    '10,16': Object.freeze({ stress: 0.52 }),
    '11,16': Object.freeze({ stress: 0.60 }),
    '12,16': Object.freeze({ stress: 0.68 }),
    '13,16': Object.freeze({ stress: 0.60 }),
    '14,16': Object.freeze({ stress: 0.56 }),
    '15,16': Object.freeze({ stress: 0.66 }),
    '16,16': Object.freeze({ stress: 0.68 }),
    '17,16': Object.freeze({ stress: 0.58 }),
    '18,16': Object.freeze({ stress: 0.52 }),
  }),
  layout: Object.freeze([
    '##############################', // 00: Top border (HUD)
    '#........................#####', // 01: Upper safe flank; roof over canister (25..28, 1)
    '#..P......~~~~~~~~~......~~..#', // 02: Upper chain seam (10..18, 2); O2 canister L3-C1 at (27, 2)
    '#.........~~~P~~~~~......#####', // 03: Upper chain seam + Support Pillar (13, 3)
    '#............................#', // 04: Safe lower shelf of upper hall; Miner Hale (23, 4)
    '#....###############.........#', // 05: Divider above central drift; East doorway cols 20..28
    '#....###############.........#', // 06:
    '#............................#', // 07: Central safe upper bypass
    '#..........~~~~~~~...........#', // 08: Central chain seam
    '#EE...........P..............#', // 09: Lift (1..2, 9..10); Spawn (4, 9); Center Pillar (14, 9)
    '#EE........~~~~~~~...........#', // 10: Central chain seam
    '#............................#', // 11: Central safe lower bypass
    '#....###############.........#', // 12: Divider above lower seam
    '#....###############.........#', // 13:
    '#............................#', // 14: Upper edge of lower hall
    '#.........~~~~P~~~~..........#', // 15: Lower chain seam + Pillar (14, 15); Miner Sera (24, 15)
    '#.........~~~~~~~~~..........#', // 16: Lower chain seam
    '#............................#', // 17: Safe southern flank
    '#..P.........................#', // 18:
    '##############################', // 19: Bottom border (HUD)
  ]),
});

const LEVEL_4 = Object.freeze({
  id: 4,
  sectorCode: 'S-04',
  name: 'Blind Shaft',
  difficultyLabel: 'HIGH RISK',
  briefingNote:
    'Severe darkness narrows your headlamp. Conserve [SPACE] Sonar—excessive pings trigger seismic cave-ins.',
  timeLimit: 80,
  structuralIntegrity: 100,
  rescueMode: RESCUE_MODES.ESCORT,
  stabilizeDuration: 0.9,
  autoProximityPickup: true,
  stressMultiplier: 0.95,
  sonarCooldown: 2.4,
  sonarStressMultiplier: 1.85,
  sonarFatigueDecay: 0.24,
  collapseDamage: 12,
  boulderCount: 3,
  lighting: Object.freeze({
    headlampRange: 172,
    headlampFov: 0.66,
    ambientRadius: 28,
    darknessAlpha: 0.985,
    lanternRadiusScale: 0.72,
    workerGlowScale: 0.55,
  }),
  playerSpawn: Object.freeze({ col: 4, row: 9, facingAngle: 0 }),
  workers: Object.freeze([
    Object.freeze({ id: 'L4-W1', name: 'Miner Vance', col: 24, row: 3 }),
    Object.freeze({ id: 'L4-W2', name: 'Miner Nyx', col: 24, row: 16 }),
  ]),
  canisters: Object.freeze([
    Object.freeze({
      id: 'L4-C1',
      col: 27,
      row: 10,
      kind: CANISTER_KINDS.OXYGEN_STABILIZER,
      timeBonus: 10,
      integrityBonus: 10,
      stressRelief: 0.35,
    }),
  ]),
  bulkheads: Object.freeze([]),
  tectonicShifts: null,
  cellOverrides: Object.freeze({
    '15,2': Object.freeze({ stress: 0.50 }),
    '16,2': Object.freeze({ stress: 0.54 }),
    '17,2': Object.freeze({ stress: 0.52 }),
    '18,2': Object.freeze({ stress: 0.48 }),
    '8,4': Object.freeze({ stress: 0.48 }),
    '9,4': Object.freeze({ stress: 0.50 }),
    '10,6': Object.freeze({ stress: 0.48 }),
    '11,6': Object.freeze({ stress: 0.52 }),
    '13,6': Object.freeze({ stress: 0.52 }),
    '14,6': Object.freeze({ stress: 0.48 }),
    '23,7': Object.freeze({ stress: 0.50 }),
    '24,7': Object.freeze({ stress: 0.54 }),
    '25,7': Object.freeze({ stress: 0.50 }),
    '14,10': Object.freeze({ stress: 0.48 }),
    '15,10': Object.freeze({ stress: 0.52 }),
    '16,10': Object.freeze({ stress: 0.48 }),
    '24,10': Object.freeze({ stress: 0.48 }),
    '25,10': Object.freeze({ stress: 0.52 }),
    '10,13': Object.freeze({ stress: 0.48 }),
    '11,13': Object.freeze({ stress: 0.52 }),
    '13,13': Object.freeze({ stress: 0.52 }),
    '14,13': Object.freeze({ stress: 0.48 }),
    '8,15': Object.freeze({ stress: 0.46 }),
    '9,15': Object.freeze({ stress: 0.50 }),
    '15,16': Object.freeze({ stress: 0.50 }),
    '16,16': Object.freeze({ stress: 0.54 }),
    '17,16': Object.freeze({ stress: 0.50 }),
  }),
  layout: Object.freeze([
    '##############################', // 00: Top border (HUD)
    '#...........#................#', // 01: Blind dark shaft upper lane
    '#..###......#..~~~~..........#', // 02: Acoustic-sensitive unstable span (15..18, 2)
    '#..###......#........P.......#', // 03: Pillar (21, 3); Miner Vance (24, 3)
    '#.......~~..#...###...#####..#', // 04: Winding bulkhead rock dividers
    '#.#####.....#.........#####..#', // 05:
    '#.#####...~~#~~..............#', // 06: Narrow dark doorway with cracked edges
    '#...........###.......~~~....#', // 07: Unstable vent threshold
    '#............................#', // 08: Central blind junction
    '#EE......P...............#####', // 09: Lift (1..2, 9..10); Spawn (4, 9); Pillar (9, 9)
    '#EE...........~~~.......~~..##', // 10: O2 Canister L4-C1 (27, 10) behind unstable spur (24..25, 10)
    '#........................#####', // 11:
    '#.#####.....###..............#', // 12:
    '#.#####...~~#~~......######..#', // 13: South dark doorway
    '#...........#...###..######..#', // 14:
    '#.......~~..#................#', // 15:
    '#..###......#..~~~..P........#', // 16: Pillar (20, 16); Miner Nyx (24, 16)
    '#..###......#................#', // 17:
    '#...........#................#', // 18:
    '##############################', // 19: Bottom border (HUD)
  ]),
});

const LEVEL_5 = Object.freeze({
  id: 5,
  sectorCode: 'S-05',
  name: 'Twin Pistons',
  difficultyLabel: 'EXTREME',
  briefingNote:
    'Alternating piston corridors swap between open and crushed states. Sprint between safe sanctuaries on the rhythm.',
  timeLimit: 70,
  structuralIntegrity: 100,
  rescueMode: RESCUE_MODES.ESCORT,
  stabilizeDuration: 0.9,
  autoProximityPickup: true,
  stressMultiplier: 0.9,
  collapseDamage: 12,
  boulderCount: 3,
  playerSpawn: Object.freeze({ col: 4, row: 9, facingAngle: 0 }),
  workers: Object.freeze([
    Object.freeze({ id: 'L5-W1', name: 'Miner Kora', col: 26, row: 4 }),
    Object.freeze({ id: 'L5-W2', name: 'Miner Jax', col: 26, row: 15 }),
  ]),
  canisters: Object.freeze([
    Object.freeze({
      id: 'L5-C1',
      col: 15,
      row: 9,
      kind: CANISTER_KINDS.OXYGEN_STABILIZER,
      timeBonus: 10,
      integrityBonus: 10,
      stressRelief: 0.3,
    }),
  ]),
  bulkheads: Object.freeze([
    Object.freeze({
      id: 'L5-PISTON-W-UPPER',
      channel: 'A',
      mode: BULKHEAD_MODES.INTERVAL,
      interval: 5.2,
      telegraphDuration: 1.4,
      phaseOffset: 0,
      initialOpen: true,
      cells: Object.freeze([
        Object.freeze({ col: 7, row: 4 }),
        Object.freeze({ col: 7, row: 5 }),
      ]),
      wallSwap: Object.freeze({
        closeAsWallCells: Object.freeze([
          Object.freeze({ col: 8, row: 4 }),
          Object.freeze({ col: 9, row: 4 }),
          Object.freeze({ col: 10, row: 4 }),
          Object.freeze({ col: 11, row: 4 }),
          Object.freeze({ col: 8, row: 5 }),
          Object.freeze({ col: 9, row: 5 }),
          Object.freeze({ col: 10, row: 5 }),
          Object.freeze({ col: 11, row: 5 }),
        ]),
        openAsWallCells: Object.freeze([
          Object.freeze({ col: 8, row: 14 }),
          Object.freeze({ col: 9, row: 14 }),
          Object.freeze({ col: 10, row: 14 }),
          Object.freeze({ col: 11, row: 14 }),
          Object.freeze({ col: 8, row: 15 }),
          Object.freeze({ col: 9, row: 15 }),
          Object.freeze({ col: 10, row: 15 }),
          Object.freeze({ col: 11, row: 15 }),
        ]),
      }),
    }),
    Object.freeze({
      id: 'L5-PISTON-W-LOWER',
      channel: 'B',
      mode: BULKHEAD_MODES.INTERVAL,
      interval: 5.2,
      telegraphDuration: 1.4,
      phaseOffset: 0,
      initialOpen: false,
      cells: Object.freeze([
        Object.freeze({ col: 7, row: 14 }),
        Object.freeze({ col: 7, row: 15 }),
      ]),
    }),
    Object.freeze({
      id: 'L5-PISTON-E-UPPER',
      channel: 'C',
      mode: BULKHEAD_MODES.INTERVAL,
      interval: 5.2,
      telegraphDuration: 1.4,
      phaseOffset: 2.6,
      initialOpen: false,
      cells: Object.freeze([
        Object.freeze({ col: 17, row: 4 }),
        Object.freeze({ col: 17, row: 5 }),
      ]),
      wallSwap: Object.freeze({
        closeAsWallCells: Object.freeze([
          Object.freeze({ col: 18, row: 4 }),
          Object.freeze({ col: 19, row: 4 }),
          Object.freeze({ col: 20, row: 4 }),
          Object.freeze({ col: 21, row: 4 }),
          Object.freeze({ col: 18, row: 5 }),
          Object.freeze({ col: 19, row: 5 }),
          Object.freeze({ col: 20, row: 5 }),
          Object.freeze({ col: 21, row: 5 }),
        ]),
        openAsWallCells: Object.freeze([
          Object.freeze({ col: 18, row: 14 }),
          Object.freeze({ col: 19, row: 14 }),
          Object.freeze({ col: 20, row: 14 }),
          Object.freeze({ col: 21, row: 14 }),
          Object.freeze({ col: 18, row: 15 }),
          Object.freeze({ col: 19, row: 15 }),
          Object.freeze({ col: 20, row: 15 }),
          Object.freeze({ col: 21, row: 15 }),
        ]),
      }),
    }),
    Object.freeze({
      id: 'L5-PISTON-E-LOWER',
      channel: 'D',
      mode: BULKHEAD_MODES.INTERVAL,
      interval: 5.2,
      telegraphDuration: 1.4,
      phaseOffset: 2.6,
      initialOpen: true,
      cells: Object.freeze([
        Object.freeze({ col: 17, row: 14 }),
        Object.freeze({ col: 17, row: 15 }),
      ]),
    }),
  ]),
  tectonicShifts: null,
  cellOverrides: Object.freeze({
    '7,4': Object.freeze({ gateChannel: 'A', gateOpen: true }),
    '7,5': Object.freeze({ gateChannel: 'A', gateOpen: true }),
    '7,14': Object.freeze({ gateChannel: 'B', gateOpen: false }),
    '7,15': Object.freeze({ gateChannel: 'B', gateOpen: false }),
    '17,4': Object.freeze({ gateChannel: 'C', gateOpen: false }),
    '17,5': Object.freeze({ gateChannel: 'C', gateOpen: false }),
    '17,14': Object.freeze({ gateChannel: 'D', gateOpen: true }),
    '17,15': Object.freeze({ gateChannel: 'D', gateOpen: true }),
    '13,8': Object.freeze({ stress: 0.52 }),
    '14,8': Object.freeze({ stress: 0.56 }),
    '13,10': Object.freeze({ stress: 0.52 }),
    '14,10': Object.freeze({ stress: 0.56 }),
    '25,6': Object.freeze({ stress: 0.54 }),
    '26,6': Object.freeze({ stress: 0.58 }),
    '25,13': Object.freeze({ stress: 0.54 }),
    '26,13': Object.freeze({ stress: 0.58 }),
  }),
  layout: Object.freeze([
    '##############################', // 00: Top border (HUD)
    '#......#####.....#####.......#', // 01: Piston housings across cols 7..11 and 17..21
    '#..P...#####..P..#####...P...#', // 02: Safe Upper Mid Sanctuary (12..16)
    '#......#####.....#####.......#', // 03:
    '#......G.........G...........#', // 04: Upper Piston Corridors (7..11, 17..21); Miner Kora (26, 4)
    '#......G.........G...........#', // 05:
    '#......#####.....#####...~~..#', // 06:
    '#......#####.....#####.......#', // 07:
    '#......#####.~~..#####.......#', // 08: Mid Sanctuary unstable bridge above L5-C1
    '#EE....#####..P..#####...P...#', // 09: Lift (1..2); Spawn (4,9); Mid Sanctuary Pillar (14,9) & Canister (15,9)
    '#EE....#####.~~..#####.......#', // 10:
    '#......#####.....#####.......#', // 11:
    '#......#####.....#####.......#', // 12:
    '#......#####.....#####...~~..#', // 13:
    '#......G.........G...........#', // 14: Lower Piston Corridors (7..11, 17..21)
    '#......G.........G...........#', // 15: Miner Jax (26, 15)
    '#......#####.....#####.......#', // 16:
    '#..P...#####..P..#####...P...#', // 17: Safe Lower Mid Sanctuary (12..16)
    '#......#####.....#####.......#', // 18:
    '##############################', // 19: Bottom border (HUD)
  ]),
});

const LEVEL_6 = Object.freeze({
  id: 6,
  sectorCode: 'S-06',
  name: 'Deep Pocket',
  difficultyLabel: 'HIGH RISK',
  briefingNote:
    '3 trapped miners deep below the faultline. Every rescue shifts the tunnel portals—adapt your escape after each pickup.',
  timeLimit: 85,
  structuralIntegrity: 100,
  rescueMode: RESCUE_MODES.ESCORT,
  stabilizeDuration: 0.9,
  autoProximityPickup: true,
  stressMultiplier: 0.9,
  collapseDamage: 12,
  boulderCount: 3,
  playerSpawn: Object.freeze({ col: 4, row: 9, facingAngle: 0 }),
  workers: Object.freeze([
    Object.freeze({ id: 'L6-W1', name: 'Miner Tarin', col: 17, row: 3 }),
    Object.freeze({ id: 'L6-W2', name: 'Miner Sol', col: 22, row: 9 }),
    Object.freeze({ id: 'L6-W3', name: 'Miner Dax', col: 19, row: 16 }),
  ]),
  canisters: Object.freeze([
    Object.freeze({
      id: 'L6-C1',
      col: 27,
      row: 2,
      kind: CANISTER_KINDS.OXYGEN_STABILIZER,
      timeBonus: 10,
      integrityBonus: 10,
      stressRelief: 0.3,
    }),
  ]),
  bulkheads: Object.freeze([]),
  tectonicShifts: Object.freeze({
    enabled: true,
    trigger: 'on_rescue',
    shiftOn: 'pickup',
    minRescues: 1,
    warningDuration: 1.6,
    maxShifts: 3,
    events: Object.freeze([
      Object.freeze({
        id: 'L6-SHIFT-1',
        description: 'SHIFT 1/3 — MID PORTAL SEALED, NORTH BREACH OPENED',
        closeCells: Object.freeze([
          Object.freeze({ col: 7, row: 9, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 8, row: 9, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 7, row: 10, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 8, row: 10, intoTile: TILE_TYPES.WALL }),
        ]),
        openCells: Object.freeze([
          Object.freeze({ col: 7, row: 3, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.48 }),
          Object.freeze({ col: 8, row: 3, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.48 }),
          Object.freeze({ col: 7, row: 4, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.34 }),
          Object.freeze({ col: 8, row: 4, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.34 }),
        ]),
      }),
      Object.freeze({
        id: 'L6-SHIFT-2',
        description: 'SHIFT 2/3 — NORTH PORTAL COLLAPSED, SOUTH LOOP BREACHED',
        closeCells: Object.freeze([
          Object.freeze({ col: 7, row: 3, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 8, row: 3, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 7, row: 4, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 8, row: 4, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 14, row: 5, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 15, row: 5, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 14, row: 6, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 15, row: 6, intoTile: TILE_TYPES.WALL }),
        ]),
        openCells: Object.freeze([
          Object.freeze({ col: 7, row: 15, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.48 }),
          Object.freeze({ col: 8, row: 15, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.48 }),
          Object.freeze({ col: 7, row: 16, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.34 }),
          Object.freeze({ col: 8, row: 16, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.34 }),
        ]),
      }),
      Object.freeze({
        id: 'L6-SHIFT-3',
        description: 'SHIFT 3/3 — SOUTH SEALED, DEEP EMERGENCY FAULT SHATTERED',
        closeCells: Object.freeze([
          Object.freeze({ col: 7, row: 15, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 8, row: 15, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 7, row: 16, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 8, row: 16, intoTile: TILE_TYPES.WALL }),
        ]),
        openCells: Object.freeze([
          Object.freeze({ col: 7, row: 12, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.44 }),
          Object.freeze({ col: 8, row: 12, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.44 }),
          Object.freeze({ col: 7, row: 13, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.30 }),
          Object.freeze({ col: 8, row: 13, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.30 }),
        ]),
        crackCells: Object.freeze([
          Object.freeze({ col: 9, row: 12 }),
          Object.freeze({ col: 10, row: 12 }),
          Object.freeze({ col: 11, row: 12 }),
          Object.freeze({ col: 12, row: 12 }),
          Object.freeze({ col: 9, row: 13 }),
          Object.freeze({ col: 10, row: 13 }),
          Object.freeze({ col: 11, row: 13 }),
          Object.freeze({ col: 12, row: 13 }),
        ]),
      }),
    ]),
  }),
  cellOverrides: Object.freeze({
    '17,2': Object.freeze({ stress: 0.52 }),
    '18,2': Object.freeze({ stress: 0.56 }),
    '19,2': Object.freeze({ stress: 0.52 }),
    '25,2': Object.freeze({ stress: 0.54 }),
    '26,2': Object.freeze({ stress: 0.58 }),
    '12,8': Object.freeze({ stress: 0.52 }),
    '13,8': Object.freeze({ stress: 0.56 }),
    '14,8': Object.freeze({ stress: 0.52 }),
    '12,10': Object.freeze({ stress: 0.50 }),
    '13,10': Object.freeze({ stress: 0.54 }),
    '14,10': Object.freeze({ stress: 0.50 }),
    '13,15': Object.freeze({ stress: 0.52 }),
    '14,15': Object.freeze({ stress: 0.56 }),
    '15,15': Object.freeze({ stress: 0.52 }),
    '13,16': Object.freeze({ stress: 0.36 }),
    '14,16': Object.freeze({ stress: 0.40 }),
    '15,16': Object.freeze({ stress: 0.36 }),
  }),
  layout: Object.freeze([
    '##############################', // 00: Top border (HUD)
    '#......##................#####', // 01: Canister roof (25..28, 1)
    '#..P...##....P...~~~.....~~..#', // 02: O2 Canister L6-C1 (27, 2) behind unstable (25..26, 2)
    '#......##....................#', // 03: Portal West-North (7..8, 3..4) sealed `#`; Miner Tarin (17, 3)
    '#......##....................#', // 04:
    '#......#######..#######......#', // 05: North-Central bridge (14..15, 5..6) & East Flank (23..28)
    '#..P...#######..#######......#', // 06:
    '#......##....................#', // 07:
    '#......##...~~~..............#', // 08:
    '#EE.........P................#', // 09: Lift (1..2); Spawn (4,9); Open Entry (7..8, 9..10); Miner Sol (22, 9)
    '#EE.........~~~..............#', // 10: Open Entry (7..8, 10)
    '#......##....###########.....#', // 11: Mid-South open flank (24..28) + Shift 3 staging (9..12, 11)
    '#......##%%%%###########.....#', // 12: Shift 3 Emergency Bypass (7..8 `#` -> UNSTABLE; 9..12 `%` WEAK_WALL -> shatter!)
    '#......##%%%%###########.....#', // 13:
    '#..P...##....###########.....#', // 14:
    '#......##....~~~.............#', // 15: Portal West-South (7..8, 15..16); Miner Dax (19, 16)
    '#......##....~~~.............#', // 16:
    '#......##......P.............#', // 17:
    '#......##....................#', // 18:
    '##############################', // 19: Bottom border (HUD)
  ]),
});

const LEVEL_7 = Object.freeze({
  id: 7,
  sectorCode: 'S-07',
  name: 'Tremor Clock',
  difficultyLabel: 'HARD',
  briefingNote:
    'Global seismic pulses strike every 12s, spiking ceiling stress across all tunnels. Brace [E] support pillars!',
  timeLimit: 75,
  structuralIntegrity: 100,
  rescueMode: RESCUE_MODES.ESCORT,
  stabilizeDuration: 0.9,
  autoProximityPickup: true,
  stressMultiplier: 0.9,
  collapseDamage: 10,
  boulderCount: 3,
  globalTremor: Object.freeze({
    enabled: true,
    interval: 12.0,
    firstDelay: 12.0,
    warningDuration: 1.6,
    stressSpike: 0.28,
  }),
  playerSpawn: Object.freeze({ col: 4, row: 9, facingAngle: 0 }),
  workers: Object.freeze([
    Object.freeze({ id: 'L7-W1', name: 'Miner Kestrel', col: 18, row: 3 }),
    Object.freeze({ id: 'L7-W2', name: 'Miner Holt', col: 20, row: 9 }),
    Object.freeze({ id: 'L7-W3', name: 'Miner Vex', col: 18, row: 16 }),
  ]),
  canisters: Object.freeze([
    Object.freeze({
      id: 'L7-C1',
      col: 26,
      row: 2,
      kind: CANISTER_KINDS.OXYGEN_STABILIZER,
      timeBonus: 10,
      integrityBonus: 10,
      stressRelief: 0.3,
    }),
    Object.freeze({
      id: 'L7-C2',
      col: 26,
      row: 15,
      kind: CANISTER_KINDS.OXYGEN_STABILIZER,
      timeBonus: 10,
      integrityBonus: 10,
      stressRelief: 0.3,
    }),
  ]),
  bulkheads: Object.freeze([]),
  tectonicShifts: null,
  cellOverrides: Object.freeze({
    '9,2': Object.freeze({ stress: 0.44 }),
    '10,2': Object.freeze({ stress: 0.48 }),
    '11,2': Object.freeze({ stress: 0.44 }),
    '13,2': Object.freeze({ stress: 0.46 }),
    '14,2': Object.freeze({ stress: 0.48 }),
    '15,2': Object.freeze({ stress: 0.46 }),
    '24,2': Object.freeze({ stress: 0.52 }),
    '25,2': Object.freeze({ stress: 0.54 }),
    '9,4': Object.freeze({ stress: 0.42 }),
    '10,4': Object.freeze({ stress: 0.46 }),
    '11,4': Object.freeze({ stress: 0.42 }),
    '13,4': Object.freeze({ stress: 0.42 }),
    '14,4': Object.freeze({ stress: 0.46 }),
    '15,4': Object.freeze({ stress: 0.42 }),
    '9,8': Object.freeze({ stress: 0.46 }),
    '10,8': Object.freeze({ stress: 0.48 }),
    '11,8': Object.freeze({ stress: 0.46 }),
    '12,8': Object.freeze({ stress: 0.44 }),
    '14,8': Object.freeze({ stress: 0.44 }),
    '15,8': Object.freeze({ stress: 0.48 }),
    '16,8': Object.freeze({ stress: 0.48 }),
    '17,8': Object.freeze({ stress: 0.44 }),
    '24,8': Object.freeze({ stress: 0.50 }),
    '25,8': Object.freeze({ stress: 0.52 }),
    '9,10': Object.freeze({ stress: 0.44 }),
    '10,10': Object.freeze({ stress: 0.48 }),
    '11,10': Object.freeze({ stress: 0.46 }),
    '12,10': Object.freeze({ stress: 0.44 }),
    '14,10': Object.freeze({ stress: 0.44 }),
    '15,10': Object.freeze({ stress: 0.48 }),
    '16,10': Object.freeze({ stress: 0.48 }),
    '17,10': Object.freeze({ stress: 0.44 }),
    '24,10': Object.freeze({ stress: 0.50 }),
    '25,10': Object.freeze({ stress: 0.52 }),
    '9,14': Object.freeze({ stress: 0.42 }),
    '10,14': Object.freeze({ stress: 0.46 }),
    '11,14': Object.freeze({ stress: 0.42 }),
    '13,14': Object.freeze({ stress: 0.42 }),
    '14,14': Object.freeze({ stress: 0.46 }),
    '15,14': Object.freeze({ stress: 0.42 }),
    '24,15': Object.freeze({ stress: 0.52 }),
    '25,15': Object.freeze({ stress: 0.54 }),
    '9,16': Object.freeze({ stress: 0.44 }),
    '10,16': Object.freeze({ stress: 0.48 }),
    '11,16': Object.freeze({ stress: 0.44 }),
    '13,16': Object.freeze({ stress: 0.46 }),
    '14,16': Object.freeze({ stress: 0.48 }),
    '15,16': Object.freeze({ stress: 0.44 }),
  }),
  layout: Object.freeze([
    '##############################', // 00: Top border (HUD)
    '#......................#######', // 01: Roof over Canister L7-C1 spur
    '#..P.....~~~P~~~........~~.###', // 02: Upper seismic gallery + L7-C1 (25, 2)
    '#......................#######', // 03: Miner Kestrel (18, 3)
    '#........~~~P~~~.............#', // 04:
    '#...###########..#######.....#', // 05: Doorway (15..16) & East Flank (24..28)
    '#...###########..#######.....#', // 06:
    '#............................#', // 07:
    '#........~~~~P~~~~......~~...#', // 08: Central seismic gallery
    '#EE..........................#', // 09: Lift (1..2); Spawn (4, 9); Miner Holt (20, 9)
    '#EE......~~~~P~~~~......~~...#', // 10:
    '#............................#', // 11:
    '#...###########..#######.....#', // 12:
    '#...###########..#######.....#', // 13:
    '#........~~~P~~~.......#######', // 14: Lower seismic gallery
    '#..P....................~~.###', // 15: L7-C2 (25, 15) behind unstable threshold
    '#........~~~P~~~.......#######', // 16: Miner Vex (18, 16)
    '#............................#', // 17:
    '#............................#', // 18:
    '##############################', // 19: Bottom border (HUD)
  ]),
});

const LEVEL_8 = Object.freeze({
  id: 8,
  sectorCode: 'S-08',
  name: 'Split Extraction',
  difficultyLabel: 'HARD',
  briefingNote:
    'Extraction lift alternates between the North and South shafts every 8.5s. Time your rescue sprints to catch the active lift.',
  timeLimit: 80,
  structuralIntegrity: 100,
  rescueMode: RESCUE_MODES.ESCORT,
  stabilizeDuration: 0.9,
  autoProximityPickup: true,
  stressMultiplier: 0.92,
  collapseDamage: 12,
  boulderCount: 3,
  extractionCycle: Object.freeze({
    enabled: true,
    interval: 8.5,
    telegraphDuration: 1.8,
    initialShaft: 0,
    shafts: Object.freeze([
      Object.freeze({
        id: 'north-lift',
        label: 'NORTH LIFT',
        cells: Object.freeze([
          Object.freeze({ col: 1, row: 3 }),
          Object.freeze({ col: 2, row: 3 }),
          Object.freeze({ col: 1, row: 4 }),
          Object.freeze({ col: 2, row: 4 }),
        ]),
      }),
      Object.freeze({
        id: 'south-lift',
        label: 'SOUTH LIFT',
        cells: Object.freeze([
          Object.freeze({ col: 1, row: 15 }),
          Object.freeze({ col: 2, row: 15 }),
          Object.freeze({ col: 1, row: 16 }),
          Object.freeze({ col: 2, row: 16 }),
        ]),
      }),
    ]),
  }),
  playerSpawn: Object.freeze({ col: 4, row: 7, facingAngle: 0 }),
  workers: Object.freeze([
    Object.freeze({ id: 'L8-W1', name: 'Miner Solis', col: 24, row: 3 }),
    Object.freeze({ id: 'L8-W2', name: 'Miner Rook', col: 19, row: 9 }),
    Object.freeze({ id: 'L8-W3', name: 'Miner Tess', col: 24, row: 16 }),
  ]),
  canisters: Object.freeze([
    Object.freeze({
      id: 'L8-C1',
      col: 27,
      row: 9,
      kind: CANISTER_KINDS.OXYGEN_STABILIZER,
      timeBonus: 10,
      integrityBonus: 10,
      stressRelief: 0.3,
    }),
  ]),
  bulkheads: Object.freeze([
    Object.freeze({
      id: 'L8-BH-WEST',
      channel: 'A',
      mode: BULKHEAD_MODES.INTERVAL,
      interval: 5.0,
      telegraphDuration: 1.35,
      phaseOffset: 0,
      initialOpen: true,
      cells: Object.freeze([
        Object.freeze({ col: 2, row: 9 }),
        Object.freeze({ col: 3, row: 9 }),
      ]),
    }),
  ]),
  tectonicShifts: null,
  cellOverrides: Object.freeze({
    '2,9': Object.freeze({ gateChannel: 'A', gateOpen: true }),
    '3,9': Object.freeze({ gateChannel: 'A', gateOpen: true }),
    '11,2': Object.freeze({ stress: 0.50 }),
    '12,2': Object.freeze({ stress: 0.54 }),
    '13,2': Object.freeze({ stress: 0.50 }),
    '24,2': Object.freeze({ stress: 0.52 }),
    '25,2': Object.freeze({ stress: 0.54 }),
    '11,4': Object.freeze({ stress: 0.48 }),
    '12,4': Object.freeze({ stress: 0.52 }),
    '13,4': Object.freeze({ stress: 0.48 }),
    '10,8': Object.freeze({ stress: 0.50 }),
    '11,8': Object.freeze({ stress: 0.54 }),
    '12,8': Object.freeze({ stress: 0.50 }),
    '24,9': Object.freeze({ stress: 0.54 }),
    '25,9': Object.freeze({ stress: 0.58 }),
    '10,11': Object.freeze({ stress: 0.50 }),
    '11,11': Object.freeze({ stress: 0.54 }),
    '12,11': Object.freeze({ stress: 0.50 }),
    '11,14': Object.freeze({ stress: 0.48 }),
    '12,14': Object.freeze({ stress: 0.52 }),
    '13,14': Object.freeze({ stress: 0.48 }),
    '11,16': Object.freeze({ stress: 0.50 }),
    '12,16': Object.freeze({ stress: 0.54 }),
    '13,16': Object.freeze({ stress: 0.50 }),
    '24,16': Object.freeze({ stress: 0.52 }),
    '25,16': Object.freeze({ stress: 0.54 }),
  }),
  layout: Object.freeze([
    '##############################', // 00: Top border (HUD)
    '#.....#......................#', // 01:
    '#..........~~~...P......~~...#', // 02: Open North West<->East transit (col 6 open rows 2..4)
    '#EE..........................#', // 03: North Extraction Lift (1..2, 3..4); Miner Solis (24, 3)
    '#EE........~~~...............#', // 04:
    '#.....########..#######......#', // 05:
    '#..P..########..#######......#', // 06:
    '#.....#......................#', // 07: Spawn (4, 7) north of West Gate
    '#.....#...~~~....P......######', // 08:
    '##GG###.................~~..##', // 09: West Lift Gate (2..3, 9); Miner Rook (19, 9); L8-C1 (27, 9)
    '#.....#.................######', // 10:
    '#.....#...~~~....P...........#', // 11:
    '#.....########..#######......#', // 12:
    '#..P..########..#######......#', // 13:
    '#..........~~~...............#', // 14: Open South West<->East transit (col 6 open rows 14..16)
    '#............................#', // 15: Alternate South Lift Shaft (1..2, 15..16)
    '#..........~~~...P......~~...#', // 16: Miner Tess (24, 16)
    '#.....#......................#', // 17:
    '#.....#......................#', // 18:
    '##############################', // 19: Bottom border (HUD)
  ]),
});

const LEVEL_9 = Object.freeze({
  id: 9,
  sectorCode: 'S-09',
  name: 'Labyrinth Collapse',
  difficultyLabel: 'HARD',
  briefingNote:
    'Dense unstable maze with thin air reserves. Collect O2 canisters along maze junctions to buy time and stabilize rock.',
  timeLimit: 72,
  structuralIntegrity: 100,
  rescueMode: RESCUE_MODES.ESCORT,
  stabilizeDuration: 0.9,
  autoProximityPickup: true,
  stressMultiplier: 0.9,
  collapseDamage: 9,
  boulderCount: 3,
  playerSpawn: Object.freeze({ col: 4, row: 9, facingAngle: 0 }),
  workers: Object.freeze([
    Object.freeze({ id: 'L9-W1', name: 'Miner Quill', col: 25, row: 3 }),
    Object.freeze({ id: 'L9-W2', name: 'Miner Bram', col: 17, row: 9 }),
    Object.freeze({ id: 'L9-W3', name: 'Miner Zara', col: 25, row: 16 }),
  ]),
  canisters: Object.freeze([
    Object.freeze({
      id: 'L9-C1',
      col: 13,
      row: 3,
      kind: CANISTER_KINDS.OXYGEN_STABILIZER,
      timeBonus: 10,
      integrityBonus: 10,
      stressRelief: 0.3,
    }),
    Object.freeze({
      id: 'L9-C2',
      col: 20,
      row: 10,
      kind: CANISTER_KINDS.OXYGEN_STABILIZER,
      timeBonus: 10,
      integrityBonus: 10,
      stressRelief: 0.3,
    }),
    Object.freeze({
      id: 'L9-C3',
      col: 11,
      row: 16,
      kind: CANISTER_KINDS.OXYGEN_STABILIZER,
      timeBonus: 10,
      integrityBonus: 10,
      stressRelief: 0.3,
    }),
  ]),
  bulkheads: Object.freeze([]),
  tectonicShifts: null,
  cellOverrides: Object.freeze({
    '7,1': Object.freeze({ stress: 0.42 }),
    '8,1': Object.freeze({ stress: 0.48 }),
    '9,1': Object.freeze({ stress: 0.44 }),
    '13,1': Object.freeze({ stress: 0.46 }),
    '14,1': Object.freeze({ stress: 0.50 }),
    '15,1': Object.freeze({ stress: 0.46 }),
    '19,1': Object.freeze({ stress: 0.44 }),
    '20,1': Object.freeze({ stress: 0.48 }),
    '21,1': Object.freeze({ stress: 0.44 }),
    '8,2': Object.freeze({ stress: 0.52 }),
    '9,2': Object.freeze({ stress: 0.56 }),
    '11,3': Object.freeze({ stress: 0.52 }),
    '12,3': Object.freeze({ stress: 0.56 }),
    '15,3': Object.freeze({ stress: 0.48 }),
    '16,3': Object.freeze({ stress: 0.52 }),
    '17,3': Object.freeze({ stress: 0.48 }),
    '6,3': Object.freeze({ stress: 0.45 }),
    '7,3': Object.freeze({ stress: 0.50 }),
    '8,3': Object.freeze({ stress: 0.52 }),
    '8,6': Object.freeze({ stress: 0.50 }),
    '9,6': Object.freeze({ stress: 0.54 }),
    '19,6': Object.freeze({ stress: 0.50 }),
    '20,6': Object.freeze({ stress: 0.54 }),
    '7,7': Object.freeze({ stress: 0.44 }),
    '8,7': Object.freeze({ stress: 0.48 }),
    '9,7': Object.freeze({ stress: 0.44 }),
    '24,8': Object.freeze({ stress: 0.50 }),
    '25,8': Object.freeze({ stress: 0.54 }),
    '26,8': Object.freeze({ stress: 0.50 }),
    '13,10': Object.freeze({ stress: 0.52 }),
    '14,10': Object.freeze({ stress: 0.56 }),
    '15,10': Object.freeze({ stress: 0.52 }),
    '24,10': Object.freeze({ stress: 0.50 }),
    '25,10': Object.freeze({ stress: 0.54 }),
    '26,10': Object.freeze({ stress: 0.50 }),
    '9,13': Object.freeze({ stress: 0.48 }),
    '10,13': Object.freeze({ stress: 0.52 }),
    '8,15': Object.freeze({ stress: 0.46 }),
    '9,15': Object.freeze({ stress: 0.50 }),
    '13,15': Object.freeze({ stress: 0.50 }),
    '14,15': Object.freeze({ stress: 0.54 }),
    '15,15': Object.freeze({ stress: 0.50 }),
    '8,16': Object.freeze({ stress: 0.52 }),
    '9,16': Object.freeze({ stress: 0.56 }),
    '18,16': Object.freeze({ stress: 0.48 }),
    '19,16': Object.freeze({ stress: 0.52 }),
    '20,16': Object.freeze({ stress: 0.48 }),
  }),
  layout: Object.freeze([
    '##############################', // 00: Top border (HUD)
    '#......~~~#..~~~..#~~~.......#', // 01: Upper unstable maze artery
    '#..P...#~~#.###.#~#....###...#', // 02:
    '#.....~~~.#~~.P~~~#..~.......#', // 03: Canister L9-C1 (13, 3); Miner Quill (25, 3)
    '#.....#~~~###.#.###~~#####.###', // 04:
    '#..###.#.....~#.....~~.......#', // 05:
    '#..###~#~~.###P###.~~#.#####.#', // 06:
    '#......~~~.#.....#..~~.......#', // 07:
    '#.....###~~#.~~~.#~~~...~~~..#', // 08:
    '#EE....P~....P.....~.#...P...#', // 09: Lift (1..2); Spawn (4, 9); Miner Bram (17, 9)
    '#EE...~~~#.##~~~##~..~..~~~..#', // 10: Canister L9-C2 (20, 10)
    '#........~.#.....#~..........#', // 11:
    '#..####~~#.###P###.###.#####.#', // 12:
    '#..###..~~~.....#~~~.........#', // 13:
    '#.....###~~#.###.#.#######.###', // 14:
    '#......~~~.#.~~~P#..~~.......#', // 15:
    '#..P...#~~...P..~#~~~........#', // 16: Canister L9-C3 (11, 16); Miner Zara (25, 16)
    '#......~~~#~~~..#~~~...#####.#', // 17:
    '#............................#', // 18: Southern bypass drift
    '##############################', // 19: Bottom border (HUD)
  ]),
});

const LEVEL_10 = Object.freeze({
  id: 10,
  sectorCode: 'S-10',
  name: 'Redline Descent',
  difficultyLabel: 'REDLINE',
  briefingNote:
    '4 trapped miners, rapid alternating gates, a 16s fault shift, and only 55s of oxygen. Sprint and grab canisters!',
  timeLimit: 55,
  structuralIntegrity: 100,
  rescueMode: RESCUE_MODES.ESCORT,
  stabilizeDuration: 0.85,
  autoProximityPickup: true,
  stressMultiplier: 0.95,
  collapseDamage: 14,
  boulderCount: 3,
  playerSpawn: Object.freeze({ col: 4, row: 9, facingAngle: 0 }),
  workers: Object.freeze([
    Object.freeze({ id: 'L10-W1', name: 'Miner Axel', col: 14, row: 3 }),
    Object.freeze({ id: 'L10-W2', name: 'Miner Rhea', col: 26, row: 3 }),
    Object.freeze({ id: 'L10-W3', name: 'Miner Fen', col: 26, row: 16 }),
    Object.freeze({ id: 'L10-W4', name: 'Miner Echo', col: 14, row: 16 }),
  ]),
  canisters: Object.freeze([
    Object.freeze({
      id: 'L10-C1',
      col: 20,
      row: 8,
      kind: CANISTER_KINDS.OXYGEN_STABILIZER,
      timeBonus: 10,
      integrityBonus: 10,
      stressRelief: 0.3,
    }),
    Object.freeze({
      id: 'L10-C2',
      col: 8,
      row: 16,
      kind: CANISTER_KINDS.OXYGEN_STABILIZER,
      timeBonus: 10,
      integrityBonus: 10,
      stressRelief: 0.3,
    }),
  ]),
  bulkheads: Object.freeze([
    Object.freeze({
      id: 'L10-GATE-NW',
      channel: 'A',
      mode: BULKHEAD_MODES.INTERVAL,
      interval: 3.8,
      telegraphDuration: 1.15,
      phaseOffset: 0,
      initialOpen: true,
      cells: Object.freeze([
        Object.freeze({ col: 7, row: 5 }),
        Object.freeze({ col: 7, row: 6 }),
      ]),
    }),
    Object.freeze({
      id: 'L10-GATE-NE',
      channel: 'B',
      mode: BULKHEAD_MODES.INTERVAL,
      interval: 3.8,
      telegraphDuration: 1.15,
      phaseOffset: 1.9,
      initialOpen: false,
      cells: Object.freeze([
        Object.freeze({ col: 22, row: 5 }),
        Object.freeze({ col: 22, row: 6 }),
      ]),
    }),
    Object.freeze({
      id: 'L10-GATE-SW',
      channel: 'C',
      mode: BULKHEAD_MODES.INTERVAL,
      interval: 3.8,
      telegraphDuration: 1.15,
      phaseOffset: 1.9,
      initialOpen: false,
      cells: Object.freeze([
        Object.freeze({ col: 7, row: 13 }),
        Object.freeze({ col: 7, row: 14 }),
      ]),
    }),
    Object.freeze({
      id: 'L10-GATE-SE',
      channel: 'D',
      mode: BULKHEAD_MODES.INTERVAL,
      interval: 3.8,
      telegraphDuration: 1.15,
      phaseOffset: 0,
      initialOpen: true,
      cells: Object.freeze([
        Object.freeze({ col: 22, row: 13 }),
        Object.freeze({ col: 22, row: 14 }),
      ]),
    }),
  ]),
  tectonicShifts: Object.freeze({
    enabled: true,
    trigger: 'timer',
    firstDelay: 16.0,
    period: 22.0,
    warningDuration: 2.0,
    maxShifts: 1,
    events: Object.freeze([
      Object.freeze({
        id: 'L10-REDLINE-SHIFT',
        description: 'REDLINE FAULT — MID GATES SEALED, CORE SHORTCUT SHATTERED',
        closeCells: Object.freeze([
          Object.freeze({ col: 13, row: 5, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 14, row: 5, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 13, row: 6, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 14, row: 6, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 13, row: 13, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 14, row: 13, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 13, row: 14, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 14, row: 14, intoTile: TILE_TYPES.WALL }),
        ]),
        openCells: Object.freeze([
          Object.freeze({ col: 25, row: 5, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.42 }),
          Object.freeze({ col: 26, row: 5, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.42 }),
          Object.freeze({ col: 25, row: 6, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.30 }),
          Object.freeze({ col: 26, row: 6, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.30 }),
        ]),
        crackCells: Object.freeze([
          Object.freeze({ col: 18, row: 9 }),
          Object.freeze({ col: 18, row: 10 }),
        ]),
      }),
    ]),
  }),
  cellOverrides: Object.freeze({
    '7,5': Object.freeze({ gateChannel: 'A', gateOpen: true }),
    '7,6': Object.freeze({ gateChannel: 'A', gateOpen: true }),
    '22,5': Object.freeze({ gateChannel: 'B', gateOpen: false }),
    '22,6': Object.freeze({ gateChannel: 'B', gateOpen: false }),
    '7,13': Object.freeze({ gateChannel: 'C', gateOpen: false }),
    '7,14': Object.freeze({ gateChannel: 'C', gateOpen: false }),
    '22,13': Object.freeze({ gateChannel: 'D', gateOpen: true }),
    '22,14': Object.freeze({ gateChannel: 'D', gateOpen: true }),
    '10,2': Object.freeze({ stress: 0.50 }),
    '11,2': Object.freeze({ stress: 0.54 }),
    '12,2': Object.freeze({ stress: 0.50 }),
    '24,2': Object.freeze({ stress: 0.50 }),
    '25,2': Object.freeze({ stress: 0.54 }),
    '10,4': Object.freeze({ stress: 0.48 }),
    '11,4': Object.freeze({ stress: 0.52 }),
    '8,8': Object.freeze({ stress: 0.50 }),
    '9,8': Object.freeze({ stress: 0.54 }),
    '8,11': Object.freeze({ stress: 0.50 }),
    '9,11': Object.freeze({ stress: 0.54 }),
    '10,15': Object.freeze({ stress: 0.48 }),
    '11,15': Object.freeze({ stress: 0.52 }),
    '10,17': Object.freeze({ stress: 0.50 }),
    '11,17': Object.freeze({ stress: 0.54 }),
    '12,17': Object.freeze({ stress: 0.50 }),
    '24,17': Object.freeze({ stress: 0.50 }),
    '25,17': Object.freeze({ stress: 0.54 }),
  }),
  layout: Object.freeze([
    '##############################', // 00: Top border (HUD)
    '#............................#', // 01:
    '#..P......~~~...P.......~~...#', // 02:
    '#............................#', // 03: Miner Axel (14, 3); Miner Rhea (26, 3)
    '#.........~~............P....#', // 04:
    '#...###G...##..#######G..##..#', // 05: Gates A (7, 5..6) & B (22, 5..6); Mid bypass (13..14) seals at 16s
    '#...###G...##..#######G..##..#', // 06: East flank (27..28) open; (25..26, 5..6) opens at 16s!
    '#.................#..........#', // 07:
    '#.......~~...P....#..........#', // 08: Canister L10-C1 (20, 8)
    '#EE..........P....%..........#', // 09: Lift (1..2); Spawn (4, 9); Core Weak Wall (18, 9..10) shatters at 16s!
    '#EE...............%..........#', // 10:
    '#.......~~...P....#..........#', // 11:
    '#.................#..........#', // 12:
    '#...###G...##..#######G..##..#', // 13: Gates C (7, 13..14) & D (22, 13..14)
    '#...###G...##..#######G..##..#', // 14:
    '#.........~~............P....#', // 15:
    '#............................#', // 16: Canister L10-C2 (8, 16); Miner Echo (14, 16); Miner Fen (26, 16)
    '#..P......~~~...P.......~~...#', // 17:
    '#............................#', // 18:
    '##############################', // 19: Bottom border (HUD)
  ]),
});

const LEVEL_11 = Object.freeze({
  id: 11,
  sectorCode: 'S-11',
  name: 'Core Fracture',
  difficultyLabel: 'ENDGAME',
  briefingNote:
    'Simultaneous pistons, chain-reaction fractures, and volatile acoustics. Brace pillars [E] and ping [SPACE] sparingly.',
  timeLimit: 75,
  structuralIntegrity: 100,
  rescueMode: RESCUE_MODES.ESCORT,
  stabilizeDuration: 0.9,
  autoProximityPickup: true,
  stressMultiplier: 0.96,
  chainReactionStress: 0.48,
  chainReactionDelay: 0.14,
  sonarCooldown: 2.4,
  sonarStressMultiplier: 1.88,
  sonarFatigueDecay: 0.23,
  collapseDamage: 12,
  boulderCount: 3,
  lighting: Object.freeze({
    headlampRange: 205,
    headlampFov: 0.78,
    ambientRadius: 36,
    darknessAlpha: 0.96,
    lanternRadiusScale: 0.85,
    workerGlowScale: 0.72,
  }),
  playerSpawn: Object.freeze({ col: 4, row: 9, facingAngle: 0 }),
  workers: Object.freeze([
    Object.freeze({ id: 'L11-W1', name: 'Miner Vane', col: 14, row: 3 }),
    Object.freeze({ id: 'L11-W2', name: 'Miner Corin', col: 26, row: 3 }),
    Object.freeze({ id: 'L11-W3', name: 'Miner Pyra', col: 26, row: 16 }),
    Object.freeze({ id: 'L11-W4', name: 'Miner Tor', col: 14, row: 16 }),
  ]),
  canisters: Object.freeze([
    Object.freeze({
      id: 'L11-C1',
      col: 27,
      row: 9,
      kind: CANISTER_KINDS.OXYGEN_STABILIZER,
      timeBonus: 10,
      integrityBonus: 10,
      stressRelief: 0.3,
    }),
    Object.freeze({
      id: 'L11-C2',
      col: 8,
      row: 18,
      kind: CANISTER_KINDS.OXYGEN_STABILIZER,
      timeBonus: 10,
      integrityBonus: 10,
      stressRelief: 0.3,
    }),
  ]),
  bulkheads: Object.freeze([
    Object.freeze({
      id: 'L11-BH-NORTH',
      channel: 'A',
      mode: BULKHEAD_MODES.INTERVAL,
      interval: 5.0,
      telegraphDuration: 1.35,
      phaseOffset: 0,
      initialOpen: true,
      cells: Object.freeze([
        Object.freeze({ col: 6, row: 4 }),
        Object.freeze({ col: 6, row: 5 }),
        Object.freeze({ col: 21, row: 4 }),
        Object.freeze({ col: 21, row: 5 }),
      ]),
    }),
    Object.freeze({
      id: 'L11-BH-SOUTH',
      channel: 'B',
      mode: BULKHEAD_MODES.INTERVAL,
      interval: 5.0,
      telegraphDuration: 1.35,
      phaseOffset: 0,
      initialOpen: false,
      cells: Object.freeze([
        Object.freeze({ col: 6, row: 14 }),
        Object.freeze({ col: 6, row: 15 }),
        Object.freeze({ col: 21, row: 14 }),
        Object.freeze({ col: 21, row: 15 }),
      ]),
    }),
  ]),
  tectonicShifts: null,
  cellOverrides: Object.freeze({
    '6,4': Object.freeze({ gateChannel: 'A', gateOpen: true }),
    '6,5': Object.freeze({ gateChannel: 'A', gateOpen: true }),
    '21,4': Object.freeze({ gateChannel: 'A', gateOpen: true }),
    '21,5': Object.freeze({ gateChannel: 'A', gateOpen: true }),
    '6,14': Object.freeze({ gateChannel: 'B', gateOpen: false }),
    '6,15': Object.freeze({ gateChannel: 'B', gateOpen: false }),
    '21,14': Object.freeze({ gateChannel: 'B', gateOpen: false }),
    '21,15': Object.freeze({ gateChannel: 'B', gateOpen: false }),
    // Chain seams
    '9,2': Object.freeze({ stress: 0.62 }),
    '10,2': Object.freeze({ stress: 0.72 }),
    '11,2': Object.freeze({ stress: 0.68 }),
    '13,2': Object.freeze({ stress: 0.60 }),
    '14,2': Object.freeze({ stress: 0.66 }),
    '15,2': Object.freeze({ stress: 0.72 }),
    '16,2': Object.freeze({ stress: 0.64 }),
    '24,2': Object.freeze({ stress: 0.60 }),
    '25,2': Object.freeze({ stress: 0.68 }),
    '26,2': Object.freeze({ stress: 0.62 }),
    '10,6': Object.freeze({ stress: 0.54 }),
    '11,6': Object.freeze({ stress: 0.58 }),
    '16,6': Object.freeze({ stress: 0.54 }),
    '17,6': Object.freeze({ stress: 0.58 }),
    '10,8': Object.freeze({ stress: 0.58 }),
    '11,8': Object.freeze({ stress: 0.64 }),
    '12,8': Object.freeze({ stress: 0.60 }),
    '16,8': Object.freeze({ stress: 0.60 }),
    '17,8': Object.freeze({ stress: 0.64 }),
    '18,8': Object.freeze({ stress: 0.58 }),
    '25,9': Object.freeze({ stress: 0.54 }),
    '26,9': Object.freeze({ stress: 0.58 }),
    '10,10': Object.freeze({ stress: 0.58 }),
    '11,10': Object.freeze({ stress: 0.64 }),
    '12,10': Object.freeze({ stress: 0.60 }),
    '16,10': Object.freeze({ stress: 0.60 }),
    '17,10': Object.freeze({ stress: 0.64 }),
    '18,10': Object.freeze({ stress: 0.58 }),
    '10,12': Object.freeze({ stress: 0.54 }),
    '11,12': Object.freeze({ stress: 0.58 }),
    '16,12': Object.freeze({ stress: 0.54 }),
    '17,12': Object.freeze({ stress: 0.58 }),
    '9,17': Object.freeze({ stress: 0.62 }),
    '10,17': Object.freeze({ stress: 0.72 }),
    '11,17': Object.freeze({ stress: 0.68 }),
    '13,17': Object.freeze({ stress: 0.60 }),
    '14,17': Object.freeze({ stress: 0.66 }),
    '15,17': Object.freeze({ stress: 0.72 }),
    '16,17': Object.freeze({ stress: 0.64 }),
    '24,17': Object.freeze({ stress: 0.60 }),
    '25,17': Object.freeze({ stress: 0.68 }),
    '26,17': Object.freeze({ stress: 0.62 }),
  }),
  layout: Object.freeze([
    '##############################', // 00: Top border (HUD)
    '#.....#..............#.......#', // 01: Core north divide
    '#..P..#..~~~P~~~~....#..~~~..#', // 02: North chain-reaction seam
    '#.....#..............#.......#', // 03: Miner Vane (14, 3); Miner Corin (26, 3)
    '#.....G..............G.......#', // 04: Simultaneous Gate NW (6, 4..5) & NE (21, 4..5)
    '#.....G..............G.......#', // 05:
    '#...######~~####~~####.P.....#', // 06: Fractured threshold corridors
    '#...######~~####~~####.......#', // 07:
    '#.........~~~.P.~~~......#####', // 08: Canister roof
    '#EE...........P..........~~.##', // 09: Lift (1..2); Spawn (4, 9); L11-C1 (27, 9)
    '#EE.......~~~...~~~......#####', // 10:
    '#............................#', // 11: Central core bypass
    '#...######~~####~~####.P.....#', // 12:
    '#...######~~####~~####.......#', // 13:
    '#.....G..............G.......#', // 14: Simultaneous Gate SW (6, 14..15) & SE (21, 14..15)
    '#.....G..............G.......#', // 15:
    '#.....#..............#.......#', // 16: Miner Tor (14, 16); Miner Pyra (26, 16)
    '#..P..#..~~~P~~~~....#..~~~..#', // 17: South chain-reaction seam
    '#.....#..............#.......#', // 18: Canister L11-C2 (8, 18)
    '##############################', // 19: Bottom border (HUD)
  ]),
});

const LEVEL_12 = Object.freeze({
  id: 12,
  sectorCode: 'S-12',
  name: 'Omega Cave-In',
  difficultyLabel: 'OMEGA',
  briefingNote:
    'FINAL SECTOR: 5 miners, global 10s tremors, shifting gates, chain fractures, and portal shifts on every rescue—70s!',
  timeLimit: 70,
  structuralIntegrity: 100,
  rescueMode: RESCUE_MODES.ESCORT,
  stabilizeDuration: 0.85,
  autoProximityPickup: true,
  stressMultiplier: 0.94,
  chainReactionStress: 0.42,
  chainReactionDelay: 0.14,
  sonarCooldown: 2.3,
  sonarStressMultiplier: 1.72,
  sonarFatigueDecay: 0.24,
  collapseDamage: 12,
  boulderCount: 3,
  lighting: Object.freeze({
    headlampRange: 210,
    headlampFov: 0.8,
    ambientRadius: 38,
    darknessAlpha: 0.96,
    lanternRadiusScale: 0.85,
    workerGlowScale: 0.78,
  }),
  globalTremor: Object.freeze({
    enabled: true,
    interval: 10.0,
    firstDelay: 10.0,
    warningDuration: 1.5,
    stressSpike: 0.22,
  }),
  playerSpawn: Object.freeze({ col: 4, row: 9, facingAngle: 0 }),
  workers: Object.freeze([
    Object.freeze({ id: 'L12-W1', name: 'Miner Vanguard', col: 14, row: 3 }),
    Object.freeze({ id: 'L12-W2', name: 'Miner Rook', col: 25, row: 3 }),
    Object.freeze({ id: 'L12-W3', name: 'Miner Atlas', col: 23, row: 9 }),
    Object.freeze({ id: 'L12-W4', name: 'Miner Echo', col: 25, row: 16 }),
    Object.freeze({ id: 'L12-W5', name: 'Miner Nova', col: 14, row: 16 }),
  ]),
  canisters: Object.freeze([
    Object.freeze({
      id: 'L12-C1',
      col: 11,
      row: 9,
      kind: CANISTER_KINDS.OXYGEN_STABILIZER,
      timeBonus: 10,
      integrityBonus: 10,
      stressRelief: 0.3,
    }),
    Object.freeze({
      id: 'L12-C2',
      col: 22,
      row: 12,
      kind: CANISTER_KINDS.OXYGEN_STABILIZER,
      timeBonus: 10,
      integrityBonus: 10,
      stressRelief: 0.3,
    }),
  ]),
  bulkheads: Object.freeze([
    Object.freeze({
      id: 'L12-GATE-N',
      channel: 'A',
      mode: BULKHEAD_MODES.INTERVAL,
      interval: 4.5,
      telegraphDuration: 1.25,
      phaseOffset: 0,
      initialOpen: true,
      cells: Object.freeze([
        Object.freeze({ col: 18, row: 3 }),
        Object.freeze({ col: 18, row: 4 }),
      ]),
    }),
    Object.freeze({
      id: 'L12-GATE-S',
      channel: 'B',
      mode: BULKHEAD_MODES.INTERVAL,
      interval: 4.5,
      telegraphDuration: 1.25,
      phaseOffset: 2.25,
      initialOpen: false,
      cells: Object.freeze([
        Object.freeze({ col: 18, row: 15 }),
        Object.freeze({ col: 18, row: 16 }),
      ]),
    }),
  ]),
  tectonicShifts: Object.freeze({
    enabled: true,
    trigger: 'on_rescue',
    shiftOn: 'pickup',
    minRescues: 1,
    warningDuration: 1.3,
    maxShifts: 5,
    events: Object.freeze([
      Object.freeze({
        id: 'L12-SHIFT-1',
        description: 'OMEGA 1/5 — MID ENTRY SEALED, NORTH ALPHA PORTAL OPENED',
        closeCells: Object.freeze([
          Object.freeze({ col: 6, row: 9, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 7, row: 9, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 6, row: 10, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 7, row: 10, intoTile: TILE_TYPES.WALL }),
        ]),
        openCells: Object.freeze([
          Object.freeze({ col: 6, row: 3, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.44 }),
          Object.freeze({ col: 7, row: 3, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.44 }),
          Object.freeze({ col: 6, row: 4, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.30 }),
          Object.freeze({ col: 7, row: 4, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.30 }),
        ]),
      }),
      Object.freeze({
        id: 'L12-SHIFT-2',
        description: 'OMEGA 2/5 — NORTH ALPHA SEALED, SOUTH BETA PORTAL OPENED',
        closeCells: Object.freeze([
          Object.freeze({ col: 6, row: 3, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 7, row: 3, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 6, row: 4, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 7, row: 4, intoTile: TILE_TYPES.WALL }),
        ]),
        openCells: Object.freeze([
          Object.freeze({ col: 6, row: 15, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.44 }),
          Object.freeze({ col: 7, row: 15, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.44 }),
          Object.freeze({ col: 6, row: 16, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.30 }),
          Object.freeze({ col: 7, row: 16, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.30 }),
        ]),
      }),
      Object.freeze({
        id: 'L12-SHIFT-3',
        description: 'OMEGA 3/5 — SOUTH BETA SEALED, UPPER GAMMA WEAK WALLS SHATTERED',
        closeCells: Object.freeze([
          Object.freeze({ col: 6, row: 15, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 7, row: 15, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 6, row: 16, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 7, row: 16, intoTile: TILE_TYPES.WALL }),
        ]),
        openCells: Object.freeze([
          Object.freeze({ col: 6, row: 6, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.44 }),
          Object.freeze({ col: 7, row: 6, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.44 }),
          Object.freeze({ col: 6, row: 7, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.30 }),
          Object.freeze({ col: 7, row: 7, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.30 }),
        ]),
        crackCells: Object.freeze([
          Object.freeze({ col: 8, row: 6 }),
          Object.freeze({ col: 9, row: 6 }),
          Object.freeze({ col: 10, row: 6 }),
          Object.freeze({ col: 8, row: 7 }),
          Object.freeze({ col: 9, row: 7 }),
          Object.freeze({ col: 10, row: 7 }),
        ]),
      }),
      Object.freeze({
        id: 'L12-SHIFT-4',
        description: 'OMEGA 4/5 — UPPER GAMMA SEALED, LOWER DELTA WEAK WALLS SHATTERED',
        closeCells: Object.freeze([
          Object.freeze({ col: 6, row: 6, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 7, row: 6, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 6, row: 7, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 7, row: 7, intoTile: TILE_TYPES.WALL }),
        ]),
        openCells: Object.freeze([
          Object.freeze({ col: 6, row: 12, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.44 }),
          Object.freeze({ col: 7, row: 12, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.44 }),
          Object.freeze({ col: 6, row: 13, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.30 }),
          Object.freeze({ col: 7, row: 13, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.30 }),
        ]),
        crackCells: Object.freeze([
          Object.freeze({ col: 8, row: 12 }),
          Object.freeze({ col: 9, row: 12 }),
          Object.freeze({ col: 10, row: 12 }),
          Object.freeze({ col: 8, row: 13 }),
          Object.freeze({ col: 9, row: 13 }),
          Object.freeze({ col: 10, row: 13 }),
        ]),
      }),
      Object.freeze({
        id: 'L12-SHIFT-5',
        description: 'OMEGA 5/5 — FINAL ESCAPE BREACH AT SOUTH-WEST SILL',
        closeCells: Object.freeze([
          Object.freeze({ col: 6, row: 12, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 7, row: 12, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 6, row: 13, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 7, row: 13, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 19, row: 6, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 20, row: 6, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 19, row: 7, intoTile: TILE_TYPES.WALL }),
          Object.freeze({ col: 20, row: 7, intoTile: TILE_TYPES.WALL }),
        ]),
        openCells: Object.freeze([
          Object.freeze({ col: 6, row: 17, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.42 }),
          Object.freeze({ col: 7, row: 17, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.42 }),
          Object.freeze({ col: 6, row: 18, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.28 }),
          Object.freeze({ col: 7, row: 18, intoTile: TILE_TYPES.UNSTABLE, initialStress: 0.28 }),
        ]),
      }),
    ]),
  }),
  cellOverrides: Object.freeze({
    '18,3': Object.freeze({ gateChannel: 'A', gateOpen: true }),
    '18,4': Object.freeze({ gateChannel: 'A', gateOpen: true }),
    '18,15': Object.freeze({ gateChannel: 'B', gateOpen: false }),
    '18,16': Object.freeze({ gateChannel: 'B', gateOpen: false }),
    '11,2': Object.freeze({ stress: 0.50 }),
    '12,2': Object.freeze({ stress: 0.56 }),
    '13,2': Object.freeze({ stress: 0.52 }),
    '22,2': Object.freeze({ stress: 0.45 }),
    '23,2': Object.freeze({ stress: 0.48 }),
    '24,2': Object.freeze({ stress: 0.45 }),
    '12,8': Object.freeze({ stress: 0.50 }),
    '13,8': Object.freeze({ stress: 0.56 }),
    '14,8': Object.freeze({ stress: 0.52 }),
    '23,8': Object.freeze({ stress: 0.50 }),
    '24,8': Object.freeze({ stress: 0.54 }),
    '12,10': Object.freeze({ stress: 0.50 }),
    '13,10': Object.freeze({ stress: 0.54 }),
    '14,10': Object.freeze({ stress: 0.50 }),
    '23,10': Object.freeze({ stress: 0.50 }),
    '24,10': Object.freeze({ stress: 0.54 }),
    '19,12': Object.freeze({ stress: 0.48 }),
    '19,13': Object.freeze({ stress: 0.48 }),
    '11,17': Object.freeze({ stress: 0.50 }),
    '12,17': Object.freeze({ stress: 0.56 }),
    '13,17': Object.freeze({ stress: 0.52 }),
    '22,17': Object.freeze({ stress: 0.50 }),
    '23,17': Object.freeze({ stress: 0.54 }),
    '24,17': Object.freeze({ stress: 0.50 }),
  }),
  layout: Object.freeze([
    '##############################', // 00: Top border (HUD)
    '#.....##..........#..........#', // 01: Omega North Sector
    '#..P..##...~~~P...#...~~~....#', // 02: Chain fracture seam
    '#.....##..........G..........#', // 03: Alpha North Portal (6..7, 3..4); Gate N (18,3..4); W1 (14,3); W2 (25,3)
    '#.....##..........G..........#', // 04:
    '#.....#####..###########.....#', // 05: North<->Core doorway (11..12, 5); East Flank (24..28)
    '#.....##%%%..#..###..###.....#', // 06: Gamma Portal (6..7,6..7) + Weak Walls (8..10,6..7); doorway (19..20,6..7)
    '#...P.##%%%..#..###..###.....#', // 07:
    '#.....##...~~.....P..~~......#', // 08: Central Omega Core
    '#EE.........P................#', // 09: Lift (1..2); Spawn (4,9); Mid Entry (6..7,9..10); L12-C1 (11,9); W3 (23,9)
    '#EE.........~~~......~~......#', // 10: Wait check (11,9) & (12,9) -> `6+5` (`8,9,10,11` `.`, `12` `P`)!
    '#.....#####...##########.....#', // 11: South<->Core doorway (11..13, 11)
    '#.....##%%%...#####~.........#', // 12: Delta Portal (6..7,12..13) + Weak Walls (8..10,12..13); L12-C2 (22,12)
    '#...P.##%%%...#####~.........#', // 13:
    '#.....#####...##########.....#', // 14:
    '#.....##..........G..........#', // 15: Beta South Portal (6..7, 15..16); Gate S (18,15..16)
    '#.....##..........G..........#', // 16: Miner Nova (14,16); Miner Echo (25,16)
    '#..P..##...~~~P...#...~~~....#', // 17: Final Breach Sill (6..7, 17..18)
    '#.....##..........#..........#', // 18:
    '##############################', // 19: Bottom border (HUD)
  ]),
});

export const LEVELS = [
  LEVEL_1,
  LEVEL_2,
  LEVEL_3,
  LEVEL_4,
  LEVEL_5,
  LEVEL_6,
  LEVEL_7,
  LEVEL_8,
  LEVEL_9,
  LEVEL_10,
  LEVEL_11,
  LEVEL_12,
];

/**
 * Runs full startup validation across all registered levels, checking exact 30x20 dimensions,
 * valid spawn/extraction points, matching worker counts, and BFS geometry reachability.
 */
export function validateAllLevels(
  levels = LEVELS,
  { totalLevels = TOTAL_LEVELS, logger = typeof console !== 'undefined' ? console : null, quiet = false } = {}
) {
  if (!Array.isArray(levels) || levels.length !== totalLevels) {
    const countErr = new RangeError(
      `Expected exact ${totalLevels} level definitions, got ${Array.isArray(levels) ? levels.length : typeof levels}.`
    );
    if (!quiet && logger && typeof logger.error === 'function') {
      logger.error(`[MineRescue] Startup level validation failed: ${countErr.message}`);
    }
    throw countErr;
  }

  const results = [];
  const seenIds = new Set();

  try {
    for (let i = 0; i < levels.length; i++) {
      const cfg = levels[i];
      const expectedId = i + 1;
      if (!cfg || cfg.id !== expectedId) {
        throw new RangeError(`Expected sequential level id ${expectedId}, got ${cfg ? cfg.id : cfg}.`);
      }
      if (seenIds.has(cfg.id)) {
        throw new Error(`Duplicate level id "${cfg.id}" detected.`);
      }
      seenIds.add(cfg.id);

      const report = validateLevelConfig(cfg);
      if (levels === LEVELS) {
        const resolved = getLevelConfig(cfg.id);
        if (!resolved || resolved.totalWorkers !== cfg.workers.length) {
          throw new Error(
            `Level ${cfg.id} resolved totalWorkers (${resolved ? resolved.totalWorkers : 'null'}) does not match workers.length (${cfg.workers.length}).`
          );
        }
      }
      results.push(report);
    }
  } catch (err) {
    if (!quiet && logger && typeof logger.error === 'function') {
      logger.error(`[MineRescue] Startup level validation failed: ${err.message}`);
    }
    throw err;
  }

  if (!quiet && logger) {
    const logFn = typeof logger.info === 'function' ? logger.info.bind(logger) : typeof logger.log === 'function' ? logger.log.bind(logger) : null;
    if (logFn) {
      const summary = results
        .map((r) => `${r.sectorCode}:${r.workerCount}W/${r.extractionCount}E`)
        .join(' | ');
      logFn(
        `[MineRescue] Validated ${results.length}/${totalLevels} sectors (${GRID_COLS}x${GRID_ROWS} grid, spawn/extraction & BFS reachability OK): ${summary}`
      );
    }
  }

  return {
    ok: true,
    totalLevels,
    expectedDimensions: `${GRID_COLS}x${GRID_ROWS}`,
    validatedCount: results.length,
    results,
  };
}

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

export const STARTUP_LEVEL_VALIDATION = validateAllLevels(LEVELS);

export { BULKHEAD_MODES };
