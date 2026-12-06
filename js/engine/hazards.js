import { TILE_TYPES, TILE_SIZE, GRID_PIXEL_WIDTH, GRID_PIXEL_HEIGHT } from './tilemap.js';
import { GAME_STATES, FAILURE_REASONS } from './state.js';
import {
  getTilesWithinRadius,
  checkHazardOverlaps,
  checkGeometryCrush,
  resolveSolidTileCollisions,
} from './collision.js';

export const STRESS_TELEGRAPH_THRESHOLD = 0.5;
export const STRESS_COLLAPSE_THRESHOLD = 1.0;
export const STRESS_PROXIMITY_RADIUS = 46;
export const SONAR_STRESS_RADIUS = 240;
export const DEFAULT_COLLAPSE_INTEGRITY_DAMAGE = 10;

export const BULKHEAD_MODES = Object.freeze({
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
export class HazardManager {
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
        const speedRatio = clamp(speed / 185, 0, 1.25);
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
