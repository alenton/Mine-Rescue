import {
  GRID_COLS,
  GRID_ROWS,
  TILE_SIZE,
  GRID_PIXEL_WIDTH,
  GRID_PIXEL_HEIGHT,
  TILE_TYPES,
} from '../engine/tilemap.js';
import { GAME_STATES, FAILURE_REASONS } from '../engine/state.js';
import { WORKER_STATES } from '../engine/workers.js';
import { computeHeadlampVisibility } from '../engine/collision.js';

const LOGICAL_WIDTH = GRID_PIXEL_WIDTH;
const LOGICAL_HEIGHT = GRID_PIXEL_HEIGHT;
const WALL_FACE_ILLUMINATION_PAD = 10;
const AMBIENT_MOTE_COUNT = 28;
const MAX_FX_PARTICLES = 320;
const MAX_RIPPLE_RINGS = 32;
const MAX_SHAKE_OFFSET = 8.5;

export const DEFAULT_LIGHTING_PROFILE = Object.freeze({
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
export class GameRenderer {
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
