import {
  GAME_STATES,
  BRIEFING_AUTO_DURATION,
  GameStateMachine,
} from './engine/state.js';
import {
  TILE_TYPES,
  GRID_PIXEL_WIDTH,
  GRID_PIXEL_HEIGHT,
  TileMap,
} from './engine/tilemap.js';
import { PlayerRescuer } from './engine/player.js';
import { findNearestBraceablePillar } from './engine/collision.js';
import { WorkerManager } from './engine/workers.js';
import { HazardManager } from './engine/hazards.js';
import { OxygenPressureSystem } from './engine/oxygen.js';
import { SonarSystem, SONAR_DEFAULT_COOLDOWN } from './engine/sonar.js';
import { GameRenderer } from './render/renderer.js';
import { MineAudioSynth } from './audio/synth.js';
import {
  TOTAL_LEVELS,
  getLevelConfig,
  buildLevelTileMap,
} from './config/levels.js';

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
  mute: Object.freeze(['KeyM']),
});

const EDGE_ACTIONS = Object.freeze(['sonar', 'extract', 'restart', 'pause', 'confirm', 'mute']);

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
    this.queuedTitleNav = [];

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
    this.queuedTitleNav = [];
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

      if (code === 'ArrowLeft' || code === 'KeyA' || code === 'BracketLeft') {
        this.queuedTitleNav.push({ type: 'prev' });
      } else if (code === 'ArrowRight' || code === 'KeyD' || code === 'BracketRight') {
        this.queuedTitleNav.push({ type: 'next' });
      } else if (code === 'Minus' || code === 'NumpadSubtract') {
        this.queuedTitleNav.push({ type: 'direct', value: 11 });
      } else if (code === 'Equal' || code === 'NumpadAdd') {
        this.queuedTitleNav.push({ type: 'direct', value: 12 });
      } else if (/^(Digit|Numpad)[0-9]$/.test(code)) {
        const digit = Number(code.slice(-1));
        this.queuedTitleNav.push({ type: 'digit', value: digit });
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
    const mutePressed = this.queuedActions.has('mute');
    const titleNav = this.queuedTitleNav.length > 0 ? this.queuedTitleNav.splice(0) : [];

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
      mutePressed,
      titleNav,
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

export function createGameRuntime({
  canvas,
  windowObj = typeof window !== 'undefined' ? window : null,
  documentObj = typeof document !== 'undefined' ? document : null,
  initialMode = GAME_STATES.TITLE,
  initialLevel = null,
  createOffscreenCanvas = undefined,
  audioContextFactory = undefined,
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
  let tileMap = TileMap.createBlank(TILE_TYPES.EMPTY, true);
  let activeLevelConfig = null;
  const workers = new WorkerManager();
  const hazards = new HazardManager();
  const oxygen = new OxygenPressureSystem();
  const sonar = new SonarSystem();
  const synth = new MineAudioSynth(
    audioContextFactory ? { audioContextFactory } : {}
  );
  const renderer = new GameRenderer(
    createOffscreenCanvas ? { createOffscreenCanvas } : {}
  );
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
    selectedLevel: Number.isInteger(initialLevel) ? clamp(initialLevel, 1, TOTAL_LEVELS) : 1,
    _digitPrefixTimer: 0,
  };

  const applyCanvasScale = () => {
    const metrics = configureHiDpiCanvas(canvas, ctx, windowObj);
    actorState.dpr = metrics.dpr;
  };

  applyCanvasScale();

  const applyLevelEntities = (cfg) => {
    activeLevelConfig = cfg;
    tileMap = buildLevelTileMap(cfg);
    player.reset(cfg.playerSpawn.x, cfg.playerSpawn.y, cfg.playerSpawn.facingAngle || 0);
    workers.loadWorkers(cfg.workers, {
      rescueMode: cfg.rescueMode,
      stabilizeDuration: cfg.stabilizeDuration,
      autoProximityPickup: cfg.autoProximityPickup,
    });
    hazards.configure({
      stressMultiplier: cfg.stressMultiplier,
      collapseDamage: cfg.collapseDamage,
      boulderCount: cfg.boulderCount,
      chainReactionStress:
        typeof cfg.chainReactionStress === 'number' ? cfg.chainReactionStress : 0,
      chainReactionDelay:
        typeof cfg.chainReactionDelay === 'number' ? cfg.chainReactionDelay : 0.14,
      sonarStressMultiplier:
        typeof cfg.sonarStressMultiplier === 'number' ? cfg.sonarStressMultiplier : 1.0,
      sonarFatigueDecay:
        typeof cfg.sonarFatigueDecay === 'number' ? cfg.sonarFatigueDecay : 0.28,
      bulkheads: cfg.bulkheads || [],
      tectonicShifts: cfg.tectonicShifts || null,
      globalTremor: cfg.globalTremor || null,
      extractionCycle: cfg.extractionCycle || null,
    });
    hazards.reset(tileMap);
    oxygen.loadCanisters(cfg.canisters || []);
    sonar.cooldown =
      typeof cfg.sonarCooldown === 'number' ? cfg.sonarCooldown : SONAR_DEFAULT_COOLDOWN;
    sonar.reset();
    renderer.setLightingProfile(cfg.lighting || null);
    renderer.resetFog();
    renderer.resetEffects();
  };

  const loadLevel = (levelIndex, { enterBriefing = true, resetScore = false } = {}) => {
    const cfg = getLevelConfig(levelIndex);
    if (!cfg) {
      if (resetScore) {
        fsm.startNewGame(levelIndex);
      } else {
        fsm.prepareLevel(levelIndex, null, { enterBriefing });
      }
      return false;
    }

    actorState.selectedLevel = clamp(levelIndex, 1, TOTAL_LEVELS);
    applyLevelEntities(cfg);
    if (resetScore) {
      fsm.startNewGame(levelIndex, cfg);
    } else {
      fsm.prepareLevel(levelIndex, cfg, { enterBriefing });
    }
    if (!enterBriefing && fsm.mode === GAME_STATES.LEVEL_BRIEFING) {
      fsm.startPlay();
    }
    return true;
  };

  const selectTitleLevel = (levelIndex) => {
    const targetLevel = clamp(Math.round(levelIndex), 1, TOTAL_LEVELS);
    actorState.selectedLevel = targetLevel;
    const cfg = getLevelConfig(targetLevel);
    if (cfg && fsm.mode === GAME_STATES.TITLE) {
      applyLevelEntities(cfg);
      fsm.prepareLevel(targetLevel, cfg, { enterBriefing: false });
    }
    return targetLevel;
  };

  if (Number.isInteger(initialLevel)) {
    loadLevel(initialLevel, { enterBriefing: initialMode === GAME_STATES.LEVEL_BRIEFING, resetScore: true });
    if (initialMode === GAME_STATES.TITLE) {
      fsm.returnToTitle();
      selectTitleLevel(actorState.selectedLevel);
    }
  } else if (initialMode === GAME_STATES.TITLE) {
    selectTitleLevel(actorState.selectedLevel);
  }

  const unlockAudioGesture = () => {
    synth.unlock();
    if (fsm.isGameplayState()) {
      synth.startAmbientDrone();
    }
  };
  if (windowObj && typeof windowObj.addEventListener === 'function') {
    windowObj.addEventListener('keydown', unlockAudioGesture);
  }
  if (canvas && typeof canvas.addEventListener === 'function') {
    canvas.addEventListener('mousedown', unlockAudioGesture);
  }

  const resetActorPose = () => {
    tileMap.reset();
    workers.reset();
    hazards.reset(tileMap);
    oxygen.reset();
    sonar.reset();
    renderer.resetFog();
    renderer.resetEffects();
    const spawnX = activeLevelConfig ? activeLevelConfig.playerSpawn.x : LOGICAL_WIDTH * 0.5;
    const spawnY = activeLevelConfig ? activeLevelConfig.playerSpawn.y : LOGICAL_HEIGHT * 0.5;
    const spawnAngle = activeLevelConfig ? activeLevelConfig.playerSpawn.facingAngle || 0 : 0;
    player.reset(spawnX, spawnY, spawnAngle);
    actorState.sonarPulse = 0;
    actorState.extractFlash = 0;
    synth.setPaused(false);
    synth.setAmbientIntensity(0);
  };

  const performInstantRetry = () => {
    resetActorPose();
    actorState.restartCount += 1;
    fsm.retryLevel(activeLevelConfig, { skipBriefing: true });
    synth.startAmbientDrone();
  };

  const handleFixedUpdate = (dt) => {
    const tickInput = input.consumeTickInput();
    if (tickInput.mutePressed) {
      synth.toggleMute();
    }
    const advanceTriggered = tickInput.confirmPressed || tickInput.mouse.leftPressed;
    if (actorState._digitPrefixTimer > 0) {
      actorState._digitPrefixTimer = Math.max(0, actorState._digitPrefixTimer - dt);
    }

    if (fsm.mode === GAME_STATES.TITLE) {
      synth.stopAmbientDrone();

      for (const nav of tickInput.titleNav || []) {
        if (nav.type === 'prev') {
          actorState._digitPrefixTimer = 0;
          selectTitleLevel(((actorState.selectedLevel - 2 + TOTAL_LEVELS) % TOTAL_LEVELS) + 1);
        } else if (nav.type === 'next') {
          actorState._digitPrefixTimer = 0;
          selectTitleLevel((actorState.selectedLevel % TOTAL_LEVELS) + 1);
        } else if (nav.type === 'direct') {
          actorState._digitPrefixTimer = 0;
          selectTitleLevel(nav.value);
        } else if (nav.type === 'digit') {
          if (actorState._digitPrefixTimer > 0 && nav.value >= 0 && nav.value <= 2) {
            actorState._digitPrefixTimer = 0;
            selectTitleLevel(10 + nav.value);
          } else if (nav.value === 1) {
            actorState._digitPrefixTimer = 0.45;
            selectTitleLevel(1);
          } else if (nav.value === 0) {
            actorState._digitPrefixTimer = 0;
            selectTitleLevel(10);
          } else {
            actorState._digitPrefixTimer = 0;
            selectTitleLevel(nav.value);
          }
        }
      }

      let clickedPillAction = null;
      if (tickInput.mouse.leftPressed && typeof renderer.getTitleLayout === 'function') {
        const { pills } = renderer.getTitleLayout();
        const mx = tickInput.mouse.x;
        const my = tickInput.mouse.y;
        const hitPill = pills.find((p) => mx >= p.x && mx <= p.x + p.w && my >= p.y && my <= p.y + p.h);
        if (hitPill) {
          if (hitPill.level !== actorState.selectedLevel) {
            selectTitleLevel(hitPill.level);
            clickedPillAction = 'selected';
          } else {
            clickedPillAction = 'launch';
          }
        }
      }

      if (
        clickedPillAction === 'launch' ||
        (clickedPillAction !== 'selected' && (advanceTriggered || tickInput.sonarPressed))
      ) {
        synth.unlock();
        loadLevel(actorState.selectedLevel, { enterBriefing: true, resetScore: true });
      }
      fsm.tick(dt);
      return;
    }

    if (fsm.mode === GAME_STATES.LEVEL_BRIEFING) {
      fsm.tick(dt);
      const autoReady = fsm.getHudState().stateElapsed >= BRIEFING_AUTO_DURATION;
      if (tickInput.restartPressed) {
        synth.unlock();
        performInstantRetry();
      } else if (advanceTriggered || tickInput.sonarPressed || autoReady) {
        synth.unlock();
        resetActorPose();
        fsm.startPlay();
        synth.startAmbientDrone();
      }
      return;
    }

    if (fsm.mode === GAME_STATES.LEVEL_COMPLETE) {
      synth.stopAmbientDrone();
      if (tickInput.restartPressed) {
        performInstantRetry();
        return;
      }
      if (advanceTriggered || tickInput.sonarPressed) {
        const nextIdx = fsm.currentLevelIndex + 1;
        const nextCfg = getLevelConfig(nextIdx);
        const nextMode = fsm.advanceToNextLevel(nextCfg);
        if (nextMode === GAME_STATES.LEVEL_BRIEFING && nextCfg) {
          applyLevelEntities(nextCfg);
        } else {
          resetActorPose();
        }
      }
      fsm.tick(dt);
      return;
    }

    if (fsm.mode === GAME_STATES.GAME_OVER) {
      synth.stopAmbientDrone();
      if (tickInput.restartPressed) {
        performInstantRetry();
      } else if (advanceTriggered) {
        resetActorPose();
        actorState.restartCount += 1;
        fsm.retryLevel(activeLevelConfig, { skipBriefing: false });
      }
      fsm.tick(dt);
      renderer.processStepEvents(dt, { hazards, hud: fsm.getHudState() });
      return;
    }

    if (fsm.mode === GAME_STATES.VICTORY) {
      synth.stopAmbientDrone();
      if (advanceTriggered || tickInput.sonarPressed) {
        resetActorPose();
        fsm.returnToTitle();
        selectTitleLevel(1);
      }
      fsm.tick(dt);
      return;
    }

    // Active gameplay states (PLAYING, STAGE_SHIFT_WARNING)
    if (tickInput.restartPressed) {
      performInstantRetry();
      return;
    }

    if (tickInput.pausePressed) {
      const nextPaused = fsm.togglePause();
      synth.setPaused(nextPaused);
    }

    if (fsm.paused) {
      return;
    }

    synth.startAmbientDrone();

    const stepResult = fsm.tick(dt);
    if (stepResult.countdownTick !== null) {
      synth.playCountdownTick({
        remainingSeconds: stepResult.countdownTick,
        critical: stepResult.countdownTick <= 10,
      });
    }
    if (stepResult.expired) {
      if (stepResult.totalCollapse) {
        hazards.triggerTotalCollapse(tileMap, player);
        renderer.emitCollapseExplosion(player.x, player.y, 18);
        renderer.triggerDirectionalShake(0.86, 0.5, 1.0, 0.45);
        synth.playGameOver({ reason: fsm.getHudState().failureReason });
      }
      synth.stopAmbientDrone();
      return;
    }

    if (stepResult.shiftReady && !hazards.hasActiveTectonicWarning()) {
      fsm.resolveStageShift();
    }

    actorState.activeSimTicks += 1;
    player.update(dt, tickInput, tileMap);

    let pingResult = null;
    if (tickInput.sonarPressed) {
      pingResult = sonar.triggerPing(player.x, player.y, {
        tileMap,
        workers,
        hazards,
        fsm,
      });
      if (pingResult.triggered) {
        actorState.sonarPulse = 1;
        synth.playSonarPing({ excessive: Boolean(pingResult.vibrationResult?.excessive) });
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
    for (const [eventKey, rescueKind] of [
      ['tethered', 'pickup'],
      ['stabilized', 'stabilized'],
      ['extracted', 'extracted'],
    ]) {
      const list = workerEvents[eventKey];
      if (list.length > 0) {
        const shifted = hazards.notifyWorkerRescue(rescueKind, tileMap, {
          fsm,
          events: hazardEvents,
          count: list.length,
        });
        hazardEvents.bulkheadShifts.push(...shifted);
        synth.playRescueChime({ kind: rescueKind });
      }
    }
    const oxygenEvents = oxygen.update(dt, { player, tileMap, fsm, hazards });
    if (oxygenEvents.collected.length > 0) {
      synth.playRescueChime({ kind: 'canister' });
    }
    sonar.update(dt, { tileMap });

    for (const creak of hazardEvents.creaks) {
      synth.playRockCrackle({ intensity: creak.intensity, volume: creak.volumeHint });
    }
    for (const tw of hazardEvents.tremorWarnings) {
      synth.playRockCrackle({ intensity: 0.75, volume: 0.6 });
    }
    if (hazardEvents.collapses.length > 0 || hazardEvents.tectonicShifts.length > 0) {
      synth.playCaveInRumble({ intensity: 1.0 });
    } else if (hazardEvents.tremorPulses.length > 0) {
      synth.playCaveInRumble({ intensity: 0.72 });
    } else if (hazardEvents.boulderImpacts.length > 0) {
      synth.playCaveInRumble({ intensity: 0.55 });
    }
    for (const bw of hazardEvents.bulkheadWarnings) {
      synth.playBulkheadShift({ warningOnly: true });
    }
    if (hazardEvents.tectonicWarnings.length > 0 || hazardEvents.extractionWarnings.length > 0) {
      synth.playBulkheadShift({ warningOnly: true });
    }
    for (const bs of hazardEvents.bulkheadShifts) {
      synth.playBulkheadShift({ warningOnly: false });
    }
    for (const es of hazardEvents.extractionShifts) {
      synth.playBulkheadShift({ warningOnly: false });
    }
    for (const beacon of workerEvents.beacons) {
      synth.playDistressBeep({ panicked: beacon.panicked, volume: beacon.volumeHint });
    }
    if (fsm.mode === GAME_STATES.LEVEL_COMPLETE) {
      synth.playRescueChime({ kind: 'extracted' });
      synth.stopAmbientDrone();
    } else if (fsm.mode === GAME_STATES.GAME_OVER) {
      synth.playGameOver({ reason: fsm.getHudState().failureReason });
      synth.stopAmbientDrone();
    } else {
      synth.setAmbientIntensity(Math.max(oxygenEvents.pressureLevel, hazardEvents.cameraShake));
    }

    renderer.processStepEvents(dt, {
      hazardEvents,
      workerEvents,
      oxygenEvents,
      pingResult,
      player,
      tileMap,
      hazards,
      sonar,
      hud: fsm.getHudState(),
    });

    if (tickInput.extractPressed) {
      actorState.extractFlash = 1;
      if (workerEvents.tethered.length === 0 && workerEvents.stabilized.length === 0) {
        const nearPillar = findNearestBraceablePillar(player, tileMap, 48);
        if (nearPillar && tileMap.bracePillar(nearPillar.cell.col, nearPillar.cell.row)) {
          renderer.emitSonarRipple(nearPillar.x, nearPillar.y, {
            maxRadius: 30,
            speed: 95,
            color: '52, 211, 153',
            lineWidth: 1.6,
          });
          synth.playBulkheadShift({ warningOnly: true });
        }
      }
    } else if (actorState.extractFlash > 0) {
      actorState.extractFlash = Math.max(0, actorState.extractFlash - dt * 2.5);
    }
  };

  const handleRender = (renderMeta) => {
    renderer.render(ctx, {
      alpha: renderMeta.alpha,
      simTime: renderMeta.simTime,
      tileMap,
      player,
      workers,
      hazards,
      oxygen,
      sonar,
      hud: fsm.getHudState(),
      inputSnapshot: input.peekState(),
      muted: synth.isMuted(),
      selectedLevel: actorState.selectedLevel,
    });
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
    get tileMap() { return tileMap; },
    workers,
    hazards,
    oxygen,
    sonar,
    synth,
    renderer,
    loadLevel,
    selectLevel: selectTitleLevel,
    get selectedLevel() { return actorState.selectedLevel; },
    getState: () => {
      const hud = fsm.getHudState();
      const playerSnap = player.getSnapshot();
      return {
        ...actorState,
        probeX: playerSnap.x,
        probeY: playerSnap.y,
        facingAngle: playerSnap.facingAngle,
        player: playerSnap,
        muted: synth.isMuted(),
        mode: hud.mode,
        paused: hud.paused,
        hud,
      };
    },
    destroy: () => {
      loop.stop();
      input.detach();
      synth.destroy();
      if (windowObj && typeof windowObj.removeEventListener === 'function') {
        windowObj.removeEventListener('resize', onResize);
        windowObj.removeEventListener('keydown', unlockAudioGesture);
      }
      if (canvas && typeof canvas.removeEventListener === 'function') {
        canvas.removeEventListener('mousedown', unlockAudioGesture);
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
