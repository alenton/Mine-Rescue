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

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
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

/**
 * 2D Canvas layered renderer implementing offscreen darkness masking,
 * raycast directional headlamp cone, fog-of-war memory, warm amber extraction lanterns,
 * worker distress pulses, sonar overlays, and tactical HUD.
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
    this._lastVisibility = null;
  }

  resetFog() {
    this.exploredTiles.fill(0);
    this._lastVisibility = null;
  }

  _updateExploredMemory(visibility, sonar) {
    if (visibility && visibility.visibleTileSet) {
      for (const idx of visibility.visibleTileSet) {
        if (idx >= 0 && idx < this.exploredTiles.length) {
          this.exploredTiles[idx] = Math.max(this.exploredTiles[idx], 0.24);
        }
      }
    }
    if (sonar && typeof sonar.getHighlightedTiles === 'function') {
      for (const hl of sonar.getHighlightedTiles()) {
        if (hl.index >= 0 && hl.index < this.exploredTiles.length) {
          this.exploredTiles[hl.index] = Math.max(this.exploredTiles[hl.index], 0.16);
        }
      }
    }
  }

  _getExtractionLanternPoints(tileMap) {
    if (!tileMap) {
      return [];
    }
    const extractionCells = tileMap.findTilesByType(TILE_TYPES.EXTRACTION);
    return extractionCells.map((cell) => {
      const center = tileMap.tileToWorldCenter(cell.col, cell.row);
      return {
        col: cell.col,
        row: cell.row,
        x: center.x,
        y: center.y,
      };
    });
  }

  _renderFloorAndWalls(ctx, tileMap, simTime) {
    ctx.fillStyle = '#0b1018';
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle subterranean rock-floor grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 0; c <= GRID_COLS; c++) {
      const x = c * TILE_SIZE + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
    }
    for (let r = 0; r <= GRID_ROWS; r++) {
      const y = r * TILE_SIZE + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
    }
    ctx.stroke();

    if (!tileMap) {
      return;
    }

    for (const cell of tileMap.cells) {
      const tx = cell.col * TILE_SIZE;
      const ty = cell.row * TILE_SIZE;

      if (cell.type === TILE_TYPES.EMPTY) {
        if ((cell.col + cell.row) % 2 === 0) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.014)';
          ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
        }
      } else if (cell.type === TILE_TYPES.WALL) {
        if (cell.rubble) {
          ctx.fillStyle = '#2b221c';
          ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = '#47362b';
          ctx.fillRect(tx + 3, ty + 4, 11, 10);
          ctx.fillRect(tx + 17, ty + 14, 11, 12);
          ctx.fillStyle = '#1f1813';
          ctx.fillRect(tx + 15, ty + 3, 12, 9);
          ctx.strokeStyle = '#5c4637';
          ctx.strokeRect(tx + 0.5, ty + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        } else {
          ctx.fillStyle = '#161e2b';
          ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = '#1d2738';
          ctx.fillRect(tx + 2, ty + 2, TILE_SIZE - 4, 5);
          ctx.strokeStyle = '#0c1119';
          ctx.strokeRect(tx + 0.5, ty + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        }
      } else if (cell.type === TILE_TYPES.UNSTABLE) {
        ctx.fillStyle = '#171412';
        ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.18)';
        ctx.strokeRect(tx + 1.5, ty + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);

        // Draw hairline ceiling fractures when stress >= 0.5 or fractured
        if (cell.fractured || cell.stress >= 0.35) {
          const intensity = clamp((cell.stress - 0.3) / 0.7, 0.15, 1);
          ctx.strokeStyle =
            cell.stress >= 0.75
              ? `rgba(239, 68, 68, ${(0.45 + intensity * 0.5).toFixed(3)})`
              : `rgba(245, 158, 11, ${(0.35 + intensity * 0.45).toFixed(3)})`;
          ctx.lineWidth = cell.stress >= 0.75 ? 1.8 : 1.2;
          const seed = cell.fractureSeed || 0.37;
          ctx.beginPath();
          ctx.moveTo(tx + 4, ty + 6 + seed * 8);
          ctx.lineTo(tx + 16, ty + 14);
          ctx.lineTo(tx + 27, ty + 9 + seed * 12);
          if (cell.stress >= 0.5) {
            ctx.moveTo(tx + 16, ty + 14);
            ctx.lineTo(tx + 11 + seed * 10, ty + 27);
          }
          ctx.stroke();
          ctx.lineWidth = 1;
        }
      } else if (cell.type === TILE_TYPES.WEAK_WALL) {
        if (cell.collapsed) {
          ctx.fillStyle = '#171514';
          ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = '#332924';
          ctx.fillRect(tx + 4, ty + 20, 7, 6);
          ctx.fillRect(tx + 20, ty + 6, 6, 7);
        } else {
          ctx.fillStyle = '#241e1d';
          ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = '#78350f';
          ctx.strokeRect(tx + 0.5, ty + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
          ctx.strokeStyle = cell.stress >= 0.5 ? '#ef4444' : '#d97706';
          ctx.beginPath();
          ctx.moveTo(tx + 5, ty + 4);
          ctx.lineTo(tx + 15, ty + 15);
          ctx.lineTo(tx + 12, ty + 28);
          ctx.moveTo(tx + 15, ty + 15);
          ctx.lineTo(tx + 27, ty + 20);
          ctx.stroke();
        }
      } else if (cell.type === TILE_TYPES.EXTRACTION) {
        ctx.fillStyle = '#14201b';
        ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
        // Reinforced hazard-striped platform & safety grate
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(tx + 2, ty + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.lineWidth = 1;
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(tx + 6, ty + 6, TILE_SIZE - 12, TILE_SIZE - 12);
        const pulse = 0.65 + 0.35 * Math.sin(simTime * 3.2);
        ctx.fillStyle = `rgba(245, 158, 11, ${pulse.toFixed(3)})`;
        ctx.fillRect(tx + 3, ty + 3, 4, 4);
        ctx.fillRect(tx + TILE_SIZE - 7, ty + 3, 4, 4);
        ctx.fillRect(tx + 3, ty + TILE_SIZE - 7, 4, 4);
        ctx.fillRect(tx + TILE_SIZE - 7, ty + TILE_SIZE - 7, 4, 4);
      } else if (cell.type === TILE_TYPES.GATE) {
        // Recessed track floor
        ctx.fillStyle = '#0e1520';
        ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
        const closedRatio = clamp(1 - (cell.gateProgress || 0), 0, 1);
        if (closedRatio > 0.05) {
          const bladeH = Math.round(TILE_SIZE * closedRatio);
          ctx.fillStyle = '#334155';
          ctx.fillRect(tx + 1, ty, TILE_SIZE - 2, bladeH);
          ctx.strokeStyle = cell.telegraphIntensity > 0 ? '#f59e0b' : '#64748b';
          ctx.strokeRect(tx + 1.5, ty + 0.5, TILE_SIZE - 3, Math.max(2, bladeH - 1));
        } else {
          ctx.strokeStyle = 'rgba(52, 211, 153, 0.35)';
          ctx.strokeRect(tx + 2.5, ty + 2.5, TILE_SIZE - 5, TILE_SIZE - 5);
        }
      } else if (cell.type === TILE_TYPES.PILLAR) {
        if (cell.destroyed) {
          ctx.fillStyle = '#1a1510';
          ctx.fillRect(tx + 7, ty + 10, 16, 4);
          ctx.fillRect(tx + 10, ty + 18, 12, 4);
        } else {
          ctx.fillStyle = cell.braced ? '#1e3a2f' : '#3f2c1d';
          ctx.fillRect(tx + 5, ty + 5, TILE_SIZE - 10, TILE_SIZE - 10);
          ctx.strokeStyle = cell.braced ? '#34d399' : '#b45309';
          ctx.lineWidth = cell.braced ? 2 : 1.5;
          ctx.strokeRect(tx + 5.5, ty + 5.5, TILE_SIZE - 11, TILE_SIZE - 11);
          ctx.lineWidth = 1;
        }
      }

      // Tectonic shift / bulkhead telegraph overlay under darkness
      if (cell.shiftTarget) {
        const pulse = 0.45 + 0.55 * Math.abs(Math.sin(simTime * 10));
        ctx.fillStyle =
          cell.shiftTarget === 'closing'
            ? `rgba(239, 68, 68, ${(0.22 * pulse).toFixed(3)})`
            : `rgba(56, 189, 248, ${(0.2 * pulse).toFixed(3)})`;
        ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
      }
    }
  }

  _renderEntities(ctx, { player, workers, hazards, oxygen, alpha, simTime }) {
    // 1. Emergency Oxygen/Stabilizer Canisters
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
        ctx.fillStyle = '#06b6d4';
        ctx.fillRect(c.x - 5, c.y - 7, 10, 14);
        ctx.fillStyle = '#ecfeff';
        ctx.fillRect(c.x - 3, c.y - 5, 3, 6);
        ctx.strokeStyle = '#67e8f9';
        ctx.strokeRect(c.x - 5.5, c.y - 7.5, 11, 15);
      }
    }

    // 2. Dust motes & falling cave-in boulders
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
        ctx.strokeStyle = b.lethal ? '#fdba74' : '#a8a29e';
        ctx.stroke();
      }
    }

    // 3. Trapped / Escorted / Stabilized Workers
    if (workers) {
      for (const w of workers.getWorkers()) {
        if (w.state === WORKER_STATES.LOST) continue;
        const pos = typeof w.getRenderPosition === 'function' ? w.getRenderPosition(alpha) : w;

        // Distress pulse ring
        if (w.beaconPulse > 0) {
          const ringR = w.radius + (1 - w.beaconPulse) * 26;
          ctx.strokeStyle = w.panicked
            ? `rgba(239, 68, 68, ${(w.beaconPulse * 0.8).toFixed(3)})`
            : `rgba(245, 158, 11, ${(w.beaconPulse * 0.65).toFixed(3)})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, ringR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.lineWidth = 1;
        }

        // Body & miner hard-hat
        let vestColor = '#ea580c';
        let hatColor = '#facc15';
        if (w.state === WORKER_STATES.FOLLOWING) {
          vestColor = '#0284c7';
          hatColor = '#bae6fd';
        } else if (w.state === WORKER_STATES.STABILIZED || w.state === WORKER_STATES.EXTRACTED) {
          vestColor = '#059669';
          hatColor = '#6ee7b7';
        } else if (w.panicked) {
          vestColor = '#dc2626';
        }

        ctx.fillStyle = vestColor;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, w.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = hatColor;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y - 1.5, w.radius * 0.58, 0, Math.PI * 2);
        ctx.fill();

        // Beacon stabilization progress arc
        if (w.state === WORKER_STATES.TRAPPED && w.stabilizeProgress > 0) {
          ctx.strokeStyle = '#34d399';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(
            pos.x,
            pos.y,
            w.radius + 5,
            -Math.PI * 0.5,
            -Math.PI * 0.5 + Math.PI * 2 * w.stabilizeProgress
          );
          ctx.stroke();
          ctx.lineWidth = 1;
        }
      }
    }

    // 4. Player Rescuer
    if (player) {
      const pos = typeof player.getRenderPosition === 'function' ? player.getRenderPosition(alpha) : player;
      const angle = player.aimAngle || 0;

      // Subtle shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y + 5, player.radius * 0.95, player.radius * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();

      // Rescuer exo-suit
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, player.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.lineWidth = 1;

      // Directional headlamp emitter on helmet
      const lx = pos.x + Math.cos(angle) * (player.radius * 0.72);
      const ly = pos.y + Math.sin(angle) * (player.radius * 0.72);
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(lx, ly, 3.2, 0, Math.PI * 2);
      ctx.fill();

      // Slight motion bob highlight
      const bob = Math.sin((player.stepPhase || 0) + simTime * 0.01) * 0.8;
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y + bob * 0.4, player.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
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

    // Ambient subterranean gloom (slightly deepens under critical oxygen pressure)
    const criticalDarkBoost = hud && hud.alerts && hud.alerts.criticalOxygen ? 0.03 : 0;
    lctx.fillStyle = `rgba(3, 5, 10, ${(0.93 + criticalDarkBoost).toFixed(3)})`;
    lctx.fillRect(0, 0, this.width, this.height);

    lctx.globalCompositeOperation = 'destination-out';

    // 1. Fog-of-war explored memory (soft dim recall of previously seen corridors)
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        const mem = this.exploredTiles[row * GRID_COLS + col];
        if (mem > 0.01) {
          lctx.fillStyle = `rgba(255, 255, 255, ${mem.toFixed(3)})`;
          lctx.fillRect(col * TILE_SIZE, row * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        }
      }
    }

    // 2. Warm amber emergency lanterns near extraction elevator tiles
    const lanterns = this._getExtractionLanternPoints(tileMap);
    for (let i = 0; i < lanterns.length; i++) {
      const lp = lanterns[i];
      const pulse = 0.92 + 0.08 * Math.sin(simTime * 2.8 + i);
      const radius = 104 * pulse;
      const grad = lctx.createRadialGradient(lp.x, lp.y, 8, lp.x, lp.y, radius);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.94)');
      grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.55)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      lctx.fillStyle = grad;
      lctx.beginPath();
      lctx.arc(lp.x, lp.y, radius, 0, Math.PI * 2);
      lctx.fill();
    }

    // 3. Faint pulsing distress lights on trapped workers
    if (workers) {
      for (const w of workers.getWorkers()) {
        if (w.state === WORKER_STATES.LOST || w.state === WORKER_STATES.EXTRACTED) continue;

        let baseRadius = 32;
        let peakAlpha = 0.45;

        if (w.state === WORKER_STATES.TRAPPED) {
          const pulseBoost = w.beaconPulse || 0;
          baseRadius = (w.panicked ? 38 : 30) + pulseBoost * 24;
          peakAlpha = (w.panicked ? 0.56 : 0.4) + pulseBoost * 0.38;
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

    // 4. Subtle canister micro-glint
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

    // 5. Player ambient halo (wall-occluded)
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

      // 6. Directional headlamp cone (raycast-occluded with padded wall-face reveal)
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
    // 1. Warm amber extraction lantern atmospheric tint
    const lanterns = this._getExtractionLanternPoints(tileMap);
    for (let i = 0; i < lanterns.length; i++) {
      const lp = lanterns[i];
      const pulse = 0.9 + 0.1 * Math.sin(simTime * 2.8 + i);
      const grad = ctx.createRadialGradient(lp.x, lp.y, 4, lp.x, lp.y, 92 * pulse);
      grad.addColorStop(0, 'rgba(245, 158, 11, 0.24)');
      grad.addColorStop(0.5, 'rgba(217, 119, 6, 0.10)');
      grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, 92 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Subtle warm headlamp scatter tint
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

    // 3. Faint worker distress glow tint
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

    // 4. Cyan canister glint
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
    if (!sonar) {
      return;
    }

    // Unstable tunnel stress highlights (amber / red) above darkness mask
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

    // Trapped worker silhouettes revealed through walls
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

      // Inner silhouette cross
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(rw.x - 4, rw.y);
      ctx.lineTo(rw.x + 4, rw.y);
      ctx.moveTo(rw.x, rw.y - 4);
      ctx.lineTo(rw.x, rw.y + 4);
      ctx.stroke();
      ctx.lineWidth = 1;
    }

    // Expanding circular sonar wavefront
    for (const wave of sonar.getActiveWaves()) {
      ctx.strokeStyle = `rgba(56, 189, 248, ${(wave.alpha * 0.85).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(wave.x, wave.y, wave.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1;
    }
  }

  _renderHudAndOverlays(ctx, hud, inputSnapshot, { simTime }) {
    // Mouse reticle during active play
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

    // Top tactical HUD bar
    ctx.fillStyle = 'rgba(7, 10, 16, 0.88)';
    ctx.fillRect(14, 12, this.width - 28, 44);
    ctx.strokeStyle =
      hud.mode === GAME_STATES.STAGE_SHIFT_WARNING || (hud.alerts && hud.alerts.criticalOxygen)
        ? '#ef4444'
        : '#243042';
    ctx.strokeRect(14.5, 12.5, this.width - 29, 43);

    ctx.font = 'bold 12px "Cascadia Mono", Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    ctx.fillStyle = '#f59e0b';
    ctx.fillText(`SEC ${hud.sectorCode} (${hud.currentLevelIndex}/${hud.totalLevels})`, 26, 20);

    // Oxygen Bar & Clock
    const o2Critical = hud.alerts && hud.alerts.criticalOxygen;
    ctx.fillStyle = o2Critical ? '#f87171' : '#e2e8f0';
    ctx.fillText(`O2 ${formatClock(hud.remainingTime)}`, 166, 20);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(166, 38, 130, 7);
    ctx.fillStyle = o2Critical ? '#ef4444' : hud.alerts?.lowOxygen ? '#f59e0b' : '#38bdf8';
    ctx.fillRect(166, 38, Math.round(130 * hud.timeRatio), 7);

    // Structural Integrity Bar
    const intCritical = hud.alerts && hud.alerts.criticalIntegrity;
    ctx.fillStyle = intCritical ? '#f87171' : '#e2e8f0';
    ctx.fillText(`STRUCT ${Math.round(hud.structuralIntegrity)}%`, 322, 20);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(322, 38, 120, 7);
    ctx.fillStyle = intCritical ? '#ef4444' : hud.alerts?.lowIntegrity ? '#f59e0b' : '#34d399';
    ctx.fillRect(322, 38, Math.round(120 * hud.integrityRatio), 7);

    // Rescued count & Sonar readiness
    ctx.fillStyle = hud.alerts?.allRescued ? '#34d399' : '#e2e8f0';
    ctx.fillText(`MINERS ${hud.rescuedCount}/${hud.totalWorkers}`, 470, 20);
    ctx.font = '11px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = hud.sonarReady ? '#38bdf8' : '#64748b';
    ctx.fillText(
      hud.sonarReady ? 'SONAR READY [SPACE]' : `SONAR ${hud.sonarCooldown.toFixed(1)}s`,
      470,
      37
    );

    ctx.textAlign = 'right';
    ctx.font = 'bold 12px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`SCORE ${String(hud.score).padStart(5, '0')}`, this.width - 26, 20);
    ctx.font = '11px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(
      hud.alerts?.allRescued ? 'RETURN TO EXTRACTION LIFT' : hud.levelName.toUpperCase(),
      this.width - 26,
      37
    );
    ctx.textAlign = 'left';

    // Stage shift warning banner
    if (hud.mode === GAME_STATES.STAGE_SHIFT_WARNING) {
      const blink = 0.25 + 0.25 * Math.abs(Math.sin(simTime * 10));
      ctx.fillStyle = `rgba(239, 68, 68, ${blink.toFixed(3)})`;
      ctx.fillRect(14, 60, this.width - 28, 28);
      ctx.strokeStyle = '#ef4444';
      ctx.strokeRect(14.5, 60.5, this.width - 29, 27);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fecaca';
      ctx.font = 'bold 12px "Cascadia Mono", Consolas, monospace';
      ctx.fillText(
        `TECTONIC SHIFT WARNING: ${hud.stageShift.description} (${hud.stageShift.countdown.toFixed(1)}s)`,
        this.width * 0.5,
        68
      );
      ctx.textAlign = 'left';
    }

    // Modal state overlays
    if (hud.mode === GAME_STATES.TITLE) {
      this._renderModalBox(
        ctx,
        '#f59e0b',
        'MINE RESCUE',
        'ADVENTURE G0144 CORE  ·  TACTICAL SUBTERRANEAN EXTRACTION',
        'PRESS [ENTER], [SPACE], OR CLICK TO START'
      );
    } else if (hud.mode === GAME_STATES.LEVEL_BRIEFING) {
      this._renderModalBox(
        ctx,
        '#38bdf8',
        `SECTOR ${hud.sectorCode}: ${hud.levelName.toUpperCase()}`,
        `TRAPPED MINERS: ${hud.totalWorkers}   ·   OXYGEN: ${Math.round(hud.maxTime)}s   ·   DIFFICULTY: ${hud.difficultyLabel}`,
        'PRESS [ENTER], [SPACE], OR CLICK TO DEPLOY'
      );
    } else if (hud.mode === GAME_STATES.LEVEL_COMPLETE) {
      this._renderModalBox(
        ctx,
        '#34d399',
        `SECTOR ${hud.currentLevelIndex} EVACUATED`,
        `SCORE: ${hud.score}   ·   INTEGRITY: ${Math.round(hud.structuralIntegrity)}%`,
        'PRESS [ENTER], [SPACE], OR CLICK FOR NEXT SECTOR'
      );
    } else if (hud.mode === GAME_STATES.GAME_OVER) {
      const cause = hud.failureReason === FAILURE_REASONS.SUFFOCATED ? 'SUFFOCATED' : 'COLLAPSED';
      this._renderModalBox(
        ctx,
        '#ef4444',
        `MISSION FAILED // ${cause}`,
        hud.failureDetail || 'Subterranean collapse terminated extraction',
        'PRESS [R] TO QUICK-RETRY  |  [ENTER] FOR BRIEFING'
      );
    } else if (hud.mode === GAME_STATES.VICTORY) {
      this._renderModalBox(
        ctx,
        '#34d399',
        'ALL 12 SECTORS CLEARED',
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
        'PRESS [P] TO RESUME  |  [R] QUICK RESTART'
      );
    }
  }

  _renderModalBox(ctx, accent, title, subtitle, prompt) {
    ctx.fillStyle = 'rgba(4, 6, 10, 0.76)';
    ctx.fillRect(0, 62, this.width, this.height - 62);

    const bw = 620;
    const bh = 160;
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

    ctx.fillStyle = '#f8fafc';
    ctx.fillText(prompt, this.width * 0.5, by + 114);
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
    } = {}
  ) {
    if (!ctx) {
      return;
    }

    const shakeMag = hazards ? hazards.cameraShake || 0 : 0;
    const shakeX = shakeMag > 0.01 ? Math.sin(simTime * 59) * shakeMag * 6 : 0;
    const shakeY = shakeMag > 0.01 ? Math.cos(simTime * 71) * shakeMag * 6 : 0;

    ctx.save();
    if (shakeX !== 0 || shakeY !== 0) {
      ctx.translate(shakeX, shakeY);
    }

    // Layer 1: Floor & tilemap geometry
    this._renderFloorAndWalls(ctx, tileMap, simTime);

    // Layer 2: Pickups, debris/boulders, workers, player
    this._renderEntities(ctx, { player, workers, hazards, oxygen, alpha, simTime });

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
        fov: 0.92,
        range: 255,
        rayCount: 44,
        ambientRadius: 50,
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
      // Fallback atmospheric gloom if no offscreen canvas exists in headless mock environments
      ctx.fillStyle = 'rgba(3, 5, 10, 0.55)';
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Layer 4: Sonar through-wall silhouettes & unstable stress highlights (above darkness!)
    if (isGameplay) {
      this._renderSonarThroughDarkness(ctx, sonar);
    }

    ctx.restore();

    // Layer 5: Diegetic HUD bar & screen overlays (shake-free)
    if (hud) {
      this._renderHudAndOverlays(ctx, hud, inputSnapshot, { simTime });
    }
  }
}
