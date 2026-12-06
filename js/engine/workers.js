import { TILE_TYPES, TILE_SIZE } from './tilemap.js';
import { FAILURE_REASONS } from './state.js';
import {
  moveWithTileCollision,
  getTilesWithinRadius,
  checkHazardOverlaps,
  checkGeometryCrush,
  checkExtractionZoneOverlap,
  hasLineOfSight,
} from './collision.js';

export const WORKER_RADIUS = 8.5;
export const WORKER_FOLLOW_SPEED = 206;
export const WORKER_CALM_BEACON_PERIOD = 2.4;
export const WORKER_PANIC_BEACON_PERIOD = 1.1;
export const WORKER_PANIC_SENSE_RADIUS = 80;
export const WORKER_INTERACT_RADIUS = 38;
export const WORKER_AUTO_PICKUP_RADIUS = 22;

export const WORKER_STATES = Object.freeze({
  TRAPPED: 'trapped',
  FOLLOWING: 'following',
  STABILIZED: 'stabilized',
  EXTRACTED: 'extracted',
  LOST: 'lost',
});

export const RESCUE_MODES = Object.freeze({
  ESCORT: 'escort',
  BEACON_STABILIZE: 'beacon_stabilize',
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export class WorkerEntity {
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
export class WorkerManager {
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
