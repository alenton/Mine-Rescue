function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function defaultAudioContextFactory() {
  if (typeof window === 'undefined') {
    return null;
  }
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (typeof Ctor !== 'function') {
    return null;
  }
  return new Ctor();
}

/**
 * Zero-dependency Web Audio API procedural sound engine for Mine Rescue.
 * Synthesizes subterranean ambient drone, metallic sonar sweep, rock crackle,
 * heavy cave-in rumble, worker rescue chimes, distress beeps, and final-10s alarms.
 */
export class MineAudioSynth {
  constructor({
    audioContextFactory = defaultAudioContextFactory,
    masterVolume = 0.72,
    muted = false,
  } = {}) {
    this._audioContextFactory = audioContextFactory;
    this.masterVolume = clamp(masterVolume, 0, 1);
    this.muted = Boolean(muted);
    this.paused = false;

    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this._noiseBuffer = null;

    this._ambient = null;
    this._ambientIntensity = 0;
    this._lastCrackleAt = -Infinity;
    this._lastRumbleAt = -Infinity;
    this._lastBeaconAt = -Infinity;
    this._playedEventsCount = 0;
  }

  isSupported() {
    if (this.ctx) {
      return true;
    }
    if (typeof window === 'undefined') {
      return this._audioContextFactory !== defaultAudioContextFactory;
    }
    return Boolean(window.AudioContext || window.webkitAudioContext);
  }

  isMuted() {
    return this.muted;
  }

  ensureContext() {
    if (this.ctx) {
      return this.ctx;
    }
    if (typeof this._audioContextFactory !== 'function') {
      return null;
    }

    let created = null;
    try {
      created = this._audioContextFactory();
    } catch {
      return null;
    }
    if (!created) {
      return null;
    }

    this.ctx = created;
    this.masterGain = created.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;

    if (typeof created.createDynamicsCompressor === 'function') {
      this.compressor = created.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.16;
      this.masterGain.connect(this.compressor);
      this.compressor.connect(created.destination);
    } else {
      this.masterGain.connect(created.destination);
    }

    this._noiseBuffer = this._createNoiseBuffer(created, 2.0);
    return this.ctx;
  }

  _createNoiseBuffer(ctx, durationSec = 2.0) {
    if (typeof ctx.createBuffer !== 'function') {
      return null;
    }
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.max(1, Math.floor(sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Gentle pink/brown tilt for natural subterranean rumble texture
      lastOut = (lastOut + 0.18 * white) / 1.18;
      data[i] = clamp(white * 0.65 + lastOut * 0.9, -1, 1);
    }
    return buffer;
  }

  unlock() {
    const ctx = this.ensureContext();
    if (!ctx) {
      return false;
    }
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        const res = ctx.resume();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        return false;
      }
    }
    return true;
  }

  _applyMasterGain() {
    if (!this.ctx || !this.masterGain) {
      return;
    }
    const now = this.ctx.currentTime || 0;
    const target = this.muted ? 0 : this.masterVolume;
    const gainParam = this.masterGain.gain;
    if (typeof gainParam.setTargetAtTime === 'function') {
      gainParam.setTargetAtTime(target, now, 0.015);
    } else {
      gainParam.value = target;
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this._applyMasterGain();
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (!this._ambient || !this.ctx) {
      return;
    }
    const now = this.ctx.currentTime || 0;
    const target = this.paused ? 0.025 : 0.14 + this._ambientIntensity * 0.08;
    const g = this._ambient.ambientGain.gain;
    if (typeof g.setTargetAtTime === 'function') {
      g.setTargetAtTime(target, now, 0.06);
    } else {
      g.value = target;
    }
  }

  startAmbientDrone() {
    const ctx = this.ensureContext();
    if (!ctx || this._ambient) {
      return Boolean(this._ambient);
    }

    const now = ctx.currentTime || 0;
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 185;
    lowpass.Q.value = 1.4;

    const ambientGain = ctx.createGain();
    ambientGain.gain.setValueAtTime(0.0001, now);
    ambientGain.gain.linearRampToValueAtTime(this.paused ? 0.025 : 0.14, now + 0.65);

    // Sub-bass cavern hum
    const oscA = ctx.createOscillator();
    oscA.type = 'triangle';
    oscA.frequency.value = 46;
    const gainA = ctx.createGain();
    gainA.gain.value = 0.55;
    oscA.connect(gainA);
    gainA.connect(lowpass);

    // Detuned subterranean drone harmonic
    const oscB = ctx.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.value = 69.3;
    const gainB = ctx.createGain();
    gainB.gain.value = 0.16;
    oscB.connect(gainB);
    gainB.connect(lowpass);

    // Slow LFO modulating low-pass cutoff for organic breathing shaft air
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.18;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 42;
    lfo.connect(lfoGain);
    lfoGain.connect(lowpass.frequency);

    // Looping low-pass filtered wind/air draft noise
    let noiseSrc = null;
    if (this._noiseBuffer) {
      noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = this._noiseBuffer;
      noiseSrc.loop = true;
      const draftFilter = ctx.createBiquadFilter();
      draftFilter.type = 'bandpass';
      draftFilter.frequency.value = 115;
      draftFilter.Q.value = 1.8;
      const noiseGain = ctx.createGain();
      noiseGain.gain.value = 0.35;
      noiseSrc.connect(draftFilter);
      draftFilter.connect(noiseGain);
      noiseGain.connect(lowpass);
      noiseSrc.start(now);
    }

    lowpass.connect(ambientGain);
    ambientGain.connect(this.masterGain);

    oscA.start(now);
    oscB.start(now);
    lfo.start(now);

    this._ambient = {
      oscA,
      oscB,
      lfo,
      noiseSrc,
      lowpass,
      ambientGain,
    };
    return true;
  }

  setAmbientIntensity(intensity = 0) {
    this._ambientIntensity = clamp(intensity, 0, 1);
    if (!this._ambient || !this.ctx || this.paused) {
      return;
    }
    const now = this.ctx.currentTime || 0;
    const targetCutoff = 175 + this._ambientIntensity * 145;
    const targetGain = 0.14 + this._ambientIntensity * 0.08;

    if (typeof this._ambient.lowpass.frequency.setTargetAtTime === 'function') {
      this._ambient.lowpass.frequency.setTargetAtTime(targetCutoff, now, 0.12);
      this._ambient.ambientGain.gain.setTargetAtTime(targetGain, now, 0.12);
    } else {
      this._ambient.lowpass.frequency.value = targetCutoff;
      this._ambient.ambientGain.gain.value = targetGain;
    }
  }

  stopAmbientDrone() {
    if (!this._ambient || !this.ctx) {
      this._ambient = null;
      return;
    }
    const amb = this._ambient;
    this._ambient = null;
    const now = this.ctx.currentTime || 0;
    const stopAt = now + 0.18;

    try {
      amb.ambientGain.gain.cancelScheduledValues(now);
      amb.ambientGain.gain.setValueAtTime(Math.max(0.0001, amb.ambientGain.gain.value), now);
      amb.ambientGain.gain.exponentialRampToValueAtTime(0.0001, stopAt);
      amb.oscA.stop(stopAt + 0.02);
      amb.oscB.stop(stopAt + 0.02);
      amb.lfo.stop(stopAt + 0.02);
      if (amb.noiseSrc) {
        amb.noiseSrc.stop(stopAt + 0.02);
      }
    } catch {
      // Safe cleanup if context already closed
    }
  }

  /**
   * Metallic seismic sonar ping sweep with inharmonic bell partial and tunnel echo taps.
   */
  playSonarPing({ excessive = false } = {}) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) {
      return false;
    }
    const now = ctx.currentTime || 0;
    this._playedEventsCount += 1;

    // 1. Primary metallic transducer sweep
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1480, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.11);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.92);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.95);

    // 2. Inharmonic steel ping overtone (~2.41 ratio)
    const partial = ctx.createOscillator();
    partial.type = 'triangle';
    partial.frequency.setValueAtTime(3566, now);
    partial.frequency.exponentialRampToValueAtTime(2120, now + 0.09);

    const pGain = ctx.createGain();
    pGain.gain.setValueAtTime(0.0001, now);
    pGain.gain.linearRampToValueAtTime(0.11, now + 0.004);
    pGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    partial.connect(pGain);
    pGain.connect(this.masterGain);
    partial.start(now);
    partial.stop(now + 0.31);

    // 3. Subterranean shaft echo reflections
    const echoes = [
      { delay: 0.18, amp: 0.085, dur: 0.42 },
      { delay: 0.36, amp: 0.036, dur: 0.34 },
    ];
    for (const e of echoes) {
      const eOsc = ctx.createOscillator();
      eOsc.type = 'sine';
      eOsc.frequency.setValueAtTime(880, now + e.delay);
      const eGain = ctx.createGain();
      eGain.gain.setValueAtTime(0.0001, now + e.delay);
      eGain.gain.linearRampToValueAtTime(e.amp, now + e.delay + 0.01);
      eGain.gain.exponentialRampToValueAtTime(0.0001, now + e.delay + e.dur);
      eOsc.connect(eGain);
      eGain.connect(this.masterGain);
      eOsc.start(now + e.delay);
      eOsc.stop(now + e.delay + e.dur + 0.03);
    }

    if (excessive) {
      // Low vibration thud when sonar is spammed excessively
      const thud = ctx.createOscillator();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(98, now);
      thud.frequency.exponentialRampToValueAtTime(42, now + 0.18);
      const tGain = ctx.createGain();
      tGain.gain.setValueAtTime(0.22, now);
      tGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
      thud.connect(tGain);
      tGain.connect(this.masterGain);
      thud.start(now);
      thud.stop(now + 0.22);
    }

    return true;
  }

  /**
   * Short crisp rock crackle / timber creak cue for stressed unstable ceilings.
   */
  playRockCrackle({ intensity = 0.6, volume = 0.5 } = {}) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) {
      return false;
    }
    const now = ctx.currentTime || 0;
    if (now - this._lastCrackleAt < 0.08) {
      return false;
    }
    this._lastCrackleAt = now;
    this._playedEventsCount += 1;

    const amp = clamp(volume * (0.45 + intensity * 0.55), 0.05, 0.5);

    if (this._noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1550 + intensity * 950, now);
      filter.Q.value = 3.2;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(amp, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      const offset = Math.random() * 1.4;
      src.start(now, offset, 0.1);
    }

    // Timber / rock stress groan
    const groan = ctx.createOscillator();
    groan.type = 'sawtooth';
    groan.frequency.setValueAtTime(140 + intensity * 35, now);
    groan.frequency.exponentialRampToValueAtTime(76, now + 0.16);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 360;

    const gGain = ctx.createGain();
    gGain.gain.setValueAtTime(0.0001, now);
    gGain.gain.linearRampToValueAtTime(amp * 0.45, now + 0.015);
    gGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    groan.connect(lp);
    lp.connect(gGain);
    gGain.connect(this.masterGain);
    groan.start(now);
    groan.stop(now + 0.2);
    return true;
  }

  /**
   * Heavy cave-in explosion, boulder slam, and seismic tremor rumble.
   */
  playCaveInRumble({ intensity = 1.0 } = {}) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) {
      return false;
    }
    const now = ctx.currentTime || 0;
    if (now - this._lastRumbleAt < 0.09) {
      return false;
    }
    this._lastRumbleAt = now;
    this._playedEventsCount += 1;

    const scale = clamp(intensity, 0.25, 1.3);

    // 1. Sub-bass structural slam
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.46);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.45 * scale, now + 0.012);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);

    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.58);

    // 2. Low-pass cave-in avalanche rumble noise
    if (this._noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this._noiseBuffer;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, now);
      lp.frequency.exponentialRampToValueAtTime(88, now + 0.92);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.linearRampToValueAtTime(0.38 * scale, now + 0.02);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);

      src.connect(lp);
      lp.connect(nGain);
      nGain.connect(this.masterGain);
      src.start(now, 0, 0.98);

      // Staggered settling debris crackles
      for (const delay of [0.09, 0.21, 0.34]) {
        const dSrc = ctx.createBufferSource();
        dSrc.buffer = this._noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1150 + delay * 1400;
        bp.Q.value = 2.4;

        const dGain = ctx.createGain();
        dGain.gain.setValueAtTime(0.0001, now + delay);
        dGain.gain.linearRampToValueAtTime(0.18 * scale, now + delay + 0.01);
        dGain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.12);

        dSrc.connect(bp);
        bp.connect(dGain);
        dGain.connect(this.masterGain);
        dSrc.start(now + delay, delay * 0.7, 0.14);
      }
    }

    return true;
  }

  /**
   * Hydraulic bulkhead door clank & pneumatic hiss.
   */
  playBulkheadShift({ warningOnly = false } = {}) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) {
      return false;
    }
    const now = ctx.currentTime || 0;
    this._playedEventsCount += 1;

    if (warningOnly) {
      const beep = ctx.createOscillator();
      beep.type = 'triangle';
      beep.frequency.setValueAtTime(640, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      beep.connect(gain);
      gain.connect(this.masterGain);
      beep.start(now);
      beep.stop(now + 0.12);
      return true;
    }

    const clank = ctx.createOscillator();
    clank.type = 'square';
    clank.frequency.setValueAtTime(160, now);
    clank.frequency.exponentialRampToValueAtTime(52, now + 0.14);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;

    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.0001, now);
    cGain.gain.linearRampToValueAtTime(0.24, now + 0.005);
    cGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    clank.connect(lp);
    lp.connect(cGain);
    cGain.connect(this.masterGain);
    clank.start(now);
    clank.stop(now + 0.2);

    if (this._noiseBuffer) {
      const hiss = ctx.createBufferSource();
      hiss.buffer = this._noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2600;
      bp.Q.value = 2.0;
      const hGain = ctx.createGain();
      hGain.gain.setValueAtTime(0.0001, now);
      hGain.gain.linearRampToValueAtTime(0.12, now + 0.015);
      hGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      hiss.connect(bp);
      bp.connect(hGain);
      hGain.connect(this.masterGain);
      hiss.start(now, 0.2, 0.24);
    }

    return true;
  }

  /**
   * Faint trapped-worker distress beacon beep (faster/higher when panicked).
   */
  playDistressBeep({ panicked = false, volume = 0.25 } = {}) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) {
      return false;
    }
    const now = ctx.currentTime || 0;
    if (now - this._lastBeaconAt < 0.09) {
      return false;
    }
    this._lastBeaconAt = now;
    this._playedEventsCount += 1;

    const amp = clamp(volume * (panicked ? 0.26 : 0.16), 0.02, 0.18);
    const pulses = panicked ? [0, 0.09] : [0];
    const freq = panicked ? 1080 : 840;

    for (const offset of pulses) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.linearRampToValueAtTime(amp, now + offset + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.075);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.085);
    }

    return true;
  }

  /**
   * Worker rescue confirmation chime (or tether pickup / oxygen canister chime).
   */
  playRescueChime({ kind = 'extracted' } = {}) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) {
      return false;
    }
    const now = ctx.currentTime || 0;
    this._playedEventsCount += 1;

    let notes;
    if (kind === 'pickup') {
      notes = [523.25, 783.99];
    } else if (kind === 'canister') {
      notes = [880.0, 1318.51];
    } else {
      // Full worker extraction / stabilization 4-note major-9th confirmation chime
      notes = [523.25, 659.25, 783.99, 1174.66];
    }

    notes.forEach((freq, idx) => {
      const t = now + idx * 0.065;
      const osc = ctx.createOscillator();
      osc.type = idx === notes.length - 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.2, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.45);
    });

    if (kind === 'canister' && this._noiseBuffer) {
      const hiss = ctx.createBufferSource();
      hiss.buffer = this._noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3200;
      const hGain = ctx.createGain();
      hGain.gain.setValueAtTime(0.0001, now);
      hGain.gain.linearRampToValueAtTime(0.14, now + 0.01);
      hGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      hiss.connect(bp);
      bp.connect(hGain);
      hGain.connect(this.masterGain);
      hiss.start(now, 0, 0.12);
    }

    return true;
  }

  /**
   * Urgent final-10-seconds heartbeat ("lub-dub") + sharp oxygen alarm tick.
   */
  playCountdownTick({ remainingSeconds = 10, critical = true } = {}) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) {
      return false;
    }
    const now = ctx.currentTime || 0;
    this._playedEventsCount += 1;

    const urgent = critical || remainingSeconds <= 10;
    const panicFactor = remainingSeconds <= 5 ? 1.2 : 1.0;

    // 1. Crisp digital oxygen alarm tick
    const alarm = ctx.createOscillator();
    alarm.type = urgent ? 'square' : 'triangle';
    const alarmFreq = urgent ? (remainingSeconds <= 5 ? 1680 : 1340) : 980;
    alarm.frequency.setValueAtTime(alarmFreq, now);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = alarmFreq;
    bp.Q.value = 2.0;

    const aGain = ctx.createGain();
    aGain.gain.setValueAtTime(0.0001, now);
    aGain.gain.linearRampToValueAtTime(urgent ? 0.16 * panicFactor : 0.08, now + 0.004);
    aGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);

    alarm.connect(bp);
    bp.connect(aGain);
    aGain.connect(this.masterGain);
    alarm.start(now);
    alarm.stop(now + 0.08);

    // 2. Urgent double-pulse sub-bass heartbeat for final 10 seconds
    if (urgent) {
      const dubDelay = remainingSeconds <= 5 ? 0.13 : 0.16;
      const beats = [
        { offset: 0, startF: 72, endF: 40, amp: 0.36 },
        { offset: dubDelay, startF: 60, endF: 34, amp: 0.28 },
      ];
      for (const beat of beats) {
        const hb = ctx.createOscillator();
        hb.type = 'sine';
        hb.frequency.setValueAtTime(beat.startF, now + beat.offset);
        hb.frequency.exponentialRampToValueAtTime(beat.endF, now + beat.offset + 0.1);

        const hGain = ctx.createGain();
        hGain.gain.setValueAtTime(0.0001, now + beat.offset);
        hGain.gain.linearRampToValueAtTime(beat.amp * panicFactor, now + beat.offset + 0.008);
        hGain.gain.exponentialRampToValueAtTime(0.0001, now + beat.offset + 0.12);

        hb.connect(hGain);
        hGain.connect(this.masterGain);
        hb.start(now + beat.offset);
        hb.stop(now + beat.offset + 0.14);
      }
    }

    return true;
  }

  playGameOver({ reason = 'collapsed' } = {}) {
    if (reason === 'collapsed') {
      return this.playCaveInRumble({ intensity: 1.25 });
    }
    const ctx = this.ensureContext();
    if (!ctx || this.muted) {
      return false;
    }
    const now = ctx.currentTime || 0;
    this._playedEventsCount += 1;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.65);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, now);
    lp.frequency.exponentialRampToValueAtTime(110, now + 0.65);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.7);
    return true;
  }

  getStats() {
    return {
      initialized: Boolean(this.ctx),
      muted: this.muted,
      paused: this.paused,
      ambientActive: Boolean(this._ambient),
      ambientIntensity: this._ambientIntensity,
      playedEventsCount: this._playedEventsCount,
    };
  }

  destroy() {
    this.stopAmbientDrone();
    if (this.ctx && typeof this.ctx.close === 'function') {
      try {
        const res = this.ctx.close();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore close errors on mocked or already-closed contexts
      }
    }
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this._noiseBuffer = null;
  }
}
