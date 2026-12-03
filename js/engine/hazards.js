import { TILE_TYPES, TILE_SIZE, GRID_PIXEL_WIDTH, GRID_PIXEL_HEIGHT } from './tilemap.js';
import { FAILURE_REASONS } from './state.js';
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

const BOULDER_GRAVITY = 680;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function deterministicHash(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Manages unstable tunnel stress accumulation, visual/audio telegraphing (0.5-0.99),
 * lethal cave-in collapses at 1.0 stress, falling boulder physics, and dust motes.
 */
export class HazardManager {
  constructor({
    stressMultiplier = 1.0,
    collapseDamage = DEFAULT_COLLAPSE_INTEGRITY_DAMAGE,
    boulderCount = 2,
    maxParticles = 240,
  } = {}) {
    this.stressMultiplier = stressMultiplier;
    this.collapseDamage = collapseDamage;
    this.boulderCount = boulderCount;
    this.maxParticles = maxParticles;

    this.boulders = [];
    this.dustMotes = [];
    this.collapsedTiles = [];
    this.sonarFatigue = 0;
    this.cameraShake = 0;
    this._nextBoulderId = 1;
    this._cellTimers = new Map();
    this._pendingCollapses = [];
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
  }

  reset() {
    this.boulders = [];
    this.dustMotes = [];
    this.collapsedTiles = [];
    this.sonarFatigue = 0;
    this.cameraShake = 0;
    this._nextBoulderId = 1;
    this._cellTimers.clear();
    this._pendingCollapses = [];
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
    const maxLife = burst ? 0.55 + deterministicHash(seed + 5.7) * 0.45 : 0.45 + deterministicHash(seed + 5.7) * 0.4;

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

  _applyCellStress(cell, delta, tileMap) {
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
      this._pendingCollapses.push(cell);
      return true;
    }
    return false;
  }

  /**
   * Emits acoustic shock stress when sonar is used; rapid consecutive pings ("excessive sonar")
   * multiply stress drastically on unstable ceilings and cracked weak walls.
   */
  notifySonarPing(originX, originY, tileMap, { radius = SONAR_STRESS_RADIUS } = {}) {
    if (!tileMap) {
      return { excessive: false, affectedTiles: 0, triggeredCollapses: 0 };
    }

    this.sonarFatigue = clamp(this.sonarFatigue + 1.0, 0, 3.5);
    const excessive = this.sonarFatigue > 1.35;
    const fatigueFactor = excessive ? 1 + (this.sonarFatigue - 1.0) * 0.85 : 0.4;
    const baseImpulse = 0.16 * fatigueFactor;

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
      const falloff = clamp(1 - item.distance / radius, 0.15, 1);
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
      // Convert unstable tile into impassable rubble (tile = 1) while preserving rubble/baseType markers
      cell.type = TILE_TYPES.WALL;
      cell.rubble = true;
      cell.telegraphIntensity = 0;
      tileMap.tiles[cell.index] = TILE_TYPES.WALL;
    }

    this.collapsedTiles.push({ col: cell.col, row: cell.row, x: center.x, y: center.y });
    this._spawnCaveInBoulders(cell, tileMap);
    this.cameraShake = Math.max(this.cameraShake, 0.55);

    // Damage nearby support pillars; destroyed pillars cascade stress to neighboring unstable tiles
    for (let r = cell.row - 1; r <= cell.row + 1; r++) {
      for (let c = cell.col - 1; c <= cell.col + 1; c++) {
        const neighbor = tileMap.getCell(c, r);
        if (neighbor && neighbor.type === TILE_TYPES.PILLAR && !neighbor.destroyed) {
          const res = tileMap.damagePillar(c, r, 55);
          if (res.destroyedNow) {
            this.applyTremorStress(tileMap, 0.35, 1);
          }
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

  _updateBoulders(dt, tileMap, events) {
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

        // Boulder becomes lethal as it plunges into shaft height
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
          // Settled rubble loses active lethal velocity after initial slam window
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
      playerHit: false,
      crushed: false,
      cameraShake: 0,
    };

    if (!Number.isFinite(dt) || dt <= 0) {
      return events;
    }

    this.sonarFatigue = Math.max(0, this.sonarFatigue - dt * 0.28);
    this.cameraShake = Math.max(0, this.cameraShake - dt * 1.4);

    if (tileMap) {
      // Clear per-tick touch markers
      for (const meta of this._cellTimers.values()) {
        meta.touchedRecently = false;
      }

      // 1. Player proximity & sprint vibration stress under/near unstable ceilings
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

      // 2. Process telegraphing (0.5..0.99), gradual sub-threshold settling, and collapses at 1.0
      for (const cell of tileMap.cells) {
        if (cell.collapsed) {
          continue;
        }
        if (cell.type !== TILE_TYPES.UNSTABLE && cell.type !== TILE_TYPES.WEAK_WALL) {
          continue;
        }

        const meta = this._getCellRuntime(cell);

        // Light vibration below 0.5 settles slowly when undisturbed; >= 0.5 hairline cracks persist
        if (!meta.touchedRecently && cell.stress > 0) {
          const floor = meta.fractured ? STRESS_TELEGRAPH_THRESHOLD : 0;
          if (cell.stress > floor) {
            cell.stress = Math.max(floor, cell.stress - dt * 0.035);
          }
        }

        if (cell.stress >= STRESS_COLLAPSE_THRESHOLD) {
          this._pendingCollapses.push(cell);
          continue;
        }

        if (cell.stress >= STRESS_TELEGRAPH_THRESHOLD) {
          const intensity = (cell.stress - STRESS_TELEGRAPH_THRESHOLD) / (1 - STRESS_TELEGRAPH_THRESHOLD);
          cell.telegraphIntensity = intensity;
          cell.fractured = true;
          cell.fractureSeed = meta.fractureSeed;

          const center = tileMap.tileToWorldCenter(cell.col, cell.row);

          // Dust motes trickle faster as stress approaches 1.0
          meta.dustAccum += (2.5 + intensity * 14) * dt;
          while (meta.dustAccum >= 1) {
            meta.dustAccum -= 1;
            this._spawnDustMote(center.x, center.y, { burst: false });
          }

          // Creaking audio cue on adaptive cooldown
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

      // Execute all collapses triggered this tick (including sonar-queued ones)
      if (this._pendingCollapses.length > 0) {
        const queue = this._pendingCollapses;
        this._pendingCollapses = [];
        for (const cell of queue) {
          this._collapseCell(cell, tileMap, fsm, events);
        }
      }
    }

    // 3. Falling boulder physics & lethal collision checks
    this._updateBoulders(dt, tileMap, events);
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
            fsm.triggerGameOver(FAILURE_REASONS.COLLAPSED, 'Buried in collapsed tunnel rubble');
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

  getSnapshot() {
    return {
      boulders: this.boulders.map((b) => ({ ...b })),
      dustMotesCount: this.dustMotes.length,
      collapsedCount: this.collapsedTiles.length,
      sonarFatigue: this.sonarFatigue,
      cameraShake: this.cameraShake,
    };
  }
}
