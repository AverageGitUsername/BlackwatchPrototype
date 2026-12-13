/* ==========================================================================
   BLACKWATCH · KRAKEN · HYBRID WEB AUDIO ENGINE
   - Main Theme BGM (default 20%, smooth fade-in, radio ducking)
   - Decoded real SFX buffers (hover, open, locked, radio, 2.1s trimmed zeus)
   - VHF Military Headset DSP bus + Black Hawk rotor hum for voiced radio lines
   - Procedural Web Audio synth retained for decrypt scramble & micro-clicks
   ========================================================================== */

const SFX_MUTE_KEY = 'bw_kraken_sfx_muted';
const BGM_VOL_KEY = 'bw_kraken_bgm_vol';
const DEFAULT_BGM_VOL = 20;
const MAX_BGM_GAIN = 0.65;

const HAS_AMBIENT = typeof __HAS_AMBIENT_AUDIO__ !== 'undefined' && __HAS_AMBIENT_AUDIO__;

const SAMPLE_URLS = {
  hover: './media/sfx/hover.mp3',
  open: './media/sfx/open.mp3',
  locked: './media/sfx/locked.mp3',
  radio: './media/sfx/radio.mp3',
  zeus: './media/sfx/zeus.wav',
  goo: './media/sfx/goo.mp3',
  line0: './media/radio/line1_pilot.mp3',
  line1: './media/radio/line2_matthew1.mp3',
  line2: './media/radio/line3_kraken.mp3',
  line3: './media/radio/line4_matthew2.mp3'
};

function readStoredMute() {
  try {
    return localStorage.getItem(SFX_MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function readStoredBgmVol() {
  try {
    const raw = localStorage.getItem(BGM_VOL_KEY);
    if (raw === null) return DEFAULT_BGM_VOL;
    const n = parseInt(raw, 10);
    return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : DEFAULT_BGM_VOL;
  } catch {
    return DEFAULT_BGM_VOL;
  }
}

function makeSoftClipCurve(amount = 18) {
  const n = 1024;
  const curve = new Float32Array(n);
  const deg = Math.PI / 180;
  for (let i = 0; i < n; i += 1) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

class WebOfIntrigueAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = readStoredMute();
    this.bgmVol = readStoredBgmVol();
    this.bgmAudio = null;
    this.bgmDucked = false;
    this.bgmStarted = false;
    this.bgmFadeTimer = 0;
    this.noiseBuf = null;
    this.rawBuffers = new Map();
    this.rawPrefetchPromise = null;
    this.buffers = new Map();
    this.preloadPromise = null;
    this.activeUiSource = null;
    this.lastHoverAt = 0;

    // Radio playback state
    this.radioRunId = 0;
    this.radioTimers = [];
    this.radioActiveNodes = [];
    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    const state = {
      muted: this.muted,
      bgmVol: this.bgmVol,
      hasAmbient: HAS_AMBIENT
    };
    this.listeners.forEach(fn => fn(state));
  }

  isMuted() {
    return this.muted;
  }

  getBgmVolume() {
    return this.bgmVol;
  }

  getTargetBgmGain() {
    if (this.muted) return 0;
    const base = (this.bgmVol / 100) * MAX_BGM_GAIN;
    return this.bgmDucked ? base * 0.36 : base;
  }

  syncBgmVolume(immediate = false) {
    if (!this.bgmAudio) return;
    this.bgmAudio.muted = this.muted;
    const target = this.getTargetBgmGain();
    if (immediate) {
      if (this.bgmFadeTimer) {
        clearInterval(this.bgmFadeTimer);
        this.bgmFadeTimer = 0;
      }
      this.bgmAudio.volume = target;
      return;
    }
    this.fadeBgmTo(target, 420);
  }

  fadeBgmTo(target, durationMs = 1500) {
    if (!this.bgmAudio) return;
    if (this.bgmFadeTimer) {
      clearInterval(this.bgmFadeTimer);
      this.bgmFadeTimer = 0;
    }
    const startVol = this.bgmAudio.volume;
    const startAt = performance.now();
    this.bgmFadeTimer = setInterval(() => {
      if (!this.bgmAudio) {
        clearInterval(this.bgmFadeTimer);
        this.bgmFadeTimer = 0;
        return;
      }
      const t = Math.min(1, (performance.now() - startAt) / durationMs);
      const eased = 1 - (1 - t) * (1 - t);
      this.bgmAudio.volume = Math.max(0, Math.min(1, startVol + (target - startVol) * eased));
      if (t >= 1) {
        clearInterval(this.bgmFadeTimer);
        this.bgmFadeTimer = 0;
      }
    }, 30);
  }

  setBgmVolume(pct) {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    this.bgmVol = clamped;
    try {
      localStorage.setItem(BGM_VOL_KEY, String(clamped));
    } catch {}
    if (!this.bgmStarted) {
      this.startAmbientIfPresent();
    }
    this.syncBgmVolume(true);
    this.notify();
  }

  toggleMute() {
    this.muted = !this.muted;
    try {
      localStorage.setItem(SFX_MUTE_KEY, this.muted ? '1' : '0');
    } catch {}
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.78, this.ctx.currentTime, 0.02);
    }
    if (this.muted) {
      this.stopRadioIntercept();
    }
    this.syncBgmVolume(true);
    if (!this.muted) {
      this.startAmbientIfPresent();
      this.click();
    }
    this.notify();
    return this.muted;
  }

  setDucking(active) {
    this.bgmDucked = active;
    this.syncBgmVolume(false);
  }

  ensureCtx() {
    if (typeof window === 'undefined') return false;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.78;

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      comp.attack.value = 0.002;
      comp.release.value = 0.14;

      this.master.connect(comp);
      comp.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuf && this.ctx) {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 1.5);
      const buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuf = buf;
    }
    this.preloadBuffers();
    return true;
  }

  prefetchRawSamples() {
    if (this.rawPrefetchPromise || typeof fetch === 'undefined') {
      return this.rawPrefetchPromise;
    }
    this.rawPrefetchPromise = Promise.all(
      Object.entries(SAMPLE_URLS).map(async ([key, url]) => {
        if (this.rawBuffers.has(key)) return;
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          this.rawBuffers.set(key, arr);
        } catch {}
      })
    );
    return this.rawPrefetchPromise;
  }

  async decodeKey(key) {
    if (!this.ctx) return null;
    if (this.buffers.has(key)) return this.buffers.get(key);
    try {
      let raw = this.rawBuffers.get(key);
      if (!raw) {
        const url = SAMPLE_URLS[key];
        if (!url) return null;
        const res = await fetch(url);
        if (!res.ok) return null;
        raw = await res.arrayBuffer();
        this.rawBuffers.set(key, raw);
      }
      const decoded = await this.ctx.decodeAudioData(raw.slice(0));
      this.buffers.set(key, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  preloadBuffers() {
    if (this.preloadPromise || !this.ctx) return this.preloadPromise;
    this.preloadPromise = (async () => {
      if (this.rawPrefetchPromise) {
        await this.rawPrefetchPromise;
      }
      await Promise.all(Object.keys(SAMPLE_URLS).map(key => this.decodeKey(key)));
    })();
    return this.preloadPromise;
  }

  startAmbientIfPresent() {
    if (!HAS_AMBIENT || typeof Audio === 'undefined') return;
    if (!this.bgmAudio) {
      const audio = new Audio('./media/ambient.mp3');
      audio.loop = true;
      audio.volume = 0;
      audio.muted = this.muted;
      this.bgmAudio = audio;
    }
    if (this.bgmStarted) return;
    this.bgmAudio.muted = this.muted;
    const p = this.bgmAudio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        this.bgmStarted = true;
        this.fadeBgmTo(this.getTargetBgmGain(), 1500);
      }).catch(() => {});
    } else {
      this.bgmStarted = true;
      this.fadeBgmTo(this.getTargetBgmGain(), 1500);
    }
  }

  playBuffer(key, gainVal = 0.5, rate = 1, trackAsUi = false) {
    if (this.muted || !this.ensureCtx()) return null;
    const buf = this.buffers.get(key);
    if (!buf) return null;

    if (trackAsUi && this.activeUiSource) {
      try {
        this.activeUiSource.stop();
      } catch {}
      this.activeUiSource = null;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;

    const g = this.ctx.createGain();
    g.gain.value = gainVal;
    src.connect(g);
    g.connect(this.master);
    src.start(this.ctx.currentTime);

    if (trackAsUi) {
      this.activeUiSource = src;
      src.onended = () => {
        if (this.activeUiSource === src) {
          this.activeUiSource = null;
        }
      };
    }
    return src;
  }

  async playGooTear() {
    if (this.muted || !this.ensureCtx()) return;
    const buf = this.buffers.get('goo') || (await this.decodeKey('goo'));
    if (this.muted || !buf) return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const g = this.ctx.createGain();
    const fadeOutEnd = Math.min(2.36, buf.duration);
    const sustainEnd = Math.min(1.72, fadeOutEnd * 0.72);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.78, now + 0.02);
    g.gain.setValueAtTime(0.78, now + sustainEnd);
    g.gain.exponentialRampToValueAtTime(0.001, now + fadeOutEnd);

    src.connect(g);
    g.connect(this.master);
    src.start(now);
  }

  click() {
    if (this.muted || !this.ensureCtx()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(105, now + 0.04);

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.044);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.048);
  }

  synapseHover() {
    const perfNow = performance.now();
    if (perfNow - this.lastHoverAt < 80) return;
    this.lastHoverAt = perfNow;
    if (this.muted || !this.ensureCtx()) return;

    if (this.buffers.has('hover')) {
      const jitter = 0.96 + Math.random() * 0.08;
      this.playBuffer('hover', 0.28, jitter, false);
      return;
    }

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.05);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  nodeOpen(isThreat = false) {
    if (this.muted || !this.ensureCtx()) return;
    if (isThreat && this.buffers.has('zeus')) {
      this.playBuffer('zeus', 0.58, 1, true);
      return;
    }
    if (!isThreat && this.buffers.has('open')) {
      this.playBuffer('open', 0.56, 1, true);
      return;
    }

    const now = this.ctx.currentTime;
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(92, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.32);
    subGain.gain.setValueAtTime(0.28, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    sub.connect(subGain);
    subGain.connect(this.master);
    sub.start(now);
    sub.stop(now + 0.36);
  }

  lockedDenied() {
    if (this.muted || !this.ensureCtx()) return;
    if (this.buffers.has('locked')) {
      this.playBuffer('locked', 0.5, 1, true);
      return;
    }

    const now = this.ctx.currentTime;
    [0, 0.09].forEach((offset, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(i === 0 ? 156 : 118, now + offset);
      gain.gain.setValueAtTime(0.12, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.075);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now + offset);
      osc.stop(now + offset + 0.08);
    });
  }

  // Keep procedural scramble ticks + resolution chime for InlineDecrypt
  decrypt(done = false) {
    if (this.muted || !this.ensureCtx()) return;
    const now = this.ctx.currentTime;
    if (!done) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(760 + Math.random() * 260, now);
      g.gain.setValueAtTime(0.032, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.03);
      return;
    }

    [780, 1046].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      g.gain.setValueAtTime(0.11, now + idx * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.14);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.15);
    });
  }

  bootPulse(step = 0) {
    if (this.muted || !this.ensureCtx()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420 + step * 68, now);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  createVhfBus() {
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 360;
    hp.Q.value = 0.9;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2950;
    lp.Q.value = 1.1;

    const mid = this.ctx.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = 1650;
    mid.gain.value = 4.8;
    mid.Q.value = 1.2;

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = makeSoftClipCurve(14);
    shaper.oversample = '2x';

    const busGain = this.ctx.createGain();
    busGain.gain.value = 1.05;

    hp.connect(lp);
    lp.connect(mid);
    mid.connect(shaper);
    shaper.connect(busGain);
    busGain.connect(this.master);

    return hp;
  }

  startRotorHum() {
    if (!this.noiseBuf || !this.ctx) return;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuf;
    noise.loop = true;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 128;
    lp.Q.value = 1.8;

    const humGain = this.ctx.createGain();
    humGain.gain.value = 0.048;

    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 14.5; // UH-60 blade-pass cadence
    const lfoDepth = this.ctx.createGain();
    lfoDepth.gain.value = 0.026;

    lfo.connect(lfoDepth);
    lfoDepth.connect(humGain.gain);
    noise.connect(lp);
    lp.connect(humGain);
    humGain.connect(this.master);

    noise.start();
    lfo.start();
    this.radioActiveNodes.push(noise, lfo);
  }

  stopRadioIntercept() {
    this.radioRunId += 1;
    this.radioTimers.forEach(clearTimeout);
    this.radioTimers = [];
    this.radioActiveNodes.forEach(node => {
      try {
        node.stop();
      } catch {}
    });
    this.radioActiveNodes = [];
    this.setDucking(false);
  }

  async playRadioIntercept(onLineChange, onDone) {
    this.stopRadioIntercept();
    const runId = this.radioRunId;

    if (!this.ensureCtx()) {
      if (onDone) onDone();
      return;
    }

    this.setDucking(true);
    await this.preloadBuffers();
    if (runId !== this.radioRunId) return;

    if (!this.muted) {
      this.startRotorHum();
    }

    const vhfIn = this.createVhfBus();
    const waitMs = ms =>
      new Promise(resolve => {
        const t = setTimeout(() => resolve(), ms);
        this.radioTimers.push(t);
      });

    const playRadioBeep = () => {
      if (this.muted) return 220;
      const buf = this.buffers.get('radio');
      if (!buf) return 180;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const g = this.ctx.createGain();
      g.gain.value = 0.42;
      src.connect(g);
      g.connect(this.master);
      src.start();
      this.radioActiveNodes.push(src);
      return Math.min(480, Math.round(buf.duration * 1000));
    };

    const lineKeys = ['line0', 'line1', 'line2', 'line3'];
    const fallbackDurations = [3600, 5200, 4800, 2200];

    for (let i = 0; i < lineKeys.length; i += 1) {
      if (runId !== this.radioRunId) return;

      const squelchMs = playRadioBeep();
      await waitMs(Math.max(160, squelchMs * 0.55));
      if (runId !== this.radioRunId) return;

      if (onLineChange) onLineChange(i);

      const buf = this.buffers.get(lineKeys[i]);
      let lineMs = fallbackDurations[i];
      if (buf && !this.muted) {
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(vhfIn);
        src.start();
        this.radioActiveNodes.push(src);
        lineMs = Math.round(buf.duration * 1000);
      }

      await waitMs(lineMs + 160);
    }

    if (runId !== this.radioRunId) return;
    const endMs = playRadioBeep();
    await waitMs(Math.max(260, endMs));
    if (runId !== this.radioRunId) return;

    this.stopRadioIntercept();
    if (onDone) onDone();
  }
}

export const audioEngine = new WebOfIntrigueAudio();
