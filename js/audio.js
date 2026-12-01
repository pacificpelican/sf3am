// WebAudio: moody ambient bed (drone + wind + rain + occasional foghorn) and small SFX. Procedural, no assets.
import { G, bus, rng, clamp } from './core.js';

export const audio = {
  ctx: null, master: null, music: null, muted: false, ready: false,
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.8; this.master.connect(ctx.destination);
    this.ambient = ctx.createGain(); this.ambient.gain.value = 0.5; this.ambient.connect(this.master);
    this.music = ctx.createGain(); this.music.gain.value = 1; this.music.connect(this.master);
    // drone pad (routed through its own gain so Scaffold channels can fade it; 1 = unchanged default)
    this.drone = ctx.createGain(); this.drone.gain.value = 1; this.drone.connect(this.ambient);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.connect(this.drone);
    [55, 82.41, 110.0, 164.81].forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = i % 2 ? 'sine' : 'triangle'; o.frequency.value = f; o.detune.value = (i - 1.5) * 6;
      const g = ctx.createGain(); g.gain.value = 0.05; o.connect(g); g.connect(lp); o.start();
    });
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 220; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    // noise buffer for wind / rain
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const mk = (type, freq, q) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.ambient); s.start(); return g; };
    this.wind = mk('bandpass', 380, 0.6); this.rain = mk('highpass', 2400, 0.4); this.city = mk('lowpass', 260, 0.3);
    this.ready = true;
    this.nextHorn = 20 + rng.range(10, 40);
  },
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
  /** Level of the ambient drone pad (1 = the default Music for SFO bed). */
  setDrone(level, tc = 0.6) { if (this.drone) this.drone.gain.setTargetAtTime(level, this.ctx.currentTime, tc); },
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05); },
  update(dt) {
    if (!this.ready) return;
    const t = this.ctx.currentTime, rain = G.weather ? G.weather.rain : 0, night = G.clock.isNight() ? 1 : 0;
    const outside = G.mode !== 'inside';
    this.wind.gain.setTargetAtTime(outside ? 0.05 + 0.04 * Math.sin(G.time * 0.13) + rain * 0.04 : 0.01, t, 0.5);
    this.rain.gain.setTargetAtTime(outside ? rain * 0.06 : rain * 0.015, t, 0.5);
    this.city.gain.setTargetAtTime(outside ? 0.08 * (1 - night * 0.5) : 0.02, t, 0.5);
    this.nextHorn -= dt;
    if (this.nextHorn <= 0 && outside) { this.nextHorn = 40 + rng.range(0, 50); this.tone(98, 2.6, 'sawtooth', 0.05, 0.6); this.tone(73.4, 2.6, 'sawtooth', 0.05, 0.6); }
  },
  /** tone(freq, dur, type, vol, attack, dest) */
  tone(f, dur = 0.2, type = 'sine', vol = 0.2, attack = 0.01, dest) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.master); o.start(t); o.stop(t + dur + 0.05);
  },
  sfx(name) {
    switch (name) {
      case 'honk': this.tone(330, 0.25, 'square', 0.08); this.tone(415, 0.25, 'square', 0.08); break;
      case 'coin': this.tone(988, 0.12, 'triangle', 0.15); setTimeout(() => this.tone(1319, 0.2, 'triangle', 0.15), 80); break;
      case 'door': this.tone(180, 0.12, 'triangle', 0.2); setTimeout(() => this.tone(130, 0.18, 'triangle', 0.2), 90); break;
      case 'bell': this.tone(1560, 0.5, 'sine', 0.15); setTimeout(() => this.tone(1560, 0.5, 'sine', 0.15), 220); break;
      case 'ui': this.tone(660, 0.07, 'triangle', 0.1); break;
      case 'pop': this.tone(520, 0.08, 'sine', 0.2); break;
      case 'win': [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, 0.25, 'triangle', 0.15), i * 110)); break;
      case 'lose': [330, 262, 196].forEach((f, i) => setTimeout(() => this.tone(f, 0.3, 'sawtooth', 0.08), i * 150)); break;
      case 'beep': this.tone(880, 0.12, 'square', 0.08); break;
      case 'go': this.tone(1175, 0.4, 'square', 0.1); break;
    }
  },
};
G.audio = audio;
bus.on('player:honk', () => audio.sfx('honk'));
bus.on('money', d => { if (d > 0) audio.sfx('coin'); });
