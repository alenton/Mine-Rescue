import {
  GAME_STATES,
  FAILURE_REASONS,
  GameStateMachine,
} from './engine/state.js';
import {
  GRID_COLS,
  GRID_ROWS,
  TILE_SIZE,
  TILE_TYPES,
  GRID_PIXEL_WIDTH,
  GRID_PIXEL_HEIGHT,
  TileMap,
} from './engine/tilemap.js';
import { PlayerRescuer } from './engine/player.js';
import { computeHeadlampVisibility } from './engine/collision.js';
import { WorkerManager } from './engine/workers.js';
import { HazardManager } from './engine/hazards.js';
import { OxygenPressureSystem } from './engine/oxygen.js';
import { SonarSystem } from './engine/sonar.js';

export const LOGICAL_WIDTH = GRID_PIXEL_WIDTH;
export const LOGICAL_HEIGHT = GRID_PIXEL_HEIGHT;
export const FIXED_HZ = 60;
export const FIXED_DT = 1 / FIXED_HZ;
export const MAX_FRAME_DT = 0.1;
export const MAX_FIXED_STEPS_PER_FRAME = 6;
export const MAX_DPR = 3;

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
});

const EDGE_ACTIONS = Object.freeze(['sonar', 'extract', 'restart', 'pause', 'confirm']);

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
export class InputController {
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
export class FixedTimestepLoop {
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

export function configureHiDpiCanvas(canvas, ctx, windowObj = window, maxDpr = MAX_DPR) {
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

function formatClock(seconds) {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const tenths = Math.floor((clamped % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function renderShellTelemetry(ctx, actor, hud, renderMeta, inputSnapshot, tileMap, hazards, oxygen, sonar) {
  ctx.fillStyle = '#05080d';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  if (tileMap) {
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        const cell = tileMap.getCell(col, row);
        const tx = col * TILE_SIZE;
        const ty = row * TILE_SIZE;
        if (tileMap.isSolid(col, row)) {
          ctx.fillStyle = cell && cell.rubble ? '#29221d' : cell && cell.type === TILE_TYPES.GATE ? '#334155' : '#111824';
          ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = cell && cell.rubble ? '#574333' : cell && cell.type === TILE_TYPES.GATE ? '#64748b' : '#1e293b';
          ctx.strokeRect(tx + 0.5, ty + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        } else if (cell && cell.shiftTarget) {
          const color = cell.shiftTarget === 'closing' ? '239, 68, 68' : '56, 189, 248';
          ctx.fillStyle = `rgba(${color}, ${(0.14 + cell.telegraphIntensity * 0.3).toFixed(3)})`;
          ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
        } else if (cell && cell.type === TILE_TYPES.UNSTABLE && cell.telegraphIntensity > 0) {
          ctx.fillStyle = `rgba(245, 158, 11, ${(0.12 + cell.telegraphIntensity * 0.28).toFixed(3)})`;
          ctx.fillRect(tx, ty, TILE_SIZE, TILE_SIZE);
        }
      }
    }
  }

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.05)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let col = 0; col <= GRID_COLS; col++) {
    const x = col * TILE_SIZE;
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, LOGICAL_HEIGHT);
  }
  for (let row = 0; row <= GRID_ROWS; row++) {
    const y = row * TILE_SIZE;
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(LOGICAL_WIDTH, y + 0.5);
  }
  ctx.stroke();

  const isPlayable = hud.mode === GAME_STATES.PLAYING || hud.mode === GAME_STATES.STAGE_SHIFT_WARNING;

  if (isPlayable) {
    const px = actor.renderX;
    const py = actor.renderY;

    if (sonar) {
      for (const hl of sonar.getHighlightedTiles()) {
        if (hl.severity === 'red') {
          ctx.fillStyle = `rgba(239, 68, 68, ${(hl.alpha * 0.45).toFixed(3)})`;
          ctx.strokeStyle = `rgba(248, 113, 113, ${(hl.alpha * 0.85).toFixed(3)})`;
        } else if (hl.severity === 'amber' || hl.severity === 'amber_dim') {
          const factor = hl.severity === 'amber' ? 0.38 : 0.2;
          ctx.fillStyle = `rgba(245, 158, 11, ${(hl.alpha * factor).toFixed(3)})`;
          ctx.strokeStyle = `rgba(251, 191, 36, ${(hl.alpha * 0.75).toFixed(3)})`;
        } else {
          ctx.fillStyle = `rgba(56, 189, 248, ${(hl.alpha * 0.18).toFixed(3)})`;
          ctx.strokeStyle = `rgba(56, 189, 248, ${(hl.alpha * 0.45).toFixed(3)})`;
        }
        const hx = hl.col * TILE_SIZE;
        const hy = hl.row * TILE_SIZE;
        ctx.fillRect(hx, hy, TILE_SIZE, TILE_SIZE);
        ctx.strokeRect(hx + 0.5, hy + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
      }

      for (const rw of sonar.getRevealedWorkers()) {
        ctx.strokeStyle = rw.panicked
          ? `rgba(248, 113, 113, ${rw.alpha.toFixed(3)})`
          : `rgba(56, 189, 248, ${rw.alpha.toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(rw.x, rw.y, 10, 0, Math.PI * 2);
        ctx.stroke();
      }

      for (const wave of sonar.getActiveWaves()) {
        ctx.strokeStyle = `rgba(56, 189, 248, ${(wave.alpha * 0.75).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(wave.x, wave.y, wave.radius, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (actor.sonarPulse > 0) {
      const progress = 1 - actor.sonarPulse;
      const radius = 18 + progress * 210;
      ctx.strokeStyle = `rgba(56, 189, 248, ${(actor.sonarPulse * 0.75).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (actor.extractFlash > 0) {
      ctx.strokeStyle = `rgba(52, 211, 153, ${(actor.extractFlash * 0.85).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.strokeRect(px - 18, py - 18, 36, 36);
    }

    const vis = computeHeadlampVisibility(px, py, actor.aimAngle, tileMap, {
      fov: 0.76,
      range: 170,
      rayCount: 28,
      ambientRadius: 36,
    });
    const coneGrad = ctx.createRadialGradient(px, py, 6, px, py, 170);
    coneGrad.addColorStop(0, 'rgba(245, 158, 11, 0.28)');
    coneGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    for (let i = 0; i < vis.conePolygon.length; i++) {
      const pt = vis.conePolygon[i];
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.closePath();
    ctx.fill();

    if (oxygen) {
      for (const c of oxygen.getCanisters()) {
        if (c.collected) {
          if (c.collectFlash > 0) {
            ctx.strokeStyle = `rgba(34, 211, 238, ${c.collectFlash.toFixed(3)})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(c.x, c.y, c.radius + (1 - c.collectFlash) * 20, 0, Math.PI * 2);
            ctx.stroke();
          }
          continue;
        }
        const glow = 0.35 + Math.sin(c.pulsePhase) * 0.2;
        ctx.fillStyle = `rgba(34, 211, 238, ${glow.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.radius + 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#06b6d4';
        ctx.fillRect(c.x - 5, c.y - 7, 10, 14);
        ctx.strokeStyle = '#cffafe';
        ctx.lineWidth = 1;
        ctx.strokeRect(c.x - 5.5, c.y - 7.5, 11, 15);
      }
    }

    if (hazards) {
      for (const m of hazards.getDustMotes()) {
        ctx.fillStyle = `rgba(203, 186, 154, ${m.alpha.toFixed(3)})`;
        ctx.fillRect(m.x - m.size * 0.5, m.y - m.size * 0.5, m.size, m.size);
      }
      for (const b of hazards.getActiveHazards()) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = b.lethal ? '#b45309' : '#78716c';
        ctx.beginPath();
        ctx.arc(b.x, b.y - b.z * 0.35, b.radius * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(px, py, actor.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(
      px + Math.cos(actor.aimAngle) * (actor.radius + 7),
      py + Math.sin(actor.aimAngle) * (actor.radius + 7)
    );
    ctx.stroke();
  }

  if (inputSnapshot.mouse.inside) {
    const mx = Math.round(inputSnapshot.mouse.x);
    const my = Math.round(inputSnapshot.mouse.y);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(mx - 7, my + 0.5);
    ctx.lineTo(mx + 7, my + 0.5);
    ctx.moveTo(mx + 0.5, my - 7);
    ctx.lineTo(mx + 0.5, my + 7);
    ctx.stroke();
  }

  // Top tactical HUD strip
  ctx.fillStyle = 'rgba(10, 14, 21, 0.88)';
  ctx.fillRect(16, 16, LOGICAL_WIDTH - 32, 64);
  ctx.strokeStyle = hud.mode === GAME_STATES.STAGE_SHIFT_WARNING ? '#ef4444' : '#263244';
  ctx.lineWidth = 1;
  ctx.strokeRect(16.5, 16.5, LOGICAL_WIDTH - 33, 63);

  ctx.font = '12px "Cascadia Mono", Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#f59e0b';
  ctx.fillText(
    `STATE: ${hud.mode}${hud.paused ? ' [PAUSED]' : ''}  |  LVL ${String(hud.currentLevelIndex).padStart(2, '0')}/${hud.totalLevels} (${hud.sectorCode})`,
    28,
    26
  );

  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(
    `O2: ${formatClock(hud.remainingTime)}  |  INTEGRITY: ${Math.round(hud.structuralIntegrity)}%  |  RESCUED: ${hud.rescuedCount}/${hud.totalWorkers}  |  SCORE: ${hud.score}`,
    28,
    46
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748b';
  ctx.fillText(
    `TICK ${String(renderMeta.tickCount).padStart(5, '0')} · ${actor.dpr.toFixed(1)}x`,
    LOGICAL_WIDTH - 28,
    26
  );
  ctx.textAlign = 'left';

  if (hud.mode === GAME_STATES.TITLE) {
    ctx.fillStyle = 'rgba(4, 6, 10, 0.72)';
    ctx.fillRect(0, 96, LOGICAL_WIDTH, LOGICAL_HEIGHT - 96);
    ctx.textAlign = 'center';
    if (oxygen) {
      for (const c of oxygen.getCanisters()) {
        if (c.collected) {
          if (c.collectFlash > 0) {
            ctx.strokeStyle = `rgba(34, 211, 238, ${c.collectFlash.toFixed(3)})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(c.x, c.y, c.radius + (1 - c.collectFlash) * 20, 0, Math.PI * 2);
            ctx.stroke();
          }
          continue;
        }
        const glow = 0.35 + Math.sin(c.pulsePhase) * 0.2;
        ctx.fillStyle = `rgba(34, 211, 238, ${glow.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.radius + 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#06b6d4';
        ctx.fillRect(c.x - 5, c.y - 7, 10, 14);
        ctx.strokeStyle = '#cffafe';
        ctx.lineWidth = 1;
        ctx.strokeRect(c.x - 5.5, c.y - 7.5, 11, 15);
      }
    }

    if (hazards) {
      for (const m of hazards.getDustMotes()) {
        ctx.fillStyle = `rgba(203, 186, 154, ${m.alpha.toFixed(3)})`;
        ctx.fillRect(m.x - m.size * 0.5, m.y - m.size * 0.5, m.size, m.size);
      }
      for (const b of hazards.getActiveHazards()) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = b.lethal ? '#b45309' : '#78716c';
        ctx.beginPath();
        ctx.arc(b.x, b.y - b.z * 0.35, b.radius * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 34px "Cascadia Mono", Consolas, monospace';
    ctx.fillText('MINE RESCUE', LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5 - 52);
    ctx.font = '14px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('ADVENTURE G0144 CORE  ·  12 SUBTERRANEAN SECTORS', LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5 - 8);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText('PRESS [ENTER], [SPACE], OR CLICK TO INITIATE BRIEFING', LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5 + 32);
    ctx.textAlign = 'left';
  } else if (hud.mode === GAME_STATES.LEVEL_BRIEFING) {
    ctx.fillStyle = 'rgba(4, 6, 10, 0.74)';
    ctx.fillRect(0, 96, LOGICAL_WIDTH, LOGICAL_HEIGHT - 96);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 24px "Cascadia Mono", Consolas, monospace';
    ctx.fillText(`SECTOR ${hud.sectorCode}: ${hud.levelName.toUpperCase()}`, LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5 - 46);
    ctx.font = '14px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(
      `WORKERS TRAPPED: ${hud.totalWorkers}   ·   OXYGEN LIMIT: ${Math.round(hud.maxTime)}s   ·   DIFFICULTY: ${hud.difficultyLabel}`,
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.5 - 6
    );
    if (oxygen) {
      for (const c of oxygen.getCanisters()) {
        if (c.collected) {
          if (c.collectFlash > 0) {
            ctx.strokeStyle = `rgba(34, 211, 238, ${c.collectFlash.toFixed(3)})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(c.x, c.y, c.radius + (1 - c.collectFlash) * 20, 0, Math.PI * 2);
            ctx.stroke();
          }
          continue;
        }
        const glow = 0.35 + Math.sin(c.pulsePhase) * 0.2;
        ctx.fillStyle = `rgba(34, 211, 238, ${glow.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.radius + 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#06b6d4';
        ctx.fillRect(c.x - 5, c.y - 7, 10, 14);
        ctx.strokeStyle = '#cffafe';
        ctx.lineWidth = 1;
        ctx.strokeRect(c.x - 5.5, c.y - 7.5, 11, 15);
      }
    }

    if (hazards) {
      for (const m of hazards.getDustMotes()) {
        ctx.fillStyle = `rgba(203, 186, 154, ${m.alpha.toFixed(3)})`;
        ctx.fillRect(m.x - m.size * 0.5, m.y - m.size * 0.5, m.size, m.size);
      }
      for (const b of hazards.getActiveHazards()) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = b.lethal ? '#b45309' : '#78716c';
        ctx.beginPath();
        ctx.arc(b.x, b.y - b.z * 0.35, b.radius * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = '#f59e0b';
    ctx.fillText('PRESS [ENTER], [SPACE], OR CLICK TO DEPLOY', LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5 + 32);
    ctx.textAlign = 'left';
  } else if (hud.mode === GAME_STATES.STAGE_SHIFT_WARNING) {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
    ctx.fillRect(0, 88, LOGICAL_WIDTH, 32);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fca5a5';
    ctx.font = 'bold 13px "Cascadia Mono", Consolas, monospace';
    ctx.fillText(
      `WARNING: ${hud.stageShift.description} (${hud.stageShift.countdown.toFixed(1)}s)`,
      LOGICAL_WIDTH * 0.5,
      97
    );
    ctx.textAlign = 'left';
  } else if (hud.mode === GAME_STATES.LEVEL_COMPLETE) {
    ctx.fillStyle = 'rgba(4, 6, 10, 0.76)';
    ctx.fillRect(0, 96, LOGICAL_WIDTH, LOGICAL_HEIGHT - 96);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 26px "Cascadia Mono", Consolas, monospace';
    ctx.fillText(`SECTOR ${hud.currentLevelIndex} CLEARED`, LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5 - 38);
    ctx.font = '14px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(`TOTAL SCORE: ${hud.score}  |  PRESS [ENTER] OR CLICK TO CONTINUE`, LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5 + 12);
    ctx.textAlign = 'left';
  } else if (hud.mode === GAME_STATES.GAME_OVER) {
    ctx.fillStyle = 'rgba(18, 4, 6, 0.80)';
    ctx.fillRect(0, 96, LOGICAL_WIDTH, LOGICAL_HEIGHT - 96);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ef4444';
    ctx.font = 'bold 28px "Cascadia Mono", Consolas, monospace';
    const causeLabel = hud.failureReason === FAILURE_REASONS.SUFFOCATED ? 'SUFFOCATED' : 'COLLAPSED';
    ctx.fillText(`MISSION FAILED // ${causeLabel}`, LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5 - 40);
    ctx.font = '14px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = '#fca5a5';
    ctx.fillText(hud.failureDetail, LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText('PRESS [R] TO RETRY SECTOR  |  [ENTER] FOR BRIEFING', LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5 + 34);
    ctx.textAlign = 'left';
  } else if (hud.mode === GAME_STATES.VICTORY) {
    ctx.fillStyle = 'rgba(4, 14, 10, 0.80)';
    ctx.fillRect(0, 96, LOGICAL_WIDTH, LOGICAL_HEIGHT - 96);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 28px "Cascadia Mono", Consolas, monospace';
    ctx.fillText('ALL 12 SECTORS EVACUATED', LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5 - 38);
    ctx.font = '14px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(`FINAL SCORE: ${hud.score}  |  PRESS [ENTER] FOR TITLE`, LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5 + 12);
    ctx.textAlign = 'left';
  }

  if (hud.paused) {
    ctx.fillStyle = 'rgba(4, 6, 10, 0.65)';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    if (oxygen) {
      for (const c of oxygen.getCanisters()) {
        if (c.collected) {
          if (c.collectFlash > 0) {
            ctx.strokeStyle = `rgba(34, 211, 238, ${c.collectFlash.toFixed(3)})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(c.x, c.y, c.radius + (1 - c.collectFlash) * 20, 0, Math.PI * 2);
            ctx.stroke();
          }
          continue;
        }
        const glow = 0.35 + Math.sin(c.pulsePhase) * 0.2;
        ctx.fillStyle = `rgba(34, 211, 238, ${glow.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.radius + 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#06b6d4';
        ctx.fillRect(c.x - 5, c.y - 7, 10, 14);
        ctx.strokeStyle = '#cffafe';
        ctx.lineWidth = 1;
        ctx.strokeRect(c.x - 5.5, c.y - 7.5, 11, 15);
      }
    }

    if (hazards) {
      for (const m of hazards.getDustMotes()) {
        ctx.fillStyle = `rgba(203, 186, 154, ${m.alpha.toFixed(3)})`;
        ctx.fillRect(m.x - m.size * 0.5, m.y - m.size * 0.5, m.size, m.size);
      }
      for (const b of hazards.getActiveHazards()) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = b.lethal ? '#b45309' : '#78716c';
        ctx.beginPath();
        ctx.arc(b.x, b.y - b.z * 0.35, b.radius * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 24px "Cascadia Mono", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SYSTEM PAUSED', LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5 - 16);
    ctx.font = '13px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('PRESS [P] TO RESUME  |  [R] QUICK RESTART', LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5 + 16);
    ctx.textAlign = 'left';
  }
}

export function createGameRuntime({
  canvas,
  windowObj = typeof window !== 'undefined' ? window : null,
  documentObj = typeof document !== 'undefined' ? document : null,
  initialMode = GAME_STATES.TITLE,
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
  const tileMap = TileMap.createBlank(TILE_TYPES.EMPTY, true);
  const workers = new WorkerManager();
  const hazards = new HazardManager();
  const oxygen = new OxygenPressureSystem();
  const sonar = new SonarSystem();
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
  };

  const applyCanvasScale = () => {
    const metrics = configureHiDpiCanvas(canvas, ctx, windowObj);
    actorState.dpr = metrics.dpr;
  };

  applyCanvasScale();

  const resetActorPose = () => {
    tileMap.reset();
    workers.reset();
    hazards.reset(tileMap);
    oxygen.reset();
    sonar.reset();
    player.reset(LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.5, 0);
    actorState.sonarPulse = 0;
    actorState.extractFlash = 0;
  };

  const handleFixedUpdate = (dt) => {
    const tickInput = input.consumeTickInput();
    const advanceTriggered = tickInput.confirmPressed || tickInput.mouse.leftPressed;

    if (fsm.mode === GAME_STATES.TITLE) {
      if (advanceTriggered || tickInput.sonarPressed) {
        fsm.startNewGame(1);
      }
      fsm.tick(dt);
      return;
    }

    if (fsm.mode === GAME_STATES.LEVEL_BRIEFING) {
      if (advanceTriggered || tickInput.sonarPressed) {
        resetActorPose();
        fsm.startPlay();
      }
      fsm.tick(dt);
      return;
    }

    if (fsm.mode === GAME_STATES.LEVEL_COMPLETE) {
      if (advanceTriggered || tickInput.sonarPressed) {
        resetActorPose();
        fsm.advanceToNextLevel();
      }
      fsm.tick(dt);
      return;
    }

    if (fsm.mode === GAME_STATES.GAME_OVER) {
      if (tickInput.restartPressed) {
        resetActorPose();
        actorState.restartCount += 1;
        fsm.retryLevel(null, { skipBriefing: true });
      } else if (advanceTriggered) {
        resetActorPose();
        actorState.restartCount += 1;
        fsm.retryLevel(null, { skipBriefing: false });
      }
      fsm.tick(dt);
      return;
    }

    if (fsm.mode === GAME_STATES.VICTORY) {
      if (advanceTriggered || tickInput.sonarPressed) {
        resetActorPose();
        fsm.returnToTitle();
      }
      fsm.tick(dt);
      return;
    }

    // Active gameplay states (PLAYING, STAGE_SHIFT_WARNING)
    if (tickInput.restartPressed) {
      resetActorPose();
      actorState.restartCount += 1;
      fsm.retryLevel(null, { skipBriefing: true });
      return;
    }

    if (tickInput.pausePressed) {
      fsm.togglePause();
    }

    if (fsm.paused) {
      return;
    }

    const stepResult = fsm.tick(dt);
    if (stepResult.expired) {
      if (stepResult.totalCollapse) {
        hazards.triggerTotalCollapse(tileMap, player);
      }
      return;
    }

    if (stepResult.shiftReady && !hazards.hasActiveTectonicWarning()) {
      fsm.resolveStageShift();
    }

    actorState.activeSimTicks += 1;
    player.update(dt, tickInput, tileMap);

    if (tickInput.sonarPressed) {
      const pingResult = sonar.triggerPing(player.x, player.y, {
        tileMap,
        workers,
        hazards,
        fsm,
      });
      if (pingResult.triggered) {
        actorState.sonarPulse = 1;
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
    if (workerEvents.tethered.length > 0) {
      hazards.notifyWorkerRescue('pickup', tileMap);
    }
    if (workerEvents.stabilized.length > 0) {
      hazards.notifyWorkerRescue('stabilized', tileMap);
    }
    if (workerEvents.extracted.length > 0) {
      hazards.notifyWorkerRescue('extracted', tileMap);
    }
    oxygen.update(dt, { player, tileMap, fsm, hazards });
    sonar.update(dt, { tileMap });

    if (tickInput.extractPressed) {
      actorState.extractFlash = 1;
    } else if (actorState.extractFlash > 0) {
      actorState.extractFlash = Math.max(0, actorState.extractFlash - dt * 2.5);
    }
  };

  const handleRender = (renderMeta) => {
    const pos = player.getRenderPosition(renderMeta.alpha);
    const renderActor = {
      ...actorState,
      renderX: pos.x,
      renderY: pos.y,
      radius: player.radius,
      aimAngle: player.aimAngle,
    };
    renderShellTelemetry(ctx, renderActor, fsm.getHudState(), renderMeta, input.peekState(), tileMap, hazards, oxygen, sonar);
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
    tileMap,
    workers,
    hazards,
    oxygen,
    sonar,
    getState: () => {
      const hud = fsm.getHudState();
      const playerSnap = player.getSnapshot();
      return {
        ...actorState,
        probeX: playerSnap.x,
        probeY: playerSnap.y,
        facingAngle: playerSnap.facingAngle,
        player: playerSnap,
        mode: hud.mode,
        paused: hud.paused,
        hud,
      };
    },
    destroy: () => {
      loop.stop();
      input.detach();
      if (windowObj && typeof windowObj.removeEventListener === 'function') {
        windowObj.removeEventListener('resize', onResize);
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
