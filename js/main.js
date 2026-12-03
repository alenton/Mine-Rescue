export const LOGICAL_WIDTH = 960;
export const LOGICAL_HEIGHT = 640;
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

function renderShellTelemetry(ctx, state, renderMeta, inputSnapshot) {
  ctx.fillStyle = '#05080d';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.05)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= LOGICAL_WIDTH; x += 32) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, LOGICAL_HEIGHT);
  }
  for (let y = 0; y <= LOGICAL_HEIGHT; y += 32) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(LOGICAL_WIDTH, y + 0.5);
  }
  ctx.stroke();

  if (state.sonarPulse > 0) {
    const progress = 1 - state.sonarPulse;
    const radius = 18 + progress * 210;
    ctx.strokeStyle = `rgba(56, 189, 248, ${(state.sonarPulse * 0.75).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(state.probeX, state.probeY, radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (state.extractFlash > 0) {
    ctx.strokeStyle = `rgba(52, 211, 153, ${(state.extractFlash * 0.85).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(state.probeX - 18, state.probeY - 18, 36, 36);
  }

  const aimAngle = inputSnapshot.mouse.hasMoved
    ? Math.atan2(inputSnapshot.mouse.y - state.probeY, inputSnapshot.mouse.x - state.probeX)
    : state.facingAngle;

  ctx.save();
  ctx.translate(state.probeX, state.probeY);
  ctx.rotate(aimAngle);
  const coneGrad = ctx.createRadialGradient(0, 0, 6, 0, 0, 170);
  coneGrad.addColorStop(0, 'rgba(245, 158, 11, 0.28)');
  coneGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 170, -0.38, 0.38);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(state.probeX, state.probeY, 8, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(state.probeX, state.probeY);
  ctx.lineTo(
    state.probeX + Math.cos(aimAngle) * 16,
    state.probeY + Math.sin(aimAngle) * 16
  );
  ctx.stroke();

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

  ctx.fillStyle = 'rgba(10, 14, 21, 0.86)';
  ctx.fillRect(16, 16, 336, 118);
  ctx.strokeStyle = state.paused ? '#f59e0b' : '#263244';
  ctx.lineWidth = 1;
  ctx.strokeRect(16.5, 16.5, 335, 117);

  ctx.font = '12px "Cascadia Mono", Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#f59e0b';
  ctx.fillText('MINE RESCUE // LOOP & INPUT ONLINE', 28, 26);

  ctx.fillStyle = '#9fb0c7';
  ctx.fillText(
    `SIM TICK: ${String(renderMeta.tickCount).padStart(5, '0')}  DT: ${(renderMeta.fixedDt * 1000).toFixed(2)}ms  DPR: ${state.dpr.toFixed(2)}x`,
    28,
    48
  );
  ctx.fillText(
    `MOVE: (${inputSnapshot.move.x.toFixed(2)}, ${inputSnapshot.move.y.toFixed(2)})  STATE: ${state.paused ? 'PAUSED' : 'ACTIVE'}`,
    28,
    68
  );
  ctx.fillText(
    `AIM: (${Math.round(inputSnapshot.mouse.x)}, ${Math.round(inputSnapshot.mouse.y)})  RESETS: ${state.restartCount}`,
    28,
    88
  );
  ctx.fillStyle = '#6b7c93';
  ctx.fillText('[WASD/ARROWS] MOVE  [SPACE] SONAR  [E] EXTRACT  [P] PAUSE  [R] RESET', 28, 110);

  if (state.paused) {
    ctx.fillStyle = 'rgba(4, 6, 10, 0.65)';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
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

  const runtimeState = {
    dpr: 1,
    paused: false,
    restartCount: 0,
    activeSimTicks: 0,
    probeX: LOGICAL_WIDTH * 0.5,
    probeY: LOGICAL_HEIGHT * 0.5,
    facingAngle: 0,
    sonarPulse: 0,
    extractFlash: 0,
  };

  const applyCanvasScale = () => {
    const metrics = configureHiDpiCanvas(canvas, ctx, windowObj);
    runtimeState.dpr = metrics.dpr;
  };

  applyCanvasScale();

  const resetSimulationState = () => {
    runtimeState.paused = false;
    runtimeState.probeX = LOGICAL_WIDTH * 0.5;
    runtimeState.probeY = LOGICAL_HEIGHT * 0.5;
    runtimeState.facingAngle = 0;
    runtimeState.sonarPulse = 0;
    runtimeState.extractFlash = 0;
    runtimeState.restartCount += 1;
  };

  const handleFixedUpdate = (dt) => {
    const tickInput = input.consumeTickInput();

    if (tickInput.restartPressed) {
      resetSimulationState();
      return;
    }

    if (tickInput.pausePressed) {
      runtimeState.paused = !runtimeState.paused;
    }

    if (runtimeState.paused) {
      return;
    }

    runtimeState.activeSimTicks += 1;

    const moveSpeed = 190;
    if (tickInput.move.moving) {
      runtimeState.probeX = clamp(
        runtimeState.probeX + tickInput.move.x * moveSpeed * dt,
        24,
        LOGICAL_WIDTH - 24
      );
      runtimeState.probeY = clamp(
        runtimeState.probeY + tickInput.move.y * moveSpeed * dt,
        24,
        LOGICAL_HEIGHT - 24
      );
      runtimeState.facingAngle = Math.atan2(tickInput.move.y, tickInput.move.x);
    }

    if (tickInput.sonarPressed) {
      runtimeState.sonarPulse = 1;
    } else if (runtimeState.sonarPulse > 0) {
      runtimeState.sonarPulse = Math.max(0, runtimeState.sonarPulse - dt * 1.6);
    }

    if (tickInput.extractPressed) {
      runtimeState.extractFlash = 1;
    } else if (runtimeState.extractFlash > 0) {
      runtimeState.extractFlash = Math.max(0, runtimeState.extractFlash - dt * 2.5);
    }
  };

  const handleRender = (renderMeta) => {
    renderShellTelemetry(ctx, runtimeState, renderMeta, input.peekState());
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
    getState: () => ({ ...runtimeState }),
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
