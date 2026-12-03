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
 * dust motes, offscreen headlamp darkness masking, and tactical HUD.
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
    // Base excavated shaft floor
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

    // Batched floor grit & bedrock strata paths for crisp multi-layered geology
    const wallCells = [];
    for (const cell of tileMap.cells) {
      const tx = cell.col * TILE_SIZE;
      const ty = cell.row * TILE_SIZE;
      const h = hash2D(cell.col, cell.row);

      if (cell.type === TILE_TYPES.EMPTY) {
        if ((cell.col + cell.row) % 2 === 0) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.015)';
          ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
        }
        // Subtle floor gravel flecks and worn rail tie marks
        if (h > 0.45) {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.07)';
          ctx.fillRect(tx + Math.floor(h * 18) + 4, ty + Math.floor(((h * 17) % 1) * 18) + 4, 2, 2);
          ctx.fillRect(tx + Math.floor(((h * 31) % 1) * 20) + 6, ty + Math.floor(((h * 11) % 1) * 18) + 8, 2, 1);
        }
        if (tileMap.isSolid(cell.col, cell.row - 1)) {
          // South wall overhang ambient occlusion shadow onto floor
          ctx.fillStyle = 'rgba(2, 4, 8, 0.45)';
          ctx.fillRect(tx, ty, TILE_SIZE, 5);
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

      // Tectonic shift warning telegraphs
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

    // Add batched mineral glints across bedrock strata
    if (wallCells.length > 0) {
      ctx.fillStyle = 'rgba(217, 119, 6, 0.22)';
      for (const wc of wallCells) {
        if (wc.rubble) continue;
        const h = hash2D(wc.col * 3, wc.row * 5);
        if (h > 0.78) {
          const tx = wc.col * TILE_SIZE;
          const ty = wc.row * TILE_SIZE;
          ctx.fillRect(tx + Math.floor(h * 20) + 5, ty + Math.floor(((h * 13) % 1) * 18) + 6, 2, 2);
        }
      }
    }
  }

  _drawBedrockStrataTile(ctx, tx, ty, cell, tileMap, h) {
    // Deep slate base
    ctx.fillStyle = '#141c28';
    ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);

    // Sedimentary geological strata bands (tilted/stepped per tile hash)
    const offsetA = Math.floor(h * 6);
    const offsetB = Math.floor(((h * 7) % 1) * 6);
    ctx.fillStyle = '#1b2636';
    ctx.fillRect(tx, ty + 4 + offsetA, TILE_SIZE, 6);
    ctx.fillStyle = '#0f151f';
    ctx.fillRect(tx, ty + 15 + offsetB, TILE_SIZE, 5);
    ctx.fillStyle = '#223044';
    ctx.fillRect(tx + 2, ty + 23, TILE_SIZE - 4, 4);

    // Subtle diagonal quartz/cleavage fracture line
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.beginPath();
    ctx.moveTo(tx + 3 + offsetA, ty + 3);
    ctx.lineTo(tx + 14 + offsetB, ty + 15);
    ctx.lineTo(tx + 24, ty + 28 - offsetA);
    ctx.stroke();

    // Exposed shaft-facing rim bevels for crisp architectural readability
    const topExposed = !tileMap.isSolid(cell.col, cell.row - 1);
    const bottomExposed = !tileMap.isSolid(cell.col, cell.row + 1);
    const leftExposed = !tileMap.isSolid(cell.col - 1, cell.row);
    const rightExposed = !tileMap.isSolid(cell.col + 1, cell.row);

    if (topExposed) {
      ctx.fillStyle = '#2d3e56';
      ctx.fillRect(tx, ty, TILE_SIZE, 3);
    }
    if (bottomExposed) {
      ctx.fillStyle = '#080b10';
      ctx.fillRect(tx, ty + TILE_SIZE - 3, TILE_SIZE, 3);
    }
    if (leftExposed) {
      ctx.fillStyle = '#243247';
      ctx.fillRect(tx, ty, 2, TILE_SIZE);
    }
    if (rightExposed) {
      ctx.fillStyle = '#0a0f17';
      ctx.fillRect(tx + TILE_SIZE - 2, ty, 2, TILE_SIZE);
    }
  }

  _drawCollapsedRubbleTile(ctx, tx, ty, h) {
    ctx.fillStyle = '#1c1511';
    ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);

    // Jagged fallen boulder pile
    ctx.fillStyle = '#3d2f25';
    ctx.fillRect(tx + 2, ty + 4, 13, 12);
    ctx.fillRect(tx + 16, ty + 14, 13, 14);
    ctx.fillStyle = '#4e3c2f';
    ctx.fillRect(tx + 14, ty + 3, 14, 10);
    ctx.fillRect(tx + 4, ty + 17, 11, 11);

    ctx.strokeStyle = '#6b5240';
    ctx.strokeRect(tx + 2.5, ty + 4.5, 12, 11);
    ctx.strokeRect(tx + 16.5, ty + 14.5, 12, 13);

    if (h > 0.4) {
      ctx.fillStyle = '#271e18';
      ctx.fillRect(tx + 10, ty + 11, 9, 8);
    }
  }

  _drawUnstableTunnelTile(ctx, tx, ty, cell, h) {
    ctx.fillStyle = '#161311';
    ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);

    // Timber cross-beams framing weak ceiling overhead
    ctx.fillStyle = '#38271a';
    ctx.fillRect(tx + 1, ty + 1, TILE_SIZE - 2, 4);
    ctx.fillRect(tx + 1, ty + TILE_SIZE - 5, TILE_SIZE - 2, 4);
    ctx.fillStyle = '#4c3523';
    ctx.fillRect(tx + 3, ty + 2, 4, 2);
    ctx.fillRect(tx + TILE_SIZE - 7, ty + 2, 4, 2);

    ctx.strokeStyle = 'rgba(245, 158, 11, 0.16)';
    ctx.strokeRect(tx + 1.5, ty + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);

    // Hairline fractures intensify from 0.5 -> 0.99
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
      ctx.fillStyle = '#151312';
      ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
      ctx.fillStyle = '#342a24';
      ctx.fillRect(tx + 4, ty + 21, 7, 6);
      ctx.fillRect(tx + 21, ty + 5, 6, 7);
      ctx.fillRect(tx + 13, ty + 14, 5, 5);
      return;
    }

    ctx.fillStyle = '#241d1b';
    ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
    ctx.fillStyle = '#332824';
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
    ctx.fillStyle = '#131d19';
    ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);

    // Industrial steel safety cage deck & hazard diagonal ticks
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(tx + 4, ty + 4, TILE_SIZE - 8, TILE_SIZE - 8);

    // Perforated steel grate bars
    ctx.strokeStyle = '#334155';
    ctx.beginPath();
    for (let x = 8; x <= 24; x += 4) {
      ctx.moveTo(tx + x + 0.5, ty + 6);
      ctx.lineTo(tx + x + 0.5, ty + TILE_SIZE - 6);
    }
    ctx.stroke();

    // Amber safety frame & corner hydraulic guide beacons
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
    // Track sill & industrial threshold stripes
    ctx.fillStyle = '#0d131c';
    ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(tx + 1, ty + 13, TILE_SIZE - 2, 6);

    const closedRatio = clamp(1 - (cell.gateProgress || 0), 0, 1);
    const leafWidth = Math.round((TILE_SIZE * 0.5 - 1) * closedRatio);

    // Left & right bi-parting hydraulic steel blast leaves
    if (leafWidth > 1) {
      // Left leaf
      ctx.fillStyle = '#334155';
      ctx.fillRect(tx + 1, ty + 2, leafWidth, TILE_SIZE - 4);
      ctx.fillStyle = '#475569';
      ctx.fillRect(tx + 2, ty + 4, Math.max(1, leafWidth - 3), 5);
      ctx.fillRect(tx + 2, ty + TILE_SIZE - 9, Math.max(1, leafWidth - 3), 5);

      // Right leaf
      const rightX = tx + TILE_SIZE - 1 - leafWidth;
      ctx.fillStyle = '#334155';
      ctx.fillRect(rightX, ty + 2, leafWidth, TILE_SIZE - 4);
      ctx.fillStyle = '#475569';
      ctx.fillRect(rightX + 1, ty + 4, Math.max(1, leafWidth - 3), 5);
      ctx.fillRect(rightX + 1, ty + TILE_SIZE - 9, Math.max(1, leafWidth - 3), 5);

      // Steel outline & interlocking piston seam
      ctx.strokeStyle = cell.telegraphIntensity > 0 ? '#f59e0b' : '#64748b';
      ctx.strokeRect(tx + 1.5, ty + 2.5, Math.max(1, leafWidth - 1), TILE_SIZE - 5);
      ctx.strokeRect(rightX + 0.5, ty + 2.5, Math.max(1, leafWidth - 1), TILE_SIZE - 5);
    }

    // Steel side jambs with hydraulic status LED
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
      // Splintered timber planks & twisted steel gusset
      ctx.fillStyle = '#261b12';
      ctx.fillRect(tx + 6, ty + 9, 18, 4);
      ctx.fillRect(tx + 9, ty + 18, 14, 4);
      ctx.fillStyle = '#475569';
      ctx.fillRect(tx + 14, ty + 13, 6, 5);
      return;
    }

    // Contact shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(tx + 6, ty + 7, TILE_SIZE - 10, TILE_SIZE - 10);

    if (cell.braced) {
      // Diagonal steel hydraulic brace struts anchored outward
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

    // Core heavy oak timber column
    ctx.fillStyle = '#5c3c22';
    ctx.fillRect(tx + 6, ty + 6, TILE_SIZE - 12, TILE_SIZE - 12);
    ctx.fillStyle = '#785130';
    ctx.fillRect(tx + 8, ty + 8, TILE_SIZE - 16, 4);

    // Steel collar bracket & corner rivets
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

    // Ground contact shadow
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

    // Animated boots stepping forward/back
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-3 + stride * 4, -8, 6, 4);
    ctx.fillRect(-3 - stride * 4, 4, 6, 4);

    // Rear pressurized twin Oxygen pack
    const o2Critical = hud && hud.alerts && hud.alerts.criticalOxygen;
    ctx.fillStyle = '#334155';
    ctx.fillRect(-10, -6, 5, 12);
    ctx.fillStyle = o2Critical
      ? (Math.sin(simTime * 14) > 0 ? '#ef4444' : '#7f1d1d')
      : '#0ea5e9';
    ctx.fillRect(-9, -4, 3, 3);
    ctx.fillRect(-9, 1, 3, 3);

    // Articulated hazard-suit shoulders & arms
    ctx.fillStyle = '#c2410c';
    ctx.fillRect(-3 - stride * 1.5, -9, 7, 4);
    ctx.fillRect(-3 + stride * 1.5, 5, 7, 4);

    // Torso armor vest
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
    ctx.fill();

    // Forward handheld sonar/brace emitter
    ctx.fillStyle = '#64748b';
    ctx.fillRect(5, 2, 5, 3);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(9, 2.5, 2, 2);

    // Amber safety helmet & specular crest
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(0.5, 0, 5.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#b45309';
    ctx.fillRect(-2, -1.5, 4, 3);

    // Front headlamp mount & bright LED emitter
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

    // Escort safety tether line when following player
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

    // Distress pulse ring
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

    // Contact shadow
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

    // Waving arms animation for trapped/panicked miners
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

    // Torso & hard hat
    ctx.fillStyle = vestColor;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, worker.radius * 0.85, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = hatColor;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y - 1, worker.radius * 0.56, 0, Math.PI * 2);
    ctx.fill();

    // Blinking helmet distress LED
    if (isTrapped) {
      const ledOn = worker.beaconPulse > 0.45 || (worker.panicked && Math.sin(simTime * 16) > 0);
      ctx.fillStyle = ledOn ? (worker.panicked ? '#ef4444' : '#fef08a') : '#78350f';
      ctx.fillRect(pos.x - 1.5, pos.y - 5, 3, 2.5);
    }

    // Panic indicator badge
    if (worker.panicked && isTrapped) {
      ctx.fillStyle = '#fca5a5';
      ctx.font = 'bold 11px "Cascadia Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('!', pos.x, pos.y - 20);
      ctx.textAlign = 'left';
    }

    // Beacon stabilization progress ring
    if (isTrapped && worker.stabilizeProgress > 0) {
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(
        pos.x,
        pos.y,
        worker.radius + 5,
        -Math.PI * 0.5,
        -Math.PI * 0.5 + Math.PI * 2 * worker.stabilizeProgress
      );
      ctx.stroke();
      ctx.lineWidth = 1;
    }
  }

  _renderEntities(ctx, { player, workers, hazards, oxygen, hud, alpha, simTime }) {
    // 1. Ambient drifting dust motes inside subterranean air
    for (const am of this._ambientMotes) {
      const mx = ((am.baseX + am.speedX * simTime) % this.width + this.width) % this.width;
      const my = ((am.baseY + am.speedY * simTime) % this.height + this.height) % this.height;
      const shimmer = 0.16 + 0.12 * Math.sin(simTime * 2 + am.phase);
      ctx.fillStyle = `rgba(226, 232, 240, ${shimmer.toFixed(3)})`;
      ctx.fillRect(mx, my, am.size, am.size);
    }

    // 2. Emergency Oxygen/Stabilizer Canisters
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

    // 3. Dynamic hazard dust motes & falling cave-in boulders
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

    // 4. Trapped / Escorted / Stabilized Miners
    if (workers) {
      for (const w of workers.getWorkers()) {
        if (w.state === WORKER_STATES.LOST) continue;
        const pos = typeof w.getRenderPosition === 'function' ? w.getRenderPosition(alpha) : w;
        this._drawWavingMiner(ctx, w, pos, player, simTime);
      }
    }

    // 5. Articulated Player Rescuer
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
    lctx.fillStyle = `rgba(3, 5, 10, ${(0.93 + criticalDarkBoost).toFixed(3)})`;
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
    if (!sonar) {
      return;
    }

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

  _renderHudAndOverlays(ctx, hud, inputSnapshot, { simTime }) {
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

    const o2Critical = hud.alerts && hud.alerts.criticalOxygen;
    ctx.fillStyle = o2Critical ? '#f87171' : '#e2e8f0';
    ctx.fillText(`O2 ${formatClock(hud.remainingTime)}`, 166, 20);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(166, 38, 130, 7);
    ctx.fillStyle = o2Critical ? '#ef4444' : hud.alerts?.lowOxygen ? '#f59e0b' : '#38bdf8';
    ctx.fillRect(166, 38, Math.round(130 * hud.timeRatio), 7);

    const intCritical = hud.alerts && hud.alerts.criticalIntegrity;
    ctx.fillStyle = intCritical ? '#f87171' : '#e2e8f0';
    ctx.fillText(`STRUCT ${Math.round(hud.structuralIntegrity)}%`, 322, 20);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(322, 38, 120, 7);
    ctx.fillStyle = intCritical ? '#ef4444' : hud.alerts?.lowIntegrity ? '#f59e0b' : '#34d399';
    ctx.fillRect(322, 38, Math.round(120 * hud.integrityRatio), 7);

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

    // Layer 1: Textured bedrock strata & subterranean tile art
    this._renderFloorAndWalls(ctx, tileMap, simTime);

    // Layer 2: Ambient & hazard dust motes, canisters, boulders, waving miners, articulated rescuer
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
      ctx.fillStyle = 'rgba(3, 5, 10, 0.55)';
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Layer 4: Sonar through-wall silhouettes & unstable stress highlights (above darkness!)
    if (isGameplay) {
      this._renderSonarThroughDarkness(ctx, sonar);
    }

    ctx.restore();

    // Layer 5: Diegetic HUD bar & screen overlays
    if (hud) {
      this._renderHudAndOverlays(ctx, hud, inputSnapshot, { simTime });
    }
  }
}
