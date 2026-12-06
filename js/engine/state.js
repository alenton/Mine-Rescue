export const MIN_LEVEL_INDEX = 1;
export const MAX_LEVEL_INDEX = 12;
export const BRIEFING_AUTO_DURATION = 2.0;

export const GAME_STATES = Object.freeze({
  TITLE: 'TITLE',
  LEVEL_BRIEFING: 'LEVEL_BRIEFING',
  PLAYING: 'PLAYING',
  STAGE_SHIFT_WARNING: 'STAGE_SHIFT_WARNING',
  LEVEL_COMPLETE: 'LEVEL_COMPLETE',
  GAME_OVER: 'GAME_OVER',
  VICTORY: 'VICTORY',
});

export const FAILURE_REASONS = Object.freeze({
  COLLAPSED: 'collapsed',
  SUFFOCATED: 'suffocated',
});

export const ALLOWED_TRANSITIONS = Object.freeze({
  [GAME_STATES.TITLE]: Object.freeze([
    GAME_STATES.LEVEL_BRIEFING,
    GAME_STATES.PLAYING,
  ]),
  [GAME_STATES.LEVEL_BRIEFING]: Object.freeze([
    GAME_STATES.PLAYING,
    GAME_STATES.TITLE,
  ]),
  [GAME_STATES.PLAYING]: Object.freeze([
    GAME_STATES.STAGE_SHIFT_WARNING,
    GAME_STATES.LEVEL_COMPLETE,
    GAME_STATES.GAME_OVER,
    GAME_STATES.LEVEL_BRIEFING,
    GAME_STATES.PLAYING,
    GAME_STATES.TITLE,
  ]),
  [GAME_STATES.STAGE_SHIFT_WARNING]: Object.freeze([
    GAME_STATES.PLAYING,
    GAME_STATES.LEVEL_COMPLETE,
    GAME_STATES.GAME_OVER,
    GAME_STATES.LEVEL_BRIEFING,
    GAME_STATES.TITLE,
  ]),
  [GAME_STATES.LEVEL_COMPLETE]: Object.freeze([
    GAME_STATES.LEVEL_BRIEFING,
    GAME_STATES.PLAYING,
    GAME_STATES.VICTORY,
    GAME_STATES.TITLE,
  ]),
  [GAME_STATES.GAME_OVER]: Object.freeze([
    GAME_STATES.LEVEL_BRIEFING,
    GAME_STATES.PLAYING,
    GAME_STATES.TITLE,
  ]),
  [GAME_STATES.VICTORY]: Object.freeze([
    GAME_STATES.TITLE,
    GAME_STATES.LEVEL_BRIEFING,
  ]),
});

const DEFAULT_LEVEL_DEFAULTS = Object.freeze({
  totalWorkers: 2,
  timeLimit: 75,
  structuralIntegrity: 100,
  name: 'Shaft Sector',
  sectorCode: 'S-01',
  difficultyLabel: 'HARD',
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function assertValidLevelIndex(levelIndex, maxLevel = MAX_LEVEL_INDEX) {
  if (!Number.isInteger(levelIndex) || levelIndex < MIN_LEVEL_INDEX || levelIndex > maxLevel) {
    throw new RangeError(
      `Invalid level index "${levelIndex}". Expected integer in [${MIN_LEVEL_INDEX}..${maxLevel}].`
    );
  }
}

function normalizeLevelConfig(levelIndex, config = null) {
  const src = config && typeof config === 'object' ? config : {};
  const totalWorkers = Number.isInteger(src.totalWorkers) && src.totalWorkers > 0
    ? src.totalWorkers
    : Array.isArray(src.workers) && src.workers.length > 0
      ? src.workers.length
      : DEFAULT_LEVEL_DEFAULTS.totalWorkers;

  const timeLimit = typeof src.timeLimit === 'number' && src.timeLimit > 0
    ? src.timeLimit
    : typeof src.oxygenTime === 'number' && src.oxygenTime > 0
      ? src.oxygenTime
      : Math.max(45, 85 - (levelIndex - 1) * 2);

  const structuralIntegrity = typeof src.structuralIntegrity === 'number' && src.structuralIntegrity > 0
    ? clamp(src.structuralIntegrity, 1, 100)
    : DEFAULT_LEVEL_DEFAULTS.structuralIntegrity;

  const code = typeof src.sectorCode === 'string' && src.sectorCode.trim()
    ? src.sectorCode.trim()
    : `S-${String(levelIndex).padStart(2, '0')}`;

  const name = typeof src.name === 'string' && src.name.trim()
    ? src.name.trim()
    : `${DEFAULT_LEVEL_DEFAULTS.name} ${String(levelIndex).padStart(2, '0')}`;

  const difficultyLabel = typeof src.difficultyLabel === 'string' && src.difficultyLabel.trim()
    ? src.difficultyLabel.trim()
    : DEFAULT_LEVEL_DEFAULTS.difficultyLabel;

  const briefingNote = typeof src.briefingNote === 'string' ? src.briefingNote.trim() : '';

  return {
    id: levelIndex,
    name,
    sectorCode: code,
    difficultyLabel,
    briefingNote,
    totalWorkers,
    timeLimit,
    structuralIntegrity,
  };
}

/**
 * Centralized finite state machine and reactive HUD/gameplay store for Mine Rescue.
 */
export class GameStateMachine {
  constructor({
    initialLevel = MIN_LEVEL_INDEX,
    totalLevels = MAX_LEVEL_INDEX,
    initialMode = GAME_STATES.TITLE,
  } = {}) {
    if (!Number.isInteger(totalLevels) || totalLevels < MIN_LEVEL_INDEX || totalLevels > MAX_LEVEL_INDEX) {
      throw new RangeError(`totalLevels must be an integer in [${MIN_LEVEL_INDEX}..${MAX_LEVEL_INDEX}].`);
    }
    assertValidLevelIndex(initialLevel, totalLevels);

    if (!Object.values(GAME_STATES).includes(initialMode)) {
      throw new Error(`Invalid initial FSM state "${initialMode}".`);
    }

    this._listeners = new Set();
    this._totalLevels = totalLevels;

    const initialConfig = normalizeLevelConfig(initialLevel);

    this._state = {
      mode: initialMode,
      previousMode: null,
      paused: false,
      currentLevelIndex: initialLevel,
      totalLevels,
      highestUnlockedLevel: initialLevel,
      score: 0,
      bestScore: 0,
      levelEntryScore: 0,
      rescuedCount: 0,
      carryingCount: 0,
      totalWorkers: initialConfig.totalWorkers,
      remainingTime: initialConfig.timeLimit,
      maxTime: initialConfig.timeLimit,
      structuralIntegrity: initialConfig.structuralIntegrity,
      maxIntegrity: 100,
      sonarCooldown: 0,
      sonarMaxCooldown: 2.2,
      failureReason: null,
      failureDetail: '',
      stateElapsed: 0,
      levelElapsed: 0,
      levelMeta: {
        id: initialConfig.id,
        name: initialConfig.name,
        sectorCode: initialConfig.sectorCode,
        difficultyLabel: initialConfig.difficultyLabel,
        briefingNote: initialConfig.briefingNote,
      },
      stageShift: {
        active: initialMode === GAME_STATES.STAGE_SHIFT_WARNING,
        countdown: 0,
        duration: 0,
        shiftCount: 0,
        description: '',
      },
      lastLevelBreakdown: null,
      lastLevelConfig: initialConfig,
    };
  }

  subscribe(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError('State subscriber must be a function.');
    }
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  _emit(eventType, payload = {}) {
    if (this._listeners.size === 0) {
      return;
    }
    const snapshot = this.getSnapshot();
    for (const listener of this._listeners) {
      listener({ type: eventType, ...payload }, snapshot);
    }
  }

  get mode() {
    return this._state.mode;
  }

  get paused() {
    return this._state.paused;
  }

  get currentLevelIndex() {
    return this._state.currentLevelIndex;
  }

  get totalLevels() {
    return this._state.totalLevels;
  }

  isGameplayState() {
    return (
      this._state.mode === GAME_STATES.PLAYING ||
      this._state.mode === GAME_STATES.STAGE_SHIFT_WARNING
    );
  }

  isRunningGameplay() {
    return this.isGameplayState() && !this._state.paused;
  }

  isAllWorkersRescued() {
    return this._state.totalWorkers > 0 && this._state.rescuedCount >= this._state.totalWorkers;
  }

  canTransition(nextState) {
    if (!Object.values(GAME_STATES).includes(nextState)) {
      return false;
    }
    const allowed = ALLOWED_TRANSITIONS[this._state.mode];
    return Boolean(allowed && allowed.includes(nextState));
  }

  transition(nextState, meta = {}) {
    if (!this.canTransition(nextState)) {
      throw new Error(
        `Illegal FSM transition: "${this._state.mode}" -> "${nextState}".`
      );
    }

    const previousMode = this._state.mode;
    this._state.previousMode = previousMode;
    this._state.mode = nextState;
    this._state.stateElapsed = 0;

    if (nextState !== GAME_STATES.PLAYING && nextState !== GAME_STATES.STAGE_SHIFT_WARNING) {
      this._state.paused = false;
    }

    if (nextState !== GAME_STATES.STAGE_SHIFT_WARNING) {
      this._state.stageShift.active = false;
      this._state.stageShift.countdown = 0;
    }

    this._emit('transition', { from: previousMode, to: nextState, meta });
    return nextState;
  }

  _applyLevelConfiguration(levelIndex, levelConfig = null) {
    assertValidLevelIndex(levelIndex, this._state.totalLevels);
    const normalized = normalizeLevelConfig(levelIndex, levelConfig);

    this._state.currentLevelIndex = levelIndex;
    this._state.highestUnlockedLevel = Math.max(this._state.highestUnlockedLevel, levelIndex);
    this._state.rescuedCount = 0;
    this._state.carryingCount = 0;
    this._state.totalWorkers = normalized.totalWorkers;
    this._state.remainingTime = normalized.timeLimit;
    this._state.maxTime = normalized.timeLimit;
    this._state.structuralIntegrity = normalized.structuralIntegrity;
    this._state.maxIntegrity = 100;
    this._state.sonarCooldown = 0;
    this._state.failureReason = null;
    this._state.failureDetail = '';
    this._state.levelElapsed = 0;
    this._state.paused = false;
    this._state.lastLevelBreakdown = null;
    this._state.levelMeta = {
      id: normalized.id,
      name: normalized.name,
      sectorCode: normalized.sectorCode,
      difficultyLabel: normalized.difficultyLabel,
      briefingNote: normalized.briefingNote,
    };
    this._state.lastLevelConfig = normalized;
    this._state.stageShift = {
      active: false,
      countdown: 0,
      duration: 0,
      shiftCount: 0,
      description: '',
    };
  }

  startNewGame(startLevel = MIN_LEVEL_INDEX, levelConfig = null) {
    assertValidLevelIndex(startLevel, this._state.totalLevels);
    this._state.score = 0;
    this._state.levelEntryScore = 0;
    this._applyLevelConfiguration(startLevel, levelConfig);
    if (this._state.mode !== GAME_STATES.TITLE) {
      this.transition(GAME_STATES.TITLE);
    }
    this.transition(GAME_STATES.LEVEL_BRIEFING, { levelIndex: startLevel });
    this._emit('hud_change', { reason: 'new_game' });
  }

  prepareLevel(levelIndex, levelConfig = null, { enterBriefing = true } = {}) {
    assertValidLevelIndex(levelIndex, this._state.totalLevels);
    this._state.levelEntryScore = this._state.score;
    this._applyLevelConfiguration(levelIndex, levelConfig);
    if (enterBriefing && this._state.mode !== GAME_STATES.LEVEL_BRIEFING) {
      this.transition(GAME_STATES.LEVEL_BRIEFING, { levelIndex });
    }
    this._emit('hud_change', { reason: 'prepare_level' });
  }

  startPlay() {
    if (this._state.mode !== GAME_STATES.LEVEL_BRIEFING && this._state.mode !== GAME_STATES.TITLE) {
      throw new Error(`Cannot start play from state "${this._state.mode}".`);
    }
    this._state.paused = false;
    this._state.levelEntryScore = this._state.score;
    this.transition(GAME_STATES.PLAYING, { levelIndex: this._state.currentLevelIndex });
    this._emit('hud_change', { reason: 'start_play' });
  }

  setPaused(paused) {
    const nextPaused = Boolean(paused);
    if (!this.isGameplayState()) {
      return false;
    }
    if (this._state.paused === nextPaused) {
      return this._state.paused;
    }
    this._state.paused = nextPaused;
    this._emit('pause', { paused: nextPaused });
    return nextPaused;
  }

  togglePause() {
    return this.setPaused(!this._state.paused);
  }

  triggerStageShiftWarning({
    duration = 2.5,
    description = 'SEISMIC FAULT SHIFT IMMINENT',
  } = {}) {
    if (this._state.mode !== GAME_STATES.PLAYING) {
      return false;
    }
    const safeDuration = Math.max(0.5, duration);
    this._state.stageShift = {
      active: true,
      countdown: safeDuration,
      duration: safeDuration,
      shiftCount: this._state.stageShift.shiftCount + 1,
      description,
    };
    this.transition(GAME_STATES.STAGE_SHIFT_WARNING, {
      duration: safeDuration,
      shiftCount: this._state.stageShift.shiftCount,
      description,
    });
    this._emit('shift_warning', { ...this._state.stageShift });
    return true;
  }

  resolveStageShift() {
    if (this._state.mode !== GAME_STATES.STAGE_SHIFT_WARNING) {
      return false;
    }
    this._state.stageShift.active = false;
    this._state.stageShift.countdown = 0;
    this.transition(GAME_STATES.PLAYING, {
      shiftCount: this._state.stageShift.shiftCount,
      resolved: true,
    });
    this._emit('hud_change', { reason: 'shift_resolved' });
    return true;
  }

  recordWorkerPickup(count = 1) {
    if (!this.isGameplayState() || count <= 0) {
      return 0;
    }
    const remainingUnclaimed = Math.max(
      0,
      this._state.totalWorkers - this._state.rescuedCount - this._state.carryingCount
    );
    const added = Math.min(count, remainingUnclaimed);
    if (added > 0) {
      this._state.carryingCount += added;
      this._emit('rescue_pickup', { added, carryingCount: this._state.carryingCount });
    }
    return added;
  }

  recordWorkerRescued(count = 1) {
    if (!this.isGameplayState() || count <= 0) {
      return 0;
    }
    const remainingToRescue = Math.max(0, this._state.totalWorkers - this._state.rescuedCount);
    const rescued = Math.min(count, remainingToRescue);
    if (rescued <= 0) {
      return 0;
    }

    this._state.rescuedCount += rescued;
    this._state.carryingCount = Math.max(0, this._state.carryingCount - rescued);

    const pointsPerWorker = 250 + this._state.currentLevelIndex * 50;
    const earned = rescued * pointsPerWorker;
    this.addScore(earned);

    this._emit('rescue', {
      rescued,
      rescuedCount: this._state.rescuedCount,
      totalWorkers: this._state.totalWorkers,
      earned,
    });
    return rescued;
  }

  addScore(points) {
    if (!Number.isFinite(points) || points === 0) {
      return this._state.score;
    }
    this._state.score = Math.max(0, Math.round(this._state.score + points));
    this._state.bestScore = Math.max(this._state.bestScore, this._state.score);
    this._emit('score', { score: this._state.score, bestScore: this._state.bestScore });
    return this._state.score;
  }

  applyStructuralDamage(amount, detail = 'Tunnel structure compromised') {
    if (!this.isGameplayState() || !Number.isFinite(amount) || amount <= 0) {
      return this._state.structuralIntegrity;
    }
    const nextIntegrity = clamp(this._state.structuralIntegrity - amount, 0, this._state.maxIntegrity);
    this._state.structuralIntegrity = nextIntegrity;
    this._emit('damage', {
      amount,
      structuralIntegrity: nextIntegrity,
      detail,
    });

    if (nextIntegrity <= 0) {
      this.triggerGameOver(FAILURE_REASONS.COLLAPSED, detail);
    }
    return nextIntegrity;
  }

  repairIntegrity(amount) {
    if (!Number.isFinite(amount) || amount <= 0) {
      return this._state.structuralIntegrity;
    }
    this._state.structuralIntegrity = clamp(
      this._state.structuralIntegrity + amount,
      0,
      this._state.maxIntegrity
    );
    this._emit('hud_change', { reason: 'repair_integrity' });
    return this._state.structuralIntegrity;
  }

  addOxygenTime(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) {
      return this._state.remainingTime;
    }
    this._state.remainingTime = clamp(
      this._state.remainingTime + seconds,
      0,
      this._state.maxTime + 30
    );
    this._emit('hud_change', { reason: 'oxygen_added', seconds });
    return this._state.remainingTime;
  }

  triggerSonar(cooldown = this._state.sonarMaxCooldown) {
    if (!this.isGameplayState() || this._state.sonarCooldown > 0) {
      return false;
    }
    this._state.sonarMaxCooldown = Math.max(0.25, cooldown);
    this._state.sonarCooldown = this._state.sonarMaxCooldown;
    this._emit('hud_change', { reason: 'sonar' });
    return true;
  }

  completeLevel() {
    if (!this.isGameplayState()) {
      throw new Error(`Cannot complete level from state "${this._state.mode}".`);
    }

    const levelClearBonus = 500 * this._state.currentLevelIndex;
    const timeBonus = Math.round(this._state.remainingTime * 15);
    const integrityBonus = Math.round(this._state.structuralIntegrity * 10);
    const totalBonus = levelClearBonus + timeBonus + integrityBonus;

    this.addScore(totalBonus);

    this._state.lastLevelBreakdown = {
      levelIndex: this._state.currentLevelIndex,
      levelClearBonus,
      timeBonus,
      integrityBonus,
      totalBonus,
      remainingTime: this._state.remainingTime,
      structuralIntegrity: this._state.structuralIntegrity,
      rescuedCount: this._state.rescuedCount,
      totalWorkers: this._state.totalWorkers,
      levelElapsed: this._state.levelElapsed,
    };

    if (this._state.currentLevelIndex < this._state.totalLevels) {
      this._state.highestUnlockedLevel = Math.max(
        this._state.highestUnlockedLevel,
        this._state.currentLevelIndex + 1
      );
    }

    this.transition(GAME_STATES.LEVEL_COMPLETE, this._state.lastLevelBreakdown);
    this._emit('hud_change', { reason: 'level_complete' });
    return this._state.lastLevelBreakdown;
  }

  advanceToNextLevel(nextLevelConfig = null) {
    if (this._state.mode !== GAME_STATES.LEVEL_COMPLETE) {
      throw new Error(`Cannot advance level from state "${this._state.mode}".`);
    }

    if (this._state.currentLevelIndex >= this._state.totalLevels) {
      this.transition(GAME_STATES.VICTORY, {
        finalScore: this._state.score,
        bestScore: this._state.bestScore,
      });
      this._emit('hud_change', { reason: 'victory' });
      return GAME_STATES.VICTORY;
    }

    const nextIndex = this._state.currentLevelIndex + 1;
    this._state.levelEntryScore = this._state.score;
    this._applyLevelConfiguration(nextIndex, nextLevelConfig);
    this.transition(GAME_STATES.LEVEL_BRIEFING, { levelIndex: nextIndex });
    this._emit('hud_change', { reason: 'next_level' });
    return GAME_STATES.LEVEL_BRIEFING;
  }

  triggerGameOver(reason = FAILURE_REASONS.COLLAPSED, detail = '') {
    if (!this.isGameplayState()) {
      return false;
    }
    const validReason = Object.values(FAILURE_REASONS).includes(reason)
      ? reason
      : FAILURE_REASONS.COLLAPSED;

    const defaultDetail =
      validReason === FAILURE_REASONS.SUFFOCATED
        ? 'Oxygen reserve depleted before extraction'
        : 'Crushed in subterranean collapse';

    this._state.failureReason = validReason;
    this._state.failureDetail = detail || defaultDetail;
    this.transition(GAME_STATES.GAME_OVER, {
      reason: validReason,
      detail: this._state.failureDetail,
      levelIndex: this._state.currentLevelIndex,
    });
    this._emit('game_over', {
      reason: validReason,
      detail: this._state.failureDetail,
    });
    return true;
  }

  retryLevel(levelConfig = null, { skipBriefing = false } = {}) {
    const levelToRetry = this._state.currentLevelIndex;
    const config = levelConfig || this._state.lastLevelConfig;
    this._state.score = this._state.levelEntryScore;
    this._applyLevelConfiguration(levelToRetry, config);

    const targetMode = skipBriefing ? GAME_STATES.PLAYING : GAME_STATES.LEVEL_BRIEFING;
    if (this._state.mode === GAME_STATES.TITLE) {
      this.transition(GAME_STATES.LEVEL_BRIEFING, { levelIndex: levelToRetry, retry: true });
      if (skipBriefing) {
        this.transition(GAME_STATES.PLAYING, { levelIndex: levelToRetry, retry: true });
      }
    } else if (this._state.mode === GAME_STATES.LEVEL_BRIEFING && targetMode === GAME_STATES.LEVEL_BRIEFING) {
      this._state.stateElapsed = 0;
    } else {
      this.transition(targetMode, { levelIndex: levelToRetry, retry: true });
    }
    this._emit('reset', { levelIndex: levelToRetry, skipBriefing });
  }

  returnToTitle() {
    this._state.paused = false;
    this._state.failureReason = null;
    this._state.failureDetail = '';
    if (this._state.mode !== GAME_STATES.TITLE) {
      this.transition(GAME_STATES.TITLE);
    }
    this._emit('hud_change', { reason: 'return_to_title' });
  }

  tick(dt) {
    if (!Number.isFinite(dt) || dt < 0) {
      return { shiftReady: false, expired: false, totalCollapse: false, countdownTick: null };
    }

    if (!this._state.paused) {
      this._state.stateElapsed += dt;
    }

    if (!this.isRunningGameplay()) {
      return { shiftReady: false, expired: false, totalCollapse: false, countdownTick: null };
    }

    const prevWholeSecond = Math.ceil(this._state.remainingTime);

    this._state.levelElapsed += dt;
    this._state.remainingTime = Math.max(0, this._state.remainingTime - dt);
    this._state.sonarCooldown = Math.max(0, this._state.sonarCooldown - dt);

    const nextWholeSecond = Math.ceil(this._state.remainingTime);
    let countdownTick = null;
    if (nextWholeSecond < prevWholeSecond && nextWholeSecond > 0 && nextWholeSecond <= 15) {
      countdownTick = nextWholeSecond;
      this._emit('countdown_tick', {
        remainingSeconds: nextWholeSecond,
        critical: nextWholeSecond <= 10,
      });
    }

    let shiftReady = false;
    if (this._state.mode === GAME_STATES.STAGE_SHIFT_WARNING) {
      this._state.stageShift.countdown = Math.max(0, this._state.stageShift.countdown - dt);
      shiftReady = this._state.stageShift.countdown <= 0;
    }

    if (this._state.structuralIntegrity <= 0) {
      this.triggerGameOver(FAILURE_REASONS.COLLAPSED, 'Structural integrity dropped to 0%');
      return { shiftReady: false, expired: true, totalCollapse: true, countdownTick };
    }

    if (this._state.remainingTime <= 0) {
      this._state.structuralIntegrity = 0;
      this.triggerGameOver(FAILURE_REASONS.SUFFOCATED, 'Oxygen countdown expired — total mine collapse');
      return { shiftReady: false, expired: true, totalCollapse: true, countdownTick: 0 };
    }

    return { shiftReady, expired: false, totalCollapse: false, countdownTick };
  }

  getHudState() {
    const s = this._state;
    const timeRatio = s.maxTime > 0 ? clamp(s.remainingTime / s.maxTime, 0, 1) : 0;
    const integrityRatio = s.maxIntegrity > 0 ? clamp(s.structuralIntegrity / s.maxIntegrity, 0, 1) : 0;
    const rescueRatio = s.totalWorkers > 0 ? clamp(s.rescuedCount / s.totalWorkers, 0, 1) : 0;

    return {
      mode: s.mode,
      paused: s.paused,
      currentLevelIndex: s.currentLevelIndex,
      totalLevels: s.totalLevels,
      levelName: s.levelMeta.name,
      sectorCode: s.levelMeta.sectorCode,
      difficultyLabel: s.levelMeta.difficultyLabel,
      briefingNote: s.levelMeta.briefingNote || '',
      score: s.score,
      bestScore: s.bestScore,
      rescuedCount: s.rescuedCount,
      carryingCount: s.carryingCount,
      totalWorkers: s.totalWorkers,
      rescueRatio,
      remainingTime: s.remainingTime,
      maxTime: s.maxTime,
      timeRatio,
      structuralIntegrity: s.structuralIntegrity,
      maxIntegrity: s.maxIntegrity,
      integrityRatio,
      sonarCooldown: s.sonarCooldown,
      sonarMaxCooldown: s.sonarMaxCooldown,
      sonarReady: s.sonarCooldown <= 0,
      failureReason: s.failureReason,
      failureDetail: s.failureDetail,
      stateElapsed: s.stateElapsed,
      briefingDuration: BRIEFING_AUTO_DURATION,
      briefingRemaining: Math.max(0, BRIEFING_AUTO_DURATION - s.stateElapsed),
      levelElapsed: s.levelElapsed,
      stageShift: { ...s.stageShift },
      alerts: {
        lowOxygen: timeRatio <= 0.35 && timeRatio > 0.15,
        criticalOxygen: timeRatio <= 0.15 || s.remainingTime <= 10,
        lowIntegrity: integrityRatio <= 0.45 && integrityRatio > 0.2,
        criticalIntegrity: integrityRatio <= 0.2,
        allRescued: this.isAllWorkersRescued(),
      },
      lastLevelBreakdown: s.lastLevelBreakdown ? { ...s.lastLevelBreakdown } : null,
    };
  }

  getSnapshot() {
    return {
      ...this._state,
      levelMeta: { ...this._state.levelMeta },
      stageShift: { ...this._state.stageShift },
      lastLevelBreakdown: this._state.lastLevelBreakdown
        ? { ...this._state.lastLevelBreakdown }
        : null,
      lastLevelConfig: { ...this._state.lastLevelConfig },
    };
  }
}
