/**
 * ARCHESS - Full 32-Piece Tactical Chessboard Engine
 * Supports 2D Orthographic & 3D Isometric Perspective Modes,
 * Board Themes (Midnight, Woodland, Ivory), Piece Styles (Classic, Outline, Mono),
 * Turn System, Keyboard Gameplay Parity, and Live Structured Telemetry.
 */

class ArchessAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.audioBus = null;
    this.convolver = null;
    this.convolverGain = null;
    this.dryGain = null;
    this.muted = localStorage.getItem('archess_audio_muted') === 'true';
    this.masterVolume = parseFloat(localStorage.getItem('archess_master_volume') || '0.8');
    this.soundProfile = localStorage.getItem('archess_sound_profile') || 'marble';
    this.environment = localStorage.getItem('archess_acoustic_environment') || 'citadel';
    this.suddenDeathDrone = null;
  }

  init() {
    if (!this.ctx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        this.ctx = new AudioContext();
        this.masterGain = this.ctx.createGain();
        this.dryGain = this.ctx.createGain();
        this.convolver = this.ctx.createConvolver();
        this.convolverGain = this.ctx.createGain();
        this.audioBus = this.ctx.createGain();

        // Connect acoustic routing graph
        this.updateImpulseResponse();
        this.audioBus.connect(this.dryGain);
        this.audioBus.connect(this.convolver);
        this.convolver.connect(this.convolverGain);

        this.dryGain.connect(this.masterGain);
        this.convolverGain.connect(this.masterGain);

        this.updateEnvironmentGains();
        this.updateMasterGain();
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  updateMasterGain() {
    if (!this.masterGain || !this.ctx) return;
    const effectiveVol = this.muted ? 0 : Math.max(0, Math.min(1, this.masterVolume));
    try {
      this.masterGain.gain.setTargetAtTime(effectiveVol, this.ctx.currentTime, 0.02);
    } catch(e) {
      this.masterGain.gain.value = effectiveVol;
    }
  }

  updateImpulseResponse() {
    if (!this.ctx || !this.convolver) return;
    try {
      const sampleRate = this.ctx.sampleRate;
      let duration, decay;
      if (this.environment === 'wood') {
        duration = 0.7;
        decay = 3.8;
      } else if (this.environment === 'void') {
        duration = 1.2;
        decay = 2.0;
      } else if (this.environment === 'cathedral') {
        duration = 3.0;
        decay = 1.6;
      } else { // 'citadel'
        duration = 1.8;
        decay = 2.4;
      }
      const length = Math.floor(sampleRate * duration);
      const impulse = this.ctx.createBuffer(2, length, sampleRate);
      const left = impulse.getChannelData(0);
      const right = impulse.getChannelData(1);

      for (let i = 0; i < length; i++) {
        const t = i / length;
        const envFactor = Math.pow(1 - t, decay);
        const mod = this.environment === 'void' ? Math.sin(i * 0.08) * 0.35 + 0.65 : 1;
        left[i] = (Math.random() * 2 - 1) * envFactor * mod;
        right[i] = (Math.random() * 2 - 1) * envFactor * mod;
      }
      this.convolver.buffer = impulse;
    } catch(e) {}
  }

  updateEnvironmentGains() {
    if (!this.dryGain || !this.convolverGain) return;
    let wet = 0.32;
    let dry = 0.85;
    if (this.environment === 'wood') {
      wet = 0.18;
      dry = 0.92;
    } else if (this.environment === 'void') {
      wet = 0.42;
      dry = 0.72;
    } else if (this.environment === 'cathedral') {
      wet = 0.50;
      dry = 0.68;
    } else { // citadel
      wet = 0.32;
      dry = 0.85;
    }
    this.dryGain.gain.value = dry;
    this.convolverGain.gain.value = wet;
  }

  setEnvironment(env) {
    if (['citadel', 'wood', 'void', 'cathedral'].includes(env)) {
      this.environment = env;
      localStorage.setItem('archess_acoustic_environment', env);
      if (this.ctx) {
        this.updateImpulseResponse();
        this.updateEnvironmentGains();
      }
    }
  }

  getEnvironment() {
    return this.environment;
  }

  setVolume(volume) {
    this.masterVolume = Math.max(0, Math.min(1, parseFloat(volume)));
    localStorage.setItem('archess_master_volume', this.masterVolume.toString());
    this.updateMasterGain();
  }

  setProfile(profile) {
    if (['marble', 'cyber', 'classic'].includes(profile)) {
      this.soundProfile = profile;
      localStorage.setItem('archess_sound_profile', profile);
    }
  }

  toggleMute(isMuted = null) {
    this.muted = (isMuted !== null) ? Boolean(isMuted) : !this.muted;
    localStorage.setItem('archess_audio_muted', this.muted ? 'true' : 'false');
    this.updateMasterGain();
    return this.muted;
  }

  // Slingshot Pull Tension feedback
  playTension(powerRatio) {
    if (this.muted || !this.ctx || powerRatio < 0.08) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      
      if (this.soundProfile === 'cyber') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(140 + powerRatio * 320, now);
        osc.frequency.linearRampToValueAtTime(160 + powerRatio * 360, now + 0.05);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(80 + powerRatio * 180, now);
        osc.frequency.linearRampToValueAtTime(95 + powerRatio * 210, now + 0.05);
      }

      const vol = Math.min(0.08 * powerRatio, 0.12);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

      osc.connect(gain);
      gain.connect(this.audioBus || this.masterGain || this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    } catch(e) {}
  }

  // Slingshot Release Snap
  playLaunch(powerRatio) {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      if (this.soundProfile === 'cyber') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(850 * powerRatio + 200, now + 0.15);
        gain.gain.setValueAtTime(0.3 * powerRatio, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      } else if (this.soundProfile === 'classic') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(180, now);
        osc.frequency.exponentialRampToValueAtTime(420 * powerRatio + 160, now + 0.12);
        gain.gain.setValueAtTime(0.24 * powerRatio, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      } else {
        // Marble: Crisp mechanical snap + whoosh
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(160, now);
        osc.frequency.exponentialRampToValueAtTime(620 * powerRatio + 140, now + 0.16);
        gain.gain.setValueAtTime(0.28 * powerRatio, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.20);
      }

      osc.connect(gain);
      gain.connect(this.audioBus || this.masterGain || this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    } catch(e) {}
  }

  // Marble-on-Wood Piece Collision Clack (mass-scaled acoustic resonance)
  playImpact(intensity = 1, massScale = 1.0) {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const clampedInt = Math.max(0.18, Math.min(1.8, intensity));
      const vol = Math.min(0.58 * clampedInt, 0.78);
      const dest = this.audioBus || this.masterGain || this.ctx.destination;
      // Heavier pieces resonate deeper; lighter pawns clack crisper
      const massPitch = Math.max(0.68, Math.min(1.32, 1.16 - (massScale - 1.0) * 0.24));

      if (this.soundProfile === 'cyber') {
        const carrier = this.ctx.createOscillator();
        const mod = this.ctx.createOscillator();
        const modGain = this.ctx.createGain();
        const gain = this.ctx.createGain();

        carrier.type = 'sine';
        carrier.frequency.setValueAtTime(480 * massPitch, now);
        carrier.frequency.exponentialRampToValueAtTime(110 * massPitch, now + 0.18);

        mod.type = 'sawtooth';
        mod.frequency.setValueAtTime(120 * massPitch, now);
        modGain.gain.setValueAtTime(320 * clampedInt, now);
        modGain.gain.exponentialRampToValueAtTime(1, now + 0.16);

        gain.gain.setValueAtTime(vol * 0.8, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

        mod.connect(modGain);
        modGain.connect(carrier.frequency);
        carrier.connect(gain);
        gain.connect(dest);

        mod.start(now);
        carrier.start(now);
        mod.stop(now + 0.22);
        carrier.stop(now + 0.22);
        return;
      }

      if (this.soundProfile === 'classic') {
        const pitchFactor = (0.94 + Math.random() * 0.12) * massPitch;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(280 * pitchFactor, now);
        osc.frequency.exponentialRampToValueAtTime(80 * pitchFactor, now + 0.08);
        gain.gain.setValueAtTime(vol * 0.7, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(now);
        osc.stop(now + 0.1);
        return;
      }

      // Marble & Walnut: Physical Piezo Transient + Dual-Resonance Ceramic Ring
      const pitchFactor = (0.93 + Math.random() * 0.14) * massPitch;

      // 1. Transient click (hard contact)
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.04);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.15));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      const noiseFilter = this.ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(3600 * pitchFactor, now);
      noiseFilter.Q.setValueAtTime(4.5, now);
      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(vol * 0.65, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      noise.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(dest);
      noise.start(now);

      // 2. High-resonance marble ceramic tone (1380Hz overtone)
      const oscHigh = this.ctx.createOscillator();
      const gainHigh = this.ctx.createGain();
      oscHigh.type = 'sine';
      oscHigh.frequency.setValueAtTime(1380 * pitchFactor, now);
      oscHigh.frequency.exponentialRampToValueAtTime(950 * pitchFactor, now + 0.09);
      gainHigh.gain.setValueAtTime(vol * 0.45, now);
      gainHigh.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
      oscHigh.connect(gainHigh);
      gainHigh.connect(dest);
      oscHigh.start(now);
      oscHigh.stop(now + 0.11);

      // 3. Dense hardwood/felt body thud (640Hz fundamental dropping to 90Hz)
      const oscBody = this.ctx.createOscillator();
      const gainBody = this.ctx.createGain();
      oscBody.type = 'triangle';
      oscBody.frequency.setValueAtTime(640 * pitchFactor, now);
      oscBody.frequency.exponentialRampToValueAtTime(75 * pitchFactor, now + 0.14);
      gainBody.gain.setValueAtTime(vol * 0.6, now);
      gainBody.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      oscBody.connect(gainBody);
      gainBody.connect(dest);
      oscBody.start(now);
      oscBody.stop(now + 0.17);
    } catch(e) {}
  }

  // Cushion / Perimeter Barrier Rebound Thud (velocity-scaled)
  playBounce(intensity = 1.0) {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const scale = Math.max(0.25, Math.min(1.4, intensity));
      const dest = this.audioBus || this.masterGain || this.ctx.destination;

      if (this.soundProfile === 'cyber') {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(300 + scale * 40, now);
        osc.frequency.exponentialRampToValueAtTime(90, now + 0.09);
        gain.gain.setValueAtTime(0.18 * scale, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(now);
        osc.stop(now + 0.11);
        return;
      }

      // Marble & Classic: Low acoustic cushion absorption thud
      const pitchFactor = 0.95 + Math.random() * 0.10;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(135 * pitchFactor, now);
      osc.frequency.exponentialRampToValueAtTime(45 * pitchFactor, now + 0.14);
      gain.gain.setValueAtTime(0.32 * scale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      // Lowpass noise cushion puff
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.08);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.3));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(240 + scale * 90, now);
      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.18 * scale, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(dest);
      noise.start(now);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.16);
    } catch(e) {}
  }

  // Rising harmonic chime for trickshots, bank shots, and multi-hit caroms
  playComboChime(level = 1) {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const dest = this.audioBus || this.masterGain || this.ctx.destination;
      const scale = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50];
      const baseFreq = scale[Math.min(scale.length - 1, Math.max(0, level - 1))];
      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc2.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, now);
      osc2.frequency.setValueAtTime(baseFreq * 1.5, now);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(gain);
      osc2.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc2.start(now);
      osc.stop(now + 0.36);
      osc2.stop(now + 0.36);
    } catch(e) {}
  }

  // Sovereign King Awakening Fanfare
  playAwakening() {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const dest = this.audioBus || this.masterGain || this.ctx.destination;
      const freqs = [196.00, 293.66, 392.00, 493.88];
      freqs.forEach((f, i) => {
        const startTime = now + i * 0.07;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, startTime);
        gain.gain.setValueAtTime(0.25, startTime);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.65);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(startTime);
        osc.stop(startTime + 0.7);
      });
    } catch(e) {}
  }

  playVictory(isDraw = false) {
    if (this.muted || !this.ctx) return;
    try {
      const dest = this.audioBus || this.masterGain || this.ctx.destination;
      const notes = isDraw 
        ? [329.63, 392.00, 493.88, 587.33]
        : [440, 554.37, 659.25, 880, 1108.73];
      notes.forEach((freq, idx) => {
        const startTime = this.ctx.currentTime + idx * (isDraw ? 0.12 : 0.09);
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, startTime);
        gain.gain.setValueAtTime(isDraw ? 0.16 : 0.22, startTime);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.4);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(startTime);
        osc.stop(startTime + 0.45);
      });
    } catch(e) {}
  }

  startSuddenDeathDrone() {
    if (this.muted || !this.ctx || this.suddenDeathDrone) return;
    try {
      const now = this.ctx.currentTime;
      const dest = this.audioBus || this.masterGain || this.ctx.destination;

      // Deep oscillating sub-bass tension drone (55Hz and 110Hz harmonics)
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      const droneGain = this.ctx.createGain();

      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(55, now);

      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(110.2, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(220, now);
      filter.Q.setValueAtTime(4.5, now);

      // LFO modulation of filter frequency (slow cinematic breathing)
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.4, now);
      lfoGain.gain.setValueAtTime(80, now);
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      droneGain.gain.setValueAtTime(0.001, now);
      droneGain.gain.linearRampToValueAtTime(0.24, now + 1.8);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(droneGain);
      droneGain.connect(dest);

      osc1.start(now);
      osc2.start(now);
      lfo.start(now);

      this.suddenDeathDrone = {
        osc1, osc2, lfo, droneGain,
        stop: () => {
          try {
            const stopTime = this.ctx.currentTime;
            droneGain.gain.linearRampToValueAtTime(0.001, stopTime + 0.6);
            setTimeout(() => {
              try { osc1.stop(); osc2.stop(); lfo.stop(); } catch(e) {}
            }, 700);
          } catch(e) {}
        }
      };
    } catch(e) {}
  }

  stopSuddenDeathDrone() {
    if (this.suddenDeathDrone) {
      this.suddenDeathDrone.stop();
      this.suddenDeathDrone = null;
    }
  }

  playShatter() {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const dest = this.audioBus || this.masterGain || this.ctx.destination;
      const osc = this.ctx.createOscillator();
      const oscGain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(25, now + 0.35);
      oscGain.gain.setValueAtTime(0.45, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(oscGain);
      oscGain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.4);

      const bufferSize = Math.floor(this.ctx.sampleRate * 0.2);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(1100, now);
      filter.frequency.exponentialRampToValueAtTime(250, now + 0.2);
      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.5, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(dest);
      noise.start(now);
    } catch(e) {}
  }

  playReactionChime() {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const dest = this.audioBus || this.masterGain || this.ctx.destination;
      const freqs = [659.25, 880.00, 1046.50];
      freqs.forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + i * 0.04);
        gain.gain.setValueAtTime(0.2, now + i * 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.04 + 0.25);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(now + i * 0.04);
        osc.stop(now + i * 0.04 + 0.28);
      });
    } catch(e) {}
  }
}

// Canonical Staunton Vector Piece Paths (viewBox 0 0 45 45, aligned with React Chess Classic)
// Canonical Authentic FIDE Staunton Vector Pieces (100% Identical to 2D Classic)
const CLASSIC_PIECE_SVGS = {
  wP: `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 45 45" width="100%" height="100%"><path d="m 22.5,9 c -2.21,0 -4,1.79 -4,4 0,0.89 0.29,1.71 0.78,2.38 C 17.33,16.5 16,18.59 16,21 c 0,2.03 0.94,3.84 2.41,5.03 C 15.41,27.09 11,31.58 11,39.5 H 34 C 34,31.58 29.59,27.09 26.59,26.03 28.06,24.84 29,23.03 29,21 29,18.59 27.67,16.5 25.72,15.38 26.21,14.71 26.5,13.89 26.5,13 c 0,-2.21 -1.79,-4 -4,-4 z" style="opacity:1;fill:#ffffff;fill-opacity:1;fill-rule:nonzero;stroke:#000000;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:miter;stroke-miterlimit:4;stroke-dasharray:none;stroke-opacity:1" /></svg>`,
  wR: `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 45 45" width="100%" height="100%"><g style="opacity:1;fill:#ffffff;fill-opacity:1;fill-rule:evenodd;stroke:#000000;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:4;stroke-dasharray:none;stroke-opacity:1"><path d="M 9,39 L 36,39 L 36,36 L 9,36 L 9,39 z " style="stroke-linecap:butt" /><path d="M 12,36 L 12,32 L 33,32 L 33,36 L 12,36 z " style="stroke-linecap:butt" /><path d="M 11,14 L 11,9 L 15,9 L 15,11 L 20,11 L 20,9 L 25,9 L 25,11 L 30,11 L 30,9 L 34,9 L 34,14" style="stroke-linecap:butt" /><path d="M 34,14 L 31,17 L 14,17 L 11,14" /><path d="M 31,17 L 31,29.5 L 14,29.5 L 14,17" style="stroke-linecap:butt;stroke-linejoin:miter" /><path d="M 31,29.5 L 32.5,32 L 12.5,32 L 14,29.5" /><path d="M 11,14 L 34,14" style="fill:none;stroke:#000000;stroke-linejoin:miter" /></g></svg>`,
  wN: `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 45 45" width="100%" height="100%"><g style="opacity:1;fill:none;fill-opacity:1;fill-rule:evenodd;stroke:#000000;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:4;stroke-dasharray:none;stroke-opacity:1"><path d="M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18" style="fill:#ffffff;stroke:#000000" /><path d="M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10" style="fill:#ffffff;stroke:#000000" /><path d="M 9.5 25.5 A 0.5 0.5 0 1 1 8.5,25.5 A 0.5 0.5 0 1 1 9.5 25.5 z" style="fill:#000000;stroke:#000000" /><path d="M 15 15.5 A 0.5 1.5 0 1 1 14,15.5 A 0.5 1.5 0 1 1 15 15.5 z" transform="matrix(0.866,0.5,-0.5,0.866,9.693,-5.173)" style="fill:#000000;stroke:#000000" /></g></svg>`,
  wB: `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 45 45" width="100%" height="100%"><g style="opacity:1;fill:none;fill-rule:evenodd;fill-opacity:1;stroke:#000000;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:4;stroke-dasharray:none;stroke-opacity:1"><g style="fill:#ffffff;stroke:#000000;stroke-linecap:butt"><path d="M 9,36 C 12.39,35.03 19.11,36.43 22.5,34 C 25.89,36.43 32.61,35.03 36,36 C 36,36 37.65,36.54 39,38 C 38.32,38.97 37.35,38.99 36,38.5 C 32.61,37.53 25.89,38.96 22.5,37.5 C 19.11,38.96 12.39,37.53 9,38.5 C 7.65,38.99 6.68,38.97 6,38 C 7.35,36.54 9,36 9,36 z" /><path d="M 15,32 C 17.5,34.5 27.5,34.5 30,32 C 30.5,30.5 30,30 30,30 C 30,27.5 27.5,26 27.5,26 C 33,24.5 33.5,14.5 22.5,10.5 C 11.5,14.5 12,24.5 17.5,26 C 17.5,26 15,27.5 15,30 C 15,30 14.5,30.5 15,32 z" /><path d="M 25 8 A 2.5 2.5 0 1 1 20,8 A 2.5 2.5 0 1 1 25 8 z" /></g><path d="M 17.5,26 L 27.5,26 M 15,30 L 30,30 M 22.5,15.5 L 22.5,20.5 M 20,18 L 25,18" style="fill:none;stroke:#000000;stroke-linejoin:miter" /></g></svg>`,
  wQ: `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 45 45" width="100%" height="100%"><g style="fill:#ffffff;stroke:#000000;stroke-width:1.5;stroke-linejoin:round"><path d="M 9,26 C 17.5,24.5 30,24.5 36,26 L 38.5,13.5 L 31,25 L 30.7,10.9 L 25.5,24.5 L 22.5,10 L 19.5,24.5 L 14.3,10.9 L 14,25 L 6.5,13.5 L 9,26 z" /><path d="M 9,26 C 9,28 10.5,28 11.5,30 C 12.5,31.5 12.5,31 12,33.5 C 10.5,34.5 11,36 11,36 C 9.5,37.5 11,38.5 11,38.5 C 17.5,39.5 27.5,39.5 34,38.5 C 34,38.5 35.5,37.5 34,36 C 34,36 34.5,34.5 33,33.5 C 32.5,31 32.5,31.5 33.5,30 C 34.5,28 36,28 36,26 C 27.5,24.5 17.5,24.5 9,26 z" /><path d="M 11.5,30 C 15,29 30,29 33.5,30" style="fill:none" /><path d="M 12,33.5 C 18,32.5 27,32.5 33,33.5" style="fill:none" /><circle cx="6" cy="12" r="2" /><circle cx="14" cy="9" r="2" /><circle cx="22.5" cy="8" r="2" /><circle cx="31" cy="9" r="2" /><circle cx="39" cy="12" r="2" /></g></svg>`,
  wK: `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 45 45" width="100%" height="100%"><g style="fill:none;fill-opacity:1;fill-rule:evenodd;stroke:#000000;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:4;stroke-dasharray:none;stroke-opacity:1"><path d="M 22.5,11.63 L 22.5,6" style="fill:none;stroke:#000000;stroke-linejoin:miter" /><path d="M 20,8 L 25,8" style="fill:none;stroke:#000000;stroke-linejoin:miter" /><path d="M 22.5,25 C 22.5,25 27,17.5 25.5,14.5 C 25.5,14.5 24.5,12 22.5,12 C 20.5,12 19.5,14.5 19.5,14.5 C 18,17.5 22.5,25 22.5,25" style="fill:#ffffff;stroke:#000000;stroke-linecap:butt;stroke-linejoin:miter" /><path d="M 12.5,37 C 18,40.5 27,40.5 32.5,37 L 32.5,30 C 32.5,30 41.5,25.5 38.5,19.5 C 34.5,13 25,16 22.5,23.5 L 22.5,27 L 22.5,23.5 C 20,16 10.5,13 6.5,19.5 C 3.5,25.5 12.5,30 12.5,30 L 12.5,37" style="fill:#ffffff;stroke:#000000" /><path d="M 12.5,30 C 18,27 27,27 32.5,30" style="fill:none;stroke:#000000" /><path d="M 12.5,33.5 C 18,30.5 27,30.5 32.5,33.5" style="fill:none;stroke:#000000" /><path d="M 12.5,37 C 18,34 27,34 32.5,37" style="fill:none;stroke:#000000" /></g></svg>`,
  bP: `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 45 45" width="100%" height="100%"><path d="m 22.5,9 c -2.21,0 -4,1.79 -4,4 0,0.89 0.29,1.71 0.78,2.38 C 17.33,16.5 16,18.59 16,21 c 0,2.03 0.94,3.84 2.41,5.03 C 15.41,27.09 11,31.58 11,39.5 H 34 C 34,31.58 29.59,27.09 26.59,26.03 28.06,24.84 29,23.03 29,21 29,18.59 27.67,16.5 25.72,15.38 26.21,14.71 26.5,13.89 26.5,13 c 0,-2.21 -1.79,-4 -4,-4 z" style="opacity:1;fill:#000000;fill-opacity:1;fill-rule:nonzero;stroke:#000000;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:miter;stroke-miterlimit:4;stroke-dasharray:none;stroke-opacity:1" /></svg>`,
  bR: `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 45 45" width="100%" height="100%"><g style="opacity:1;fill:#000000;fill-opacity:1;fill-rule:evenodd;stroke:#000000;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:4;stroke-dasharray:none;stroke-opacity:1"><path d="M 9,39 L 36,39 L 36,36 L 9,36 L 9,39 z " style="stroke-linecap:butt" /><path d="M 12.5,32 L 14,29.5 L 31,29.5 L 32.5,32 L 12.5,32 z " style="stroke-linecap:butt" /><path d="M 12,36 L 12,32 L 33,32 L 33,36 L 12,36 z " style="stroke-linecap:butt" /><path d="M 14,29.5 L 14,16.5 L 31,16.5 L 31,29.5 L 14,29.5 z " style="stroke-linecap:butt;stroke-linejoin:miter" /><path d="M 14,16.5 L 11,14 L 34,14 L 31,16.5 L 14,16.5 z " style="stroke-linecap:butt" /><path d="M 11,14 L 11,9 L 15,9 L 15,11 L 20,11 L 20,9 L 25,9 L 25,11 L 30,11 L 30,9 L 34,9 L 34,14 L 11,14 z " style="stroke-linecap:butt" /><path d="M 12,35.5 L 33,35.5 L 33,35.5" style="fill:none;stroke:#ffffff;stroke-width:1;stroke-linejoin:miter" /><path d="M 13,31.5 L 32,31.5" style="fill:none;stroke:#ffffff;stroke-width:1;stroke-linejoin:miter" /><path d="M 14,29.5 L 31,29.5" style="fill:none;stroke:#ffffff;stroke-width:1;stroke-linejoin:miter" /><path d="M 14,16.5 L 31,16.5" style="fill:none;stroke:#ffffff;stroke-width:1;stroke-linejoin:miter" /><path d="M 11,14 L 34,14" style="fill:none;stroke:#ffffff;stroke-width:1;stroke-linejoin:miter" /></g></svg>`,
  bN: `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 45 45" width="100%" height="100%"><g style="opacity:1;fill:none;fill-opacity:1;fill-rule:evenodd;stroke:#000000;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:4;stroke-dasharray:none;stroke-opacity:1"><path d="M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18" style="fill:#000000;stroke:#000000" /><path d="M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10" style="fill:#000000;stroke:#000000" /><path d="M 9.5 25.5 A 0.5 0.5 0 1 1 8.5,25.5 A 0.5 0.5 0 1 1 9.5 25.5 z" style="fill:#ffffff;stroke:#ffffff" /><path d="M 15 15.5 A 0.5 1.5 0 1 1 14,15.5 A 0.5 1.5 0 1 1 15 15.5 z" transform="matrix(0.866,0.5,-0.5,0.866,9.693,-5.173)" style="fill:#ffffff;stroke:#ffffff" /><path d="M 24.55,10.4 L 24.1,11.85 L 24.6,12 C 27.75,13 30.25,14.49 32.5,18.75 C 34.75,23.01 35.75,29.06 35.25,39 L 35.2,39.5 L 37.45,39.5 L 37.5,39 C 38,28.94 36.62,22.15 34.25,17.66 C 31.88,13.17 28.46,11.02 25.06,10.5 L 24.55,10.4 z " style="fill:#ffffff;stroke:none" /></g></svg>`,
  bB: `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 45 45" width="100%" height="100%"><g style="opacity:1;fill:none;fill-rule:evenodd;fill-opacity:1;stroke:#000000;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:4;stroke-dasharray:none;stroke-opacity:1"><g style="fill:#000000;stroke:#000000;stroke-linecap:butt"><path d="M 9,36 C 12.39,35.03 19.11,36.43 22.5,34 C 25.89,36.43 32.61,35.03 36,36 C 36,36 37.65,36.54 39,38 C 38.32,38.97 37.35,38.99 36,38.5 C 32.61,37.53 25.89,38.96 22.5,37.5 C 19.11,38.96 12.39,37.53 9,38.5 C 7.65,38.99 6.68,38.97 6,38 C 7.35,36.54 9,36 9,36 z" /><path d="M 15,32 C 17.5,34.5 27.5,34.5 30,32 C 30.5,30.5 30,30 30,30 C 30,27.5 27.5,26 27.5,26 C 33,24.5 33.5,14.5 22.5,10.5 C 11.5,14.5 12,24.5 17.5,26 C 17.5,26 15,27.5 15,30 C 15,30 14.5,30.5 15,32 z" /><path d="M 25 8 A 2.5 2.5 0 1 1 20,8 A 2.5 2.5 0 1 1 25 8 z" /></g><path d="M 17.5,26 L 27.5,26 M 15,30 L 30,30 M 22.5,15.5 L 22.5,20.5 M 20,18 L 25,18" style="fill:none;stroke:#ffffff;stroke-linejoin:miter" /></g></svg>`,
  bQ: `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 45 45" width="100%" height="100%"><g style="fill:#000000;stroke:#000000;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round"><path d="M 9,26 C 17.5,24.5 30,24.5 36,26 L 38.5,13.5 L 31,25 L 30.7,10.9 L 25.5,24.5 L 22.5,10 L 19.5,24.5 L 14.3,10.9 L 14,25 L 6.5,13.5 L 9,26 z" style="stroke-linecap:butt;fill:#000000" /><path d="m 9,26 c 0,2 1.5,2 2.5,4 1,1.5 1,1 0.5,3.5 -1.5,1 -1,2.5 -1,2.5 -1.5,1.5 0,2.5 0,2.5 6.5,1 16.5,1 23,0 0,0 1.5,-1 0,-2.5 0,0 0.5,-1.5 -1,-2.5 -0.5,-2.5 -0.5,-2 0.5,-3.5 1,-2 2.5,-2 2.5,-4 -8.5,-1.5 -18.5,-1.5 -27,0 z" /><path d="M 11.5,30 C 15,29 30,29 33.5,30" /><path d="m 12,33.5 c 6,-1 15,-1 21,0" /><circle cx="6" cy="12" r="2" /><circle cx="14" cy="9" r="2" /><circle cx="22.5" cy="8" r="2" /><circle cx="31" cy="9" r="2" /><circle cx="39" cy="12" r="2" /><path d="M 11,38.5 A 35,35 1 0 0 34,38.5" style="fill:none;stroke:#000000;stroke-linecap:butt" /><g style="fill:none;stroke:#ffffff"><path d="M 11,29 A 35,35 1 0 1 34,29" /><path d="M 12.5,31.5 L 32.5,31.5" /><path d="M 11.5,34.5 A 35,35 1 0 0 33.5,34.5" /><path d="M 10.5,37.5 A 35,35 1 0 0 34.5,37.5" /></g></g></svg>`,
  bK: `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 45 45" width="100%" height="100%"><g style="fill:none;fill-opacity:1;fill-rule:evenodd;stroke:#000000;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:4;stroke-dasharray:none;stroke-opacity:1"><path d="M 22.5,11.63 L 22.5,6" id="path6570" style="fill:none;stroke:#000000;stroke-linejoin:miter" /><path d="M 22.5,25 C 22.5,25 27,17.5 25.5,14.5 C 25.5,14.5 24.5,12 22.5,12 C 20.5,12 19.5,14.5 19.5,14.5 C 18,17.5 22.5,25 22.5,25" style="fill:#000000;fill-opacity:1;stroke-linecap:butt;stroke-linejoin:miter" /><path d="M 12.5,37 C 18,40.5 27,40.5 32.5,37 L 32.5,30 C 32.5,30 41.5,25.5 38.5,19.5 C 34.5,13 25,16 22.5,23.5 L 22.5,27 L 22.5,23.5 C 20,16 10.5,13 6.5,19.5 C 3.5,25.5 12.5,30 12.5,30 L 12.5,37" style="fill:#000000;stroke:#000000" /><path d="M 20,8 L 25,8" style="fill:none;stroke:#000000;stroke-linejoin:miter" /><path d="M 32,29.5 C 32,29.5 40.5,25.5 38.03,19.85 C 34.15,14 25,18 22.5,24.5 L 22.5,26.6 L 22.5,24.5 C 20,18 10.85,14 6.97,19.85 C 4.5,25.5 13,29.5 13,29.5" style="fill:none;stroke:#ffffff" /><path d="M 12.5,30 C 18,27 27,27 32.5,30 M 12.5,33.5 C 18,30.5 27,30.5 32.5,33.5 M 12.5,37 C 18,34 27,34 32.5,37" style="fill:none;stroke:#ffffff" /></g></svg>`,
};

const CLASSIC_PIECE_IMAGES = {};
if (typeof Image !== "undefined") {
  for (const [key, svg] of Object.entries(CLASSIC_PIECE_SVGS)) {
    const img = new Image();
    img.onload = () => {
      if (typeof window !== 'undefined' && window.archessArena && typeof window.archessArena.render === 'function') {
        window.archessArena.render();
      }
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    CLASSIC_PIECE_IMAGES[key] = img;
  }
}

// Named physics configuration for readability and tuning
const PHYSICS_CONFIG = {
  FRICTION: 0.982,
  ELASTICITY: 0.72,
  MAX_PULL_DISTANCE: 150,
  LAUNCH_IMPULSE: 0.15,
  MAX_SPEED: 13,
  MIN_MOTION_THRESHOLD: 0.15,
  BASTION_AURA_RANGE: 85,
  KNIGHT_SHOCKWAVE_RANGE: 95,
  KNIGHT_SHOCKWAVE_IMPULSE: 3.5,
  QUEEN_SUPERNOVA_THRESHOLD: 5.5,
  QUEEN_SUPERNOVA_BONUS_DAMAGE: 35,
  ROOK_SIEGE_MULTIPLIER: 2.5,
  WALL_DAMAGE_MULTIPLIER: 4.2,
  WALL_RECOIL_RATIO: 0.12,
  BASTION_DAMAGE_REDUCTION: 0.65,
  PHYSICS_HZ: 60,
  MAX_SUBSTEPS: 5
};

class ArchessArena {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');
    this.audio = new ArchessAudio();
    window.archessGame = this;

    // Mode States
    let initialMode = '3d';
    try {
      const savedView = localStorage.getItem('archess_view_mode');
      if (savedView === '2d' || savedView === '2d-arena') initialMode = '2d';
    } catch (e) {}
    this.renderMode = initialMode;
    this.boardTheme = localStorage.getItem('archess_board_theme') || 'midnight';
    this.pieceTheme = localStorage.getItem('archess_piece_theme') || 'classic';
    this.gameMode = 'bot'; // 'bot' (vs AI), 'pvp' (local pass & play), or 'ai-vs-ai' (spectator)
    const savedDiffLevel = parseInt(localStorage.getItem('archess_bot_difficulty_level') || '3', 10);
    this.botDifficultyLevel = (savedDiffLevel >= 1 && savedDiffLevel <= 5) ? savedDiffLevel : 3;
    this.botDifficulty = localStorage.getItem('archess_bot_difficulty') || 'commander'; // 'cadet', 'apprentice', 'commander', 'master', 'grandmaster'
    this.pausedAiVsAi = false;
    this.currentTurn = 'white'; // 'white' or 'black'

    // Tactical Deployables System (Landmines & Indestructible Walls, 2 uses each per match)
    this.deployableInventory = {
      white: { mines: 2, walls: 2 },
      black: { mines: 2, walls: 2 }
    };
    this.deployables = [];
    this.deployMode = null; // 'mine' | 'wall' | null
    this.deployHoverTile = null; // { col, row }

    // Match tracking
    this.turns = 0;
    this.turnHasMoved = false; // Strictly enforces 1 move per turn
    this.matchStartTime = Date.now();
    this.isGameOver = false;
    this.winner = null;
    this.botThinking = false;
    this.botTimeout = null;

    // Physics constants (from named configuration)
    this.friction = PHYSICS_CONFIG.FRICTION;
    this.elasticity = PHYSICS_CONFIG.ELASTICITY;
    this.maxPullDistance = PHYSICS_CONFIG.MAX_PULL_DISTANCE;

    // Game state
    this.pieces = [];
    this.selectedPiece = null;
    this.hoveredPiece = null;
    this.keyboardTargetIndex = 0;
    this.keyboardAimAngle = -Math.PI / 2;
    this.keyboardAimPower = 0.5;
    this.keyboardAiming = false;

    this.aimMode = localStorage.getItem('archess_aim_mode') || 'slingshot'; // 'slingshot' (pull back, launch opposite) or 'direct'
    this._capturedPointerId = undefined;
    this.isDragging = false;
    this.dragStart = { x: 0, y: 0 };
    this.dragCurrent = { x: 0, y: 0 };
    this.dragScreenAnchor = { x: 0, y: 0 };
    this.dragScreenCurrent = { x: 0, y: 0 };

    this.particles = [];
    this.damageNumbers = [];
    this.shockwaves = [];
    this.screenShake = 0;
    this.simulationSettling = false;
    this.totalImpacts = 0;
    this.whiteDamage = 0;
    this.blackDamage = 0;

    // Kinetic Particle VFX Themes (v3.3.0)
    this.particleTheme = localStorage.getItem('archess_particle_theme') || 'sovereign_sparks';

    // Automated Tactical Match Commentary Stream (v3.3.0)
    this.commentaryLog = [];
    this.onCommentary = null;

    // Telemetry callback
    this.onTelemetry = null;

    // Real-Time Multiplayer State (v3.0.0)
    this.multiplayerMode = false;
    this.playerRole = null; // 'white', 'black', 'spectator'
    this.opponentAim = null;
    this.onAimUpdate = null;
    this.onAimCancel = null;
    this.onPieceLaunchBroadcast = null;

    // Realistic 3D WebGL Game Engine (Three.js)
    this.engine3d = null;
    if (window.THREE && window.Archess3DEngine) {
      const container = document.getElementById('threeCanvasContainer');
      if (container) {
        try {
          this.engine3d = new window.Archess3DEngine(this, 'threeCanvasContainer');
        } catch (err) {
          console.warn('[ArchessArena] 3D WebGL initialization notice:', err);
        }
      }
    }

    // Cinematic Slow-Motion Time Dilation & Hit-Stop Freeze Frames
    this.timeScale = 1.0;
    this.targetTimeScale = 1.0;
    this.sloMoTimer = 0;
    this.hitStopTimer = 0;

    // Entertaining Trickshot & Combo Tracker
    this.turnCombo = { hits: 0, wallBounces: 0, eliminations: 0, maxSpeed: 0, awardedTags: new Set() };
    this.firstBloodAwarded = false;
    this.cushionFlash2D = { north: 0, south: 0, west: 0, east: 0 };
    this.cometTrails = [];
    this._calloutTimeout = null;
    this._lastTelemetrySig = '';
    this._turnTimerRing = null;
    this._lastTimerDash = -1;
    this._lastTimerClass = '';

    this.initCanvasSize();
    this.init32Pieces();
    this.setupListeners();
    this.lastTime = performance.now();
    this._rAFId = requestAnimationFrame(this.loop.bind(this));
    this._boundLoop = this.loop.bind(this);
    this._paused = false;

    // Pause/Resume game loop on page visibility change to save GPU
    this._visibilityHandler = () => {
      if (document.hidden) {
        this._paused = true;
        if (this._rAFId) { cancelAnimationFrame(this._rAFId); this._rAFId = null; }
      } else {
        if (this._paused) {
          this._paused = false;
          this.lastTime = performance.now();
          this._rAFId = requestAnimationFrame(this._boundLoop);
        }
      }
    };
    document.addEventListener('visibilitychange', this._visibilityHandler);

    this.logTelemetry('SYSTEM', 'ArChess 32-Piece Physics Engine initialized. Board Mode: 3D Realistic WebGL.');
    this.logTelemetry('TURN_START', `Turn active: ${this.currentTurn.toUpperCase()} army ready.`);
    this.addCommentary('Vanguard units mobilized on tactical grid. Engagement initiated.', 'info', '⚔️');
  }

  /**
   * Triggers cinematic bullet-time slow motion on dramatic game events
   * @param {number} duration Duration in seconds
   * @param {number} scale Time dilation factor (0.15 - 0.35)
   */
  triggerSloMo(duration = 0.55, scale = 0.22) {
    this.targetTimeScale = Math.max(0.1, Math.min(1.0, scale));
    this.sloMoTimer = Math.max(this.sloMoTimer || 0, duration);
    if (this.engine3d && typeof this.engine3d.onSloMo === 'function') {
      this.engine3d.onSloMo(true);
    }
  }

  /**
   * Brief impact hit-stop freeze frame (30-75ms) giving heavy collisions unmistakable punch.
   */
  triggerHitStop(duration = 0.048, flashColor = null) {
    this.hitStopTimer = Math.max(this.hitStopTimer || 0, Math.min(0.085, duration));
    const stage = document.getElementById('arenaCanvasStage');
    if (stage && flashColor !== false) {
      stage.classList.remove('impact-flash');
      void stage.offsetWidth;
      stage.classList.add('impact-flash');
      clearTimeout(this._impactFlashTimer);
      this._impactFlashTimer = setTimeout(() => stage.classList.remove('impact-flash'), 220);
    }
  }

  /**
   * Displays a crisp, non-numeric style/combo callout pill over the board stage.
   */
  emitStyleCallout(label, accent = 'gold', tagKey = null) {
    if (!label) return;
    if (tagKey && this.turnCombo && this.turnCombo.awardedTags.has(tagKey)) return;
    if (tagKey && this.turnCombo) this.turnCombo.awardedTags.add(tagKey);

    const banner = document.getElementById('kineticCalloutBanner');
    if (!banner) return;
    const textEl = document.getElementById('kineticCalloutText') || banner;
    textEl.textContent = label;
    banner.setAttribute('data-accent', accent);
    banner.classList.remove('show');
    void banner.offsetWidth;
    banner.classList.add('show');
    clearTimeout(this._calloutTimeout);
    this._calloutTimeout = setTimeout(() => {
      banner.classList.remove('show');
    }, 1450);
  }

  /**
   * Computes realistic first-impact billiard prediction: wall bank-shot rebound OR ghost-ball piece deflection.
   */
  computeShotPrediction(piece, dirX, dirY, powerRatio = 0.5) {
    if (!piece || !isFinite(dirX) || !isFinite(dirY)) return null;
    const len = Math.hypot(dirX, dirY);
    if (len < 0.001) return null;
    const dx = dirX / len;
    const dy = dirY / len;
    const layout = this.getBoardLayout();
    const minX = layout.gridOriginX;
    const maxX = layout.gridOriginX + layout.gridSize;
    const minY = layout.gridOriginY;
    const maxY = layout.gridOriginY + layout.gridSize;
    const r = piece.radius || 22;

    let bestT = Infinity;
    let bestHit = null;

    // 1. Check outer cushion wall intersections (accounting for piece radius)
    const walls = [
      dx < -1e-4 ? { t: (minX + r - piece.x) / dx, nx: 1, ny: 0, side: 'west' } : null,
      dx > 1e-4  ? { t: (maxX - r - piece.x) / dx, nx: -1, ny: 0, side: 'east' } : null,
      dy < -1e-4 ? { t: (minY + r - piece.y) / dy, nx: 0, ny: 1, side: 'north' } : null,
      dy > 1e-4  ? { t: (maxY - r - piece.y) / dy, nx: 0, ny: -1, side: 'south' } : null
    ];
    for (const w of walls) {
      if (w && w.t > 2 && w.t < bestT) {
        bestT = w.t;
        const hx = piece.x + dx * w.t;
        const hy = piece.y + dy * w.t;
        const dot = dx * w.nx + dy * w.ny;
        const rx = dx - 2 * dot * w.nx;
        const ry = dy - 2 * dot * w.ny;
        const rebLen = (90 + powerRatio * 150) * (piece.type === 'bishop' ? 1.15 : 0.85);
        bestHit = {
          kind: 'wall',
          side: w.side,
          t: w.t,
          hitX: hx,
          hitY: hy,
          reboundEndX: Math.max(minX + r, Math.min(maxX - r, hx + rx * rebLen)),
          reboundEndY: Math.max(minY + r, Math.min(maxY - r, hy + ry * rebLen)),
          tag: piece.type === 'bishop' ? 'PRISM BANK' : 'BANK'
        };
      }
    }

    // 1b. Check enemy deployable indestructible walls & active King Citadel Fortress square walls
    const checkSquareWall = (wx, wy, wHalf, tag, sideName) => {
      const half = wHalf + r;
      const minWX = wx - half;
      const maxWX = wx + half;
      const minWY = wy - half;
      const maxWY = wy + half;
      const tx1 = Math.abs(dx) > 1e-5 ? (minWX - piece.x) / dx : -Infinity;
      const tx2 = Math.abs(dx) > 1e-5 ? (maxWX - piece.x) / dx : Infinity;
      const ty1 = Math.abs(dy) > 1e-5 ? (minWY - piece.y) / dy : -Infinity;
      const ty2 = Math.abs(dy) > 1e-5 ? (maxWY - piece.y) / dy : Infinity;
      const tNearX = Math.min(tx1, tx2);
      const tFarX = Math.max(tx1, tx2);
      const tNearY = Math.min(ty1, ty2);
      const tFarY = Math.max(ty1, ty2);
      const tEnter = Math.max(tNearX, tNearY);
      const tExit = Math.min(tFarX, tFarY);
      if (tEnter > 2 && tEnter < bestT && tEnter <= tExit) {
        const nx = tNearX > tNearY ? (dx > 0 ? -1 : 1) : 0;
        const ny = tNearX > tNearY ? 0 : (dy > 0 ? -1 : 1);
        const hx = piece.x + dx * tEnter;
        const hy = piece.y + dy * tEnter;
        const dot = dx * nx + dy * ny;
        const rx = dx - 2 * dot * nx;
        const ry = dy - 2 * dot * ny;
        const rebLen = 80 + powerRatio * 120;
        bestT = tEnter;
        bestHit = {
          kind: 'wall',
          side: sideName,
          t: tEnter,
          hitX: hx,
          hitY: hy,
          reboundEndX: Math.max(minX + r, Math.min(maxX - r, hx + rx * rebLen)),
          reboundEndY: Math.max(minY + r, Math.min(maxY - r, hy + ry * rebLen)),
          tag
        };
      }
    };

    if (piece.type !== 'knight' && this.deployables && this.deployables.length > 0) {
      for (const w of this.deployables) {
        if (!w.active || w.type !== 'wall' || w.team === piece.team) continue;
        checkSquareWall(w.x, w.y, w.half || Math.round(layout.sqSize * 0.47), 'WALL BANK', 'deployable');
      }
    }

    // Active King Citadel Fortress square walls block all non-King shots before reaching the King
    if (piece.type !== 'king') {
      for (const k of (this.pieces || [])) {
        if (k.dead || k.type !== 'king' || !k.wallActive || !(k.wallHp > 0)) continue;
        checkSquareWall(k.x, k.y, k.wallHalf || Math.round(layout.sqSize * 0.47), k.team === piece.team ? 'WALL' : 'CITADEL', 'citadel');
      }
    }

    // 2. Check circle-circle sweep against all live pieces (unless Knight leaps over the first piece!)
    const isKnight = piece.type === 'knight';
    let skippedOneForKnight = false;
    const candidates = (this.pieces || [])
      .filter(p => !p.dead && p !== piece && !(p.type === 'king' && p.wallActive && p.wallHp > 0 && piece.type !== 'king'))
      .map(target => {
        const ocX = piece.x - target.x;
        const ocY = piece.y - target.y;
        const sumR = r + (target.radius || 22);
        const b = ocX * dx + ocY * dy;
        const c = ocX * ocX + ocY * ocY - sumR * sumR;
        const disc = b * b - c;
        if (disc < 0) return null;
        const t = -b - Math.sqrt(disc);
        if (t <= 2) return null;
        return { target, t };
      })
      .filter(Boolean)
      .sort((a, b) => a.t - b.t);

    for (const cand of candidates) {
      if (cand.t >= bestT) break;
      if (isKnight && !skippedOneForKnight) {
        skippedOneForKnight = true;
        continue;
      }
      const { target, t } = cand;
      const hx = piece.x + dx * t;
      const hy = piece.y + dy * t;
      const nx = (target.x - hx);
      const ny = (target.y - hy);
      const nLen = Math.hypot(nx, ny) || 1;
      const deflectX = nx / nLen;
      const deflectY = ny / nLen;
      const isEnemy = target.team !== piece.team;
      const isSiege = isEnemy && piece.type === 'rook' && target.mass < piece.mass;
      const isSupernova = isEnemy && piece.type === 'queen' && powerRatio > 0.72;
      bestT = t;
      bestHit = {
        kind: 'piece',
        target,
        t,
        hitX: hx,
        hitY: hy,
        deflectX,
        deflectY,
        isEnemy,
        tag: isKnight && skippedOneForKnight ? 'VAULT'
           : isSiege ? 'SIEGE'
           : isSupernova ? 'NOVA'
           : isEnemy ? 'DIRECT'
           : 'BUMP'
      };
      break;
    }

    return bestHit;
  }

  /**
   * Updates the compact diegetic Shot Telemetry Pill while aiming (hidden when idle).
   */
  updateShotTelemetryUI(active, powerRatio = 0, pred = null) {
    const pill = document.getElementById('shotTelemetryPill');
    if (!pill) return;
    if (!active) {
      if (this._lastTelemetrySig !== 'off') {
        pill.classList.remove('active');
        this._lastTelemetrySig = 'off';
      }
      return;
    }
    const pct = Math.round(Math.max(0, Math.min(1, powerRatio)) * 100);
    const tag = (pred && pred.tag) ? pred.tag : (powerRatio > 0.85 ? 'MAX' : 'READY');
    const isHot = powerRatio > 0.85 || (pred && (pred.tag === 'SIEGE' || pred.tag === 'NOVA'));
    const sig = `${pct}|${tag}|${isHot ? 1 : 0}`;
    if (sig === this._lastTelemetrySig) return;
    this._lastTelemetrySig = sig;
    const pwrEl = document.getElementById('shotTelemetryPower');
    const tagEl = document.getElementById('shotTelemetryTag');
    const barEl = document.getElementById('shotTelemetryBarFill');
    if (pwrEl) pwrEl.textContent = `${pct}%`;
    if (tagEl) tagEl.textContent = tag;
    if (barEl) barEl.style.width = `${pct}%`;
    pill.setAttribute('data-hot', isHot ? 'true' : 'false');
    pill.classList.add('active');
  }

  initCanvasSize(passedOldLayout = null) {
    if (!this.canvas) return;
    const oldLayout = passedOldLayout || this.currentLayout || ((this.width && this.height) ? this.getBoardLayout() : null);
    const parent = this.canvas.parentElement;
    let pw = 0;
    let ph = 0;

    const canvasBox = document.getElementById('archess2DCanvasBox');
    const archessFrame = document.getElementById('archess2DFrame');
    const stage = document.getElementById('arenaCanvasStage');

    if (this.renderMode === '2d' && archessFrame && stage) {
      const stageRect = stage.getBoundingClientRect();
      const availW = (stageRect.width > 50 ? stageRect.width : stage.clientWidth) || 600;
      const availH = (stageRect.height > 50 ? stageRect.height : stage.clientHeight) || 600;
      const available = Math.min(availW, availH);
      // Overhead of 2D frame: FIDE status bar (26px) + margin (6px) + padding (8px * 2) + border (2px * 2) = 52px
      const overhead = 52;
      const innerSquare = Math.max(180, Math.min(960, Math.floor(available - overhead)));
      const frameW = innerSquare + 20; // 8px padding + 2px border on each side
      const frameH = innerSquare + overhead;
      archessFrame.style.width = frameW + 'px';
      archessFrame.style.height = frameH + 'px';
      archessFrame.style.maxWidth = '100%';
      archessFrame.style.maxHeight = '100%';
      archessFrame.style.boxSizing = 'border-box';

      if (canvasBox) {
        canvasBox.style.width = innerSquare + 'px';
        canvasBox.style.height = innerSquare + 'px';
        canvasBox.style.maxWidth = '100%';
        canvasBox.style.maxHeight = '100%';
        canvasBox.style.boxSizing = 'border-box';
      }
      pw = innerSquare;
      ph = innerSquare;
    } else {
      let stageDim = 0;
      if (stage) {
        const stageRect = stage.getBoundingClientRect();
        if (stageRect.width > 50 && stageRect.height > 50) {
          stageDim = Math.min(stageRect.width, stageRect.height);
        } else if (stage.clientWidth > 50 && stage.clientHeight > 50) {
          stageDim = Math.min(stage.clientWidth, stage.clientHeight);
        }
      }
      if (stageDim >= 180) {
        pw = stageDim;
        ph = stageDim;
      } else {
        const boardColumn = parent ? parent.closest('.arena-board-column') : null;
        if (boardColumn) {
          const colRect = boardColumn.getBoundingClientRect();
          const isMobile = window.innerWidth <= 1024;
          const availW = isMobile ? Math.min(window.innerWidth - 20, colRect.width > 50 ? colRect.width : (window.innerWidth - 20)) : (colRect.width - 56);
          const availH = isMobile ? Math.min(window.innerHeight - 200, window.innerWidth - 20) : colRect.height;
          const maxAvailable = isMobile 
            ? Math.floor(Math.min(availW, availH))
            : Math.floor(Math.min(colRect.width - 56, colRect.height) - 8);
          if (maxAvailable >= 180) {
            pw = maxAvailable;
            ph = maxAvailable;
            if (parent && parent.id === 'arenaCanvasStage') {
              parent.style.width = maxAvailable + 'px';
              parent.style.height = maxAvailable + 'px';
            }
          }
        } else if (parent) {
          const rect = parent.getBoundingClientRect();
          pw = rect.width;
          ph = rect.height;
          if (!pw || pw < 50) pw = parent.clientWidth;
          if (!ph || ph < 50) ph = parent.clientHeight;
        }
      }
      if (!pw || pw < 50) pw = window.innerWidth > 900 ? 760 : Math.max(320, window.innerWidth - 40);
      if (!ph || ph < 50) ph = pw;

      // Enforce square proportions
      const squareSize = Math.round(Math.min(pw, ph));
      pw = squareSize;
      ph = squareSize;
    }

    this.width = Math.round(pw);
    this.height = Math.round(ph);
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = this.width + 'px';
    this.canvas.style.height = this.height + 'px';
    if (this.ctx.resetTransform) {
      this.ctx.resetTransform();
    } else {
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    this.ctx.scale(this.dpr, this.dpr);

    const newLayout = this.getBoardLayout();

    // Proportional coordinate scaling without resetting active game
    if (newLayout && newLayout.gridSize > 0 && this.pieces && this.pieces.length > 0) {
      const scaleRatio = (oldLayout && oldLayout.gridSize > 0) ? (newLayout.gridSize / oldLayout.gridSize) : 1;
      this.pieces.forEach(p => {
        if (!p.hasMoved && p.col !== undefined && p.row !== undefined && (!p.vx || p.vx === 0) && (!p.vy || p.vy === 0)) {
          // Stationary piece: lock exactly to square center
          p.x = newLayout.gridOriginX + p.col * newLayout.sqSize + newLayout.sqSize / 2;
          p.y = newLayout.gridOriginY + p.row * newLayout.sqSize + newLayout.sqSize / 2;
          p.originX = p.x;
          p.originY = p.y;
        } else if (oldLayout && oldLayout.gridSize > 0 && isFinite(oldLayout.gridSize) && isFinite(p.x) && isFinite(p.y)) {
          const relX = (p.x - oldLayout.gridOriginX) / oldLayout.gridSize;
          const relY = (p.y - oldLayout.gridOriginY) / oldLayout.gridSize;
          p.x = newLayout.gridOriginX + relX * newLayout.gridSize;
          p.y = newLayout.gridOriginY + relY * newLayout.gridSize;

          const origRelX = (p.originX - oldLayout.gridOriginX) / oldLayout.gridSize;
          const origRelY = (p.originY - oldLayout.gridOriginY) / oldLayout.gridSize;
          p.originX = newLayout.gridOriginX + origRelX * newLayout.gridSize;
          p.originY = newLayout.gridOriginY + origRelY * newLayout.gridSize;
        } else if (p.col !== undefined && p.row !== undefined) {
          p.x = newLayout.gridOriginX + (p.col + 0.5) * newLayout.sqSize;
          p.y = newLayout.gridOriginY + (p.row + 0.5) * newLayout.sqSize;
          p.originX = p.x;
          p.originY = p.y;
        }

        const radiusMulti = (p.type === 'queen' || p.type === 'king') ? 0.40 : p.type === 'rook' ? 0.37 : p.type === 'knight' ? 0.36 : p.type === 'bishop' ? 0.35 : 0.32;
        p.radius = Math.max(8, Math.round(newLayout.sqSize * radiusMulti));
        if (p.wallHalf !== undefined) p.wallHalf = p.type === 'king' ? Math.round(newLayout.sqSize * 0.47) : 0;
        if (p.wallRadius !== undefined) p.wallRadius = p.type === 'king' ? Math.round(newLayout.sqSize * 0.47) : 0;
      });
      if (this.deployables && this.deployables.length > 0) {
        this.deployables.forEach(d => {
          if (d.col !== undefined && d.row !== undefined) {
            d.x = newLayout.gridOriginX + (d.col + 0.5) * newLayout.sqSize;
            d.y = newLayout.gridOriginY + (d.row + 0.5) * newLayout.sqSize;
          }
          d.half = Math.round(newLayout.sqSize * 0.47);
          d.radius = Math.round(newLayout.sqSize * 0.38);
        });
      }
    }
    this.currentLayout = newLayout;

    if (this.engine3d) {
      this.engine3d.resize(this.width, this.height);
      this.engine3d.syncPieces();
      if (typeof this.engine3d.syncDeployables === 'function') {
        this.engine3d.syncDeployables();
      }
    }
  }

  spawnFloatingReaction(emoji, originX = null, originY = null, sender = null) {
    const stage = document.getElementById('floatingReactionsStage') || this.canvas?.parentElement;
    if (!stage) return;

    if (this.audio) {
      this.audio.playReactionChime();
    }

    const bubble = document.createElement('div');
    bubble.className = 'floating-reaction-bubble';

    const rect = this.canvas ? this.canvas.getBoundingClientRect() : { width: 500, height: 500 };
    const left = originX !== null ? originX : (rect.width * 0.35 + Math.random() * (rect.width * 0.3));
    const top = originY !== null ? originY : (rect.height * 0.65 + Math.random() * (rect.height * 0.15));

    bubble.style.left = `${left}px`;
    bubble.style.top = `${top}px`;

    const emojiSpan = document.createElement('span');
    emojiSpan.textContent = emoji || '⚔️';
    bubble.appendChild(emojiSpan);

    if (sender) {
      const senderSpan = document.createElement('span');
      senderSpan.className = 'reaction-sender';
      senderSpan.textContent = sender;
      bubble.appendChild(senderSpan);
    }

    stage.appendChild(bubble);

    this.addCommentary(`${sender || 'Commander'} signaled reaction: ${emoji}`, 'emote', emoji);

    setTimeout(() => {
      if (bubble.parentElement) bubble.parentElement.removeChild(bubble);
    }, 2200);
  }

  getBoardLayout() {
    const minDim = Math.max(300, Math.min(this.width || 600, this.height || 600));
    const boardSize = minDim;
    const borderSize = 0;
    const originX = ((this.width || minDim) - boardSize) / 2;
    const originY = ((this.height || minDim) - boardSize) / 2;
    const gridOriginX = originX;
    const gridOriginY = originY;
    const gridSize = boardSize;
    const sqSize = gridSize / 8;

    return {
      boardSize,
      originX,
      originY,
      borderSize,
      gridOriginX,
      gridOriginY,
      gridSize,
      sqSize
    };
  }

  getMaterialDiff() {
    const values = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };
    let whiteMat = 0;
    let blackMat = 0;
    this.pieces.forEach(p => {
      if (!p.dead) {
        if (p.team === 'white') whiteMat += (values[p.type] || 0);
        else blackMat += (values[p.type] || 0);
      }
    });
    return whiteMat - blackMat;
  }

  logTelemetry(type, message) {
    if (!this.matchEvents) this.matchEvents = [];
    const milestoneTypes = ['LAUNCH', 'FORTRESS_WALL_HIT', 'FORTRESS_BREACH', 'SUPERNOVA', 'SOVEREIGN_STRIKE', 'SHOCKWAVE', 'ELIMINATION', 'SUDDEN_DEATH', 'SOVEREIGN_AWAKENED', 'VICTORY', 'STALEMATE'];
    if (milestoneTypes.includes(type)) {
      this.matchEvents.push({
        turn: this.turns || 1,
        type: type,
        message: message,
        timeSec: Math.max(0, Math.round((Date.now() - (this.matchStartTime || Date.now())) / 1000))
      });
    }
    if (this.onTelemetry) {
      this.onTelemetry({
        type: type,
        message: message,
        time: new Date().toLocaleTimeString()
      });
    }
  }

  /**
   * Spawns canonical 32 chess pieces on standard 8x8 coordinates
   */
  init32Pieces() {
    this.pieces = [];
    this.capturedPieces = { white: [], black: [] };
    this.deployableInventory = {
      white: { mines: 2, walls: 2 },
      black: { mines: 2, walls: 2 }
    };
    this.deployables = [];
    this.deployMode = null;
    this.deployHoverTile = null;
    this.turnHasMoved = false;
    this.simulationSettling = false;
    this._squareClickState = { col: -1, row: -1, count: 0, timer: null, lastTime: 0 };
    if (this.engine3d && typeof this.engine3d.resetDeployables === 'function') {
      this.engine3d.resetDeployables();
    }
    const layout = this.getBoardLayout();
    this.currentLayout = layout;
    const sqSize = layout.sqSize;

    const backRankOrder = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];
    const glyphs = {
      white: { king: '♔', queen: '♕', rook: '♖', bishop: '♗', knight: '♘', pawn: '♙' },
      black: { king: '♚', queen: '♛', rook: '♜', bishop: '♝', knight: '♞', pawn: '♟' }
    };

    const pieceArchetypes = {
      pawn:   { mass: 1.0, speed: 0.72, bounce: 0.65, hp: 50,  radius: Math.round(sqSize * 0.32) },
      knight: { mass: 1.4, speed: 0.86, bounce: 0.85, hp: 80,  radius: Math.round(sqSize * 0.36) },
      bishop: { mass: 1.1, speed: 0.88, bounce: 0.88, hp: 70,  radius: Math.round(sqSize * 0.35) },
      rook:   { mass: 2.8, speed: 0.65, bounce: 0.48, hp: 110, radius: Math.round(sqSize * 0.37) },
      queen:  { mass: 1.9, speed: 0.94, bounce: 0.75, hp: 130, radius: Math.round(sqSize * 0.40) },
      king:   { mass: 6.0, speed: 0.0,  bounce: 0.38, hp: 600, radius: Math.round(sqSize * 0.40) }
    };

    // Helper to spawn a piece
    const spawnPiece = (team, type, col, row, id) => {
      const arch = pieceArchetypes[type];
      const x = layout.gridOriginX + col * sqSize + sqSize / 2;
      const y = layout.gridOriginY + row * sqSize + sqSize / 2;
      const isKing = type === 'king';

      this.pieces.push({
        id: id,
        team: team,
        type: type,
        col: col,
        row: row,
        hasMoved: false,
        x: x,
        y: y,
        originX: x,
        originY: y,
        vx: 0,
        vy: 0,
        omega: 0,
        spinAngle: 0,
        radius: arch.radius,
        mass: arch.mass,
        bounce: arch.bounce,
        speedMulti: arch.speed,
        glyph: glyphs[team][type],
        hp: arch.hp,
        maxHp: arch.hp,
        dead: false,
        hitFlash: 0,
        immovable: isKing,
        awakened: false,
        // King Fortress Square Wall properties (Fits chess square)
        wallActive: isKing,
        wallHp: isKing ? 280 : 0,
        maxWallHp: isKing ? 280 : 0,
        wallHalf: isKing ? Math.round(sqSize * 0.47) : 0,
        wallRadius: isKing ? Math.round(sqSize * 0.47) : 0,
        wallHitFlash: 0
      });
    };

    // Black Army (Rows 0 and 1)
    backRankOrder.forEach((type, col) => {
      spawnPiece('black', type, col, 0, `black_${type}_${col}`);
    });
    for (let col = 0; col < 8; col++) {
      spawnPiece('black', 'pawn', col, 1, `black_pawn_${col}`);
    }

    // White Army (Rows 7 and 6)
    for (let col = 0; col < 8; col++) {
      spawnPiece('white', 'pawn', col, 6, `white_pawn_${col}`);
    }
    backRankOrder.forEach((type, col) => {
      spawnPiece('white', type, col, 7, `white_${type}_${col}`);
    });

    this.updateHUD();
    if (this.engine3d) {
      this.engine3d.syncPieces();
    }
    this.restoreMatchState();
  }

  saveMatchState() {
    if (this.isGameOver) {
      try { sessionStorage.removeItem('archess_active_arena_match'); } catch(e) {}
      return;
    }
    if (!this.pieces || this.pieces.length === 0) return;
    const hasProgress = this.turns > 0 || this.pieces.some(p => p.hasMoved || p.dead || p.hp < p.maxHp);
    if (!hasProgress) return;

    try {
      const data = {
        turns: this.turns,
        currentTurn: this.currentTurn,
        whiteDamage: this.whiteDamage,
        blackDamage: this.blackDamage,
        capturedPieces: this.capturedPieces,
        deployableInventory: this.deployableInventory,
        deployables: (this.deployables || []).map(d => ({
          id: d.id,
          type: d.type,
          team: d.team,
          col: d.col,
          row: d.row,
          active: d.active
        })),
        pieces: this.pieces.map(p => ({
          id: p.id,
          col: p.col,
          row: p.row,
          hasMoved: p.hasMoved,
          x: p.x,
          y: p.y,
          originX: p.originX,
          originY: p.originY,
          hp: p.hp,
          maxHp: p.maxHp,
          dead: p.dead,
          awakened: p.awakened,
          wallActive: p.wallActive,
          wallHp: p.wallHp
        }))
      };
      sessionStorage.setItem('archess_active_arena_match', JSON.stringify(data));
    } catch(e) {}
  }

  restoreMatchState() {
    try {
      const raw = sessionStorage.getItem('archess_active_arena_match');
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.pieces)) return false;

      this.turns = data.turns || 0;
      this.currentTurn = data.currentTurn || 'white';
      this.whiteDamage = data.whiteDamage || 0;
      this.blackDamage = data.blackDamage || 0;
      if (data.capturedPieces) this.capturedPieces = data.capturedPieces;

      const currentL = this.getBoardLayout();
      data.pieces.forEach(sp => {
        const lp = this.pieces.find(p => p.id === sp.id);
        if (lp) {
          lp.col = sp.col;
          lp.row = sp.row;
          lp.hasMoved = sp.hasMoved;
          if (!sp.hasMoved && sp.col !== undefined && sp.row !== undefined) {
            lp.x = currentL.gridOriginX + sp.col * currentL.sqSize + currentL.sqSize / 2;
            lp.y = currentL.gridOriginY + sp.row * currentL.sqSize + currentL.sqSize / 2;
            lp.originX = lp.x;
            lp.originY = lp.y;
          } else {
            lp.x = sp.x;
            lp.y = sp.y;
            lp.originX = sp.originX;
            lp.originY = sp.originY;
          }
          lp.hp = sp.hp;
          lp.maxHp = sp.maxHp;
          lp.dead = sp.dead;
          lp.awakened = sp.awakened;
          lp.wallActive = sp.wallActive;
          lp.wallHp = sp.wallHp;
        }
      });
      if (data.deployableInventory) {
        this.deployableInventory = data.deployableInventory;
      }
      if (Array.isArray(data.deployables)) {
        const layout = this.getBoardLayout();
        this.deployables = data.deployables.map(d => ({
          ...d,
          x: layout.gridOriginX + (d.col + 0.5) * layout.sqSize,
          y: layout.gridOriginY + (d.row + 0.5) * layout.sqSize,
          half: Math.round(layout.sqSize * 0.47),
          radius: Math.round(layout.sqSize * 0.38)
        }));
      }
      this.updateHUD();
      if (this.engine3d) {
        if (typeof this.engine3d.syncPieces === 'function') this.engine3d.syncPieces();
        if (typeof this.engine3d.syncDeployables === 'function') this.engine3d.syncDeployables();
      }
      return true;
    } catch(e) {
      return false;
    }
  }

  setRenderMode(mode) {
    if (this.renderMode === mode) return;
    const oldLayout = this.currentLayout || this.getBoardLayout();
    this.renderMode = mode;
    const threeContainer = document.getElementById('threeCanvasContainer');
    const archess2DContainer = document.getElementById('archess2DContainer');
    if (mode === '3d' && this.engine3d && threeContainer) {
      threeContainer.style.display = 'block';
      if (archess2DContainer) archess2DContainer.style.display = 'none';
      if (this.canvas) this.canvas.style.display = 'none';
    } else if (mode === '2d') {
      if (threeContainer) threeContainer.style.display = 'none';
      if (archess2DContainer) archess2DContainer.style.display = 'flex';
      if (this.canvas) this.canvas.style.display = 'block';
    } else if (threeContainer) {
      threeContainer.style.display = 'none';
      if (this.canvas) this.canvas.style.display = 'block';
    }
    this.initCanvasSize(oldLayout);
    this.logTelemetry('MODE_CHANGE', `Renderer set to ${mode.toUpperCase()} view.`);
  }

  setBoardTheme(theme) {
    this.boardTheme = theme;
    localStorage.setItem('archess_board_theme', theme);
    if (this.engine3d && typeof this.engine3d.setBoardTheme === 'function') {
      this.engine3d.setBoardTheme(theme);
    }
    if (typeof this.render === 'function') {
      this.render();
    }
    this.logTelemetry('THEME_CHANGE', `Board palette updated to ${theme.toUpperCase()}.`);
  }

  setPieceTheme(theme) {
    this.pieceTheme = theme;
    localStorage.setItem('archess_piece_theme', theme);
    if (this.engine3d && typeof this.engine3d.setPieceTheme === 'function') {
      this.engine3d.setPieceTheme(theme);
    }
    if (typeof this.render === 'function') {
      this.render();
    }
    this.logTelemetry('THEME_CHANGE', `Piece style updated to ${theme.toUpperCase()}.`);
  }

  setAimMode(mode) {
    this.aimMode = (mode === 'slingshot') ? 'slingshot' : 'direct';
    localStorage.setItem('archess_aim_mode', this.aimMode);
    this.logTelemetry('AIM_MODE_CHANGE', `Aim control mode set to: ${this.aimMode.toUpperCase()}`);
    if (typeof this.updateHUD === 'function') this.updateHUD();
  }

  getAimVector(selectedPiece = null) {
    const piece = selectedPiece || this.selectedPiece;
    if (!this.dragScreenAnchor || !this.dragScreenCurrent) {
      return { pullX: 0, pullY: 0, dist: 0, angle: 0 };
    }
    // Pull back away from target, release launches opposite (pure slingshot across all 360 degrees for all pieces)
    let pullX = this.dragScreenAnchor.x - this.dragScreenCurrent.x;
    let pullY = this.dragScreenAnchor.y - this.dragScreenCurrent.y;
    if (this.renderMode === '3d' && this.engine3d && this.engine3d.activePreset === 'flipped') {
      pullX = -pullX;
      pullY = -pullY;
    }
    const dist = Math.hypot(pullX, pullY);
    const angle = Math.atan2(pullY, pullX);
    return { pullX, pullY, dist, angle };
  }

  setGameMode(mode) {
    this.gameMode = mode;
    this.logTelemetry('MODE_CHANGE', `Match Mode set to: ${mode === 'bot' ? 'SOLO VS BOT AI' : (mode === 'ai-vs-ai' ? 'AUTONOMOUS AI VS AI SPECTATOR' : 'LOCAL PASS & PLAY')}`);
    if (mode === 'ai-vs-ai') {
      this.pausedAiVsAi = false;
      if (this.isGameOver) {
        this.resetGame();
      } else {
        setTimeout(() => this.triggerBotTurn(), 600);
      }
    } else if (!this.isGameOver) {
      if (this.currentTurn === 'black' && this.gameMode === 'bot') {
        this.triggerBotTurn();
      }
    }
  }

  setBotDifficulty(level) {
    const levelMap = {
      1: { name: 'novice', key: 'cadet', num: 1, title: 'Novice (Cadet)', elo: 800 },
      2: { name: 'apprentice', key: 'apprentice', num: 2, title: 'Apprentice', elo: 1200 },
      3: { name: 'commander', key: 'commander', num: 3, title: 'Commander', elo: 1600 },
      4: { name: 'master', key: 'master', num: 4, title: 'Master', elo: 2000 },
      5: { name: 'sovereign', key: 'grandmaster', num: 5, title: 'Sovereign (Grandmaster)', elo: 2400 }
    };
    const stringMap = {
      'cadet': 1,
      'novice': 1,
      'apprentice': 2,
      'commander': 3,
      'master': 4,
      'grandmaster': 5,
      'sovereign': 5
    };

    let numericLevel = 3;
    if (typeof level === 'number') {
      numericLevel = Math.max(1, Math.min(5, Math.round(level)));
    } else if (typeof level === 'string') {
      const parsed = parseInt(level, 10);
      if (!isNaN(parsed) && parsed >= 1 && parsed <= 5) {
        numericLevel = parsed;
      } else if (stringMap[level.toLowerCase()]) {
        numericLevel = stringMap[level.toLowerCase()];
      }
    }

    const profile = levelMap[numericLevel] || levelMap[3];
    this.botDifficultyLevel = numericLevel;
    this.botDifficulty = profile.key;
    this.botDifficultyProfile = profile;
    localStorage.setItem('archess_bot_difficulty_level', numericLevel.toString());
    localStorage.setItem('archess_bot_difficulty', profile.key);
    this.logTelemetry('AI_TIER_CHANGE', `Bot Tactical AI set to: L${numericLevel} ${profile.title.toUpperCase()} (~${profile.elo} ELO)`);
  }

  toggleAiVsAiPause() {
    this.pausedAiVsAi = !this.pausedAiVsAi;
    this.logTelemetry('AI_SPECTATOR', `AI vs AI Watch Mode: ${this.pausedAiVsAi ? 'PAUSED' : 'RESUMED'}`);
    this.updateHUD();
    if (!this.pausedAiVsAi && !this.isGameOver && this.gameMode === 'ai-vs-ai') {
      this.triggerBotTurn();
    }
    return this.pausedAiVsAi;
  }

  stepAiVsAi() {
    if (this.gameMode !== 'ai-vs-ai' || this.isGameOver) return;
    this.logTelemetry('AI_SPECTATOR', `AI vs AI Watch Mode: STEPPING single turn for ${this.currentTurn.toUpperCase()}`);
    this.triggerBotTurn(true);
  }

  /* -------------------------------------------------------------
     Real-Time Multiplayer Engine Methods (v3.0.0)
  ------------------------------------------------------------- */
  setMultiplayerState(active, role) {
    this.multiplayerMode = Boolean(active);
    this.playerRole = role || null;
    this.logTelemetry('MP_STATE', `Multiplayer mode: ${active ? 'ACTIVE' : 'INACTIVE'} (Role: ${role || 'SOLO'})`);
  }

  setOpponentAim(aimData) {
    this.opponentAim = aimData;
  }

  clearOpponentAim() {
    this.opponentAim = null;
  }

  executeRemoteLaunch(pieceId, vx, vy, dist) {
    const piece = this.pieces.find(p => p.id === pieceId && !p.dead);
    if (!piece) return;
    this.launchPiece(piece, vx, vy, dist || 60);
    this.clearOpponentAim();
  }

  triggerBotTurn(force = false) {
    if (this.isGameOver || this.botThinking) return;
    if (!force) {
      if (this.gameMode === 'bot' && this.currentTurn !== 'black') return;
      if (this.gameMode !== 'bot' && this.gameMode !== 'ai-vs-ai') return;
      if (this.gameMode === 'ai-vs-ai' && this.pausedAiVsAi) return;
    }

    this.botThinking = true;
    const diffLevel = this.botDifficultyLevel || 3;
    const diffKey = this.botDifficulty || 'commander';
    const activeTeam = this.currentTurn;
    this.logTelemetry('BOT_THINKING', `ArChess AI [L${diffLevel} • ${diffKey.toUpperCase()}] calculating tactical trajectory for ${activeTeam.toUpperCase()}...`);

    let delay = 650;
    if (this.gameMode === 'ai-vs-ai') {
      delay = 700;
    } else {
      delay = diffLevel === 5 ? 450 : (diffLevel <= 2 ? 850 : 650);
    }

    clearTimeout(this.botTimeout);
    this.botTimeout = setTimeout(() => {
      this.executeBotTurn();
    }, delay);
  }

  executeBotTurn() {
    this.botThinking = false;
    if (this.isGameOver) return;
    if (this.gameMode === 'bot' && this.currentTurn !== 'black') return;
    if (this.gameMode !== 'bot' && this.gameMode !== 'ai-vs-ai') return;

    const activeTeam = this.currentTurn;
    const enemyTeam = activeTeam === 'white' ? 'black' : 'white';

    let friendlyPieces = this.pieces.filter(p => !p.dead && p.team === activeTeam && (p.type !== 'king' || p.awakened));
    let enemyPieces = this.pieces.filter(p => !p.dead && p.team === enemyTeam);

    if (friendlyPieces.length === 0) {
      this.checkSovereignAwakening();
      friendlyPieces = this.pieces.filter(p => !p.dead && p.team === activeTeam && (p.type !== 'king' || p.awakened));
      if (friendlyPieces.length === 0) {
        const enemyMobile = this.pieces.filter(p => !p.dead && p.team === enemyTeam && (p.type !== 'king' || p.awakened)).length;
        if (enemyMobile > 0 && !this.isGameOver) {
          this.currentTurn = enemyTeam;
          this.updateHUD();
          if (this.gameMode === 'ai-vs-ai' && !this.pausedAiVsAi) {
            setTimeout(() => this.triggerBotTurn(), 600);
          }
        }
        return;
      }
    }

    if (friendlyPieces.length === 0 || enemyPieces.length === 0) return;

    // Tactical AI: Smart Mine or Wall Deployment (Evaluates placing defensive wall or transit mine)
    if (this.deployableInventory && this.deployableInventory[activeTeam]) {
      const inv = this.deployableInventory[activeTeam];
      if ((inv.mines > 0 || inv.walls > 0) && Math.random() < 0.24) {
        const didDeploy = this.botAttemptTacticalDeployment(activeTeam);
        if (didDeploy) return;
      }
    }

    const diffLevel = this.botDifficultyLevel || 3;
    const targetWeights = { king: 240, queen: 120, rook: 75, bishop: 65, knight: 60, pawn: 28 };
    const layout = this.getBoardLayout();
    const wallMinX = layout.gridOriginX;
    const wallMaxX = layout.gridOriginX + layout.gridSize;

    let shooter = null;
    let target = null;
    let aimAngle = 0;
    let desiredPower = 0.75;
    let trajectoryMode = 'DIRECT';

    if (diffLevel === 1) {
      // Level 1: Novice (Cadet) - casual random targeting with wide jitter
      shooter = friendlyPieces[Math.floor(Math.random() * friendlyPieces.length)];
      target = enemyPieces[Math.floor(Math.random() * enemyPieces.length)];
      const dx = target.x - shooter.x;
      const dy = target.y - shooter.y;
      aimAngle = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.38;
      desiredPower = 0.40 + Math.random() * 0.30;
      trajectoryMode = 'NOVICE_DIRECT';
    } else if (diffLevel === 2) {
      // Level 2: Apprentice - proximity targeting with moderate jitter
      const sortedByProximity = [...friendlyPieces].sort((a, b) => {
        const minDA = Math.min(...enemyPieces.map(e => Math.hypot(e.x - a.x, e.y - a.y)));
        const minDB = Math.min(...enemyPieces.map(e => Math.hypot(e.x - b.x, e.y - b.y)));
        return minDA - minDB;
      });
      shooter = sortedByProximity[Math.floor(Math.random() * Math.min(3, sortedByProximity.length))] || friendlyPieces[0];
      const sortedTargets = [...enemyPieces].sort((a, b) => Math.hypot(a.x - shooter.x, a.y - shooter.y) - Math.hypot(b.x - shooter.x, b.y - shooter.y));
      target = sortedTargets[Math.floor(Math.random() * Math.min(2, sortedTargets.length))] || enemyPieces[0];
      const dx = target.x - shooter.x;
      const dy = target.y - shooter.y;
      const dist = Math.hypot(dx, dy);
      aimAngle = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.18;
      desiredPower = Math.min(0.88, Math.max(0.48, (dist / (this.width * 0.65)) * 0.95));
      trajectoryMode = 'APPRENTICE_DIRECT';
    } else if (diffLevel === 3) {
      // Level 3: Commander - tactical score-weighted targeting (Queen/King prioritized)
      const offensiveShooters = friendlyPieces.filter(p => ['queen', 'knight', 'bishop', 'rook', 'king'].includes(p.type));
      const candidateShooters = offensiveShooters.length > 0 ? offensiveShooters : friendlyPieces;

      let candidatePairs = [];
      candidateShooters.forEach(s => {
        enemyPieces.forEach(t => {
          const dx = t.x - s.x;
          const dy = t.y - s.y;
          const d = Math.hypot(dx, dy);
          const score = (targetWeights[t.type] || 28) / (d + 60);
          candidatePairs.push({ shooter: s, target: t, d, score, dx, dy });
        });
      });

      candidatePairs.sort((a, b) => b.score - a.score);
      const chosen = candidatePairs[0] || { shooter: friendlyPieces[0], target: enemyPieces[0], dx: 0, dy: 1, d: 100 };
      shooter = chosen.shooter;
      target = chosen.target;
      aimAngle = Math.atan2(chosen.dy, chosen.dx) + (Math.random() - 0.5) * 0.05;
      desiredPower = Math.min(0.96, Math.max(0.52, chosen.d / (this.width * 0.7)));
      trajectoryMode = 'COMMANDER_DIRECT';
    } else if (diffLevel === 4) {
      // Level 4: Master - Raycast Line-Of-Sight obstacle check + 1-cushion bank-shot fallback + Knight Leap awareness
      let candidateMoves = [];
      friendlyPieces.forEach(s => {
        enemyPieces.forEach(t => {
          const directDx = t.x - s.x;
          const directDy = t.y - s.y;
          const directDist = Math.hypot(directDx, directDy);

          // Pawn Forward Cone constraint
          if (s.type === 'pawn' && !s.promoted) {
            const isForward = activeTeam === 'black' ? (directDy > 0) : (directDy < 0);
            if (!isForward) return;
            const dirAngle = Math.atan2(directDy, directDx);
            const minA = activeTeam === 'black' ? (Math.PI / 6) : (-5 * Math.PI / 6);
            const maxA = activeTeam === 'black' ? (5 * Math.PI / 6) : (-Math.PI / 6);
            if (dirAngle < minA || dirAngle > maxA) return;
          }

          let blockerCount = 0;
          for (let p of this.pieces) {
            if (p === s || p === t || p.dead) continue;
            const vX = directDx / directDist;
            const vY = directDy / directDist;
            const proj = (p.x - s.x) * vX + (p.y - s.y) * vY;
            if (proj > s.radius && proj < directDist - t.radius) {
              const perpDist = Math.abs((p.x - s.x) * -vY + (p.y - s.y) * vX);
              if (perpDist < (s.radius + p.radius) * 0.95) {
                blockerCount++;
              }
            }
          }

          const isKnightLeap = s.type === 'knight';
          const isDirectBlocked = isKnightLeap ? (blockerCount > 1) : (blockerCount > 0);

          // Landing safety evaluation: avoid suiciding fragile pieces into guarded enemy crosshairs
          let safetyScore = 0;
          if (s.hp < 45 && t.type !== 'king') {
            const isDefendedByHeavy = enemyPieces.some(e => 
              e !== t && (e.type === 'queen' || e.type === 'rook') &&
              Math.hypot(e.x - t.x, e.y - t.y) < layout.sqSize * 2.2
            );
            if (isDefendedByHeavy) safetyScore -= 45;
          }
          if (isKnightLeap && blockerCount === 1) safetyScore += 30;

          const baseScore = (targetWeights[t.type] || 30) * 1.5 - directDist * 0.10 + safetyScore;

          if (!isDirectBlocked) {
            candidateMoves.push({
              shooter: s,
              target: t,
              angle: Math.atan2(directDy, directDx) + (Math.random() - 0.5) * 0.018,
              power: Math.min(1.0, Math.max(0.68, (directDist / (this.width * 0.6)) * 1.05)),
              score: baseScore + 60,
              mode: isKnightLeap && blockerCount === 1 ? 'MASTER_KNIGHT_VAULT' : 'MASTER_DIRECT'
            });
          } else {
            // Cushion bank off left wall
            const mirrorLeftX = 2 * wallMinX - t.x;
            const bankAngleLeft = Math.atan2(t.y - s.y, mirrorLeftX - s.x);
            if ((wallMinX - s.x) / Math.cos(bankAngleLeft) > 0) {
              candidateMoves.push({
                shooter: s,
                target: t,
                angle: bankAngleLeft,
                power: 0.92,
                score: baseScore + 30,
                mode: 'MASTER_BANK_LEFT'
              });
            }
            // Cushion bank off right wall
            const mirrorRightX = 2 * wallMaxX - t.x;
            const bankAngleRight = Math.atan2(t.y - s.y, mirrorRightX - s.x);
            if ((wallMaxX - s.x) / Math.cos(bankAngleRight) > 0) {
              candidateMoves.push({
                shooter: s,
                target: t,
                angle: bankAngleRight,
                power: 0.92,
                score: baseScore + 30,
                mode: 'MASTER_BANK_RIGHT'
              });
            }
          }
        });
      });

      candidateMoves.sort((a, b) => b.score - a.score);
      const best = candidateMoves[0] || {
        shooter: friendlyPieces[0],
        target: enemyPieces[0],
        angle: Math.atan2(enemyPieces[0].y - friendlyPieces[0].y, enemyPieces[0].x - friendlyPieces[0].x),
        power: 0.85,
        mode: 'MASTER_DIRECT'
      };
      shooter = best.shooter;
      target = best.target;
      aimAngle = best.angle;
      desiredPower = best.power;
      trajectoryMode = best.mode;
    } else {
      // Level 5: Sovereign (Grandmaster) - Deep Multi-Angle LOS Evaluator & Lethal Bank-Shots with Knight Leap & Safety
      let candidateMoves = [];
      friendlyPieces.forEach(s => {
        enemyPieces.forEach(t => {
          const directDx = t.x - s.x;
          const directDy = t.y - s.y;
          const directDist = Math.hypot(directDx, directDy);

          // Pawn Forward Cone constraint
          if (s.type === 'pawn' && !s.promoted) {
            const isForward = activeTeam === 'black' ? (directDy > 0) : (directDy < 0);
            if (!isForward) return;
            const dirAngle = Math.atan2(directDy, directDx);
            const minA = activeTeam === 'black' ? (Math.PI / 6) : (-5 * Math.PI / 6);
            const maxA = activeTeam === 'black' ? (5 * Math.PI / 6) : (-Math.PI / 6);
            if (dirAngle < minA || dirAngle > maxA) return;
          }

          let blockerCount = 0;
          for (let p of this.pieces) {
            if (p === s || p === t || p.dead) continue;
            const vX = directDx / directDist;
            const vY = directDy / directDist;
            const proj = (p.x - s.x) * vX + (p.y - s.y) * vY;
            if (proj > s.radius && proj < directDist - t.radius) {
              const perpDist = Math.abs((p.x - s.x) * -vY + (p.y - s.y) * vX);
              if (perpDist < (s.radius + p.radius) * 0.96) {
                blockerCount++;
              }
            }
          }

          const isKnightLeap = s.type === 'knight';
          const isDirectBlocked = isKnightLeap ? (blockerCount > 1) : (blockerCount > 0);

          // Landing safety evaluation
          let safetyScore = 0;
          if (s.hp < 45 && t.type !== 'king') {
            const isDefendedByHeavy = enemyPieces.some(e => 
              e !== t && (e.type === 'queen' || e.type === 'rook') &&
              Math.hypot(e.x - t.x, e.y - t.y) < layout.sqSize * 2.2
            );
            if (isDefendedByHeavy) safetyScore -= 50;
          }
          if (isKnightLeap && blockerCount === 1) safetyScore += 35;

          const pieceVal = targetWeights[t.type] || 30;
          const isLethal = t.hp <= (s.mass || 1.2) * 50;
          const baseScore = pieceVal * 2.0 + (isLethal ? 100 : 0) - directDist * 0.08 + safetyScore;

          if (!isDirectBlocked) {
            candidateMoves.push({
              shooter: s,
              target: t,
              angle: Math.atan2(directDy, directDx),
              power: Math.min(1.0, Math.max(0.72, (directDist / (this.width * 0.58)) * 1.12)),
              score: baseScore + 100,
              mode: isKnightLeap && blockerCount === 1 ? 'SOVEREIGN_KNIGHT_VAULT' : 'SOVEREIGN_DIRECT'
            });
          } else {
            const mirrorLeftX = 2 * wallMinX - t.x;
            const bankAngleLeft = Math.atan2(t.y - s.y, mirrorLeftX - s.x);
            if ((wallMinX - s.x) / Math.cos(bankAngleLeft) > 0) {
              candidateMoves.push({
                shooter: s,
                target: t,
                angle: bankAngleLeft,
                power: 0.95,
                score: baseScore + 45 - (blockerCount * 10),
                mode: 'SOVEREIGN_BANK_LEFT'
              });
            }

            const mirrorRightX = 2 * wallMaxX - t.x;
            const bankAngleRight = Math.atan2(t.y - s.y, mirrorRightX - s.x);
            if ((wallMaxX - s.x) / Math.cos(bankAngleRight) > 0) {
              candidateMoves.push({
                shooter: s,
                target: t,
                angle: bankAngleRight,
                power: 0.95,
                score: baseScore + 45 - (blockerCount * 10),
                mode: 'SOVEREIGN_BANK_RIGHT'
              });
            }
          }
        });
      });

      candidateMoves.sort((a, b) => b.score - a.score);
      const best = candidateMoves[0] || {
        shooter: friendlyPieces[0],
        target: enemyPieces[0],
        angle: Math.atan2(enemyPieces[0].y - friendlyPieces[0].y, enemyPieces[0].x - friendlyPieces[0].x),
        power: 0.90,
        mode: 'SOVEREIGN_DIRECT'
      };
      shooter = best.shooter;
      target = best.target;
      aimAngle = best.angle;
      desiredPower = best.power;
      trajectoryMode = best.mode;
    }

    // Ensure final bot aim strictly obeys piece corridor constraints
    const clampedBotAim = this.clampLaunchVector(shooter, Math.cos(aimAngle), Math.sin(aimAngle));
    aimAngle = clampedBotAim.angle;

    this.logTelemetry('BOT_AIM', `[AI Tier: L${diffLevel} • ${this.botDifficulty.toUpperCase()}] ${activeTeam.toUpperCase()} ${shooter.type.toUpperCase()} -> ${target.type.toUpperCase()} (${trajectoryMode}, ${Math.round(desiredPower * 100)}% power)`);

    const pullDist = desiredPower * this.maxPullDistance;
    const pullX = Math.cos(aimAngle) * pullDist;
    const pullY = Math.sin(aimAngle) * pullDist;

    this.selectedPiece = shooter;
    this.keyboardAiming = true;
    this.keyboardAimAngle = aimAngle;
    this.keyboardAimPower = desiredPower;

    clearTimeout(this.botAimTimeout);
    this.botAimTimeout = setTimeout(() => {
      if (this.currentTurn === activeTeam && !this.isGameOver) {
        this.launchPiece(shooter, pullX, pullY, pullDist);
      }
      this.keyboardAiming = false;
      this.selectedPiece = null;
    }, 450);
  }

  /* -------------------------------------------------------------
     Tactical Deployables System: Landmines & Indestructible Walls
  ------------------------------------------------------------- */

  /**
   * AI tactical decision making for deploying walls or mines
   */
  botAttemptTacticalDeployment(activeTeam) {
    // STRICT RULE: No wall or mine can be placed before 10 moves, even AI opponent cannot place
    if (this.turns < 10) return false;

    const inv = this.deployableInventory ? this.deployableInventory[activeTeam] : null;
    if (!inv || (inv.walls <= 0 && inv.mines <= 0)) return false;

    const friendlyKing = this.pieces.find(p => !p.dead && p.team === activeTeam && p.type === 'king');

    // 1. Defensively place Indestructible Wall in front of King or near breached citadel
    if (inv.walls > 0 && friendlyKing) {
      const candidates = [];
      const dir = activeTeam === 'black' ? 1 : -1;
      for (let dc = -1; dc <= 1; dc++) {
        for (let dr = 1; dr <= 2; dr++) {
          const c = friendlyKing.col + dc;
          const r = friendlyKing.row + dr * dir;
          if (this.canDeployAt(c, r, 'wall')) {
            candidates.push({ col: c, row: r });
          }
        }
      }
      if (candidates.length > 0 && Math.random() < 0.65) {
        const choice = candidates[Math.floor(Math.random() * candidates.length)];
        return this.deployTacticalItem(activeTeam, 'wall', choice.col, choice.row);
      }
    }

    // 2. Aggressively / defensively plant Landmine in central lanes (files c..f, ranks 2..5)
    // Landmines unlock only after 10 moves!
    if (inv.mines > 0 && this.turns >= 10) {
      const centerCandidates = [];
      const centerCols = [2, 3, 4, 5];
      const centerRows = activeTeam === 'black' ? [2, 3, 4] : [3, 4, 5];
      centerCols.forEach(c => {
        centerRows.forEach(r => {
          if (this.canDeployAt(c, r, 'mine')) {
            centerCandidates.push({ col: c, row: r });
          }
        });
      });
      if (centerCandidates.length > 0) {
        const choice = centerCandidates[Math.floor(Math.random() * centerCandidates.length)];
        return this.deployTacticalItem(activeTeam, 'mine', choice.col, choice.row);
      }
    }

    return false;
  }

  /**
   * Sets deploy mode for player ('mine', 'wall', or null to cancel)
   */
  setDeployMode(mode) {
    if (this.isGameOver) return;
    if (this.turnHasMoved || this.simulationSettling) return;
    const anyMoving = (this.pieces || []).some(p => !p.dead && (Math.hypot(p.vx, p.vy) > 0.15 || p.inMotion));
    if (anyMoving) return;
    if (this.gameMode === 'bot' && this.currentTurn === 'black') return;
    if (this.gameMode === 'ai-vs-ai') return;

    if (mode && this.turns < 10) {
      const movesLeft = 10 - this.turns;
      const itemName = mode === 'mine' ? 'Landmines' : 'Tactical Walls';
      if (window.ArchessToast) {
        window.ArchessToast.show(
          `Tactical deployment locked! Available after 10 moves (${movesLeft} move${movesLeft > 1 ? 's' : ''} remaining).`,
          'warning',
          2200,
          'TACTICAL LOCK'
        );
      }
      return;
    }

    if (mode) {
      const curInv = this.deployableInventory ? this.deployableInventory[this.currentTurn] : null;
      if (!curInv || (mode === 'mine' && curInv.mines <= 0) || (mode === 'wall' && curInv.walls <= 0)) {
        if (window.ArchessToast) window.ArchessToast.show(`No ${mode}s remaining this match!`, 'warning', 2000, 'INVENTORY');
        return;
      }
    }

    this.deployMode = mode;
    this.deployHoverTile = null;
    this.selectedPiece = null;
    this.isDragging = false;
    this.updateHUD();

    if (mode && window.ArchessToast) {
      window.ArchessToast.show(
        mode === 'mine' ? '💣 Landmine Armed — Click any open square to plant (Blasts off on placement, Max 2/Game)' : '🧱 Wall Ready — Click any open square to erect (Consumes 1 Move, Max 2/Game)',
        'info',
        2500,
        'DEPLOY'
      );
    }
  }

  toggleDeployMode(mode) {
    if (this.deployMode === mode) {
      this.setDeployMode(null);
    } else {
      this.setDeployMode(mode);
    }
  }

  cancelDeployMode() {
    this.setDeployMode(null);
  }

  /**
   * Validates if a square is open and eligible for tactical deployment
   */
  canDeployAt(col, row, type = 'wall') {
    // STRICT RULE: No wall or mine can be placed before 10 moves by anyone
    if (this.turns < 10) return false;
    if (col < 0 || col > 7 || row < 0 || row > 7) return false;
    const layout = this.getBoardLayout();
    const sqSize = layout.sqSize;
    const tileCenterX = layout.gridOriginX + (col + 0.5) * sqSize;
    const tileCenterY = layout.gridOriginY + (row + 0.5) * sqSize;

    // For mine: can be placed anywhere except if there is already an active mine on that square
    if (type === 'mine') {
      const alreadyHasMine = (this.deployables || []).some(d => d.active && d.type === 'mine' && d.col === col && d.row === row);
      return !alreadyHasMine;
    }

    // 1. Cannot deploy wall on a square occupied by any living piece
    const occupiedByPiece = this.pieces.some(p => {
      if (p.dead) return false;
      const pieceCol = Math.floor((p.x - layout.gridOriginX) / sqSize);
      const pieceRow = Math.floor((p.y - layout.gridOriginY) / sqSize);
      return (pieceCol === col && pieceRow === row) ||
        (Math.abs(p.x - tileCenterX) < sqSize * 0.44 && Math.abs(p.y - tileCenterY) < sqSize * 0.44);
    });
    if (occupiedByPiece) return false;

    // 2. Cannot deploy wall on an already active wall or mine on the same square
    const occupiedByDeployable = (this.deployables || []).some(d => {
      return d.active && d.col === col && d.row === row;
    });
    if (occupiedByDeployable) return false;

    // 3. For walls, cannot block King fortress square
    const isKingFortressSquare = this.pieces.some(p => {
      if (p.dead || p.type !== 'king' || !p.wallActive || p.wallHp <= 0) return false;
      const kCol = Math.floor((p.x - layout.gridOriginX) / sqSize);
      const kRow = Math.floor((p.y - layout.gridOriginY) / sqSize);
      return (kCol === col && kRow === row);
    });
    if (isKingFortressSquare) return false;

    return true;
  }

  /**
   * Places a mine or wall, consuming 1 move and switching turn (Max 2 per game)
   * Mines blast off immediately after placing, inflicting damage to nearby opponent pieces (not permanent)
   * Walls permanently block opponent pieces, but not self pieces
   */
  deployTacticalItem(team, type, col, row, options = {}) {
    if (this.isGameOver) return false;
    if (team !== this.currentTurn) return false;
    if (this.turnHasMoved || this.simulationSettling) return false;
    const anyMoving = (this.pieces || []).some(p => !p.dead && (Math.hypot(p.vx, p.vy) > 0.15 || p.inMotion));
    if (anyMoving) return false;

    if (this.turns < 10) {
      const movesLeft = 10 - this.turns;
      const itemName = type === 'mine' ? 'Landmines' : 'Tactical Walls';
      if (window.ArchessToast) {
        window.ArchessToast.show(`${itemName} locked! Available after 10 moves (${movesLeft} move${movesLeft > 1 ? 's' : ''} left).`, 'warning', 2000, 'TACTICAL LOCK');
      }
      return false;
    }

    const inv = this.deployableInventory ? this.deployableInventory[team] : null;
    if (!inv) return false;
    const key = type === 'mine' ? 'mines' : 'walls';
    if (inv[key] <= 0) {
      if (window.ArchessToast) {
        window.ArchessToast.show(`Maximum 2 ${key} reached for ${team.toUpperCase()}!`, 'warning', 1800, 'DEPLOY');
      }
      return false;
    }

    if (!this.canDeployAt(col, row, type)) {
      if (window.ArchessToast) {
        window.ArchessToast.show('Square occupied or invalid for deployment', 'warning', 1800, 'DEPLOY');
      }
      return false;
    }

    // Decrement inventory (Max 2 per game strictly enforced)
    inv[key]--;

    const layout = this.getBoardLayout();
    const sqSize = layout.sqSize;
    const x = layout.gridOriginX + (col + 0.5) * sqSize;
    const y = layout.gridOriginY + (row + 0.5) * sqSize;

    const dep = {
      id: `${type}_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      type: type,
      team: team,
      col: col,
      row: row,
      x: x,
      y: y,
      half: Math.round(sqSize * 0.47),
      radius: Math.round(sqSize * 0.38),
      active: true,
      detonated: false,
      turnPlaced: this.turns
    };
    if (!this.deployables) this.deployables = [];
    this.deployables.push(dep);

    const coordStr = `${String.fromCharCode(97 + col)}${8 - row}`;

    // Audio & Particles
    if (type === 'wall') {
      this.audio.playImpact(1.6);
      this.spawnImpactParticles(x, y, 24, false, ['#38bdf8', '#818cf8', '#00f3ff', '#ffffff']);
      this.spawnShockwave(x, y, '#38bdf8', 60, 4);
      this.screenShake = 6;
      this.addDamageNumber(x, y - sqSize * 0.3, 0, false, '#38bdf8', 'WALL ERECTED');
      this.logTelemetry('TACTICAL_DEPLOY', `${team.toUpperCase()} placed an Indestructible Wall at ${coordStr}! [Move consumed | ${inv.walls} remaining]`);
      this.addCommentary(`Reinforcement deployed! ${team.toUpperCase()} placed a Fortified Wall at ${coordStr} (blocks opponents, passes allies)!`, 'tactical', '🧱');
    } else {
      this.audio.playBounce();
      this.spawnImpactParticles(x, y, 18, false, ['#f59e0b', '#ef4444', '#ffd700']);
      this.spawnShockwave(x, y, '#f59e0b', 45, 3);
      this.screenShake = 4;
      this.logTelemetry('TACTICAL_DEPLOY', `${team.toUpperCase()} deployed an Explosive Mine at ${coordStr}! [Blasting off immediately | ${inv.mines} remaining]`);
    }

    if (this.engine3d && typeof this.engine3d.syncDeployables === 'function') {
      this.engine3d.syncDeployables();
    }

    // Reset deploy mode if active
    this.deployMode = null;
    this.deployHoverTile = null;

    // Mines blast off immediately after placing!
    if (type === 'mine') {
      this.detonateMine(dep);
    }

    const anyInMotionAfter = (this.pieces || []).some(p => !p.dead && (Math.hypot(p.vx, p.vy) > 0.15 || p.inMotion));

    if (anyInMotionAfter) {
      this.turnHasMoved = true;
      this.simulationSettling = true;
    } else {
      this.turnHasMoved = false;
      this.simulationSettling = false;
      this.turns++;
      this.currentTurn = this.currentTurn === 'white' ? 'black' : 'white';
      this.turnStartTime = performance.now();
      this.updateHUD();
      this.saveMatchState();

      if (!this.isGameOver) {
        if (this.currentTurn === 'black' && this.gameMode === 'bot') {
          setTimeout(() => this.triggerBotTurn(), 600);
        } else if (this.gameMode === 'ai-vs-ai') {
          if (!this.pausedAiVsAi) {
            setTimeout(() => this.triggerBotTurn(), 600);
          }
        }
      }
    }

    return true;
  }

  /**
   * Detonates a landmine: blasts off immediately, deals AoE damage to nearby opponent pieces.
   * Mines are single-use and NOT permanent: they blast off, damage nearby opponents, and disappear.
   * King and King Fortress Wall are 100% immune.
   */
  detonateMine(mine, triggerPiece = null) {
    // Mine blasts off and is NOT permanent - it detonates and is consumed
    mine.active = false;
    mine.detonated = true;

    const layout = this.getBoardLayout();
    const blastRadius = layout.sqSize * 1.45;

    // Audio & Screen FX
    this.audio.playShatter();
    this.audio.playImpact(2.0);
    this.screenShake = 15;
    this.spawnImpactParticles(mine.x, mine.y, 50, true, ['#ff4500', '#ff8c00', '#ffd700', '#ffffff', '#ff0055']);
    this.spawnShockwave(mine.x, mine.y, '#ff4500', 85, 6);
    this.spawnShockwave(mine.x, mine.y, '#ffd700', 50, 4);

    const tileCoord = `${String.fromCharCode(97 + mine.col)}${8 - mine.row}`;
    const triggerText = triggerPiece ? `${triggerPiece.team.toUpperCase()} ${triggerPiece.type.toUpperCase()}` : 'tactical placement';
    this.logTelemetry('MINE_DETONATION', `💥 LANDMINE BLAST-OFF at ${tileCoord}! Triggered by ${triggerText}. AoE Blast Radius: ${Math.round(blastRadius)}px.`);
    this.addCommentary(`💥 BLAST OFF! Tactical Mine at ${tileCoord} detonated! Shockwave hits nearby opponent pieces!`, 'blast', '💣');

    // Notify 3D engine to render fireball explosion and shockwave ring
    if (this.engine3d && typeof this.engine3d.onMineDetonated === 'function') {
      this.engine3d.onMineDetonated(mine);
    }
    if (this.engine3d && typeof this.engine3d.syncDeployables === 'function') {
      this.engine3d.syncDeployables();
    }

    // AoE Damage & Knockback to nearby OPPONENT pieces within blastRadius (friendly units immune!)
    let opponentHitCount = 0;
    this.pieces.forEach((p) => {
      if (p.dead) return;
      // King is completely immune to mine blast
      if (p.type === 'king') return;
      // User requirement: mines inflict damage strictly to opponent pieces!
      if (p.team === mine.team) return;

      const pdx = p.x - mine.x;
      const pdy = p.y - mine.y;
      const dist = Math.hypot(pdx, pdy);

      if (dist <= blastRadius) {
        opponentHitCount++;
        const falloff = 1 - (dist / blastRadius) * 0.45;
        const damage = Math.round(55 * Math.max(0.38, falloff));

        p.hp = Math.max(0, p.hp - damage);
        p.hitFlash = 1.0;
        this.addDamageNumber(p.x, p.y - p.radius, damage, false, '#ff4500', `BLAST -${damage}`);

        // Radial knockback impulse away from the blast center (mass-scaled & speed-capped)
        if (!p.immovable) {
          const angle = dist > 0.001 ? Math.atan2(pdy, pdx) : Math.random() * Math.PI * 2;
          const pushForce = Math.max(1.8, ((1 - dist / blastRadius) * 10.0) / Math.sqrt(Math.max(0.5, p.mass || 1.0)));
          p.vx += Math.cos(angle) * pushForce;
          p.vy += Math.sin(angle) * pushForce;
          const pSpd = Math.hypot(p.vx, p.vy);
          if (pSpd > PHYSICS_CONFIG.MAX_SPEED) {
            p.vx = (p.vx / pSpd) * PHYSICS_CONFIG.MAX_SPEED;
            p.vy = (p.vy / pSpd) * PHYSICS_CONFIG.MAX_SPEED;
          }
          p.inMotion = true;
          this.simulationSettling = true;
        }

        if (p.hp <= 0 && !p.dead) {
          p.dead = true;
          p.hp = 0;
          p.vx = 0;
          p.vy = 0;
          p.inMotion = false;
          this.triggerSloMo(0.60, 0.22);
          if (this.engine3d && typeof this.engine3d.triggerZoomPunch === 'function') {
            this.engine3d.triggerZoomPunch(1.0);
          }
          this.spawnImpactParticles(p.x, p.y, 35, true);
          this.spawnShockwave(p.x, p.y, p.team === 'white' ? '#ffd700' : '#ff3b4e', 75, 4.5);
          this.audio.playShatter();
          if (!this.capturedPieces) this.capturedPieces = { white: [], black: [] };
          this.capturedPieces[p.team].push(p.type);
          if (this.onPieceCaptured) {
            this.onPieceCaptured(p.team, p.type, this.getMaterialDiff());
          }
          this.logTelemetry('ELIMINATION', `💥 [!] ${p.team.toUpperCase()} ${p.type.toUpperCase()} demolished by mine blast.`);
          this.addCommentary(`💥 DEMOLISHED! ${p.team.toUpperCase()} ${p.type.toUpperCase()} caught in mine explosion and eliminated!`, 'shatter', '💥');
          this.checkSovereignAwakening();
        }
      }
    });

    if (opponentHitCount === 0) {
      this.logTelemetry('MINE_DETONATION', `Mine blasted off at ${tileCoord}. No enemy pieces in direct blast radius.`);
    }

    // Remove detonated non-permanent mines from active deployables array
    this.deployables = this.deployables.filter(d => d.active);

    this.checkSovereignAwakening();
  }

  /**
   * Central multi-click square interaction across 2D & 3D:
   * Double-click -> Erect Indestructible Wall (max 2)
   * Triple-click -> Plant Mine that blasts off immediately (max 2)
   */
  onSquareClick(col, row) {
    if (this.isGameOver) return;
    if (col < 0 || col > 7 || row < 0 || row > 7) return;
    if (this.turnHasMoved || this.simulationSettling) return;
    const anyMoving = (this.pieces || []).some(p => !p.dead && (Math.hypot(p.vx, p.vy) > 0.15 || p.inMotion));
    if (anyMoving) return;
    if (this.gameMode === 'bot' && this.currentTurn === 'black') return;
    if (this.gameMode === 'ai-vs-ai') return;
    if (this.multiplayerMode && this.playerRole && this.playerRole !== this.currentTurn) {
      if (window.ArchessToast) window.ArchessToast.show("Waiting for opponent's turn", 'warning', 1800, 'MULTIPLAYER');
      return;
    }

    if (!this._squareClickState) {
      this._squareClickState = { col: -1, row: -1, count: 0, timer: null, lastTime: 0 };
    }

    const now = performance.now();
    const st = this._squareClickState;

    const isNearby = st.col !== -1 && Math.abs(st.col - col) <= 1 && Math.abs(st.row - row) <= 1;
    if (isNearby && (now - st.lastTime < 550)) {
      st.count++;
      st.col = col; // Target the latest clicked tile
      st.row = row;
      st.lastTime = now;
    } else {
      if (st.timer) clearTimeout(st.timer);
      st.col = col;
      st.row = row;
      st.count = 1;
      st.lastTime = now;
    }

    if (st.timer) clearTimeout(st.timer);

    if (st.count >= 3) {
      // TRIPLE CLICK DETECTED -> Deploy Mine and blast off immediately!
      const targetCol = st.col;
      const targetRow = st.row;
      st.count = 0;
      st.col = -1;
      st.row = -1;
      this.handleSquareTripleClick(targetCol, targetRow);
    } else if (st.count === 2) {
      // DOUBLE CLICK CANDIDATE -> Wait 320ms to check if a 3rd click arrives
      const targetCol = st.col;
      const targetRow = st.row;
      st.timer = setTimeout(() => {
        if (st.count === 2) {
          st.count = 0;
          st.col = -1;
          st.row = -1;
          this.handleSquareDoubleClick(targetCol, targetRow);
        }
      }, 320);
    } else {
      // Single click: reset state after timeout if no further clicks arrive
      st.timer = setTimeout(() => {
        st.count = 0;
        st.col = -1;
        st.row = -1;
      }, 500);
    }
  }

  handleSquareDoubleClick(col, row) {
    if (this.turnHasMoved || this.simulationSettling) return;
    const anyMoving = (this.pieces || []).some(p => !p.dead && (Math.hypot(p.vx, p.vy) > 0.15 || p.inMotion));
    if (anyMoving) return;

    if (this.turns < 10) {
      const movesLeft = 10 - this.turns;
      if (window.ArchessToast) {
        window.ArchessToast.show(`Tactical walls locked! Available after 10 moves (${movesLeft} move${movesLeft > 1 ? 's' : ''} left).`, 'warning', 2000, 'TACTICAL LOCK');
      }
      if (this.audio) this.audio.playImpact(0.4);
      return;
    }

    const inv = this.deployableInventory ? this.deployableInventory[this.currentTurn] : null;
    if (!inv || inv.walls <= 0) {
      if (window.ArchessToast) {
        window.ArchessToast.show(`Max 2 walls reached for ${this.currentTurn.toUpperCase()}!`, 'warning', 2000, 'WALLS');
      }
      if (this.audio) this.audio.playImpact(0.4);
      return;
    }

    if (!this.canDeployAt(col, row, 'wall')) {
      if (window.ArchessToast) {
        window.ArchessToast.show('Square occupied! Double-click an open square to erect wall.', 'warning', 2000, 'WALLS');
      }
      if (this.audio) this.audio.playImpact(0.4);
      return;
    }

    this.deployTacticalItem(this.currentTurn, 'wall', col, row);
  }

  handleSquareTripleClick(col, row) {
    if (this.turnHasMoved || this.simulationSettling) return;
    const anyMoving = (this.pieces || []).some(p => !p.dead && (Math.hypot(p.vx, p.vy) > 0.15 || p.inMotion));
    if (anyMoving) return;

    if (this.turns < 10) {
      const movesLeft = 10 - this.turns;
      if (window.ArchessToast) {
        window.ArchessToast.show(`Landmines locked! Available after 10 moves (${movesLeft} move${movesLeft > 1 ? 's' : ''} left).`, 'warning', 2000, 'TACTICAL LOCK');
      }
      if (this.audio) this.audio.playImpact(0.4);
      return;
    }

    const inv = this.deployableInventory ? this.deployableInventory[this.currentTurn] : null;
    if (!inv || inv.mines <= 0) {
      if (window.ArchessToast) {
        window.ArchessToast.show(`Max 2 mines reached for ${this.currentTurn.toUpperCase()}!`, 'warning', 2000, 'MINES');
      }
      if (this.audio) this.audio.playImpact(0.4);
      return;
    }

    // Deploy mine and blast off immediately!
    this.deployTacticalItem(this.currentTurn, 'mine', col, row, { immediateDetonate: true });
  }

  handleKingElimination(king) {
    if (this.isGameOver) return;
    this.isGameOver = true;
    this.winner = king.team === 'white' ? 'black' : 'white';

    this.audio.stopSuddenDeathDrone();
    this.audio.playVictory();
    this.logTelemetry('VICTORY', `CHECKMATE! ${this.winner.toUpperCase()} ARMY WINS THE MATCH!`);
    this.addCommentary(this.gameMode === 'ai-vs-ai' ? `🏆 AI VS AI CHECKMATE! ${this.winner.toUpperCase()} Sovereign triumphs in Turn ${this.turns}!` : `🏆 CHECKMATE ANNIHILATION! ${this.winner.toUpperCase()} Sovereign triumphs in Turn ${this.turns}!`, 'victory', '👑');

    const durationSec = Math.max(1, Math.round((Date.now() - this.matchStartTime) / 1000));
    const isAiVsAi = this.gameMode === 'ai-vs-ai';
    const whiteUser = isAiVsAi ? `White AI (L${this.botDifficultyLevel || 3})` : ((window.ArchessAuth && window.ArchessAuth.currentUser) ? window.ArchessAuth.currentUser.username : 'Player1');
    const blackUser = isAiVsAi ? `Black AI (L${this.botDifficultyLevel || 3})` : (this.opponentName || (this.gameMode === 'bot' ? 'ArChess Bot' : 'Player2'));

    const payload = {
      white_username: whiteUser,
      black_username: blackUser,
      winner: this.winner,
      white_damage: this.whiteDamage,
      black_damage: this.blackDamage,
      turns: this.turns,
      duration_sec: durationSec
    };

    fetch('/api/matches/record', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      credentials: 'include'
    })
    .then(res => res.json())
    .then(data => {
      this.showVictoryModal(this.winner, payload, data.settlement, data.newly_unlocked_achievements || []);
    })
    .catch(() => {
      this.showVictoryModal(this.winner, payload, null, []);
    });

    // Telemetry event
    fetch('/api/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_type: 'MATCH_COMPLETED',
        payload: payload
      })
    }).catch(() => {});
  }

  handleDraw(reason = 'INSUFFICIENT_MATERIAL') {
    if (this.isGameOver) return;
    this.isGameOver = true;
    this.winner = 'draw';

    this.audio.stopSuddenDeathDrone();
    this.audio.playVictory();
    this.logTelemetry('STALEMATE', `MATCH DRAWN — Insufficient kinetic material! Both Citadel Kings endure with no remaining vanguard pieces.`);

    const durationSec = Math.max(1, Math.round((Date.now() - this.matchStartTime) / 1000));
    const isAiVsAi = this.gameMode === 'ai-vs-ai';
    const whiteUser = isAiVsAi ? `White AI (L${this.botDifficultyLevel || 3})` : ((window.ArchessAuth && window.ArchessAuth.currentUser) ? window.ArchessAuth.currentUser.username : 'Player1');
    const blackUser = isAiVsAi ? `Black AI (L${this.botDifficultyLevel || 3})` : (this.opponentName || (this.gameMode === 'bot' ? 'ArChess Bot' : 'Player2'));

    const payload = {
      white_username: whiteUser,
      black_username: blackUser,
      winner: 'draw',
      white_damage: this.whiteDamage,
      black_damage: this.blackDamage,
      turns: this.turns,
      duration_sec: durationSec
    };

    fetch('/api/matches/record', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      credentials: 'include'
    })
    .then(res => res.json())
    .then(data => {
      this.showVictoryModal('draw', payload, data.settlement, data.newly_unlocked_achievements || []);
    })
    .catch(() => {
      this.showVictoryModal('draw', payload, null, []);
    });

    fetch('/api/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_type: 'MATCH_DRAWN',
        payload: payload
      })
    }).catch(() => {});
  }

  getMatchMVP(winningTeam) {
    const candidatePieces = this.pieces.filter(p => winningTeam === 'draw' || p.team === winningTeam);
    let bestPiece = candidatePieces[0] || this.pieces[0];
    let bestScore = -1;

    candidatePieces.forEach(p => {
      const pKey = p.id || `${p.team}_${p.type}`;
      const dmg = (this.pieceDamageDealt && this.pieceDamageDealt[pKey]) || 0;
      const kills = (this.pieceKills && this.pieceKills[pKey]) || 0;
      const score = dmg + kills * 75;
      if (score > bestScore) {
        bestScore = score;
        bestPiece = p;
      }
    });

    const archetypes = {
      queen: { name: 'The Queen', desc: 'Dominated the kinetic field and shattered enemy lines with high-velocity shockwaves.' },
      rook: { name: 'The Rook', desc: 'Bulldozed defensive phalanxes as an unstoppable fortified colossus.' },
      bishop: { name: 'The Bishop', desc: 'Executed lethal diagonal rebounds, sniping critical targets across the perimeter.' },
      knight: { name: 'The Knight', desc: 'Emitted concussive kinetic shockwaves, destabilizing enemy formations.' },
      pawn: { name: 'The Pawn', desc: 'Bravely held the front rank phalanx and absorbed heavy recoil force.' },
      king: { name: 'The King Citadel', desc: 'Endured the hostile siege and defended the realm from total collapse.' }
    };

    const info = (bestPiece && archetypes[bestPiece.type]) || archetypes.queen;
    const bKey = bestPiece ? (bestPiece.id || `${bestPiece.team}_${bestPiece.type}`) : '';
    return {
      type: bestPiece ? bestPiece.type : 'queen',
      team: bestPiece ? bestPiece.team : (winningTeam === 'draw' ? 'white' : winningTeam),
      glyph: bestPiece ? bestPiece.glyph : '♛',
      name: `${bestPiece && bestPiece.team === 'white' ? 'White' : 'Black'} ${info.name}`,
      damage: (this.pieceDamageDealt && this.pieceDamageDealt[bKey]) || (bestScore > 0 ? bestScore : 180),
      kills: (this.pieceKills && this.pieceKills[bKey]) || 1,
      desc: info.desc
    };
  }

  showVictoryModal(winner, payload, settlement, newlyUnlocked = []) {
    if (settlement && settlement.match_id) {
      window.lastSettledMatchId = settlement.match_id;
    }
    const modal = document.getElementById('victoryModal');
    if (!modal) return;

    // Newly Unlocked Career Achievements Banner (v3.2.0)
    const achWrap = document.getElementById('victoryAchievementsWrap');
    const achList = document.getElementById('victoryBadgesList');
    if (achWrap && achList) {
      if (newlyUnlocked && newlyUnlocked.length > 0) {
        achWrap.style.display = 'block';
        achList.innerHTML = '';
        newlyUnlocked.forEach(a => {
          const card = document.createElement('div');
          card.className = 'victory-badge-card';

          const iconSpan = document.createElement('span');
          iconSpan.className = 'badge-icon';
          iconSpan.textContent = a.icon || '🎖️';

          const infoDiv = document.createElement('div');

          const nameDiv = document.createElement('div');
          nameDiv.className = 'badge-name';
          nameDiv.textContent = a.title + ' \u2022 ';
          const tierSpan = document.createElement('span');
          tierSpan.style.cssText = 'font-size: 0.72rem; color: var(--gold-bright); text-transform: uppercase;';
          tierSpan.textContent = (a.tier || '') + ' Tier';
          nameDiv.appendChild(tierSpan);

          const descDiv = document.createElement('div');
          descDiv.className = 'badge-desc';
          descDiv.textContent = a.description || '';

          infoDiv.appendChild(nameDiv);
          infoDiv.appendChild(descDiv);
          card.appendChild(iconSpan);
          card.appendChild(infoDiv);
          achList.appendChild(card);
        });

        newlyUnlocked.forEach((a, idx) => {
          setTimeout(() => {
            window.ArchessToast?.show(`🎖️ Career Badge Unlocked: ${a.title}`, 'success', 4500, 'ACHIEVEMENT');
          }, 800 + idx * 600);
        });
      } else {
        achWrap.style.display = 'none';
        achList.innerHTML = '';
      }
    }

    const badge = document.getElementById('victoryBadge');
    const title = document.getElementById('victoryTitle');
    const sub = document.getElementById('victorySub');
    const statTurns = document.getElementById('statTurns');
    const statDuration = document.getElementById('statDuration');
    const statEloChange = document.getElementById('statEloChange');

    const isDraw = winner === 'draw';
    const isWhiteWin = winner === 'white';
    if (badge) {
      badge.className = `victory-banner-badge ${isDraw ? 'draw' : (isWhiteWin ? 'white-win' : 'black-win')}`;
      badge.textContent = isDraw ? 'MATCH DRAWN — STALEMATE' : `${winner.toUpperCase()} ARMY VICTORIOUS`;
    }
    if (title) {
      title.textContent = isDraw
        ? 'STALEMATE — DEADLOCK OF CITADELS'
        : (isWhiteWin ? 'CHECKMATE — GLORY TO WHITE' : 'CHECKMATE — BLACK SUPREMACY');
    }
    if (sub) {
      sub.textContent = isDraw
        ? `All vanguard pieces shattered. Both Kings stand impregnable in turn ${payload.turns}. Official draw recorded.`
        : `The enemy King was shattered in turn ${payload.turns}. Match settled on the Grandmaster ladder.`;
    }
    if (statTurns) statTurns.textContent = payload.turns;
    if (statDuration) statDuration.textContent = `${payload.duration_sec}s`;

    // 1. Post-Match MVP Spotlight Card
    const mvp = this.getMatchMVP(winner);
    const mvpTeamTag = document.getElementById('mvpTeamTag');
    const mvpDisc = document.getElementById('mvpDisc');
    const mvpName = document.getElementById('mvpName');
    const mvpDamage = document.getElementById('mvpDamage');
    const mvpKills = document.getElementById('mvpKills');
    const mvpDesc = document.getElementById('mvpDesc');

    if (mvpTeamTag) mvpTeamTag.textContent = `${mvp.team.toUpperCase()} ARMY`;
    if (mvpDisc) mvpDisc.textContent = mvp.glyph;
    if (mvpName) mvpName.textContent = mvp.name;
    if (mvpDamage) mvpDamage.textContent = `${mvp.damage} Kinetic Damage`;
    if (mvpKills) mvpKills.textContent = `${mvp.kills} Eliminations`;
    if (mvpDesc) mvpDesc.textContent = mvp.desc;

    // 2. Kinetic Battle Force Output (White vs Black)
    const totalDmg = (payload.white_damage || 0) + (payload.black_damage || 0);
    const whiteRatio = totalDmg > 0 ? Math.round(((payload.white_damage || 0) / totalDmg) * 100) : 50;
    const blackRatio = 100 - whiteRatio;

    const damageRatioLabel = document.getElementById('damageRatioLabel');
    const damageWhiteBar = document.getElementById('damageWhiteBar');
    const damageBlackBar = document.getElementById('damageBlackBar');
    const whiteTotalLabel = document.getElementById('whiteTotalDamageLabel');
    const blackTotalLabel = document.getElementById('blackTotalDamageLabel');

    if (damageRatioLabel) damageRatioLabel.textContent = `White ${whiteRatio}% vs ${blackRatio}% Black`;
    if (damageWhiteBar) damageWhiteBar.style.width = `${whiteRatio}%`;
    if (damageBlackBar) damageBlackBar.style.width = `${blackRatio}%`;
    if (whiteTotalLabel) whiteTotalLabel.textContent = `White: ${payload.white_damage || 0} DMG`;
    if (blackTotalLabel) blackTotalLabel.textContent = `Black: ${payload.black_damage || 0} DMG`;

    // 3. Rolling Animated ELO Odometer Counter
    if (statEloChange) {
      const targetDelta = settlement 
        ? (isDraw ? 0 : (isWhiteWin ? settlement.white_delta : settlement.black_delta))
        : (isDraw ? 0 : (isWhiteWin ? 18 : -18));
      
      let currentVal = 0;
      const step = targetDelta > 0 ? 1 : -1;
      statEloChange.textContent = '+0 ELO';
      if (targetDelta === 0) {
        statEloChange.textContent = '+0 ELO';
      } else {
        const timer = setInterval(() => {
          currentVal += step;
          statEloChange.textContent = currentVal >= 0 ? `+${currentVal} ELO` : `${currentVal} ELO`;
          if (currentVal === targetDelta) {
            clearInterval(timer);
          }
        }, 25);
      }
    }

    // 4. Render Tactical Combat Timeline
    const timelineList = document.getElementById('timelineEventsList');
    if (timelineList && this.matchEvents) {
      if (this.matchEvents.length === 0) {
        timelineList.innerHTML = '<div style="color: var(--text-muted); font-size: 0.78rem; text-align: center; padding: 10px;">No critical tactical events recorded.</div>';
      } else {
        timelineList.innerHTML = this.matchEvents.slice(-15).map(evt => {
          let badgeCls = 'badge-cyan';
          if (evt.type === 'ELIMINATION') badgeCls = 'badge-red';
          else if (evt.type.includes('BREACH') || evt.type.includes('WALL')) badgeCls = 'badge-orange';
          else if (evt.type.includes('SOVEREIGN') || evt.type.includes('SUPERNOVA')) badgeCls = 'badge-gold';
          else if (evt.type === 'VICTORY') badgeCls = 'badge-green';
          else if (evt.type === 'STALEMATE') badgeCls = 'badge-amber';

          return `
            <div class="timeline-event-item">
              <span class="timeline-event-time">${evt.timeSec}s</span>
              <span class="timeline-event-turn">T${evt.turn}</span>
              <span class="timeline-event-badge ${badgeCls}">${evt.type}</span>
              <span class="timeline-event-desc">${evt.message}</span>
            </div>
          `;
        }).join('');
      }
    }

    setTimeout(() => {
      modal.classList.add('active');
    }, 1200);
  }

  resetBoard() {
    try {
      sessionStorage.removeItem('archess_active_arena_match');
      sessionStorage.removeItem('archess_active_classic_fen');
    } catch(e) {}
    this.init32Pieces();
    this.capturedPieces = { white: [], black: [] };
    this.particles = [];
    this.damageNumbers = [];
    this.shockwaves = [];
    this.cometTrails = [];
    this.turnCombo = { hits: 0, wallBounces: 0, eliminations: 0, maxSpeed: 0, awardedTags: new Set() };
    this.firstBloodAwarded = false;
    this.hitStopTimer = 0;
    this.cushionFlash2D = { north: 0, south: 0, west: 0, east: 0 };
    this.updateShotTelemetryUI(false);
    this.matchEvents = [];
    this.currentTurn = 'white';
    this.selectedPiece = null;
    this.whiteDamage = 0;
    this.blackDamage = 0;
    this.turns = 0;
    this.matchStartTime = Date.now();
    this.isGameOver = false;
    this.winner = null;
    this.simulationSettling = false;
    this.turnStartTime = performance.now();
    this.suddenDeathMode = false;
    this.audio.stopSuddenDeathDrone();
    this.pieceDamageDealt = {};
    this.pieceKills = {};
    this.timeScale = 1.0;
    this.targetTimeScale = 1.0;
    this.sloMoTimer = 0;
    if (this.engine3d) {
      if (typeof this.engine3d.onSloMo === 'function') this.engine3d.onSloMo(false);
      if (typeof this.engine3d.resetTumbles === 'function') this.engine3d.resetTumbles();
    }
    const timerRing = document.getElementById('turnTimerRing');
    if (timerRing) {
      timerRing.style.strokeDashoffset = '0px';
      timerRing.setAttribute('class', 'turn-timer-circle');
    }
    clearTimeout(this.botTimeout);
    clearTimeout(this.botAimTimeout);
    this.botTimeout = null;
    this.botAimTimeout = null;
    this.botThinking = false;
    this.keyboardAiming = false;
    this.updateHUD();
    if (this.onResetArena) {
      this.onResetArena();
    }
    this.logTelemetry('RESET', 'Board reset to standard 32-piece tournament arrangement.');
    this.addCommentary('Combat arena re-racked. All 32 units restored to opening arrangement.', 'info', '🔄');
    if (this.gameMode === 'ai-vs-ai' && !this.pausedAiVsAi) {
      setTimeout(() => this.triggerBotTurn(), 650);
    }
  }

  /* -------------------------------------------------------------
     Coordinate Mapping (2D vs 3D Isometric Projection)
  ------------------------------------------------------------- */
  toScreen(x, y, elevation = 0) {
    if (this.renderMode === '2d') {
      return { x: x, y: y - elevation };
    }

    const layout = this.getBoardLayout();
    const centerX = this.width / 2;
    const centerY = this.height / 2;

    const nx = (x - centerX) / (layout.boardSize / 2);
    const ny = (y - centerY) / (layout.boardSize / 2);

    const pitch = 0.68;
    const scale = 0.86;
    const depth = 1 + ny * 0.18;

    const sx = centerX + nx * (layout.boardSize / 2) * scale * depth;
    const sy = centerY + ny * (layout.boardSize / 2) * scale * pitch + 16 - elevation * depth;

    return { x: sx, y: sy };
  }

  fromScreen(sx, sy) {
    if (this.renderMode === '2d') {
      return { x: sx, y: sy };
    }

    const layout = this.getBoardLayout();
    const centerX = this.width / 2;
    const centerY = this.height / 2;
    const pitch = 0.68;
    const scale = 0.86;

    const ny = (sy - 16 - centerY) / ((layout.boardSize / 2) * scale * pitch);
    const depth = 1 + ny * 0.18;
    const nx = (sx - centerX) / ((layout.boardSize / 2) * scale * (depth || 1));

    const bx = centerX + nx * (layout.boardSize / 2);
    const by = centerY + ny * (layout.boardSize / 2);
    return { x: bx, y: by };
  }

  /* -------------------------------------------------------------
     User Interaction Listeners (Mouse, Touch, Keyboard)
  ------------------------------------------------------------- */
  setupListeners() {
    this._arenaListeners = [];
    const addTrackedListener = (target, evt, handler, opts = false) => {
      target.addEventListener(evt, handler, opts);
      this._arenaListeners.push({ target, evt, handler, opts });
    };

    addTrackedListener(window, 'resize', () => {
      this.initCanvasSize();
    });

    if (window.ResizeObserver && this.canvas && this.canvas.parentElement) {
      try {
        const boardColumn = this.canvas.parentElement.closest('.arena-board-column');
        this.resizeObserver = new ResizeObserver(() => {
          this.initCanvasSize();
        });
        if (boardColumn) {
          this.resizeObserver.observe(boardColumn);
        } else {
          this.resizeObserver.observe(this.canvas.parentElement);
        }
      } catch (e) {}
    }

    const getPointerScreenPos = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      let clientX = 0;
      let clientY = 0;
      if (e) {
        if (e.touches && e.touches.length > 0) {
          clientX = e.touches[0].clientX;
          clientY = e.touches[0].clientY;
        } else if (e.changedTouches && e.changedTouches.length > 0) {
          clientX = e.changedTouches[0].clientX;
          clientY = e.changedTouches[0].clientY;
        } else if (e.clientX !== undefined) {
          clientX = e.clientX;
          clientY = e.clientY;
        }
      }
      const scaleX = this.width / (rect.width || 1);
      const scaleY = this.height / (rect.height || 1);
      return {
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY
      };
    };

    const handlePointerDown = (e) => {
      if (this.renderMode === '3d') return; // Handled exclusively by engine3d in 3D mode
      if (this.isGameOver) return;
      if (this.turnHasMoved || this.simulationSettling) return;
      const anyMoving = (this.pieces || []).some(p => !p.dead && (Math.hypot(p.vx, p.vy) > 0.15 || p.inMotion));
      if (anyMoving) return;
      if (this.gameMode === 'bot' && this.currentTurn === 'black') return;
      if (this.gameMode === 'ai-vs-ai') return;
      if (this.multiplayerMode) {
        if (this.playerRole === 'spectator') return;
        if (this.playerRole && this.playerRole !== this.currentTurn) {
          window.ArchessToast?.show("Waiting for opponent's turn", 'warning', 1800, 'MULTIPLAYER');
          return;
        }
      }
      this.audio.init();

      const screenPos = getPointerScreenPos(e);
      this._pointerDownScreenPos = { x: screenPos.x, y: screenPos.y };
      this._pointerDownTime = performance.now();

      // Check if Tactical Deploy Mode is active (Placing Landmine or Indestructible Wall)
      if (this.deployMode) {
        const worldPos = this.fromScreen(screenPos.x, screenPos.y);
        const layout = this.getBoardLayout();
        const col = Math.floor((worldPos.x - layout.gridOriginX) / layout.sqSize);
        const row = Math.floor((worldPos.y - layout.gridOriginY) / layout.sqSize);
        if (col >= 0 && col < 8 && row >= 0 && row < 8) {
          if (this.canDeployAt(col, row, this.deployMode)) {
            this._pointerDownWasDeploy = true;
            this.deployTacticalItem(this.currentTurn, this.deployMode, col, row);
          } else {
            this.audio.playImpact(0.4);
            if (window.ArchessToast) window.ArchessToast.show('Square occupied or invalid for deployment', 'warning', 1800, 'DEPLOY');
          }
        }
        if (e.cancelable) e.preventDefault();
        return;
      }

      // Check if clicking King of current turn: show stationary citadel feedback ONLY if King is still anchored
      const currentKing = this.pieces.find(p => !p.dead && p.team === this.currentTurn && p.type === 'king');
      if (currentKing && !currentKing.awakened) {
        const kElevation = (this.renderMode === '3d') ? 14 : 0;
        const kScreen = this.toScreen(currentKing.x, currentKing.y, kElevation);
        const kHitCenterY = this.renderMode === '3d' ? (kScreen.y - currentKing.radius * 0.3) : kScreen.y;
        const kDist = Math.hypot(screenPos.x - kScreen.x, screenPos.y - kHitCenterY);
        const kHitRadius = currentKing.radius * (this.renderMode === '3d' ? 2.2 : 1.8);
        if (kDist <= kHitRadius) {
          this.logTelemetry('CITADEL_STATIONARY', `The King is anchored as Citadel until vanguard falls. Sling vanguard pieces.`);
          this.addDamageNumber(currentKing.x, currentKing.y - currentKing.radius * 1.5, 0, false, '#ffd700', 'ANCHORED CITADEL');
        }
      }

      // Check if clicking an eligible piece on current turn (Awakened King is eligible!)
      const eligiblePieces = this.pieces.filter(p => !p.dead && p.team === this.currentTurn && (p.type !== 'king' || p.awakened));
      let target = null;
      let bestDist = Infinity;
      const layout = this.getBoardLayout();
      const sqSize = layout ? layout.sqSize : 64;

      for (const p of eligiblePieces) {
        const pElevation = (this.renderMode === '3d') ? 14 : 0;
        const pScreen = this.toScreen(p.x, p.y, pElevation);
        const hitCenterY = this.renderMode === '3d' ? (pScreen.y - p.radius * 0.3) : pScreen.y;
        const dist = Math.hypot(screenPos.x - pScreen.x, screenPos.y - hitCenterY);
        const hitRadius = Math.max(p.radius * 1.85, sqSize * 0.48);

        if (dist <= hitRadius && dist < bestDist) {
          bestDist = dist;
          target = p;
        }
      }

      if (target) {
        this.selectedPiece = target;
        this.isDragging = true;
        const pElevation = (this.renderMode === '3d') ? 26 : 0;
        const pScreen = this.toScreen(target.x, target.y, pElevation);
        this.dragScreenAnchor = { x: pScreen.x, y: pScreen.y };
        this.dragScreenCurrent = { x: screenPos.x, y: screenPos.y };
        this.dragStart = { x: target.x, y: target.y };
        this.dragCurrent = { x: target.x, y: target.y };

        // Pointer capture for unbroken drag stream
        if (this.canvas && this.canvas.setPointerCapture && e.pointerId !== undefined) {
          try {
            this.canvas.setPointerCapture(e.pointerId);
            this._capturedPointerId = e.pointerId;
          } catch (err) {}
        }

        this.logTelemetry('PIECE_SELECTED', `Selected ${target.team.toUpperCase()} ${target.type.toUpperCase()} at [${Math.round(target.x)}, ${Math.round(target.y)}]`);
        if (e.cancelable) e.preventDefault();
      }
    };

    let lastTensionSoundTime = 0;
    const handlePointerMove = (e) => {
      if (this.renderMode === '3d') return; // Handled exclusively by engine3d in 3D mode
      const screenPos = getPointerScreenPos(e);

      if (this.deployMode) {
        const worldPos = this.fromScreen(screenPos.x, screenPos.y);
        const layout = this.getBoardLayout();
        const col = Math.floor((worldPos.x - layout.gridOriginX) / layout.sqSize);
        const row = Math.floor((worldPos.y - layout.gridOriginY) / layout.sqSize);
        if (col >= 0 && col < 8 && row >= 0 && row < 8) {
          this.deployHoverTile = { col, row };
        } else {
          this.deployHoverTile = null;
        }
        return;
      }

      if (this.isDragging && this.selectedPiece) {
        this.dragScreenCurrent = screenPos;
        const aimVec = this.getAimVector(this.selectedPiece);
        const pullScreenX = aimVec.pullX;
        const pullScreenY = aimVec.pullY;
        const screenDist = aimVec.dist;
        const powerRatio = Math.min(screenDist, this.maxPullDistance) / this.maxPullDistance;
        const now = performance.now();
        if (now - lastTensionSoundTime > 90) {
          this.audio.playTension(powerRatio);
          lastTensionSoundTime = now;
        }
        if (this.multiplayerMode && typeof this.onAimUpdate === 'function') {
          if (!this._lastAimEmit || now - this._lastAimEmit > 33) {
            this._lastAimEmit = now;
            this.onAimUpdate({
              pieceId: this.selectedPiece.id,
              pullScreenX,
              pullScreenY,
              powerRatio
            });
          }
        }
        if (e.cancelable) e.preventDefault();
      } else {
        // Track hovered piece so HP is only shown on hover!
        let hovered = null;
        for (const p of this.pieces) {
          if (p.dead) continue;
          const pElevation = (this.renderMode === '3d') ? 14 : 0;
          const pScreen = this.toScreen(p.x, p.y, pElevation);
          const hitCenterY = this.renderMode === '3d' ? (pScreen.y - p.radius * 0.3) : pScreen.y;
          const dist = Math.hypot(screenPos.x - pScreen.x, screenPos.y - hitCenterY);
          if (dist <= p.radius * 1.5) {
            hovered = p;
            break;
          }
        }
        this.hoveredPiece = hovered;
      }
    };

    const handlePointerUp = (e) => {
      if (this.renderMode === '3d') return; // Handled exclusively by engine3d in 3D mode

      // Release pointer capture cleanly
      if (this.canvas && this.canvas.releasePointerCapture && this._capturedPointerId !== undefined) {
        try {
          if (this.canvas.hasPointerCapture && this.canvas.hasPointerCapture(this._capturedPointerId)) {
            this.canvas.releasePointerCapture(this._capturedPointerId);
          }
        } catch (err) {}
        this._capturedPointerId = undefined;
      }

      if (this._pointerDownWasDeploy) {
        this._pointerDownWasDeploy = false;
        this.isDragging = false;
        this.selectedPiece = null;
        return;
      }

      const DRAG_LAUNCH_THRESHOLD = 8;
      const currentScreenPos = e ? getPointerScreenPos(e) : (this.dragScreenCurrent || this._pointerDownScreenPos);
      const distMoved = (this._pointerDownScreenPos && currentScreenPos)
        ? Math.hypot(currentScreenPos.x - this._pointerDownScreenPos.x, currentScreenPos.y - this._pointerDownScreenPos.y)
        : 0;

      // If user tapped/clicked without drag and not in active deploy button mode
      if (distMoved < DRAG_LAUNCH_THRESHOLD && !this.deployMode && this._pointerDownScreenPos) {
        this.isDragging = false;
        this.selectedPiece = null;

        if (!this.turnHasMoved && !this.simulationSettling) {
          const anyMoving = (this.pieces || []).some(p => !p.dead && (Math.hypot(p.vx, p.vy) > 0.15 || p.inMotion));
          if (!anyMoving) {
            const worldPos = this.fromScreen(this._pointerDownScreenPos.x, this._pointerDownScreenPos.y);
            const layout = this.getBoardLayout();
            const col = Math.floor((worldPos.x - layout.gridOriginX) / layout.sqSize);
            const row = Math.floor((worldPos.y - layout.gridOriginY) / layout.sqSize);
            if (col >= 0 && col < 8 && row >= 0 && row < 8) {
              this._lastSquareTapTime = performance.now();
              this.onSquareClick(col, row);
            }
          }
        }
      }

      if (!this.isDragging || !this.selectedPiece) return;
      this.isDragging = false;

      const pieceToLaunch = this.selectedPiece;
      const aimVec = this.getAimVector(pieceToLaunch);
      const pullScreenX = aimVec.pullX;
      const pullScreenY = aimVec.pullY;
      const screenDist = aimVec.dist;

      if (screenDist >= DRAG_LAUNCH_THRESHOLD && !this.turnHasMoved && !this.simulationSettling) {
        const anyMoving = (this.pieces || []).some(p => !p.dead && (Math.hypot(p.vx, p.vy) > 0.15 || p.inMotion));
        if (!anyMoving) {
          this._lastLaunchTime = performance.now();
          const clampedDist = Math.min(screenDist, this.maxPullDistance);
          const powerRatio = clampedDist / this.maxPullDistance;
          let launchVx = pullScreenX;
          let launchVy = pullScreenY;

          this.launchPiece(pieceToLaunch, pullScreenX, pullScreenY, clampedDist);

          if (this.multiplayerMode && typeof this.onPieceLaunchBroadcast === 'function') {
            this.onPieceLaunchBroadcast({
              pieceId: pieceToLaunch.id,
              vx: launchVx,
              vy: launchVy,
              dist: clampedDist,
              powerRatio
            });
          }
        }
      } else {
        if (this.multiplayerMode && typeof this.onAimCancel === 'function') {
          this.onAimCancel();
        }
      }
      this.selectedPiece = null;
    };

    const handlePointerCancel = () => {
      if (this.canvas && this.canvas.releasePointerCapture && this._capturedPointerId !== undefined) {
        try {
          if (this.canvas.hasPointerCapture && this.canvas.hasPointerCapture(this._capturedPointerId)) {
            this.canvas.releasePointerCapture(this._capturedPointerId);
          }
        } catch (err) {}
        this._capturedPointerId = undefined;
      }
      if (this.isDragging) {
        if (this.multiplayerMode && typeof this.onAimCancel === 'function') {
          this.onAimCancel();
        }
        this.isDragging = false;
        this.selectedPiece = null;
      }
    };

    if (window.PointerEvent) {
      addTrackedListener(this.canvas, 'pointerdown', handlePointerDown);
      addTrackedListener(this.canvas, 'pointermove', handlePointerMove);
      addTrackedListener(window, 'pointermove', handlePointerMove);
      addTrackedListener(this.canvas, 'pointerup', handlePointerUp);
      addTrackedListener(window, 'pointerup', handlePointerUp);
      addTrackedListener(this.canvas, 'pointercancel', handlePointerCancel);
      addTrackedListener(window, 'pointercancel', handlePointerCancel);
    } else {
      addTrackedListener(this.canvas, 'mousedown', handlePointerDown);
      addTrackedListener(this.canvas, 'mousemove', handlePointerMove);
      addTrackedListener(window, 'mousemove', handlePointerMove);
      addTrackedListener(this.canvas, 'mouseup', handlePointerUp);
      addTrackedListener(window, 'mouseup', handlePointerUp);
      addTrackedListener(this.canvas, 'touchstart', handlePointerDown, { passive: false });
      addTrackedListener(this.canvas, 'touchmove', handlePointerMove, { passive: false });
      addTrackedListener(window, 'touchmove', handlePointerMove, { passive: false });
      addTrackedListener(this.canvas, 'touchend', handlePointerUp);
      addTrackedListener(window, 'touchend', handlePointerUp);
      addTrackedListener(this.canvas, 'touchcancel', handlePointerCancel);
      addTrackedListener(window, 'touchcancel', handlePointerCancel);
    }

    // Direct Click Listener on 2D canvas for clean single, double, and triple-click detection
    addTrackedListener(this.canvas, 'click', (e) => {
      if (this.renderMode === '3d') return; // Handled exclusively by engine3d in 3D mode
      if (this.deployMode) return;
      if (this._pointerDownWasDeploy) {
        this._pointerDownWasDeploy = false;
        return;
      }
      if (this.turnHasMoved || this.simulationSettling) return;
      const anyMoving = (this.pieces || []).some(p => !p.dead && (Math.hypot(p.vx, p.vy) > 0.15 || p.inMotion));
      if (anyMoving) return;
      if (this._lastSquareTapTime && (performance.now() - this._lastSquareTapTime < 250)) return;
      if (this._lastLaunchTime && performance.now() - this._lastLaunchTime < 350) return;

      const screenPos = getPointerScreenPos(e);
      const worldPos = this.fromScreen(screenPos.x, screenPos.y);
      const layout = this.getBoardLayout();
      const col = Math.floor((worldPos.x - layout.gridOriginX) / layout.sqSize);
      const row = Math.floor((worldPos.y - layout.gridOriginY) / layout.sqSize);
      if (col >= 0 && col < 8 && row >= 0 && row < 8) {
        this.onSquareClick(col, row);
      }
    });

    // Tactical Reserves Deploy Buttons Event Wiring
    const setupDeployBtn = (id, mode) => {
      const btn = document.getElementById(id);
      if (btn) {
        addTrackedListener(btn, 'click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          this.toggleDeployMode(mode);
        });
      }
    };
    setupDeployBtn('btnDeployWall', 'wall');
    setupDeployBtn('btnWingDeployWall', 'wall');
    setupDeployBtn('btnDeployMine', 'mine');
    setupDeployBtn('btnWingDeployMine', 'mine');

    const cancelDeployBtn = document.getElementById('btnCancelDeploy');
    if (cancelDeployBtn) {
      addTrackedListener(cancelDeployBtn, 'click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        this.cancelDeployMode();
      });
    }

    addTrackedListener(window, 'keydown', (e) => {
      // Do not intercept keystrokes when typing into input fields or modals
      const targetTag = e.target ? (e.target.tagName || '').toUpperCase() : '';
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || (e.target && e.target.isContentEditable)) {
        return;
      }
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Enter', 'Escape'].includes(e.code)) {
        this.handleKeyboardControl(e);
      }
    });
  }

  handleKeyboardControl(e) {
    if (this.audio) this.audio.init();
    if (this.isGameOver) return;
    if (this.turnHasMoved || this.simulationSettling) return;
    const anyMoving = (this.pieces || []).some(p => !p.dead && (Math.hypot(p.vx, p.vy) > 0.15 || p.inMotion));
    if (anyMoving) return;
    if (this.gameMode === 'bot' && this.currentTurn === 'black') return;
    if (this.gameMode === 'ai-vs-ai') return;
    const livingActivePieces = this.pieces.filter(p => !p.dead && p.team === this.currentTurn && (p.type !== 'king' || p.awakened));
    if (livingActivePieces.length === 0) return;

    if (e.code === 'Tab') {
      e.preventDefault();
      this.keyboardTargetIndex = (this.keyboardTargetIndex + (e.shiftKey ? -1 : 1) + livingActivePieces.length) % livingActivePieces.length;
      this.selectedPiece = livingActivePieces[this.keyboardTargetIndex];
      this.keyboardAiming = true;
      if (this.selectedPiece.type === 'pawn' && !this.selectedPiece.promoted) {
        this.keyboardAimAngle = this.selectedPiece.team === 'white' ? (-Math.PI / 2) : (Math.PI / 2);
      }
      this.logTelemetry('KBD_FOCUS', `Focused [${this.selectedPiece.type.toUpperCase()}] via keyboard`);
    } else if (this.keyboardAiming && this.selectedPiece) {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        this.keyboardAimAngle -= 0.08;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        this.keyboardAimAngle += 0.08;
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        this.keyboardAimPower = Math.min(1.0, this.keyboardAimPower + 0.08);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        this.keyboardAimPower = Math.max(0.15, this.keyboardAimPower - 0.08);
      }


      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        const dist = this.keyboardAimPower * this.maxPullDistance;
        const pullX = Math.cos(this.keyboardAimAngle) * dist;
        const pullY = Math.sin(this.keyboardAimAngle) * dist;
        this.launchPiece(this.selectedPiece, pullX, pullY, dist);
        this.keyboardAiming = false;
        this.selectedPiece = null;
      } else if (e.code === 'Escape') {
        if (this.deployMode) {
          this.cancelDeployMode();
        }
        this.keyboardAiming = false;
        this.selectedPiece = null;
      }
    } else if (e.code === 'Escape' && this.deployMode) {
      this.cancelDeployMode();
    }
  }

  /**
   * Universal 360 launch vector: all pieces launch freely in the exact opposite direction of drag.
   */
  clampLaunchVector(piece, pullX, pullY) {
    const dist = Math.hypot(pullX, pullY);
    const angle = Math.atan2(pullY, pullX);
    return {
      pullX,
      pullY,
      angle,
      dist
    };
  }

  launchPiece(piece, pullX, pullY, pullDist) {
    if (this.isGameOver) return;
    if (this.turnHasMoved || this.simulationSettling) return;
    const anyMoving = (this.pieces || []).some(p => !p.dead && (Math.hypot(p.vx, p.vy) > 0.15 || p.inMotion));
    if (anyMoving) return;
    if (piece.immovable || (piece.type === 'king' && !piece.awakened)) return;
    if (piece.team !== this.currentTurn) return;

    this.turnHasMoved = true;
    this.simulationSettling = true;
    const clampedVec = this.clampLaunchVector(piece, pullX, pullY);
    pullX = clampedVec.pullX;
    pullY = clampedVec.pullY;
    const clampedDist = Math.min(pullDist, this.maxPullDistance);
    const powerRatio = clampedDist / this.maxPullDistance;
    const impulse = clampedDist * PHYSICS_CONFIG.LAUNCH_IMPULSE * piece.speedMulti;
    const angle = clampedVec.angle;

    piece.vx = Math.cos(angle) * impulse;
    piece.vy = Math.sin(angle) * impulse;
    // Slight physical torque imparted on high-impulse slingshot release
    piece.omega = (Math.random() - 0.5) * 0.14 * powerRatio;
    piece.hitBackCushionDuringTurn = false;
    this.turnCombo = { hits: 0, wallBounces: 0, eliminations: 0, maxSpeed: impulse, awardedTags: new Set() };
    this.updateShotTelemetryUI(false);
    if (this.engine3d && typeof this.engine3d.onPieceLaunch === 'function') {
      this.engine3d.onPieceLaunch(piece, powerRatio);
    } else if (this.engine3d && typeof this.engine3d.onPieceImpact === 'function') {
      this.engine3d.onPieceImpact(piece.x, piece.y, 0.45 + powerRatio * 0.45, false, piece.team === 'white' ? 0xffd700 : 0xff4757);
    }

    // Knight Vaulting Leap Initialization: phases over the first obstacle piece
    if (piece.type === 'knight') {
      piece.isLeaping = true;
      piece.leapDistTraveled = 0;
      piece.leapMaxDist = (this.getBoardLayout().sqSize || 64) * 2.4;
      piece.leapHasHopped = false;
      this.spawnImpactParticles(piece.x, piece.y, 18, false, ['#818cf8', '#c084fc', '#ffffff']);
      this.logTelemetry('KNIGHT_LEAP_START', `♞ ${piece.team.toUpperCase()} Knight vaults into aerial leap!`);
    } else {
      piece.isLeaping = false;
    }

    if (piece.type === 'king' && piece.awakened) {
      this.spawnImpactParticles(piece.x, piece.y, 25, false, piece.team === 'white' ? ['#ffd700', '#00e1d9', '#ffffff'] : ['#ff4757', '#ff7675', '#ffffff']);
      this.audio.playLaunch(1.4);
      this.logTelemetry('SOVEREIGN_LAUNCH', `👑 ${piece.team.toUpperCase()} Awakened King launched with sovereign kinetic force!`);
    } else {
      this.audio.playLaunch(powerRatio);
      this.logTelemetry('LAUNCH', `Launched ${piece.team}_${piece.type} at power ${(powerRatio * 100).toFixed(0)}%`);
    }

    // Cap maximum speed
    const speed = Math.hypot(piece.vx, piece.vy);
    const maxSpeed = PHYSICS_CONFIG.MAX_SPEED;
    if (speed > maxSpeed) {
      piece.vx = (piece.vx / speed) * maxSpeed;
      piece.vy = (piece.vy / speed) * maxSpeed;
    }
    piece.inMotion = true;
    piece.hasMoved = true;

    this.spawnLaunchSparks(piece.x, piece.y, angle);
    this.spawnShockwave(piece.x, piece.y, piece.team === 'white' ? '#ffd700' : '#ff4757', 36, 2.5);

    const teamName = piece.team === 'white' ? 'White' : 'Black';
    const pieceName = piece.type.toUpperCase();
    const powerPct = Math.round(powerRatio * 100);
    if (powerRatio > 0.82) {
      this.addCommentary(`High-velocity blast! ${teamName} ${pieceName} unleashed with ${powerPct}% kinetic force!`, 'strike', '🚀');
    } else {
      this.addCommentary(`${teamName} ${pieceName} strikes into combat at ${powerPct}% impulse.`, 'strike', '⚔️');
    }
  }

  /* -------------------------------------------------------------
     Kinetic Particle VFX Themes (v3.3.0)
     Themes: 'sovereign_sparks', 'cosmic_nebula', 'neon_arc', 'void_embers'
  ------------------------------------------------------------- */
  setParticleTheme(theme) {
    const validThemes = ['sovereign_sparks', 'cosmic_nebula', 'neon_arc', 'void_embers'];
    if (validThemes.includes(theme)) {
      this.particleTheme = theme;
      try {
        localStorage.setItem('archess_particle_theme', theme);
      } catch (e) {}
    }
  }

  getParticleThemePalette(theme = null) {
    const t = theme || this.particleTheme || 'sovereign_sparks';
    switch (t) {
      case 'cosmic_nebula':
        return ['#a855f7', '#6366f1', '#06b6d4', '#ec4899', '#c084fc'];
      case 'neon_arc':
        return ['#00f0ff', '#ff0055', '#10b981', '#f43f5e', '#ffffff'];
      case 'void_embers':
        return ['#ef4444', '#f97316', '#eab308', '#7f1d1d', '#451a03'];
      case 'sovereign_sparks':
      default:
        return ['#ffd700', '#fde047', '#f59e0b', '#ffffff', '#fbbf24'];
    }
  }

  spawnParticleBurst(x, y, themeOverride = null, count = 36) {
    const theme = themeOverride || this.particleTheme || 'sovereign_sparks';
    const palette = this.getParticleThemePalette(theme);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * 6.5 + 2.0;
      const shape = theme === 'cosmic_nebula' ? 'nebula'
                  : theme === 'neon_arc' ? 'lightning'
                  : theme === 'void_embers' ? 'ember'
                  : 'star';
      this.particles.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: (theme === 'cosmic_nebula' ? Math.random() * 4.5 + 2.5 : Math.random() * 3.2 + 1.2),
        color: palette[Math.floor(Math.random() * palette.length)],
        alpha: 1,
        life: Math.random() * 0.45 + 0.35,
        shape: shape,
        jitter: theme === 'neon_arc',
        thermalLift: theme === 'void_embers'
      });
    }
  }

  /* -------------------------------------------------------------
     Automated Tactical Match Commentary Stream (Disabled per preference)
  ------------------------------------------------------------- */
  addCommentary(text, type = 'info', icon = '🎙️') {
    // Commentary removed per user request
    return;
  }

  spawnShockwave(x, y, color = '#ffd700', maxRadius = 55, lineWidth = 3.5) {
    this.shockwaves.push({
      x,
      y,
      radius: 4,
      maxRadius,
      color,
      alpha: 1,
      lineWidth
    });
  }

  spawnLaunchSparks(x, y, angle) {
    const palette = this.getParticleThemePalette();
    const theme = this.particleTheme || 'sovereign_sparks';
    const shape = theme === 'cosmic_nebula' ? 'nebula'
                : theme === 'neon_arc' ? 'lightning'
                : theme === 'void_embers' ? 'ember'
                : 'star';
    for (let i = 0; i < 24; i++) {
      const spread = (Math.random() - 0.5) * 1.3;
      const speed = Math.random() * 5 + 1.8;
      this.particles.push({
        x: x,
        y: y,
        vx: -Math.cos(angle + spread) * speed,
        vy: -Math.sin(angle + spread) * speed,
        radius: Math.random() * 3 + 1,
        color: palette[Math.floor(Math.random() * palette.length)],
        alpha: 1,
        life: 0.55,
        shape: shape,
        jitter: theme === 'neon_arc',
        thermalLift: theme === 'void_embers'
      });
    }
  }

  spawnImpactParticles(x, y, count = 20, isCritical = false, customColors = null) {
    const theme = this.particleTheme || 'sovereign_sparks';
    const palette = this.getParticleThemePalette();
    const colors = customColors || (isCritical 
      ? ['#ff3344', '#ffaa00', '#ffffff', ...palette] 
      : palette);
    const shape = theme === 'cosmic_nebula' ? 'nebula'
                : theme === 'neon_arc' ? 'lightning'
                : theme === 'void_embers' ? 'ember'
                : 'star';

    for (let i = 0; i < count; i++) {
      const pAngle = Math.random() * Math.PI * 2;
      const pSpeed = Math.random() * (isCritical ? 7.5 : 4.8) + 1.5;
      this.particles.push({
        x: x,
        y: y,
        vx: Math.cos(pAngle) * pSpeed,
        vy: Math.sin(pAngle) * pSpeed,
        radius: Math.random() * 3.5 + 1.2,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 1,
        life: Math.random() * 0.45 + 0.3,
        shape: shape,
        jitter: theme === 'neon_arc',
        thermalLift: theme === 'void_embers'
      });
    }
  }

  addDamageNumber(x, y, amount, isCritical = false, customColor = null, customText = null) {
    // User requirement: Upon collision, do NOT display any numeric text (-10 etc), just physical effect suggesting collision
    if (!customText) return;
    if (customText.includes('-') || customText.toLowerCase().includes('recoil') || customText.toLowerCase().includes('wall -')) return;

    this.damageNumbers.push({
      x: x + (Math.random() - 0.5) * 15,
      y: y - 18,
      text: customText,
      color: customColor || (isCritical ? '#ff3b4e' : '#ffd700'),
      size: isCritical ? 20 : 15,
      alpha: 1,
      life: 1.2,
      vy: -1.4
    });
  }

  /* -------------------------------------------------------------
     Physics Update & Collision Solver (Sub-stepped Rigid Body + Spin)
  ------------------------------------------------------------- */
  updatePhysics(dt) {
    const layout = this.getBoardLayout();
    const minX = layout.gridOriginX;
    const maxX = layout.gridOriginX + layout.gridSize;
    const minY = layout.gridOriginY;
    const maxY = layout.gridOriginY + layout.gridSize;
    let anyInMotion = false;

    // Anti-tunneling adaptive sub-stepping for ultra-fast launches
    let peakSpeed = 0;
    for (let i = 0; i < this.pieces.length; i++) {
      const q = this.pieces[i];
      if (q.dead || q.immovable) continue;
      const s = Math.hypot(q.vx, q.vy);
      if (s > peakSpeed) peakSpeed = s;
    }
    const subSteps = peakSpeed > 9.5 ? 3 : (peakSpeed > 5.0 ? 2 : 1);
    const subScale = 1 / subSteps;

    // Decay 2D cushion glow pulses once per physics tick
    if (this.cushionFlash2D) {
      ['north', 'south', 'west', 'east'].forEach(side => {
        if (this.cushionFlash2D[side] > 0) {
          this.cushionFlash2D[side] = Math.max(0, this.cushionFlash2D[side] - dt * 3.8);
        }
      });
    }

    for (let _step = 0; _step < subSteps; _step++) {
    // Movement & Wall bouncing
    this.pieces.forEach((p) => {
      if (p.dead) return;

      if (p.immovable) {
        p.vx = 0;
        p.vy = 0;
        p.omega = 0;
        p.x = p.originX;
        p.y = p.originY;
      } else {
        const speed = Math.hypot(p.vx, p.vy);
        if (speed > 0.15) {
          anyInMotion = true;
          p.hasMoved = true;

          // Energy-conserving Magnus curve from angular spin (curves trajectory without adding phantom speed!)
          const omega = p.omega || 0;
          if (Math.abs(omega) > 0.01 && speed > 1.2) {
            const magnus = omega * 0.012 * subScale;
            const perpX = -p.vy / speed;
            const perpY = p.vx / speed;
            const nvx = p.vx + perpX * magnus;
            const nvy = p.vy + perpY * magnus;
            const nSpd = Math.hypot(nvx, nvy) || 1;
            p.vx = (nvx / nSpd) * speed;
            p.vy = (nvy / nSpd) * speed;
          }

          p.x += p.vx * subScale;
          p.y += p.vy * subScale;
          p.spinAngle = (p.spinAngle || 0) + omega * subScale;
          p.omega = omega * Math.pow(0.965, subScale);
          if (this.turnCombo && speed > this.turnCombo.maxSpeed) {
            this.turnCombo.maxSpeed = speed;
          }

          // Store smooth comet trail points for fast-moving pieces
          if (_step === 0 && speed > 2.8) {
            if (!this.cometTrails) this.cometTrails = [];
            this.cometTrails.push({
              x: p.x,
              y: p.y,
              vx: p.vx,
              vy: p.vy,
              r: Math.max(3, (p.radius || 18) * 0.55),
              color: p.team === 'white' ? '#ffd700' : '#ff4757',
              alpha: Math.min(0.45, speed * 0.032),
              life: 0.22
            });
            if (this.cometTrails.length > 56) this.cometTrails.shift();
          }

          // Knight Vaulting Leap Distance Decay
          if (p.isLeaping) {
            p.leapDistTraveled = (p.leapDistTraveled || 0) + speed * subScale;
            if (p.leapDistTraveled >= (p.leapMaxDist || 140)) {
              p.isLeaping = false;
              this.spawnShockwave(p.x, p.y, p.team === 'white' ? '#818cf8' : '#c084fc', 32, 2);
            }
          }

          // Tactical Chess Physics: Anisotropic Corridor Friction
          let currentFriction = this.friction;
          if (p.type === 'bishop') {
            const absVx = Math.abs(p.vx);
            const absVy = Math.abs(p.vy);
            const sumV = absVx + absVy;
            if (sumV > 0.4 && Math.abs(absVx - absVy) / sumV < 0.32) {
              // Diagonal corridor (approx 45, 135, 225, 315 deg): low-drag glide!
              currentFriction = Math.min(0.993, this.friction + 0.015);
            } else {
              currentFriction = this.friction * 0.985;
            }
          } else if (p.type === 'rook') {
            const absVx = Math.abs(p.vx);
            const absVy = Math.abs(p.vy);
            // Pure horizontal or vertical corridor: heavy linear momentum
            if (absVx > absVy * 2.5 || absVy > absVx * 2.5) {
              currentFriction = Math.min(0.991, this.friction + 0.013);
            }
          }

          const stepFriction = Math.pow(currentFriction, subScale);
          p.vx *= stepFriction;
          p.vy *= stepFriction;

          // Particle trail (v3.3.0 theme-aware)
          if (_step === 0 && speed > 3 && Math.random() < 0.45) {
            const theme = this.particleTheme || 'sovereign_sparks';
            const palette = this.getParticleThemePalette();
            const shape = theme === 'cosmic_nebula' ? 'nebula'
                        : theme === 'neon_arc' ? 'lightning'
                        : theme === 'void_embers' ? 'ember'
                        : 'star';
            this.particles.push({
              x: p.x,
              y: p.y,
              vx: (Math.random() - 0.5) * 0.5,
              vy: (Math.random() - 0.5) * 0.5,
              radius: (theme === 'cosmic_nebula' ? Math.random() * 3 + 1.8 : Math.random() * 2 + 1),
              color: palette[Math.floor(Math.random() * palette.length)],
              alpha: 0.5,
              life: 0.35,
              shape: shape,
              jitter: theme === 'neon_arc',
              thermalLift: theme === 'void_embers'
            });
          }

          // Arena Wall Collisions (with Bishop Prism Surge & True Vector Cross-Product Spin/English)
          const isBishop = p.type === 'bishop';
          const bounceCoeff = isBishop ? Math.min(1.15, p.bounce * 1.15) : p.bounce;
          const handleRailBounce = (side, nx, ny) => {
            if (this.turnCombo) this.turnCombo.wallBounces++;
            if (this.cushionFlash2D) this.cushionFlash2D[side] = Math.min(1.0, 0.45 + speed * 0.06);
            // Consistent rigid-body torque from contact vector r = -n*R and wall friction impulse J_t opposite tangential velocity
            const tx = -ny;
            const ty = nx;
            const vTang = p.vx * tx + p.vy * ty;
            const rad = Math.max(12, p.radius || 18);
            const rCrossT = (-nx * rad) * ty - (-ny * rad) * tx; // equals -rad
            p.omega = Math.max(-0.55, Math.min(0.55, (p.omega || 0) * 0.65 - (vTang * rCrossT / (rad * rad)) * 0.28));
            const bounceInt = Math.min(1.4, speed / 5.5);
            if (this.engine3d && typeof this.engine3d.onWallBounce === 'function') {
              this.engine3d.onWallBounce(side, p.x, p.y, bounceInt);
            }
            if (isBishop) {
              // Strictly cap boosted Bishop reflection speed within physical arena maximum
              const bSpd = Math.hypot(p.vx, p.vy);
              if (bSpd > PHYSICS_CONFIG.MAX_SPEED) {
                p.vx = (p.vx / bSpd) * PHYSICS_CONFIG.MAX_SPEED;
                p.vy = (p.vy / bSpd) * PHYSICS_CONFIG.MAX_SPEED;
              }
              this.spawnImpactParticles(p.x, p.y, 10, false, ['#38bdf8', '#c084fc', '#ffffff']);
              this.logTelemetry('PRISM_SURGE', 'Bishop gained +15% Prism Surge on wall reflection!');
            }
            this.audio.playBounce(bounceInt);
            if (speed > 4.2) {
              this.addCommentary(`Kinetic rebound! ${p.team.toUpperCase()} ${p.type.toUpperCase()} ricochets off ${side} cushion!`, 'rebound', '⚡');
            }
          };

          if (p.x - p.radius < minX) {
            p.x = minX + p.radius;
            p.vx = Math.abs(p.vx) * bounceCoeff;
            handleRailBounce('west', 1, 0);
          } else if (p.x + p.radius > maxX) {
            p.x = maxX - p.radius;
            p.vx = -Math.abs(p.vx) * bounceCoeff;
            handleRailBounce('east', -1, 0);
          }

          if (p.y - p.radius < minY) {
            p.y = minY + p.radius;
            p.vy = Math.abs(p.vy) * bounceCoeff;
            if (p.type === 'pawn' && p.team === 'white' && !p.promoted) {
              // Only counts if outside the King's fortress wall zone
              const enemyKing = this.pieces.find(k => !k.dead && k.team === 'black' && k.type === 'king');
              const wallBoundary = (enemyKing && enemyKing.wallActive && enemyKing.wallHp > 0) ? ((enemyKing.wallHalf || layout.sqSize * 0.47) + p.radius + 8) : 0;
              const distToKing = enemyKing ? Math.hypot(p.x - enemyKing.x, p.y - enemyKing.y) : 999;
              if (distToKing > wallBoundary) {
                p.hitBackCushionDuringTurn = true;
              }
            }
            handleRailBounce('north', 0, 1);
          } else if (p.y + p.radius > maxY) {
            p.y = maxY - p.radius;
            p.vy = -Math.abs(p.vy) * bounceCoeff;
            if (p.type === 'pawn' && p.team === 'black' && !p.promoted) {
              // Only counts if outside the King's fortress wall zone
              const enemyKing = this.pieces.find(k => !k.dead && k.team === 'white' && k.type === 'king');
              const wallBoundary = (enemyKing && enemyKing.wallActive && enemyKing.wallHp > 0) ? ((enemyKing.wallHalf || layout.sqSize * 0.47) + p.radius + 8) : 0;
              const distToKing = enemyKing ? Math.hypot(p.x - enemyKing.x, p.y - enemyKing.y) : 999;
              if (distToKing > wallBoundary) {
                p.hitBackCushionDuringTurn = true;
              }
            }
            handleRailBounce('south', 0, -1);
          }
        } else {
          p.vx = 0;
          p.vy = 0;
          p.omega = (p.omega || 0) * Math.pow(0.86, subScale);
          if (Math.abs(p.omega) < 0.005) p.omega = 0;
          p.inMotion = false;
        }
      }

      if (_step === 0) {
        if (p.hitFlash > 0) p.hitFlash -= dt * 3;
        if (p.wallHitFlash > 0) p.wallHitFlash -= dt * 3;
      }
    });

    // King Fortress Square Wall Collisions (Fits exact chessboard square, absorbs damage, and inflicts recoil on attacker)
    this.pieces.forEach((attacker) => {
      if (attacker.dead || attacker.type === 'king') return;
      const speed = Math.hypot(attacker.vx, attacker.vy);
      if (speed <= 0.15) return;

      this.pieces.forEach((king) => {
        if (king.dead || king.type !== 'king') return;

        // If King's Fortress Wall is active (fits exact chessboard square tile)
        if (king.wallActive && king.wallHp > 0) {
          const half = king.wallHalf || Math.round(layout.sqSize * 0.47);
          const minBoxX = king.x - half;
          const maxBoxX = king.x + half;
          const minBoxY = king.y - half;
          const maxBoxY = king.y + half;

          const closestX = Math.max(minBoxX, Math.min(attacker.x, maxBoxX));
          const closestY = Math.max(minBoxY, Math.min(attacker.y, maxBoxY));
          const cdx = attacker.x - closestX;
          const cdy = attacker.y - closestY;
          const dist = Math.hypot(cdx, cdy);

          if (dist < attacker.radius) {
            let nx = 0, ny = 0;
            if (dist > 0.001) {
              nx = cdx / dist;
              ny = cdy / dist;
            } else {
              const dLeft = Math.abs(attacker.x - minBoxX);
              const dRight = Math.abs(maxBoxX - attacker.x);
              const dTop = Math.abs(attacker.y - minBoxY);
              const dBtm = Math.abs(maxBoxY - attacker.y);
              const minD = Math.min(dLeft, dRight, dTop, dBtm);
              if (minD === dLeft) { nx = -1; ny = 0; }
              else if (minD === dRight) { nx = 1; ny = 0; }
              else if (minD === dTop) { nx = 0; ny = -1; }
              else { nx = 0; ny = 1; }
            }

            // Reposition attacker outside square wall perimeter
            attacker.x = closestX + nx * attacker.radius;
            attacker.y = closestY + ny * attacker.radius;

            // Enemy impact against King's wall
            if (attacker.team !== king.team) {
              const rvx = attacker.vx;
              const rvy = attacker.vy;
              const velAlongNormal = rvx * nx + rvy * ny;

              if (velAlongNormal < 0) {
                if (attacker.type === 'pawn') {
                  attacker.hitBackCushionDuringTurn = false;
                }
                // True specular reflection off fortress wall normal (away from wall, preserving glancing tangent!)
                const impactSpeed = Math.abs(velAlongNormal);
                const bounce = Math.max(0.68, attacker.bounce);
                attacker.vx = rvx - (1 + bounce) * velAlongNormal * nx;
                attacker.vy = rvy - (1 + bounce) * velAlongNormal * ny;
                const rebSpd = Math.hypot(attacker.vx, attacker.vy);
                if (rebSpd > PHYSICS_CONFIG.MAX_SPEED) {
                  attacker.vx = (attacker.vx / rebSpd) * PHYSICS_CONFIG.MAX_SPEED;
                  attacker.vy = (attacker.vy / rebSpd) * PHYSICS_CONFIG.MAX_SPEED;
                }
                // Tangential spin transfer from fortress wall graze
                const wtx = -ny, wty = nx;
                const vTangW = rvx * wtx + rvy * wty;
                attacker.omega = Math.max(-0.55, Math.min(0.55, (attacker.omega || 0) * 0.65 + (vTangW / Math.max(12, attacker.radius)) * 0.25));

                // Wall takes normal-weighted kinetic damage (glancing taps hurt far less than head-on rams)
                const wallDamage = Math.max(8, Math.round(impactSpeed * PHYSICS_CONFIG.WALL_DAMAGE_MULTIPLIER * attacker.mass));
                king.wallHp -= wallDamage;
                king.wallHitFlash = 1.0;
                this.screenShake = Math.min(10, 3 + impactSpeed * 0.7);
                this.totalImpacts++;

                // Attacker takes proportional recoil self-damage from ramming reinforced fortress
                const recoilDmg = Math.max(1, Math.round(wallDamage * PHYSICS_CONFIG.WALL_RECOIL_RATIO + impactSpeed * 0.45));
                attacker.hp = Math.max(0, attacker.hp - recoilDmg);
                attacker.hitFlash = 1.0;

                this.audio.playImpact(impactSpeed / 4.5, attacker.mass);
                this.spawnImpactParticles(attacker.x, attacker.y, 18, false, ['#00e1d9', '#67e8f9', '#ffd700', '#ffffff']);
                this.spawnShockwave(attacker.x, attacker.y, '#00e1d9', 46, 3);
                this.addDamageNumber(king.x, king.y - half, wallDamage, false, '#00e1d9', `WALL -${wallDamage}`);
                this.addDamageNumber(attacker.x, attacker.y, recoilDmg, false, '#f87171', `RECOIL -${recoilDmg}`);

                this.logTelemetry('FORTRESS_WALL_HIT', `${attacker.team.toUpperCase()} ${attacker.type.toUpperCase()} struck ${king.team.toUpperCase()} King's Fortress Wall! -${wallDamage} HP [${Math.max(0, Math.round(king.wallHp))}/${king.maxWallHp}] | Attacker Recoil: -${recoilDmg} HP`);
                this.addCommentary(`Bulkhead under fire! ${attacker.team.toUpperCase()} ${attacker.type.toUpperCase()} inflicts ${wallDamage} DMG on ${king.team.toUpperCase()} Citadel Wall (${Math.max(0, Math.round(king.wallHp))}/${king.maxWallHp} HP).`, 'breach', '🛡️');

                // Check if attacker dies from recoil
                if (attacker.hp <= 0 && !attacker.dead) {
                  attacker.dead = true;
                  attacker.hp = 0;
                  attacker.vx = 0;
                  attacker.vy = 0;
                  attacker.inMotion = false;
                  this.triggerSloMo(0.60, 0.22);
                  if (this.engine3d && typeof this.engine3d.triggerZoomPunch === 'function') {
                    this.engine3d.triggerZoomPunch(1.1);
                  }
                  this.audio.playShatter();
                  this.spawnImpactParticles(attacker.x, attacker.y, 28, true);
                  this.spawnShockwave(attacker.x, attacker.y, '#f87171', 65, 4);
                  this.addDamageNumber(attacker.x, attacker.y, 0, true, '#ff3b4e', 'SHATTERED!');
                  if (!this.capturedPieces) this.capturedPieces = { white: [], black: [] };
                  this.capturedPieces[attacker.team].push(attacker.type);
                  if (this.onPieceCaptured) this.onPieceCaptured(attacker.team, attacker.type, this.getMaterialDiff());
                  this.logTelemetry('ELIMINATION', `[!] ${attacker.team.toUpperCase()} ${attacker.type.toUpperCase()} shattered from recoil impact against the King's Fortress Wall!`);
                  this.checkSovereignAwakening();
                }

                // Check if King's wall collapses
                if (king.wallHp <= 0) {
                  king.wallActive = false;
                  king.wallHp = 0;
                  this.triggerSloMo(0.75, 0.18);
                  if (this.engine3d && typeof this.engine3d.triggerZoomPunch === 'function') {
                    this.engine3d.triggerZoomPunch(1.5);
                  }
                  this.audio.playShatter();
                  this.spawnImpactParticles(king.x, king.y, 55, true, ['#00e1d9', '#ffd700', '#ff3b4e', '#ffffff']);
                  this.spawnShockwave(king.x, king.y, '#ff3b4e', 90, 5);
                  this.screenShake = 16;
                  this.addDamageNumber(king.x, king.y - king.radius * 1.5, 0, true, '#ff3b4e', 'WALL BREACHED!');
                  this.logTelemetry('FORTRESS_BREACH', `[CRITICAL BREACH] ${king.team.toUpperCase()} King's Fortress Wall has collapsed! Citadel is now vulnerable!`);
                  this.addCommentary(`🚨 CITADEL BREACHED! ${king.team.toUpperCase()} King's Fortress Wall destroyed! The Sovereign is exposed!`, 'breach', '💥');
                }
              }
            } else {
              // Friendly piece soft cushion bounce off wall
              const velAlongNormal = attacker.vx * nx + attacker.vy * ny;
              if (velAlongNormal < 0) {
                attacker.vx -= velAlongNormal * nx * 1.2;
                attacker.vy -= velAlongNormal * ny * 1.2;
              }
            }
          }
        }
      });
    });

    // Tactical Deployable Indestructible Wall Collisions (Obstacles that reflect all non-leaping pieces)
    if (this.deployables && this.deployables.length > 0) {
      this.pieces.forEach((piece) => {
        if (piece.dead) return;
        if (piece.type === 'knight' && piece.isLeaping) return; // Knights vault over walls!

        this.deployables.forEach((w) => {
          if (!w.active || w.type !== 'wall') return;

          // User requirement: Walls are permanent blocker to OPPONENT piece, NOT to self piece!
          // Friendly pieces can move freely through their own team's walls!
          if (piece.team === w.team) return;

          const half = w.half || Math.round(layout.sqSize * 0.47);
          const minBoxX = w.x - half;
          const maxBoxX = w.x + half;
          const minBoxY = w.y - half;
          const maxBoxY = w.y + half;

          const closestX = Math.max(minBoxX, Math.min(piece.x, maxBoxX));
          const closestY = Math.max(minBoxY, Math.min(piece.y, maxBoxY));
          const cdx = piece.x - closestX;
          const cdy = piece.y - closestY;
          const dist = Math.hypot(cdx, cdy);

          if (dist < piece.radius) {
            let nx = 0, ny = 0;
            if (dist > 0.001) {
              nx = cdx / dist;
              ny = cdy / dist;
            } else {
              const dLeft = Math.abs(piece.x - minBoxX);
              const dRight = Math.abs(maxBoxX - piece.x);
              const dTop = Math.abs(piece.y - minBoxY);
              const dBtm = Math.abs(maxBoxY - piece.y);
              const minD = Math.min(dLeft, dRight, dTop, dBtm);
              if (minD === dLeft) { nx = -1; ny = 0; }
              else if (minD === dRight) { nx = 1; ny = 0; }
              else if (minD === dTop) { nx = 0; ny = -1; }
              else { nx = 0; ny = 1; }
            }

            piece.x = closestX + nx * piece.radius;
            piece.y = closestY + ny * piece.radius;

            const velAlongNormal = piece.vx * nx + piece.vy * ny;
            if (velAlongNormal < 0) {
              const impactSpeed = Math.abs(velAlongNormal);
              const bounce = Math.max(0.72, piece.bounce || 0.65);
              piece.vx -= (1 + bounce) * velAlongNormal * nx;
              piece.vy -= (1 + bounce) * velAlongNormal * ny;
              const pSpd = Math.hypot(piece.vx, piece.vy);
              if (pSpd > PHYSICS_CONFIG.MAX_SPEED) {
                piece.vx = (piece.vx / pSpd) * PHYSICS_CONFIG.MAX_SPEED;
                piece.vy = (piece.vy / pSpd) * PHYSICS_CONFIG.MAX_SPEED;
              }
              const dtx = -ny, dty = nx;
              const dvTang = piece.vx * dtx + piece.vy * dty;
              piece.omega = Math.max(-0.55, Math.min(0.55, (piece.omega || 0) * 0.65 + (dvTang / Math.max(12, piece.radius || 18)) * 0.22));
              if (this.turnCombo) this.turnCombo.wallBounces++;

              if (impactSpeed > 0.6) {
                this.audio.playImpact(Math.min(1.0, impactSpeed / 4.0), piece.mass);
                this.spawnImpactParticles(piece.x, piece.y, 10, false, ['#38bdf8', '#818cf8', '#ffffff']);
                this.screenShake = Math.max(this.screenShake, Math.min(6, impactSpeed * 0.5));
              }
            }
          }
        });
      });

      // Tactical Deployable Landmine Proximity & Detonation
      this.deployables.forEach((m) => {
        if (!m.active || m.type !== 'mine') return;

        for (const p of this.pieces) {
          if (p.dead) continue;
          if (p.type === 'knight' && p.isLeaping) continue; // Leaping knight vaults over mine

          const dist = Math.hypot(p.x - m.x, p.y - m.y);
          const triggerDist = p.radius + m.radius * 0.72;

          if (dist < triggerDist) {
            this.detonateMine(m, p);
            break;
          }
        }
      });
    }

    // Pairwise Piece-to-Piece Collisions
    for (let i = 0; i < this.pieces.length; i++) {
      const p1 = this.pieces[i];
      if (p1.dead) continue;
      for (let j = i + 1; j < this.pieces.length; j++) {
        const p2 = this.pieces[j];
        if (p2.dead) continue;

        // While a King's wall is active, piece collisions with that King are handled by the wall perimeter solver above
        if ((p1.type === 'king' && p1.wallActive && p1.wallHp > 0) || (p2.type === 'king' && p2.wallActive && p2.wallHp > 0)) {
          continue;
        }

        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const dist = Math.hypot(dx, dy);
        const minDist = p1.radius + p2.radius;

        if (dist < minDist) {
          // Tactical Chess: Knight Vaulting Leap phases over first obstacle piece!
          if (p1.isLeaping && !p1.leapHasHopped) {
            p1.leapHasHopped = true;
            p1.isLeaping = false;
            this.spawnImpactParticles(p1.x, p1.y, 16, false, ['#818cf8', '#c084fc', '#ffffff']);
            this.spawnShockwave(p1.x, p1.y, '#818cf8', 42, 2.5);
            this.logTelemetry('KNIGHT_LEAP', `♞ ${p1.team.toUpperCase()} Knight vaulted cleanly over ${p2.team} ${p2.type}!`);
            this.addDamageNumber(p1.x, p1.y - p1.radius * 1.3, 0, false, '#818cf8', 'VAULT LEAP!');
            this.audio.playBounce();
            continue;
          }
          if (p2.isLeaping && !p2.leapHasHopped) {
            p2.leapHasHopped = true;
            p2.isLeaping = false;
            this.spawnImpactParticles(p2.x, p2.y, 16, false, ['#818cf8', '#c084fc', '#ffffff']);
            this.spawnShockwave(p2.x, p2.y, '#818cf8', 42, 2.5);
            this.logTelemetry('KNIGHT_LEAP', `♞ ${p2.team.toUpperCase()} Knight vaulted cleanly over ${p1.team} ${p1.type}!`);
            this.addDamageNumber(p2.x, p2.y - p2.radius * 1.3, 0, false, '#818cf8', 'VAULT LEAP!');
            this.audio.playBounce();
            continue;
          }

          // Deterministic normal fallback when centers coincide (prevents permanently glued pieces!)
          const nx = dist > 0.001 ? (dx / dist) : 1;
          const ny = dist > 0.001 ? (dy / dist) : 0;
          const overlap = minDist - Math.max(0, dist);

          // Mass-weighted positional separation (respecting immovable Citadel King anchors)
          if (p1.immovable) {
            p2.x += nx * overlap;
            p2.y += ny * overlap;
          } else if (p2.immovable) {
            p1.x -= nx * overlap;
            p1.y -= ny * overlap;
          } else {
            const invM1 = 1 / Math.max(0.2, p1.mass);
            const invM2 = 1 / Math.max(0.2, p2.mass);
            const invSum = invM1 + invM2;
            p1.x -= nx * overlap * (invM1 / invSum);
            p1.y -= ny * overlap * (invM1 / invSum);
            p2.x += nx * overlap * (invM2 / invSum);
            p2.y += ny * overlap * (invM2 / invSum);
          }

          // Keep separated pieces strictly inside arena cushions (prevents wall clipping when pinned)
          if (!p1.immovable) {
            p1.x = Math.max(minX + p1.radius, Math.min(maxX - p1.radius, p1.x));
            p1.y = Math.max(minY + p1.radius, Math.min(maxY - p1.radius, p1.y));
          }
          if (!p2.immovable) {
            p2.x = Math.max(minX + p2.radius, Math.min(maxX - p2.radius, p2.x));
            p2.y = Math.max(minY + p2.radius, Math.min(maxY - p2.radius, p2.y));
          }

          // Capture PRE-IMPACT velocities for physically accurate striker/defender attribution
          const preVx1 = p1.vx;
          const preVy1 = p1.vy;
          const preVx2 = p2.vx;
          const preVy2 = p2.vy;
          const preSpeed1 = Math.hypot(preVx1, preVy1);
          const preSpeed2 = Math.hypot(preVx2, preVy2);

          // Impulse transfer (normal + Coulomb tangential friction spin)
          const rvx = preVx2 - preVx1;
          const rvy = preVy2 - preVy1;
          const velAlongNormal = rvx * nx + rvy * ny;

          if (velAlongNormal < 0) {
            const restitution = Math.min(p1.bounce, p2.bounce);
            const invM1 = p1.immovable ? 0 : (1 / Math.max(0.2, p1.mass));
            const invM2 = p2.immovable ? 0 : (1 / Math.max(0.2, p2.mass));
            const impulseScalar = -(1 + restitution) * velAlongNormal / (invM1 + invM2 || 1);

            if (p1.immovable) {
              p1.vx = 0;
              p1.vy = 0;
              p2.vx += (impulseScalar / p2.mass) * nx;
              p2.vy += (impulseScalar / p2.mass) * ny;
            } else if (p2.immovable) {
              p2.vx = 0;
              p2.vy = 0;
              p1.vx -= (impulseScalar / p1.mass) * nx;
              p1.vy -= (impulseScalar / p1.mass) * ny;
            } else {
              p1.vx -= (impulseScalar / p1.mass) * nx;
              p1.vy -= (impulseScalar / p1.mass) * ny;
              p2.vx += (impulseScalar / p2.mass) * nx;
              p2.vy += (impulseScalar / p2.mass) * ny;
            }

            // Coulomb tangential friction transfers realistic angular spin on glancing blows
            const tx = -ny;
            const ty = nx;
            const velAlongTangent = rvx * tx + rvy * ty;
            const mu = 0.28;
            const jt = Math.max(-mu * Math.abs(impulseScalar), Math.min(mu * Math.abs(impulseScalar), -velAlongTangent / (invM1 + invM2 || 1)));
            if (!p1.immovable) {
              p1.vx -= jt * invM1 * tx * 0.35;
              p1.vy -= jt * invM1 * ty * 0.35;
              p1.omega = (p1.omega || 0) + (jt / Math.max(12, p1.radius || 18)) * 0.9;
            }
            if (!p2.immovable) {
              p2.vx += jt * invM2 * tx * 0.35;
              p2.vy += jt * invM2 * ty * 0.35;
              p2.omega = (p2.omega || 0) - (jt / Math.max(12, p2.radius || 18)) * 0.9;
            }

            const relativeSpeed = Math.hypot(rvx, rvy);
            if (relativeSpeed > 0.8) {
              // Damage opposing team
              if (p1.team !== p2.team) {
                const impactX = (p1.x + p2.x) / 2;
                const impactY = (p1.y + p2.y) / 2;

                // Physically accurate striker vs defender using PRE-IMPACT velocity!
                let striker = p1;
                let defender = p2;
                let strikerPreVx = preVx1;
                let strikerPreVy = preVy1;
                let strikerPreSpd = preSpeed1;
                if (preSpeed2 > preSpeed1) {
                  striker = p2;
                  defender = p1;
                  strikerPreVx = preVx2;
                  strikerPreVy = preVy2;
                  strikerPreSpd = preSpeed2;
                }

                // Rook Siege Breaker: ONLY when Rook is the actual striker slamming a lighter piece!
                let damageMulti = 1.0;
                if (striker.type === 'rook' && defender.mass < striker.mass) {
                  damageMulti = PHYSICS_CONFIG.ROOK_SIEGE_MULTIPLIER;
                  // Realistic heavy follow-through (retains 55% momentum instead of dead-stopping)
                  striker.vx *= 0.55;
                  striker.vy *= 0.55;
                }

                // Directness of collision along impact normal (using pre-impact velocity!)
                const normalImpactSpeed = Math.abs(velAlongNormal);
                const effectiveSpeed = 0.25 * relativeSpeed + 0.75 * normalImpactSpeed;
                const directness = Math.min(1.0, Math.abs(strikerPreVx * nx + strikerPreVy * ny) / (strikerPreSpd || 1));
                // Glancing strikes (>40 deg off center) reduce attacker recoil self-damage up to 70%
                const recoilFactor = 0.25 + 0.75 * Math.pow(directness, 2);

                // Check if defender is Braced (Phalanx Defense by adjacent friendly allies)
                const isDefenderBraced = defender.isBraced && defender.type !== 'king';

                // Primary impact damage scales with true normal impact speed (grazes chip; dead-center slams devastate)
                let primaryDamage = Math.max(4, Math.round(effectiveSpeed * 3.6 * striker.mass * damageMulti * (isDefenderBraced ? 0.75 : 1.0)));

                // Recoil self-damage taken by striker (heavily mitigated on glancing/flank strikes)
                let recoilDamage = Math.max(1, Math.round(effectiveSpeed * 1.1 * defender.mass * recoilFactor));

                if (isDefenderBraced) {
                  this.addDamageNumber(defender.x, defender.y - defender.radius * 1.3, 0, false, '#00e1d9', 'PHALANX BRACED');
                }

                // Queen Supernova Discharge: ONLY when the Queen is the high-velocity striker!
                if (striker.type === 'queen' && normalImpactSpeed > PHYSICS_CONFIG.QUEEN_SUPERNOVA_THRESHOLD) {
                  primaryDamage += PHYSICS_CONFIG.QUEEN_SUPERNOVA_BONUS_DAMAGE;
                  this.screenShake = 12;
                  this.triggerSloMo(0.55, 0.20);
                  if (this.engine3d && typeof this.engine3d.triggerZoomPunch === 'function') {
                    this.engine3d.triggerZoomPunch(1.2);
                  }
                  this.spawnImpactParticles(impactX, impactY, 35, true);
                  this.logTelemetry('SUPERNOVA', 'Queen discharged Supernova blast on high-velocity strike!');
                }

                // Awakened King Sovereign Strike: crushing momentum & concussive retribution wave
                if (striker.type === 'king' && striker.awakened) {
                  const sovereign = striker;
                  primaryDamage = Math.max(35, Math.round(primaryDamage * 1.5));
                  this.screenShake = 15;
                  this.triggerSloMo(0.65, 0.18);
                  if (this.engine3d && typeof this.engine3d.triggerZoomPunch === 'function') {
                    this.engine3d.triggerZoomPunch(1.3);
                  }
                  this.spawnImpactParticles(impactX, impactY, 35, true, sovereign.team === 'white' ? ['#ffd700', '#00e1d9'] : ['#ff4757', '#ff7675']);
                  this.logTelemetry('SOVEREIGN_STRIKE', `👑 ${sovereign.team.toUpperCase()} Awakened King landed crushing Sovereign Strike (-${primaryDamage} HP)!`);
                }

                // King Bastion Aura: friendly pawns near King take 35% less damage
                if (defender.type === 'pawn') {
                  const friendlyKing = this.pieces.find(k => !k.dead && k.team === defender.team && k.type === 'king');
                  if (friendlyKing && Math.hypot(friendlyKing.x - defender.x, friendlyKing.y - defender.y) < PHYSICS_CONFIG.BASTION_AURA_RANGE) {
                    primaryDamage = Math.round(primaryDamage * PHYSICS_CONFIG.BASTION_DAMAGE_REDUCTION);
                    this.logTelemetry('BASTION_AURA', `${defender.team.toUpperCase()} Pawn protected by King's Bastion Aura (-35% dmg)!`);
                  }
                }
                if (striker.type === 'pawn') {
                  const friendlyKing = this.pieces.find(k => !k.dead && k.team === striker.team && k.type === 'king');
                  if (friendlyKing && Math.hypot(friendlyKing.x - striker.x, friendlyKing.y - striker.y) < PHYSICS_CONFIG.BASTION_AURA_RANGE) {
                    recoilDamage = Math.round(recoilDamage * PHYSICS_CONFIG.BASTION_DAMAGE_REDUCTION);
                  }
                }

                // Knight Shockwave (mass-scaled, bounded to MAX_SPEED, respects immovable/fortified Kings)
                if (striker.type === 'knight' && normalImpactSpeed > 1.5) {
                  let knockbackCount = 0;

                  this.pieces.forEach(target => {
                    if (target.dead || target.team !== defender.team || target === defender) return;
                    if (target.immovable || (target.type === 'king' && target.wallActive && target.wallHp > 0)) return;
                    const tdx = target.x - impactX;
                    const tdy = target.y - impactY;
                    const tDist = Math.hypot(tdx, tdy);
                    if (tDist < PHYSICS_CONFIG.KNIGHT_SHOCKWAVE_RANGE && tDist > 1) {
                      const impulse = (((PHYSICS_CONFIG.KNIGHT_SHOCKWAVE_RANGE - tDist) / PHYSICS_CONFIG.KNIGHT_SHOCKWAVE_RANGE) * PHYSICS_CONFIG.KNIGHT_SHOCKWAVE_IMPULSE) / Math.sqrt(Math.max(0.5, target.mass));
                      target.vx += (tdx / tDist) * impulse;
                      target.vy += (tdy / tDist) * impulse;
                      const tSpd = Math.hypot(target.vx, target.vy);
                      if (tSpd > PHYSICS_CONFIG.MAX_SPEED) {
                        target.vx = (target.vx / tSpd) * PHYSICS_CONFIG.MAX_SPEED;
                        target.vy = (target.vy / tSpd) * PHYSICS_CONFIG.MAX_SPEED;
                      }
                      knockbackCount++;
                    }
                  });

                  if (knockbackCount > 0) {
                    this.logTelemetry('SHOCKWAVE', `Knight triggered Shockwave! Knocks back ${knockbackCount} enemy units.`);
                    this.spawnImpactParticles(impactX, impactY, 18, false);
                  }
                }

                // Clamp post-collision speeds cleanly inside arena physical limit
                [p1, p2].forEach(pp => {
                  if (!pp.immovable) {
                    const ps = Math.hypot(pp.vx, pp.vy);
                    if (ps > PHYSICS_CONFIG.MAX_SPEED) {
                      pp.vx = (pp.vx / ps) * PHYSICS_CONFIG.MAX_SPEED;
                      pp.vy = (pp.vy / ps) * PHYSICS_CONFIG.MAX_SPEED;
                    }
                  }
                });

                const isCritical = normalImpactSpeed > 5.8 || damageMulti > 1.5;
                defender.hp = Math.max(0, defender.hp - primaryDamage);
                striker.hp = Math.max(0, striker.hp - recoilDamage);
                defender.hitFlash = 1;
                striker.hitFlash = 1;

                if (striker.team === 'white') this.whiteDamage += primaryDamage;
                else this.blackDamage += primaryDamage;

                if (!this.pieceDamageDealt) this.pieceDamageDealt = {};
                if (!this.pieceKills) this.pieceKills = {};
                const strikerKey = striker.id || `${striker.team}_${striker.type}`;
                this.pieceDamageDealt[strikerKey] = (this.pieceDamageDealt[strikerKey] || 0) + primaryDamage;

                this.addDamageNumber(defender.x, defender.y, primaryDamage, isCritical);
                this.addDamageNumber(striker.x, striker.y, recoilDamage, false, '#f87171', `RECOIL -${recoilDamage}`);

                this.screenShake = isCritical ? 9 : Math.max(this.screenShake, 3.5);
                if (this.turnCombo) {
                  this.turnCombo.hits++;
                  if (this.turnCombo.wallBounces >= 2) {
                    this.emitStyleCallout('RICOCHET MASTER!', 'cyan', 'ricochet');
                    if (this.audio && this.audio.playComboChime) this.audio.playComboChime(4);
                  } else if (this.turnCombo.wallBounces === 1) {
                    this.emitStyleCallout('BANK SHOT!', 'cyan', 'bank');
                    if (this.audio && this.audio.playComboChime) this.audio.playComboChime(2);
                  } else if (this.turnCombo.hits === 2) {
                    this.emitStyleCallout('DOUBLE CAROM!', 'gold', 'carom2');
                    if (this.audio && this.audio.playComboChime) this.audio.playComboChime(3);
                  } else if (this.turnCombo.hits >= 3) {
                    this.emitStyleCallout('CHAIN REACTION!', 'crimson', 'carom3');
                    if (this.audio && this.audio.playComboChime) this.audio.playComboChime(5);
                  } else if (damageMulti > 1.5 && relativeSpeed > 4.2) {
                    this.emitStyleCallout('SIEGE CRUSH!', 'gold', 'siege');
                  } else if (directness < 0.58 && relativeSpeed > 4.0) {
                    this.emitStyleCallout('SURGICAL FLANK!', 'cyan', 'flank');
                  }
                }
                if (isCritical) {
                  this.triggerHitStop(0.052, true);
                  this.triggerSloMo(0.48, 0.26);
                  if (this.engine3d && typeof this.engine3d.triggerZoomPunch === 'function') {
                    this.engine3d.triggerZoomPunch(1.1);
                  }
                } else if (relativeSpeed > 4.0) {
                  this.triggerHitStop(0.026, false);
                }
                const impactColorHex = isCritical ? 0xff4757 : (striker.team === 'white' ? 0xffd700 : 0xff4757);
                if (this.engine3d && typeof this.engine3d.onPieceImpact === 'function') {
                  this.engine3d.onPieceImpact(impactX, impactY, Math.min(1.6, relativeSpeed / 4.2), isCritical, impactColorHex);
                }
                this.spawnShockwave(impactX, impactY, isCritical ? '#ffd700' : (striker.team === 'white' ? '#ffd700' : '#ff4757'), isCritical ? 65 : 42, isCritical ? 4 : 2.5);
                this.totalImpacts++;
                this.audio.playImpact(relativeSpeed / 6, Math.max(striker.mass, defender.mass));

                this.logTelemetry('COLLISION', `${striker.team}_${striker.type} struck ${defender.team}_${defender.type} | Dmg: -${primaryDamage} HP | Recoil: -${recoilDamage} HP | RelSpeed: ${relativeSpeed.toFixed(1)}`);
                if (isCritical) {
                  this.addCommentary(`CRITICAL IMPACT! ${striker.team.toUpperCase()} ${striker.type.toUpperCase()} inflicts ${primaryDamage} DMG on ${defender.team.toUpperCase()} ${defender.type.toUpperCase()}!`, 'strike', '💥');
                } else {
                  this.addCommentary(`Direct hit! ${striker.team.toUpperCase()} ${striker.type.toUpperCase()} strikes ${defender.team.toUpperCase()} ${defender.type.toUpperCase()} for ${primaryDamage} DMG.`, 'strike', '⚔️');
                }

                // Death checks
                [p1, p2].forEach(p => {
                  if (p.hp <= 0 && !p.dead) {
                    p.dead = true;
                    p.hp = 0;
                    p.vx = 0;
                    p.vy = 0;
                    p.inMotion = false;
                    this.triggerHitStop(0.068, true);
                    this.triggerSloMo(0.60, 0.22);
                    if (this.engine3d && typeof this.engine3d.triggerZoomPunch === 'function') {
                      this.engine3d.triggerZoomPunch(1.0);
                    }
                    if (!this.firstBloodAwarded) {
                      this.firstBloodAwarded = true;
                      this.emitStyleCallout('FIRST BLOOD!', 'crimson', 'first_blood');
                    } else if (this.turnCombo) {
                      this.turnCombo.eliminations++;
                      if (this.turnCombo.eliminations === 2) {
                        this.emitStyleCallout('DOUBLE ELIMINATION!', 'crimson', 'dbl_elim');
                      } else if (this.turnCombo.eliminations >= 3) {
                        this.emitStyleCallout('UNSTOPPABLE!', 'crimson', 'unstoppable');
                      }
                    }
                    if (this.audio && this.audio.playComboChime) this.audio.playComboChime(6);
                    if (p === defender) {
                      const sKey = striker.id || `${striker.team}_${striker.type}`;
                      this.pieceKills[sKey] = (this.pieceKills[sKey] || 0) + 1;
                    }

                    // Check if a Pawn scored a lethal takedown against an enemy non-pawn officer
                    const killer = (p === defender ? striker : defender);
                    if (killer && killer.type === 'pawn' && p.type !== 'pawn' && killer.team !== p.team) {
                      killer.killedNonPawn = true;
                      killer.nonPawnKills = (killer.nonPawnKills || 0) + 1;
                      this.spawnImpactParticles(killer.x, killer.y, 25, true, ['#ffd700', '#ffffff', '#00e1d9']);
                      this.spawnShockwave(killer.x, killer.y, '#ffd700', 48, 3);
                      this.addDamageNumber(killer.x, killer.y - killer.radius * 1.5, 0, true, '#ffd700', '★ VETERAN PAWN!');
                      this.logTelemetry('PAWN_VETERAN', `🎖️ ${killer.team.toUpperCase()} Pawn vanquished enemy ${p.type.toUpperCase()} and attained VETERAN status! Eligible for Queen ascension at back cushion.`);
                      this.addCommentary(`🎖️ VETERAN HONORS! ${killer.team.toUpperCase()} Pawn vanquished an enemy ${p.type.toUpperCase()} and earned Veteran Ascension status!`, 'strike', '🎖️');
                    }
                    this.spawnImpactParticles(p.x, p.y, 35, true);
                    this.spawnShockwave(p.x, p.y, p.team === 'white' ? '#ffd700' : '#ff3b4e', 75, 4.5);
                    this.audio.playShatter();
                    if (!this.capturedPieces) this.capturedPieces = { white: [], black: [] };
                    this.capturedPieces[p.team].push(p.type);
                    if (this.onPieceCaptured) {
                      this.onPieceCaptured(p.team, p.type, this.getMaterialDiff());
                    }
                    this.logTelemetry('ELIMINATION', `[!] ${p.team.toUpperCase()} ${p.type.toUpperCase()} shattered and removed from board.`);
                    this.addCommentary(`SHATTERED! ${p.team.toUpperCase()} ${p.type.toUpperCase()} neutralized and eliminated from combat!`, 'shatter', '💀');
                    this.checkSovereignAwakening();
                    if (p.type === 'king') {
                      this.handleKingElimination(p);
                    }
                  }
                });

                // Anchor immovable Citadel pieces firmly at origin
                if (p1.immovable) {
                  p1.vx = 0;
                  p1.vy = 0;
                  p1.x = p1.originX;
                  p1.y = p1.originY;
                }
                if (p2.immovable) {
                  p2.vx = 0;
                  p2.vy = 0;
                  p2.x = p2.originX;
                  p2.y = p2.originY;
                }
              }
            }
          }
        }
      }
    }

    } // end anti-tunneling subSteps loop

    // Settlement & Turn Transition
    if (this.simulationSettling && !anyInMotion) {
      this.simulationSettling = false;
      this.turnHasMoved = false; // Strictly reset 1-move lock so incoming player can make their move
      this.turns++;

      // Tactical Chess: Check Pawn Promotion
      // Strict Rules:
      // 1. Must be a Veteran (has defeated at least one non-pawn enemy officer)
      // 2. Must hit the deep back cushion of the opponent's first rank (not merely touching the king wall or partially entering the first rank)
      const sq = layout.sqSize || 64;
      this.pieces.forEach(p => {
        if (p.dead || p.type !== 'pawn' || p.promoted) return;

        // Check if resting against or assaulting active King fortress wall
        const enemyKing = this.pieces.find(k => !k.dead && k.team !== p.team && k.type === 'king');
        if (enemyKing && enemyKing.wallActive && enemyKing.wallHp > 0) {
          const wallBoundary = (enemyKing.wallHalf || sq * 0.47) + p.radius + 8;
          const distToKing = Math.hypot(p.x - enemyKing.x, p.y - enemyKing.y);
          if (distToKing <= wallBoundary) {
            // Hitting or resting against King's wall strictly blocks promotion!
            p.hitBackCushionDuringTurn = false;
            return;
          }
        }

        // Must physically strike or reach the deep back cushion of opponent's first rank
        const hitBackSide = (p.team === 'white' && (p.hitBackCushionDuringTurn || (p.y - p.radius <= minY + 4))) ||
                            (p.team === 'black' && (p.hitBackCushionDuringTurn || (p.y + p.radius >= maxY - 4)));

        if (hitBackSide) {
          p.hitBackCushionDuringTurn = false;
          if (p.killedNonPawn) {
            p.promoted = true;
            p.type = 'queen';
            p.mass = 1.9;
            p.speedMulti = 0.94;
            p.bounce = 0.75;
            p.hp = Math.min(130, p.hp + 60);
            p.maxHp = 130;
            p.radius = Math.round(sq * 0.40);
            p.glyph = p.team === 'white' ? '♕' : '♛';
            this.spawnImpactParticles(p.x, p.y, 45, true, ['#ffd700', '#ffffff', '#00e1d9']);
            this.spawnShockwave(p.x, p.y, '#ffd700', 85, 5);
            this.audio.playLaunch(1.5);
            const rankTitle = p.team === 'white' ? '8th Rank Cushion' : '1st Rank Cushion';
            this.addDamageNumber(p.x, p.y - p.radius * 1.6, 0, true, '#ffd700', 'VETERAN ASCENSION: QUEEN!');
            this.logTelemetry('PAWN_PROMOTION', `👑 VETERAN ASCENSION: ${p.team.toUpperCase()} Pawn reached ${rankTitle} and ASCENDED to a QUEEN!`);
            this.addCommentary(`👑 VETERAN ASCENSION! ${p.team.toUpperCase()} Veteran Pawn breached the ${rankTitle} and ascended to a QUEEN!`, 'shatter', '👑');
          } else {
            this.logTelemetry('PROMOTION_LOCKED', `${p.team.toUpperCase()} Pawn reached back cushion but is not a Veteran (must defeat an enemy officer to qualify for Queen ascension).`);
          }
        }
      });

      // Update Braced / Phalanx defense stance for all stationary pieces
      this.pieces.forEach(p => {
        if (p.dead || p.type === 'king' || p.inMotion) {
          p.isBraced = false;
          return;
        }
        p.isBraced = this.pieces.some(ally => 
          !ally.dead && ally !== p && ally.team === p.team && !ally.inMotion &&
          Math.hypot(ally.x - p.x, ally.y - p.y) <= sq * 1.6
        );
      });

      this.currentTurn = this.currentTurn === 'white' ? 'black' : 'white';
      this.turnHasMoved = false;
      this.turnStartTime = performance.now();
      this.updateHUD();
      this.saveMatchState();
      this.logTelemetry('SETTLEMENT', `Board settled at rest. Turn ${this.turns}: passed to ${this.currentTurn.toUpperCase()}.`);

      // Check if either King (or both Kings) should awaken into mobile combat
      this.checkSovereignAwakening();

      // If current turn player has 0 mobile pieces while opponent still has mobile pieces, auto-pass turn
      const currentMobile = this.pieces.filter(p => !p.dead && p.team === this.currentTurn && (p.type !== 'king' || p.awakened)).length;
      const opponentTeam = this.currentTurn === 'white' ? 'black' : 'white';
      const opponentMobile = this.pieces.filter(p => !p.dead && p.team === opponentTeam && (p.type !== 'king' || p.awakened)).length;
      if (currentMobile === 0 && opponentMobile > 0 && !this.isGameOver) {
        this.logTelemetry('TURN_PASSED', `${this.currentTurn.toUpperCase()} has no mobile pieces remaining! Turn passed to ${opponentTeam.toUpperCase()}.`);
        this.currentTurn = opponentTeam;
        this.turnHasMoved = false;
        this.updateHUD();
      }

      if (!this.isGameOver) {
        if (this.currentTurn === 'black' && this.gameMode === 'bot') {
          this.triggerBotTurn();
        } else if (this.gameMode === 'ai-vs-ai') {
          if (!this.pausedAiVsAi) {
            setTimeout(() => this.triggerBotTurn(), 600);
          }
        }
      }
    } else if (anyInMotion) {
      this.simulationSettling = true;
    }

    // Particles & Damage text updates
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      if (p.jitter) {
        p.x += (Math.random() - 0.5) * 1.8;
        p.y += (Math.random() - 0.5) * 1.8;
      }
      if (p.thermalLift) {
        p.vy -= 0.06;
      }
      p.alpha -= dt / p.life;
      if (p.alpha <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.damageNumbers.length - 1; i >= 0; i--) {
      const d = this.damageNumbers[i];
      d.y += d.vy;
      d.alpha -= dt / d.life;
      if (d.alpha <= 0) this.damageNumbers.splice(i, 1);
    }

    // Shockwaves expansion and decay
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.radius += (sw.maxRadius - sw.radius) * 0.18 + 1.2;
      sw.alpha -= dt * 2.2;
      sw.lineWidth = Math.max(0.6, sw.lineWidth * 0.94);
      if (sw.alpha <= 0 || sw.radius >= sw.maxRadius) {
        this.shockwaves.splice(i, 1);
      }
    }

    // Screen Shake decay
    if (this.screenShake > 0) {
      this.screenShake -= dt * 25;
      if (this.screenShake < 0) this.screenShake = 0;
    }
  }

  checkSovereignAwakening() {
    const whiteVanguard = this.pieces.filter(p => !p.dead && p.team === 'white' && p.type !== 'king').length;
    const blackVanguard = this.pieces.filter(p => !p.dead && p.team === 'black' && p.type !== 'king').length;
    const whiteKing = this.pieces.find(p => !p.dead && p.team === 'white' && p.type === 'king');
    const blackKing = this.pieces.find(p => !p.dead && p.team === 'black' && p.type === 'king');

    if (whiteVanguard === 0 && whiteKing && !whiteKing.awakened) {
      this.awakenKing(whiteKing);
    }
    if (blackVanguard === 0 && blackKing && !blackKing.awakened) {
      this.awakenKing(blackKing);
    }

    if (whiteVanguard === 0 && blackVanguard === 0 && !this.isGameOver && !this.suddenDeathMode) {
      this.suddenDeathMode = true;
      this.audio.startSuddenDeathDrone();
      this.logTelemetry('SUDDEN_DEATH', '👑 SOVEREIGN SHOWDOWN! Both armies depleted — Kings enter Sudden Death Duel!');
      this.addCommentary('⚠️ SUDDEN DEATH DUEL! All vanguard depleted — Sovereign duel determines match outcome!', 'sudden_death', '⚠️');
      if (window.ArchessToast) {
        window.ArchessToast.show('👑 SOVEREIGN SHOWDOWN: SUDDEN DEATH! Both Kings mobile for the final duel!', 'warning', 4500, 'SUDDEN DEATH');
      }
    }
  }

  awakenKing(king) {
    king.awakened = true;
    king.immovable = false;
    king.wallActive = false;
    king.wallHp = 0;
    king.speedMulti = 1.35;
    king.mass = 2.6;
    king.bounce = 0.85;

    this.audio.playAwakening();
    this.audio.playImpact(1.6);
    this.screenShake = 14;
    this.spawnImpactParticles(king.x, king.y, 45, true, king.team === 'white' ? ['#ffd700', '#00e1d9', '#ffffff'] : ['#ff4757', '#ff7675', '#ffffff']);
    this.addDamageNumber(king.x, king.y - king.radius * 1.6, 0, true, king.team === 'white' ? '#ffd700' : '#ff4757', '👑 SOVEREIGN AWAKENED!');

    if (window.ArchessToast) {
      window.ArchessToast.success(`👑 The ${king.team === 'white' ? 'White' : 'Black'} King Awakens! Immovable anchor broken — Mobile Combat active!`);
    }
    this.logTelemetry('SOVEREIGN_AWAKENED', `${king.team.toUpperCase()} King has awakened into mobile combat!`);
    this.addCommentary(`👑 SOVEREIGN AWAKENED! ${king.team === 'white' ? 'White' : 'Black'} King breaks citadel anchor to enter mobile combat!`, 'sovereign', '👑');
    this.updateHUD();
  }

  updateHUD() {
    const turnLabel = document.getElementById('arenaTurnLabel');
    const turnCircle = document.getElementById('arenaTurnCircle');
    if (this.isGameOver) {
      if (turnLabel) {
        turnLabel.textContent = this.winner === 'draw'
          ? 'MATCH DRAWN — STALEMATE / INSUFFICIENT MATERIAL'
          : `VICTORY! ${this.winner.toUpperCase()} ARMY CONQUERED THE BOARD!`;
      }
      if (turnCircle) {
        turnCircle.className = `turn-circle ${this.winner === 'black' ? 'black-turn' : ''}`;
        turnCircle.style.background = this.winner === 'draw' ? 'var(--gold-light)' : (this.winner === 'white' ? 'var(--gold-bright)' : 'var(--accent-crimson)');
      }
    } else {
      const activeKing = this.pieces.find(p => !p.dead && p.team === this.currentTurn && p.type === 'king');
      if (turnLabel) {
        if (this.gameMode === 'ai-vs-ai') {
          const status = this.pausedAiVsAi ? '(PAUSED)' : 'AUTONOMOUS DUEL';
          if (this.suddenDeathMode) {
            turnLabel.textContent = `⚡ AI VS AI SUDDEN DEATH: ${this.currentTurn.toUpperCase()} KING ${status}`;
          } else if (activeKing && activeKing.awakened) {
            turnLabel.textContent = `👑 AI VS AI: ${this.currentTurn.toUpperCase()} SOVEREIGN STRIKE ${status}`;
          } else {
            turnLabel.textContent = `🤖 AI VS AI SPECTATOR: ${this.currentTurn.toUpperCase()} AI PLANNING STRIKE ${status}`;
          }
        } else if (this.suddenDeathMode) {
          turnLabel.textContent = `⚡ SUDDEN DEATH DUEL: ${this.currentTurn.toUpperCase()} KING — AIM & LAUNCH!`;
        } else if (activeKing && activeKing.awakened) {
          turnLabel.textContent = `👑 ${this.currentTurn.toUpperCase()}'S TURN — SOVEREIGN STRIKE! (King Mobile)`;
        } else {
          turnLabel.textContent = `${this.currentTurn.toUpperCase()}'S TURN — AIM & LAUNCH`;
        }
      }
      if (turnCircle) {
        turnCircle.className = `turn-circle ${this.currentTurn === 'black' ? 'black-turn' : ''}`;
        turnCircle.style.background = '';
      }
    }

    const whiteAlive = this.pieces.filter(p => !p.dead && p.team === 'white').length;
    const blackAlive = this.pieces.filter(p => !p.dead && p.team === 'black').length;

    const statsElem = document.getElementById('arenaPieceCounts');
    if (statsElem) {
      statsElem.innerHTML = `White: <strong>${whiteAlive}</strong> | Black: <strong>${blackAlive}</strong>`;
    }

    // Synchronize Tactical Deployable Badges and Buttons
    const curInv = (this.deployableInventory && this.deployableInventory[this.currentTurn]) 
      ? this.deployableInventory[this.currentTurn] 
      : { mines: 0, walls: 0 };
    const isHumanTurn = !(this.gameMode === 'bot' && this.currentTurn === 'black') && this.gameMode !== 'ai-vs-ai' && !this.isGameOver;

    const tacticalLocked = this.turns < 10;
    const mineBadges = [document.getElementById('badgeMineCount'), document.getElementById('wingBadgeMineCount')];
    const wallBadges = [document.getElementById('badgeWallCount'), document.getElementById('wingBadgeWallCount')];
    mineBadges.forEach(b => {
      if (b) {
        b.textContent = tacticalLocked ? `Move 10 (${this.turns}/10)` : `${curInv.mines}/2`;
      }
    });
    wallBadges.forEach(b => {
      if (b) {
        b.textContent = tacticalLocked ? `Move 10 (${this.turns}/10)` : `${curInv.walls}/2`;
      }
    });

    const mineBtns = [document.getElementById('btnDeployMine'), document.getElementById('btnWingDeployMine')];
    const wallBtns = [document.getElementById('btnDeployWall'), document.getElementById('btnWingDeployWall')];
    const cancelBtn = document.getElementById('btnCancelDeploy');
    const banner = document.getElementById('deployPromptBanner');

    mineBtns.forEach(btn => {
      if (btn) {
        btn.disabled = !isHumanTurn || curInv.mines <= 0 || tacticalLocked;
        if (tacticalLocked) {
          btn.title = `Landmines locked until 10 moves have elapsed (${this.turns}/10 moves)`;
        } else {
          btn.title = `Arm Landmine (${curInv.mines}/2 left, blasts off on placement)`;
        }
        if (btn.classList) btn.classList.toggle('active', this.deployMode === 'mine');
      }
    });
    wallBtns.forEach(btn => {
      if (btn) {
        btn.disabled = !isHumanTurn || curInv.walls <= 0 || tacticalLocked;
        if (tacticalLocked) {
          btn.title = `Tactical Walls locked until 10 moves have elapsed (${this.turns}/10 moves)`;
        } else {
          btn.title = `Erect Indestructible Wall (${curInv.walls}/2 left, blocks opponents)`;
        }
        if (btn.classList) btn.classList.toggle('active', this.deployMode === 'wall');
      }
    });

    if (cancelBtn) {
      cancelBtn.style.display = this.deployMode ? 'inline-flex' : 'none';
    }
    if (banner) {
      if (this.deployMode) {
        banner.style.display = 'block';
        banner.textContent = this.deployMode === 'mine'
          ? '💣 LANDMINE ARMED — Click any open square to plant (Consumes 1 Move, Max 2/Game)'
          : '🧱 INDESTRUCTIBLE WALL READY — Click any open square to erect barrier (Consumes 1 Move, Max 2/Game)';
      } else {
        banner.style.display = 'none';
      }
    }

    const dock = document.getElementById('tacticalDeployDock');
    if (dock) {
      dock.classList.toggle('active-deploy', Boolean(this.deployMode));
      dock.style.display = this.deployMode ? 'flex' : 'none';
    }
  }

  /* -------------------------------------------------------------
     Rendering (Board, Squares, Staunton Vector Pieces, 3D Slab)
  ------------------------------------------------------------- */
  renderBoard() {
    const ctx = this.ctx;
    const layout = this.getBoardLayout();
    const { boardSize, originX, originY, borderSize, gridOriginX, gridOriginY, gridSize, sqSize } = layout;

    // Theme Palettes (Unified with React Chessboard theme)
    const palettes = {
      midnight: {
        darkSq: '#1e2632',
        lightSq: '#364353',
        borderBg: '#0f141c',
        borderColor: '#d4af37',
        inlayColor: 'rgba(212, 175, 55, 0.35)',
        gridLine: 'rgba(212, 175, 55, 0.10)',
        coordText: '#f5e29f',
        slabSide: '#080c14'
      },
      woodland: {
        darkSq: '#8b5a2b',
        lightSq: '#e0c9a6',
        borderBg: '#3d2514',
        borderColor: '#c68a4c',
        inlayColor: 'rgba(218, 165, 32, 0.40)',
        gridLine: 'rgba(0, 0, 0, 0.15)',
        coordText: '#f5dfb8',
        slabSide: '#201209'
      },
      ivory: {
        darkSq: '#4f5d75',
        lightSq: '#e8edf3',
        borderBg: '#1e2229',
        borderColor: '#98a6bd',
        inlayColor: 'rgba(200, 210, 225, 0.35)',
        gridLine: 'rgba(0, 0, 0, 0.12)',
        coordText: '#d8dee9',
        slabSide: '#11141a'
      },
      emerald: {
        darkSq: '#2e6b47',
        lightSq: '#e1d7b5',
        borderBg: '#133520',
        borderColor: '#73b088',
        inlayColor: 'rgba(115, 176, 136, 0.40)',
        gridLine: 'rgba(0, 0, 0, 0.12)',
        coordText: '#e8f5ec',
        slabSide: '#0b2013'
      },
      cyberpunk: {
        darkSq: '#14092b',
        lightSq: '#2f1559',
        borderBg: '#090317',
        borderColor: '#00f3ff',
        inlayColor: 'rgba(0, 243, 255, 0.45)',
        gridLine: 'rgba(255, 0, 128, 0.25)',
        coordText: '#00f3ff',
        slabSide: '#04010a'
      },
      bloodstone: {
        darkSq: '#59111e',
        lightSq: '#2a1a1f',
        borderBg: '#1a0408',
        borderColor: '#e84158',
        inlayColor: 'rgba(232, 65, 88, 0.40)',
        gridLine: 'rgba(255, 255, 255, 0.08)',
        coordText: '#ffccd3',
        slabSide: '#0d0205'
      },
      oceanic: {
        darkSq: '#1b3f61',
        lightSq: '#6896b8',
        borderBg: '#0b1d30',
        borderColor: '#38d9a9',
        inlayColor: 'rgba(56, 217, 169, 0.38)',
        gridLine: 'rgba(0, 0, 0, 0.14)',
        coordText: '#c7fced',
        slabSide: '#05101a'
      }
    };
    const pal = palettes[this.boardTheme] || palettes.midnight;

    // 1. Stage background clear
    ctx.fillStyle = '#050608';
    ctx.fillRect(0, 0, this.width, this.height);

    // 2. In 3D mode: Draw Physical 3D Extruded Board Slab (thickness & bevels)
    if (this.renderMode === '3d') {
      const slabDepth = 20;
      // Bottom 4 corners of slab
      const b1 = this.toScreen(originX, originY, -slabDepth);
      const b2 = this.toScreen(originX + boardSize, originY, -slabDepth);
      const b3 = this.toScreen(originX + boardSize, originY + boardSize, -slabDepth);
      const b4 = this.toScreen(originX, originY + boardSize, -slabDepth);

      // Top 4 corners of slab
      const t1 = this.toScreen(originX, originY, 0);
      const t2 = this.toScreen(originX + boardSize, originY, 0);
      const t3 = this.toScreen(originX + boardSize, originY + boardSize, 0);
      const t4 = this.toScreen(originX, originY + boardSize, 0);

      // Deep ground contact shadow underneath slab
      ctx.beginPath();
      ctx.moveTo(b1.x - 14, b1.y + 8);
      ctx.lineTo(b2.x + 14, b2.y + 8);
      ctx.lineTo(b3.x + 20, b3.y + 12);
      ctx.lineTo(b4.x - 20, b4.y + 12);
      ctx.closePath();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fill();

      // Left Bevel Face (t1 -> t4 -> b4 -> b1)
      ctx.beginPath();
      ctx.moveTo(t1.x, t1.y);
      ctx.lineTo(t4.x, t4.y);
      ctx.lineTo(b4.x, b4.y);
      ctx.lineTo(b1.x, b1.y);
      ctx.closePath();
      const leftGrad = ctx.createLinearGradient(t1.x, 0, t4.x, 0);
      leftGrad.addColorStop(0, pal.slabSide);
      leftGrad.addColorStop(1, pal.borderBg);
      ctx.fillStyle = leftGrad;
      ctx.fill();
      ctx.strokeStyle = pal.borderColor;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Right Bevel Face (t2 -> t3 -> b3 -> b2)
      ctx.beginPath();
      ctx.moveTo(t2.x, t2.y);
      ctx.lineTo(t3.x, t3.y);
      ctx.lineTo(b3.x, b3.y);
      ctx.lineTo(b2.x, b2.y);
      ctx.closePath();
      const rightGrad = ctx.createLinearGradient(t2.x, 0, t3.x, 0);
      rightGrad.addColorStop(0, pal.slabSide);
      rightGrad.addColorStop(1, pal.borderBg);
      ctx.fillStyle = rightGrad;
      ctx.fill();
      ctx.strokeStyle = pal.borderColor;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Front Bevel Face (t4 -> t3 -> b3 -> b4)
      ctx.beginPath();
      ctx.moveTo(t4.x, t4.y);
      ctx.lineTo(t3.x, t3.y);
      ctx.lineTo(b3.x, b3.y);
      ctx.lineTo(b4.x, b4.y);
      ctx.closePath();
      const frontGrad = ctx.createLinearGradient(0, t4.y, 0, b4.y);
      frontGrad.addColorStop(0, pal.borderBg);
      frontGrad.addColorStop(1, pal.slabSide);
      ctx.fillStyle = frontGrad;
      ctx.fill();
      ctx.strokeStyle = pal.borderColor;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // 3. Board Grid & Squares
    if (this.renderMode === '2d') {
      // Clear stage in 2D mode
      ctx.fillStyle = pal.borderBg || '#0f141c';
      ctx.fillRect(0, 0, this.width, this.height);

      // 8x8 Board Squares (Edge-to-edge, matching Classic UI)
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const isDark = (r + c) % 2 === 1;
          const color = isDark ? pal.darkSq : pal.lightSq;
          const sqX = gridOriginX + c * sqSize;
          const sqY = gridOriginY + r * sqSize;

          ctx.fillStyle = color;
          ctx.fillRect(sqX, sqY, sqSize, sqSize);
        }
      }

      // Board perimeter accent line + subtle overhead studio diagonal sheen
      const sheenGrad = ctx.createLinearGradient(gridOriginX, gridOriginY, gridOriginX + gridSize, gridOriginY + gridSize);
      sheenGrad.addColorStop(0, 'rgba(255, 250, 235, 0.08)');
      sheenGrad.addColorStop(0.42, 'rgba(255, 250, 235, 0.01)');
      sheenGrad.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
      ctx.fillStyle = sheenGrad;
      ctx.fillRect(gridOriginX, gridOriginY, gridSize, gridSize);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(gridOriginX, gridOriginY, gridSize, gridSize);

      // Cushion impact flash bars (north, south, west, east)
      if (this.cushionFlash2D) {
        const drawCushionGlow = (side, x1, y1, x2, y2) => {
          const val = this.cushionFlash2D[side] || 0;
          if (val <= 0.02) return;
          ctx.save();
          ctx.strokeStyle = `rgba(0, 225, 217, ${Math.min(0.9, val)})`;
          ctx.lineWidth = 3 + val * 3.5;
          ctx.shadowColor = '#00e1d9';
          ctx.shadowBlur = 12 * val;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          ctx.restore();
        };
        drawCushionGlow('north', gridOriginX, gridOriginY, gridOriginX + gridSize, gridOriginY);
        drawCushionGlow('south', gridOriginX, gridOriginY + gridSize, gridOriginX + gridSize, gridOriginY + gridSize);
        drawCushionGlow('west', gridOriginX, gridOriginY, gridOriginX, gridOriginY + gridSize);
        drawCushionGlow('east', gridOriginX + gridSize, gridOriginY, gridOriginX + gridSize, gridOriginY + gridSize);
      }

      // Alphanumeric Coordinates rendered inside edge squares (Exact Classic / React Chessboard style)
      const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
      const ranks = ['8', '7', '6', '5', '4', '3', '2', '1'];
      const coordFontSize = Math.max(10, Math.round(sqSize * 0.16));
      ctx.font = `700 ${coordFontSize}px Outfit, sans-serif`;

      // File labels (a-h on rank 1 / row 7, bottom-right of each square)
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      for (let c = 0; c < 8; c++) {
        const isDark = (7 + c) % 2 === 1;
        ctx.fillStyle = isDark ? pal.lightSq : pal.darkSq;
        ctx.fillText(files[c], gridOriginX + (c + 1) * sqSize - 4, gridOriginY + 8 * sqSize - 3);
      }

      // Rank labels (8-1 on file a / col 0, top-left of each square)
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      for (let r = 0; r < 8; r++) {
        const isDark = r % 2 === 1;
        ctx.fillStyle = isDark ? pal.lightSq : pal.darkSq;
        ctx.fillText(ranks[r], gridOriginX + 4, gridOriginY + r * sqSize + 3);
      }
    } else {
      // 3D Top Frame Quad
      const t1 = this.toScreen(originX, originY);
      const t2 = this.toScreen(originX + boardSize, originY);
      const t3 = this.toScreen(originX + boardSize, originY + boardSize);
      const t4 = this.toScreen(originX, originY + boardSize);

      ctx.beginPath();
      ctx.moveTo(t1.x, t1.y);
      ctx.lineTo(t2.x, t2.y);
      ctx.lineTo(t3.x, t3.y);
      ctx.lineTo(t4.x, t4.y);
      ctx.closePath();
      ctx.fillStyle = pal.borderBg;
      ctx.fill();
      ctx.strokeStyle = pal.borderColor;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // 3D 8x8 Board Squares Projection
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const isDark = (r + c) % 2 === 1;
          const color = isDark ? pal.darkSq : pal.lightSq;
          const sqX = gridOriginX + c * sqSize;
          const sqY = gridOriginY + r * sqSize;

          const p1 = this.toScreen(sqX, sqY);
          const p2 = this.toScreen(sqX + sqSize, sqY);
          const p3 = this.toScreen(sqX + sqSize, sqY + sqSize);
          const p4 = this.toScreen(sqX, sqY + sqSize);

          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.lineTo(p3.x, p3.y);
          ctx.lineTo(p4.x, p4.y);
          ctx.closePath();
          ctx.fillStyle = color;
          ctx.fill();
          ctx.strokeStyle = pal.gridLine;
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }

      // 3D Cushion Perimeter Border
      const g1 = this.toScreen(gridOriginX, gridOriginY);
      const g2 = this.toScreen(gridOriginX + gridSize, gridOriginY);
      const g3 = this.toScreen(gridOriginX + gridSize, gridOriginY + gridSize);
      const g4 = this.toScreen(gridOriginX, gridOriginY + gridSize);

      ctx.beginPath();
      ctx.moveTo(g1.x, g1.y);
      ctx.lineTo(g2.x, g2.y);
      ctx.lineTo(g3.x, g3.y);
      ctx.lineTo(g4.x, g4.y);
      ctx.closePath();
      ctx.strokeStyle = pal.borderColor;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // 3D Alphanumeric Rank & File Coordinates (Standard Bottom a-h and Left 1-8 border)
      const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
      const ranks = ['8', '7', '6', '5', '4', '3', '2', '1'];
      const coordFontSize = Math.max(10, Math.round(sqSize * 0.20));
      ctx.font = `700 ${coordFontSize}px Outfit, sans-serif`;
      ctx.fillStyle = pal.coordText;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const borderOffset = borderSize * 0.44;

      for (let c = 0; c < 8; c++) {
        const fx = gridOriginX + c * sqSize + sqSize / 2;
        const btmPos = this.toScreen(fx, originY + boardSize - borderOffset);
        ctx.fillText(files[c], btmPos.x, btmPos.y);
      }

      for (let r = 0; r < 8; r++) {
        const fy = gridOriginY + r * sqSize + sqSize / 2;
        const leftPos = this.toScreen(originX + borderOffset, fy);
        ctx.fillText(ranks[r], leftPos.x, leftPos.y);
      }
    }
  }

  renderTrajectory() {
    const sourcePiece = this.selectedPiece;
    if (!sourcePiece) return;

    let dirScreenX = 0;
    let dirScreenY = 0;
    let powerRatio = 0;
    let active = false;

    if (this.isDragging) {
      const aimVec = this.getAimVector(sourcePiece);
      const pullScreenX = aimVec.pullX;
      const pullScreenY = aimVec.pullY;
      const screenDist = aimVec.dist;
      if (screenDist >= 8) {
        active = true;
        const clampedDist = Math.min(screenDist, this.maxPullDistance);
        powerRatio = clampedDist / this.maxPullDistance;
        dirScreenX = pullScreenX / (screenDist || 1);
        dirScreenY = pullScreenY / (screenDist || 1);
      }
    } else if (this.keyboardAiming) {
      active = true;
      powerRatio = this.keyboardAimPower;
      const boardDirX = Math.cos(this.keyboardAimAngle);
      const boardDirY = Math.sin(this.keyboardAimAngle);
      if (this.renderMode === '2d') {
        dirScreenX = boardDirX;
        dirScreenY = boardDirY;
      } else {
        const layout = this.getBoardLayout();
        const centerY = this.height / 2;
        const ny = (sourcePiece.y - centerY) / (layout.boardSize / 2);
        const depth = 1 + ny * 0.18;
        const pitch = 0.68;
        const scale = 0.86;
        const sx = boardDirX * scale * depth;
        const sy = boardDirY * scale * pitch;
        const sHypot = Math.hypot(sx, sy) || 1;
        dirScreenX = sx / sHypot;
        dirScreenY = sy / sHypot;
      }
    }

    if (!active) {
      this.updateShotTelemetryUI(false);
      return;
    }

    const ctx = this.ctx;
    ctx.save();

    // Compute billiard ghost-ball / bank-shot prediction
    let boardDirX = dirScreenX;
    let boardDirY = dirScreenY;
    if (this.keyboardAiming) {
      boardDirX = Math.cos(this.keyboardAimAngle);
      boardDirY = Math.sin(this.keyboardAimAngle);
    }
    const pred = (typeof this.computeShotPrediction === 'function')
      ? this.computeShotPrediction(sourcePiece, boardDirX, boardDirY, powerRatio)
      : null;
    this.updateShotTelemetryUI(true, powerRatio, pred);

    const elevation = this.renderMode === '3d' ? (this.isDragging ? 26 : 14) : 0;
    const start = this.toScreen(sourcePiece.x, sourcePiece.y, elevation);
    const isMaxPower = powerRatio > 0.85;
    const themeColor = isMaxPower ? '#ff3b4e' : '#ffd700';
    let end;
    let hasExactHit = false;
    if (pred && pred.hitX !== undefined && pred.hitY !== undefined) {
      end = this.toScreen(pred.hitX, pred.hitY, this.renderMode === '3d' ? 8 : 0);
      hasExactHit = true;
    } else {
      const aimLen = 120 + powerRatio * 170;
      end = {
        x: start.x + dirScreenX * aimLen,
        y: start.y + dirScreenY * aimLen
      };
    }

    // 0. Draw Ghost-Ball Contact Ring & Bank-Shot Rebound / Target Deflection Preview
    if (pred) {
      const hitScr = this.toScreen(pred.hitX, pred.hitY, this.renderMode === '3d' ? 8 : 0);
      if (pred.kind === 'wall' && pred.reboundEndX !== undefined) {
        const rebScr = this.toScreen(pred.reboundEndX, pred.reboundEndY, this.renderMode === '3d' ? 8 : 0);
        ctx.save();
        ctx.beginPath();
        ctx.setLineDash([6, 7]);
        ctx.lineDashOffset = -(performance.now() * 0.045) % 13;
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = 'rgba(0, 225, 217, 0.88)';
        ctx.shadowColor = '#00e1d9';
        ctx.shadowBlur = 10;
        ctx.moveTo(hitScr.x, hitScr.y);
        ctx.lineTo(rebScr.x, rebScr.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(hitScr.x, hitScr.y, 7, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0, 225, 217, 0.35)';
        ctx.fill();
        ctx.strokeStyle = '#00e1d9';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      } else if (pred.kind === 'piece' && pred.target) {
        const tgtScr = this.toScreen(pred.target.x, pred.target.y, this.renderMode === '3d' ? 8 : 0);
        const defLen = 46 + powerRatio * 64;
        ctx.save();
        // Ghost-ball contact outline
        ctx.beginPath();
        ctx.arc(hitScr.x, hitScr.y, Math.max(10, sourcePiece.radius * 0.88), 0, Math.PI * 2);
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = pred.isEnemy ? 'rgba(255, 71, 87, 0.85)' : 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
        // Target deflection vector arrow
        ctx.beginPath();
        ctx.moveTo(tgtScr.x, tgtScr.y);
        ctx.lineTo(tgtScr.x + pred.deflectX * defLen, tgtScr.y + pred.deflectY * defLen);
        ctx.strokeStyle = pred.isEnemy ? '#ff5268' : '#38bdf8';
        ctx.lineWidth = 3;
        ctx.shadowColor = pred.isEnemy ? '#ff5268' : '#38bdf8';
        ctx.shadowBlur = 9;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 1. Animated Marching-Dash Aim Vector
    const dashOffset = -(performance.now() * 0.04) % 18;
    ctx.beginPath();
    ctx.setLineDash([8, 10]);
    ctx.lineDashOffset = dashOffset;
    ctx.lineWidth = 3.5 + powerRatio * 2.0;
    ctx.strokeStyle = themeColor;
    ctx.shadowColor = themeColor;
    ctx.shadowBlur = 12 + powerRatio * 8;
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;

    // 2. Minimalistic Trajectory Arrowhead (omitted when ghost-ball contact ring is shown)
    if (!hasExactHit) {
      const arrowAngle = Math.atan2(dirScreenY, dirScreenX);
      const arrowLen = 13 + powerRatio * 4;
      ctx.beginPath();
      ctx.fillStyle = themeColor;
      ctx.moveTo(end.x, end.y);
      ctx.lineTo(
        end.x - arrowLen * Math.cos(arrowAngle - Math.PI / 6),
        end.y - arrowLen * Math.sin(arrowAngle - Math.PI / 6)
      );
      ctx.lineTo(
        end.x - arrowLen * Math.cos(arrowAngle + Math.PI / 6),
        end.y - arrowLen * Math.sin(arrowAngle + Math.PI / 6)
      );
      ctx.closePath();
      ctx.fill();
    }

    // High-power kinetic pulse beacon
    if (isMaxPower) {
      const pulseSize = 6 + Math.sin(performance.now() * 0.015) * 3;
      ctx.beginPath();
      ctx.arc(end.x, end.y, pulseSize, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 71, 87, 0.45)';
      ctx.fill();
    }

    // 3. Power Reticle around piece
    const layout = this.getBoardLayout();
    const centerY = this.height / 2;
    const ny = (sourcePiece.y - centerY) / (layout.boardSize / 2);
    const depth = this.renderMode === '3d' ? (1 + ny * 0.18) : 1;
    const pitch = this.renderMode === '3d' ? 0.68 : 1;

    ctx.beginPath();
    const ringRadius = (sourcePiece.radius + 12) * depth;
    ctx.ellipse(start.x, start.y, ringRadius, ringRadius * pitch, 0, 0, Math.PI * 2 * powerRatio);
    ctx.strokeStyle = isMaxPower ? '#ff3b4e' : '#f5df88';
    ctx.lineWidth = 3;
    ctx.shadowColor = themeColor;
    ctx.shadowBlur = 8;
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.restore();

    // 4. Opponent Real-Time Aim Preview (Multiplayer Mode)
    if (this.opponentAim && this.opponentAim.pieceId) {
      const oppPiece = this.pieces.find(p => p.id === this.opponentAim.pieceId && !p.dead);
      if (oppPiece) {
        const oppDist = Math.hypot(this.opponentAim.pullScreenX || 0, this.opponentAim.pullScreenY || 0);
        if (oppDist >= 10) {
          const oppDirX = (this.opponentAim.pullScreenX || 0) / oppDist;
          const oppDirY = (this.opponentAim.pullScreenY || 0) / oppDist;
          const oppPower = this.opponentAim.powerRatio || Math.min(1.0, oppDist / this.maxPullDistance);
          const oppElevation = this.renderMode === '3d' ? 26 : 0;
          const oppStart = this.toScreen(oppPiece.x, oppPiece.y, oppElevation);
          const oppLen = 120 + oppPower * 170;
          const oppEnd = {
            x: oppStart.x + oppDirX * oppLen,
            y: oppStart.y + oppDirY * oppLen
          };

          const oppColor = oppPiece.team === 'white' ? '#ffd700' : '#ff4757';
          ctx.save();
          ctx.beginPath();
          ctx.setLineDash([7, 9]);
          ctx.lineDashOffset = -(performance.now() * 0.05) % 16;
          ctx.lineWidth = 3.5 + oppPower * 2.0;
          ctx.strokeStyle = oppColor;
          ctx.shadowColor = oppColor;
          ctx.shadowBlur = 14;
          ctx.moveTo(oppStart.x, oppStart.y);
          ctx.lineTo(oppEnd.x, oppEnd.y);
          ctx.stroke();

          // Opponent Arrowhead
          const oppAngle = Math.atan2(oppDirY, oppDirX);
          ctx.beginPath();
          ctx.fillStyle = oppColor;
          ctx.moveTo(oppEnd.x, oppEnd.y);
          ctx.lineTo(oppEnd.x - 14 * Math.cos(oppAngle - 0.4), oppEnd.y - 14 * Math.sin(oppAngle - 0.4));
          ctx.lineTo(oppEnd.x - 14 * Math.cos(oppAngle + 0.4), oppEnd.y - 14 * Math.sin(oppAngle + 0.4));
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    }
  }

  /* -------------------------------------------------------------
     Authentic Staunton Vector Piece Renderer
  ------------------------------------------------------------- */
  drawStauntonPiece(ctx, type, team, radius, theme) {
    // 2D Classic Vector Mode: If theme is classic/staunton, use 100% Identical Cburnett Staunton SVGs
    const isClassicTheme = (!theme || theme === 'classic' || theme === 'staunton');
    if (this.renderMode === '2d' && isClassicTheme) {
      const pieceKey = (team === 'white' ? 'w' : 'b') + (type === 'knight' ? 'N' : type[0].toUpperCase());
      const img = CLASSIC_PIECE_IMAGES[pieceKey];
      const sqSize = (this.currentLayout && this.currentLayout.sqSize) || (typeof this.getBoardLayout === 'function' ? this.getBoardLayout().sqSize : radius * 2.5);
      const pieceSize = sqSize * 0.88;

      if (img && (img.complete || img.naturalWidth > 0)) {
        ctx.save();
        ctx.drawImage(img, -pieceSize / 2, -pieceSize / 2, pieceSize, pieceSize);
        ctx.restore();
        return;
      } else if (img) {
        img.onload = () => {
          if (typeof this.render === 'function') this.render();
        };
        return;
      }
    }
    // If not classic (e.g. neo, cyber, crystal, mono) or classic image not ready, fall through to custom vector renderers below!

    const isWhite = team === 'white';
    const R = radius;

    let bodyGrad, strokeColor, detailColor, highlightColor;

    if (theme === 'classic' || theme === 'staunton') {
      if (isWhite) {
        // Luxury warm ivory & polished gold
        bodyGrad = ctx.createLinearGradient(-R * 0.4, -R, R * 0.4, R);
        bodyGrad.addColorStop(0, '#ffffff');
        bodyGrad.addColorStop(0.35, '#faf6ea');
        bodyGrad.addColorStop(0.75, '#edd9a3');
        bodyGrad.addColorStop(1, '#bfa048');

        strokeColor = '#5c4815';
        detailColor = 'rgba(92, 72, 21, 0.45)';
        highlightColor = 'rgba(255, 255, 255, 0.75)';
      } else {
        // Polished obsidian onyx & anthracite with crimson rim
        bodyGrad = ctx.createLinearGradient(-R * 0.4, -R, R * 0.4, R);
        bodyGrad.addColorStop(0, '#363e52');
        bodyGrad.addColorStop(0.35, '#1e2330');
        bodyGrad.addColorStop(0.8, '#10131c');
        bodyGrad.addColorStop(1, '#07090e');

        strokeColor = '#ff4757';
        detailColor = 'rgba(255, 71, 87, 0.55)';
        highlightColor = 'rgba(255, 255, 255, 0.4)';
      }
    } else if (theme === 'neo') {
      if (isWhite) {
        // Neo Modernist: Clean titanium white with slate precision outline
        bodyGrad = ctx.createLinearGradient(-R * 0.3, -R, R * 0.3, R);
        bodyGrad.addColorStop(0, '#ffffff');
        bodyGrad.addColorStop(0.5, '#f1f5f9');
        bodyGrad.addColorStop(1, '#cbd5e1');

        strokeColor = '#0f172a';
        detailColor = 'rgba(15, 23, 42, 0.35)';
        highlightColor = 'rgba(255, 255, 255, 0.9)';
      } else {
        // Neo Modernist: Matte dark carbon with gold edge
        bodyGrad = ctx.createLinearGradient(-R * 0.3, -R, R * 0.3, R);
        bodyGrad.addColorStop(0, '#334155');
        bodyGrad.addColorStop(0.6, '#1e293b');
        bodyGrad.addColorStop(1, '#0f172a');

        strokeColor = '#f59e0b';
        detailColor = 'rgba(245, 158, 11, 0.45)';
        highlightColor = 'rgba(245, 158, 11, 0.3)';
      }
    } else if (theme === 'cyber' || theme === 'outline') {
      const neonColor = isWhite ? '#00f3ff' : '#ff007f';
      bodyGrad = isWhite ? 'rgba(0, 243, 255, 0.16)' : 'rgba(255, 0, 127, 0.16)';
      strokeColor = neonColor;
      detailColor = neonColor;
      highlightColor = neonColor;
      ctx.shadowColor = neonColor;
      ctx.shadowBlur = 10;
    } else if (theme === 'crystal' || theme === 'glass') {
      if (isWhite) {
        // Frosted Crystal: Ethereal sapphire diamond glass
        bodyGrad = ctx.createLinearGradient(-R * 0.5, -R, R * 0.5, R);
        bodyGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        bodyGrad.addColorStop(0.4, 'rgba(186, 230, 253, 0.75)');
        bodyGrad.addColorStop(1, 'rgba(56, 189, 248, 0.60)');

        strokeColor = '#38bdf8';
        detailColor = 'rgba(14, 165, 233, 0.4)';
        highlightColor = 'rgba(255, 255, 255, 0.95)';
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 8;
      } else {
        // Dark Smoky Amethyst Quartz
        bodyGrad = ctx.createLinearGradient(-R * 0.5, -R, R * 0.5, R);
        bodyGrad.addColorStop(0, 'rgba(147, 51, 234, 0.85)');
        bodyGrad.addColorStop(0.5, 'rgba(59, 7, 100, 0.80)');
        bodyGrad.addColorStop(1, 'rgba(15, 2, 28, 0.90)');

        strokeColor = '#c084fc';
        detailColor = 'rgba(192, 132, 252, 0.45)';
        highlightColor = 'rgba(255, 255, 255, 0.4)';
        ctx.shadowColor = '#c084fc';
        ctx.shadowBlur = 8;
      }
    } else { // mono
      bodyGrad = isWhite ? '#ffffff' : '#111827';
      strokeColor = isWhite ? '#000000' : '#ffffff';
      detailColor = strokeColor;
      highlightColor = 'transparent';
    }

    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = Math.max(1.5, R * 0.08);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Contact Drop Shadow beneath piece for realistic depth in 2D
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, R * 0.58, R * 0.78, R * 0.22, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fill();
    ctx.restore();

    // 1. Multi-Tiered Pedestal Base
    ctx.beginPath();
    ctx.ellipse(0, R * 0.54, R * 0.70, R * 0.20, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(0, R * 0.40, R * 0.54, R * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 2. Specific Piece Body Geometry
    switch (type) {
      case 'pawn': {
        // Tapered body
        ctx.beginPath();
        ctx.moveTo(-R * 0.42, R * 0.40);
        ctx.quadraticCurveTo(-R * 0.14, R * 0.10, -R * 0.20, -R * 0.10);
        ctx.lineTo(R * 0.20, -R * 0.10);
        ctx.quadraticCurveTo(R * 0.14, R * 0.10, R * 0.42, R * 0.40);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Neck collar ring
        ctx.beginPath();
        ctx.ellipse(0, -R * 0.10, R * 0.26, R * 0.08, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Spherical head
        ctx.beginPath();
        ctx.arc(0, -R * 0.46, R * 0.32, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Specular gleam on head
        if (theme === 'classic') {
          ctx.beginPath();
          ctx.ellipse(-R * 0.10, -R * 0.56, R * 0.12, R * 0.07, -0.4, 0, Math.PI * 2);
          ctx.fillStyle = highlightColor;
          ctx.fill();
        }
        break;
      }

      case 'rook': {
        // Fortified tower body
        ctx.beginPath();
        ctx.moveTo(-R * 0.46, R * 0.40);
        ctx.lineTo(-R * 0.34, -R * 0.22);
        ctx.lineTo(R * 0.34, -R * 0.22);
        ctx.lineTo(R * 0.46, R * 0.40);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Cornice ledge
        ctx.beginPath();
        ctx.rect(-R * 0.44, -R * 0.30, R * 0.88, R * 0.08);
        ctx.fill();
        ctx.stroke();

        // Crenellated battlements (4 merlons, 3 embrasures)
        ctx.beginPath();
        ctx.moveTo(-R * 0.44, -R * 0.30);
        ctx.lineTo(-R * 0.44, -R * 0.64);
        ctx.lineTo(-R * 0.24, -R * 0.64);
        ctx.lineTo(-R * 0.24, -R * 0.48);
        ctx.lineTo(-R * 0.10, -R * 0.48);
        ctx.lineTo(-R * 0.10, -R * 0.64);
        ctx.lineTo(R * 0.10, -R * 0.64);
        ctx.lineTo(R * 0.10, -R * 0.48);
        ctx.lineTo(R * 0.24, -R * 0.48);
        ctx.lineTo(R * 0.24, -R * 0.64);
        ctx.lineTo(R * 0.44, -R * 0.64);
        ctx.lineTo(R * 0.44, -R * 0.30);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Tower arrow-slit window
        ctx.beginPath();
        ctx.rect(-R * 0.06, -R * 0.08, R * 0.12, R * 0.26);
        ctx.fillStyle = detailColor;
        ctx.fill();
        break;
      }

      case 'knight': {
        // Sculpted Staunton equine silhouette
        ctx.beginPath();
        ctx.moveTo(-R * 0.42, R * 0.40);
        ctx.quadraticCurveTo(-R * 0.52, R * 0.05, -R * 0.40, -R * 0.30);
        ctx.lineTo(-R * 0.32, -R * 0.66);
        ctx.lineTo(-R * 0.18, -R * 0.48);
        ctx.quadraticCurveTo(-R * 0.02, -R * 0.62, R * 0.22, -R * 0.40);
        ctx.quadraticCurveTo(R * 0.48, -R * 0.22, R * 0.44, -R * 0.06);
        ctx.lineTo(R * 0.26, -R * 0.02);
        ctx.quadraticCurveTo(R * 0.34, R * 0.12, R * 0.14, R * 0.18);
        ctx.quadraticCurveTo(R * 0.04, R * 0.28, R * 0.38, R * 0.40);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Eye detailing
        ctx.beginPath();
        ctx.arc(R * 0.08, -R * 0.30, R * 0.06, 0, Math.PI * 2);
        ctx.fillStyle = detailColor;
        ctx.fill();

        // Mane notch lines
        ctx.beginPath();
        ctx.moveTo(-R * 0.38, -R * 0.18);
        ctx.lineTo(-R * 0.20, -R * 0.14);
        ctx.moveTo(-R * 0.42, 0);
        ctx.lineTo(-R * 0.24, 0.04);
        ctx.strokeStyle = detailColor;
        ctx.stroke();
        break;
      }

      case 'bishop': {
        // Flared body
        ctx.beginPath();
        ctx.moveTo(-R * 0.44, R * 0.40);
        ctx.quadraticCurveTo(-R * 0.14, R * 0.12, -R * 0.22, -R * 0.08);
        ctx.lineTo(R * 0.22, -R * 0.08);
        ctx.quadraticCurveTo(R * 0.14, R * 0.12, R * 0.44, R * 0.40);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Neck collar ring
        ctx.beginPath();
        ctx.ellipse(0, -R * 0.08, R * 0.28, R * 0.08, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Mitre cap
        ctx.beginPath();
        ctx.ellipse(0, -R * 0.44, R * 0.30, R * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Mitre diagonal cross-cut notch
        ctx.beginPath();
        ctx.moveTo(R * 0.04, -R * 0.58);
        ctx.lineTo(R * 0.26, -R * 0.36);
        ctx.lineWidth = Math.max(1.8, R * 0.09);
        ctx.strokeStyle = detailColor;
        ctx.stroke();

        // Finial orb at apex
        ctx.beginPath();
        ctx.arc(0, -R * 0.82, R * 0.09, 0, Math.PI * 2);
        ctx.fillStyle = isWhite ? '#ffd700' : '#ff4757';
        ctx.fill();
        ctx.stroke();
        break;
      }

      case 'queen': {
        // Elegant hourglass gown
        ctx.beginPath();
        ctx.moveTo(-R * 0.46, R * 0.40);
        ctx.quadraticCurveTo(-R * 0.14, R * 0.12, -R * 0.24, -R * 0.10);
        ctx.lineTo(R * 0.24, -R * 0.10);
        ctx.quadraticCurveTo(R * 0.14, R * 0.12, R * 0.46, R * 0.40);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Regal waist band
        ctx.beginPath();
        ctx.ellipse(0, -R * 0.10, R * 0.30, R * 0.08, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // 5-Point Sovereign Coronet
        ctx.beginPath();
        ctx.moveTo(-R * 0.40, -R * 0.10);
        ctx.lineTo(-R * 0.46, -R * 0.54);
        ctx.lineTo(-R * 0.24, -R * 0.30);
        ctx.lineTo(-R * 0.16, -R * 0.64);
        ctx.lineTo(0, -R * 0.32);
        ctx.lineTo(0, -R * 0.72);
        ctx.lineTo(0, -R * 0.32);
        ctx.lineTo(R * 0.16, -R * 0.64);
        ctx.lineTo(R * 0.24, -R * 0.30);
        ctx.lineTo(R * 0.46, -R * 0.54);
        ctx.lineTo(R * 0.40, -R * 0.10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Jewels on coronet points
        const pearls = [
          [-R * 0.46, -R * 0.54],
          [-R * 0.16, -R * 0.64],
          [0, -R * 0.72],
          [R * 0.16, -R * 0.64],
          [R * 0.46, -R * 0.54]
        ];
        pearls.forEach(([px, py]) => {
          ctx.beginPath();
          ctx.arc(px, py, R * 0.065, 0, Math.PI * 2);
          ctx.fillStyle = isWhite ? '#ffd700' : '#ff4757';
          ctx.fill();
          ctx.stroke();
        });
        break;
      }

      case 'king': {
        // Grand stately mantle
        ctx.beginPath();
        ctx.moveTo(-R * 0.50, R * 0.40);
        ctx.quadraticCurveTo(-R * 0.18, R * 0.12, -R * 0.28, -R * 0.10);
        ctx.lineTo(R * 0.28, -R * 0.10);
        ctx.quadraticCurveTo(R * 0.18, R * 0.12, R * 0.50, R * 0.40);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Regal collar
        ctx.beginPath();
        ctx.ellipse(0, -R * 0.10, R * 0.34, R * 0.08, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Crown dome
        ctx.beginPath();
        ctx.ellipse(0, -R * 0.38, R * 0.32, R * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Crown arch rib lines
        ctx.beginPath();
        ctx.moveTo(-R * 0.22, -R * 0.38);
        ctx.quadraticCurveTo(0, -R * 0.58, R * 0.22, -R * 0.38);
        ctx.strokeStyle = detailColor;
        ctx.stroke();

        // Cross Pattée Finial
        ctx.fillStyle = isWhite ? '#ffd700' : '#ff4757';
        ctx.fillRect(-R * 0.05, -R * 0.88, R * 0.10, R * 0.26);
        ctx.fillRect(-R * 0.15, -R * 0.80, R * 0.30, R * 0.09);
        break;
      }
    }

    ctx.shadowBlur = 0;
  }

  renderPiece(p) {
    if (p.dead) return;
    const ctx = this.ctx;
    const isWhite = p.team === 'white';
    const isSelected = p === this.selectedPiece;

    // 3D elevation height: Lift piece higher when dragged for tactile feedback
    const elevation = this.renderMode === '3d' ? (isSelected && this.isDragging ? 26 : 14) : 0;
    const basePos = this.toScreen(p.x, p.y, 0);
    const screenPos = this.toScreen(p.x, p.y, elevation);

    // Perspective depth scaling in 3D
    const layout = this.getBoardLayout();
    const centerY = this.height / 2;
    const ny = (p.y - centerY) / (layout.boardSize / 2);
    const depthScale = this.renderMode === '3d' ? (1 + ny * 0.18) : 1;

    ctx.save();

    // 3D Cast Shadow on board ground surface
    if (this.renderMode === '3d') {
      ctx.beginPath();
      const shadowRadiusX = p.radius * (isSelected && this.isDragging ? 1.25 : 1.05) * depthScale;
      const shadowRadiusY = p.radius * (isSelected && this.isDragging ? 0.55 : 0.44) * depthScale;
      ctx.ellipse(basePos.x + 1, basePos.y + 3, shadowRadiusX, shadowRadiusY, 0, 0, Math.PI * 2);
      ctx.fillStyle = isSelected && this.isDragging ? 'rgba(0, 0, 0, 0.40)' : 'rgba(0, 0, 0, 0.62)';
      ctx.fill();
    }

    // King Fortress Square Wall (Fits the exact Chessboard Tile in 2D and 3D)
    if (p.type === 'king') {
      const isWhiteKing = p.team === 'white';
      const wallColor = isWhiteKing ? '#ffd700' : '#ff4757';
      const wallAura = isWhiteKing ? 'rgba(212, 175, 55, 0.22)' : 'rgba(255, 71, 87, 0.22)';
      const half = p.wallHalf || Math.round(layout.sqSize * 0.47);

      const c1 = this.toScreen(p.x - half, p.y - half, 0);
      const c2 = this.toScreen(p.x + half, p.y - half, 0);
      const c3 = this.toScreen(p.x + half, p.y + half, 0);
      const c4 = this.toScreen(p.x - half, p.y + half, 0);

      const wallHeight = this.renderMode === '3d' ? 14 : 0;
      const t1 = this.toScreen(p.x - half, p.y - half, wallHeight);
      const t2 = this.toScreen(p.x + half, p.y - half, wallHeight);
      const t3 = this.toScreen(p.x + half, p.y + half, wallHeight);
      const t4 = this.toScreen(p.x - half, p.y + half, wallHeight);

      if (p.wallActive && p.wallHp > 0) {
        const wallRatio = Math.max(0, Math.min(1, p.wallHp / p.maxWallHp));
        ctx.save();

        // 1. Interior Citadel Energy Floor (fills the square tile)
        ctx.beginPath();
        ctx.moveTo(c1.x, c1.y);
        ctx.lineTo(c2.x, c2.y);
        ctx.lineTo(c3.x, c3.y);
        ctx.lineTo(c4.x, c4.y);
        ctx.closePath();
        if (p.wallHitFlash > 0) {
          ctx.fillStyle = isWhiteKing ? 'rgba(255, 255, 255, 0.65)' : 'rgba(255, 120, 120, 0.65)';
        } else {
          ctx.fillStyle = wallAura;
        }
        ctx.fill();

        // 2. 3D Wall Lateral Faces (Only in 3D mode)
        if (this.renderMode === '3d') {
          // Front Wall Face (c4 -> c3 -> t3 -> t4)
          ctx.beginPath();
          ctx.moveTo(c4.x, c4.y);
          ctx.lineTo(c3.x, c3.y);
          ctx.lineTo(t3.x, t3.y);
          ctx.lineTo(t4.x, t4.y);
          ctx.closePath();
          ctx.fillStyle = isWhiteKing ? 'rgba(212, 175, 55, 0.35)' : 'rgba(255, 71, 87, 0.35)';
          ctx.fill();
          ctx.strokeStyle = p.wallHitFlash > 0 ? '#ffffff' : wallColor;
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Left Wall Face (c1 -> c4 -> t4 -> t1)
          ctx.beginPath();
          ctx.moveTo(c1.x, c1.y);
          ctx.lineTo(c4.x, c4.y);
          ctx.lineTo(t4.x, t4.y);
          ctx.lineTo(t1.x, t1.y);
          ctx.closePath();
          ctx.fillStyle = isWhiteKing ? 'rgba(212, 175, 55, 0.25)' : 'rgba(255, 71, 87, 0.25)';
          ctx.fill();
          ctx.stroke();

          // Right Wall Face (c2 -> c3 -> t3 -> t2)
          ctx.beginPath();
          ctx.moveTo(c2.x, c2.y);
          ctx.lineTo(c3.x, c3.y);
          ctx.lineTo(t3.x, t3.y);
          ctx.lineTo(t2.x, t2.y);
          ctx.closePath();
          ctx.fillStyle = isWhiteKing ? 'rgba(212, 175, 55, 0.28)' : 'rgba(255, 71, 87, 0.28)';
          ctx.fill();
          ctx.stroke();
        }

        // 3. Fortress Perimeter Top Rim (Primary barrier stroke fitting the square)
        const rimCorners = this.renderMode === '3d' ? [t1, t2, t3, t4] : [c1, c2, c3, c4];
        ctx.beginPath();
        ctx.moveTo(rimCorners[0].x, rimCorners[0].y);
        ctx.lineTo(rimCorners[1].x, rimCorners[1].y);
        ctx.lineTo(rimCorners[2].x, rimCorners[2].y);
        ctx.lineTo(rimCorners[3].x, rimCorners[3].y);
        ctx.closePath();
        ctx.strokeStyle = p.wallHitFlash > 0 ? '#ffffff' : wallColor;
        ctx.lineWidth = Math.max(2.4, 4.2 * wallRatio);
        ctx.shadowColor = wallColor;
        ctx.shadowBlur = p.wallHitFlash > 0 ? 24 : 14;
        ctx.stroke();
        ctx.shadowBlur = 0;

        // 4. 4 Corner Bastion Nodes / Towers (at each corner of the chess square)
        rimCorners.forEach((pt, idx) => {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = p.wallHitFlash > 0 ? '#ffffff' : wallColor;
          ctx.shadowColor = wallColor;
          ctx.shadowBlur = 8;
          ctx.fill();
          ctx.shadowBlur = 0;

          // In 3D, draw vertical corner pylon posts
          if (this.renderMode === '3d') {
            const basePt = [c1, c2, c3, c4][idx];
            ctx.beginPath();
            ctx.moveTo(basePt.x, basePt.y);
            ctx.lineTo(pt.x, pt.y);
            ctx.strokeStyle = wallColor;
            ctx.lineWidth = 2.0;
            ctx.stroke();
          }
        });

        // 5. High-Tech Corner Brackets on the perimeter in 2D
        if (this.renderMode === '2d') {
          const bLen = Math.round(half * 0.26);
          ctx.strokeStyle = p.wallHitFlash > 0 ? '#ffffff' : (isWhiteKing ? '#ffffff' : '#ff7675');
          ctx.lineWidth = 2.0;
          // TL
          ctx.beginPath();
          ctx.moveTo(c1.x + bLen, c1.y); ctx.lineTo(c1.x, c1.y); ctx.lineTo(c1.x, c1.y + bLen);
          // TR
          ctx.moveTo(c2.x - bLen, c2.y); ctx.lineTo(c2.x, c2.y); ctx.lineTo(c2.x, c2.y + bLen);
          // BR
          ctx.moveTo(c3.x - bLen, c3.y); ctx.lineTo(c3.x, c3.y); ctx.lineTo(c3.x, c3.y - bLen);
          // BL
          ctx.moveTo(c4.x + bLen, c4.y); ctx.lineTo(c4.x, c4.y); ctx.lineTo(c4.x, c4.y - bLen);
          ctx.stroke();
        }

        ctx.restore();
      } else {
        // Wall is Broken: Draw fractured dashed perimeter indicator fitting the square
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(c1.x, c1.y);
        ctx.lineTo(c2.x, c2.y);
        ctx.lineTo(c3.x, c3.y);
        ctx.lineTo(c4.x, c4.y);
        ctx.closePath();
        ctx.strokeStyle = 'rgba(255, 71, 87, 0.45)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    ctx.translate(screenPos.x, screenPos.y);
    if (depthScale !== 1) {
      ctx.scale(depthScale, depthScale);
    }

    // Tactical Chess: Leaping Knight Visual Elevation (phases above the board)
    const isKnightLeap = p.type === 'knight' && p.isLeaping;
    if (isKnightLeap) {
      ctx.save();
      ctx.shadowColor = '#818cf8';
      ctx.shadowBlur = 20;
      ctx.scale(1.22, 1.22);
    }


    // Selection Halo (Smooth Golden Pulse)
    if (isSelected) {
      ctx.beginPath();
      ctx.ellipse(0, p.radius * 0.48, p.radius * 1.05, p.radius * 0.35, 0, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 2.8;
      ctx.shadowColor = '#ffd700';
      ctx.shadowBlur = 14;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // Hit Flash
    if (p.hitFlash > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 6, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 60, 60, ${p.hitFlash * 0.5})`;
      ctx.fill();
    }

    // Immovable Citadel Base Cornerstone Indicator (3D Mode)
    if (this.renderMode === '3d' && p.type === 'king' && !p.awakened) {
      const isWhiteKing = p.team === 'white';
      ctx.save();
      ctx.strokeStyle = isWhiteKing ? 'rgba(212, 175, 55, 0.45)' : 'rgba(255, 71, 87, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      const baseRy = p.radius * 0.36;
      ctx.beginPath();
      ctx.ellipse(0, p.radius * 0.52, p.radius * 0.86, baseRy, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    } else if (p.type === 'king' && p.awakened) {
      // Dynamic Glowing Pulsating Aura for Awakened Sovereign
      const isWhiteKing = p.team === 'white';
      const auraTime = performance.now() / 320;
      const pulse = Math.sin(auraTime) * 3;
      ctx.save();
      ctx.strokeStyle = isWhiteKing ? 'rgba(255, 215, 0, 0.9)' : 'rgba(255, 71, 87, 0.9)';
      ctx.lineWidth = 2.4;
      ctx.shadowColor = isWhiteKing ? '#ffd700' : '#ff4757';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      const baseRy = this.renderMode === '3d' ? (p.radius + 6 + pulse) * 0.42 : (p.radius + 6 + pulse);
      ctx.ellipse(0, this.renderMode === '3d' ? p.radius * 0.48 : 0, p.radius + 6 + pulse, baseRy, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Draw the Master Staunton Vector Silhouette
    this.drawStauntonPiece(ctx, p.type, p.team, p.radius, this.pieceTheme);
    if (isKnightLeap) {
      ctx.restore();
    }

    // Veteran Pawn Badge: Golden star indicating combat kill & promotion readiness
    if (p.type === 'pawn' && !p.promoted && p.killedNonPawn) {
      ctx.save();
      ctx.font = `bold ${Math.max(12, Math.round(p.radius * 0.62))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd700';
      ctx.shadowColor = '#000000';
      ctx.shadowBlur = 6;
      ctx.fillText('★', 0, -p.radius * 1.15);
      ctx.restore();
    }

    const isHovered = (this.hoveredPiece === p) || isSelected;

    // King Fortress Wall Durability Bar & Status Badge (Shown when hovered, selected, or hit)
    if (p.type === 'king') {
      const isWhiteKing = p.team === 'white';
      if (p.wallActive && p.wallHp > 0) {
        if (isHovered || p.wallHitFlash > 0) {
          const wallRatio = Math.max(0, p.wallHp / p.maxWallHp);
          const wallBarW = p.radius * 2.2;
          const wallBarH = 5;
          const wallBarY = -p.radius * 1.58;

          ctx.fillStyle = 'rgba(0, 0, 0, 0.88)';
          ctx.fillRect(-wallBarW / 2, wallBarY, wallBarW, wallBarH);

          const wallGrad = ctx.createLinearGradient(-wallBarW / 2, 0, wallBarW / 2, 0);
          if (isWhiteKing) {
            wallGrad.addColorStop(0, '#ffd700');
            wallGrad.addColorStop(1, '#00e1d9');
          } else {
            wallGrad.addColorStop(0, '#ff4757');
            wallGrad.addColorStop(1, '#ff7675');
          }
          ctx.fillStyle = wallGrad;
          ctx.fillRect(-wallBarW / 2, wallBarY, wallBarW * wallRatio, wallBarH);
          ctx.strokeStyle = isWhiteKing ? 'rgba(255, 215, 0, 0.8)' : 'rgba(255, 71, 87, 0.8)';
          ctx.lineWidth = 0.8;
          ctx.strokeRect(-wallBarW / 2, wallBarY, wallBarW, wallBarH);

          // Wall Text Badge
          ctx.save();
          ctx.font = `800 ${Math.max(9, Math.round(p.radius * 0.38))}px monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillStyle = isWhiteKing ? '#ffd700' : '#ff7675';
          ctx.shadowColor = '#000';
          ctx.shadowBlur = 4;
          ctx.fillText(`🛡️ FORTRESS WALL ${Math.round(p.wallHp)}/${p.maxWallHp}`, 0, wallBarY - 2);
          ctx.restore();
        }
      } else if (p.awakened && isHovered) {
        // King is Awakened: Show Majestic Radiant Sovereign Pill
        ctx.save();
        ctx.font = `800 ${Math.max(9, Math.round(p.radius * 0.38))}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = isWhiteKing ? '#ffd700' : '#ff7675';
        ctx.shadowColor = isWhiteKing ? 'rgba(255, 215, 0, 0.8)' : 'rgba(255, 71, 87, 0.8)';
        ctx.shadowBlur = 8;
        ctx.fillText(`👑 SOVEREIGN AWAKENED`, 0, -p.radius * 1.55);
        ctx.restore();
      } else if (!p.awakened && isHovered) {
        // Wall is Broken: Show Alert Pill
        ctx.save();
        ctx.font = `800 ${Math.max(9, Math.round(p.radius * 0.36))}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = '#ff4757';
        ctx.shadowColor = '#000';
        ctx.shadowBlur = 5;
        ctx.fillText(`⚠️ CITADEL EXPOSED`, 0, -p.radius * 1.55);
        ctx.restore();
      }
    }

    // Mini Health Bar & Numeric Durability Badge (Only visible on hover/selection per user requirement!)
    if (isHovered) {
      const barW = p.radius * 1.8;
      const barH = 4;
      const barY = -p.radius * 1.25;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.fillRect(-barW / 2, barY, barW, barH);
      const hpRatio = Math.max(0, Math.min(1, p.hp / p.maxHp));
      ctx.fillStyle = hpRatio > 0.6 ? '#10b981' : (hpRatio > 0.25 ? '#f59e0b' : '#ff3b4e');
      ctx.fillRect(-barW / 2, barY, barW * hpRatio, barH);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(-barW / 2, barY, barW, barH);

      // HP Numeric Pill at top-right of piece
      ctx.save();
      ctx.font = `800 ${Math.max(9, Math.round(p.radius * 0.42))}px monospace`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      const hpText = `${Math.round(p.hp)}`;
      const textW = ctx.measureText(hpText).width;
      const pillX = p.radius * 0.95;
      const pillY = -p.radius * 1.15;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
      ctx.fillRect(pillX - textW - 4, pillY, textW + 4, 11);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = 0.6;
      ctx.strokeRect(pillX - textW - 4, pillY, textW + 4, 11);
      ctx.fillStyle = hpRatio > 0.6 ? '#6ee7b7' : (hpRatio > 0.25 ? '#fcd34d' : '#fca5a5');
      ctx.fillText(hpText, pillX - 2, pillY + 1);
      ctx.restore();
    }

    ctx.restore();
  }

  renderVFX() {
    const ctx = this.ctx;

    // Kinetic Comet Motion Trails behind fast-moving pieces
    if (this.cometTrails && this.cometTrails.length > 0) {
      for (let i = this.cometTrails.length - 1; i >= 0; i--) {
        const ct = this.cometTrails[i];
        ct.alpha -= 0.028;
        ct.r *= 0.94;
        if (ct.alpha <= 0.01 || ct.r < 1.2) {
          this.cometTrails.splice(i, 1);
          continue;
        }
        const pos = this.toScreen(ct.x, ct.y, this.renderMode === '3d' ? 5 : 0);
        ctx.save();
        ctx.globalAlpha = Math.max(0, ct.alpha);
        ctx.fillStyle = ct.color;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, ct.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Expanding Holographic Shockwaves
    this.shockwaves.forEach((sw) => {
      const pos = this.toScreen(sw.x, sw.y, this.renderMode === '3d' ? 4 : 0);
      ctx.save();
      ctx.beginPath();
      if (this.renderMode === '3d') {
        ctx.ellipse(pos.x, pos.y, sw.radius * 1.08, sw.radius * 0.48, 0, 0, Math.PI * 2);
      } else {
        ctx.arc(pos.x, pos.y, sw.radius, 0, Math.PI * 2);
      }
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = Math.max(0, sw.alpha);
      ctx.lineWidth = sw.lineWidth;
      ctx.shadowColor = sw.color;
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.restore();
    });

    // Cap particles array so sustained multi-piece collisions never drop frames
    if (this.particles.length > 160) {
      this.particles.splice(0, this.particles.length - 160);
    }

    // Particles (v3.3.0 theme-aware rendering: stars, nebulae, lightning diamonds, embers)
    // Skip expensive canvas shadowBlur on tiny/faded particles for silky-smooth 60+ FPS
    this.particles.forEach((p) => {
      const pos = this.toScreen(p.x, p.y, this.renderMode === '3d' ? 8 : 0);
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      const useGlow = p.alpha > 0.55 && p.radius > 2.0 && this.particles.length < 70;
      
      if (p.shape === 'star') {
        ctx.fillStyle = p.color;
        if (useGlow) { ctx.shadowColor = p.color; ctx.shadowBlur = 5; }
        ctx.beginPath();
        const r = p.radius * 1.4;
        ctx.moveTo(pos.x, pos.y - r);
        ctx.quadraticCurveTo(pos.x, pos.y, pos.x + r, pos.y);
        ctx.quadraticCurveTo(pos.x, pos.y, pos.x, pos.y + r);
        ctx.quadraticCurveTo(pos.x, pos.y, pos.x - r, pos.y);
        ctx.quadraticCurveTo(pos.x, pos.y, pos.x, pos.y - r);
        ctx.fill();
      } else if (p.shape === 'nebula') {
        if (useGlow) { ctx.shadowColor = p.color; ctx.shadowBlur = 7; }
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'lightning') {
        ctx.fillStyle = p.color;
        if (useGlow) { ctx.shadowColor = p.color; ctx.shadowBlur = 6; }
        ctx.beginPath();
        const s = p.radius * 1.2;
        ctx.moveTo(pos.x, pos.y - s);
        ctx.lineTo(pos.x + s, pos.y);
        ctx.lineTo(pos.x, pos.y + s);
        ctx.lineTo(pos.x - s, pos.y);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        if (p.shape === 'ember' && useGlow) {
          ctx.shadowColor = '#ff4500';
          ctx.shadowBlur = 5;
        }
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });
    ctx.globalAlpha = 1;

    // Floating Damage Text
    this.damageNumbers.forEach((dn) => {
      const pos = this.toScreen(dn.x, dn.y, this.renderMode === '3d' ? 14 : 0);
      ctx.save();
      ctx.font = `800 ${dn.size}px Outfit, sans-serif`;
      ctx.fillStyle = dn.color;
      ctx.textAlign = 'center';
      ctx.globalAlpha = Math.max(0, dn.alpha);
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 6;
      ctx.fillText(dn.text, pos.x, pos.y);
      ctx.restore();
    });
  }

  loop(timestamp) {
    if (!this.lastTime) this.lastTime = timestamp;
    const rawElapsed = Math.min((timestamp - this.lastTime) / 1000, 0.1);
    this.lastTime = timestamp;

    // Cinematic Slo-Mo time dilation interpolation
    if (this.sloMoTimer > 0) {
      this.sloMoTimer -= rawElapsed;
      if (this.sloMoTimer <= 0) {
        this.targetTimeScale = 1.0;
        if (this.engine3d && typeof this.engine3d.onSloMo === 'function') {
          this.engine3d.onSloMo(false);
        }
      }
    }
    const lerpSpeed = (this.targetTimeScale < (this.timeScale || 1.0)) ? 0.35 : 0.12;
    this.timeScale = (this.timeScale || 1.0) + (this.targetTimeScale - (this.timeScale || 1.0)) * lerpSpeed;
    const elapsed = rawElapsed * this.timeScale;

    try {
      // Update Turn Timer Ring (cached DOM ref + dirty-check avoids 60-144 style recalcs/sec)
      if (!this.isGameOver) {
        if (!this._turnTimerRing || !this._turnTimerRing.isConnected) {
          this._turnTimerRing = document.getElementById('turnTimerRing');
        }
        const ring = this._turnTimerRing;
        if (ring) {
          if (!this.turnStartTime) this.turnStartTime = timestamp;
          const elapsedTurn = (timestamp - this.turnStartTime) / 1000;
          const budget = this.turnBudget || 45;
          const remaining = Math.max(0, budget - elapsedTurn);
          const frac = remaining / budget;
          const dashVal = Math.round(97.4 * (1 - frac) * 4) / 4;
          if (Math.abs(dashVal - (this._lastTimerDash ?? -1)) >= 0.25) {
            this._lastTimerDash = dashVal;
            ring.style.strokeDashoffset = dashVal + 'px';
          }
          const nextCls = remaining <= 5 ? 'turn-timer-circle critical'
                        : remaining <= 12 ? 'turn-timer-circle warning'
                        : 'turn-timer-circle';
          if (nextCls !== this._lastTimerClass) {
            this._lastTimerClass = nextCls;
            ring.setAttribute('class', nextCls);
          }
        }
      }

      this.ctx.save();
      if (this.screenShake > 0) {
        const sx = (Math.random() - 0.5) * this.screenShake;
        const sy = (Math.random() - 0.5) * this.screenShake;
        this.ctx.translate(sx, sy);
      }

      // Fixed-timestep 60Hz physics accumulator (deterministic simulation across 30Hz - 144Hz)
      // Brief hit-stop freeze frames pause physics integration on critical impacts for punchy weight
      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - rawElapsed);
      } else {
        this.physicsAccumulator = (this.physicsAccumulator || 0) + elapsed;
        const fixedDt = 1 / 60;
        let subSteps = 0;
        while (this.physicsAccumulator >= fixedDt && subSteps < 5) {
          this.updatePhysics(fixedDt);
          this.physicsAccumulator -= fixedDt;
          subSteps++;
        }
        if (subSteps >= 5) {
          this.physicsAccumulator = 0;
        }
      }

      if (this.renderMode === '3d' && this.engine3d) {
        this.engine3d.update(elapsed);
        this.engine3d.render();
      } else {
        this.renderBoard();
        this.renderDeployables();
        this.renderDeployPreview();
        this.renderTrajectory();

        // Sort pieces by Y for proper 3D depth layering (dragged piece on top)
        const sortedPieces = [...this.pieces].sort((a, b) => {
          if (a === this.selectedPiece && this.isDragging) return 1;
          if (b === this.selectedPiece && this.isDragging) return -1;
          return a.y - b.y;
        });
        sortedPieces.forEach(p => this.renderPiece(p));

        this.renderVFX();
      }
      this.ctx.restore();
    } catch (err) {
      console.error('Arena render loop error:', err);
    }

    this._rAFId = requestAnimationFrame(this._boundLoop || this.loop.bind(this));
  }

  /**
   * Renders active deployable items (Indestructible Walls and Landmines) in 2D mode
   */
  renderDeployables() {
    if (!this.deployables || this.deployables.length === 0) return;
    const ctx = this.ctx;
    const layout = this.getBoardLayout();
    const sqSize = layout.sqSize;

    this.deployables.forEach(d => {
      if (!d.active && d.type === 'mine') return; // Blown up mines vanish

      const centerScreen = this.toScreen(d.x, d.y, this.renderMode === '3d' ? 8 : 0);
      const half = d.half || Math.round(sqSize * 0.47);

      if (d.type === 'wall') {
        // --- Indestructible Fortress Barricade Tile ---
        const c1 = this.toScreen(d.x - half, d.y - half);
        const c2 = this.toScreen(d.x + half, d.y - half);
        const c3 = this.toScreen(d.x + half, d.y + half);
        const c4 = this.toScreen(d.x - half, d.y + half);

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(c1.x, c1.y);
        ctx.lineTo(c2.x, c2.y);
        ctx.lineTo(c3.x, c3.y);
        ctx.lineTo(c4.x, c4.y);
        ctx.closePath();

        // Heavy reinforced alloy fill
        const grad = ctx.createLinearGradient(c1.x, c1.y, c3.x, c3.y);
        grad.addColorStop(0, '#1e293b');
        grad.addColorStop(0.5, '#0f172a');
        grad.addColorStop(1, '#020617');
        ctx.fillStyle = grad;
        ctx.fill();

        // Glowing cyan energy border
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#38bdf8';
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 10;
        ctx.stroke();

        // Inner cross-braced energy reinforcement
        ctx.beginPath();
        ctx.moveTo(c1.x + 6, c1.y + 6);
        ctx.lineTo(c3.x - 6, c3.y - 6);
        ctx.moveTo(c2.x - 6, c2.y + 6);
        ctx.lineTo(c4.x + 6, c4.y - 6);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // 4 Corner structural bolts
        const cornerOffsets = [
          [-half + 8, -half + 8],
          [half - 8, -half + 8],
          [half - 8, half - 8],
          [-half + 8, half - 8]
        ];
        cornerOffsets.forEach(([ox, oy]) => {
          const bp = this.toScreen(d.x + ox, d.y + oy);
          ctx.beginPath();
          ctx.arc(bp.x, bp.y, 3, 0, Math.PI * 2);
          ctx.fillStyle = '#94a3b8';
          ctx.fill();
        });

        // Fortress Icon / Crest
        ctx.shadowBlur = 6;
        ctx.shadowColor = '#38bdf8';
        ctx.font = `bold ${Math.round(sqSize * 0.38)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🛡️', centerScreen.x, centerScreen.y);

        ctx.restore();
      } else if (d.type === 'mine') {
        // --- Tactical Landmine Disc ---
        ctx.save();
        const rad = d.radius || Math.round(sqSize * 0.36);

        // Pulsating Proximity Glow
        const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.006);
        ctx.beginPath();
        ctx.arc(centerScreen.x, centerScreen.y, rad * (1.1 + pulse * 0.15), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(239, 68, 68, ${0.25 + pulse * 0.35})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Dark Metallic Body
        ctx.beginPath();
        ctx.arc(centerScreen.x, centerScreen.y, rad, 0, Math.PI * 2);
        const mGrad = ctx.createRadialGradient(centerScreen.x, centerScreen.y, rad * 0.2, centerScreen.x, centerScreen.y, rad);
        mGrad.addColorStop(0, '#334155');
        mGrad.addColorStop(0.7, '#1e293b');
        mGrad.addColorStop(1, '#090d16');
        ctx.fillStyle = mGrad;
        ctx.fill();

        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Center Blinking Beacon
        const beaconPulse = Math.sin(performance.now() * 0.01) > 0;
        ctx.beginPath();
        ctx.arc(centerScreen.x, centerScreen.y, rad * 0.28, 0, Math.PI * 2);
        ctx.fillStyle = beaconPulse ? '#ef4444' : '#7f1d1d';
        ctx.shadowColor = '#ef4444';
        ctx.shadowBlur = beaconPulse ? 14 : 2;
        ctx.fill();

        // Tactical Glyph
        ctx.font = `${Math.round(sqSize * 0.28)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('💣', centerScreen.x, centerScreen.y - 1);

        ctx.restore();
      }
    });
  }

  /**
   * Renders placement hover preview tile and ghost silhouette in 2D mode
   */
  renderDeployPreview() {
    if (!this.deployMode || !this.deployHoverTile) return;
    const { col, row } = this.deployHoverTile;
    if (col < 0 || col >= 8 || row < 0 || row >= 8) return;

    const ctx = this.ctx;
    const layout = this.getBoardLayout();
    const sqSize = layout.sqSize;
    const isValid = this.canDeployAt(col, row, this.deployMode);

    const sqX = layout.gridOriginX + col * sqSize;
    const sqY = layout.gridOriginY + row * sqSize;

    const p1 = this.toScreen(sqX, sqY);
    const p2 = this.toScreen(sqX + sqSize, sqY);
    const p3 = this.toScreen(sqX + sqSize, sqY + sqSize);
    const p4 = this.toScreen(sqX, sqY + sqSize);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.lineTo(p4.x, p4.y);
    ctx.closePath();

    ctx.fillStyle = isValid ? 'rgba(16, 185, 129, 0.28)' : 'rgba(239, 68, 68, 0.32)';
    ctx.fill();

    ctx.lineWidth = 2.5;
    ctx.strokeStyle = isValid ? '#10b981' : '#ef4444';
    ctx.shadowColor = isValid ? '#10b981' : '#ef4444';
    ctx.shadowBlur = 12;
    ctx.stroke();

    // Center ghost preview icon
    const centerX = (p1.x + p3.x) / 2;
    const centerY = (p1.y + p3.y) / 2;
    ctx.font = `${Math.round(sqSize * 0.46)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = 0.85;
    ctx.fillText(this.deployMode === 'wall' ? '🧱' : '💣', centerX, centerY);

    // Subtitle indicator
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillStyle = isValid ? '#6ee7b7' : '#fca5a5';
    ctx.shadowBlur = 4;
    ctx.fillText(isValid ? (this.deployMode === 'wall' ? 'PLACE WALL' : 'ARM MINE') : 'BLOCKED', centerX, centerY + sqSize * 0.32);

    ctx.restore();
  }

  /**
   * Cleanup method to prevent memory leaks on page navigation.
   * Cancels rAF, removes global event listeners, and stops audio drones.
   */
  destroy() {
    if (this._rAFId) {
      cancelAnimationFrame(this._rAFId);
      this._rAFId = null;
    }
    if (this._visibilityHandler) {
      document.removeEventListener('visibilitychange', this._visibilityHandler);
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    }
    if (this._arenaListeners && Array.isArray(this._arenaListeners)) {
      for (const item of this._arenaListeners) {
        try {
          item.target.removeEventListener(item.evt, item.handler, item.opts);
        } catch (_) {}
      }
      this._arenaListeners = [];
    }
    if (this.engine3d && typeof this.engine3d.destroy === 'function') {
      try {
        this.engine3d.destroy();
      } catch (_) {}
    }
    if (this.audio) {
      this.audio.stopSuddenDeathDrone();
    }
    clearTimeout(this.botTimeout);
    clearTimeout(this.botAimTimeout);
    this._paused = true;
  }
}

// Global expose
window.ArchessArena = ArchessArena;
