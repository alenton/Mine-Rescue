/* Offline classic-script bundle for file:// execution (generated from modular js/ ES6+ sources). */
(function () {
  'use strict';
  // === js/engine/tilemap.js ===
  const __mod_tilemap = (function () {
const GRID_COLS = 30;
const GRID_ROWS = 20;
const TILE_SIZE = 32;
const GRID_PIXEL_WIDTH = GRID_COLS * TILE_SIZE;   // 960
const GRID_PIXEL_HEIGHT = GRID_ROWS * TILE_SIZE; // 640
const TILE_TYPES = Object.freeze({
  EMPTY: 0,
  WALL: 1,
  UNSTABLE: 2,
  WEAK_WALL: 3,
  EXTRACTION: 4,
  GATE: 5,
  PILLAR: 6,
});
const VALID_TILE_IDS = new Set(Object.values(TILE_TYPES));
const TILE_DEFS = Object.freeze({
  [TILE_TYPES.EMPTY]: Object.freeze({
    id: TILE_TYPES.EMPTY,
    key: 'EMPTY',
    name: 'Empty Excavated Shaft',
    shortLabel: 'SHAFT',
    defaultWalkable: true,
    defaultBlocksLight: false,
    isHazardProne: false,
    isSafeZone: false,
    isExtractionZone: false,
    isDynamic: false,
  }),
  [TILE_TYPES.WALL]: Object.freeze({
    id: TILE_TYPES.WALL,
    key: 'WALL',
    name: 'Solid Bedrock Wall',
    shortLabel: 'BEDROCK',
    defaultWalkable: false,
    defaultBlocksLight: true,
    isHazardProne: false,
    isSafeZone: false,
    isExtractionZone: false,
    isDynamic: false,
  }),
  [TILE_TYPES.UNSTABLE]: Object.freeze({
    id: TILE_TYPES.UNSTABLE,
    key: 'UNSTABLE',
    name: 'Unstable Tunnel Floor/Ceiling',
    shortLabel: 'UNSTABLE',
    defaultWalkable: true,
    defaultBlocksLight: false,
    isHazardProne: true,
    isSafeZone: false,
    isExtractionZone: false,
    isDynamic: true,
  }),
  [TILE_TYPES.WEAK_WALL]: Object.freeze({
    id: TILE_TYPES.WEAK_WALL,
    key: 'WEAK_WALL',
    name: 'Cracked Weak Wall',
    shortLabel: 'CRACKED',
    defaultWalkable: false,
    defaultBlocksLight: true,
    isHazardProne: true,
    isSafeZone: false,
    isExtractionZone: false,
    isDynamic: true,
  }),
  [TILE_TYPES.EXTRACTION]: Object.freeze({
    id: TILE_TYPES.EXTRACTION,
    key: 'EXTRACTION',
    name: 'Reinforced Extraction Elevator/Shaft',
    shortLabel: 'EXTRACT',
    defaultWalkable: true,
    defaultBlocksLight: false,
    isHazardProne: false,
    isSafeZone: true,
    isExtractionZone: true,
    isDynamic: false,
  }),
  [TILE_TYPES.GATE]: Object.freeze({
    id: TILE_TYPES.GATE,
    key: 'GATE',
    name: 'Shifting Bulkhead Gate',
    shortLabel: 'GATE',
    defaultWalkable: false,
    defaultBlocksLight: true,
    isHazardProne: false,
    isSafeZone: false,
    isExtractionZone: false,
    isDynamic: true,
  }),
  [TILE_TYPES.PILLAR]: Object.freeze({
    id: TILE_TYPES.PILLAR,
    key: 'PILLAR',
    name: 'Support Pillar',
    shortLabel: 'PILLAR',
    defaultWalkable: false,
    defaultBlocksLight: true,
    isHazardProne: true,
    isSafeZone: false,
    isExtractionZone: false,
    isDynamic: true,
  }),
});
const TILE_CHAR_MAP = Object.freeze({
  '.': TILE_TYPES.EMPTY,
  ' ': TILE_TYPES.EMPTY,
  '0': TILE_TYPES.EMPTY,
  '#': TILE_TYPES.WALL,
  '1': TILE_TYPES.WALL,
  '~': TILE_TYPES.UNSTABLE,
  'U': TILE_TYPES.UNSTABLE,
  '2': TILE_TYPES.UNSTABLE,
  '%': TILE_TYPES.WEAK_WALL,
  'C': TILE_TYPES.WEAK_WALL,
  '3': TILE_TYPES.WEAK_WALL,
  'E': TILE_TYPES.EXTRACTION,
  'S': TILE_TYPES.EXTRACTION,
  '4': TILE_TYPES.EXTRACTION,
  'G': TILE_TYPES.GATE,
  'D': TILE_TYPES.GATE,
  '5': TILE_TYPES.GATE,
  'P': TILE_TYPES.PILLAR,
  'T': TILE_TYPES.PILLAR,
  '6': TILE_TYPES.PILLAR,
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
function isValidTileId(tileId) {
  return Number.isInteger(tileId) && VALID_TILE_IDS.has(tileId);
}
function getTileDefinition(tileId) {
  return TILE_DEFS[tileId] || null;
}
function parseTileToken(token) {
  if (typeof token === 'number') {
    if (!isValidTileId(token)) {
      throw new RangeError(`Invalid numeric tile ID "${token}". Expected 0..6.`);
    }
    return token;
  }
  if (typeof token === 'string') {
    const mapped = TILE_CHAR_MAP[token];
    if (mapped === undefined) {
      throw new RangeError(`Unknown ASCII tile symbol "${token}".`);
    }
    return mapped;
  }
  throw new TypeError(`Unsupported tile token type "${typeof token}".`);
}

function createCellState(col, row, index, tileType, cellMeta = null) {
  const meta = cellMeta && typeof cellMeta === 'object' ? cellMeta : {};
  const gateOpen = tileType === TILE_TYPES.GATE ? Boolean(meta.gateOpen) : false;

  return {
    col,
    row,
    index,
    baseType: tileType,
    type: tileType,
    stress: clamp(typeof meta.stress === 'number' ? meta.stress : 0, 0, 1),
    crackTimer: Math.max(0, typeof meta.crackTimer === 'number' ? meta.crackTimer : 0),
    collapsed: Boolean(meta.collapsed),
    gateOpen,
    gateProgress: gateOpen ? 1 : 0,
    gateChannel: typeof meta.gateChannel === 'string' && meta.gateChannel ? meta.gateChannel : 'A',
    braced: tileType === TILE_TYPES.PILLAR ? Boolean(meta.braced) : false,
    pillarIntegrity: tileType === TILE_TYPES.PILLAR
      ? clamp(typeof meta.pillarIntegrity === 'number' ? meta.pillarIntegrity : 100, 0, 100)
      : 0,
    destroyed: tileType === TILE_TYPES.PILLAR ? Boolean(meta.destroyed) : false,
    telegraphIntensity: 0,
  };
}

/**
 * Single-screen 30x20 subterranean tile grid (32x32 px per tile = 960x640)
 * holding both static topology and per-cell hazard/gate/pillar runtime state.
 */
class TileMap {
  constructor(initialTiles, cellOverrides = null) {
    this.cols = GRID_COLS;
    this.rows = GRID_ROWS;
    this.tileSize = TILE_SIZE;
    this.pixelWidth = GRID_PIXEL_WIDTH;
    this.pixelHeight = GRID_PIXEL_HEIGHT;

    const total = this.cols * this.rows;
    if (!initialTiles || initialTiles.length !== total) {
      throw new RangeError(
        `TileMap requires exactly ${total} cells (${this.cols}x${this.rows}), got ${initialTiles ? initialTiles.length : 0}.`
      );
    }

    this._initialTiles = new Uint8Array(total);
    if (cellOverrides instanceof Map || Array.isArray(cellOverrides)) {
      this._cellOverrides = new Map(cellOverrides);
    } else if (cellOverrides && typeof cellOverrides === 'object') {
      this._cellOverrides = new Map(Object.entries(cellOverrides));
    } else {
      this._cellOverrides = new Map();
    }
    this.tiles = new Uint8Array(total);
    this.cells = new Array(total);

    for (let i = 0; i < total; i++) {
      const tileId = initialTiles[i];
      if (!isValidTileId(tileId)) {
        throw new RangeError(`Invalid tile ID "${tileId}" at flat index ${i}.`);
      }
      this._initialTiles[i] = tileId;
    }

    this.reset();
  }

  static createBlank(fillType = TILE_TYPES.EMPTY, borderWall = true) {
    if (!isValidTileId(fillType)) {
      throw new RangeError(`Invalid fill tile ID "${fillType}".`);
    }
    const data = new Uint8Array(GRID_COLS * GRID_ROWS);
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        const isBorder =
          borderWall &&
          (col === 0 || col === GRID_COLS - 1 || row === 0 || row === GRID_ROWS - 1);
        data[row * GRID_COLS + col] = isBorder ? TILE_TYPES.WALL : fillType;
      }
    }
    return new TileMap(data);
  }

  static fromLayout(layout, cellOverrides = null) {
    const total = GRID_COLS * GRID_ROWS;
    const flat = new Uint8Array(total);

    if (
      (Array.isArray(layout) || layout instanceof Uint8Array) &&
      layout.length === total &&
      typeof layout[0] === 'number'
    ) {
      for (let i = 0; i < total; i++) {
        flat[i] = parseTileToken(layout[i]);
      }
      return new TileMap(flat, cellOverrides);
    }

    if (!Array.isArray(layout) || layout.length !== GRID_ROWS) {
      throw new RangeError(
        `Layout must have exactly ${GRID_ROWS} rows (or ${total} flat entries).`
      );
    }

    for (let row = 0; row < GRID_ROWS; row++) {
      const rowData = layout[row];
      if (typeof rowData === 'string') {
        if (rowData.length !== GRID_COLS) {
          throw new RangeError(
            `Layout row ${row} must be ${GRID_COLS} characters wide, got ${rowData.length}.`
          );
        }
        for (let col = 0; col < GRID_COLS; col++) {
          flat[row * GRID_COLS + col] = parseTileToken(rowData[col]);
        }
      } else if (Array.isArray(rowData) || rowData instanceof Uint8Array) {
        if (rowData.length !== GRID_COLS) {
          throw new RangeError(
            `Layout row ${row} must have ${GRID_COLS} columns, got ${rowData.length}.`
          );
        }
        for (let col = 0; col < GRID_COLS; col++) {
          flat[row * GRID_COLS + col] = parseTileToken(rowData[col]);
        }
      } else {
        throw new TypeError(`Unsupported row type at row ${row}.`);
      }
    }

    return new TileMap(flat, cellOverrides);
  }

  reset() {
    const total = this.cols * this.rows;
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        const index = row * this.cols + col;
        const tileId = this._initialTiles[index];
        this.tiles[index] = tileId;
        const override = this._cellOverrides.get(index) || this._cellOverrides.get(`${col},${row}`) || null;
        this.cells[index] = createCellState(col, row, index, tileId, override);
      }
    }
    return this;
  }

  clone() {
    const copy = new TileMap(this._initialTiles, this._cellOverrides);
    for (let i = 0; i < this.cells.length; i++) {
      copy.tiles[i] = this.tiles[i];
      copy.cells[i] = { ...this.cells[i] };
    }
    return copy;
  }

  inBounds(col, row) {
    return (
      Number.isInteger(col) &&
      Number.isInteger(row) &&
      col >= 0 &&
      col < this.cols &&
      row >= 0 &&
      row < this.rows
    );
  }

  toIndex(col, row) {
    return row * this.cols + col;
  }

  worldToTile(px, py) {
    const col = Math.floor(px / this.tileSize);
    const row = Math.floor(py / this.tileSize);
    return {
      col,
      row,
      inBounds: this.inBounds(col, row),
    };
  }

  tileToWorldCenter(col, row) {
    return {
      x: col * this.tileSize + this.tileSize * 0.5,
      y: row * this.tileSize + this.tileSize * 0.5,
    };
  }

  tileToWorldRect(col, row) {
    return {
      x: col * this.tileSize,
      y: row * this.tileSize,
      width: this.tileSize,
      height: this.tileSize,
    };
  }

  getTile(col, row) {
    if (!this.inBounds(col, row)) {
      return TILE_TYPES.WALL;
    }
    return this.tiles[this.toIndex(col, row)];
  }

  getCell(col, row) {
    if (!this.inBounds(col, row)) {
      return null;
    }
    return this.cells[this.toIndex(col, row)];
  }

  setTile(col, row, tileType, cellMeta = null) {
    if (!this.inBounds(col, row)) {
      throw new RangeError(`Tile coordinates (${col}, ${row}) are out of bounds.`);
    }
    if (!isValidTileId(tileType)) {
      throw new RangeError(`Invalid tile ID "${tileType}".`);
    }
    const index = this.toIndex(col, row);
    this.tiles[index] = tileType;
    this.cells[index] = createCellState(col, row, index, tileType, cellMeta);
    return this.cells[index];
  }

  isSolid(col, row) {
    const cell = this.getCell(col, row);
    if (!cell) {
      return true;
    }

    switch (cell.type) {
      case TILE_TYPES.EMPTY:
      case TILE_TYPES.EXTRACTION:
        return false;
      case TILE_TYPES.WALL:
        return true;
      case TILE_TYPES.UNSTABLE:
        return cell.collapsed;
      case TILE_TYPES.WEAK_WALL:
        return !cell.collapsed;
      case TILE_TYPES.GATE:
        return !cell.gateOpen;
      case TILE_TYPES.PILLAR:
        return !cell.destroyed;
      default:
        return true;
    }
  }

  isWalkable(col, row) {
    return !this.isSolid(col, row);
  }

  blocksLight(col, row) {
    const cell = this.getCell(col, row);
    if (!cell) {
      return true;
    }

    switch (cell.type) {
      case TILE_TYPES.EMPTY:
      case TILE_TYPES.EXTRACTION:
        return false;
      case TILE_TYPES.WALL:
        return true;
      case TILE_TYPES.UNSTABLE:
        return cell.collapsed;
      case TILE_TYPES.WEAK_WALL:
        return !cell.collapsed;
      case TILE_TYPES.GATE:
        return !cell.gateOpen;
      case TILE_TYPES.PILLAR:
        return !cell.destroyed;
      default:
        return true;
    }
  }

  isSafeZone(col, row) {
    const cell = this.getCell(col, row);
    return Boolean(cell && cell.type === TILE_TYPES.EXTRACTION);
  }

  isExtractionZone(col, row) {
    const cell = this.getCell(col, row);
    return Boolean(cell && cell.type === TILE_TYPES.EXTRACTION);
  }

  addStress(col, row, delta) {
    const cell = this.getCell(col, row);
    if (!cell || !Number.isFinite(delta) || delta <= 0) {
      return { stress: cell ? cell.stress : 0, triggeredCollapse: false };
    }

    if (cell.type === TILE_TYPES.UNSTABLE && !cell.collapsed) {
      cell.stress = clamp(cell.stress + delta, 0, 1);
      if (cell.stress >= 1) {
        cell.collapsed = true;
        return { stress: 1, triggeredCollapse: true };
      }
      return { stress: cell.stress, triggeredCollapse: false };
    }

    if (cell.type === TILE_TYPES.WEAK_WALL && !cell.collapsed) {
      cell.stress = clamp(cell.stress + delta, 0, 1);
      if (cell.stress >= 1) {
        cell.collapsed = true;
        return { stress: 1, triggeredCollapse: true };
      }
      return { stress: cell.stress, triggeredCollapse: false };
    }

    return { stress: cell.stress, triggeredCollapse: false };
  }

  collapseUnstable(col, row) {
    const cell = this.getCell(col, row);
    if (!cell || cell.type !== TILE_TYPES.UNSTABLE || cell.collapsed) {
      return false;
    }
    cell.stress = 1;
    cell.collapsed = true;
    return true;
  }

  shatterWeakWall(col, row) {
    const cell = this.getCell(col, row);
    if (!cell || cell.type !== TILE_TYPES.WEAK_WALL || cell.collapsed) {
      return false;
    }
    cell.stress = 1;
    cell.collapsed = true;
    return true;
  }

  setGateOpen(col, row, isOpen, immediate = true) {
    const cell = this.getCell(col, row);
    if (!cell || cell.type !== TILE_TYPES.GATE) {
      return false;
    }
    cell.gateOpen = Boolean(isOpen);
    if (immediate) {
      cell.gateProgress = cell.gateOpen ? 1 : 0;
    }
    return true;
  }

  toggleGate(col, row) {
    const cell = this.getCell(col, row);
    if (!cell || cell.type !== TILE_TYPES.GATE) {
      return null;
    }
    this.setGateOpen(col, row, !cell.gateOpen);
    return cell.gateOpen;
  }

  toggleGateChannel(channel = 'A') {
    const toggled = [];
    for (const cell of this.cells) {
      if (cell.type === TILE_TYPES.GATE && cell.gateChannel === channel) {
        cell.gateOpen = !cell.gateOpen;
        cell.gateProgress = cell.gateOpen ? 1 : 0;
        toggled.push(cell);
      }
    }
    return toggled;
  }

  bracePillar(col, row) {
    const cell = this.getCell(col, row);
    if (!cell || cell.type !== TILE_TYPES.PILLAR || cell.destroyed) {
      return false;
    }
    cell.braced = true;
    cell.pillarIntegrity = 100;
    return true;
  }

  damagePillar(col, row, amount) {
    const cell = this.getCell(col, row);
    if (!cell || cell.type !== TILE_TYPES.PILLAR || cell.destroyed || !Number.isFinite(amount) || amount <= 0) {
      return { intact: Boolean(cell && !cell.destroyed), destroyedNow: false };
    }
    const resistance = cell.braced ? 0.5 : 1;
    cell.pillarIntegrity = clamp(cell.pillarIntegrity - amount * resistance, 0, 100);
    if (cell.pillarIntegrity <= 0) {
      cell.destroyed = true;
      cell.braced = false;
      return { intact: false, destroyedNow: true };
    }
    return { intact: true, destroyedNow: false };
  }

  isProtectedByPillar(col, row, radius = 2) {
    for (let r = row - radius; r <= row + radius; r++) {
      for (let c = col - radius; c <= col + radius; c++) {
        const neighbor = this.getCell(c, r);
        if (neighbor && neighbor.type === TILE_TYPES.PILLAR && !neighbor.destroyed) {
          if (neighbor.braced || Math.abs(c - col) + Math.abs(r - row) <= 1) {
            return true;
          }
        }
      }
    }
    return false;
  }

  findTilesByType(tileType) {
    const matches = [];
    for (const cell of this.cells) {
      if (cell.type === tileType) {
        matches.push(cell);
      }
    }
    return matches;
  }

  forEachCell(callback) {
    for (const cell of this.cells) {
      callback(cell);
    }
  }
}

    return { GRID_COLS, GRID_ROWS, TILE_SIZE, GRID_PIXEL_WIDTH, GRID_PIXEL_HEIGHT, TILE_TYPES, VALID_TILE_IDS, TILE_DEFS, TILE_CHAR_MAP, isValidTileId, getTileDefinition, parseTileToken, TileMap };
  })();

  // === js/engine/state.js ===
  const __mod_state = (function () {
const MIN_LEVEL_INDEX = 1;
const MAX_LEVEL_INDEX = 12;
const BRIEFING_AUTO_DURATION = 2.0;
const GAME_STATES = Object.freeze({
  TITLE: 'TITLE',
  LEVEL_BRIEFING: 'LEVEL_BRIEFING',
  PLAYING: 'PLAYING',
  STAGE_SHIFT_WARNING: 'STAGE_SHIFT_WARNING',
  LEVEL_COMPLETE: 'LEVEL_COMPLETE',
  GAME_OVER: 'GAME_OVER',
  VICTORY: 'VICTORY',
});
const FAILURE_REASONS = Object.freeze({
  COLLAPSED: 'collapsed',
  SUFFOCATED: 'suffocated',
});
const ALLOWED_TRANSITIONS = Object.freeze({
  [GAME_STATES.TITLE]: Object.freeze([
    GAME_STATES.LEVEL_BRIEFING,
    GAME_STATES.PLAYING,
  ]),
  [GAME_STATES.LEVEL_BRIEFING]: Object.freeze([
    GAME_STATES.PLAYING,
    GAME_STATES.TITLE,
  ]),
  [GAME_STATES.PLAYING]: Object.freeze([
    GAME_STATES.STAGE_SHIFT_WARNING,
    GAME_STATES.LEVEL_COMPLETE,
    GAME_STATES.GAME_OVER,
    GAME_STATES.LEVEL_BRIEFING,
    GAME_STATES.PLAYING,
    GAME_STATES.TITLE,
  ]),
  [GAME_STATES.STAGE_SHIFT_WARNING]: Object.freeze([
    GAME_STATES.PLAYING,
    GAME_STATES.LEVEL_COMPLETE,
    GAME_STATES.GAME_OVER,
    GAME_STATES.LEVEL_BRIEFING,
    GAME_STATES.TITLE,
  ]),
  [GAME_STATES.LEVEL_COMPLETE]: Object.freeze([
    GAME_STATES.LEVEL_BRIEFING,
    GAME_STATES.PLAYING,
    GAME_STATES.VICTORY,
    GAME_STATES.TITLE,
  ]),
  [GAME_STATES.GAME_OVER]: Object.freeze([
    GAME_STATES.LEVEL_BRIEFING,
    GAME_STATES.PLAYING,
    GAME_STATES.TITLE,
  ]),
  [GAME_STATES.VICTORY]: Object.freeze([
    GAME_STATES.TITLE,
    GAME_STATES.LEVEL_BRIEFING,
  ]),
});

const DEFAULT_LEVEL_DEFAULTS = Object.freeze({
  totalWorkers: 2,
  timeLimit: 75,
  structuralIntegrity: 100,
  name: 'Shaft Sector',
  sectorCode: 'S-01',
  difficultyLabel: 'HARD',
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function assertValidLevelIndex(levelIndex, maxLevel = MAX_LEVEL_INDEX) {
  if (!Number.isInteger(levelIndex) || levelIndex < MIN_LEVEL_INDEX || levelIndex > maxLevel) {
    throw new RangeError(
      `Invalid level index "${levelIndex}". Expected integer in [${MIN_LEVEL_INDEX}..${maxLevel}].`
    );
  }
}

function normalizeLevelConfig(levelIndex, config = null) {
  const src = config && typeof config === 'object' ? config : {};
  const totalWorkers = Number.isInteger(src.totalWorkers) && src.totalWorkers > 0
    ? src.totalWorkers
    : Array.isArray(src.workers) && src.workers.length > 0
      ? src.workers.length
      : DEFAULT_LEVEL_DEFAULTS.totalWorkers;

  const timeLimit = typeof src.timeLimit === 'number' && src.timeLimit > 0
    ? src.timeLimit
    : typeof src.oxygenTime === 'number' && src.oxygenTime > 0
      ? src.oxygenTime
      : Math.max(45, 85 - (levelIndex - 1) * 2);

  const structuralIntegrity = typeof src.structuralIntegrity === 'number' && src.structuralIntegrity > 0
    ? clamp(src.structuralIntegrity, 1, 100)
    : DEFAULT_LEVEL_DEFAULTS.structuralIntegrity;

  const code = typeof src.sectorCode === 'string' && src.sectorCode.trim()
    ? src.sectorCode.trim()
    : `S-${String(levelIndex).padStart(2, '0')}`;

  const name = typeof src.name === 'string' && src.name.trim()
    ? src.name.trim()
    : `${DEFAULT_LEVEL_DEFAULTS.name} ${String(levelIndex).padStart(2, '0')}`;

  const difficultyLabel = typeof src.difficultyLabel === 'string' && src.difficultyLabel.trim()
    ? src.difficultyLabel.trim()
    : DEFAULT_LEVEL_DEFAULTS.difficultyLabel;

  const briefingNote = typeof src.briefingNote === 'string' ? src.briefingNote.trim() : '';

  return {
    id: levelIndex,
    name,
    sectorCode: code,
    difficultyLabel,
    briefingNote,
    totalWorkers,
    timeLimit,
    structuralIntegrity,
  };
}

/**
 * Centralized finite state machine and reactive HUD/gameplay store for Mine Rescue.
 */
class GameStateMachine {
  constructor({
    initialLevel = MIN_LEVEL_INDEX,
    totalLevels = MAX_LEVEL_INDEX,
    initialMode = GAME_STATES.TITLE,
  } = {}) {
    if (!Number.isInteger(totalLevels) || totalLevels < MIN_LEVEL_INDEX || totalLevels > MAX_LEVEL_INDEX) {
      throw new RangeError(`totalLevels must be an integer in [${MIN_LEVEL_INDEX}..${MAX_LEVEL_INDEX}].`);
    }
    assertValidLevelIndex(initialLevel, totalLevels);

    if (!Object.values(GAME_STATES).includes(initialMode)) {
      throw new Error(`Invalid initial FSM state "${initialMode}".`);
    }

    this._listeners = new Set();
    this._totalLevels = totalLevels;

    const initialConfig = normalizeLevelConfig(initialLevel);

    this._state = {
      mode: initialMode,
      previousMode: null,
      paused: false,
      currentLevelIndex: initialLevel,
      totalLevels,
      highestUnlockedLevel: initialLevel,
      score: 0,
      bestScore: 0,
      levelEntryScore: 0,
      rescuedCount: 0,
      carryingCount: 0,
      totalWorkers: initialConfig.totalWorkers,
      remainingTime: initialConfig.timeLimit,
      maxTime: initialConfig.timeLimit,
      structuralIntegrity: initialConfig.structuralIntegrity,
      maxIntegrity: 100,
      sonarCooldown: 0,
      sonarMaxCooldown: 2.2,
      failureReason: null,
      failureDetail: '',
      stateElapsed: 0,
      levelElapsed: 0,
      levelMeta: {
        id: initialConfig.id,
        name: initialConfig.name,
        sectorCode: initialConfig.sectorCode,
        difficultyLabel: initialConfig.difficultyLabel,
        briefingNote: initialConfig.briefingNote,
      },
      stageShift: {
        active: initialMode === GAME_STATES.STAGE_SHIFT_WARNING,
        countdown: 0,
        duration: 0,
        shiftCount: 0,
        description: '',
      },
      lastLevelBreakdown: null,
      lastLevelConfig: initialConfig,
    };
  }

  subscribe(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError('State subscriber must be a function.');
    }
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  _emit(eventType, payload = {}) {
    if (this._listeners.size === 0) {
      return;
    }
    const snapshot = this.getSnapshot();
    for (const listener of this._listeners) {
      listener({ type: eventType, ...payload }, snapshot);
    }
  }

  get mode() {
    return this._state.mode;
  }

  get paused() {
    return this._state.paused;
  }

  get currentLevelIndex() {
    return this._state.currentLevelIndex;
  }

  get totalLevels() {
    return this._state.totalLevels;
  }

  isGameplayState() {
    return (
      this._state.mode === GAME_STATES.PLAYING ||
      this._state.mode === GAME_STATES.STAGE_SHIFT_WARNING
    );
  }

  isRunningGameplay() {
    return this.isGameplayState() && !this._state.paused;
  }

  isAllWorkersRescued() {
    return this._state.totalWorkers > 0 && this._state.rescuedCount >= this._state.totalWorkers;
  }

  canTransition(nextState) {
    if (!Object.values(GAME_STATES).includes(nextState)) {
      return false;
    }
    const allowed = ALLOWED_TRANSITIONS[this._state.mode];
    return Boolean(allowed && allowed.includes(nextState));
  }

  transition(nextState, meta = {}) {
    if (!this.canTransition(nextState)) {
      throw new Error(
        `Illegal FSM transition: "${this._state.mode}" -> "${nextState}".`
      );
    }

    const previousMode = this._state.mode;
    this._state.previousMode = previousMode;
    this._state.mode = nextState;
    this._state.stateElapsed = 0;

    if (nextState !== GAME_STATES.PLAYING && nextState !== GAME_STATES.STAGE_SHIFT_WARNING) {
      this._state.paused = false;
    }

    if (nextState !== GAME_STATES.STAGE_SHIFT_WARNING) {
      this._state.stageShift.active = false;
      this._state.stageShift.countdown = 0;
    }

    this._emit('transition', { from: previousMode, to: nextState, meta });
    return nextState;
  }

  _applyLevelConfiguration(levelIndex, levelConfig = null) {
    assertValidLevelIndex(levelIndex, this._state.totalLevels);
    const normalized = normalizeLevelConfig(levelIndex, levelConfig);

    this._state.currentLevelIndex = levelIndex;
    this._state.highestUnlockedLevel = Math.max(this._state.highestUnlockedLevel, levelIndex);
    this._state.rescuedCount = 0;
    this._state.carryingCount = 0;
    this._state.totalWorkers = normalized.totalWorkers;
    this._state.remainingTime = normalized.timeLimit;
    this._state.maxTime = normalized.timeLimit;
    this._state.structuralIntegrity = normalized.structuralIntegrity;
    this._state.maxIntegrity = 100;
    this._state.sonarCooldown = 0;
    this._state.failureReason = null;
    this._state.failureDetail = '';
    this._state.levelElapsed = 0;
    this._state.paused = false;
    this._state.lastLevelBreakdown = null;
    this._state.levelMeta = {
      id: normalized.id,
      name: normalized.name,
      sectorCode: normalized.sectorCode,
      difficultyLabel: normalized.difficultyLabel,
      briefingNote: normalized.briefingNote,
    };
    this._state.lastLevelConfig = normalized;
    this._state.stageShift = {
      active: false,
      countdown: 0,
      duration: 0,
      shiftCount: 0,
      description: '',
    };
  }

  startNewGame(startLevel = MIN_LEVEL_INDEX, levelConfig = null) {
    assertValidLevelIndex(startLevel, this._state.totalLevels);
    this._state.score = 0;
    this._state.levelEntryScore = 0;
    this._applyLevelConfiguration(startLevel, levelConfig);
    if (this._state.mode !== GAME_STATES.TITLE) {
      this.transition(GAME_STATES.TITLE);
    }
    this.transition(GAME_STATES.LEVEL_BRIEFING, { levelIndex: startLevel });
    this._emit('hud_change', { reason: 'new_game' });
  }

  prepareLevel(levelIndex, levelConfig = null, { enterBriefing = true } = {}) {
    assertValidLevelIndex(levelIndex, this._state.totalLevels);
    this._state.levelEntryScore = this._state.score;
    this._applyLevelConfiguration(levelIndex, levelConfig);
    if (enterBriefing && this._state.mode !== GAME_STATES.LEVEL_BRIEFING) {
      this.transition(GAME_STATES.LEVEL_BRIEFING, { levelIndex });
    }
    this._emit('hud_change', { reason: 'prepare_level' });
  }

  startPlay() {
    if (this._state.mode !== GAME_STATES.LEVEL_BRIEFING && this._state.mode !== GAME_STATES.TITLE) {
      throw new Error(`Cannot start play from state "${this._state.mode}".`);
    }
    this._state.paused = false;
    this._state.levelEntryScore = this._state.score;
    this.transition(GAME_STATES.PLAYING, { levelIndex: this._state.currentLevelIndex });
    this._emit('hud_change', { reason: 'start_play' });
  }

  setPaused(paused) {
    const nextPaused = Boolean(paused);
    if (!this.isGameplayState()) {
      return false;
    }
    if (this._state.paused === nextPaused) {
      return this._state.paused;
    }
    this._state.paused = nextPaused;
    this._emit('pause', { paused: nextPaused });
    return nextPaused;
  }

  togglePause() {
    return this.setPaused(!this._state.paused);
  }

  triggerStageShiftWarning({
    duration = 2.5,
    description = 'SEISMIC FAULT SHIFT IMMINENT',
  } = {}) {
    if (this._state.mode !== GAME_STATES.PLAYING) {
      return false;
    }
    const safeDuration = Math.max(0.5, duration);
    this._state.stageShift = {
      active: true,
      countdown: safeDuration,
      duration: safeDuration,
      shiftCount: this._state.stageShift.shiftCount + 1,
      description,
    };
    this.transition(GAME_STATES.STAGE_SHIFT_WARNING, {
      duration: safeDuration,
      shiftCount: this._state.stageShift.shiftCount,
      description,
    });
    this._emit('shift_warning', { ...this._state.stageShift });
    return true;
  }

  resolveStageShift() {
    if (this._state.mode !== GAME_STATES.STAGE_SHIFT_WARNING) {
      return false;
    }
    this._state.stageShift.active = false;
    this._state.stageShift.countdown = 0;
    this.transition(GAME_STATES.PLAYING, {
      shiftCount: this._state.stageShift.shiftCount,
      resolved: true,
    });
    this._emit('hud_change', { reason: 'shift_resolved' });
    return true;
  }

  recordWorkerPickup(count = 1) {
    if (!this.isGameplayState() || count <= 0) {
      return 0;
    }
    const remainingUnclaimed = Math.max(
      0,
      this._state.totalWorkers - this._state.rescuedCount - this._state.carryingCount
    );
    const added = Math.min(count, remainingUnclaimed);
    if (added > 0) {
      this._state.carryingCount += added;
      this._emit('rescue_pickup', { added, carryingCount: this._state.carryingCount });
    }
    return added;
  }

  recordWorkerRescued(count = 1) {
    if (!this.isGameplayState() || count <= 0) {
      return 0;
    }
    const remainingToRescue = Math.max(0, this._state.totalWorkers - this._state.rescuedCount);
    const rescued = Math.min(count, remainingToRescue);
    if (rescued <= 0) {
      return 0;
    }

    this._state.rescuedCount += rescued;
    this._state.carryingCount = Math.max(0, this._state.carryingCount - rescued);

    const pointsPerWorker = 250 + this._state.currentLevelIndex * 50;
    const earned = rescued * pointsPerWorker;
    this.addScore(earned);

    this._emit('rescue', {
      rescued,
      rescuedCount: this._state.rescuedCount,
      totalWorkers: this._state.totalWorkers,
      earned,
    });
    return rescued;
  }

  addScore(points) {
    if (!Number.isFinite(points) || points === 0) {
      return this._state.score;
    }
    this._state.score = Math.max(0, Math.round(this._state.score + points));
    this._state.bestScore = Math.max(this._state.bestScore, this._state.score);
    this._emit('score', { score: this._state.score, bestScore: this._state.bestScore });
    return this._state.score;
  }

  applyStructuralDamage(amount, detail = 'Tunnel structure compromised') {
    if (!this.isGameplayState() || !Number.isFinite(amount) || amount <= 0) {
      return this._state.structuralIntegrity;
    }
    const nextIntegrity = clamp(this._state.structuralIntegrity - amount, 0, this._state.maxIntegrity);
    this._state.structuralIntegrity = nextIntegrity;
    this._emit('damage', {
      amount,
      structuralIntegrity: nextIntegrity,
      detail,
    });

    if (nextIntegrity <= 0) {
      this.triggerGameOver(FAILURE_REASONS.COLLAPSED, detail);
    }
    return nextIntegrity;
  }

  repairIntegrity(amount) {
    if (!Number.isFinite(amount) || amount <= 0) {
      return this._state.structuralIntegrity;
    }
    this._state.structuralIntegrity = clamp(
      this._state.structuralIntegrity + amount,
      0,
      this._state.maxIntegrity
    );
    this._emit('hud_change', { reason: 'repair_integrity' });
    return this._state.structuralIntegrity;
  }

  addOxygenTime(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) {
      return this._state.remainingTime;
    }
    this._state.remainingTime = clamp(
      this._state.remainingTime + seconds,
      0,
      this._state.maxTime + 30
    );
    this._emit('hud_change', { reason: 'oxygen_added', seconds });
    return this._state.remainingTime;
  }

  triggerSonar(cooldown = this._state.sonarMaxCooldown) {
    if (!this.isGameplayState() || this._state.sonarCooldown > 0) {
      return false;
    }
    this._state.sonarMaxCooldown = Math.max(0.25, cooldown);
    this._state.sonarCooldown = this._state.sonarMaxCooldown;
    this._emit('hud_change', { reason: 'sonar' });
    return true;
  }

  completeLevel() {
    if (!this.isGameplayState()) {
      throw new Error(`Cannot complete level from state "${this._state.mode}".`);
    }

    const levelClearBonus = 500 * this._state.currentLevelIndex;
    const timeBonus = Math.round(this._state.remainingTime * 15);
    const integrityBonus = Math.round(this._state.structuralIntegrity * 10);
    const totalBonus = levelClearBonus + timeBonus + integrityBonus;

    this.addScore(totalBonus);

    this._state.lastLevelBreakdown = {
      levelIndex: this._state.currentLevelIndex,
      levelClearBonus,
      timeBonus,
      integrityBonus,
      totalBonus,
      remainingTime: this._state.remainingTime,
      structuralIntegrity: this._state.structuralIntegrity,
      rescuedCount: this._state.rescuedCount,
      totalWorkers: this._state.totalWorkers,
      levelElapsed: this._state.levelElapsed,
    };

    if (this._state.currentLevelIndex < this._state.totalLevels) {
      this._state.highestUnlockedLevel = Math.max(
        this._state.highestUnlockedLevel,
        this._state.currentLevelIndex + 1
      );
    }

    this.transition(GAME_STATES.LEVEL_COMPLETE, this._state.lastLevelBreakdown);
    this._emit('hud_change', { reason: 'level_complete' });
    return this._state.lastLevelBreakdown;
  }

  advanceToNextLevel(nextLevelConfig = null) {
    if (this._state.mode !== GAME_STATES.LEVEL_COMPLETE) {
      throw new Error(`Cannot advance level from state "${this._state.mode}".`);
    }

    if (this._state.currentLevelIndex >= this._state.totalLevels) {
      this.transition(GAME_STATES.VICTORY, {
        finalScore: this._state.score,
        bestScore: this._state.bestScore,
      });
      this._emit('hud_change', { reason: 'victory' });
      return GAME_STATES.VICTORY;
    }

    const nextIndex = this._state.currentLevelIndex + 1;
    this._state.levelEntryScore = this._state.score;
    this._applyLevelConfiguration(nextIndex, nextLevelConfig);
    this.transition(GAME_STATES.LEVEL_BRIEFING, { levelIndex: nextIndex });
    this._emit('hud_change', { reason: 'next_level' });
    return GAME_STATES.LEVEL_BRIEFING;
  }

  triggerGameOver(reason = FAILURE_REASONS.COLLAPSED, detail = '') {
    if (!this.isGameplayState()) {
      return false;
    }
    const validReason = Object.values(FAILURE_REASONS).includes(reason)
      ? reason
      : FAILURE_REASONS.COLLAPSED;

    const defaultDetail =
      validReason === FAILURE_REASONS.SUFFOCATED
        ? 'Oxygen reserve depleted before extraction'
        : 'Crushed in subterranean collapse';

    this._state.failureReason = validReason;
    this._state.failureDetail = detail || defaultDetail;
    this.transition(GAME_STATES.GAME_OVER, {
      reason: validReason,
      detail: this._state.failureDetail,
      levelIndex: this._state.currentLevelIndex,
    });
    this._emit('game_over', {
      reason: validReason,
      detail: this._state.failureDetail,
    });
    return true;
  }

  retryLevel(levelConfig = null, { skipBriefing = false } = {}) {
    const levelToRetry = this._state.currentLevelIndex;
    const config = levelConfig || this._state.lastLevelConfig;
    this._state.score = this._state.levelEntryScore;
    this._applyLevelConfiguration(levelToRetry, config);

    const targetMode = skipBriefing ? GAME_STATES.PLAYING : GAME_STATES.LEVEL_BRIEFING;
    if (this._state.mode === GAME_STATES.TITLE) {
      this.transition(GAME_STATES.LEVEL_BRIEFING, { levelIndex: levelToRetry, retry: true });
      if (skipBriefing) {
        this.transition(GAME_STATES.PLAYING, { levelIndex: levelToRetry, retry: true });
      }
    } else if (this._state.mode === GAME_STATES.LEVEL_BRIEFING && targetMode === GAME_STATES.LEVEL_BRIEFING) {
      this._state.stateElapsed = 0;
    } else {
      this.transition(targetMode, { levelIndex: levelToRetry, retry: true });
    }
    this._emit('reset', { levelIndex: levelToRetry, skipBriefing });
  }

  returnToTitle() {
    this._state.paused = false;
    this._state.failureReason = null;
    this._state.failureDetail = '';
    if (this._state.mode !== GAME_STATES.TITLE) {
      this.transition(GAME_STATES.TITLE);
    }
    this._emit('hud_change', { reason: 'return_to_title' });
  }

  tick(dt) {
    if (!Number.isFinite(dt) || dt < 0) {
      return { shiftReady: false, expired: false, totalCollapse: false, countdownTick: null };
    }

    if (!this._state.paused) {
      this._state.stateElapsed += dt;
    }

    if (!this.isRunningGameplay()) {
      return { shiftReady: false, expired: false, totalCollapse: false, countdownTick: null };
    }

    const prevWholeSecond = Math.ceil(this._state.remainingTime);

    this._state.levelElapsed += dt;
    this._state.remainingTime = Math.max(0, this._state.remainingTime - dt);
    this._state.sonarCooldown = Math.max(0, this._state.sonarCooldown - dt);

    const nextWholeSecond = Math.ceil(this._state.remainingTime);
    let countdownTick = null;
    if (nextWholeSecond < prevWholeSecond && nextWholeSecond > 0 && nextWholeSecond <= 15) {
      countdownTick = nextWholeSecond;
      this._emit('countdown_tick', {
        remainingSeconds: nextWholeSecond,
        critical: nextWholeSecond <= 10,
      });
    }

    let shiftReady = false;
    if (this._state.mode === GAME_STATES.STAGE_SHIFT_WARNING) {
      this._state.stageShift.countdown = Math.max(0, this._state.stageShift.countdown - dt);
      shiftReady = this._state.stageShift.countdown <= 0;
    }

    if (this._state.structuralIntegrity <= 0) {
      this.triggerGameOver(FAILURE_REASONS.COLLAPSED, 'Structural integrity dropped to 0%');
      return { shiftReady: false, expired: true, totalCollapse: true, countdownTick };
    }

    if (this._state.remainingTime <= 0) {
      this._state.structuralIntegrity = 0;
      this.triggerGameOver(FAILURE_REASONS.SUFFOCATED, 'Oxygen countdown expired — total mine collapse');
      return { shiftReady: false, expired: true, totalCollapse: true, countdownTick: 0 };
    }

    return { shiftReady, expired: false, totalCollapse: false, countdownTick };
  }

  getHudState() {
    const s = this._state;
    const timeRatio = s.maxTime > 0 ? clamp(s.remainingTime / s.maxTime, 0, 1) : 0;
    const integrityRatio = s.maxIntegrity > 0 ? clamp(s.structuralIntegrity / s.maxIntegrity, 0, 1) : 0;
    const rescueRatio = s.totalWorkers > 0 ? clamp(s.rescuedCount / s.totalWorkers, 0, 1) : 0;

    return {
      mode: s.mode,
      paused: s.paused,
      currentLevelIndex: s.currentLevelIndex,
      totalLevels: s.totalLevels,
      levelName: s.levelMeta.name,
      sectorCode: s.levelMeta.sectorCode,
      difficultyLabel: s.levelMeta.difficultyLabel,
      briefingNote: s.levelMeta.briefingNote || '',
      score: s.score,
      bestScore: s.bestScore,
      rescuedCount: s.rescuedCount,
      carryingCount: s.carryingCount,
      totalWorkers: s.totalWorkers,
      rescueRatio,
      remainingTime: s.remainingTime,
      maxTime: s.maxTime,
      timeRatio,
      structuralIntegrity: s.structuralIntegrity,
      maxIntegrity: s.maxIntegrity,
      integrityRatio,
      sonarCooldown: s.sonarCooldown,
      sonarMaxCooldown: s.sonarMaxCooldown,
      sonarReady: s.sonarCooldown <= 0,
      failureReason: s.failureReason,
      failureDetail: s.failureDetail,
      stateElapsed: s.stateElapsed,
      briefingDuration: BRIEFING_AUTO_DURATION,
      briefingRemaining: Math.max(0, BRIEFING_AUTO_DURATION - s.stateElapsed),
      levelElapsed: s.levelElapsed,
      stageShift: { ...s.stageShift },
      alerts: {
        lowOxygen: timeRatio <= 0.35 && timeRatio > 0.15,
        criticalOxygen: timeRatio <= 0.15 || s.remainingTime <= 10,
        lowIntegrity: integrityRatio <= 0.45 && integrityRatio > 0.2,
        criticalIntegrity: integrityRatio <= 0.2,
        allRescued: this.isAllWorkersRescued(),
      },
      lastLevelBreakdown: s.lastLevelBreakdown ? { ...s.lastLevelBreakdown } : null,
    };
  }

  getSnapshot() {
    return {
      ...this._state,
      levelMeta: { ...this._state.levelMeta },
      stageShift: { ...this._state.stageShift },
      lastLevelBreakdown: this._state.lastLevelBreakdown
        ? { ...this._state.lastLevelBreakdown }
        : null,
      lastLevelConfig: { ...this._state.lastLevelConfig },
    };
  }
}

    return { MIN_LEVEL_INDEX, MAX_LEVEL_INDEX, BRIEFING_AUTO_DURATION, GAME_STATES, FAILURE_REASONS, ALLOWED_TRANSITIONS, GameStateMachine };
  })();

  // === js/engine/collision.js ===
  const __mod_collision = (function () {
const { GRID_COLS, GRID_ROWS, TILE_SIZE, GRID_PIXEL_WIDTH, GRID_PIXEL_HEIGHT, TILE_TYPES } = __mod_tilemap;
const CORNER_SLIDE_MARGIN = 11;
const CORNER_SLIDE_SPEED = 172;

const COLLISION_SKIN = 0.01;
const RAY_EPSILON = 1e-6;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
function normalizeAngle(angle) {
  let a = angle % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Tests axis-aligned bounding box overlap and returns minimum separation info.
 */
function aabbIntersects(a, b) {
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
function circleIntersectsAabb(cx, cy, radius, rect) {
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
function circleIntersectsCircle(x1, y1, r1, x2, y2, r2) {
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
function circleIntersectsTileRect(cx, cy, radius, col, row, tileSize = TILE_SIZE) {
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
function resolveAabbAgainstTileMap(rect, tileMap) {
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
function resolveSolidTileCollisions(x, y, radius, tileMap) {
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
function moveWithTileCollision(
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
function getOverlappingTiles(cx, cy, radius, tileMap) {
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
function getTilesWithinRadius(cx, cy, worldRadius, tileMap, predicate = null) {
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
function checkGeometryCrush(cx, cy, radius, tileMap, minPenetrationRatio = 0.35) {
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
function checkHazardOverlaps(entity, hazards = [], tileMap = null) {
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
function checkExtractionZoneOverlap(entity, tileMap, customZones = null) {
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
function checkWorkerOverlaps(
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
function findNearestBraceablePillar(entity, tileMap, maxDistance = 42) {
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
function castTileRay(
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
function hasLineOfSight(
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
function computeHeadlampVisibility(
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
function propagateSonar(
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

    return { CORNER_SLIDE_MARGIN, CORNER_SLIDE_SPEED, normalizeAngle, aabbIntersects, circleIntersectsAabb, circleIntersectsCircle, circleIntersectsTileRect, resolveAabbAgainstTileMap, resolveSolidTileCollisions, moveWithTileCollision, getOverlappingTiles, getTilesWithinRadius, checkGeometryCrush, checkHazardOverlaps, checkExtractionZoneOverlap, checkWorkerOverlaps, findNearestBraceablePillar, castTileRay, hasLineOfSight, computeHeadlampVisibility, propagateSonar };
  })();

  // === js/engine/player.js ===
  const __mod_player = (function () {
const { GRID_PIXEL_WIDTH, GRID_PIXEL_HEIGHT } = __mod_tilemap;
const { CORNER_SLIDE_MARGIN, CORNER_SLIDE_SPEED, circleIntersectsTileRect, moveWithTileCollision } = __mod_collision;
const PLAYER_RADIUS = 10;
const PLAYER_MAX_SPEED = 192;
const PLAYER_ACCEL = 1850;
const PLAYER_FRICTION = 2050;
const PLAYER_TURN_BOOST = 1.4;

const MIN_AIM_MOVE_SQ = 4;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Computes smooth sub-pixel velocity using isotropic vector-space acceleration,
 * extra reversal responsiveness, and crisp friction stopping.
 */
function approachVelocity(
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
class PlayerRescuer {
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

    return { CORNER_SLIDE_MARGIN, CORNER_SLIDE_SPEED, circleIntersectsTileRect, moveWithTileCollision, PLAYER_RADIUS, PLAYER_MAX_SPEED, PLAYER_ACCEL, PLAYER_FRICTION, PLAYER_TURN_BOOST, approachVelocity, PlayerRescuer };
  })();

  // === js/engine/workers.js ===
  const __mod_workers = (function () {
const { TILE_TYPES, TILE_SIZE } = __mod_tilemap;
const { FAILURE_REASONS } = __mod_state;
const { moveWithTileCollision, getTilesWithinRadius, checkHazardOverlaps, checkGeometryCrush, checkExtractionZoneOverlap, hasLineOfSight } = __mod_collision;
const WORKER_RADIUS = 8.5;
const WORKER_FOLLOW_SPEED = 206;
const WORKER_CALM_BEACON_PERIOD = 2.4;
const WORKER_PANIC_BEACON_PERIOD = 1.1;
const WORKER_PANIC_SENSE_RADIUS = 80;
const WORKER_INTERACT_RADIUS = 38;
const WORKER_AUTO_PICKUP_RADIUS = 22;
const WORKER_STATES = Object.freeze({
  TRAPPED: 'trapped',
  FOLLOWING: 'following',
  STABILIZED: 'stabilized',
  EXTRACTED: 'extracted',
  LOST: 'lost',
});
const RESCUE_MODES = Object.freeze({
  ESCORT: 'escort',
  BEACON_STABILIZE: 'beacon_stabilize',
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
class WorkerEntity {
  constructor(config = {}, index = 0, defaults = {}) {
    const col = Number.isInteger(config.col) ? config.col : null;
    const row = Number.isInteger(config.row) ? config.row : null;
    const defaultX = col !== null ? col * TILE_SIZE + TILE_SIZE * 0.5 : 0;
    const defaultY = row !== null ? row * TILE_SIZE + TILE_SIZE * 0.5 : 0;

    this.id = config.id !== undefined ? config.id : `worker-${index + 1}`;
    this.name = typeof config.name === 'string' && config.name ? config.name : `Miner #${index + 1}`;
    this.spawnX = typeof config.x === 'number' ? config.x : defaultX;
    this.spawnY = typeof config.y === 'number' ? config.y : defaultY;
    this.x = this.spawnX;
    this.y = this.spawnY;
    this.prevX = this.spawnX;
    this.prevY = this.spawnY;
    this.vx = 0;
    this.vy = 0;
    this.radius = typeof config.radius === 'number' ? config.radius : WORKER_RADIUS;

    this.rescueMode = config.rescueMode || defaults.rescueMode || RESCUE_MODES.ESCORT;
    this.stabilizeDuration = typeof config.stabilizeDuration === 'number'
      ? Math.max(0.25, config.stabilizeDuration)
      : (defaults.stabilizeDuration || 1.0);

    this.state = WORKER_STATES.TRAPPED;
    this.panicked = false;
    this.panicLevel = 0;
    this.panicHoldTimer = 0;

    this.beaconPeriod = WORKER_CALM_BEACON_PERIOD;
    this.beaconTimer = (index * 0.65) % WORKER_CALM_BEACON_PERIOD;
    this.beaconPulse = 0;
    this.stabilizeProgress = 0;
    this.facingAngle = typeof config.facingAngle === 'number' ? config.facingAngle : 0;
    this.jitterX = 0;
    this.jitterY = 0;
    this._trailCursor = 0;
  }

  get rescued() {
    return this.state === WORKER_STATES.EXTRACTED || this.state === WORKER_STATES.STABILIZED;
  }

  get extracted() {
    return this.state === WORKER_STATES.EXTRACTED;
  }

  get carried() {
    return this.state === WORKER_STATES.FOLLOWING;
  }

  isRecoverable() {
    return this.state === WORKER_STATES.TRAPPED;
  }

  isVulnerable() {
    return this.state === WORKER_STATES.TRAPPED || this.state === WORKER_STATES.FOLLOWING;
  }

  reset() {
    this.x = this.spawnX;
    this.y = this.spawnY;
    this.prevX = this.spawnX;
    this.prevY = this.spawnY;
    this.vx = 0;
    this.vy = 0;
    this.state = WORKER_STATES.TRAPPED;
    this.panicked = false;
    this.panicLevel = 0;
    this.panicHoldTimer = 0;
    this.beaconPeriod = WORKER_CALM_BEACON_PERIOD;
    this.beaconPulse = 0;
    this.stabilizeProgress = 0;
    this.jitterX = 0;
    this.jitterY = 0;
    this._trailCursor = 0;
  }

  getRenderPosition(alpha = 1) {
    const t = clamp(alpha, 0, 1);
    return {
      x: this.prevX + (this.x - this.prevX) * t + this.jitterX,
      y: this.prevY + (this.y - this.prevY) * t + this.jitterY,
    };
  }

  getSnapshot() {
    return {
      id: this.id,
      name: this.name,
      x: this.x,
      y: this.y,
      radius: this.radius,
      state: this.state,
      rescueMode: this.rescueMode,
      panicked: this.panicked,
      panicLevel: this.panicLevel,
      beaconPulse: this.beaconPulse,
      stabilizeProgress: this.stabilizeProgress,
      facingAngle: this.facingAngle,
      rescued: this.rescued,
      extracted: this.extracted,
      carried: this.carried,
    };
  }
}

/**
 * Manages all trapped mine workers, panic sensing, periodic distress beacons,
 * escort/tether breadcrumb navigation, and rapid beacon stabilization extraction.
 */
class WorkerManager {
  constructor({
    workers = [],
    rescueMode = RESCUE_MODES.ESCORT,
    stabilizeDuration = 1.0,
    autoProximityPickup = true,
    workersVulnerable = true,
  } = {}) {
    this.rescueMode = rescueMode;
    this.stabilizeDuration = stabilizeDuration;
    this.autoProximityPickup = autoProximityPickup;
    this.workersVulnerable = workersVulnerable;
    this.workers = [];
    this.trail = [];
    this._maxTrailLength = 140;
    this._trailSpacing = 12;

    if (Array.isArray(workers) && workers.length > 0) {
      this.loadWorkers(workers, { rescueMode, stabilizeDuration, autoProximityPickup, workersVulnerable });
    }
  }

  loadWorkers(workerConfigs = [], options = {}) {
    if (options.rescueMode) this.rescueMode = options.rescueMode;
    if (typeof options.stabilizeDuration === 'number') this.stabilizeDuration = options.stabilizeDuration;
    if (typeof options.autoProximityPickup === 'boolean') this.autoProximityPickup = options.autoProximityPickup;
    if (typeof options.workersVulnerable === 'boolean') this.workersVulnerable = options.workersVulnerable;

    this.workers = workerConfigs.map(
      (cfg, idx) =>
        new WorkerEntity(cfg, idx, {
          rescueMode: this.rescueMode,
          stabilizeDuration: this.stabilizeDuration,
        })
    );
    this.trail = [];
    return this.workers;
  }

  reset() {
    this.trail = [];
    for (let i = 0; i < this.workers.length; i++) {
      this.workers[i].reset();
      this.workers[i].beaconTimer = (i * 0.65) % WORKER_CALM_BEACON_PERIOD;
    }
  }

  _recordTrailPoint(px, py) {
    if (this.trail.length === 0) {
      this.trail.push({ x: px, y: py });
      return;
    }
    const last = this.trail[this.trail.length - 1];
    if (Math.hypot(px - last.x, py - last.y) >= this._trailSpacing) {
      this.trail.push({ x: px, y: py });
      if (this.trail.length > this._maxTrailLength) {
        this.trail.shift();
        for (const w of this.workers) {
          w._trailCursor = Math.max(0, w._trailCursor - 1);
        }
      }
    }
  }

  _evaluateWorkerPanic(worker, dt, tileMap, tremorIntensity = 0, simTime = 0) {
    if (worker.state === WORKER_STATES.EXTRACTED || worker.state === WORKER_STATES.LOST) {
      worker.panicked = false;
      worker.panicLevel = 0;
      worker.jitterX = 0;
      worker.jitterY = 0;
      return false;
    }

    let maxThreat = clamp(tremorIntensity, 0, 1);
    if (tileMap && worker.state !== WORKER_STATES.STABILIZED) {
      const nearby = getTilesWithinRadius(
        worker.x,
        worker.y,
        WORKER_PANIC_SENSE_RADIUS,
        tileMap,
        (cell) =>
          cell.type === TILE_TYPES.UNSTABLE ||
          cell.type === TILE_TYPES.WEAK_WALL ||
          cell.type === TILE_TYPES.PILLAR
      );

      for (const item of nearby) {
        const cell = item.cell;
        if (cell.type === TILE_TYPES.UNSTABLE) {
          if (cell.collapsed) {
            maxThreat = Math.max(maxThreat, 0.95);
          } else if (cell.stress > 0.25) {
            maxThreat = Math.max(maxThreat, cell.stress);
          }
        } else if (cell.type === TILE_TYPES.WEAK_WALL) {
          if (cell.collapsed) {
            maxThreat = Math.max(maxThreat, 0.9);
          } else if (cell.stress > 0.35) {
            maxThreat = Math.max(maxThreat, cell.stress * 0.9);
          }
        } else if (cell.type === TILE_TYPES.PILLAR && cell.destroyed) {
          maxThreat = Math.max(maxThreat, 0.85);
        }
      }
    }

    const wasPanicked = worker.panicked;
    if (maxThreat >= 0.38 && worker.state === WORKER_STATES.TRAPPED) {
      worker.panicked = true;
      worker.panicHoldTimer = 3.5;
    } else if (worker.state === WORKER_STATES.FOLLOWING && tremorIntensity >= 0.45) {
      worker.panicked = true;
      worker.panicHoldTimer = 2.0;
    } else if (worker.panicHoldTimer > 0) {
      worker.panicHoldTimer = Math.max(0, worker.panicHoldTimer - dt);
      if (worker.panicHoldTimer <= 0 || worker.state === WORKER_STATES.STABILIZED) {
        worker.panicked = false;
      }
    } else {
      worker.panicked = false;
    }

    const targetPanic = worker.panicked ? clamp(Math.max(0.65, maxThreat), 0, 1) : 0;
    if (worker.panicLevel < targetPanic) {
      worker.panicLevel = Math.min(targetPanic, worker.panicLevel + dt * 2.5);
    } else {
      worker.panicLevel = Math.max(targetPanic, worker.panicLevel - dt * 1.4);
    }

    if (worker.panicLevel > 0.1) {
      const amp = worker.panicLevel * 1.35;
      worker.jitterX = Math.sin(simTime * 42 + worker.spawnX) * amp;
      worker.jitterY = Math.cos(simTime * 37 + worker.spawnY) * amp;
    } else {
      worker.jitterX = 0;
      worker.jitterY = 0;
    }

    return wasPanicked !== worker.panicked;
  }

  _updateDistressBeacon(worker, dt, player) {
    if (worker.beaconPulse > 0) {
      worker.beaconPulse = Math.max(0, worker.beaconPulse - dt * 1.25);
    }

    if (
      worker.state === WORKER_STATES.EXTRACTED ||
      worker.state === WORKER_STATES.STABILIZED ||
      worker.state === WORKER_STATES.LOST
    ) {
      return null;
    }

    worker.beaconPeriod = worker.panicked ? WORKER_PANIC_BEACON_PERIOD : WORKER_CALM_BEACON_PERIOD;
    worker.beaconTimer += dt;

    if (worker.beaconTimer >= worker.beaconPeriod) {
      worker.beaconTimer -= worker.beaconPeriod;
      worker.beaconPulse = 1;
      const dist = player ? Math.hypot(worker.x - player.x, worker.y - player.y) : 300;
      return {
        worker,
        x: worker.x,
        y: worker.y,
        panicked: worker.panicked,
        distanceToPlayer: dist,
        volumeHint: clamp(1 - dist / 540, 0.12, 0.65),
      };
    }

    return null;
  }

  _updateEscortMovement(worker, workerIdx, dt, player, tileMap) {
    if (!player) {
      return;
    }

    const desiredPlayerGap = 20;
    const distToPlayer = Math.hypot(player.x - worker.x, player.y - worker.y);

    // Determine target waypoint: use direct LOS when close & unobstructed, else follow player's breadcrumb trail
    let targetX = player.x;
    let targetY = player.y;
    let usingBreadcrumb = false;

    const los = hasLineOfSight(worker.x, worker.y, player.x, player.y, tileMap, {
      blocksFn: tileMap ? (c, r) => tileMap.isSolid(c, r) : null,
    });

    if (!los.clear && this.trail.length > 0) {
      while (worker._trailCursor < this.trail.length - 1) {
        const wp = this.trail[worker._trailCursor];
        if (Math.hypot(wp.x - worker.x, wp.y - worker.y) <= 12) {
          worker._trailCursor += 1;
        } else {
          break;
        }
      }
      const waypoint = this.trail[Math.min(worker._trailCursor, this.trail.length - 1)];
      if (waypoint) {
        targetX = waypoint.x;
        targetY = waypoint.y;
        usingBreadcrumb = true;
      }
    } else if (this.trail.length > 0) {
      worker._trailCursor = Math.max(0, this.trail.length - 1);
    }

    const dx = targetX - worker.x;
    const dy = targetY - worker.y;
    const distToTarget = Math.hypot(dx, dy);

    if (!usingBreadcrumb && distToPlayer <= desiredPlayerGap) {
      worker.vx = 0;
      worker.vy = 0;
      return;
    }

    if (distToTarget < 1) {
      worker.vx = 0;
      worker.vy = 0;
      return;
    }

    const dirX = dx / distToTarget;
    const dirY = dy / distToTarget;
    const panicPenalty = worker.panicked ? 0.95 : 1.0;
    const catchupBoost = distToPlayer > 32 ? clamp(1 + (distToPlayer - 32) * 0.008, 1, 1.16) : 1.0;
    const speed = WORKER_FOLLOW_SPEED * panicPenalty * catchupBoost;
    const moveStep = Math.min(speed * dt, usingBreadcrumb ? distToTarget : Math.max(0, distToPlayer - desiredPlayerGap));

    // Soft separation from earlier following workers so escorted miners don't overlap identically
    let sepX = 0;
    let sepY = 0;
    for (let j = 0; j < workerIdx; j++) {
      const other = this.workers[j];
      if (other.state !== WORKER_STATES.FOLLOWING) continue;
      const sx = worker.x - other.x;
      const sy = worker.y - other.y;
      const sd = Math.hypot(sx, sy);
      if (sd > 0.01 && sd < 16) {
        sepX += (sx / sd) * (16 - sd) * 0.4;
        sepY += (sy / sd) * (16 - sd) * 0.4;
      }
    }

    const stepDx = dirX * moveStep + clamp(sepX, -speed * dt * 0.4, speed * dt * 0.4);
    const stepDy = dirY * moveStep + clamp(sepY, -speed * dt * 0.4, speed * dt * 0.4);

    const moved = moveWithTileCollision(
      worker.x,
      worker.y,
      stepDx,
      stepDy,
      worker.radius,
      tileMap,
      { x: dirX, y: dirY },
      dt
    );

    worker.x = moved.x;
    worker.y = moved.y;
    worker.vx = stepDx / Math.max(dt, 1e-4);
    worker.vy = stepDy / Math.max(dt, 1e-4);
    worker.facingAngle = Math.atan2(dirY, dirX);
  }

  update(
    dt,
    {
      player = null,
      tileMap = null,
      tickInput = null,
      fsm = null,
      hazards = [],
      tremorIntensity = 0,
      simTime = 0,
    } = {}
  ) {
    const events = {
      beacons: [],
      panicTransitions: [],
      tethered: [],
      stabilized: [],
      extracted: [],
      lost: [],
      allRescued: false,
      levelCompleteReady: false,
    };

    if (!Number.isFinite(dt) || dt <= 0) {
      return events;
    }

    if (player) {
      this._recordTrailPoint(player.x, player.y);
    }

    const extractPressed = Boolean(tickInput && tickInput.extractPressed);
    const extractHeld = Boolean(tickInput && tickInput.extractHeld);
    const playerExtractCheck = player ? checkExtractionZoneOverlap(player, tileMap) : { inZone: false };

    for (let i = 0; i < this.workers.length; i++) {
      const worker = this.workers[i];
      worker.prevX = worker.x;
      worker.prevY = worker.y;

      if (worker.state === WORKER_STATES.EXTRACTED || worker.state === WORKER_STATES.LOST) {
        continue;
      }

      if (this._evaluateWorkerPanic(worker, dt, tileMap, tremorIntensity, simTime)) {
        events.panicTransitions.push({ worker, panicked: worker.panicked });
      }

      const beaconEvt = this._updateDistressBeacon(worker, dt, player);
      if (beaconEvt) {
        events.beacons.push(beaconEvt);
      }

      // Worker survival check under falling rocks or tunnel collapse
      if (this.workersVulnerable && worker.isVulnerable()) {
        const hazardCheck = checkHazardOverlaps(worker, hazards, tileMap);
        const crushCheck = checkGeometryCrush(worker.x, worker.y, worker.radius, tileMap, 0.45);
        if (hazardCheck.hit || crushCheck.crushed) {
          worker.state = WORKER_STATES.LOST;
          events.lost.push(worker);
          if (fsm) {
            fsm.triggerGameOver(FAILURE_REASONS.COLLAPSED, `${worker.name} lost in tunnel collapse`);
          }
          continue;
        }
      }

      if (worker.state === WORKER_STATES.TRAPPED && player) {
        const distToPlayer = Math.hypot(worker.x - player.x, worker.y - player.y);
        const inInteract = distToPlayer <= WORKER_INTERACT_RADIUS + worker.radius;
        const inAuto = this.autoProximityPickup && distToPlayer <= WORKER_AUTO_PICKUP_RADIUS + worker.radius;

        if (worker.rescueMode === RESCUE_MODES.ESCORT) {
          if ((extractPressed && inInteract) || inAuto) {
            worker.state = WORKER_STATES.FOLLOWING;
            worker._trailCursor = Math.max(0, this.trail.length - 1);
            worker.stabilizeProgress = 1;
            events.tethered.push(worker);
            if (fsm) {
              fsm.recordWorkerPickup(1);
            }
          }
        } else if (worker.rescueMode === RESCUE_MODES.BEACON_STABILIZE) {
          const activeTrigger = (extractHeld && inInteract) || inAuto;
          if (activeTrigger) {
            const activeBonus = extractHeld ? 1.45 : 1.0;
            const panicDrag = worker.panicked && !extractHeld ? 0.72 : 1.0;
            const rate = (1 / worker.stabilizeDuration) * activeBonus * panicDrag;
            worker.stabilizeProgress = clamp(worker.stabilizeProgress + rate * dt, 0, 1);

            if (worker.stabilizeProgress >= 1) {
              worker.state = WORKER_STATES.STABILIZED;
              worker.panicked = false;
              worker.panicLevel = 0;
              worker.jitterX = 0;
              worker.jitterY = 0;
              events.stabilized.push(worker);
              if (fsm) {
                fsm.recordWorkerRescued(1);
              }
            }
          } else if (worker.stabilizeProgress > 0) {
            worker.stabilizeProgress = Math.max(0, worker.stabilizeProgress - dt * 0.25);
          }
        }
      } else if (worker.state === WORKER_STATES.FOLLOWING) {
        this._updateEscortMovement(worker, i, dt, player, tileMap);

        const workerExtract = checkExtractionZoneOverlap(worker, tileMap);
        const playerBringsWorkerHome =
          playerExtractCheck.inZone &&
          player &&
          Math.hypot(worker.x - player.x, worker.y - player.y) <= 40;

        if (workerExtract.inZone || playerBringsWorkerHome) {
          worker.state = WORKER_STATES.EXTRACTED;
          worker.vx = 0;
          worker.vy = 0;
          worker.panicked = false;
          worker.panicLevel = 0;
          worker.jitterX = 0;
          worker.jitterY = 0;
          events.extracted.push(worker);
          if (fsm) {
            fsm.recordWorkerRescued(1);
          }
        }
      }
    }

    const total = this.workers.length;
    const rescuedCount = this.workers.filter((w) => w.rescued).length;
    events.allRescued = total > 0 && rescuedCount === total;
    events.levelCompleteReady = events.allRescued && playerExtractCheck.inZone;

    if (events.levelCompleteReady && fsm && fsm.isGameplayState()) {
      fsm.completeLevel();
    }

    return events;
  }

  getCounts() {
    let trapped = 0;
    let following = 0;
    let rescued = 0;
    let lost = 0;
    for (const w of this.workers) {
      if (w.state === WORKER_STATES.TRAPPED) trapped += 1;
      else if (w.state === WORKER_STATES.FOLLOWING) following += 1;
      else if (w.rescued) rescued += 1;
      else if (w.state === WORKER_STATES.LOST) lost += 1;
    }
    return {
      total: this.workers.length,
      trapped,
      following,
      rescued,
      lost,
    };
  }

  getWorkers() {
    return this.workers;
  }

  getSnapshot() {
    return this.workers.map((w) => w.getSnapshot());
  }
}

    return { WORKER_RADIUS, WORKER_FOLLOW_SPEED, WORKER_CALM_BEACON_PERIOD, WORKER_PANIC_BEACON_PERIOD, WORKER_PANIC_SENSE_RADIUS, WORKER_INTERACT_RADIUS, WORKER_AUTO_PICKUP_RADIUS, WORKER_STATES, RESCUE_MODES, WorkerEntity, WorkerManager };
  })();

  // === js/engine/oxygen.js ===
  const __mod_oxygen = (function () {
const { TILE_SIZE, TILE_TYPES } = __mod_tilemap;
const { circleIntersectsCircle, getTilesWithinRadius } = __mod_collision;
const DEFAULT_CANISTER_TIME_BONUS = 10;
const DEFAULT_CANISTER_INTEGRITY_BONUS = 10;
const DEFAULT_CANISTER_STRESS_RELIEF = 0.3;
const DEFAULT_CANISTER_RADIUS = 10;
const CANISTER_KINDS = Object.freeze({
  OXYGEN: 'oxygen',
  STABILIZER: 'stabilizer',
  OXYGEN_STABILIZER: 'oxygen_stabilizer',
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
class EmergencyCanister {
  constructor(config = {}, index = 0) {
    const col = Number.isInteger(config.col) ? config.col : null;
    const row = Number.isInteger(config.row) ? config.row : null;
    const defaultX = col !== null ? col * TILE_SIZE + TILE_SIZE * 0.5 : 0;
    const defaultY = row !== null ? row * TILE_SIZE + TILE_SIZE * 0.5 : 0;

    this.id = config.id !== undefined ? config.id : `canister-${index + 1}`;
    this.kind = Object.values(CANISTER_KINDS).includes(config.kind)
      ? config.kind
      : CANISTER_KINDS.OXYGEN_STABILIZER;

    this.x = typeof config.x === 'number' ? config.x : defaultX;
    this.y = typeof config.y === 'number' ? config.y : defaultY;
    this.radius = typeof config.radius === 'number' ? config.radius : DEFAULT_CANISTER_RADIUS;

    this.timeBonus = typeof config.timeBonus === 'number'
      ? Math.max(0, config.timeBonus)
      : (this.kind === CANISTER_KINDS.STABILIZER ? 5 : DEFAULT_CANISTER_TIME_BONUS);

    this.integrityBonus = typeof config.integrityBonus === 'number'
      ? Math.max(0, config.integrityBonus)
      : (this.kind === CANISTER_KINDS.OXYGEN ? 0 : DEFAULT_CANISTER_INTEGRITY_BONUS);

    this.stressRelief = typeof config.stressRelief === 'number'
      ? Math.max(0, config.stressRelief)
      : (this.kind === CANISTER_KINDS.OXYGEN ? 0 : DEFAULT_CANISTER_STRESS_RELIEF);

    this.collected = false;
    this.collectFlash = 0;
    this.pulsePhase = index * 1.1;
  }

  reset() {
    this.collected = false;
    this.collectFlash = 0;
  }

  getSnapshot() {
    return {
      id: this.id,
      kind: this.kind,
      x: this.x,
      y: this.y,
      radius: this.radius,
      timeBonus: this.timeBonus,
      integrityBonus: this.integrityBonus,
      stressRelief: this.stressRelief,
      collected: this.collected,
      collectFlash: this.collectFlash,
      pulsePhase: this.pulsePhase,
    };
  }
}

/**
 * Manages emergency Oxygen/Stabilizer canisters (+10s time bonus and tunnel stabilization)
 * and late-countdown oxygen pressure intensity / collapse escalation.
 */
class OxygenPressureSystem {
  constructor({ canisters = [], criticalThreshold = 10, warningThreshold = 20 } = {}) {
    this.criticalThreshold = criticalThreshold;
    this.warningThreshold = warningThreshold;
    this.canisters = [];
    this.pressureLevel = 0;
    this.criticalActive = false;
    this.totalTimeGranted = 0;
    this._lastCountdownTick = null;

    if (Array.isArray(canisters) && canisters.length > 0) {
      this.loadCanisters(canisters);
    }
  }

  loadCanisters(canisterConfigs = []) {
    this.canisters = Array.isArray(canisterConfigs)
      ? canisterConfigs.map((cfg, idx) => new EmergencyCanister(cfg, idx))
      : [];
    this.totalTimeGranted = 0;
    return this.canisters;
  }

  reset() {
    this.pressureLevel = 0;
    this.criticalActive = false;
    this.totalTimeGranted = 0;
    this._lastCountdownTick = null;
    for (const c of this.canisters) {
      c.reset();
    }
  }

  _relieveNearbyTunnelStress(canister, tileMap) {
    if (!tileMap || canister.stressRelief <= 0) {
      return 0;
    }
    const nearby = getTilesWithinRadius(
      canister.x,
      canister.y,
      80,
      tileMap,
      (cell) => !cell.collapsed && (cell.type === TILE_TYPES.UNSTABLE || cell.type === TILE_TYPES.WEAK_WALL)
    );
    let relieved = 0;
    for (const item of nearby) {
      const floor = item.cell.fractured ? 0.5 : 0;
      if (item.cell.stress > floor) {
        item.cell.stress = Math.max(floor, item.cell.stress - canister.stressRelief);
        item.cell.telegraphIntensity =
          item.cell.stress >= 0.5 ? (item.cell.stress - 0.5) / 0.5 : 0;
        relieved += 1;
      }
    }
    return relieved;
  }

  update(dt, { player = null, tileMap = null, fsm = null, hazards = null } = {}) {
    const events = {
      collected: [],
      countdownTick: null,
      pressureLevel: 0,
      critical: false,
      totalCollapseTriggered: false,
    };

    if (!Number.isFinite(dt) || dt <= 0) {
      return events;
    }

    // 1. Update canisters & check player pickup
    for (const c of this.canisters) {
      c.pulsePhase = (c.pulsePhase + dt * 3.2) % (Math.PI * 2);
      if (c.collectFlash > 0) {
        c.collectFlash = Math.max(0, c.collectFlash - dt * 2.2);
      }

      if (c.collected || !player) {
        continue;
      }

      const pr = typeof player.radius === 'number' ? player.radius : 10;
      const hit = circleIntersectsCircle(player.x, player.y, pr, c.x, c.y, c.radius + 4);
      if (hit.hit) {
        c.collected = true;
        c.collectFlash = 1.0;
        this.totalTimeGranted += c.timeBonus;

        if (fsm) {
          if (c.timeBonus > 0) {
            fsm.addOxygenTime(c.timeBonus);
          }
          if (c.integrityBonus > 0) {
            fsm.repairIntegrity(c.integrityBonus);
          }
          fsm.addScore(100);
        }

        const relievedTiles = this._relieveNearbyTunnelStress(c, tileMap);
        events.collected.push({
          id: c.id,
          kind: c.kind,
          x: c.x,
          y: c.y,
          timeBonus: c.timeBonus,
          integrityBonus: c.integrityBonus,
          relievedTiles,
        });
      }
    }

    // 2. Evaluate oxygen countdown pressure
    if (fsm) {
      const hud = fsm.getHudState();
      const rem = hud.remainingTime;
      const ratio = hud.timeRatio;

      const byTime = clamp(1 - rem / this.warningThreshold, 0, 1);
      const byRatio = clamp(1 - ratio / 0.25, 0, 1);
      this.pressureLevel = Math.max(byTime, byRatio);
      this.criticalActive = rem <= this.criticalThreshold || ratio <= 0.15;

      events.pressureLevel = this.pressureLevel;
      events.critical = this.criticalActive;

      if (this.criticalActive && hazards && hud.mode !== 'GAME_OVER') {
        // High-stakes countdown tremor warning in final seconds
        hazards.cameraShake = Math.max(hazards.cameraShake, 0.06 + this.pressureLevel * 0.14);
        if (rem <= 8) {
          hazards.applyTremorStress(tileMap, 0.04, dt);
        }
      }
    }

    return events;
  }

  getCanisters() {
    return this.canisters;
  }

  getSnapshot() {
    return {
      pressureLevel: this.pressureLevel,
      criticalActive: this.criticalActive,
      totalTimeGranted: this.totalTimeGranted,
      remainingCanisters: this.canisters.filter((c) => !c.collected).length,
      canisters: this.canisters.map((c) => c.getSnapshot()),
    };
  }
}

    return { DEFAULT_CANISTER_TIME_BONUS, DEFAULT_CANISTER_INTEGRITY_BONUS, DEFAULT_CANISTER_STRESS_RELIEF, DEFAULT_CANISTER_RADIUS, CANISTER_KINDS, EmergencyCanister, OxygenPressureSystem };
  })();

  // === js/engine/hazards.js ===
  const __mod_hazards = (function () {
const { TILE_TYPES, TILE_SIZE, GRID_PIXEL_WIDTH, GRID_PIXEL_HEIGHT } = __mod_tilemap;
const { GAME_STATES, FAILURE_REASONS } = __mod_state;
const { getTilesWithinRadius, checkHazardOverlaps, checkGeometryCrush, resolveSolidTileCollisions } = __mod_collision;
const STRESS_TELEGRAPH_THRESHOLD = 0.5;
const STRESS_COLLAPSE_THRESHOLD = 1.0;
const STRESS_PROXIMITY_RADIUS = 46;
const SONAR_STRESS_RADIUS = 240;
const DEFAULT_COLLAPSE_INTEGRITY_DAMAGE = 10;
const BULKHEAD_MODES = Object.freeze({
  INTERVAL: 'interval',
  ON_RESCUE: 'on_rescue',
  BOTH: 'both',
});

const BOULDER_GRAVITY = 680;
const DEFAULT_GATE_SLIDE_SPEED = 4.2;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function deterministicHash(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function normalizeCellList(list = [], defaultIntoTile = null) {
  if (!Array.isArray(list)) {
    return [];
  }
  return list
    .filter((item) => item && Number.isInteger(item.col) && Number.isInteger(item.row))
    .map((item) => ({
      col: item.col,
      row: item.row,
      intoTile: Number.isInteger(item.intoTile) ? item.intoTile : defaultIntoTile,
      initialStress: typeof item.initialStress === 'number' ? clamp(item.initialStress, 0, 0.95) : 0,
    }));
}

/**
 * Manages unstable tunnel stress accumulation, visual/audio telegraphing (0.5-0.99),
 * lethal cave-ins at 1.0 stress, falling boulder physics, hydraulic bulkheads /
 * sliding rock walls, and countdown-driven tectonic stage shifts.
 */
class HazardManager {
  constructor({
    stressMultiplier = 1.0,
    collapseDamage = DEFAULT_COLLAPSE_INTEGRITY_DAMAGE,
    boulderCount = 2,
    maxParticles = 240,
    chainReactionStress = 0,
    chainReactionDelay = 0.14,
    sonarStressMultiplier = 1.0,
    sonarFatigueDecay = 0.28,
    bulkheads = [],
    tectonicShifts = null,
  } = {}) {
    this.stressMultiplier = stressMultiplier;
    this.collapseDamage = collapseDamage;
    this.boulderCount = boulderCount;
    this.maxParticles = maxParticles;
    this.chainReactionStress = chainReactionStress;
    this.chainReactionDelay = chainReactionDelay;
    this.sonarStressMultiplier = sonarStressMultiplier;
    this.sonarFatigueDecay = sonarFatigueDecay;

    this.boulders = [];
    this.dustMotes = [];
    this.collapsedTiles = [];
    this.sonarFatigue = 0;
    this.cameraShake = 0;
    this._nextBoulderId = 1;
    this._cellTimers = new Map();
    this._pendingCollapses = [];
    this._cascadeQueue = [];

    this._bulkheadConfigs = [];
    this._bulkheads = [];
    this._tectonicConfig = null;
    this._tectonicTimer = 0;
    this._tectonicIndex = 0;
    this._tectonicShiftsExecuted = 0;
    this._rescueTriggerCount = 0;
    this._pendingRescueShifts = 0;
    this._activeTectonicWarning = null;
    this._globalTremorConfig = null;
    this._tremorTimer = 0;
    this._tremorWarningActive = false;
    this._tremorPulsesExecuted = 0;
    this._extractionCycleConfig = null;
    this._extractionTimer = 0;
    this._activeShaftIndex = 0;
    this._extractionWarningActive = false;

    this.configure({
      chainReactionStress,
      chainReactionDelay,
      sonarStressMultiplier,
      sonarFatigueDecay,
      bulkheads,
      tectonicShifts,
    });
  }

  configure(options = {}) {
    if (typeof options.stressMultiplier === 'number' && options.stressMultiplier > 0) {
      this.stressMultiplier = options.stressMultiplier;
    }
    if (typeof options.collapseDamage === 'number' && options.collapseDamage >= 0) {
      this.collapseDamage = options.collapseDamage;
    }
    if (Number.isInteger(options.boulderCount) && options.boulderCount > 0) {
      this.boulderCount = options.boulderCount;
    }
    if (typeof options.chainReactionStress === 'number' && options.chainReactionStress >= 0) {
      this.chainReactionStress = options.chainReactionStress;
    }
    if (typeof options.chainReactionDelay === 'number' && options.chainReactionDelay > 0) {
      this.chainReactionDelay = options.chainReactionDelay;
    }
    if (typeof options.sonarStressMultiplier === 'number' && options.sonarStressMultiplier > 0) {
      this.sonarStressMultiplier = options.sonarStressMultiplier;
    }
    if (typeof options.sonarFatigueDecay === 'number' && options.sonarFatigueDecay > 0) {
      this.sonarFatigueDecay = options.sonarFatigueDecay;
    }

    if (Array.isArray(options.bulkheads)) {
      this._bulkheadConfigs = options.bulkheads.map((cfg, idx) => ({
        id: cfg.id || `bulkhead-${idx + 1}`,
        channel: typeof cfg.channel === 'string' && cfg.channel ? cfg.channel : null,
        mode: cfg.mode || BULKHEAD_MODES.INTERVAL,
        interval: Math.max(1.0, typeof cfg.interval === 'number' ? cfg.interval : 6.0),
        telegraphDuration: clamp(
          typeof cfg.telegraphDuration === 'number' ? cfg.telegraphDuration : 1.35,
          0.3,
          4.0
        ),
        phaseOffset: typeof cfg.phaseOffset === 'number' ? Math.max(0, cfg.phaseOffset) : 0,
        initialOpen: Boolean(cfg.initialOpen),
        slideSpeed: typeof cfg.slideSpeed === 'number' && cfg.slideSpeed > 0
          ? cfg.slideSpeed
          : DEFAULT_GATE_SLIDE_SPEED,
        shiftOn: cfg.shiftOn || 'any', // 'pickup' | 'stabilized' | 'extracted' | 'any'
        cells: Array.isArray(cfg.cells) ? normalizeCellList(cfg.cells) : null,
        wallSwap: cfg.wallSwap
          ? {
              openAsWallCells: normalizeCellList(cfg.wallSwap.openAsWallCells, TILE_TYPES.WALL),
              closeAsWallCells: normalizeCellList(cfg.wallSwap.closeAsWallCells, TILE_TYPES.WALL),
            }
          : null,
      }));
      this._initBulkheads();
    }

    if (options.tectonicShifts !== undefined) {
      const tc = options.tectonicShifts;
      if (!tc || tc.enabled === false || !Array.isArray(tc.events) || tc.events.length === 0) {
        this._tectonicConfig = null;
        this._tectonicTimer = 0;
        this._tectonicIndex = 0;
        this._tectonicShiftsExecuted = 0;
        this._rescueTriggerCount = 0;
        this._activeTectonicWarning = null;
      } else {
        const triggerMode = tc.trigger === 'on_rescue' ? 'on_rescue' : 'timer';
        this._tectonicConfig = {
          enabled: true,
          trigger: triggerMode,
          shiftOn: tc.shiftOn || 'pickup',
          minRescues: Number.isInteger(tc.minRescues) && tc.minRescues > 0 ? tc.minRescues : 1,
          period: Math.max(3.0, typeof tc.period === 'number' ? tc.period : 18.0),
          firstDelay: typeof tc.firstDelay === 'number' ? Math.max(1.0, tc.firstDelay) : null,
          warningDuration: clamp(
            typeof tc.warningDuration === 'number' ? tc.warningDuration : 2.8,
            0.8,
            6.0
          ),
          maxShifts: Number.isInteger(tc.maxShifts) && tc.maxShifts > 0 ? tc.maxShifts : null,
          events: tc.events.map((evt, idx) => ({
            id: evt.id || `shift-${idx + 1}`,
            description:
              typeof evt.description === 'string' && evt.description
                ? evt.description
                : 'TECTONIC FAULT SHIFT IMMINENT',
            closeCells: normalizeCellList(evt.closeCells, TILE_TYPES.WALL),
            openCells: normalizeCellList(evt.openCells, TILE_TYPES.UNSTABLE),
            crackCells: normalizeCellList(evt.crackCells, TILE_TYPES.EMPTY),
          })),
        };
        this._tectonicTimer =
          triggerMode === 'on_rescue'
            ? 0
            : (this._tectonicConfig.firstDelay !== null
                ? this._tectonicConfig.firstDelay
                : this._tectonicConfig.period);
        this._tectonicIndex = 0;
        this._tectonicShiftsExecuted = 0;
        this._rescueTriggerCount = 0;
        this._activeTectonicWarning = null;
      }
    }

    if (options.globalTremor !== undefined) {
      const gt = options.globalTremor;
      if (!gt || gt.enabled === false) {
        this._globalTremorConfig = null;
        this._tremorTimer = 0;
        this._tremorWarningActive = false;
        this._tremorPulsesExecuted = 0;
      } else {
        this._globalTremorConfig = {
          enabled: true,
          interval: Math.max(2.0, typeof gt.interval === 'number' ? gt.interval : 12.0),
          firstDelay: typeof gt.firstDelay === 'number' ? Math.max(1.0, gt.firstDelay) : null,
          warningDuration: clamp(typeof gt.warningDuration === 'number' ? gt.warningDuration : 1.6, 0.3, 4.0),
          stressSpike: clamp(typeof gt.stressSpike === 'number' ? gt.stressSpike : 0.25, 0.05, 0.8),
        };
        this._tremorTimer =
          this._globalTremorConfig.firstDelay !== null
            ? this._globalTremorConfig.firstDelay
            : this._globalTremorConfig.interval;
        this._tremorWarningActive = false;
        this._tremorPulsesExecuted = 0;
      }
    }

    if (options.extractionCycle !== undefined) {
      const ec = options.extractionCycle;
      if (!ec || ec.enabled === false || !Array.isArray(ec.shafts) || ec.shafts.length < 2) {
        this._extractionCycleConfig = null;
        this._extractionTimer = 0;
        this._activeShaftIndex = 0;
        this._extractionWarningActive = false;
      } else {
        this._extractionCycleConfig = {
          enabled: true,
          interval: Math.max(3.0, typeof ec.interval === 'number' ? ec.interval : 8.5),
          telegraphDuration: clamp(
            typeof ec.telegraphDuration === 'number' ? ec.telegraphDuration : 1.8,
            0.4,
            4.0
          ),
          initialShaft: Number.isInteger(ec.initialShaft)
            ? clamp(ec.initialShaft, 0, ec.shafts.length - 1)
            : 0,
          shafts: ec.shafts.map((s, idx) => ({
            id: s.id || `shaft-${idx + 1}`,
            label: s.label || `LIFT ${idx + 1}`,
            cells: normalizeCellList(s.cells),
          })),
        };
        this._activeShaftIndex = this._extractionCycleConfig.initialShaft;
        this._extractionTimer = this._extractionCycleConfig.interval;
        this._extractionWarningActive = false;
      }
    }
  }

  _initBulkheads() {
    this._bulkheads = this._bulkheadConfigs.map((cfg) => ({
      ...cfg,
      isOpen: cfg.initialOpen,
      timer: cfg.interval - (cfg.phaseOffset % cfg.interval),
      warningActive: false,
      initializedCells: false,
      resolvedCells: cfg.cells ? cfg.cells.map((c) => ({ ...c })) : [],
    }));
  }

  reset(tileMap = null) {
    this.boulders = [];
    this.dustMotes = [];
    this.collapsedTiles = [];
    this.sonarFatigue = 0;
    this.cameraShake = 0;
    this._nextBoulderId = 1;
    this._cellTimers.clear();
    this._pendingCollapses = [];
    this._cascadeQueue = [];
    this._activeTectonicWarning = null;
    this._tectonicIndex = 0;
    this._tectonicShiftsExecuted = 0;
    this._rescueTriggerCount = 0;
    this._pendingRescueShifts = 0;

    if (this._tectonicConfig && this._tectonicConfig.trigger !== 'on_rescue') {
      this._tectonicTimer =
        this._tectonicConfig.firstDelay !== null
          ? this._tectonicConfig.firstDelay
          : this._tectonicConfig.period;
    } else {
      this._tectonicTimer = 0;
    }

    this._initBulkheads();
    if (this._globalTremorConfig) {
      this._tremorTimer =
        this._globalTremorConfig.firstDelay !== null
          ? this._globalTremorConfig.firstDelay
          : this._globalTremorConfig.interval;
    } else {
      this._tremorTimer = 0;
    }
    this._tremorWarningActive = false;
    this._tremorPulsesExecuted = 0;

    if (this._extractionCycleConfig) {
      this._activeShaftIndex = this._extractionCycleConfig.initialShaft;
      this._extractionTimer = this._extractionCycleConfig.interval;
    } else {
      this._activeShaftIndex = 0;
      this._extractionTimer = 0;
    }
    this._extractionWarningActive = false;

    if (tileMap) {
      this._syncBulkheadsToTileMap(tileMap);
      this._syncExtractionCycleToMap(tileMap, true);
    }
  }

  hasActiveTectonicWarning() {
    return this._activeTectonicWarning !== null;
  }

  _getCellRuntime(cell) {
    let meta = this._cellTimers.get(cell.index);
    if (!meta) {
      meta = {
        creakCooldown: 0,
        dustAccum: 0,
        fractured: cell.stress >= STRESS_TELEGRAPH_THRESHOLD,
        fractureSeed: deterministicHash(cell.col * 37 + cell.row * 91 + 1),
        touchedRecently: false,
      };
      this._cellTimers.set(cell.index, meta);
    }
    return meta;
  }

  _spawnDustMote(x, y, { burst = false } = {}) {
    if (this.dustMotes.length >= this.maxParticles) {
      this.dustMotes.shift();
    }
    const seed = this.dustMotes.length * 1.73 + x * 0.13 + y * 0.29;
    const rx = (deterministicHash(seed) - 0.5) * (burst ? 24 : 22);
    const ry = (deterministicHash(seed + 3.1) - 0.5) * (burst ? 24 : 18);
    const maxLife = burst
      ? 0.55 + deterministicHash(seed + 5.7) * 0.45
      : 0.45 + deterministicHash(seed + 5.7) * 0.4;

    this.dustMotes.push({
      x: clamp(x + rx, 0, GRID_PIXEL_WIDTH),
      y: clamp(y + ry, 0, GRID_PIXEL_HEIGHT),
      vx: (deterministicHash(seed + 7.2) - 0.5) * (burst ? 78 : 16),
      vy: burst
        ? (deterministicHash(seed + 9.4) - 0.5) * 78 + 18
        : 18 + deterministicHash(seed + 9.4) * 26,
      size: burst ? 2 + deterministicHash(seed + 11.1) * 2.5 : 1.2 + deterministicHash(seed + 11.1) * 1.6,
      alpha: burst ? 0.9 : 0.72,
      life: maxLife,
      maxLife,
      burst,
    });
  }

  _getPillarMitigation(tileMap, col, row) {
    for (let r = row - 2; r <= row + 2; r++) {
      for (let c = col - 2; c <= col + 2; c++) {
        const n = tileMap.getCell(c, r);
        if (!n || n.type !== TILE_TYPES.PILLAR || n.destroyed) {
          continue;
        }
        const dist = Math.abs(c - col) + Math.abs(r - row);
        if (n.braced && dist <= 3) {
          return 0.25;
        }
        if (dist <= 2) {
          return 0.55;
        }
      }
    }
    return 1.0;
  }

  _applyCellStress(cell, delta, tileMap, { deferCascade = false } = {}) {
    if (!cell || delta <= 0 || cell.collapsed) {
      return false;
    }
    if (cell.type !== TILE_TYPES.UNSTABLE && cell.type !== TILE_TYPES.WEAK_WALL) {
      return false;
    }

    const meta = this._getCellRuntime(cell);
    const mitigation = this._getPillarMitigation(tileMap, cell.col, cell.row);
    const nextStress = clamp(cell.stress + delta * mitigation * this.stressMultiplier, 0, 1);

    cell.stress = nextStress;
    if (nextStress >= STRESS_TELEGRAPH_THRESHOLD) {
      meta.fractured = true;
      cell.fractured = true;
      cell.fractureSeed = meta.fractureSeed;
      cell.telegraphIntensity = (nextStress - STRESS_TELEGRAPH_THRESHOLD) / (1 - STRESS_TELEGRAPH_THRESHOLD);
    }

    if (nextStress >= STRESS_COLLAPSE_THRESHOLD) {
      if (deferCascade) {
        if (!this._cascadeQueue.some((entry) => entry.cell === cell)) {
          this._cascadeQueue.push({ cell, remaining: this.chainReactionDelay });
        }
      } else {
        this._pendingCollapses.push(cell);
      }
      return true;
    }
    return false;
  }

  /**
   * Emits acoustic shock stress when sonar is used; rapid consecutive pings ("excessive sonar")
   * multiply stress on unstable ceilings and cracked weak walls.
   */
  notifySonarPing(originX, originY, tileMap, { radius = SONAR_STRESS_RADIUS } = {}) {
    if (!tileMap) {
      return { excessive: false, affectedTiles: 0, triggeredCollapses: 0 };
    }

    this.sonarFatigue = clamp(this.sonarFatigue + 1.0, 0, 3.5);
    const excessive = this.sonarFatigue > 1.35;
    const fatigueFactor = excessive ? 1 + (this.sonarFatigue - 1.0) * 0.85 : 1.0;
    const baseImpulse = 0.15 * fatigueFactor * this.sonarStressMultiplier;

    const nearby = getTilesWithinRadius(
      originX,
      originY,
      radius,
      tileMap,
      (cell) =>
        !cell.collapsed &&
        (cell.type === TILE_TYPES.UNSTABLE || cell.type === TILE_TYPES.WEAK_WALL)
    );

    let triggeredCollapses = 0;
    for (const item of nearby) {
      const falloff =
        item.distance <= 96
          ? 1.0
          : clamp(1 - (item.distance - 96) / Math.max(1, radius - 96), 0.25, 1.0);
      const impulse = baseImpulse * falloff;
      if (this._applyCellStress(item.cell, impulse, tileMap)) {
        triggeredCollapses += 1;
      }
      const meta = this._getCellRuntime(item.cell);
      meta.touchedRecently = true;
    }

    if (excessive) {
      this.cameraShake = Math.max(this.cameraShake, 0.2);
    }

    return {
      excessive,
      affectedTiles: nearby.length,
      triggeredCollapses,
      sonarFatigue: this.sonarFatigue,
    };
  }

  /**
   * Applies global or localized tremor stress to unstable ceilings and cracked weak walls.
   */
  applyTremorStress(tileMap, intensity = 0.2, dt = 1) {
    if (!tileMap || intensity <= 0 || dt <= 0) {
      return 0;
    }
    let count = 0;
    for (const cell of tileMap.cells) {
      if (cell.collapsed) continue;
      if (cell.type === TILE_TYPES.UNSTABLE || cell.type === TILE_TYPES.WEAK_WALL) {
        if (this._applyCellStress(cell, intensity * dt, tileMap)) {
          count += 1;
        }
      }
    }
    return count;
  }

  /**
   * Executes total mine collapse when the level countdown timer hits zero.
   */
  triggerTotalCollapse(tileMap, player = null) {
    this.cameraShake = 1.0;
    let collapsedCount = 0;

    if (tileMap) {
      this._updateGlobalTremor(dt, tileMap, events);

      for (const cell of tileMap.cells) {
        if (!cell.collapsed && (cell.type === TILE_TYPES.UNSTABLE || cell.type === TILE_TYPES.WEAK_WALL)) {
          this._collapseCell(cell, tileMap, null, { collapses: [] });
          collapsedCount += 1;
        }
      }
    }

    if (player) {
      for (let i = 0; i < 4; i++) {
        const angle = (i / 4) * Math.PI * 2;
        this.boulders.push({
          id: this._nextBoulderId++,
          kind: 'boulder',
          sourceCol: null,
          sourceRow: null,
          x: clamp(player.x + Math.cos(angle) * 14, 16, GRID_PIXEL_WIDTH - 16),
          y: clamp(player.y + Math.sin(angle) * 14, 16, GRID_PIXEL_HEIGHT - 16),
          vx: Math.cos(angle) * 20,
          vy: Math.sin(angle) * 20,
          z: 10,
          vz: 120,
          radius: 12,
          active: true,
          lethal: true,
          impacted: false,
          life: 1.1,
          maxLife: 1.1,
        });
      }
      for (let p = 0; p < 20; p++) {
        this._spawnDustMote(player.x, player.y, { burst: true });
      }
    }

    return { collapsedCount, totalCollapse: true };
  }

  _syncBulkheadsToTileMap(tileMap) {
    if (!tileMap) return;

    for (const bh of this._bulkheads) {
      if (!bh.initializedCells) {
        if (bh.resolvedCells.length === 0 && bh.channel) {
          this._updateGlobalTremor(dt, tileMap, events);

      for (const cell of tileMap.cells) {
            if (cell.type === TILE_TYPES.GATE && cell.gateChannel === bh.channel) {
              bh.resolvedCells.push({ col: cell.col, row: cell.row });
            }
          }
        }
        bh.initializedCells = true;
      }
      this._applyBulkheadStateToMap(bh, tileMap, true);
    }
  }

  _applyBulkheadStateToMap(bh, tileMap, immediate = false) {
    if (!tileMap) return;

    for (const coord of bh.resolvedCells) {
      const cell = tileMap.getCell(coord.col, coord.row);
      if (!cell) continue;
      if (cell.type === TILE_TYPES.GATE) {
        tileMap.setGateOpen(coord.col, coord.row, bh.isOpen, immediate);
      } else if (cell.baseType === TILE_TYPES.WALL || cell.type === TILE_TYPES.WALL || cell.type === TILE_TYPES.EMPTY) {
        // Sliding rock wall tile mode
        const nextType = bh.isOpen ? TILE_TYPES.EMPTY : TILE_TYPES.WALL;
        cell.type = nextType;
        tileMap.tiles[cell.index] = nextType;
      }
      cell.telegraphIntensity = 0;
    }

    if (bh.wallSwap) {
      for (const c of bh.wallSwap.openAsWallCells) {
        const cell = tileMap.getCell(c.col, c.row);
        if (!cell) continue;
        const nextType = bh.isOpen ? TILE_TYPES.WALL : TILE_TYPES.EMPTY;
        cell.type = nextType;
        cell.shiftTarget = null;
        cell.telegraphIntensity = 0;
        tileMap.tiles[cell.index] = nextType;
        if (!immediate) {
          const pos = tileMap.tileToWorldCenter(c.col, c.row);
          for (let p = 0; p < 5; p++) this._spawnDustMote(pos.x, pos.y, { burst: true });
        }
      }
      for (const c of bh.wallSwap.closeAsWallCells) {
        const cell = tileMap.getCell(c.col, c.row);
        if (!cell) continue;
        const nextType = bh.isOpen ? TILE_TYPES.EMPTY : TILE_TYPES.WALL;
        cell.type = nextType;
        cell.shiftTarget = null;
        cell.telegraphIntensity = 0;
        tileMap.tiles[cell.index] = nextType;
        if (!immediate) {
          const pos = tileMap.tileToWorldCenter(c.col, c.row);
          for (let p = 0; p < 5; p++) this._spawnDustMote(pos.x, pos.y, { burst: true });
        }
      }
    }
  }

  _toggleBulkhead(bh, tileMap, events = null) {
    bh.isOpen = !bh.isOpen;
    bh.warningActive = false;
    this._applyBulkheadStateToMap(bh, tileMap, false);

    const affectedCoords = [
      ...bh.resolvedCells,
      ...(bh.wallSwap ? [...bh.wallSwap.openAsWallCells, ...bh.wallSwap.closeAsWallCells] : []),
    ];

    for (const coord of affectedCoords) {
      const center = tileMap.tileToWorldCenter(coord.col, coord.row);
      for (let p = 0; p < 4; p++) {
        this._spawnDustMote(center.x, center.y, { burst: true });
      }
    }

    this.cameraShake = Math.max(this.cameraShake, 0.22);

    const payload = {
      id: bh.id,
      channel: bh.channel,
      isOpen: bh.isOpen,
      cells: affectedCoords.map((c) => ({ ...c })),
    };
    if (events) {
      events.bulkheadShifts.push(payload);
    }
    return payload;
  }

  /**
   * Immediately shifts bulkheads / sliding rock walls configured for rescue events
   * and triggers post-rescue tectonic fault shifts when configured with `trigger: 'on_rescue'`.
   */
  notifyWorkerRescue(rescueKind = 'pickup', tileMap = null, { fsm = null, events = null, count = 1 } = {}) {
    if (tileMap) {
      this._syncBulkheadsToTileMap(tileMap);
    }

    const shifted = [];
    for (const bh of this._bulkheads) {
      if (bh.mode !== BULKHEAD_MODES.ON_RESCUE && bh.mode !== BULKHEAD_MODES.BOTH) {
        continue;
      }
      if (bh.shiftOn !== 'any' && bh.shiftOn !== rescueKind) {
        continue;
      }
      if (tileMap) {
        shifted.push(this._toggleBulkhead(bh, tileMap, null));
      } else {
        bh.isOpen = !bh.isOpen;
        shifted.push({ id: bh.id, channel: bh.channel, isOpen: bh.isOpen, cells: [] });
      }
    }

    const tc = this._tectonicConfig;
    if (
      tc &&
      tc.enabled &&
      tc.trigger === 'on_rescue' &&
      (tc.shiftOn === 'any' || tc.shiftOn === rescueKind)
    ) {
      const increment = Math.max(1, count);
      for (let i = 0; i < increment; i++) {
        this._rescueTriggerCount += 1;
        const scheduledTotal =
          this._tectonicShiftsExecuted +
          this._pendingRescueShifts +
          (this._activeTectonicWarning ? 1 : 0);
        const withinLimit = tc.maxShifts === null || scheduledTotal < tc.maxShifts;
        if (this._rescueTriggerCount >= tc.minRescues && withinLimit) {
          this._pendingRescueShifts += 1;
        }
      }

      if (!this._activeTectonicWarning && this._pendingRescueShifts > 0) {
        this._pendingRescueShifts -= 1;
        this._beginTectonicWarning(tileMap, fsm, events);
      }
    }

    return shifted;
  }

  _updateBulkheads(dt, tileMap, events) {
    if (!tileMap || this._bulkheads.length === 0) {
      return;
    }

    this._syncBulkheadsToTileMap(tileMap);

    for (const bh of this._bulkheads) {
      // Smooth gateProgress animation on TILE_TYPES.GATE cells
      for (const coord of bh.resolvedCells) {
        const cell = tileMap.getCell(coord.col, coord.row);
        if (!cell || cell.type !== TILE_TYPES.GATE) continue;
        const target = cell.gateOpen ? 1 : 0;
        if (cell.gateProgress < target) {
          cell.gateProgress = Math.min(target, cell.gateProgress + bh.slideSpeed * dt);
        } else if (cell.gateProgress > target) {
          cell.gateProgress = Math.max(target, cell.gateProgress - bh.slideSpeed * dt);
        }
      }

      if (bh.mode !== BULKHEAD_MODES.INTERVAL && bh.mode !== BULKHEAD_MODES.BOTH) {
        continue;
      }

      bh.timer -= dt;

      if (bh.timer <= bh.telegraphDuration && bh.timer > 0) {
        const intensity = clamp(1 - bh.timer / bh.telegraphDuration, 0.15, 1);
        for (const coord of bh.resolvedCells) {
          const cell = tileMap.getCell(coord.col, coord.row);
          if (cell) {
            cell.telegraphIntensity = Math.max(cell.telegraphIntensity, intensity);
          }
        }
        if (bh.wallSwap) {
          const nextIsOpen = !bh.isOpen;
          for (const coord of bh.wallSwap.openAsWallCells) {
            const cell = tileMap.getCell(coord.col, coord.row);
            if (cell) {
              cell.telegraphIntensity = Math.max(cell.telegraphIntensity, intensity);
              cell.shiftTarget = nextIsOpen ? 'closing' : 'opening';
            }
          }
          for (const coord of bh.wallSwap.closeAsWallCells) {
            const cell = tileMap.getCell(coord.col, coord.row);
            if (cell) {
              cell.telegraphIntensity = Math.max(cell.telegraphIntensity, intensity);
              cell.shiftTarget = nextIsOpen ? 'opening' : 'closing';
            }
          }
        }
        if (!bh.warningActive) {
          bh.warningActive = true;
          const warnCells = [
            ...bh.resolvedCells,
            ...(bh.wallSwap ? [...bh.wallSwap.openAsWallCells, ...bh.wallSwap.closeAsWallCells] : []),
          ].map((c) => ({ col: c.col, row: c.row }));
          events.bulkheadWarnings.push({
            id: bh.id,
            channel: bh.channel,
            nextOpen: !bh.isOpen,
            countdown: bh.timer,
            cells: warnCells,
          });
        }
      }

      if (bh.timer <= 0) {
        bh.timer += bh.interval;
        this._toggleBulkhead(bh, tileMap, events);
      }
    }
  }

  _markTectonicShiftTelegraphs(spec, tileMap, intensity) {
    if (!tileMap || !spec) return;
    for (const c of spec.closeCells) {
      const cell = tileMap.getCell(c.col, c.row);
      if (cell) {
        cell.shiftTarget = 'closing';
        cell.telegraphIntensity = Math.max(cell.telegraphIntensity, intensity);
      }
    }
    for (const c of spec.openCells) {
      const cell = tileMap.getCell(c.col, c.row);
      if (cell) {
        cell.shiftTarget = 'opening';
        cell.telegraphIntensity = Math.max(cell.telegraphIntensity, intensity);
      }
    }
  }

  _executeTectonicShift(spec, tileMap, fsm, events) {
    const closed = [];
    const opened = [];

    if (tileMap && spec) {
      for (const c of spec.closeCells) {
        const cell = tileMap.getCell(c.col, c.row);
        if (!cell) continue;
        const targetTile = Number.isInteger(c.intoTile) ? c.intoTile : TILE_TYPES.WALL;
        tileMap.setTile(c.col, c.row, targetTile);
        const newCell = tileMap.getCell(c.col, c.row);
        if (newCell) {
          newCell.collapsed = targetTile === TILE_TYPES.WALL || targetTile === TILE_TYPES.UNSTABLE;
          newCell.rubble = targetTile === TILE_TYPES.WALL;
          newCell.shiftTarget = null;
          newCell.telegraphIntensity = 0;
        }
        const center = tileMap.tileToWorldCenter(c.col, c.row);
        for (let p = 0; p < 8; p++) this._spawnDustMote(center.x, center.y, { burst: true });
        closed.push({ col: c.col, row: c.row, x: center.x, y: center.y });
      }

      for (const c of spec.openCells) {
        const cell = tileMap.getCell(c.col, c.row);
        if (!cell) continue;
        const targetTile = Number.isInteger(c.intoTile) ? c.intoTile : TILE_TYPES.UNSTABLE;
        tileMap.setTile(c.col, c.row, targetTile, { stress: c.initialStress || 0.25 });
        const newCell = tileMap.getCell(c.col, c.row);
        if (newCell) {
          newCell.shiftTarget = null;
          newCell.telegraphIntensity = 0;
        }
        const center = tileMap.tileToWorldCenter(c.col, c.row);
        for (let p = 0; p < 8; p++) this._spawnDustMote(center.x, center.y, { burst: true });
        opened.push({ col: c.col, row: c.row, x: center.x, y: center.y, type: targetTile });
      }

      for (const c of spec.crackCells || []) {
        const cell = tileMap.getCell(c.col, c.row);
        if (cell && cell.type === TILE_TYPES.WEAK_WALL && !cell.collapsed) {
          tileMap.shatterWeakWall(c.col, c.row);
        }
      }
    }

    this.cameraShake = Math.max(this.cameraShake, 0.72);
    this._tectonicShiftsExecuted += 1;

    if (fsm && fsm.mode === GAME_STATES.STAGE_SHIFT_WARNING) {
      fsm.resolveStageShift();
    }

    events.tectonicShifts.push({
      id: spec ? spec.id : 'shift',
      description: spec ? spec.description : '',
      shiftNumber: this._tectonicShiftsExecuted,
      closed,
      opened,
    });
  }

  _beginTectonicWarning(tileMap, fsm, events = null) {
    const tc = this._tectonicConfig;
    if (!tc || !tc.enabled || tc.events.length === 0) {
      return null;
    }
    if (tc.maxShifts !== null && this._tectonicShiftsExecuted >= tc.maxShifts) {
      return null;
    }

    const spec = tc.events[this._tectonicIndex % tc.events.length];
    this._tectonicIndex += 1;
    this._activeTectonicWarning = {
      spec,
      remaining: tc.warningDuration,
      duration: tc.warningDuration,
    };
    this._markTectonicShiftTelegraphs(spec, tileMap, 0.25);

    if (fsm && fsm.mode === GAME_STATES.PLAYING) {
      fsm.triggerStageShiftWarning({
        duration: tc.warningDuration,
        description: spec.description,
      });
    }

    const warningPayload = {
      id: spec.id,
      description: spec.description,
      countdown: tc.warningDuration,
      closeCells: spec.closeCells,
      openCells: spec.openCells,
    };
    if (events && Array.isArray(events.tectonicWarnings)) {
      events.tectonicWarnings.push(warningPayload);
    }
    return warningPayload;
  }

  _updateTectonicShifts(dt, tileMap, fsm, events) {
    const tc = this._tectonicConfig;
    if (!tc || !tc.enabled || tc.events.length === 0) {
      return;
    }

    if (this._activeTectonicWarning) {
      const w = this._activeTectonicWarning;
      w.remaining = Math.max(0, w.remaining - dt);
      const progress = clamp(1 - w.remaining / w.duration, 0.2, 1);

      this._markTectonicShiftTelegraphs(w.spec, tileMap, progress);
      this.cameraShake = Math.max(this.cameraShake, 0.14 + progress * 0.18);

      if (tileMap && Math.floor((w.remaining + dt) * 8) !== Math.floor(w.remaining * 8)) {
        for (const c of [...w.spec.closeCells, ...w.spec.openCells]) {
          const center = tileMap.tileToWorldCenter(c.col, c.row);
          this._spawnDustMote(center.x, center.y, { burst: false });
        }
      }

      if (w.remaining <= 0) {
        const completedSpec = w.spec;
        this._activeTectonicWarning = null;
        this._tectonicTimer = tc.trigger === 'on_rescue' ? 0 : tc.period;
        this._executeTectonicShift(completedSpec, tileMap, fsm, events);
      }
      return;
    }

    if (tc.trigger === 'on_rescue') {
      if (
        this._pendingRescueShifts > 0 &&
        (tc.maxShifts === null || this._tectonicShiftsExecuted < tc.maxShifts)
      ) {
        this._pendingRescueShifts -= 1;
        this._beginTectonicWarning(tileMap, fsm, events);
      }
      return;
    }

    if (tc.maxShifts !== null && this._tectonicShiftsExecuted >= tc.maxShifts) {
      return;
    }

    this._tectonicTimer -= dt;
    if (this._tectonicTimer <= 0) {
      this._beginTectonicWarning(tileMap, fsm, events);
    }
  }

  _syncExtractionCycleToMap(tileMap, immediate = true) {
    const ec = this._extractionCycleConfig;
    if (!ec || !tileMap) {
      return;
    }
    for (let sIdx = 0; sIdx < ec.shafts.length; sIdx++) {
      const isActive = sIdx === this._activeShaftIndex;
      const targetTile = isActive ? TILE_TYPES.EXTRACTION : TILE_TYPES.EMPTY;
      for (const c of ec.shafts[sIdx].cells) {
        const cell = tileMap.getCell(c.col, c.row);
        if (!cell) continue;
        tileMap.setTile(c.col, c.row, targetTile);
        const updated = tileMap.getCell(c.col, c.row);
        if (updated) {
          updated.shiftTarget = null;
          updated.telegraphIntensity = 0;
        }
        if (!immediate) {
          const pos = tileMap.tileToWorldCenter(c.col, c.row);
          for (let p = 0; p < 5; p++) this._spawnDustMote(pos.x, pos.y, { burst: true });
        }
      }
    }
  }

  _updateExtractionCycle(dt, tileMap, events) {
    const ec = this._extractionCycleConfig;
    if (!ec || !ec.enabled || !tileMap || ec.shafts.length < 2) {
      return;
    }

    this._extractionTimer -= dt;
    const nextIndex = (this._activeShaftIndex + 1) % ec.shafts.length;
    const currentShaft = ec.shafts[this._activeShaftIndex];
    const nextShaft = ec.shafts[nextIndex];

    if (this._extractionTimer <= ec.telegraphDuration && this._extractionTimer > 0) {
      const intensity = clamp(1 - this._extractionTimer / ec.telegraphDuration, 0.2, 1);
      for (const c of currentShaft.cells) {
        const cell = tileMap.getCell(c.col, c.row);
        if (cell) {
          cell.shiftTarget = 'closing';
          cell.telegraphIntensity = Math.max(cell.telegraphIntensity, intensity);
        }
      }
      for (const c of nextShaft.cells) {
        const cell = tileMap.getCell(c.col, c.row);
        if (cell) {
          cell.shiftTarget = 'opening';
          cell.telegraphIntensity = Math.max(cell.telegraphIntensity, intensity);
        }
      }
      if (!this._extractionWarningActive) {
        this._extractionWarningActive = true;
        events.extractionWarnings.push({
          fromShaftId: currentShaft.id,
          toShaftId: nextShaft.id,
          label: nextShaft.label,
          countdown: this._extractionTimer,
          cells: [...currentShaft.cells, ...nextShaft.cells].map((c) => ({ col: c.col, row: c.row })),
        });
      }
    }

    if (this._extractionTimer <= 0) {
      this._extractionTimer += ec.interval;
      this._activeShaftIndex = nextIndex;
      this._extractionWarningActive = false;
      this._syncExtractionCycleToMap(tileMap, false);
      this.cameraShake = Math.max(this.cameraShake, 0.26);
      events.extractionShifts.push({
        activeShaftIndex: this._activeShaftIndex,
        activeShaftId: nextShaft.id,
        label: nextShaft.label,
        cells: nextShaft.cells.map((c) => ({ col: c.col, row: c.row })),
      });
    }
  }

  _updateGlobalTremor(dt, tileMap, events) {
    const gt = this._globalTremorConfig;
    if (!gt || !gt.enabled || !tileMap) {
      return;
    }

    this._tremorTimer -= dt;
    if (this._tremorTimer <= gt.warningDuration && this._tremorTimer > 0) {
      this.cameraShake = Math.max(this.cameraShake, 0.14);
      if (!this._tremorWarningActive) {
        this._tremorWarningActive = true;
        events.tremorWarnings.push({
          countdown: this._tremorTimer,
          stressSpike: gt.stressSpike,
        });
      }
    }

    if (this._tremorTimer <= 0) {
      this._tremorTimer += gt.interval;
      this._tremorWarningActive = false;
      this._tremorPulsesExecuted += 1;
      const triggeredCollapses = this.applyTremorStress(tileMap, gt.stressSpike, 1);
      this.cameraShake = Math.max(this.cameraShake, 0.48);
      let burstCount = 0;
      for (const cell of tileMap.cells) {
        if (burstCount >= 16) break;
        if (!cell.collapsed && cell.type === TILE_TYPES.UNSTABLE) {
          const pos = tileMap.tileToWorldCenter(cell.col, cell.row);
          this._spawnDustMote(pos.x, pos.y, { burst: true });
          burstCount += 1;
        }
      }
      events.tremorPulses.push({
        pulseNumber: this._tremorPulsesExecuted,
        stressSpike: gt.stressSpike,
        triggeredCollapses,
      });
    }
  }

  _spawnCaveInBoulders(cell, tileMap) {
    const center = tileMap.tileToWorldCenter(cell.col, cell.row);
    const count = Math.max(1, this.boulderCount);

    for (let i = 0; i < count; i++) {
      const angleSeed = deterministicHash(cell.col * 19 + cell.row * 43 + i * 7 + this._nextBoulderId);
      const angle = angleSeed * Math.PI * 2;
      const offsetDist = i === 0 ? 0 : 12 + deterministicHash(angleSeed + 2.3) * 14;
      const bx = clamp(center.x + Math.cos(angle) * offsetDist, 16, GRID_PIXEL_WIDTH - 16);
      const by = clamp(center.y + Math.sin(angle) * offsetDist, 16, GRID_PIXEL_HEIGHT - 16);

      this.boulders.push({
        id: this._nextBoulderId++,
        kind: 'boulder',
        sourceCol: cell.col,
        sourceRow: cell.row,
        x: bx,
        y: by,
        vx: i === 0 ? 0 : Math.cos(angle) * 28,
        vy: i === 0 ? 0 : Math.sin(angle) * 28,
        z: i === 0 ? 16 : 36 + i * 8,
        vz: 0,
        radius: i === 0 ? 12 : 9,
        active: true,
        lethal: i === 0,
        impacted: false,
        life: 0.95 + i * 0.15,
        maxLife: 0.95 + i * 0.15,
      });
    }

    for (let p = 0; p < 12; p++) {
      this._spawnDustMote(center.x, center.y, { burst: true });
    }
  }

  _collapseCell(cell, tileMap, fsm, events) {
    if (!cell || cell.collapsed) {
      return;
    }

    const center = tileMap.tileToWorldCenter(cell.col, cell.row);

    if (cell.baseType === TILE_TYPES.WEAK_WALL || cell.type === TILE_TYPES.WEAK_WALL) {
      tileMap.shatterWeakWall(cell.col, cell.row);
    } else {
      tileMap.collapseUnstable(cell.col, cell.row);
      cell.type = TILE_TYPES.WALL;
      cell.rubble = true;
      cell.telegraphIntensity = 0;
      tileMap.tiles[cell.index] = TILE_TYPES.WALL;
    }

    this.collapsedTiles.push({ col: cell.col, row: cell.row, x: center.x, y: center.y });
    this._spawnCaveInBoulders(cell, tileMap);
    this.cameraShake = Math.max(this.cameraShake, 0.55);

    for (let r = cell.row - 1; r <= cell.row + 1; r++) {
      for (let c = cell.col - 1; c <= cell.col + 1; c++) {
        if (c === cell.col && r === cell.row) {
          continue;
        }
        const neighbor = tileMap.getCell(c, r);
        if (!neighbor) {
          continue;
        }
        if (neighbor.type === TILE_TYPES.PILLAR && !neighbor.destroyed) {
          const res = tileMap.damagePillar(c, r, 55);
          if (res.destroyedNow) {
            this.applyTremorStress(tileMap, 0.35, 1);
          }
        } else if (
          this.chainReactionStress > 0 &&
          !neighbor.collapsed &&
          (neighbor.type === TILE_TYPES.UNSTABLE || neighbor.type === TILE_TYPES.WEAK_WALL)
        ) {
          const isOrthogonal = Math.abs(c - cell.col) + Math.abs(r - cell.row) === 1;
          const chainImpulse = isOrthogonal
            ? this.chainReactionStress
            : this.chainReactionStress * 0.65;
          this._applyCellStress(neighbor, chainImpulse, tileMap, { deferCascade: true });
        }
      }
    }

    events.collapses.push({
      col: cell.col,
      row: cell.row,
      x: center.x,
      y: center.y,
      baseType: cell.baseType,
    });

    if (fsm && this.collapseDamage > 0) {
      fsm.applyStructuralDamage(
        this.collapseDamage,
        `Cave-in at sector grid (${cell.col}, ${cell.row})`
      );
    }
  }

  _updateBoulders(dt, events) {
    const alive = [];

    for (const b of this.boulders) {
      if (!b.active) {
        continue;
      }

      if (!b.impacted) {
        b.vz += BOULDER_GRAVITY * dt;
        b.z = Math.max(0, b.z - b.vz * dt);
        b.x = clamp(b.x + b.vx * dt, b.radius, GRID_PIXEL_WIDTH - b.radius);
        b.y = clamp(b.y + b.vy * dt, b.radius, GRID_PIXEL_HEIGHT - b.radius);

        if (b.z <= 18) {
          b.lethal = true;
        }

        if (b.z <= 0) {
          b.impacted = true;
          b.lethal = true;
          b.vx *= 0.35;
          b.vy *= 0.35;
          this.cameraShake = Math.max(this.cameraShake, 0.32);
          events.boulderImpacts.push({ x: b.x, y: b.y, radius: b.radius });
          for (let i = 0; i < 6; i++) {
            this._spawnDustMote(b.x, b.y, { burst: true });
          }
        }
      } else {
        b.x = clamp(b.x + b.vx * dt, b.radius, GRID_PIXEL_WIDTH - b.radius);
        b.y = clamp(b.y + b.vy * dt, b.radius, GRID_PIXEL_HEIGHT - b.radius);
        b.vx *= Math.max(0, 1 - dt * 6);
        b.vy *= Math.max(0, 1 - dt * 6);
        b.life -= dt;
        if (b.life <= 0.32) {
          b.lethal = false;
        }
        if (b.life <= 0) {
          b.active = false;
          continue;
        }
      }

      alive.push(b);
    }

    this.boulders = alive;
  }

  _updateDustMotes(dt) {
    const next = [];
    for (const m of this.dustMotes) {
      m.life -= dt;
      if (m.life <= 0) {
        continue;
      }
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.burst) {
        m.vx *= Math.max(0, 1 - dt * 4);
      }
      m.alpha = clamp(m.life / m.maxLife, 0, 1) * (m.burst ? 0.9 : 0.72);
      next.push(m);
    }
    this.dustMotes = next;
  }

  update(dt, { player = null, tileMap = null, fsm = null } = {}) {
    const events = {
      creaks: [],
      collapses: [],
      boulderImpacts: [],
      bulkheadWarnings: [],
      bulkheadShifts: [],
      tectonicWarnings: [],
      tectonicShifts: [],
      tremorWarnings: [],
      tremorPulses: [],
      extractionWarnings: [],
      extractionShifts: [],
      playerHit: false,
      crushed: false,
      cameraShake: 0,
    };

    if (!Number.isFinite(dt) || dt <= 0) {
      return events;
    }

    this.sonarFatigue = Math.max(0, this.sonarFatigue - dt * this.sonarFatigueDecay);
    this.cameraShake = Math.max(0, this.cameraShake - dt * 1.4);

    if (tileMap && this._cascadeQueue.length > 0) {
      const remainingQueue = [];
      for (const entry of this._cascadeQueue) {
        entry.remaining -= dt;
        if (entry.remaining <= 0) {
          if (!entry.cell.collapsed) {
            this._pendingCollapses.push(entry.cell);
          }
        } else {
          remainingQueue.push(entry);
        }
      }
      this._cascadeQueue = remainingQueue;
    }

    if (tileMap) {
      for (const meta of this._cellTimers.values()) {
        meta.touchedRecently = false;
      }

      if (player) {
        const speed = Math.hypot(player.vx || 0, player.vy || 0);
        const speedRatio = clamp(speed / 192, 0, 1.25);
        const sprintBoost = 0.35 + Math.pow(speedRatio, 1.35) * 1.15;

        const nearUnstable = getTilesWithinRadius(
          player.x,
          player.y,
          STRESS_PROXIMITY_RADIUS,
          tileMap,
          (cell) => cell.type === TILE_TYPES.UNSTABLE && !cell.collapsed
        );

        for (const item of nearUnstable) {
          const cell = item.cell;
          const meta = this._getCellRuntime(cell);
          meta.touchedRecently = true;

          const directUnder = item.distance <= TILE_SIZE * 0.65;
          const proximityFactor = directUnder
            ? 1.0
            : clamp(1 - item.distance / (STRESS_PROXIMITY_RADIUS + 8), 0.25, 0.85);
          const baseRate = directUnder ? 0.36 : 0.16;

          this._applyCellStress(cell, baseRate * sprintBoost * proximityFactor * dt, tileMap);
        }
      }

      this._updateGlobalTremor(dt, tileMap, events);

      for (const cell of tileMap.cells) {
        if (cell.collapsed) {
          continue;
        }
        if (cell.type !== TILE_TYPES.UNSTABLE && cell.type !== TILE_TYPES.WEAK_WALL) {
          continue;
        }

        const meta = this._getCellRuntime(cell);

        if (cell.stress >= STRESS_COLLAPSE_THRESHOLD) {
          const queuedCascade = this._cascadeQueue.some((entry) => entry.cell === cell);
          if (!queuedCascade && !this._pendingCollapses.includes(cell)) {
            this._pendingCollapses.push(cell);
          }
          continue;
        }

        if (!meta.touchedRecently && cell.stress > 0) {
          const floor = meta.fractured ? STRESS_TELEGRAPH_THRESHOLD : 0;
          if (cell.stress > floor) {
            cell.stress = Math.max(floor, cell.stress - dt * 0.035);
          }
        }

        if (cell.stress >= STRESS_TELEGRAPH_THRESHOLD) {
          const intensity = (cell.stress - STRESS_TELEGRAPH_THRESHOLD) / (1 - STRESS_TELEGRAPH_THRESHOLD);
          cell.telegraphIntensity = intensity;
          cell.fractured = true;
          cell.fractureSeed = meta.fractureSeed;

          const center = tileMap.tileToWorldCenter(cell.col, cell.row);

          meta.dustAccum += (2.5 + intensity * 14) * dt;
          while (meta.dustAccum >= 1) {
            meta.dustAccum -= 1;
            this._spawnDustMote(center.x, center.y, { burst: false });
          }

          meta.creakCooldown = Math.max(0, meta.creakCooldown - dt);
          if (meta.creakCooldown <= 0) {
            meta.creakCooldown = 1.85 - intensity * 1.25;
            const dist = player ? Math.hypot(center.x - player.x, center.y - player.y) : 250;
            events.creaks.push({
              col: cell.col,
              row: cell.row,
              x: center.x,
              y: center.y,
              stress: cell.stress,
              intensity,
              volumeHint: clamp((1 - dist / 480) * (0.35 + intensity * 0.65), 0.08, 0.9),
            });
          }
        } else {
          cell.telegraphIntensity = 0;
        }
      }

      if (this._pendingCollapses.length > 0) {
        const queue = this._pendingCollapses;
        this._pendingCollapses = [];
        for (const cell of queue) {
          this._collapseCell(cell, tileMap, fsm, events);
        }
      }

      // Dynamic geometry updates: hydraulic bulkheads, tectonic shifts & cycling extraction shafts
      this._updateBulkheads(dt, tileMap, events);
      this._updateTectonicShifts(dt, tileMap, fsm, events);
      this._updateExtractionCycle(dt, tileMap, events);
    }

    this._updateBoulders(dt, events);
    this._updateDustMotes(dt);

    if (player && (!fsm || fsm.isGameplayState())) {
      const boulderCheck = checkHazardOverlaps(player, this.boulders, tileMap);
      if (boulderCheck.hit) {
        events.playerHit = true;
        if (fsm) {
          fsm.triggerGameOver(FAILURE_REASONS.COLLAPSED, 'Crushed by falling cave-in boulders');
        }
      } else if (tileMap) {
        const crush = checkGeometryCrush(player.x, player.y, player.radius || 10, tileMap, 0.45);
        if (crush.crushed) {
          events.crushed = true;
          if (fsm) {
            fsm.triggerGameOver(FAILURE_REASONS.COLLAPSED, 'Buried in shifting subterranean geometry');
          }
        } else {
          const safePos = resolveSolidTileCollisions(player.x, player.y, player.radius || 10, tileMap);
          player.x = safePos.x;
          player.y = safePos.y;
        }
      }
    }

    events.cameraShake = this.cameraShake;
    return events;
  }

  getActiveHazards() {
    return this.boulders;
  }

  getDustMotes() {
    return this.dustMotes;
  }

  getBulkheadStates() {
    return this._bulkheads.map((bh) => ({
      id: bh.id,
      channel: bh.channel,
      mode: bh.mode,
      isOpen: bh.isOpen,
      timer: bh.timer,
      warningActive: bh.warningActive,
      cells: bh.resolvedCells.map((c) => ({ ...c })),
    }));
  }

  getTectonicStatus() {
    if (!this._tectonicConfig) {
      return null;
    }
    return {
      enabled: true,
      trigger: this._tectonicConfig.trigger,
      nextCountdown: this._tectonicTimer,
      warningActive: Boolean(this._activeTectonicWarning),
      warningRemaining: this._activeTectonicWarning ? this._activeTectonicWarning.remaining : 0,
      shiftsExecuted: this._tectonicShiftsExecuted,
      rescueTriggers: this._rescueTriggerCount,
      description: this._activeTectonicWarning ? this._activeTectonicWarning.spec.description : '',
    };
  }

  getGlobalTremorStatus() {
    if (!this._globalTremorConfig) {
      return null;
    }
    return {
      enabled: true,
      interval: this._globalTremorConfig.interval,
      nextPulse: this._tremorTimer,
      warningActive: this._tremorWarningActive,
      pulsesExecuted: this._tremorPulsesExecuted,
      stressSpike: this._globalTremorConfig.stressSpike,
    };
  }

  getExtractionCycleStatus() {
    if (!this._extractionCycleConfig) {
      return null;
    }
    const activeShaft = this._extractionCycleConfig.shafts[this._activeShaftIndex];
    return {
      enabled: true,
      activeShaftIndex: this._activeShaftIndex,
      activeShaftId: activeShaft ? activeShaft.id : null,
      label: activeShaft ? activeShaft.label : '',
      nextShiftCountdown: this._extractionTimer,
      warningActive: this._extractionWarningActive,
      shaftsCount: this._extractionCycleConfig.shafts.length,
    };
  }

  getSnapshot() {
    return {
      boulders: this.boulders.map((b) => ({ ...b })),
      dustMotesCount: this.dustMotes.length,
      collapsedCount: this.collapsedTiles.length,
      sonarFatigue: this.sonarFatigue,
      cameraShake: this.cameraShake,
      bulkheads: this.getBulkheadStates(),
      tectonic: this.getTectonicStatus(),
      globalTremor: this.getGlobalTremorStatus(),
      extractionCycle: this.getExtractionCycleStatus(),
    };
  }
}

    return { STRESS_TELEGRAPH_THRESHOLD, STRESS_COLLAPSE_THRESHOLD, STRESS_PROXIMITY_RADIUS, SONAR_STRESS_RADIUS, DEFAULT_COLLAPSE_INTEGRITY_DAMAGE, BULKHEAD_MODES, HazardManager };
  })();

  // === js/engine/sonar.js ===
  const __mod_sonar = (function () {
const { TILE_TYPES } = __mod_tilemap;
const { propagateSonar } = __mod_collision;
const SONAR_DEFAULT_COOLDOWN = 2.2;
const SONAR_WAVE_MAX_RADIUS = 720;
const SONAR_WAVE_SPEED = 520;
const SONAR_REVEAL_DURATION = 3.8;
const SONAR_STRESS_HIGHLIGHT_DURATION = 3.6;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
function classifyStressSeverity(stress) {
  if (stress >= 0.72) {
    return 'red';
  }
  if (stress >= 0.35) {
    return 'amber';
  }
  return 'amber_dim';
}

/**
 * Manages the tactical Seismic Sonar Ping (Space):
 * expanding circular shockwave, cooldown gating, through-wall trapped worker silhouettes,
 * amber/red unstable tunnel stress highlights, and minor seismic vibration (+0.15 stress).
 */
class SonarSystem {
  constructor({
    cooldown = SONAR_DEFAULT_COOLDOWN,
    maxRadius = SONAR_WAVE_MAX_RADIUS,
    waveSpeed = SONAR_WAVE_SPEED,
    revealDuration = SONAR_REVEAL_DURATION,
    stressHighlightDuration = SONAR_STRESS_HIGHLIGHT_DURATION,
  } = {}) {
    this.cooldown = cooldown;
    this.maxRadius = maxRadius;
    this.waveSpeed = waveSpeed;
    this.revealDuration = revealDuration;
    this.stressHighlightDuration = stressHighlightDuration;

    this.cooldownRemaining = 0;
    this.waves = [];
    this.revealedWorkers = new Map();
    this.highlightedTiles = new Map();
    this._nextWaveId = 1;
  }

  reset() {
    this.cooldownRemaining = 0;
    this.waves = [];
    this.revealedWorkers.clear();
    this.highlightedTiles.clear();
    this._nextWaveId = 1;
  }

  canPing(fsm = null) {
    if (fsm) {
      return fsm.getHudState().sonarReady;
    }
    return this.cooldownRemaining <= 0;
  }

  triggerPing(
    originX,
    originY,
    {
      tileMap = null,
      workers = null,
      hazards = null,
      fsm = null,
    } = {}
  ) {
    if (fsm) {
      if (!fsm.triggerSonar(this.cooldown)) {
        return { triggered: false, reason: 'cooldown' };
      }
      this.cooldownRemaining = this.cooldown;
    } else {
      if (this.cooldownRemaining > 0) {
        return { triggered: false, reason: 'cooldown' };
      }
      this.cooldownRemaining = this.cooldown;
    }

    // Apply minor seismic vibration (+0.15 stress) to nearby unstable tiles
    const vibrationResult = hazards
      ? hazards.notifySonarPing(originX, originY, tileMap)
      : { excessive: false, affectedTiles: 0, triggeredCollapses: 0 };

    const workerList = Array.isArray(workers)
      ? workers
      : workers && typeof workers.getWorkers === 'function'
        ? workers.getWorkers()
        : [];

    const hazardList = hazards && typeof hazards.getActiveHazards === 'function'
      ? hazards.getActiveHazards()
      : [];

    const propagation = propagateSonar(
      originX,
      originY,
      tileMap,
      { workers: workerList, hazards: hazardList },
      { maxRadius: this.maxRadius, waveSpeed: this.waveSpeed }
    );

    // Queue pending through-wall worker reveals triggered when wave sweeps past their Euclidean distance
    const pendingWorkers = [];
    for (const w of workerList) {
      if (!w || w.extracted || w.state === 'extracted' || w.state === 'lost') {
        continue;
      }
      const dist = Math.hypot(w.x - originX, w.y - originY);
      if (dist <= this.maxRadius) {
        const strength = clamp(1 - dist / (this.maxRadius * 1.15), 0.3, 1);
        pendingWorkers.push({
          worker: w,
          distance: dist,
          strength,
          triggered: false,
        });
      }
    }

    // Queue pending unstable/weak-wall/extraction/gate stress highlights along expanding circular wave
    const pendingTiles = [];
    if (tileMap) {
      for (const cell of tileMap.cells) {
        if (
          cell.type !== TILE_TYPES.UNSTABLE &&
          cell.type !== TILE_TYPES.WEAK_WALL &&
          cell.type !== TILE_TYPES.EXTRACTION &&
          cell.type !== TILE_TYPES.GATE
        ) {
          continue;
        }
        const center = tileMap.tileToWorldCenter(cell.col, cell.row);
        const dist = Math.hypot(center.x - originX, center.y - originY);
        if (dist <= this.maxRadius) {
          const acousticInfo = propagation.revealedCells.get(cell.index);
          const strength = acousticInfo
            ? Math.max(0.3, acousticInfo.strength)
            : clamp(1 - dist / (this.maxRadius * 1.1), 0.25, 0.85);

          pendingTiles.push({
            cell,
            col: cell.col,
            row: cell.row,
            index: cell.index,
            x: center.x,
            y: center.y,
            distance: dist,
            strength,
            triggered: false,
          });
        }
      }
    }

    const wave = {
      id: this._nextWaveId++,
      x: originX,
      y: originY,
      radius: 0,
      maxRadius: this.maxRadius,
      waveSpeed: this.waveSpeed,
      alpha: 1,
      active: true,
      pendingWorkers,
      pendingTiles,
      propagation,
    };

    // Process immediate origin-tile highlights at radius 0
    this._sweepWaveTargets(wave);
    this.waves.push(wave);

    return {
      triggered: true,
      wave,
      vibrationResult,
      detectedWorkersCount: pendingWorkers.length,
    };
  }

  _sweepWaveTargets(wave) {
    for (const pw of wave.pendingWorkers) {
      if (!pw.triggered && wave.radius >= pw.distance) {
        pw.triggered = true;
        const w = pw.worker;
        this.revealedWorkers.set(w.id, {
          id: w.id,
          worker: w,
          x: w.x,
          y: w.y,
          panicked: Boolean(w.panicked),
          state: w.state,
          strength: pw.strength,
          ttl: this.revealDuration,
          maxTtl: this.revealDuration,
          alpha: pw.strength,
        });
      }
    }

    for (const pt of wave.pendingTiles) {
      if (!pt.triggered && wave.radius >= pt.distance) {
        pt.triggered = true;
        const cell = pt.cell;
        const isStressTile =
          cell.type === TILE_TYPES.UNSTABLE || cell.type === TILE_TYPES.WEAK_WALL;
        const stress = isStressTile ? cell.stress : 0;
        const severity = isStressTile ? classifyStressSeverity(stress) : 'echo';

        this.highlightedTiles.set(pt.index, {
          index: pt.index,
          col: pt.col,
          row: pt.row,
          x: pt.x,
          y: pt.y,
          tileType: cell.type,
          stress,
          severity,
          collapsed: Boolean(cell.collapsed),
          strength: pt.strength,
          ttl: this.stressHighlightDuration,
          maxTtl: this.stressHighlightDuration,
          alpha: pt.strength,
        });
      }
    }
  }

  update(dt, { tileMap = null } = {}) {
    if (!Number.isFinite(dt) || dt <= 0) {
      return;
    }

    this.cooldownRemaining = Math.max(0, this.cooldownRemaining - dt);

    // Update expanding circular waves
    const nextWaves = [];
    for (const wave of this.waves) {
      wave.radius += wave.waveSpeed * dt;
      this._sweepWaveTargets(wave);
      wave.alpha = clamp(1 - wave.radius / wave.maxRadius, 0, 1);

      if (wave.radius < wave.maxRadius) {
        nextWaves.push(wave);
      } else {
        wave.active = false;
      }
    }
    this.waves = nextWaves;

    // Decay through-wall worker silhouette reveals while updating live tracked coordinates
    for (const [id, entry] of this.revealedWorkers.entries()) {
      entry.ttl -= dt;
      if (entry.ttl <= 0 || entry.worker.extracted || entry.worker.state === 'lost') {
        this.revealedWorkers.delete(id);
        continue;
      }
      entry.x = entry.worker.x;
      entry.y = entry.worker.y;
      entry.panicked = Boolean(entry.worker.panicked);
      const fade = clamp(entry.ttl / Math.min(1.2, entry.maxTtl), 0, 1);
      entry.alpha = fade * entry.strength;
    }

    // Decay tile stress highlights while syncing latest stress/severity
    for (const [index, entry] of this.highlightedTiles.entries()) {
      entry.ttl -= dt;
      if (entry.ttl <= 0) {
        this.highlightedTiles.delete(index);
        continue;
      }
      if (tileMap) {
        const cell = tileMap.getCell(entry.col, entry.row);
        if (cell) {
          entry.stress = cell.stress;
          entry.collapsed = Boolean(cell.collapsed);
          if (cell.type === TILE_TYPES.UNSTABLE || cell.type === TILE_TYPES.WEAK_WALL) {
            entry.severity = classifyStressSeverity(cell.stress);
          }
        }
      }
      const fade = clamp(entry.ttl / Math.min(1.1, entry.maxTtl), 0, 1);
      entry.alpha = fade * entry.strength;
    }
  }

  getActiveWaves() {
    return this.waves;
  }

  getRevealedWorkers() {
    return Array.from(this.revealedWorkers.values());
  }

  getWorkerReveal(workerId) {
    return this.revealedWorkers.get(workerId) || null;
  }

  getHighlightedTiles() {
    return Array.from(this.highlightedTiles.values());
  }

  getTileHighlight(index) {
    return this.highlightedTiles.get(index) || null;
  }

  getSnapshot() {
    return {
      cooldownRemaining: this.cooldownRemaining,
      activeWavesCount: this.waves.length,
      revealedWorkersCount: this.revealedWorkers.size,
      highlightedTilesCount: this.highlightedTiles.size,
    };
  }
}

    return { SONAR_DEFAULT_COOLDOWN, SONAR_WAVE_MAX_RADIUS, SONAR_WAVE_SPEED, SONAR_REVEAL_DURATION, SONAR_STRESS_HIGHLIGHT_DURATION, classifyStressSeverity, SonarSystem };
  })();

  // === js/config/levels.js ===
  const __mod_levels = (function () {
const { GRID_COLS, GRID_ROWS, TILE_SIZE, TILE_TYPES, TileMap } = __mod_tilemap;
const { RESCUE_MODES } = __mod_workers;
const { BULKHEAD_MODES } = __mod_hazards;
const { CANISTER_KINDS } = __mod_oxygen;
const TOTAL_LEVELS = 12;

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
function computeReachableCells(map, startCol, startRow, { allowGates = true } = {}) {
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
function validateLevelConfig(config, { verifyPostShifts = true } = {}) {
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
const LEVELS = [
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
function validateAllLevels(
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
function hasLevelConfig(levelIndex) {
  return LEVELS.some((lvl) => lvl.id === levelIndex);
}
function getLevelConfig(levelIndex) {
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
function buildLevelTileMap(levelConfig) {
  if (!levelConfig || !levelConfig.layout) {
    return TileMap.createBlank(TILE_TYPES.EMPTY, true);
  }
  return TileMap.fromLayout(levelConfig.layout, levelConfig.cellOverrides || null);
}
const STARTUP_LEVEL_VALIDATION = validateAllLevels(LEVELS);

    return { BULKHEAD_MODES, TOTAL_LEVELS, computeReachableCells, validateLevelConfig, LEVELS, validateAllLevels, hasLevelConfig, getLevelConfig, buildLevelTileMap, STARTUP_LEVEL_VALIDATION };
  })();

  // === js/audio/synth.js ===
  const __mod_synth = (function () {
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function defaultAudioContextFactory() {
  if (typeof window === 'undefined') {
    return null;
  }
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (typeof Ctor !== 'function') {
    return null;
  }
  return new Ctor();
}

/**
 * Zero-dependency Web Audio API procedural sound engine for Mine Rescue.
 * Synthesizes subterranean ambient drone, metallic sonar sweep, rock crackle,
 * heavy cave-in rumble, worker rescue chimes, distress beeps, and final-10s alarms.
 */
class MineAudioSynth {
  constructor({
    audioContextFactory = defaultAudioContextFactory,
    masterVolume = 0.72,
    muted = false,
  } = {}) {
    this._audioContextFactory = audioContextFactory;
    this.masterVolume = clamp(masterVolume, 0, 1);
    this.muted = Boolean(muted);
    this.paused = false;

    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this._noiseBuffer = null;

    this._ambient = null;
    this._ambientIntensity = 0;
    this._lastCrackleAt = -Infinity;
    this._lastRumbleAt = -Infinity;
    this._lastBeaconAt = -Infinity;
    this._playedEventsCount = 0;
  }

  isSupported() {
    if (this.ctx) {
      return true;
    }
    if (typeof window === 'undefined') {
      return this._audioContextFactory !== defaultAudioContextFactory;
    }
    return Boolean(window.AudioContext || window.webkitAudioContext);
  }

  isMuted() {
    return this.muted;
  }

  ensureContext() {
    if (this.ctx) {
      return this.ctx;
    }
    if (typeof this._audioContextFactory !== 'function') {
      return null;
    }

    let created = null;
    try {
      created = this._audioContextFactory();
    } catch {
      return null;
    }
    if (!created) {
      return null;
    }

    this.ctx = created;
    this.masterGain = created.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;

    if (typeof created.createDynamicsCompressor === 'function') {
      this.compressor = created.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.16;
      this.masterGain.connect(this.compressor);
      this.compressor.connect(created.destination);
    } else {
      this.masterGain.connect(created.destination);
    }

    this._noiseBuffer = this._createNoiseBuffer(created, 2.0);
    return this.ctx;
  }

  _createNoiseBuffer(ctx, durationSec = 2.0) {
    if (typeof ctx.createBuffer !== 'function') {
      return null;
    }
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.max(1, Math.floor(sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Gentle pink/brown tilt for natural subterranean rumble texture
      lastOut = (lastOut + 0.18 * white) / 1.18;
      data[i] = clamp(white * 0.65 + lastOut * 0.9, -1, 1);
    }
    return buffer;
  }

  unlock() {
    const ctx = this.ensureContext();
    if (!ctx) {
      return false;
    }
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        const res = ctx.resume();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        return false;
      }
    }
    return true;
  }

  _applyMasterGain() {
    if (!this.ctx || !this.masterGain) {
      return;
    }
    const now = this.ctx.currentTime || 0;
    const target = this.muted ? 0 : this.masterVolume;
    const gainParam = this.masterGain.gain;
    if (typeof gainParam.setTargetAtTime === 'function') {
      gainParam.setTargetAtTime(target, now, 0.015);
    } else {
      gainParam.value = target;
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this._applyMasterGain();
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (!this._ambient || !this.ctx) {
      return;
    }
    const now = this.ctx.currentTime || 0;
    const target = this.paused ? 0.025 : 0.14 + this._ambientIntensity * 0.08;
    const g = this._ambient.ambientGain.gain;
    if (typeof g.setTargetAtTime === 'function') {
      g.setTargetAtTime(target, now, 0.06);
    } else {
      g.value = target;
    }
  }

  startAmbientDrone() {
    const ctx = this.ensureContext();
    if (!ctx || this._ambient) {
      return Boolean(this._ambient);
    }

    const now = ctx.currentTime || 0;
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 185;
    lowpass.Q.value = 1.4;

    const ambientGain = ctx.createGain();
    ambientGain.gain.setValueAtTime(0.0001, now);
    ambientGain.gain.linearRampToValueAtTime(this.paused ? 0.025 : 0.14, now + 0.65);

    // Sub-bass cavern hum
    const oscA = ctx.createOscillator();
    oscA.type = 'triangle';
    oscA.frequency.value = 46;
    const gainA = ctx.createGain();
    gainA.gain.value = 0.55;
    oscA.connect(gainA);
    gainA.connect(lowpass);

    // Detuned subterranean drone harmonic
    const oscB = ctx.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.value = 69.3;
    const gainB = ctx.createGain();
    gainB.gain.value = 0.16;
    oscB.connect(gainB);
    gainB.connect(lowpass);

    // Slow LFO modulating low-pass cutoff for organic breathing shaft air
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.18;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 42;
    lfo.connect(lfoGain);
    lfoGain.connect(lowpass.frequency);

    // Looping low-pass filtered wind/air draft noise
    let noiseSrc = null;
    if (this._noiseBuffer) {
      noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = this._noiseBuffer;
      noiseSrc.loop = true;
      const draftFilter = ctx.createBiquadFilter();
      draftFilter.type = 'bandpass';
      draftFilter.frequency.value = 115;
      draftFilter.Q.value = 1.8;
      const noiseGain = ctx.createGain();
      noiseGain.gain.value = 0.35;
      noiseSrc.connect(draftFilter);
      draftFilter.connect(noiseGain);
      noiseGain.connect(lowpass);
      noiseSrc.start(now);
    }

    lowpass.connect(ambientGain);
    ambientGain.connect(this.masterGain);

    oscA.start(now);
    oscB.start(now);
    lfo.start(now);

    this._ambient = {
      oscA,
      oscB,
      lfo,
      noiseSrc,
      lowpass,
      ambientGain,
    };
    return true;
  }

  setAmbientIntensity(intensity = 0) {
    this._ambientIntensity = clamp(intensity, 0, 1);
    if (!this._ambient || !this.ctx || this.paused) {
      return;
    }
    const now = this.ctx.currentTime || 0;
    const targetCutoff = 175 + this._ambientIntensity * 145;
    const targetGain = 0.14 + this._ambientIntensity * 0.08;

    if (typeof this._ambient.lowpass.frequency.setTargetAtTime === 'function') {
      this._ambient.lowpass.frequency.setTargetAtTime(targetCutoff, now, 0.12);
      this._ambient.ambientGain.gain.setTargetAtTime(targetGain, now, 0.12);
    } else {
      this._ambient.lowpass.frequency.value = targetCutoff;
      this._ambient.ambientGain.gain.value = targetGain;
    }
  }

  stopAmbientDrone() {
    if (!this._ambient || !this.ctx) {
      this._ambient = null;
      return;
    }
    const amb = this._ambient;
    this._ambient = null;
    const now = this.ctx.currentTime || 0;
    const stopAt = now + 0.18;

    try {
      amb.ambientGain.gain.cancelScheduledValues(now);
      amb.ambientGain.gain.setValueAtTime(Math.max(0.0001, amb.ambientGain.gain.value), now);
      amb.ambientGain.gain.exponentialRampToValueAtTime(0.0001, stopAt);
      amb.oscA.stop(stopAt + 0.02);
      amb.oscB.stop(stopAt + 0.02);
      amb.lfo.stop(stopAt + 0.02);
      if (amb.noiseSrc) {
        amb.noiseSrc.stop(stopAt + 0.02);
      }
    } catch {
      // Safe cleanup if context already closed
    }
  }

  /**
   * Metallic seismic sonar ping sweep with inharmonic bell partial and tunnel echo taps.
   */
  playSonarPing({ excessive = false } = {}) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) {
      return false;
    }
    const now = ctx.currentTime || 0;
    this._playedEventsCount += 1;

    // 1. Primary metallic transducer sweep
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1480, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.11);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.92);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.95);

    // 2. Inharmonic steel ping overtone (~2.41 ratio)
    const partial = ctx.createOscillator();
    partial.type = 'triangle';
    partial.frequency.setValueAtTime(3566, now);
    partial.frequency.exponentialRampToValueAtTime(2120, now + 0.09);

    const pGain = ctx.createGain();
    pGain.gain.setValueAtTime(0.0001, now);
    pGain.gain.linearRampToValueAtTime(0.11, now + 0.004);
    pGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    partial.connect(pGain);
    pGain.connect(this.masterGain);
    partial.start(now);
    partial.stop(now + 0.31);

    // 3. Subterranean shaft echo reflections
    const echoes = [
      { delay: 0.18, amp: 0.085, dur: 0.42 },
      { delay: 0.36, amp: 0.036, dur: 0.34 },
    ];
    for (const e of echoes) {
      const eOsc = ctx.createOscillator();
      eOsc.type = 'sine';
      eOsc.frequency.setValueAtTime(880, now + e.delay);
      const eGain = ctx.createGain();
      eGain.gain.setValueAtTime(0.0001, now + e.delay);
      eGain.gain.linearRampToValueAtTime(e.amp, now + e.delay + 0.01);
      eGain.gain.exponentialRampToValueAtTime(0.0001, now + e.delay + e.dur);
      eOsc.connect(eGain);
      eGain.connect(this.masterGain);
      eOsc.start(now + e.delay);
      eOsc.stop(now + e.delay + e.dur + 0.03);
    }

    if (excessive) {
      // Low vibration thud when sonar is spammed excessively
      const thud = ctx.createOscillator();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(98, now);
      thud.frequency.exponentialRampToValueAtTime(42, now + 0.18);
      const tGain = ctx.createGain();
      tGain.gain.setValueAtTime(0.22, now);
      tGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
      thud.connect(tGain);
      tGain.connect(this.masterGain);
      thud.start(now);
      thud.stop(now + 0.22);
    }

    return true;
  }

  /**
   * Short crisp rock crackle / timber creak cue for stressed unstable ceilings.
   */
  playRockCrackle({ intensity = 0.6, volume = 0.5 } = {}) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) {
      return false;
    }
    const now = ctx.currentTime || 0;
    if (now - this._lastCrackleAt < 0.08) {
      return false;
    }
    this._lastCrackleAt = now;
    this._playedEventsCount += 1;

    const amp = clamp(volume * (0.45 + intensity * 0.55), 0.05, 0.5);

    if (this._noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1550 + intensity * 950, now);
      filter.Q.value = 3.2;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(amp, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      const offset = Math.random() * 1.4;
      src.start(now, offset, 0.1);
    }

    // Timber / rock stress groan
    const groan = ctx.createOscillator();
    groan.type = 'sawtooth';
    groan.frequency.setValueAtTime(140 + intensity * 35, now);
    groan.frequency.exponentialRampToValueAtTime(76, now + 0.16);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 360;

    const gGain = ctx.createGain();
    gGain.gain.setValueAtTime(0.0001, now);
    gGain.gain.linearRampToValueAtTime(amp * 0.45, now + 0.015);
    gGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    groan.connect(lp);
    lp.connect(gGain);
    gGain.connect(this.masterGain);
    groan.start(now);
    groan.stop(now + 0.2);
    return true;
  }

  /**
   * Heavy cave-in explosion, boulder slam, and seismic tremor rumble.
   */
  playCaveInRumble({ intensity = 1.0 } = {}) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) {
      return false;
    }
    const now = ctx.currentTime || 0;
    if (now - this._lastRumbleAt < 0.09) {
      return false;
    }
    this._lastRumbleAt = now;
    this._playedEventsCount += 1;

    const scale = clamp(intensity, 0.25, 1.3);

    // 1. Sub-bass structural slam
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.46);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.45 * scale, now + 0.012);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);

    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.58);

    // 2. Low-pass cave-in avalanche rumble noise
    if (this._noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this._noiseBuffer;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, now);
      lp.frequency.exponentialRampToValueAtTime(88, now + 0.92);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.linearRampToValueAtTime(0.38 * scale, now + 0.02);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);

      src.connect(lp);
      lp.connect(nGain);
      nGain.connect(this.masterGain);
      src.start(now, 0, 0.98);

      // Staggered settling debris crackles
      for (const delay of [0.09, 0.21, 0.34]) {
        const dSrc = ctx.createBufferSource();
        dSrc.buffer = this._noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1150 + delay * 1400;
        bp.Q.value = 2.4;

        const dGain = ctx.createGain();
        dGain.gain.setValueAtTime(0.0001, now + delay);
        dGain.gain.linearRampToValueAtTime(0.18 * scale, now + delay + 0.01);
        dGain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.12);

        dSrc.connect(bp);
        bp.connect(dGain);
        dGain.connect(this.masterGain);
        dSrc.start(now + delay, delay * 0.7, 0.14);
      }
    }

    return true;
  }

  /**
   * Hydraulic bulkhead door clank & pneumatic hiss.
   */
  playBulkheadShift({ warningOnly = false } = {}) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) {
      return false;
    }
    const now = ctx.currentTime || 0;
    this._playedEventsCount += 1;

    if (warningOnly) {
      const beep = ctx.createOscillator();
      beep.type = 'triangle';
      beep.frequency.setValueAtTime(640, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      beep.connect(gain);
      gain.connect(this.masterGain);
      beep.start(now);
      beep.stop(now + 0.12);
      return true;
    }

    const clank = ctx.createOscillator();
    clank.type = 'square';
    clank.frequency.setValueAtTime(160, now);
    clank.frequency.exponentialRampToValueAtTime(52, now + 0.14);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;

    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.0001, now);
    cGain.gain.linearRampToValueAtTime(0.24, now + 0.005);
    cGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    clank.connect(lp);
    lp.connect(cGain);
    cGain.connect(this.masterGain);
    clank.start(now);
    clank.stop(now + 0.2);

    if (this._noiseBuffer) {
      const hiss = ctx.createBufferSource();
      hiss.buffer = this._noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2600;
      bp.Q.value = 2.0;
      const hGain = ctx.createGain();
      hGain.gain.setValueAtTime(0.0001, now);
      hGain.gain.linearRampToValueAtTime(0.12, now + 0.015);
      hGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      hiss.connect(bp);
      bp.connect(hGain);
      hGain.connect(this.masterGain);
      hiss.start(now, 0.2, 0.24);
    }

    return true;
  }

  /**
   * Faint trapped-worker distress beacon beep (faster/higher when panicked).
   */
  playDistressBeep({ panicked = false, volume = 0.25 } = {}) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) {
      return false;
    }
    const now = ctx.currentTime || 0;
    if (now - this._lastBeaconAt < 0.09) {
      return false;
    }
    this._lastBeaconAt = now;
    this._playedEventsCount += 1;

    const amp = clamp(volume * (panicked ? 0.26 : 0.16), 0.02, 0.18);
    const pulses = panicked ? [0, 0.09] : [0];
    const freq = panicked ? 1080 : 840;

    for (const offset of pulses) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.linearRampToValueAtTime(amp, now + offset + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.075);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.085);
    }

    return true;
  }

  /**
   * Worker rescue confirmation chime (or tether pickup / oxygen canister chime).
   */
  playRescueChime({ kind = 'extracted' } = {}) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) {
      return false;
    }
    const now = ctx.currentTime || 0;
    this._playedEventsCount += 1;

    let notes;
    if (kind === 'pickup') {
      notes = [523.25, 783.99];
    } else if (kind === 'canister') {
      notes = [880.0, 1318.51];
    } else {
      // Full worker extraction / stabilization 4-note major-9th confirmation chime
      notes = [523.25, 659.25, 783.99, 1174.66];
    }

    notes.forEach((freq, idx) => {
      const t = now + idx * 0.065;
      const osc = ctx.createOscillator();
      osc.type = idx === notes.length - 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.2, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.45);
    });

    if (kind === 'canister' && this._noiseBuffer) {
      const hiss = ctx.createBufferSource();
      hiss.buffer = this._noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3200;
      const hGain = ctx.createGain();
      hGain.gain.setValueAtTime(0.0001, now);
      hGain.gain.linearRampToValueAtTime(0.14, now + 0.01);
      hGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      hiss.connect(bp);
      bp.connect(hGain);
      hGain.connect(this.masterGain);
      hiss.start(now, 0, 0.12);
    }

    return true;
  }

  /**
   * Urgent final-10-seconds heartbeat ("lub-dub") + sharp oxygen alarm tick.
   */
  playCountdownTick({ remainingSeconds = 10, critical = true } = {}) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) {
      return false;
    }
    const now = ctx.currentTime || 0;
    this._playedEventsCount += 1;

    const urgent = critical || remainingSeconds <= 10;
    const panicFactor = remainingSeconds <= 5 ? 1.2 : 1.0;

    // 1. Crisp digital oxygen alarm tick
    const alarm = ctx.createOscillator();
    alarm.type = urgent ? 'square' : 'triangle';
    const alarmFreq = urgent ? (remainingSeconds <= 5 ? 1680 : 1340) : 980;
    alarm.frequency.setValueAtTime(alarmFreq, now);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = alarmFreq;
    bp.Q.value = 2.0;

    const aGain = ctx.createGain();
    aGain.gain.setValueAtTime(0.0001, now);
    aGain.gain.linearRampToValueAtTime(urgent ? 0.16 * panicFactor : 0.08, now + 0.004);
    aGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);

    alarm.connect(bp);
    bp.connect(aGain);
    aGain.connect(this.masterGain);
    alarm.start(now);
    alarm.stop(now + 0.08);

    // 2. Urgent double-pulse sub-bass heartbeat for final 10 seconds
    if (urgent) {
      const dubDelay = remainingSeconds <= 5 ? 0.13 : 0.16;
      const beats = [
        { offset: 0, startF: 72, endF: 40, amp: 0.36 },
        { offset: dubDelay, startF: 60, endF: 34, amp: 0.28 },
      ];
      for (const beat of beats) {
        const hb = ctx.createOscillator();
        hb.type = 'sine';
        hb.frequency.setValueAtTime(beat.startF, now + beat.offset);
        hb.frequency.exponentialRampToValueAtTime(beat.endF, now + beat.offset + 0.1);

        const hGain = ctx.createGain();
        hGain.gain.setValueAtTime(0.0001, now + beat.offset);
        hGain.gain.linearRampToValueAtTime(beat.amp * panicFactor, now + beat.offset + 0.008);
        hGain.gain.exponentialRampToValueAtTime(0.0001, now + beat.offset + 0.12);

        hb.connect(hGain);
        hGain.connect(this.masterGain);
        hb.start(now + beat.offset);
        hb.stop(now + beat.offset + 0.14);
      }
    }

    return true;
  }

  playGameOver({ reason = 'collapsed' } = {}) {
    if (reason === 'collapsed') {
      return this.playCaveInRumble({ intensity: 1.25 });
    }
    const ctx = this.ensureContext();
    if (!ctx || this.muted) {
      return false;
    }
    const now = ctx.currentTime || 0;
    this._playedEventsCount += 1;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.65);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, now);
    lp.frequency.exponentialRampToValueAtTime(110, now + 0.65);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.7);
    return true;
  }

  getStats() {
    return {
      initialized: Boolean(this.ctx),
      muted: this.muted,
      paused: this.paused,
      ambientActive: Boolean(this._ambient),
      ambientIntensity: this._ambientIntensity,
      playedEventsCount: this._playedEventsCount,
    };
  }

  destroy() {
    this.stopAmbientDrone();
    if (this.ctx && typeof this.ctx.close === 'function') {
      try {
        const res = this.ctx.close();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore close errors on mocked or already-closed contexts
      }
    }
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this._noiseBuffer = null;
  }
}

    return { MineAudioSynth };
  })();

  // === js/render/renderer.js ===
  const __mod_renderer = (function () {
const { GRID_COLS, GRID_ROWS, TILE_SIZE, GRID_PIXEL_WIDTH, GRID_PIXEL_HEIGHT, TILE_TYPES } = __mod_tilemap;
const { GAME_STATES, FAILURE_REASONS } = __mod_state;
const { WORKER_STATES } = __mod_workers;
const { computeHeadlampVisibility } = __mod_collision;
const LOGICAL_WIDTH = GRID_PIXEL_WIDTH;
const LOGICAL_HEIGHT = GRID_PIXEL_HEIGHT;
const WALL_FACE_ILLUMINATION_PAD = 10;
const AMBIENT_MOTE_COUNT = 28;
const MAX_FX_PARTICLES = 320;
const MAX_RIPPLE_RINGS = 32;
const MAX_SHAKE_OFFSET = 8.5;
const DEFAULT_LIGHTING_PROFILE = Object.freeze({
  headlampRange: 270,
  headlampFov: 0.96,
  ambientRadius: 60,
  darknessAlpha: 0.85,
  lanternRadiusScale: 1.0,
  workerGlowScale: 1.0,
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function hash2D(col, row) {
  const n = Math.sin(col * 127.1 + row * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function formatClock(seconds) {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function createDefaultOffscreenCanvas(width, height) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return null;
}

function createAmbientMotes() {
  const motes = [];
  for (let i = 0; i < AMBIENT_MOTE_COUNT; i++) {
    const h1 = hash2D(i + 1, 13);
    const h2 = hash2D(i + 7, 29);
    const h3 = hash2D(i + 19, 43);
    motes.push({
      baseX: h1 * LOGICAL_WIDTH,
      baseY: h2 * LOGICAL_HEIGHT,
      speedX: (h3 - 0.5) * 10,
      speedY: 4 + h1 * 8,
      phase: h2 * Math.PI * 2,
      size: 1.1 + h3 * 1.4,
    });
  }
  return motes;
}

/**
 * 2D Canvas layered renderer implementing procedural subterranean tile art,
 * articulated rescuer & waving miner sprites, animated hydraulic bulkheads,
 * particle effects (dust falls, spark bursts, rubble explosions, sonar ripples),
 * directional micro-screen-shake, offscreen headlamp darkness masking, and HUD.
 */
class GameRenderer {
  constructor({ createOffscreenCanvas = createDefaultOffscreenCanvas } = {}) {
    this.width = LOGICAL_WIDTH;
    this.height = LOGICAL_HEIGHT;
    this.lightCanvas = createOffscreenCanvas ? createOffscreenCanvas(this.width, this.height) : null;
    this.lightCtx =
      this.lightCanvas && typeof this.lightCanvas.getContext === 'function'
        ? this.lightCanvas.getContext('2d')
        : null;

    this.exploredTiles = new Float32Array(GRID_COLS * GRID_ROWS);
    this._ambientMotes = createAmbientMotes();
    this._lastVisibility = null;

    // Phase 14 FX & directional micro-screen-shake state
    this.particles = [];
    this.rippleRings = [];
    this.shakeImpulses = [];
    this.shakeOffset = { x: 0, y: 0 };
    this._fxSeed = 1;
    this._seenWorkerReveals = new Set();
    this.lightingProfile = { ...DEFAULT_LIGHTING_PROFILE };
  }

  setLightingProfile(profile = null) {
    if (!profile || typeof profile !== 'object') {
      this.lightingProfile = { ...DEFAULT_LIGHTING_PROFILE };
      return this.lightingProfile;
    }
    this.lightingProfile = {
      headlampRange: clamp(
        typeof profile.headlampRange === 'number' ? profile.headlampRange : DEFAULT_LIGHTING_PROFILE.headlampRange,
        80,
        420
      ),
      headlampFov: clamp(
        typeof profile.headlampFov === 'number' ? profile.headlampFov : DEFAULT_LIGHTING_PROFILE.headlampFov,
        0.35,
        1.6
      ),
      ambientRadius: clamp(
        typeof profile.ambientRadius === 'number' ? profile.ambientRadius : DEFAULT_LIGHTING_PROFILE.ambientRadius,
        16,
        110
      ),
      darknessAlpha: clamp(
        typeof profile.darknessAlpha === 'number' ? profile.darknessAlpha : DEFAULT_LIGHTING_PROFILE.darknessAlpha,
        0.65,
        0.995
      ),
      lanternRadiusScale: clamp(
        typeof profile.lanternRadiusScale === 'number' ? profile.lanternRadiusScale : DEFAULT_LIGHTING_PROFILE.lanternRadiusScale,
        0.3,
        1.6
      ),
      workerGlowScale: clamp(
        typeof profile.workerGlowScale === 'number' ? profile.workerGlowScale : DEFAULT_LIGHTING_PROFILE.workerGlowScale,
        0.2,
        1.6
      ),
    };
    return this.lightingProfile;
  }

  resetLightingProfile() {
    return this.setLightingProfile(null);
  }

  getLightingProfile() {
    return { ...this.lightingProfile };
  }

  _nextRand() {
    this._fxSeed = (this._fxSeed * 1664525 + 1013904223) >>> 0;
    return this._fxSeed / 4294967296;
  }

  resetFog() {
    this.exploredTiles.fill(0);
    this._lastVisibility = null;
  }

  resetEffects() {
    this.particles = [];
    this.rippleRings = [];
    this.shakeImpulses = [];
    this.shakeOffset = { x: 0, y: 0 };
    this._seenWorkerReveals.clear();
  }

  _pushParticle(particle) {
    if (this.particles.length >= MAX_FX_PARTICLES) {
      this.particles.shift();
    }
    this.particles.push(particle);
  }

  emitDustFall(x, y, count = 3, { intensity = 0.6 } = {}) {
    for (let i = 0; i < count; i++) {
      const r1 = this._nextRand();
      const r2 = this._nextRand();
      const r3 = this._nextRand();
      const life = 0.55 + r1 * 0.55;
      this._pushParticle({
        kind: 'dust_fall',
        x: clamp(x + (r2 - 0.5) * 24, 0, this.width),
        y: clamp(y + (r3 - 0.5) * 14, 0, this.height),
        vx: (r1 - 0.5) * 14,
        vy: 26 + r2 * 38 * (0.6 + intensity * 0.5),
        size: 1.4 + r3 * 1.8,
        swayPhase: r2 * Math.PI * 2,
        life,
        maxLife: life,
        alpha: 0.55,
        color: r1 > 0.45 ? '214, 198, 169' : '148, 163, 184',
      });
    }
  }

  emitBulkheadSparks(x, y, count = 12, { warningOnly = false } = {}) {
    const actualCount = warningOnly ? Math.max(3, Math.floor(count * 0.4)) : count;
    for (let i = 0; i < actualCount; i++) {
      const angle = this._nextRand() * Math.PI * 2;
      const speed = (warningOnly ? 65 : 115) + this._nextRand() * (warningOnly ? 70 : 140);
      const life = (warningOnly ? 0.2 : 0.28) + this._nextRand() * 0.26;
      const px = x + (this._nextRand() - 0.5) * 18;
      const py = y + (this._nextRand() - 0.5) * 14;
      this._pushParticle({
        kind: 'spark',
        x: px,
        y: py,
        prevX: px,
        prevY: py,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gravity: 220,
        life,
        maxLife: life,
        alpha: 1,
        color: this._nextRand() > 0.35 ? '#fef08a' : '#f59e0b',
      });
    }
  }

  emitCollapseExplosion(x, y, count = 14) {
    // Angular flying rubble chunks with vertical bounce
    const chunkColors = ['#5c4637', '#3d2f25', '#785c47', '#475569'];
    for (let i = 0; i < count; i++) {
      const angle = this._nextRand() * Math.PI * 2;
      const speed = 65 + this._nextRand() * 145;
      const life = 0.5 + this._nextRand() * 0.45;
      this._pushParticle({
        kind: 'rubble_chunk',
        x: x + (this._nextRand() - 0.5) * 10,
        y: y + (this._nextRand() - 0.5) * 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        z: 4 + this._nextRand() * 14,
        vz: 85 + this._nextRand() * 110,
        size: 2.8 + this._nextRand() * 3.4,
        rot: this._nextRand() * Math.PI * 2,
        rotSpeed: (this._nextRand() - 0.5) * 14,
        life,
        maxLife: life,
        alpha: 1,
        color: chunkColors[i % chunkColors.length],
      });
    }

    // Expanding dust shockwave puffs
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 + this._nextRand() * 0.5;
      const speed = 22 + this._nextRand() * 36;
      const life = 0.48 + this._nextRand() * 0.32;
      this._pushParticle({
        kind: 'smoke_puff',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 5 + this._nextRand() * 4,
        growRate: 24 + this._nextRand() * 14,
        life,
        maxLife: life,
        alpha: 0.55,
      });
    }
  }

  emitSonarRipple(x, y, {
    maxRadius = 44,
    speed = 110,
    color = '56, 189, 248',
    lineWidth = 1.6,
    delay = 0,
  } = {}) {
    if (this.rippleRings.length >= MAX_RIPPLE_RINGS) {
      this.rippleRings.shift();
    }
    this.rippleRings.push({
      x,
      y,
      radius: 4,
      maxRadius,
      speed,
      color,
      lineWidth,
      delay,
      alpha: 0.9,
    });
  }

  triggerDirectionalShake(dirX, dirY, intensity = 0.4, duration = 0.28, frequency = 52) {
    const len = Math.hypot(dirX, dirY);
    const nx = len > 1e-4 ? dirX / len : 1;
    const ny = len > 1e-4 ? dirY / len : 0;
    this.shakeImpulses.push({
      dirX: nx,
      dirY: ny,
      intensity: clamp(intensity, 0.05, 1.5),
      age: 0,
      duration: Math.max(0.08, duration),
      frequency,
    });
  }

  triggerShakeFromSource(sourceX, sourceY, listenerX, listenerY, intensity = 0.45, duration = 0.3) {
    const dx = sourceX - listenerX;
    const dy = sourceY - listenerY;
    const dist = Math.hypot(dx, dy);
    const attenuation = clamp(1 - dist / 820, 0.3, 1);
    const dirX = dist > 2 ? dx / dist : Math.cos(this._nextRand() * Math.PI * 2);
    const dirY = dist > 2 ? dy / dist : Math.sin(this._nextRand() * Math.PI * 2);
    this.triggerDirectionalShake(dirX, dirY, intensity * attenuation, duration, 54);
  }

  /**
   * Advances particles, sonar ripples, and directional micro-screen-shake on the fixed loop,
   * consuming simulation events emitted by hazards, workers, sonar, and oxygen systems.
   */
  processStepEvents(
    dt,
    {
      hazardEvents = null,
      workerEvents = null,
      oxygenEvents = null,
      pingResult = null,
      player = null,
      tileMap = null,
      hazards = null,
      sonar = null,
      hud = null,
    } = {}
  ) {
    if (!Number.isFinite(dt) || dt <= 0) {
      return;
    }

    const px = player ? player.x : this.width * 0.5;
    const py = player ? player.y : this.height * 0.5;

    // 1. Consume hazard events -> sparks, rubble explosions, dust falls, directional shakes
    if (hazardEvents) {
      for (const creak of hazardEvents.creaks || []) {
        this.emitDustFall(creak.x, creak.y - 8, 2, { intensity: creak.intensity });
      }
      for (const col of hazardEvents.collapses || []) {
        this.emitCollapseExplosion(col.x, col.y, 14);
        this.triggerShakeFromSource(col.x, col.y, px, py, 0.72, 0.36);
      }
      for (const imp of hazardEvents.boulderImpacts || []) {
        this.emitCollapseExplosion(imp.x, imp.y, 8);
        this.triggerShakeFromSource(imp.x, imp.y, px, py, 0.42, 0.24);
      }
      for (const bw of hazardEvents.bulkheadWarnings || []) {
        if (Array.isArray(bw.cells) && bw.cells.length > 0) {
          for (const coord of bw.cells) {
            this.emitBulkheadSparks(
              coord.col * TILE_SIZE + TILE_SIZE * 0.5,
              coord.row * TILE_SIZE + TILE_SIZE * 0.5,
              5,
              { warningOnly: true }
            );
          }
        } else if (tileMap && bw.channel) {
          for (const cell of tileMap.findTilesByType(TILE_TYPES.GATE)) {
            if (cell.gateChannel === bw.channel) {
              const center = tileMap.tileToWorldCenter(cell.col, cell.row);
              this.emitBulkheadSparks(center.x, center.y, 6, { warningOnly: true });
            }
          }
        }
      }
      for (const bs of hazardEvents.bulkheadShifts || []) {
        for (const c of bs.cells || []) {
          const cx = c.col * TILE_SIZE + TILE_SIZE * 0.5;
          const cy = c.row * TILE_SIZE + TILE_SIZE * 0.5;
          this.emitBulkheadSparks(cx, cy, 12, { warningOnly: false });
          this.triggerShakeFromSource(cx, cy, px, py, 0.32, 0.2);
        }
      }
      for (const tw of hazardEvents.tectonicWarnings || []) {
        this.triggerDirectionalShake(0.85, 0.52, 0.25, 0.35, 62);
        for (const c of [...(tw.closeCells || []), ...(tw.openCells || [])]) {
          this.emitDustFall(c.col * TILE_SIZE + 16, c.row * TILE_SIZE + 12, 3, { intensity: 0.9 });
        }
      }
      for (const ts of hazardEvents.tectonicShifts || []) {
        for (const c of [...(ts.closed || []), ...(ts.opened || [])]) {
          this.emitCollapseExplosion(c.x, c.y, 12);
          this.emitBulkheadSparks(c.x, c.y, 6, { warningOnly: false });
        }
        this.triggerDirectionalShake(0.65, -0.76, 0.9, 0.42, 48);
      }
      for (const tp of hazardEvents.tremorPulses || []) {
        this.emitSonarRipple(px, py, {
          maxRadius: 340,
          speed: 380,
          color: '245, 158, 11',
          lineWidth: 2.0,
        });
        this.triggerDirectionalShake(0.75, 0.65, 0.68, 0.38, 56);
      }
      for (const ew of hazardEvents.extractionWarnings || []) {
        for (const c of ew.cells || []) {
          this.emitBulkheadSparks(
            c.col * TILE_SIZE + TILE_SIZE * 0.5,
            c.row * TILE_SIZE + TILE_SIZE * 0.5,
            5,
            { warningOnly: true }
          );
        }
      }
      for (const es of hazardEvents.extractionShifts || []) {
        for (const c of es.cells || []) {
          const cx = c.col * TILE_SIZE + TILE_SIZE * 0.5;
          const cy = c.row * TILE_SIZE + TILE_SIZE * 0.5;
          this.emitBulkheadSparks(cx, cy, 10, { warningOnly: false });
          this.emitSonarRipple(cx, cy, {
            maxRadius: 48,
            speed: 130,
            color: '52, 211, 153',
            lineWidth: 1.8,
          });
        }
        this.triggerDirectionalShake(0, 1, 0.45, 0.25, 48);
      }
    }

    // 2. Consume worker beacon & rescue ripples
    if (workerEvents) {
      for (const b of workerEvents.beacons || []) {
        this.emitSonarRipple(b.x, b.y, {
          maxRadius: b.panicked ? 38 : 30,
          speed: b.panicked ? 95 : 70,
          color: b.panicked ? '239, 68, 68' : '245, 158, 11',
          lineWidth: 1.5,
        });
      }
      for (const st of workerEvents.stabilized || []) {
        this.emitSonarRipple(st.x, st.y, {
          maxRadius: 46,
          speed: 120,
          color: '52, 211, 153',
          lineWidth: 2,
        });
      }
    }

    // 3. Consume canister collection ripples
    if (oxygenEvents) {
      for (const col of oxygenEvents.collected || []) {
        this.emitSonarRipple(col.x, col.y, {
          maxRadius: 40,
          speed: 130,
          color: '34, 211, 238',
          lineWidth: 2,
        });
      }
    }

    // 4. Sonar ping trailing harmonic ripple rings + newly swept worker resonance rings
    if (pingResult && pingResult.triggered && pingResult.wave) {
      this._seenWorkerReveals.clear();
      this.emitSonarRipple(pingResult.wave.x, pingResult.wave.y, {
        maxRadius: 190,
        speed: 440,
        color: '125, 211, 252',
        lineWidth: 1.5,
        delay: 0.07,
      });
      this.emitSonarRipple(pingResult.wave.x, pingResult.wave.y, {
        maxRadius: 130,
        speed: 360,
        color: '14, 165, 233',
        lineWidth: 1.2,
        delay: 0.14,
      });
      this.triggerDirectionalShake(0, 1, 0.12, 0.15, 64);
    }

    if (sonar) {
      for (const rw of sonar.getRevealedWorkers()) {
        if (!this._seenWorkerReveals.has(rw.id)) {
          this._seenWorkerReveals.add(rw.id);
          this.emitSonarRipple(rw.x, rw.y, {
            maxRadius: 34,
            speed: 95,
            color: rw.panicked ? '248, 113, 113' : '56, 189, 248',
            lineWidth: 1.8,
          });
        }
      }
    }

    // 5. Periodic stage shift tremor dust falls & directional micro-shake
    if (hud && hud.mode === GAME_STATES.STAGE_SHIFT_WARNING) {
      if (this._nextRand() < 0.35) {
        this.triggerDirectionalShake(0.92, 0.39, 0.14, 0.14, 68);
      }
      if (tileMap && this._nextRand() < 0.45) {
        for (const cell of tileMap.cells) {
          if (cell.shiftTarget && this._nextRand() < 0.25) {
            const c = tileMap.tileToWorldCenter(cell.col, cell.row);
            this.emitDustFall(c.x, c.y - 10, 1, { intensity: 0.85 });
          }
        }
      }
    }

    // 6. Step active FX particles
    const nextParticles = [];
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) {
        continue;
      }

      const lifeRatio = clamp(p.life / p.maxLife, 0, 1);

      if (p.kind === 'dust_fall') {
        p.swayPhase += dt * 7.5;
        p.x += (p.vx + Math.sin(p.swayPhase) * 9) * dt;
        p.y += p.vy * dt;
        p.alpha = lifeRatio * 0.55;
      } else if (p.kind === 'spark') {
        p.prevX = p.x;
        p.prevY = p.y;
        p.vy += p.gravity * dt;
        p.vx *= Math.max(0, 1 - dt * 4.5);
        p.vy *= Math.max(0, 1 - dt * 2.5);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.alpha = lifeRatio;
      } else if (p.kind === 'rubble_chunk') {
        p.vz -= 480 * dt;
        p.z += p.vz * dt;
        if (p.z <= 0) {
          p.z = 0;
          p.vz = Math.abs(p.vz) * 0.38;
          p.vx *= 0.65;
          p.vy *= 0.65;
        }
        p.vx *= Math.max(0, 1 - dt * 2.4);
        p.vy *= Math.max(0, 1 - dt * 2.4);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.rotSpeed * dt;
        p.alpha = clamp(lifeRatio * 1.4, 0, 1);
      } else if (p.kind === 'smoke_puff') {
        p.vx *= Math.max(0, 1 - dt * 3.2);
        p.vy *= Math.max(0, 1 - dt * 3.2);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.radius += p.growRate * dt;
        p.alpha = lifeRatio * 0.45;
      }

      nextParticles.push(p);
    }
    this.particles = nextParticles;

    // 7. Step sonar ripple rings
    const nextRipples = [];
    for (const r of this.rippleRings) {
      if (r.delay > 0) {
        r.delay -= dt;
        nextRipples.push(r);
        continue;
      }
      r.radius += r.speed * dt;
      r.alpha = clamp(1 - r.radius / r.maxRadius, 0, 1);
      if (r.radius < r.maxRadius) {
        nextRipples.push(r);
      }
    }
    this.rippleRings = nextRipples;

    // 8. Step directional micro-screen-shake impulses + combine with hazard cameraShake
    let sx = 0;
    let sy = 0;
    const activeImpulses = [];
    for (const imp of this.shakeImpulses) {
      imp.age += dt;
      if (imp.age >= imp.duration) {
        continue;
      }
      const decay = Math.pow(1 - imp.age / imp.duration, 2);
      const osc = Math.sin(imp.age * imp.frequency);
      const perpX = -imp.dirY;
      const perpY = imp.dirX;
      const perpOsc = Math.cos(imp.age * (imp.frequency * 1.37)) * 0.18;
      const amp = imp.intensity * decay * 6.5;

      sx += (imp.dirX * osc + perpX * perpOsc) * amp;
      sy += (imp.dirY * osc + perpY * perpOsc) * amp;
      activeImpulses.push(imp);
    }
    this.shakeImpulses = activeImpulses;

    if (hazards && hazards.cameraShake > 0.01) {
      const t = (hud ? hud.levelElapsed : 0) || 0;
      const hAmp = hazards.cameraShake * 4.5;
      sx += Math.sin(t * 59) * hAmp;
      sy += Math.cos(t * 71) * hAmp;
    }

    this.shakeOffset = {
      x: clamp(sx, -MAX_SHAKE_OFFSET, MAX_SHAKE_OFFSET),
      y: clamp(sy, -MAX_SHAKE_OFFSET, MAX_SHAKE_OFFSET),
    };
  }

  _updateExploredMemory(visibility, sonar) {
    if (visibility && visibility.visibleTileSet) {
      for (const idx of visibility.visibleTileSet) {
        if (idx >= 0 && idx < this.exploredTiles.length) {
          this.exploredTiles[idx] = Math.max(this.exploredTiles[idx], 0.42);
        }
      }
    }
    if (sonar && typeof sonar.getHighlightedTiles === 'function') {
      for (const hl of sonar.getHighlightedTiles()) {
        if (hl.index >= 0 && hl.index < this.exploredTiles.length) {
          this.exploredTiles[hl.index] = Math.max(this.exploredTiles[hl.index], 0.28);
        }
      }
    }
  }

  _getExtractionLanternPoints(tileMap) {
    if (!tileMap) {
      return [];
    }
    const points = [];
    const seen = new Set();
    const extractionCells = tileMap.findTilesByType(TILE_TYPES.EXTRACTION);
    for (const cell of extractionCells) {
      const center = tileMap.tileToWorldCenter(cell.col, cell.row);
      const key = `${cell.col},${cell.row}`;
      seen.add(key);
      points.push({
        col: cell.col,
        row: cell.row,
        x: center.x,
        y: center.y,
        kind: 'extraction',
      });
    }

    // Add sparse wall-mounted mine work lanterns along open drift junctions for spatial depth
    for (let r = 2; r < GRID_ROWS - 2; r += 3) {
      for (let c = 3; c < GRID_COLS - 3; c += 5) {
        const cell = tileMap.getCell(c, r);
        if (!cell || tileMap.isSolid(c, r)) continue;
        const nearRockWall =
          tileMap.isSolid(c, r - 1) ||
          tileMap.isSolid(c - 1, r) ||
          tileMap.isSolid(c + 1, r) ||
          tileMap.isSolid(c, r + 1);
        if (!nearRockWall || hash2D(c * 7, r * 11) < 0.35) continue;
        const key = `${c},${r}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const center = tileMap.tileToWorldCenter(c, r);
        points.push({
          col: c,
          row: r,
          x: center.x,
          y: center.y,
          kind: 'drift',
        });
      }
    }
    return points;
  }

  _drawMineDriftTrackOverlay(ctx, tileMap, cell, tx, ty) {
    if (!tileMap || cell.type !== TILE_TYPES.EMPTY) {
      return;
    }
    const col = cell.col;
    const row = cell.row;
    const leftOpen = !tileMap.isSolid(col - 1, row);
    const rightOpen = !tileMap.isSolid(col + 1, row);
    const upOpen = !tileMap.isSolid(col, row - 1);
    const downOpen = !tileMap.isSolid(col, row + 1);

    const horizontalCorridor =
      (row === 9 || row === 10 || row === 3 || row === 16) &&
      leftOpen &&
      rightOpen &&
      (tileMap.isSolid(col, row - 1) || tileMap.isSolid(col, row + 1));
    const verticalShaft =
      (col === 3 || col === 8 || col === 15 || col === 22) &&
      upOpen &&
      downOpen &&
      !horizontalCorridor &&
      (tileMap.isSolid(col - 1, row) || tileMap.isSolid(col + 1, row));

    if (horizontalCorridor) {
      ctx.fillStyle = '#3d291a';
      for (let ox = 3; ox < TILE_SIZE; ox += 8) {
        ctx.fillRect(tx + ox, ty + 8, 3, TILE_SIZE - 16);
      }
      ctx.fillStyle = '#5a636e';
      ctx.fillRect(tx, ty + 10, TILE_SIZE, 2);
      ctx.fillRect(tx, ty + TILE_SIZE - 12, TILE_SIZE, 2);
      ctx.fillStyle = '#8b95a1';
      ctx.fillRect(tx, ty + 10, TILE_SIZE, 1);
      ctx.fillRect(tx, ty + TILE_SIZE - 12, TILE_SIZE, 1);
    } else if (verticalShaft) {
      ctx.fillStyle = '#3d291a';
      for (let oy = 3; oy < TILE_SIZE; oy += 8) {
        ctx.fillRect(tx + 8, ty + oy, TILE_SIZE - 16, 3);
      }
      ctx.fillStyle = '#5a636e';
      ctx.fillRect(tx + 10, ty, 2, TILE_SIZE);
      ctx.fillRect(tx + TILE_SIZE - 12, ty, 2, TILE_SIZE);
      ctx.fillStyle = '#8b95a1';
      ctx.fillRect(tx + 10, ty, 1, TILE_SIZE);
      ctx.fillRect(tx + TILE_SIZE - 12, ty, 1, TILE_SIZE);
    }
  }

  _renderFloorAndWalls(ctx, tileMap, simTime) {
    // Subterranean earthen mine bedrock base
    ctx.fillStyle = '#16120f';
    ctx.fillRect(0, 0, this.width, this.height);

    if (!tileMap) {
      return;
    }

    const wallCells = [];
    for (const cell of tileMap.cells) {
      const tx = cell.col * TILE_SIZE;
      const ty = cell.row * TILE_SIZE;
      const h = hash2D(cell.col, cell.row);

      if (cell.type === TILE_TYPES.EMPTY) {
        // Organic compacted earth & gravel tunnel floor variation
        const earthTone = h > 0.68 ? '#1c1713' : h < 0.28 ? '#14100d' : '#181310';
        ctx.fillStyle = earthTone;
        ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);

        // Subtle dirt pebbles & mineral dust
        if (h > 0.25) {
          ctx.fillStyle = 'rgba(138, 114, 92, 0.16)';
          ctx.fillRect(tx + Math.floor(h * 18) + 4, ty + Math.floor(((h * 17) % 1) * 18) + 4, 2, 2);
          ctx.fillRect(tx + Math.floor(((h * 31) % 1) * 20) + 5, ty + Math.floor(((h * 11) % 1) * 18) + 8, 2, 1);
          ctx.fillStyle = 'rgba(58, 44, 34, 0.35)';
          ctx.fillRect(tx + Math.floor(((h * 23) % 1) * 16) + 7, ty + Math.floor(((h * 13) % 1) * 16) + 9, 4, 2);
        }

        // Weathered narrow-gauge mine tracks along primary drifts
        this._drawMineDriftTrackOverlay(ctx, tileMap, cell, tx, ty);

        // Cavern depth occlusion along rock edges
        if (tileMap.isSolid(cell.col, cell.row - 1)) {
          ctx.fillStyle = 'rgba(4, 3, 2, 0.56)';
          ctx.fillRect(tx, ty, TILE_SIZE, 7);
          ctx.fillStyle = 'rgba(62, 46, 34, 0.22)';
          ctx.fillRect(tx, ty + 7, TILE_SIZE, 2);
        }
        if (tileMap.isSolid(cell.col - 1, cell.row)) {
          ctx.fillStyle = 'rgba(4, 3, 2, 0.35)';
          ctx.fillRect(tx, ty, 4, TILE_SIZE);
        }
      } else if (cell.type === TILE_TYPES.WALL) {
        wallCells.push(cell);
        if (cell.rubble) {
          this._drawCollapsedRubbleTile(ctx, tx, ty, h);
        } else {
          this._drawBedrockStrataTile(ctx, tx, ty, cell, tileMap, h);
        }
      } else if (cell.type === TILE_TYPES.UNSTABLE) {
        this._drawUnstableTunnelTile(ctx, tx, ty, cell, h);
      } else if (cell.type === TILE_TYPES.WEAK_WALL) {
        this._drawWeakWallTile(ctx, tx, ty, cell, h);
      } else if (cell.type === TILE_TYPES.EXTRACTION) {
        this._drawExtractionTile(ctx, tx, ty, simTime);
      } else if (cell.type === TILE_TYPES.GATE) {
        this._drawHydraulicBulkheadTile(ctx, tx, ty, cell, simTime);
      } else if (cell.type === TILE_TYPES.PILLAR) {
        this._drawSupportPillarTile(ctx, tx, ty, cell);
      }

      if (cell.shiftTarget) {
        const pulse = 0.45 + 0.55 * Math.abs(Math.sin(simTime * 10));
        ctx.fillStyle =
          cell.shiftTarget === 'closing'
            ? `rgba(239, 68, 68, ${(0.24 * pulse).toFixed(3)})`
            : `rgba(56, 189, 248, ${(0.22 * pulse).toFixed(3)})`;
        ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
        ctx.strokeStyle =
          cell.shiftTarget === 'closing'
            ? `rgba(248, 113, 113, ${(0.65 * pulse).toFixed(3)})`
            : `rgba(125, 211, 252, ${(0.65 * pulse).toFixed(3)})`;
        ctx.strokeRect(tx + 1.5, ty + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
      }
    }

    // Wall-mounted warm mine lantern sconces at key drift junctions
    const lanterns = this._getExtractionLanternPoints(tileMap);
    for (let i = 0; i < lanterns.length; i++) {
      const lp = lanterns[i];
      if (lp.kind !== 'drift') continue;
      const flicker = 0.78 + 0.22 * Math.sin(simTime * 6.5 + i * 2.1);
      ctx.fillStyle = '#3b2618';
      ctx.fillRect(lp.x - 3, lp.y - 12, 6, 3);
      ctx.fillStyle = `rgba(251, 191, 36, ${flicker.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(lp.x, lp.y - 8, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Scattered mineral ore glints (gold/copper/pyrite) inside deep bedrock
    if (wallCells.length > 0) {
      for (const wc of wallCells) {
        if (wc.rubble) continue;
        const h = hash2D(wc.col * 3, wc.row * 5);
        if (h > 0.74) {
          const tx = wc.col * TILE_SIZE;
          const ty = wc.row * TILE_SIZE;
          ctx.fillStyle = h > 0.9 ? 'rgba(245, 158, 11, 0.36)' : 'rgba(180, 120, 68, 0.28)';
          ctx.fillRect(tx + Math.floor(h * 18) + 6, ty + Math.floor(((h * 13) % 1) * 16) + 7, 3, 2);
          ctx.fillRect(tx + Math.floor(((h * 29) % 1) * 16) + 7, ty + Math.floor(((h * 17) % 1) * 14) + 11, 2, 2);
        }
      }
    }
  }

  _drawBedrockStrataTile(ctx, tx, ty, cell, tileMap, h) {
    // Rich warm subterranean limestone / shale / basalt strata
    ctx.fillStyle = h > 0.5 ? '#261f1a' : '#211b16';
    ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);

    const offsetA = Math.floor(h * 5);
    const offsetB = Math.floor(((h * 7) % 1) * 5);
    ctx.fillStyle = '#2f2620';
    ctx.fillRect(tx, ty + 3 + offsetA, TILE_SIZE, 7);
    ctx.fillStyle = '#191410';
    ctx.fillRect(tx, ty + 14 + offsetB, TILE_SIZE, 6);
    ctx.fillStyle = '#362c24';
    ctx.fillRect(tx + 2, ty + 23, TILE_SIZE - 4, 5);

    // Chiseled sedimentary strata cracks
    ctx.strokeStyle = 'rgba(180, 150, 120, 0.14)';
    ctx.beginPath();
    ctx.moveTo(tx + 2 + offsetA, ty + 4);
    ctx.lineTo(tx + 14 + offsetB, ty + 14);
    ctx.lineTo(tx + 26, ty + 27 - offsetA);
    ctx.stroke();

    const topExposed = !tileMap.isSolid(cell.col, cell.row - 1);
    const bottomExposed = !tileMap.isSolid(cell.col, cell.row + 1);
    const leftExposed = !tileMap.isSolid(cell.col - 1, cell.row);
    const rightExposed = !tileMap.isSolid(cell.col + 1, cell.row);

    // Sculpted rugged cavern rim faces bordering open shafts
    if (topExposed) {
      ctx.fillStyle = '#534336';
      ctx.fillRect(tx, ty, TILE_SIZE, 4);
      ctx.fillStyle = '#6c5848';
      ctx.fillRect(tx + 3 + offsetA, ty, 12, 2);
      ctx.fillRect(tx + 19, ty, 9, 2);
    }
    if (bottomExposed) {
      ctx.fillStyle = '#120e0b';
      ctx.fillRect(tx, ty + TILE_SIZE - 4, TILE_SIZE, 4);
      // Timber/rock overhang lip along south faces
      ctx.fillStyle = '#3b2e24';
      ctx.fillRect(tx + 2, ty + TILE_SIZE - 7, 13, 3);
      ctx.fillRect(tx + 18, ty + TILE_SIZE - 6, 11, 2);
    }
    if (leftExposed) {
      ctx.fillStyle = '#47392e';
      ctx.fillRect(tx, ty, 3, TILE_SIZE);
      ctx.fillStyle = '#5e4c3d';
      ctx.fillRect(tx, ty + 6 + offsetB, 2, 11);
    }
    if (rightExposed) {
      ctx.fillStyle = '#15110d';
      ctx.fillRect(tx + TILE_SIZE - 3, ty, 3, TILE_SIZE);
    }

    // Subtle wooden mine shoring beam on select horizontal cavern roof openings
    if (bottomExposed && (cell.col % 4 === 0) && cell.row > 0 && cell.row < GRID_ROWS - 1) {
      ctx.fillStyle = '#4c321d';
      ctx.fillRect(tx + 2, ty + TILE_SIZE - 5, TILE_SIZE - 4, 4);
      ctx.fillStyle = '#68452a';
      ctx.fillRect(tx + 3, ty + TILE_SIZE - 5, TILE_SIZE - 6, 1);
    }
  }

  _drawCollapsedRubbleTile(ctx, tx, ty, h) {
    ctx.fillStyle = '#1b1511';
    ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);

    ctx.fillStyle = '#453528';
    ctx.fillRect(tx + 2, ty + 4, 13, 12);
    ctx.fillRect(tx + 16, ty + 14, 13, 14);
    ctx.fillStyle = '#574333';
    ctx.fillRect(tx + 14, ty + 3, 14, 10);
    ctx.fillRect(tx + 4, ty + 17, 11, 11);

    ctx.strokeStyle = '#735843';
    ctx.strokeRect(tx + 2.5, ty + 4.5, 12, 11);
    ctx.strokeRect(tx + 16.5, ty + 14.5, 12, 13);

    if (h > 0.4) {
      ctx.fillStyle = '#2b211a';
      ctx.fillRect(tx + 10, ty + 11, 9, 8);
    }
  }

  _drawUnstableTunnelTile(ctx, tx, ty, cell, h) {
    // Cracked earthen drift with wooden overhead mine cribbing
    ctx.fillStyle = '#1b1612';
    ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);

    // Timber cross-beams (lagging)
    ctx.fillStyle = '#523722';
    ctx.fillRect(tx + 1, ty + 2, TILE_SIZE - 2, 4);
    ctx.fillRect(tx + 1, ty + TILE_SIZE - 6, TILE_SIZE - 2, 4);
    ctx.fillStyle = '#6b492e';
    ctx.fillRect(tx + 3, ty + 2, 5, 2);
    ctx.fillRect(tx + TILE_SIZE - 8, ty + 2, 5, 2);
    ctx.fillRect(tx + 3, ty + TILE_SIZE - 6, 5, 2);
    ctx.fillRect(tx + TILE_SIZE - 8, ty + TILE_SIZE - 6, 5, 2);

    ctx.strokeStyle = 'rgba(245, 158, 11, 0.20)';
    ctx.strokeRect(tx + 1.5, ty + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);

    if (cell.fractured || cell.stress >= 0.3) {
      const intensity = clamp((cell.stress - 0.3) / 0.7, 0.18, 1);
      ctx.strokeStyle =
        cell.stress >= 0.72
          ? `rgba(239, 68, 68, ${(0.5 + intensity * 0.5).toFixed(3)})`
          : `rgba(245, 158, 11, ${(0.38 + intensity * 0.48).toFixed(3)})`;
      ctx.lineWidth = cell.stress >= 0.72 ? 1.8 : 1.2;
      const seed = cell.fractureSeed || h;
      ctx.beginPath();
      ctx.moveTo(tx + 4, ty + 7 + seed * 7);
      ctx.lineTo(tx + 15, ty + 15);
      ctx.lineTo(tx + 27, ty + 10 + seed * 10);
      if (cell.stress >= 0.5) {
        ctx.moveTo(tx + 15, ty + 15);
        ctx.lineTo(tx + 10 + seed * 12, ty + 26);
      }
      ctx.stroke();
      ctx.lineWidth = 1;
    }
  }

  _drawWeakWallTile(ctx, tx, ty, cell, h) {
    if (cell.collapsed) {
      ctx.fillStyle = '#171310';
      ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
      ctx.fillStyle = '#3b2e26';
      ctx.fillRect(tx + 4, ty + 21, 7, 6);
      ctx.fillRect(tx + 21, ty + 5, 6, 7);
      ctx.fillRect(tx + 13, ty + 14, 5, 5);
      return;
    }

    ctx.fillStyle = '#29201b';
    ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
    ctx.fillStyle = '#3c2e26';
    ctx.fillRect(tx + 2, ty + 4, TILE_SIZE - 4, 7);
    ctx.fillRect(tx + 3, ty + 18, TILE_SIZE - 6, 8);
    ctx.strokeStyle = '#78350f';
    ctx.strokeRect(tx + 0.5, ty + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

    ctx.strokeStyle = cell.stress >= 0.5 ? '#ef4444' : '#d97706';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(tx + 5 + h * 4, ty + 3);
    ctx.lineTo(tx + 16, ty + 16);
    ctx.lineTo(tx + 11, ty + 29);
    ctx.moveTo(tx + 16, ty + 16);
    ctx.lineTo(tx + 27, ty + 21);
    ctx.stroke();
    ctx.lineWidth = 1;
  }

  _drawExtractionTile(ctx, tx, ty, simTime) {
    // Timbered & iron-grated mine elevator hoist shaft
    ctx.fillStyle = '#1c1813';
    ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);

    ctx.fillStyle = '#2b241c';
    ctx.fillRect(tx + 3, ty + 3, TILE_SIZE - 6, TILE_SIZE - 6);

    ctx.strokeStyle = '#524538';
    ctx.beginPath();
    for (let x = 7; x <= 25; x += 4) {
      ctx.moveTo(tx + x + 0.5, ty + 5);
      ctx.lineTo(tx + x + 0.5, ty + TILE_SIZE - 5);
    }
    ctx.moveTo(tx + 5, ty + 10.5);
    ctx.lineTo(tx + TILE_SIZE - 5, ty + 10.5);
    ctx.moveTo(tx + 5, ty + TILE_SIZE - 10.5);
    ctx.lineTo(tx + TILE_SIZE - 5, ty + TILE_SIZE - 10.5);
    ctx.stroke();

    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tx + 2, ty + 2, TILE_SIZE - 4, TILE_SIZE - 4);
    ctx.lineWidth = 1;

    const pulse = 0.65 + 0.35 * Math.sin(simTime * 3.2);
    ctx.fillStyle = `rgba(251, 191, 36, ${pulse.toFixed(3)})`;
    ctx.fillRect(tx + 3, ty + 3, 4, 4);
    ctx.fillRect(tx + TILE_SIZE - 7, ty + 3, 4, 4);
    ctx.fillRect(tx + 3, ty + TILE_SIZE - 7, 4, 4);
    ctx.fillRect(tx + TILE_SIZE - 7, ty + TILE_SIZE - 7, 4, 4);
  }

  _drawHydraulicBulkheadTile(ctx, tx, ty, cell, simTime) {
    ctx.fillStyle = '#0d131c';
    ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(tx + 1, ty + 13, TILE_SIZE - 2, 6);

    const closedRatio = clamp(1 - (cell.gateProgress || 0), 0, 1);
    const leafWidth = Math.round((TILE_SIZE * 0.5 - 1) * closedRatio);

    if (leafWidth > 1) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(tx + 1, ty + 2, leafWidth, TILE_SIZE - 4);
      ctx.fillStyle = '#475569';
      ctx.fillRect(tx + 2, ty + 4, Math.max(1, leafWidth - 3), 5);
      ctx.fillRect(tx + 2, ty + TILE_SIZE - 9, Math.max(1, leafWidth - 3), 5);

      const rightX = tx + TILE_SIZE - 1 - leafWidth;
      ctx.fillStyle = '#334155';
      ctx.fillRect(rightX, ty + 2, leafWidth, TILE_SIZE - 4);
      ctx.fillStyle = '#475569';
      ctx.fillRect(rightX + 1, ty + 4, Math.max(1, leafWidth - 3), 5);
      ctx.fillRect(rightX + 1, ty + TILE_SIZE - 9, Math.max(1, leafWidth - 3), 5);

      ctx.strokeStyle = cell.telegraphIntensity > 0 ? '#f59e0b' : '#64748b';
      ctx.strokeRect(tx + 1.5, ty + 2.5, Math.max(1, leafWidth - 1), TILE_SIZE - 5);
      ctx.strokeRect(rightX + 0.5, ty + 2.5, Math.max(1, leafWidth - 1), TILE_SIZE - 5);
    }

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(tx, ty, 3, TILE_SIZE);
    ctx.fillRect(tx + TILE_SIZE - 3, ty, 3, TILE_SIZE);

    let ledColor = '#ef4444';
    if (cell.telegraphIntensity > 0) {
      ledColor = Math.sin(simTime * 18) > 0 ? '#f59e0b' : '#78350f';
    } else if (cell.gateOpen) {
      ledColor = '#10b981';
    }
    ctx.fillStyle = ledColor;
    ctx.fillRect(tx + 1, ty + TILE_SIZE * 0.5 - 2, 2, 4);
    ctx.fillRect(tx + TILE_SIZE - 3, ty + TILE_SIZE * 0.5 - 2, 2, 4);
  }

  _drawSupportPillarTile(ctx, tx, ty, cell) {
    if (cell.destroyed) {
      ctx.fillStyle = '#261b12';
      ctx.fillRect(tx + 6, ty + 9, 18, 4);
      ctx.fillRect(tx + 9, ty + 18, 14, 4);
      ctx.fillStyle = '#475569';
      ctx.fillRect(tx + 14, ty + 13, 6, 5);
      return;
    }

    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(tx + 6, ty + 7, TILE_SIZE - 10, TILE_SIZE - 10);

    if (cell.braced) {
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(tx + 4, ty + 4);
      ctx.lineTo(tx + TILE_SIZE - 4, ty + TILE_SIZE - 4);
      ctx.moveTo(tx + TILE_SIZE - 4, ty + 4);
      ctx.lineTo(tx + 4, ty + TILE_SIZE - 4);
      ctx.stroke();
      ctx.lineWidth = 1;
    }

    ctx.fillStyle = '#5c3c22';
    ctx.fillRect(tx + 6, ty + 6, TILE_SIZE - 12, TILE_SIZE - 12);
    ctx.fillStyle = '#785130';
    ctx.fillRect(tx + 8, ty + 8, TILE_SIZE - 16, 4);

    ctx.strokeStyle = cell.braced ? '#34d399' : '#94a3b8';
    ctx.lineWidth = cell.braced ? 2 : 1.5;
    ctx.strokeRect(tx + 6.5, ty + 6.5, TILE_SIZE - 13, TILE_SIZE - 13);
    ctx.lineWidth = 1;

    ctx.fillStyle = cell.braced ? '#34d399' : '#cbd5e1';
    ctx.fillRect(tx + 8, ty + 8, 2, 2);
    ctx.fillRect(tx + TILE_SIZE - 10, ty + 8, 2, 2);
    ctx.fillRect(tx + 8, ty + TILE_SIZE - 10, 2, 2);
    ctx.fillRect(tx + TILE_SIZE - 10, ty + TILE_SIZE - 10, 2, 2);
  }

  _drawArticulatedRescuer(ctx, player, pos, hud, simTime) {
    const angle = player.aimAngle || 0;
    const isMoving = Boolean(player.moving);
    const stride = isMoving ? Math.sin(player.stepPhase || 0) : 0;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.beginPath();
    if (typeof ctx.ellipse === 'function') {
      ctx.ellipse(pos.x, pos.y + 4, player.radius * 0.95, player.radius * 0.58, 0, 0, Math.PI * 2);
    } else {
      ctx.arc(pos.x, pos.y + 3, player.radius * 0.85, 0, Math.PI * 2);
    }
    ctx.fill();

    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(angle);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-3 + stride * 4, -8, 6, 4);
    ctx.fillRect(-3 - stride * 4, 4, 6, 4);

    const o2Critical = hud && hud.alerts && hud.alerts.criticalOxygen;
    ctx.fillStyle = '#334155';
    ctx.fillRect(-10, -6, 5, 12);
    ctx.fillStyle = o2Critical
      ? (Math.sin(simTime * 14) > 0 ? '#ef4444' : '#7f1d1d')
      : '#0ea5e9';
    ctx.fillRect(-9, -4, 3, 3);
    ctx.fillRect(-9, 1, 3, 3);

    ctx.fillStyle = '#c2410c';
    ctx.fillRect(-3 - stride * 1.5, -9, 7, 4);
    ctx.fillRect(-3 + stride * 1.5, 5, 7, 4);

    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#64748b';
    ctx.fillRect(5, 2, 5, 3);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(9, 2.5, 2, 2);

    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(0.5, 0, 5.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#b45309';
    ctx.fillRect(-2, -1.5, 4, 3);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(5, -2.5, 3.5, 5);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(7.5, -2, 2.2, 4);

    ctx.restore();
  }

  _drawWavingMiner(ctx, worker, pos, player, simTime) {
    const isTrapped = worker.state === WORKER_STATES.TRAPPED;
    const isFollowing = worker.state === WORKER_STATES.FOLLOWING;
    const isStabilized =
      worker.state === WORKER_STATES.STABILIZED || worker.state === WORKER_STATES.EXTRACTED;

    if (isFollowing && player) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
      ctx.lineWidth = 1.4;
      if (typeof ctx.setLineDash === 'function') {
        ctx.setLineDash([4, 4]);
      }
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.lineTo(player.x, player.y);
      ctx.stroke();
      ctx.restore();
    }

    if (worker.beaconPulse > 0) {
      const ringR = worker.radius + (1 - worker.beaconPulse) * 26;
      ctx.strokeStyle = worker.panicked
        ? `rgba(239, 68, 68, ${(worker.beaconPulse * 0.85).toFixed(3)})`
        : `rgba(245, 158, 11, ${(worker.beaconPulse * 0.65).toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1;
    }

    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.arc(pos.x, pos.y + 3, worker.radius * 0.85, 0, Math.PI * 2);
    ctx.fill();

    let vestColor = '#ea580c';
    let hatColor = '#facc15';
    if (isFollowing) {
      vestColor = '#0284c7';
      hatColor = '#bae6fd';
    } else if (isStabilized) {
      vestColor = '#059669';
      hatColor = '#6ee7b7';
    } else if (worker.panicked) {
      vestColor = '#dc2626';
    }

    if (isTrapped) {
      const waveRate = worker.panicked ? 14 : 5.2;
      const waveA = Math.sin(simTime * waveRate + worker.spawnX * 0.1) * (worker.panicked ? 4.5 : 3.2);
      const waveB = Math.cos(simTime * waveRate + worker.spawnY * 0.1) * (worker.panicked ? 4.5 : 2.5);

      ctx.strokeStyle = vestColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(pos.x - 4, pos.y - 1);
      ctx.lineTo(pos.x - 10, pos.y - 6 + waveA);
      ctx.moveTo(pos.x + 4, pos.y - 1);
      ctx.lineTo(pos.x + 10, pos.y - 6 + waveB);
      ctx.stroke();
      ctx.lineWidth = 1;
    }

    ctx.fillStyle = vestColor;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, worker.radius * 0.85, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = hatColor;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y - 1, worker.radius * 0.56, 0, Math.PI * 2);
    ctx.fill();

    if (isTrapped) {
      const ledOn = worker.beaconPulse > 0.45 || (worker.panicked && Math.sin(simTime * 16) > 0);
      ctx.fillStyle = ledOn ? (worker.panicked ? '#ef4444' : '#fef08a') : '#78350f';
      ctx.fillRect(pos.x - 1.5, pos.y - 5, 3, 2.5);
    }

    if (worker.panicked && isTrapped) {
      ctx.fillStyle = '#fca5a5';
      ctx.font = 'bold 11px "Cascadia Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('!', pos.x, pos.y - 20);
      ctx.textAlign = 'left';
    }
  }

  _renderWorldParticles(ctx) {
    for (const p of this.particles) {
      if (p.kind === 'smoke_puff') {
        ctx.fillStyle = `rgba(168, 153, 132, ${p.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'dust_fall') {
        ctx.fillStyle = `rgba(${p.color}, ${p.alpha.toFixed(3)})`;
        ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size * 1.4);
      } else if (p.kind === 'rubble_chunk') {
        ctx.save();
        ctx.translate(p.x, p.y - p.z * 0.45);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size * 0.85);
        ctx.restore();
      }
    }
  }

  _renderPostLightEffects(ctx) {
    // High-contrast spark bursts glow clearly across dim cave lighting
    for (const p of this.particles) {
      if (p.kind !== 'spark') continue;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(p.prevX, p.prevY);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    ctx.lineWidth = 1;
  }

  _renderEntities(ctx, { player, workers, hazards, oxygen, hud, alpha, simTime }) {
    for (const am of this._ambientMotes) {
      const mx = ((am.baseX + am.speedX * simTime) % this.width + this.width) % this.width;
      const my = ((am.baseY + am.speedY * simTime) % this.height + this.height) % this.height;
      const shimmer = 0.16 + 0.12 * Math.sin(simTime * 2 + am.phase);
      ctx.fillStyle = `rgba(226, 232, 240, ${shimmer.toFixed(3)})`;
      ctx.fillRect(mx, my, am.size, am.size);
    }

    if (oxygen) {
      for (const c of oxygen.getCanisters()) {
        if (c.collected) {
          if (c.collectFlash > 0) {
            ctx.strokeStyle = `rgba(34, 211, 238, ${c.collectFlash.toFixed(3)})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(c.x, c.y, c.radius + (1 - c.collectFlash) * 20, 0, Math.PI * 2);
            ctx.stroke();
            ctx.lineWidth = 1;
          }
          continue;
        }
        ctx.fillStyle = '#0891b2';
        ctx.fillRect(c.x - 5, c.y - 7, 10, 14);
        ctx.fillStyle = '#67e8f9';
        ctx.fillRect(c.x - 3, c.y - 5, 3, 7);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(c.x - 5, c.y - 2, 10, 2);
        ctx.strokeStyle = '#cffafe';
        ctx.strokeRect(c.x - 5.5, c.y - 7.5, 11, 15);
      }
    }

    if (hazards) {
      for (const m of hazards.getDustMotes()) {
        ctx.fillStyle = `rgba(214, 198, 169, ${m.alpha.toFixed(3)})`;
        ctx.fillRect(m.x - m.size * 0.5, m.y - m.size * 0.5, m.size, m.size);
      }

      for (const b of hazards.getActiveHazards()) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();

        const drawY = b.y - (b.z || 0) * 0.4;
        ctx.fillStyle = b.lethal ? '#9a3412' : '#78716c';
        ctx.beginPath();
        ctx.arc(b.x, drawY, b.radius * 0.88, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = b.lethal ? '#fdba74' : '#d6d3d1';
        ctx.fillRect(b.x - 3, drawY - 4, 4, 3);
        ctx.strokeStyle = b.lethal ? '#fb923c' : '#a8a29e';
        ctx.stroke();
      }
    }

    this._renderWorldParticles(ctx);

    if (workers) {
      for (const w of workers.getWorkers()) {
        if (w.state === WORKER_STATES.LOST) continue;
        const pos = typeof w.getRenderPosition === 'function' ? w.getRenderPosition(alpha) : w;
        this._drawWavingMiner(ctx, w, pos, player, simTime);
      }
    }

    if (player) {
      const pos = typeof player.getRenderPosition === 'function' ? player.getRenderPosition(alpha) : player;
      this._drawArticulatedRescuer(ctx, player, pos, hud, simTime);
    }
  }

  _buildOffscreenDarknessMask({
    playerPos,
    aimAngle,
    tileMap,
    visibility,
    workers,
    oxygen,
    hud,
    simTime,
  }) {
    const lctx = this.lightCtx;
    if (!lctx) {
      return;
    }

    lctx.save();
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, this.width, this.height);

    const criticalDarkBoost = hud && hud.alerts && hud.alerts.criticalOxygen ? 0.03 : 0;
    const baseDark = this.lightingProfile ? this.lightingProfile.darknessAlpha : 0.85;
    lctx.fillStyle = `rgba(6, 5, 4, ${clamp(baseDark + criticalDarkBoost, 0.65, 0.995).toFixed(3)})`;
    lctx.fillRect(0, 0, this.width, this.height);

    lctx.globalCompositeOperation = 'destination-out';

    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        const mem = this.exploredTiles[row * GRID_COLS + col];
        if (mem > 0.01) {
          lctx.fillStyle = `rgba(255, 255, 255, ${mem.toFixed(3)})`;
          lctx.fillRect(col * TILE_SIZE, row * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        }
      }
    }

    const lanternScale = this.lightingProfile ? this.lightingProfile.lanternRadiusScale : 1.0;
    const workerGlowScale = this.lightingProfile ? this.lightingProfile.workerGlowScale : 1.0;
    const lanterns = this._getExtractionLanternPoints(tileMap);
    for (let i = 0; i < lanterns.length; i++) {
      const lp = lanterns[i];
      const isExtraction = lp.kind === 'extraction';
      const pulse = 0.92 + 0.08 * Math.sin(simTime * 2.8 + i);
      const radius = (isExtraction ? 112 : 68) * lanternScale * pulse;
      const peak = isExtraction ? 0.94 : 0.62;
      const mid = isExtraction ? 0.55 : 0.30;
      const grad = lctx.createRadialGradient(lp.x, lp.y, 6, lp.x, lp.y, radius);
      grad.addColorStop(0, `rgba(255, 255, 255, ${peak})`);
      grad.addColorStop(0.45, `rgba(255, 255, 255, ${mid})`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      lctx.fillStyle = grad;
      lctx.beginPath();
      lctx.arc(lp.x, lp.y, radius, 0, Math.PI * 2);
      lctx.fill();
    }

    if (workers) {
      for (const w of workers.getWorkers()) {
        if (w.state === WORKER_STATES.LOST || w.state === WORKER_STATES.EXTRACTED) continue;

        let baseRadius = 32;
        let peakAlpha = 0.45;

        if (w.state === WORKER_STATES.TRAPPED) {
          const pulseBoost = w.beaconPulse || 0;
          baseRadius = ((w.panicked ? 38 : 30) + pulseBoost * 24) * workerGlowScale;
          peakAlpha = ((w.panicked ? 0.56 : 0.4) + pulseBoost * 0.38) * Math.min(1, workerGlowScale + 0.25);
        } else if (w.state === WORKER_STATES.FOLLOWING) {
          baseRadius = 40;
          peakAlpha = 0.65;
        } else if (w.state === WORKER_STATES.STABILIZED) {
          baseRadius = 42;
          peakAlpha = 0.62;
        }

        const wGrad = lctx.createRadialGradient(w.x, w.y, 4, w.x, w.y, baseRadius);
        wGrad.addColorStop(0, `rgba(255, 255, 255, ${clamp(peakAlpha, 0, 0.95).toFixed(3)})`);
        wGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        lctx.fillStyle = wGrad;
        lctx.beginPath();
        lctx.arc(w.x, w.y, baseRadius, 0, Math.PI * 2);
        lctx.fill();
      }
    }

    if (oxygen) {
      for (const c of oxygen.getCanisters()) {
        if (c.collected) continue;
        const r = 20 + Math.sin(c.pulsePhase) * 4;
        const cGrad = lctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, r);
        cGrad.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
        cGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        lctx.fillStyle = cGrad;
        lctx.beginPath();
        lctx.arc(c.x, c.y, r, 0, Math.PI * 2);
        lctx.fill();
      }
    }

    if (playerPos && visibility) {
      const ambientR = visibility.ambientRadius + 8;
      if (visibility.ambientPolygon && visibility.ambientPolygon.length > 2) {
        lctx.save();
        lctx.beginPath();
        for (let i = 0; i < visibility.ambientPolygon.length; i++) {
          const pt = visibility.ambientPolygon[i];
          const dx = pt.x - playerPos.x;
          const dy = pt.y - playerPos.y;
          const len = Math.hypot(dx, dy);
          const padX = len > 0 ? pt.x + (dx / len) * 6 : pt.x;
          const padY = len > 0 ? pt.y + (dy / len) * 6 : pt.y;
          if (i === 0) lctx.moveTo(padX, padY);
          else lctx.lineTo(padX, padY);
        }
        lctx.closePath();
        lctx.clip();

        const aGrad = lctx.createRadialGradient(
          playerPos.x,
          playerPos.y,
          6,
          playerPos.x,
          playerPos.y,
          ambientR
        );
        aGrad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
        aGrad.addColorStop(0.65, 'rgba(255, 255, 255, 0.65)');
        aGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        lctx.fillStyle = aGrad;
        lctx.beginPath();
        lctx.arc(playerPos.x, playerPos.y, ambientR, 0, Math.PI * 2);
        lctx.fill();
        lctx.restore();
      }

      if (visibility.conePolygon && visibility.conePolygon.length > 2) {
        lctx.save();
        lctx.beginPath();
        lctx.moveTo(playerPos.x, playerPos.y);
        for (let i = 1; i < visibility.conePolygon.length; i++) {
          const pt = visibility.conePolygon[i];
          const dx = pt.x - playerPos.x;
          const dy = pt.y - playerPos.y;
          const len = Math.hypot(dx, dy);
          const pad = pt.hit && len > 0 ? WALL_FACE_ILLUMINATION_PAD : 0;
          const vx = len > 0 ? pt.x + (dx / len) * pad : pt.x;
          const vy = len > 0 ? pt.y + (dy / len) * pad : pt.y;
          lctx.lineTo(vx, vy);
        }
        lctx.closePath();
        lctx.clip();

        const flicker =
          hud && hud.alerts && hud.alerts.criticalIntegrity
            ? 0.92 + 0.08 * Math.sin(simTime * 37)
            : 1.0;

        const coneR = visibility.range + WALL_FACE_ILLUMINATION_PAD;
        const cGrad = lctx.createRadialGradient(
          playerPos.x,
          playerPos.y,
          8,
          playerPos.x,
          playerPos.y,
          coneR
        );
        cGrad.addColorStop(0, `rgba(255, 255, 255, ${flicker.toFixed(3)})`);
        cGrad.addColorStop(0.55, `rgba(255, 255, 255, ${(0.82 * flicker).toFixed(3)})`);
        cGrad.addColorStop(0.85, `rgba(255, 255, 255, ${(0.35 * flicker).toFixed(3)})`);
        cGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        lctx.fillStyle = cGrad;
        lctx.beginPath();
        lctx.arc(playerPos.x, playerPos.y, coneR, aimAngle - visibility.fov, aimAngle + visibility.fov);
        lctx.lineTo(playerPos.x, playerPos.y);
        lctx.closePath();
        lctx.fill();
        lctx.restore();
      }
    }

    lctx.restore();
  }

  _renderColoredLightBlooms(ctx, { playerPos, tileMap, visibility, workers, oxygen, simTime }) {
    const lanternScale = this.lightingProfile ? this.lightingProfile.lanternRadiusScale : 1.0;
    const lanterns = this._getExtractionLanternPoints(tileMap);
    for (let i = 0; i < lanterns.length; i++) {
      const lp = lanterns[i];
      const isExtraction = lp.kind === 'extraction';
      const pulse = 0.9 + 0.1 * Math.sin(simTime * 2.8 + i);
      const r = (isExtraction ? 96 : 64) * lanternScale * pulse;
      const peakA = isExtraction ? 0.24 : 0.16;
      const midA = isExtraction ? 0.10 : 0.07;
      const grad = ctx.createRadialGradient(lp.x, lp.y, 4, lp.x, lp.y, r);
      grad.addColorStop(0, `rgba(245, 158, 11, ${peakA})`);
      grad.addColorStop(0.5, `rgba(217, 119, 6, ${midA})`);
      grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (playerPos && visibility && visibility.conePolygon && visibility.conePolygon.length > 2) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(playerPos.x, playerPos.y);
      for (let i = 1; i < visibility.conePolygon.length; i++) {
        const pt = visibility.conePolygon[i];
        ctx.lineTo(pt.x, pt.y);
      }
      ctx.closePath();
      const bGrad = ctx.createRadialGradient(
        playerPos.x,
        playerPos.y,
        6,
        playerPos.x,
        playerPos.y,
        visibility.range
      );
      bGrad.addColorStop(0, 'rgba(254, 240, 138, 0.12)');
      bGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = bGrad;
      ctx.fill();
      ctx.restore();
    }

    if (workers) {
      for (const w of workers.getWorkers()) {
        if (w.state !== WORKER_STATES.TRAPPED) continue;
        const pulse = w.beaconPulse || 0;
        const r = 24 + pulse * 26;
        const alpha = (w.panicked ? 0.16 : 0.1) + pulse * 0.22;
        const color = w.panicked ? '239, 68, 68' : '245, 158, 11';
        const dGrad = ctx.createRadialGradient(w.x, w.y, 2, w.x, w.y, r);
        dGrad.addColorStop(0, `rgba(${color}, ${alpha.toFixed(3)})`);
        dGrad.addColorStop(1, `rgba(${color}, 0)`);
        ctx.fillStyle = dGrad;
        ctx.beginPath();
        ctx.arc(w.x, w.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (oxygen) {
      for (const c of oxygen.getCanisters()) {
        if (c.collected) continue;
        const r = 18 + Math.sin(c.pulsePhase) * 3;
        const gGrad = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, r);
        gGrad.addColorStop(0, 'rgba(34, 211, 238, 0.18)');
        gGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
        ctx.fillStyle = gGrad;
        ctx.beginPath();
        ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  _renderSonarThroughDarkness(ctx, sonar) {
    if (sonar) {
      for (const hl of sonar.getHighlightedTiles()) {
        const tx = hl.col * TILE_SIZE;
        const ty = hl.row * TILE_SIZE;
        if (hl.severity === 'red') {
          ctx.fillStyle = `rgba(239, 68, 68, ${(hl.alpha * 0.42).toFixed(3)})`;
          ctx.strokeStyle = `rgba(248, 113, 113, ${(hl.alpha * 0.85).toFixed(3)})`;
        } else if (hl.severity === 'amber' || hl.severity === 'amber_dim') {
          const factor = hl.severity === 'amber' ? 0.34 : 0.18;
          ctx.fillStyle = `rgba(245, 158, 11, ${(hl.alpha * factor).toFixed(3)})`;
          ctx.strokeStyle = `rgba(251, 191, 36, ${(hl.alpha * 0.72).toFixed(3)})`;
        } else {
          ctx.fillStyle = `rgba(56, 189, 248, ${(hl.alpha * 0.14).toFixed(3)})`;
          ctx.strokeStyle = `rgba(56, 189, 248, ${(hl.alpha * 0.42).toFixed(3)})`;
        }
        ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
        ctx.strokeRect(tx + 0.5, ty + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
      }

      for (const rw of sonar.getRevealedWorkers()) {
        const strokeColor = rw.panicked
          ? `rgba(248, 113, 113, ${rw.alpha.toFixed(3)})`
          : `rgba(56, 189, 248, ${rw.alpha.toFixed(3)})`;
        ctx.strokeStyle = strokeColor;
        ctx.fillStyle = rw.panicked
          ? `rgba(239, 68, 68, ${(rw.alpha * 0.26).toFixed(3)})`
          : `rgba(56, 189, 248, ${(rw.alpha * 0.24).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(rw.x, rw.y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(rw.x - 4, rw.y);
        ctx.lineTo(rw.x + 4, rw.y);
        ctx.moveTo(rw.x, rw.y - 4);
        ctx.lineTo(rw.x, rw.y + 4);
        ctx.stroke();
        ctx.lineWidth = 1;
      }

      for (const wave of sonar.getActiveWaves()) {
        ctx.strokeStyle = `rgba(56, 189, 248, ${(wave.alpha * 0.85).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(wave.x, wave.y, wave.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 1;
      }
    }

    // Multi-ring sonar & distress ripple rings
    for (const r of this.rippleRings) {
      if (r.delay > 0) continue;
      ctx.strokeStyle = `rgba(${r.color}, ${(r.alpha * 0.85).toFixed(3)})`;
      ctx.lineWidth = r.lineWidth;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.lineWidth = 1;
  }

  _renderDiegeticWorldUi(ctx, { player, workers, tileMap, hud, alpha, simTime }) {
    // 1. Diegetic world-space progress rings & rescue prompts around workers (above darkness!)
    if (workers) {
      for (const w of workers.getWorkers()) {
        if (w.state === WORKER_STATES.LOST || w.state === WORKER_STATES.EXTRACTED) continue;
        const pos = typeof w.getRenderPosition === 'function' ? w.getRenderPosition(alpha) : w;

        if (w.state === WORKER_STATES.TRAPPED) {
          const dist = player ? Math.hypot(w.x - player.x, w.y - player.y) : Infinity;
          const inRange = dist <= w.radius + 38;

          if (w.stabilizeProgress > 0) {
            const ringR = w.radius + 7;
            // Background track ring
            ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
            ctx.lineWidth = 3.5;
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, ringR, 0, Math.PI * 2);
            ctx.stroke();

            // Active glowing stabilization progress arc
            ctx.strokeStyle = '#34d399';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(
              pos.x,
              pos.y,
              ringR,
              -Math.PI * 0.5,
              -Math.PI * 0.5 + Math.PI * 2 * clamp(w.stabilizeProgress, 0, 1)
            );
            ctx.stroke();
            ctx.lineWidth = 1;

            ctx.font = 'bold 9px "Cascadia Mono", Consolas, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillStyle = '#a7f3d0';
            ctx.fillText(`${Math.round(w.stabilizeProgress * 100)}%`, pos.x, pos.y - ringR - 3);
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
          } else if (inRange) {
            const pulse = 0.65 + 0.35 * Math.sin(simTime * 7);
            ctx.strokeStyle = `rgba(56, 189, 248, ${pulse.toFixed(3)})`;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, w.radius + 6, 0, Math.PI * 2);
            ctx.stroke();
            ctx.lineWidth = 1;

            ctx.font = 'bold 9px "Cascadia Mono", Consolas, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillStyle = '#bae6fd';
            ctx.fillText(
              w.rescueMode === 'beacon_stabilize' ? '[E] STABILIZE' : '[E] RESCUE',
              pos.x,
              pos.y - w.radius - 8
            );
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
          }
        } else if (w.state === WORKER_STATES.FOLLOWING) {
          // Subtle emerald/cyan tethered escort ring
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, w.radius + 4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.lineWidth = 1;
        }
      }
    }

    // 2. Diegetic [E] brace ring on nearby unbraced support pillar
    if (player && tileMap) {
      for (const cell of tileMap.findTilesByType(TILE_TYPES.PILLAR)) {
        if (cell.destroyed || cell.braced) continue;
        const center = tileMap.tileToWorldCenter(cell.col, cell.row);
        if (Math.hypot(center.x - player.x, center.y - player.y) <= 48) {
          ctx.strokeStyle = 'rgba(52, 211, 153, 0.72)';
          ctx.strokeRect(cell.col * TILE_SIZE + 3.5, cell.row * TILE_SIZE + 3.5, TILE_SIZE - 7, TILE_SIZE - 7);
          ctx.font = 'bold 9px "Cascadia Mono", Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillStyle = '#6ee7b7';
          ctx.fillText('[E] BRACE', center.x, cell.row * TILE_SIZE - 1);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          break;
        }
      }
    }

    // 3. Diegetic extraction lift pulse ring when carrying workers or all workers rescued
    if (tileMap && hud && (hud.carryingCount > 0 || (hud.alerts && hud.alerts.allRescued))) {
      const pulse = 0.45 + 0.55 * Math.abs(Math.sin(simTime * 4.5));
      for (const cell of tileMap.findTilesByType(TILE_TYPES.EXTRACTION)) {
        const center = tileMap.tileToWorldCenter(cell.col, cell.row);
        ctx.strokeStyle = `rgba(52, 211, 153, ${(0.85 * pulse).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(center.x, center.y, 14 + pulse * 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.lineWidth = 1;
    }
  }

  _drawWorkerIcon(ctx, x, y, status, simTime) {
    // Crisp 10x11 hard-hat silhouette icon for HUD worker counter
    let fill = '#475569';
    let rim = '#64748b';
    if (status === 'rescued') {
      fill = '#10b981';
      rim = '#6ee7b7';
    } else if (status === 'carrying') {
      fill = '#0ea5e9';
      rim = '#bae6fd';
    } else if (status === 'trapped') {
      const pulse = 0.7 + 0.3 * Math.sin(simTime * 4);
      fill = `rgba(245, 158, 11, ${pulse.toFixed(3)})`;
      rim = '#fde68a';
    }

    ctx.fillStyle = fill;
    ctx.fillRect(x, y + 4, 8, 6);
    ctx.fillStyle = rim;
    ctx.fillRect(x + 1, y, 6, 4);
  }

  _renderHudAndOverlays(ctx, hud, inputSnapshot, { simTime, workers = null, hazards = null, muted = false, selectedLevel = 1 }) {
    const isPlayable = hud.mode === GAME_STATES.PLAYING || hud.mode === GAME_STATES.STAGE_SHIFT_WARNING;
    if (isPlayable && inputSnapshot && inputSnapshot.mouse && inputSnapshot.mouse.inside) {
      const mx = Math.round(inputSnapshot.mouse.x);
      const my = Math.round(inputSnapshot.mouse.y);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(mx - 6, my + 0.5);
      ctx.lineTo(mx + 6, my + 0.5);
      ctx.moveTo(mx + 0.5, my - 6);
      ctx.lineTo(mx + 0.5, my + 6);
      ctx.stroke();
    }

    // --- TOP HUD BAR (sits cleanly inside 32px top border row: y=2..30) ---
    const crimsonTimer = hud.remainingTime < 15;
    const crimsonPulse = crimsonTimer ? 0.55 + 0.45 * Math.abs(Math.sin(simTime * 8)) : 0;

    ctx.fillStyle = 'rgba(7, 10, 16, 0.90)';
    ctx.fillRect(8, 2, this.width - 16, 28);
    ctx.strokeStyle =
      hud.mode === GAME_STATES.STAGE_SHIFT_WARNING || crimsonTimer
        ? `rgba(239, 68, 68, ${(0.65 + 0.35 * Math.abs(Math.sin(simTime * 8))).toFixed(3)})`
        : '#243042';
    ctx.strokeRect(8.5, 2.5, this.width - 17, 27);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    // 1. Level (01/12 - 12/12) & Sector Name
    const lvlStr = `${String(hud.currentLevelIndex).padStart(2, '0')}/${String(hud.totalLevels).padStart(2, '0')}`;
    ctx.font = 'bold 12px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = '#f59e0b';
    ctx.fillText(`LVL ${lvlStr}`, 18, 16);

    ctx.font = '11px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`${hud.sectorCode} · ${hud.levelName.toUpperCase()}`, 96, 16);

    // 2. Trapped Workers Rescued (X / Y + icons)
    const workerList = workers && typeof workers.getWorkers === 'function' ? workers.getWorkers() : [];
    const totalW = Math.max(hud.totalWorkers || 0, workerList.length);
    const iconsStartX = 362;
    const maxIcons = Math.min(totalW, 8);
    for (let i = 0; i < maxIcons; i++) {
      let iconStatus = i < hud.rescuedCount ? 'rescued' : i < hud.rescuedCount + hud.carryingCount ? 'carrying' : 'trapped';
      if (workerList[i]) {
        const w = workerList[i];
        if (w.state === WORKER_STATES.EXTRACTED || w.state === WORKER_STATES.STABILIZED) iconStatus = 'rescued';
        else if (w.state === WORKER_STATES.FOLLOWING) iconStatus = 'carrying';
        else iconStatus = 'trapped';
      }
      this._drawWorkerIcon(ctx, iconsStartX + i * 12, 11, iconStatus, simTime);
    }

    const countTextX = iconsStartX + maxIcons * 12 + 8;
    ctx.font = 'bold 12px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = hud.alerts?.allRescued ? '#34d399' : '#e2e8f0';
    ctx.fillText(`RESCUED ${hud.rescuedCount}/${hud.totalWorkers}`, countTextX, 16);

    // 3. Countdown Timer (pulsing crimson under 15s)
    const timerBoxX = 636;
    const timerBoxW = 152;
    if (crimsonTimer) {
      ctx.fillStyle = `rgba(185, 28, 28, ${(0.22 + 0.25 * crimsonPulse).toFixed(3)})`;
      ctx.fillRect(timerBoxX, 4, timerBoxW, 24);
      ctx.strokeStyle = `rgba(239, 68, 68, ${(0.6 + 0.4 * crimsonPulse).toFixed(3)})`;
      ctx.strokeRect(timerBoxX + 0.5, 4.5, timerBoxW - 1, 23);
    }

    ctx.font = 'bold 13px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = crimsonTimer
      ? `rgba(254, 165, 165, ${(0.65 + 0.35 * crimsonPulse).toFixed(3)})`
      : hud.remainingTime < 30
        ? '#f59e0b'
        : '#38bdf8';
    ctx.fillText(`AIR ${formatClock(hud.remainingTime)}`, timerBoxX + 6, 16);

    // Mini air/O2 fill bar inside timer pod
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(timerBoxX + 102, 13, 42, 6);
    ctx.fillStyle = crimsonTimer ? '#dc2626' : hud.remainingTime < 30 ? '#f59e0b' : '#38bdf8';
    ctx.fillRect(timerBoxX + 102, 13, Math.round(42 * hud.timeRatio), 6);

    // Score on top-right
    ctx.textAlign = 'right';
    ctx.font = 'bold 12px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`SCORE ${String(hud.score).padStart(5, '0')}`, this.width - 18, 16);
    ctx.textAlign = 'left';

    // --- BOTTOM HUD BAR (sits cleanly inside 32px bottom border row: y=610..638) ---
    ctx.fillStyle = 'rgba(7, 10, 16, 0.90)';
    ctx.fillRect(8, this.height - 30, this.width - 16, 28);
    ctx.strokeStyle = '#243042';
    ctx.strokeRect(8.5, this.height - 29.5, this.width - 17, 27);

    const botY = this.height - 16;

    // 4. Sonar Charge Meter
    const sonarCharge = hud.sonarMaxCooldown > 0
      ? clamp(1 - hud.sonarCooldown / hud.sonarMaxCooldown, 0, 1)
      : 1;
    const sonarHighFatigue = hazards && hazards.sonarFatigue > 1.35;
    ctx.font = 'bold 11px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = hud.sonarReady ? (sonarHighFatigue ? '#f59e0b' : '#38bdf8') : '#94a3b8';
    ctx.fillText('SONAR [SPACE]', 18, botY);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(114, this.height - 20, 96, 8);
    ctx.fillStyle = hud.sonarReady ? (sonarHighFatigue ? '#f59e0b' : '#38bdf8') : '#0284c7';
    ctx.fillRect(114, this.height - 20, Math.round(96 * sonarCharge), 8);
    ctx.strokeStyle = '#334155';
    ctx.strokeRect(114.5, this.height - 19.5, 95, 7);

    ctx.font = '11px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = hud.sonarReady ? '#bae6fd' : '#64748b';
    ctx.fillText(
      hud.sonarReady ? (sonarHighFatigue ? 'HOT' : 'READY') : `${hud.sonarCooldown.toFixed(1)}s`,
      218,
      botY
    );

    // 5. Structural Stability Gauge
    const intCritical = hud.structuralIntegrity <= 25;
    const intLow = hud.structuralIntegrity <= 50;
    ctx.font = 'bold 11px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = intCritical ? '#f87171' : intLow ? '#fbbf24' : '#e2e8f0';
    ctx.fillText('STABILITY', 284, botY);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(354, this.height - 20, 108, 8);
    ctx.fillStyle = intCritical ? '#dc2626' : intLow ? '#f59e0b' : '#34d399';
    ctx.fillRect(354, this.height - 20, Math.round(108 * hud.integrityRatio), 8);
    ctx.strokeStyle = '#334155';
    ctx.strokeRect(354.5, this.height - 19.5, 107, 7);

    ctx.font = 'bold 11px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = intCritical ? '#fca5a5' : '#cbd5e1';
    ctx.fillText(`${Math.round(hud.structuralIntegrity)}%`, 470, botY);

    // Objective & keybinds on bottom-right (plenty of clearance past x=530)
    ctx.textAlign = 'right';
    ctx.font = '11px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = hud.alerts?.allRescued ? '#34d399' : '#788496';
    const muteTag = muted ? '[M] MUTED' : '[M] AUDIO';
    ctx.fillText(
      hud.alerts?.allRescued
        ? `ALL ACCOUNTED — EXTRACT | ${muteTag} [P] PAUSE [R] RESET`
        : `[WASD] MOVE [E] RESCUE/BRACE ${muteTag} [P] PAUSE [R] RESET`,
      this.width - 18,
      botY
    );
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    if (hud.mode === GAME_STATES.STAGE_SHIFT_WARNING) {
      const blink = 0.25 + 0.25 * Math.abs(Math.sin(simTime * 10));
      ctx.fillStyle = `rgba(239, 68, 68, ${blink.toFixed(3)})`;
      ctx.fillRect(14, 34, this.width - 28, 24);
      ctx.strokeStyle = '#ef4444';
      ctx.strokeRect(14.5, 34.5, this.width - 29, 23);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fecaca';
      ctx.font = 'bold 12px "Cascadia Mono", Consolas, monospace';
      ctx.fillText(
        `TECTONIC SHIFT WARNING: ${hud.stageShift.description} (${hud.stageShift.countdown.toFixed(1)}s)`,
        this.width * 0.5,
        40
      );
      ctx.textAlign = 'left';
    }

    if (hud.mode === GAME_STATES.TITLE) {
      this._renderTitleOverlay(ctx, hud, simTime, selectedLevel);
    } else if (hud.mode === GAME_STATES.LEVEL_BRIEFING) {
      this._renderBriefingBanner(ctx, hud, simTime);
    } else if (hud.mode === GAME_STATES.LEVEL_COMPLETE) {
      this._renderModalBox(
        ctx,
        '#34d399',
        `SECTOR ${hud.currentLevelIndex} EVACUATED`,
        `SCORE: ${hud.score}   ·   INTEGRITY: ${Math.round(hud.structuralIntegrity)}%`,
        'PRESS [ENTER], [SPACE], OR CLICK FOR NEXT SECTOR  |  [R] REPLAY'
      );
    } else if (hud.mode === GAME_STATES.GAME_OVER) {
      const cause = hud.failureReason === FAILURE_REASONS.SUFFOCATED ? 'SUFFOCATED' : 'COLLAPSED';
      this._renderModalBox(
        ctx,
        '#ef4444',
        `MISSION FAILED // ${cause}`,
        hud.failureDetail || 'Subterranean collapse terminated extraction',
        'PRESS [R] FOR INSTANT RETRY  |  [ENTER] FOR BRIEFING'
      );
    } else if (hud.mode === GAME_STATES.VICTORY) {
      this._renderModalBox(
        ctx,
        '#34d399',
        'ALL 12 SECTORS EVACUATED',
        `FINAL SCORE: ${hud.score}   ·   BEST: ${hud.bestScore}`,
        'PRESS [ENTER] OR CLICK TO RETURN TO TITLE'
      );
    }

    if (hud.paused) {
      ctx.fillStyle = 'rgba(4, 6, 10, 0.72)';
      ctx.fillRect(0, 0, this.width, this.height);
      this._renderModalBox(
        ctx,
        '#f59e0b',
        'SYSTEM PAUSED',
        'SIMULATION HALTED',
        'PRESS [P] TO RESUME  |  [R] INSTANT RETRY'
      );
    }
  }

  getTitleLayout() {
    const bw = 740;
    const bh = 408;
    const bx = (this.width - bw) * 0.5;
    const by = (this.height - bh) * 0.5 + 4;

    const pillW = 50;
    const pillH = 28;
    const pillGap = 6;
    const totalStripW = 12 * pillW + 11 * pillGap;
    const stripX = (this.width - totalStripW) * 0.5;
    const stripY = by + 236;

    const pills = [];
    for (let i = 0; i < 12; i++) {
      pills.push({
        level: i + 1,
        x: stripX + i * (pillW + pillGap),
        y: stripY,
        w: pillW,
        h: pillH,
      });
    }

    const ctaButton = {
      x: (this.width - 390) * 0.5,
      y: by + 340,
      w: 390,
      h: 40,
    };

    return {
      box: { x: bx, y: by, w: bw, h: bh },
      pills,
      ctaButton,
    };
  }

  _wrapTextLines(ctx, text, maxWidth) {
    const raw = String(text || '').trim();
    if (!raw) {
      return [];
    }
    const words = raw.split(/\s+/);
    const lines = [];
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) {
      lines.push(current);
    }
    return lines;
  }

  _renderTitleBackdropPreview(ctx, simTime) {
    ctx.fillStyle = 'rgba(10, 8, 6, 0.42)';
    ctx.fillRect(0, 32, this.width, this.height - 64);

    // Sweeping ambient headlamp scan across preview mine cavern geometry
    const beamX = this.width * (0.5 + 0.34 * Math.sin(simTime * 0.55));
    const beamY = this.height * (0.5 + 0.16 * Math.cos(simTime * 0.42));
    const grad = ctx.createRadialGradient(beamX, beamY, 16, beamX, beamY, 260);
    grad.addColorStop(0, 'rgba(245, 158, 11, 0.22)');
    grad.addColorStop(0.55, 'rgba(180, 120, 60, 0.09)');
    grad.addColorStop(1, 'rgba(10, 8, 6, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(beamX, beamY, 260, 0, Math.PI * 2);
    ctx.fill();
  }

  _renderTitleOverlay(ctx, hud, simTime, selectedLevel = 1) {
    const { box, pills, ctaButton } = this.getTitleLayout();
    const activeLevel = clamp(selectedLevel || hud.currentLevelIndex || 1, 1, hud.totalLevels || 12);

    ctx.fillStyle = 'rgba(8, 6, 5, 0.50)';
    ctx.fillRect(0, 32, this.width, this.height - 64);

    // Main terminal panel
    ctx.fillStyle = 'rgba(16, 13, 10, 0.92)';
    ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1);
    ctx.lineWidth = 1;

    // Top accent bar
    ctx.fillStyle = 'rgba(245, 158, 11, 0.12)';
    ctx.fillRect(box.x + 1, box.y + 1, box.w - 2, 74);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 30px "Cascadia Mono", Consolas, monospace';
    ctx.fillText('MINE RESCUE', this.width * 0.5, box.y + 16);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '12px "Cascadia Mono", Consolas, monospace';
    ctx.fillText(
      'ADVENTURE G0144 CORE  ·  TACTICAL SUBTERRANEAN EXTRACTION',
      this.width * 0.5,
      box.y + 52
    );

    // Controls Legend Panel
    const legendX = box.x + 28;
    const legendY = box.y + 88;
    const legendW = box.w - 56;
    const legendH = 104;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(legendX, legendY, legendW, legendH);
    ctx.strokeStyle = '#1e293b';
    ctx.strokeRect(legendX + 0.5, legendY + 0.5, legendW - 1, legendH - 1);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 11px "Cascadia Mono", Consolas, monospace';
    ctx.fillText('FIELD CONTROLS LEGEND', this.width * 0.5, legendY + 10);

    const legendRows = [
      ['[WASD / ARROWS] MOVE RESCUER', '[MOUSE / MOVE] AIM HEADLAMP'],
      ['[SPACE] SEISMIC SONAR PING', '[E] RESCUE MINER / BRACE PILLAR'],
      ['[P / ESC] PAUSE   [M] AUDIO', '[R] INSTANT SECTOR RETRY'],
    ];
    ctx.font = '11px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = '#e2e8f0';
    for (let r = 0; r < legendRows.length; r++) {
      const rowY = legendY + 32 + r * 22;
      ctx.textAlign = 'right';
      ctx.fillText(legendRows[r][0], this.width * 0.5 - 24, rowY);
      ctx.textAlign = 'left';
      ctx.fillText(legendRows[r][1], this.width * 0.5 + 24, rowY);
    }

    // 1-12 Quick-Select Level Switcher
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px "Cascadia Mono", Consolas, monospace';
    ctx.fillText(
      'QUICK-SELECT SECTOR ([1–9], [0/-/=] 10–12, [◄ ►], OR CLICK)',
      this.width * 0.5,
      box.y + 210
    );

    for (const pill of pills) {
      const selected = pill.level === activeLevel;
      ctx.fillStyle = selected ? '#f59e0b' : 'rgba(30, 41, 59, 0.92)';
      ctx.fillRect(pill.x, pill.y, pill.w, pill.h);
      ctx.strokeStyle = selected ? '#fef3c7' : '#334155';
      ctx.lineWidth = selected ? 1.6 : 1;
      ctx.strokeRect(pill.x + 0.5, pill.y + 0.5, pill.w - 1, pill.h - 1);
      ctx.lineWidth = 1;

      ctx.fillStyle = selected ? '#090d14' : '#cbd5e1';
      ctx.font = selected ? 'bold 13px "Cascadia Mono", Consolas, monospace' : '12px "Cascadia Mono", Consolas, monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(pill.level).padStart(2, '0'), pill.x + pill.w * 0.5, pill.y + pill.h * 0.5);
    }
    ctx.textBaseline = 'top';

    // Selected Sector Preview Metadata Line
    const sectorCode = hud.sectorCode || `S-${String(activeLevel).padStart(2, '0')}`;
    const sectorTitle = (hud.levelName || 'Sector').toUpperCase();
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 13px "Cascadia Mono", Consolas, monospace';
    ctx.fillText(
      `SECTOR ${sectorCode}: ${sectorTitle}   ·   ${hud.totalWorkers} MINERS   ·   ${Math.round(hud.maxTime)}s O2   ·   ${hud.difficultyLabel}`,
      this.width * 0.5,
      box.y + 278
    );

    if (hud.briefingNote) {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '11px "Cascadia Mono", Consolas, monospace';
      const lines = this._wrapTextLines(ctx, hud.briefingNote, box.w - 72);
      ctx.fillText(lines[0] || '', this.width * 0.5, box.y + 300);
      if (lines[1]) {
        ctx.fillText(lines[1], this.width * 0.5, box.y + 315);
      }
    }

    // Launch CTA button
    const btnPulse = 0.86 + 0.14 * Math.sin(simTime * 4.5);
    ctx.fillStyle = `rgba(245, 158, 11, ${(0.22 * btnPulse).toFixed(3)})`;
    ctx.fillRect(ctaButton.x, ctaButton.y, ctaButton.w, ctaButton.h);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(ctaButton.x + 0.5, ctaButton.y + 0.5, ctaButton.w - 1, ctaButton.h - 1);
    ctx.lineWidth = 1;

    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 14px "Cascadia Mono", Consolas, monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `PRESS [ENTER] TO START SECTOR ${String(activeLevel).padStart(2, '0')}`,
      this.width * 0.5,
      ctaButton.y + ctaButton.h * 0.5
    );
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
  }

  _renderBriefingBanner(ctx, hud, simTime) {
    ctx.fillStyle = 'rgba(4, 6, 10, 0.72)';
    ctx.fillRect(0, 32, this.width, this.height - 64);

    const bw = 690;
    const bh = 228;
    const bx = (this.width - bw) * 0.5;
    const by = (this.height - bh) * 0.5 + 6;

    ctx.fillStyle = 'rgba(11, 16, 24, 0.96)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
    ctx.lineWidth = 1;

    ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.fillRect(bx + 1, by + 1, bw - 2, 30);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#7dd3fc';
    ctx.font = 'bold 11px "Cascadia Mono", Consolas, monospace';
    ctx.fillText(
      `TACTICAL BRIEFING  //  SECTOR ${String(hud.currentLevelIndex).padStart(2, '0')} OF ${String(hud.totalLevels).padStart(2, '0')}`,
      this.width * 0.5,
      by + 10
    );

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 26px "Cascadia Mono", Consolas, monospace';
    ctx.fillText(
      `SECTOR ${hud.sectorCode}: ${hud.levelName.toUpperCase()}`,
      this.width * 0.5,
      by + 44
    );

    ctx.font = 'bold 12px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(
      `TRAPPED MINERS: ${hud.totalWorkers}   ·   OXYGEN: ${Math.round(hud.maxTime)}s   ·   DIFFICULTY: ${hud.difficultyLabel}`,
      this.width * 0.5,
      by + 82
    );

    // Objective box
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(bx + 32, by + 108, bw - 64, 52);
    ctx.strokeStyle = '#1e293b';
    ctx.strokeRect(bx + 32.5, by + 108.5, bw - 65, 51);

    ctx.font = '12px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = '#cbd5e1';
    const noteLines = this._wrapTextLines(ctx, hud.briefingNote || 'Locate trapped miners and return to the extraction lift.', bw - 92);
    if (noteLines.length <= 1) {
      ctx.fillText(noteLines[0] || '', this.width * 0.5, by + 128);
    } else {
      ctx.fillText(noteLines[0], this.width * 0.5, by + 118);
      ctx.fillText(noteLines.slice(1).join(' '), this.width * 0.5, by + 138);
    }

    // Crisp 2-second auto-deploy progress bar
    const duration = typeof hud.briefingDuration === 'number' && hud.briefingDuration > 0 ? hud.briefingDuration : 2.0;
    const elapsed = clamp(hud.stateElapsed || 0, 0, duration);
    const ratio = clamp(elapsed / duration, 0, 1);
    const remaining = Math.max(0, duration - elapsed);

    const barX = bx + 44;
    const barY = by + 174;
    const barW = bw - 88;
    const barH = 8;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(barX, barY, Math.round(barW * ratio), barH);
    ctx.strokeStyle = '#334155';
    ctx.strokeRect(barX + 0.5, barY + 0.5, barW - 1, barH - 1);

    const promptPulse = 0.78 + 0.22 * Math.sin(simTime * 8);
    ctx.fillStyle = `rgba(248, 250, 252, ${promptPulse.toFixed(3)})`;
    ctx.font = 'bold 12px "Cascadia Mono", Consolas, monospace';
    ctx.fillText(
      `DEPLOYING IN ${remaining.toFixed(1)}s  ·  [SPACE / ENTER] DEPLOY NOW  ·  [R] INSTANT RETRY`,
      this.width * 0.5,
      by + 194
    );
    ctx.textAlign = 'left';
  }

  _renderModalBox(ctx, accent, title, subtitle, prompt, detailNote = '') {
    ctx.fillStyle = 'rgba(4, 6, 10, 0.76)';
    ctx.fillRect(0, 62, this.width, this.height - 62);

    const bw = 660;
    const bh = detailNote ? 186 : 160;
    const bx = (this.width - bw) * 0.5;
    const by = (this.height - bh) * 0.5 + 14;

    ctx.fillStyle = 'rgba(11, 16, 24, 0.96)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
    ctx.lineWidth = 1;

    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = 'bold 26px "Cascadia Mono", Consolas, monospace';
    ctx.fillText(title, this.width * 0.5, by + 30);

    ctx.font = '13px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(subtitle, this.width * 0.5, by + 76);

    if (detailNote) {
      ctx.font = '12px "Cascadia Mono", Consolas, monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(detailNote, this.width * 0.5, by + 108);
    }

    ctx.font = '13px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(prompt, this.width * 0.5, by + (detailNote ? 144 : 114));
    ctx.textAlign = 'left';
  }

  render(
    ctx,
    {
      alpha = 1,
      simTime = 0,
      tileMap = null,
      player = null,
      workers = null,
      hazards = null,
      oxygen = null,
      sonar = null,
      hud = null,
      inputSnapshot = null,
      muted = false,
      selectedLevel = 1,
    } = {}
  ) {
    if (!ctx) {
      return;
    }

    let shakeX = this.shakeOffset.x;
    let shakeY = this.shakeOffset.y;
    if (shakeX === 0 && shakeY === 0 && hazards && hazards.cameraShake > 0.01) {
      shakeX = Math.sin(simTime * 59) * hazards.cameraShake * 5;
      shakeY = Math.cos(simTime * 71) * hazards.cameraShake * 5;
    }

    ctx.save();
    if (shakeX !== 0 || shakeY !== 0) {
      ctx.translate(shakeX, shakeY);
    }

    // Layer 1: Textured bedrock strata & subterranean tile art
    this._renderFloorAndWalls(ctx, tileMap, simTime);

    // Layer 2: Ambient & hazard dust motes, canisters, boulders, rubble explosions, miners, rescuer
    this._renderEntities(ctx, { player, workers, hazards, oxygen, hud, alpha, simTime });

    // Layer 3: Dynamic headlamp raycast visibility & offscreen darkness masking
    const isGameplay =
      hud && (hud.mode === GAME_STATES.PLAYING || hud.mode === GAME_STATES.STAGE_SHIFT_WARNING);

    let visibility = null;
    let playerPos = null;
    const aimAngle = player ? player.aimAngle || 0 : 0;

    if (player) {
      playerPos = typeof player.getRenderPosition === 'function'
        ? player.getRenderPosition(alpha)
        : { x: player.x, y: player.y };

      visibility = computeHeadlampVisibility(playerPos.x, playerPos.y, aimAngle, tileMap, {
        fov: this.lightingProfile.headlampFov,
        range: this.lightingProfile.headlampRange,
        rayCount: 44,
        ambientRadius: this.lightingProfile.ambientRadius,
      });
      this._lastVisibility = visibility;

      if (isGameplay) {
        this._updateExploredMemory(visibility, sonar);
      }
    }

    if (isGameplay && this.lightCtx && this.lightCanvas) {
      this._buildOffscreenDarknessMask({
        playerPos,
        aimAngle,
        tileMap,
        visibility,
        workers,
        oxygen,
        hud,
        simTime,
      });
      const prevSmooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.lightCanvas, 0, 0);
      ctx.imageSmoothingEnabled = prevSmooth;

      this._renderColoredLightBlooms(ctx, {
        playerPos,
        tileMap,
        visibility,
        workers,
        oxygen,
        simTime,
      });
    } else if (isGameplay) {
      ctx.fillStyle = 'rgba(3, 5, 10, 0.55)';
      ctx.fillRect(0, 0, this.width, this.height);
    } else if (hud && hud.mode === GAME_STATES.TITLE) {
      this._renderTitleBackdropPreview(ctx, simTime);
    }

    // Layer 4: Spark bursts, sonar silhouettes/ripples, and diegetic world-space rescue UI
    if (isGameplay) {
      this._renderPostLightEffects(ctx);
      this._renderSonarThroughDarkness(ctx, sonar);
      this._renderDiegeticWorldUi(ctx, { player, workers, tileMap, hud, alpha, simTime });
    }

    ctx.restore();

    // Layer 5: Diegetic top/bottom HUD bars & screen overlays
    if (hud) {
      this._renderHudAndOverlays(ctx, hud, inputSnapshot, {
        simTime,
        workers,
        hazards,
        muted,
        selectedLevel,
      });
    }
  }
}

    return { DEFAULT_LIGHTING_PROFILE, GameRenderer };
  })();

  // === js/main.js ===
  const __mod_main = (function () {
const { GAME_STATES, BRIEFING_AUTO_DURATION, GameStateMachine } = __mod_state;
const { TILE_TYPES, GRID_PIXEL_WIDTH, GRID_PIXEL_HEIGHT, TileMap } = __mod_tilemap;
const { PlayerRescuer } = __mod_player;
const { findNearestBraceablePillar } = __mod_collision;
const { WorkerManager } = __mod_workers;
const { HazardManager } = __mod_hazards;
const { OxygenPressureSystem } = __mod_oxygen;
const { SonarSystem, SONAR_DEFAULT_COOLDOWN } = __mod_sonar;
const { GameRenderer } = __mod_renderer;
const { MineAudioSynth } = __mod_synth;
const { TOTAL_LEVELS, getLevelConfig, buildLevelTileMap } = __mod_levels;
const LOGICAL_WIDTH = GRID_PIXEL_WIDTH;
const LOGICAL_HEIGHT = GRID_PIXEL_HEIGHT;
const FIXED_HZ = 60;
const FIXED_DT = 1 / FIXED_HZ;
const MAX_FRAME_DT = 0.1;
const MAX_FIXED_STEPS_PER_FRAME = 6;
const MAX_DPR = 3;

const STEP_EPSILON = 1e-9;

const DEFAULT_BINDINGS = Object.freeze({
  up: Object.freeze(['KeyW', 'ArrowUp']),
  down: Object.freeze(['KeyS', 'ArrowDown']),
  left: Object.freeze(['KeyA', 'ArrowLeft']),
  right: Object.freeze(['KeyD', 'ArrowRight']),
  sonar: Object.freeze(['Space']),
  extract: Object.freeze(['KeyE']),
  restart: Object.freeze(['KeyR']),
  pause: Object.freeze(['KeyP', 'Escape']),
  confirm: Object.freeze(['Enter']),
  mute: Object.freeze(['KeyM']),
});

const EDGE_ACTIONS = Object.freeze(['sonar', 'extract', 'restart', 'pause', 'confirm', 'mute']);

const PREVENT_DEFAULT_CODES = new Set([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

function isEditableTarget(target) {
  if (!target || typeof target !== 'object') {
    return false;
  }
  const tag = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target.isContentEditable);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Tracks responsive keyboard and pointer input with edge-triggered latches
 * designed to survive variable frame rates without losing taps across fixed steps.
 */
class InputController {
  constructor(bindings = DEFAULT_BINDINGS) {
    this.bindings = bindings;
    this.codeToActions = new Map();

    for (const [action, codes] of Object.entries(this.bindings)) {
      for (const code of codes) {
        if (!this.codeToActions.has(code)) {
          this.codeToActions.set(code, []);
        }
        this.codeToActions.get(code).push(action);
      }
    }

    this.keysDown = new Set();
    this.queuedActions = new Set();
    this.queuedTitleNav = [];

    this.mouse = {
      x: LOGICAL_WIDTH * 0.5,
      y: LOGICAL_HEIGHT * 0.5,
      inside: false,
      hasMoved: false,
      leftDown: false,
      rightDown: false,
      leftPressed: false,
      rightPressed: false,
    };

    this._cleanupFns = [];
    this._attachedCanvas = null;
  }

  attach(targetWindow, targetCanvas, targetDocument = null) {
    this.detach();
    this._attachedCanvas = targetCanvas || null;

    if (targetWindow && typeof targetWindow.addEventListener === 'function') {
      const onKeyDown = (event) => this.handleKeyDown(event);
      const onKeyUp = (event) => this.handleKeyUp(event);
      const onBlur = () => this.clearAll();

      targetWindow.addEventListener('keydown', onKeyDown);
      targetWindow.addEventListener('keyup', onKeyUp);
      targetWindow.addEventListener('blur', onBlur);

      this._cleanupFns.push(() => {
        targetWindow.removeEventListener('keydown', onKeyDown);
        targetWindow.removeEventListener('keyup', onKeyUp);
        targetWindow.removeEventListener('blur', onBlur);
      });
    }

    if (targetDocument && typeof targetDocument.addEventListener === 'function') {
      const onVisibilityChange = () => {
        if (targetDocument.visibilityState === 'hidden') {
          this.clearAll();
        }
      };

      targetDocument.addEventListener('visibilitychange', onVisibilityChange);
      this._cleanupFns.push(() => {
        targetDocument.removeEventListener('visibilitychange', onVisibilityChange);
      });
    }

    if (targetCanvas && typeof targetCanvas.addEventListener === 'function') {
      const onMouseMove = (event) => this.handlePointerMove(event, targetCanvas);
      const onMouseDown = (event) => this.handlePointerDown(event, targetCanvas);
      const onMouseUp = (event) => this.handlePointerUp(event, targetCanvas);
      const onMouseLeave = () => {
        this.mouse.inside = false;
      };
      const onContextMenu = (event) => {
        if (typeof event.preventDefault === 'function') {
          event.preventDefault();
        }
      };

      targetCanvas.addEventListener('mousemove', onMouseMove);
      targetCanvas.addEventListener('mousedown', onMouseDown);
      targetCanvas.addEventListener('mouseup', onMouseUp);
      targetCanvas.addEventListener('mouseleave', onMouseLeave);
      targetCanvas.addEventListener('contextmenu', onContextMenu);

      if (targetWindow && typeof targetWindow.addEventListener === 'function') {
        const onWindowMouseUp = (event) => this.handlePointerUp(event, targetCanvas);
        targetWindow.addEventListener('mouseup', onWindowMouseUp);
        this._cleanupFns.push(() => {
          targetWindow.removeEventListener('mouseup', onWindowMouseUp);
        });
      }

      this._cleanupFns.push(() => {
        targetCanvas.removeEventListener('mousemove', onMouseMove);
        targetCanvas.removeEventListener('mousedown', onMouseDown);
        targetCanvas.removeEventListener('mouseup', onMouseUp);
        targetCanvas.removeEventListener('mouseleave', onMouseLeave);
        targetCanvas.removeEventListener('contextmenu', onContextMenu);
      });
    }
  }

  detach() {
    while (this._cleanupFns.length > 0) {
      const cleanup = this._cleanupFns.pop();
      cleanup();
    }
    this._attachedCanvas = null;
    this.clearAll();
  }

  clearAll() {
    this.keysDown.clear();
    this.queuedActions.clear();
    this.queuedTitleNav = [];
    this.mouse.leftDown = false;
    this.mouse.rightDown = false;
    this.mouse.leftPressed = false;
    this.mouse.rightPressed = false;
  }

  handleKeyDown(event) {
    if (!event || isEditableTarget(event.target)) {
      return;
    }

    const code = event.code;
    if (PREVENT_DEFAULT_CODES.has(code) && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }

    if (!code) {
      return;
    }

    const wasDown = this.keysDown.has(code);
    this.keysDown.add(code);

    if (!event.repeat && !wasDown) {
      const actions = this.codeToActions.get(code);
      if (actions) {
        for (const action of actions) {
          if (EDGE_ACTIONS.includes(action)) {
            this.queuedActions.add(action);
          }
        }
      }

      if (code === 'ArrowLeft' || code === 'KeyA' || code === 'BracketLeft') {
        this.queuedTitleNav.push({ type: 'prev' });
      } else if (code === 'ArrowRight' || code === 'KeyD' || code === 'BracketRight') {
        this.queuedTitleNav.push({ type: 'next' });
      } else if (code === 'Minus' || code === 'NumpadSubtract') {
        this.queuedTitleNav.push({ type: 'direct', value: 11 });
      } else if (code === 'Equal' || code === 'NumpadAdd') {
        this.queuedTitleNav.push({ type: 'direct', value: 12 });
      } else if (/^(Digit|Numpad)[0-9]$/.test(code)) {
        const digit = Number(code.slice(-1));
        this.queuedTitleNav.push({ type: 'digit', value: digit });
      }
    }
  }

  handleKeyUp(event) {
    if (!event || !event.code) {
      return;
    }
    this.keysDown.delete(event.code);
  }

  updatePointerCoordinates(event, canvas = this._attachedCanvas) {
    if (!event || !canvas || typeof canvas.getBoundingClientRect !== 'function') {
      return;
    }

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }

    const normX = (event.clientX - rect.left) / rect.width;
    const normY = (event.clientY - rect.top) / rect.height;

    this.mouse.x = clamp(normX * LOGICAL_WIDTH, 0, LOGICAL_WIDTH);
    this.mouse.y = clamp(normY * LOGICAL_HEIGHT, 0, LOGICAL_HEIGHT);
    this.mouse.inside = normX >= 0 && normX <= 1 && normY >= 0 && normY <= 1;
    this.mouse.hasMoved = true;
  }

  handlePointerMove(event, canvas) {
    this.updatePointerCoordinates(event, canvas);
  }

  handlePointerDown(event, canvas) {
    this.updatePointerCoordinates(event, canvas);
    if (canvas && typeof canvas.focus === 'function') {
      canvas.focus({ preventScroll: true });
    }
    if (event.button === 0) {
      if (!this.mouse.leftDown) {
        this.mouse.leftPressed = true;
      }
      this.mouse.leftDown = true;
    } else if (event.button === 2) {
      if (!this.mouse.rightDown) {
        this.mouse.rightPressed = true;
      }
      this.mouse.rightDown = true;
    }
  }

  handlePointerUp(event) {
    if (!event) {
      return;
    }
    if (event.button === 0) {
      this.mouse.leftDown = false;
    } else if (event.button === 2) {
      this.mouse.rightDown = false;
    }
  }

  isActionHeld(action) {
    const codes = this.bindings[action];
    if (!codes) {
      return false;
    }
    for (const code of codes) {
      if (this.keysDown.has(code)) {
        return true;
      }
    }
    return false;
  }

  getMovementVector() {
    const rawX = (this.isActionHeld('right') ? 1 : 0) - (this.isActionHeld('left') ? 1 : 0);
    const rawY = (this.isActionHeld('down') ? 1 : 0) - (this.isActionHeld('up') ? 1 : 0);
    const magnitude = Math.hypot(rawX, rawY);

    if (magnitude === 0) {
      return { x: 0, y: 0, rawX: 0, rawY: 0, moving: false };
    }

    return {
      x: rawX / magnitude,
      y: rawY / magnitude,
      rawX,
      rawY,
      moving: true,
    };
  }

  consumeTickInput() {
    const move = this.getMovementVector();
    const sonarPressed = this.queuedActions.has('sonar');
    const extractPressed = this.queuedActions.has('extract');
    const restartPressed = this.queuedActions.has('restart');
    const pausePressed = this.queuedActions.has('pause');
    const confirmPressed = this.queuedActions.has('confirm');
    const mutePressed = this.queuedActions.has('mute');
    const titleNav = this.queuedTitleNav.length > 0 ? this.queuedTitleNav.splice(0) : [];

    this.queuedActions.clear();

    const mouseSnapshot = {
      x: this.mouse.x,
      y: this.mouse.y,
      inside: this.mouse.inside,
      hasMoved: this.mouse.hasMoved,
      leftDown: this.mouse.leftDown,
      rightDown: this.mouse.rightDown,
      leftPressed: this.mouse.leftPressed,
      rightPressed: this.mouse.rightPressed,
    };

    this.mouse.leftPressed = false;
    this.mouse.rightPressed = false;

    return {
      move,
      sonarPressed,
      sonarHeld: this.isActionHeld('sonar'),
      extractPressed,
      extractHeld: this.isActionHeld('extract'),
      restartPressed,
      pausePressed,
      confirmPressed,
      mutePressed,
      titleNav,
      mouse: mouseSnapshot,
    };
  }

  peekState() {
    return {
      move: this.getMovementVector(),
      sonarHeld: this.isActionHeld('sonar'),
      extractHeld: this.isActionHeld('extract'),
      queuedActions: Array.from(this.queuedActions),
      mouse: { ...this.mouse },
    };
  }
}

/**
 * Deterministic fixed-timestep accumulator loop with dt clamping
 * to eliminate spiral-of-death frame stalls.
 */
class FixedTimestepLoop {
  constructor({
    fixedDt = FIXED_DT,
    maxFrameDt = MAX_FRAME_DT,
    maxStepsPerFrame = MAX_FIXED_STEPS_PER_FRAME,
    onFixedUpdate = () => {},
    onRender = () => {},
    requestFrame = null,
    cancelFrame = null,
    now = null,
  } = {}) {
    this.fixedDt = fixedDt;
    this.maxFrameDt = maxFrameDt;
    this.maxStepsPerFrame = maxStepsPerFrame;
    this.onFixedUpdate = onFixedUpdate;
    this.onRender = onRender;

    this._requestFrame =
      requestFrame ||
      ((cb) => (typeof window !== 'undefined' ? window.requestAnimationFrame(cb) : 0));
    this._cancelFrame =
      cancelFrame ||
      ((id) => {
        if (typeof window !== 'undefined') {
          window.cancelAnimationFrame(id);
        }
      });
    this._now =
      now ||
      (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));

    this.running = false;
    this.rafId = null;
    this.lastTimestampMs = null;
    this.accumulator = 0;
    this.tickCount = 0;
    this.simTime = 0;
    this.fps = 60;
    this.lastRawDt = 0;
    this.lastClampedDt = 0;

    this._boundFrame = (ts) => {
      if (!this.running) {
        return;
      }
      this.step(ts);
      if (this.running) {
        this.rafId = this._requestFrame(this._boundFrame);
      }
    };
  }

  start() {
    if (this.running) {
      return;
    }
    this.running = true;
    this.lastTimestampMs = null;
    this.rafId = this._requestFrame(this._boundFrame);
  }

  stop() {
    this.running = false;
    if (this.rafId !== null) {
      this._cancelFrame(this.rafId);
      this.rafId = null;
    }
    this.lastTimestampMs = null;
  }

  resetClock() {
    this.lastTimestampMs = null;
    this.accumulator = 0;
    this.lastRawDt = 0;
    this.lastClampedDt = 0;
  }

  advanceBy(deltaSeconds) {
    const baseMs = this.lastTimestampMs === null ? 0 : this.lastTimestampMs;
    if (this.lastTimestampMs === null) {
      this.lastTimestampMs = baseMs;
    }
    return this.step(baseMs + deltaSeconds * 1000);
  }

  step(timestampMs) {
    if (!Number.isFinite(timestampMs)) {
      return {
        rawDt: 0,
        clampedDt: 0,
        steps: 0,
        alpha: this.accumulator / this.fixedDt,
        tickCount: this.tickCount,
        simTime: this.simTime,
      };
    }

    if (this.lastTimestampMs === null) {
      this.lastTimestampMs = timestampMs;
      this.onRender({
        alpha: 0,
        fixedDt: this.fixedDt,
        tickCount: this.tickCount,
        simTime: this.simTime,
        fps: this.fps,
        lastRawDt: 0,
        lastClampedDt: 0,
      });
      return {
        rawDt: 0,
        clampedDt: 0,
        steps: 0,
        alpha: 0,
        tickCount: this.tickCount,
        simTime: this.simTime,
      };
    }

    const rawDt = Math.max(0, (timestampMs - this.lastTimestampMs) / 1000);
    this.lastTimestampMs = timestampMs;

    const clampedDt = Math.min(rawDt, this.maxFrameDt);
    this.lastRawDt = rawDt;
    this.lastClampedDt = clampedDt;

    if (rawDt > 0.0001) {
      const instantFps = Math.min(240, 1 / rawDt);
      this.fps = this.fps * 0.9 + instantFps * 0.1;
    }

    this.accumulator += clampedDt;

    let steps = 0;
    while (this.accumulator + STEP_EPSILON >= this.fixedDt && steps < this.maxStepsPerFrame) {
      this.onFixedUpdate(this.fixedDt, this.tickCount, this.simTime);
      this.accumulator = Math.max(0, this.accumulator - this.fixedDt);
      this.tickCount += 1;
      this.simTime = this.tickCount * this.fixedDt;
      steps += 1;
    }

    if (steps >= this.maxStepsPerFrame && this.accumulator >= this.fixedDt) {
      this.accumulator = 0;
    }

    const alpha = clamp(this.accumulator / this.fixedDt, 0, 1);

    this.onRender({
      alpha,
      fixedDt: this.fixedDt,
      tickCount: this.tickCount,
      simTime: this.simTime,
      fps: this.fps,
      lastRawDt: rawDt,
      lastClampedDt: clampedDt,
    });

    return {
      rawDt,
      clampedDt,
      steps,
      alpha,
      tickCount: this.tickCount,
      simTime: this.simTime,
    };
  }
}
function configureHiDpiCanvas(canvas, ctx, windowObj = window, maxDpr = MAX_DPR) {
  const rawDpr = windowObj && Number.isFinite(windowObj.devicePixelRatio)
    ? windowObj.devicePixelRatio
    : 1;
  const dpr = clamp(rawDpr, 1, maxDpr);
  const backingWidth = Math.round(LOGICAL_WIDTH * dpr);
  const backingHeight = Math.round(LOGICAL_HEIGHT * dpr);

  if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
    canvas.width = backingWidth;
    canvas.height = backingHeight;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;

  return { dpr, backingWidth, backingHeight };
}
function createGameRuntime({
  canvas,
  windowObj = typeof window !== 'undefined' ? window : null,
  documentObj = typeof document !== 'undefined' ? document : null,
  initialMode = GAME_STATES.TITLE,
  initialLevel = null,
  createOffscreenCanvas = undefined,
  audioContextFactory = undefined,
} = {}) {
  if (!canvas) {
    throw new Error('Mine Rescue runtime requires a valid <canvas> element.');
  }

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Unable to acquire 2D canvas rendering context.');
  }

  const input = new InputController();
  input.attach(windowObj, canvas, documentObj);

  const fsm = new GameStateMachine({ initialMode });
  let tileMap = TileMap.createBlank(TILE_TYPES.EMPTY, true);
  let activeLevelConfig = null;
  const workers = new WorkerManager();
  const hazards = new HazardManager();
  const oxygen = new OxygenPressureSystem();
  const sonar = new SonarSystem();
  const synth = new MineAudioSynth(
    audioContextFactory ? { audioContextFactory } : {}
  );
  const renderer = new GameRenderer(
    createOffscreenCanvas ? { createOffscreenCanvas } : {}
  );
  const player = new PlayerRescuer({
    x: LOGICAL_WIDTH * 0.5,
    y: LOGICAL_HEIGHT * 0.5,
  });

  const actorState = {
    dpr: 1,
    restartCount: 0,
    activeSimTicks: 0,
    sonarPulse: 0,
    extractFlash: 0,
    selectedLevel: Number.isInteger(initialLevel) ? clamp(initialLevel, 1, TOTAL_LEVELS) : 1,
    _digitPrefixTimer: 0,
  };

  const applyCanvasScale = () => {
    const metrics = configureHiDpiCanvas(canvas, ctx, windowObj);
    actorState.dpr = metrics.dpr;
  };

  applyCanvasScale();

  const applyLevelEntities = (cfg) => {
    activeLevelConfig = cfg;
    tileMap = buildLevelTileMap(cfg);
    player.reset(cfg.playerSpawn.x, cfg.playerSpawn.y, cfg.playerSpawn.facingAngle || 0);
    workers.loadWorkers(cfg.workers, {
      rescueMode: cfg.rescueMode,
      stabilizeDuration: cfg.stabilizeDuration,
      autoProximityPickup: cfg.autoProximityPickup,
    });
    hazards.configure({
      stressMultiplier: cfg.stressMultiplier,
      collapseDamage: cfg.collapseDamage,
      boulderCount: cfg.boulderCount,
      chainReactionStress:
        typeof cfg.chainReactionStress === 'number' ? cfg.chainReactionStress : 0,
      chainReactionDelay:
        typeof cfg.chainReactionDelay === 'number' ? cfg.chainReactionDelay : 0.14,
      sonarStressMultiplier:
        typeof cfg.sonarStressMultiplier === 'number' ? cfg.sonarStressMultiplier : 1.0,
      sonarFatigueDecay:
        typeof cfg.sonarFatigueDecay === 'number' ? cfg.sonarFatigueDecay : 0.28,
      bulkheads: cfg.bulkheads || [],
      tectonicShifts: cfg.tectonicShifts || null,
      globalTremor: cfg.globalTremor || null,
      extractionCycle: cfg.extractionCycle || null,
    });
    hazards.reset(tileMap);
    oxygen.loadCanisters(cfg.canisters || []);
    sonar.cooldown =
      typeof cfg.sonarCooldown === 'number' ? cfg.sonarCooldown : SONAR_DEFAULT_COOLDOWN;
    sonar.reset();
    renderer.setLightingProfile(cfg.lighting || null);
    renderer.resetFog();
    renderer.resetEffects();
  };

  const loadLevel = (levelIndex, { enterBriefing = true, resetScore = false } = {}) => {
    const cfg = getLevelConfig(levelIndex);
    if (!cfg) {
      if (resetScore) {
        fsm.startNewGame(levelIndex);
      } else {
        fsm.prepareLevel(levelIndex, null, { enterBriefing });
      }
      return false;
    }

    actorState.selectedLevel = clamp(levelIndex, 1, TOTAL_LEVELS);
    applyLevelEntities(cfg);
    if (resetScore) {
      fsm.startNewGame(levelIndex, cfg);
    } else {
      fsm.prepareLevel(levelIndex, cfg, { enterBriefing });
    }
    if (!enterBriefing && fsm.mode === GAME_STATES.LEVEL_BRIEFING) {
      fsm.startPlay();
    }
    return true;
  };

  const selectTitleLevel = (levelIndex) => {
    const targetLevel = clamp(Math.round(levelIndex), 1, TOTAL_LEVELS);
    actorState.selectedLevel = targetLevel;
    const cfg = getLevelConfig(targetLevel);
    if (cfg && fsm.mode === GAME_STATES.TITLE) {
      applyLevelEntities(cfg);
      fsm.prepareLevel(targetLevel, cfg, { enterBriefing: false });
    }
    return targetLevel;
  };

  if (Number.isInteger(initialLevel)) {
    loadLevel(initialLevel, { enterBriefing: initialMode === GAME_STATES.LEVEL_BRIEFING, resetScore: true });
    if (initialMode === GAME_STATES.TITLE) {
      fsm.returnToTitle();
      selectTitleLevel(actorState.selectedLevel);
    }
  } else if (initialMode === GAME_STATES.TITLE) {
    selectTitleLevel(actorState.selectedLevel);
  }

  const unlockAudioGesture = () => {
    synth.unlock();
    if (fsm.isGameplayState()) {
      synth.startAmbientDrone();
    }
  };
  if (windowObj && typeof windowObj.addEventListener === 'function') {
    windowObj.addEventListener('keydown', unlockAudioGesture);
  }
  if (canvas && typeof canvas.addEventListener === 'function') {
    canvas.addEventListener('mousedown', unlockAudioGesture);
  }

  const resetActorPose = () => {
    tileMap.reset();
    workers.reset();
    hazards.reset(tileMap);
    oxygen.reset();
    sonar.reset();
    renderer.resetFog();
    renderer.resetEffects();
    const spawnX = activeLevelConfig ? activeLevelConfig.playerSpawn.x : LOGICAL_WIDTH * 0.5;
    const spawnY = activeLevelConfig ? activeLevelConfig.playerSpawn.y : LOGICAL_HEIGHT * 0.5;
    const spawnAngle = activeLevelConfig ? activeLevelConfig.playerSpawn.facingAngle || 0 : 0;
    player.reset(spawnX, spawnY, spawnAngle);
    actorState.sonarPulse = 0;
    actorState.extractFlash = 0;
    synth.setPaused(false);
    synth.setAmbientIntensity(0);
  };

  const performInstantRetry = () => {
    resetActorPose();
    actorState.restartCount += 1;
    fsm.retryLevel(activeLevelConfig, { skipBriefing: true });
    synth.startAmbientDrone();
  };

  const handleFixedUpdate = (dt) => {
    const tickInput = input.consumeTickInput();
    if (tickInput.mutePressed) {
      synth.toggleMute();
    }
    const advanceTriggered = tickInput.confirmPressed || tickInput.mouse.leftPressed;
    if (actorState._digitPrefixTimer > 0) {
      actorState._digitPrefixTimer = Math.max(0, actorState._digitPrefixTimer - dt);
    }

    if (fsm.mode === GAME_STATES.TITLE) {
      synth.stopAmbientDrone();

      for (const nav of tickInput.titleNav || []) {
        if (nav.type === 'prev') {
          actorState._digitPrefixTimer = 0;
          selectTitleLevel(((actorState.selectedLevel - 2 + TOTAL_LEVELS) % TOTAL_LEVELS) + 1);
        } else if (nav.type === 'next') {
          actorState._digitPrefixTimer = 0;
          selectTitleLevel((actorState.selectedLevel % TOTAL_LEVELS) + 1);
        } else if (nav.type === 'direct') {
          actorState._digitPrefixTimer = 0;
          selectTitleLevel(nav.value);
        } else if (nav.type === 'digit') {
          if (actorState._digitPrefixTimer > 0 && nav.value >= 0 && nav.value <= 2) {
            actorState._digitPrefixTimer = 0;
            selectTitleLevel(10 + nav.value);
          } else if (nav.value === 1) {
            actorState._digitPrefixTimer = 0.45;
            selectTitleLevel(1);
          } else if (nav.value === 0) {
            actorState._digitPrefixTimer = 0;
            selectTitleLevel(10);
          } else {
            actorState._digitPrefixTimer = 0;
            selectTitleLevel(nav.value);
          }
        }
      }

      let clickedPillAction = null;
      if (tickInput.mouse.leftPressed && typeof renderer.getTitleLayout === 'function') {
        const { pills } = renderer.getTitleLayout();
        const mx = tickInput.mouse.x;
        const my = tickInput.mouse.y;
        const hitPill = pills.find((p) => mx >= p.x && mx <= p.x + p.w && my >= p.y && my <= p.y + p.h);
        if (hitPill) {
          if (hitPill.level !== actorState.selectedLevel) {
            selectTitleLevel(hitPill.level);
            clickedPillAction = 'selected';
          } else {
            clickedPillAction = 'launch';
          }
        }
      }

      if (
        clickedPillAction === 'launch' ||
        (clickedPillAction !== 'selected' && (advanceTriggered || tickInput.sonarPressed))
      ) {
        synth.unlock();
        loadLevel(actorState.selectedLevel, { enterBriefing: true, resetScore: true });
      }
      fsm.tick(dt);
      return;
    }

    if (fsm.mode === GAME_STATES.LEVEL_BRIEFING) {
      fsm.tick(dt);
      const autoReady = fsm.getHudState().stateElapsed >= BRIEFING_AUTO_DURATION;
      if (tickInput.restartPressed) {
        synth.unlock();
        performInstantRetry();
      } else if (advanceTriggered || tickInput.sonarPressed || autoReady) {
        synth.unlock();
        resetActorPose();
        fsm.startPlay();
        synth.startAmbientDrone();
      }
      return;
    }

    if (fsm.mode === GAME_STATES.LEVEL_COMPLETE) {
      synth.stopAmbientDrone();
      if (tickInput.restartPressed) {
        performInstantRetry();
        return;
      }
      if (advanceTriggered || tickInput.sonarPressed) {
        const nextIdx = fsm.currentLevelIndex + 1;
        const nextCfg = getLevelConfig(nextIdx);
        const nextMode = fsm.advanceToNextLevel(nextCfg);
        if (nextMode === GAME_STATES.LEVEL_BRIEFING && nextCfg) {
          applyLevelEntities(nextCfg);
        } else {
          resetActorPose();
        }
      }
      fsm.tick(dt);
      return;
    }

    if (fsm.mode === GAME_STATES.GAME_OVER) {
      synth.stopAmbientDrone();
      if (tickInput.restartPressed) {
        performInstantRetry();
      } else if (advanceTriggered) {
        resetActorPose();
        actorState.restartCount += 1;
        fsm.retryLevel(activeLevelConfig, { skipBriefing: false });
      }
      fsm.tick(dt);
      renderer.processStepEvents(dt, { hazards, hud: fsm.getHudState() });
      return;
    }

    if (fsm.mode === GAME_STATES.VICTORY) {
      synth.stopAmbientDrone();
      if (advanceTriggered || tickInput.sonarPressed) {
        resetActorPose();
        fsm.returnToTitle();
        selectTitleLevel(1);
      }
      fsm.tick(dt);
      return;
    }

    // Active gameplay states (PLAYING, STAGE_SHIFT_WARNING)
    if (tickInput.restartPressed) {
      performInstantRetry();
      return;
    }

    if (tickInput.pausePressed) {
      const nextPaused = fsm.togglePause();
      synth.setPaused(nextPaused);
    }

    if (fsm.paused) {
      return;
    }

    synth.startAmbientDrone();

    const stepResult = fsm.tick(dt);
    if (stepResult.countdownTick !== null) {
      synth.playCountdownTick({
        remainingSeconds: stepResult.countdownTick,
        critical: stepResult.countdownTick <= 10,
      });
    }
    if (stepResult.expired) {
      if (stepResult.totalCollapse) {
        hazards.triggerTotalCollapse(tileMap, player);
        renderer.emitCollapseExplosion(player.x, player.y, 18);
        renderer.triggerDirectionalShake(0.86, 0.5, 1.0, 0.45);
        synth.playGameOver({ reason: fsm.getHudState().failureReason });
      }
      synth.stopAmbientDrone();
      return;
    }

    if (stepResult.shiftReady && !hazards.hasActiveTectonicWarning()) {
      fsm.resolveStageShift();
    }

    actorState.activeSimTicks += 1;
    player.update(dt, tickInput, tileMap);

    let pingResult = null;
    if (tickInput.sonarPressed) {
      pingResult = sonar.triggerPing(player.x, player.y, {
        tileMap,
        workers,
        hazards,
        fsm,
      });
      if (pingResult.triggered) {
        actorState.sonarPulse = 1;
        synth.playSonarPing({ excessive: Boolean(pingResult.vibrationResult?.excessive) });
      }
    } else if (actorState.sonarPulse > 0) {
      actorState.sonarPulse = Math.max(0, actorState.sonarPulse - dt * 1.6);
    }

    const hazardEvents = hazards.update(dt, { player, tileMap, fsm });
    const workerEvents = workers.update(dt, {
      player,
      tileMap,
      tickInput,
      fsm,
      hazards: hazards.getActiveHazards(),
      tremorIntensity: hazardEvents.cameraShake,
      simTime: loop.simTime,
    });
    for (const [eventKey, rescueKind] of [
      ['tethered', 'pickup'],
      ['stabilized', 'stabilized'],
      ['extracted', 'extracted'],
    ]) {
      const list = workerEvents[eventKey];
      if (list.length > 0) {
        const shifted = hazards.notifyWorkerRescue(rescueKind, tileMap, {
          fsm,
          events: hazardEvents,
          count: list.length,
        });
        hazardEvents.bulkheadShifts.push(...shifted);
        synth.playRescueChime({ kind: rescueKind });
      }
    }
    const oxygenEvents = oxygen.update(dt, { player, tileMap, fsm, hazards });
    if (oxygenEvents.collected.length > 0) {
      synth.playRescueChime({ kind: 'canister' });
    }
    sonar.update(dt, { tileMap });

    for (const creak of hazardEvents.creaks) {
      synth.playRockCrackle({ intensity: creak.intensity, volume: creak.volumeHint });
    }
    for (const tw of hazardEvents.tremorWarnings) {
      synth.playRockCrackle({ intensity: 0.75, volume: 0.6 });
    }
    if (hazardEvents.collapses.length > 0 || hazardEvents.tectonicShifts.length > 0) {
      synth.playCaveInRumble({ intensity: 1.0 });
    } else if (hazardEvents.tremorPulses.length > 0) {
      synth.playCaveInRumble({ intensity: 0.72 });
    } else if (hazardEvents.boulderImpacts.length > 0) {
      synth.playCaveInRumble({ intensity: 0.55 });
    }
    for (const bw of hazardEvents.bulkheadWarnings) {
      synth.playBulkheadShift({ warningOnly: true });
    }
    if (hazardEvents.tectonicWarnings.length > 0 || hazardEvents.extractionWarnings.length > 0) {
      synth.playBulkheadShift({ warningOnly: true });
    }
    for (const bs of hazardEvents.bulkheadShifts) {
      synth.playBulkheadShift({ warningOnly: false });
    }
    for (const es of hazardEvents.extractionShifts) {
      synth.playBulkheadShift({ warningOnly: false });
    }
    for (const beacon of workerEvents.beacons) {
      synth.playDistressBeep({ panicked: beacon.panicked, volume: beacon.volumeHint });
    }
    if (fsm.mode === GAME_STATES.LEVEL_COMPLETE) {
      synth.playRescueChime({ kind: 'extracted' });
      synth.stopAmbientDrone();
    } else if (fsm.mode === GAME_STATES.GAME_OVER) {
      synth.playGameOver({ reason: fsm.getHudState().failureReason });
      synth.stopAmbientDrone();
    } else {
      synth.setAmbientIntensity(Math.max(oxygenEvents.pressureLevel, hazardEvents.cameraShake));
    }

    renderer.processStepEvents(dt, {
      hazardEvents,
      workerEvents,
      oxygenEvents,
      pingResult,
      player,
      tileMap,
      hazards,
      sonar,
      hud: fsm.getHudState(),
    });

    if (tickInput.extractPressed) {
      actorState.extractFlash = 1;
      if (workerEvents.tethered.length === 0 && workerEvents.stabilized.length === 0) {
        const nearPillar = findNearestBraceablePillar(player, tileMap, 48);
        if (nearPillar && tileMap.bracePillar(nearPillar.cell.col, nearPillar.cell.row)) {
          renderer.emitSonarRipple(nearPillar.x, nearPillar.y, {
            maxRadius: 30,
            speed: 95,
            color: '52, 211, 153',
            lineWidth: 1.6,
          });
          synth.playBulkheadShift({ warningOnly: true });
        }
      }
    } else if (actorState.extractFlash > 0) {
      actorState.extractFlash = Math.max(0, actorState.extractFlash - dt * 2.5);
    }
  };

  const handleRender = (renderMeta) => {
    renderer.render(ctx, {
      alpha: renderMeta.alpha,
      simTime: renderMeta.simTime,
      tileMap,
      player,
      workers,
      hazards,
      oxygen,
      sonar,
      hud: fsm.getHudState(),
      inputSnapshot: input.peekState(),
      muted: synth.isMuted(),
      selectedLevel: actorState.selectedLevel,
    });
  };

  const loop = new FixedTimestepLoop({
    fixedDt: FIXED_DT,
    maxFrameDt: MAX_FRAME_DT,
    maxStepsPerFrame: MAX_FIXED_STEPS_PER_FRAME,
    onFixedUpdate: handleFixedUpdate,
    onRender: handleRender,
  });

  const onResize = () => applyCanvasScale();
  if (windowObj && typeof windowObj.addEventListener === 'function') {
    windowObj.addEventListener('resize', onResize);
  }

  let dprMediaQuery = null;
  const watchDprChange = () => {
    if (!windowObj || typeof windowObj.matchMedia !== 'function') {
      return;
    }
    if (dprMediaQuery && typeof dprMediaQuery.removeEventListener === 'function') {
      dprMediaQuery.removeEventListener('change', onDprChange);
    }
    dprMediaQuery = windowObj.matchMedia(`(resolution: ${windowObj.devicePixelRatio || 1}dppx)`);
    if (typeof dprMediaQuery.addEventListener === 'function') {
      dprMediaQuery.addEventListener('change', onDprChange);
    }
  };
  const onDprChange = () => {
    applyCanvasScale();
    watchDprChange();
  };
  watchDprChange();

  loop.start();

  return {
    loop,
    input,
    fsm,
    player,
    get tileMap() { return tileMap; },
    workers,
    hazards,
    oxygen,
    sonar,
    synth,
    renderer,
    loadLevel,
    selectLevel: selectTitleLevel,
    get selectedLevel() { return actorState.selectedLevel; },
    getState: () => {
      const hud = fsm.getHudState();
      const playerSnap = player.getSnapshot();
      return {
        ...actorState,
        probeX: playerSnap.x,
        probeY: playerSnap.y,
        facingAngle: playerSnap.facingAngle,
        player: playerSnap,
        muted: synth.isMuted(),
        mode: hud.mode,
        paused: hud.paused,
        hud,
      };
    },
    destroy: () => {
      loop.stop();
      input.detach();
      synth.destroy();
      if (windowObj && typeof windowObj.removeEventListener === 'function') {
        windowObj.removeEventListener('resize', onResize);
        windowObj.removeEventListener('keydown', unlockAudioGesture);
      }
      if (canvas && typeof canvas.removeEventListener === 'function') {
        canvas.removeEventListener('mousedown', unlockAudioGesture);
      }
      if (dprMediaQuery && typeof dprMediaQuery.removeEventListener === 'function') {
        dprMediaQuery.removeEventListener('change', onDprChange);
        dprMediaQuery = null;
      }
    },
  };
}

function boot() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  const canvas = document.getElementById('game-canvas');
  if (!canvas) {
    return;
  }
  window.__mineRescueRuntime = createGameRuntime({ canvas });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
}

    return { LOGICAL_WIDTH, LOGICAL_HEIGHT, FIXED_HZ, FIXED_DT, MAX_FRAME_DT, MAX_FIXED_STEPS_PER_FRAME, MAX_DPR, InputController, FixedTimestepLoop, configureHiDpiCanvas, createGameRuntime };
  })();

})();