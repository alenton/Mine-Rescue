export const GRID_COLS = 30;
export const GRID_ROWS = 20;
export const TILE_SIZE = 32;
export const GRID_PIXEL_WIDTH = GRID_COLS * TILE_SIZE;   // 960
export const GRID_PIXEL_HEIGHT = GRID_ROWS * TILE_SIZE; // 640

export const TILE_TYPES = Object.freeze({
  EMPTY: 0,
  WALL: 1,
  UNSTABLE: 2,
  WEAK_WALL: 3,
  EXTRACTION: 4,
  GATE: 5,
  PILLAR: 6,
});

export const VALID_TILE_IDS = new Set(Object.values(TILE_TYPES));

export const TILE_DEFS = Object.freeze({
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

export const TILE_CHAR_MAP = Object.freeze({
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

export function isValidTileId(tileId) {
  return Number.isInteger(tileId) && VALID_TILE_IDS.has(tileId);
}

export function getTileDefinition(tileId) {
  return TILE_DEFS[tileId] || null;
}

export function parseTileToken(token) {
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
export class TileMap {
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
