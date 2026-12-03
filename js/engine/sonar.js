import { TILE_TYPES } from './tilemap.js';
import { propagateSonar } from './collision.js';

export const SONAR_DEFAULT_COOLDOWN = 2.2;
export const SONAR_WAVE_MAX_RADIUS = 720;
export const SONAR_WAVE_SPEED = 520;
export const SONAR_REVEAL_DURATION = 3.8;
export const SONAR_STRESS_HIGHLIGHT_DURATION = 3.6;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function classifyStressSeverity(stress) {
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
export class SonarSystem {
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
