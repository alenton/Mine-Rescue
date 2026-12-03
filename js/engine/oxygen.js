import { TILE_SIZE, TILE_TYPES } from './tilemap.js';
import { circleIntersectsCircle, getTilesWithinRadius } from './collision.js';

export const DEFAULT_CANISTER_TIME_BONUS = 10;
export const DEFAULT_CANISTER_INTEGRITY_BONUS = 10;
export const DEFAULT_CANISTER_STRESS_RELIEF = 0.3;
export const DEFAULT_CANISTER_RADIUS = 10;

export const CANISTER_KINDS = Object.freeze({
  OXYGEN: 'oxygen',
  STABILIZER: 'stabilizer',
  OXYGEN_STABILIZER: 'oxygen_stabilizer',
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export class EmergencyCanister {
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
export class OxygenPressureSystem {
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
