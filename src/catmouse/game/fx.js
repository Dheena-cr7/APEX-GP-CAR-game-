import * as THREE from 'three';

// ── Particles: a small pool of confetti / sparkle meshes ──
export class Particles {
  constructor(scene, max = 260) {
    this.items = [];
    const geo = new THREE.OctahedronGeometry(0.08, 0);
    for (let i = 0; i < max; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ffd24a' }));
      m.visible = false;
      scene.add(m);
      this.items.push({ m, life: 0, v: new THREE.Vector3() });
    }
    this.i = 0;
  }
  burst(x, y, z, colors = ['#ffd24a'], count = 24, speed = 3, up = 3) {
    for (let k = 0; k < count; k++) {
      const p = this.items[this.i++ % this.items.length];
      p.m.position.set(x, y, z);
      p.m.material.color.set(colors[k % colors.length]);
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.6);
      p.v.set(Math.cos(a) * s, up * (0.6 + Math.random() * 0.8), Math.sin(a) * s);
      p.life = p.max = 0.7 + Math.random() * 0.6;
      p.m.visible = true;
    }
  }
  update(dt) {
    for (const p of this.items) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.v.y -= 9 * dt;
      p.m.position.addScaledVector(p.v, dt);
      p.m.rotation.x += dt * 8; p.m.rotation.y += dt * 6;
      p.m.scale.setScalar(Math.max(0.01, p.life / p.max) * 1.6);
      if (p.life <= 0) p.m.visible = false;
    }
  }
}

// ── Sound: tiny WebAudio synth, so no audio files are needed ──
export class Sfx {
  constructor() { this.ctx = null; this.sfxVolume = 0.6; this.musicVolume = 0.35; this.muted = false; this.tension = 0; }
  unlock() {
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
      this.master = this.ctx.createGain(); this.master.gain.value = this.sfxVolume; this.master.connect(this.ctx.destination);
      this.musicBus = this.ctx.createGain(); this.musicBus.gain.value = this.musicVolume; this.musicBus.connect(this.ctx.destination);
      this.startMusic();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }
  setVolumes(sfx, music) {
    this.sfxVolume = sfx; this.musicVolume = music;
    if (this.master) { this.master.gain.value = sfx; this.musicBus.gain.value = music; }
  }
  tone(freq, dur = 0.12, { type = 'triangle', vol = 0.3, slide = 0, delay = 0, bus = null, at = null } = {}) {
    if (!this.ctx || this.muted || vol <= 0.001) return;
    const t = at ?? this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus || this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  noise(dur = 0.05, vol = 0.15, freq = 1800, { bus = null, at = null } = {}) {
    if (!this.ctx || this.muted || vol <= 0.001) return;
    const len = Math.floor(this.ctx.sampleRate * dur), buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = vol;
    src.connect(f).connect(g).connect(bus || this.master); src.start(at ?? 0);
  }
  /** @param v volume multiplier 0..1 (used for distance falloff) */
  play(name, v = 1) {
    switch (name) {
      case 'step':     return this.noise(0.04, 0.06 * v, 2400);
      case 'catStep':  return this.noise(0.06, 0.08 * v, 700);
      case 'clock':    return this.tone(1900, 0.03, { type: 'square', vol: 0.04 * v });
      case 'jump':     return this.tone(300, 0.18, { slide: 400, vol: 0.15 * v });
      case 'pickup':   [660, 880, 1100].forEach((f, i) => this.tone(f, 0.1, { delay: i * 0.06, vol: 0.2 * v })); return;
      case 'deliver':  [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, { delay: i * 0.07, vol: 0.22 * v, type: 'sine' })); return;
      case 'pounce':   return this.noise(0.12, 0.2 * v, 500);
      case 'catch':    this.tone(700, 0.35, { slide: -500, type: 'sawtooth', vol: 0.12 * v }); this.tone(220, 0.3, { type: 'square', vol: 0.08 * v, delay: 0.05 }); return;
      case 'rescue':   [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.14, { delay: i * 0.05, vol: 0.18 * v })); return;
      case 'drop':     return this.tone(400, 0.2, { slide: -250, vol: 0.15 * v });
      case 'beep':     return this.tone(660, 0.15, { type: 'square', vol: 0.1 * v });
      case 'go':       return this.tone(990, 0.4, { type: 'square', vol: 0.12 * v });
      case 'victory':  [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, 0.25, { delay: i * 0.13, vol: 0.2 * v, type: 'square' })); return;
      case 'defeat':   [392, 370, 349, 262].forEach((f, i) => this.tone(f, 0.4, { delay: i * 0.3, vol: 0.18 * v, type: 'sawtooth', slide: i === 3 ? -60 : 0 })); return;
      case 'bonk':     this.noise(0.08, 0.35 * v, 300); this.tone(180, 0.25, { type: 'square', slide: -90, vol: 0.14 * v });
                       [1568, 1760, 1976].forEach((f, i) => this.tone(f, 0.09, { delay: 0.12 + i * 0.09, vol: 0.07 * v, type: 'sine' })); return; // "boing" + tweeting stars
      case 'glue':     this.noise(0.25, 0.25 * v, 400); this.tone(140, 0.4, { slide: -60, vol: 0.12 * v, type: 'sine' }); return;               // squelch
      case 'trapSet':  this.noise(0.06, 0.15 * v, 900); this.tone(260, 0.12, { vol: 0.1 * v, type: 'sine' }); return;
      case 'pour':     for (let i = 0; i < 5; i++) this.tone(500 + i * 90, 0.07, { delay: i * 0.05, vol: 0.07 * v, type: 'sine' }); return;  // glug glug
      case 'slip':     this.tone(900, 0.55, { slide: -700, type: 'sawtooth', vol: 0.1 * v }); this.noise(0.4, 0.15 * v, 1400); return;  // wheeee-thud
      case 'free':     [523, 784, 1046].forEach((f, i) => this.tone(f, 0.12, { delay: i * 0.05, vol: 0.16 * v })); return;
      case 'throw':    return this.tone(500, 0.35, { slide: 500, vol: 0.12 * v, type: 'sine' });
      case 'land':     this.noise(0.07, 0.18 * v, 600); return this.tone(260, 0.12, { slide: -120, vol: 0.12 * v, type: 'sine' });   // cheese thump
      case 'alarm':    this.tone(880, 0.12, { type: 'square', vol: 0.08 * v }); this.tone(660, 0.12, { type: 'square', vol: 0.08 * v, delay: 0.14 }); return;
    }
  }

  // ── Music: a gentle procedural loop (pentatonic plucks + soft bass). `tension` 0..1 adds a ticking
  //    percussion layer and a faster pulse when the cat is close. Scheduled ahead with the audio clock. ──
  startMusic() {
    const bpm = 96, step = 60 / bpm / 2;             // eighth notes
    const scale = [0, 2, 4, 7, 9, 12, 14, 16];        // major pentatonic
    const chords = [0, -3, 5, 7];                      // I – vi – IV – V roots (semitones from C)
    const melody = [4, 2, 0, 2, 4, 4, 3, 1, 2, 1, 0, 1, 2, 4, 5, 4];
    const midi = n => 440 * Math.pow(2, (n - 69) / 12);
    let i = 0, next = this.ctx.currentTime + 0.1;
    const tick = () => {
      if (!this.ctx) return;
      while (next < this.ctx.currentTime + 0.25) {
        const bar = Math.floor(i / 8) % 4, root = 60 + chords[bar];
        const bus = this.musicBus;
        if (i % 8 === 0) this.tone(midi(root - 24), step * 7, { type: 'sine', vol: 0.22, at: next, bus });
        if (i % 8 === 4) this.tone(midi(root - 17), step * 3, { type: 'sine', vol: 0.12, at: next, bus });
        if (i % 2 === 0 || Math.random() < 0.35) {
          const n = 72 + chords[bar] + scale[melody[i % melody.length] % scale.length];
          this.tone(midi(n), step * 1.6, { type: 'triangle', vol: 0.06 + Math.random() * 0.03, at: next, bus });
        }
        if (this.tension > 0.05) {
          this.noise(0.03, 0.05 * this.tension, 6000, { bus, at: next });
          if (i % 2 === 1) this.noise(0.02, 0.03 * this.tension, 9000, { bus, at: next });
          if (i % 4 === 0) this.tone(midi(root - 12), step * 0.8, { type: 'square', vol: 0.03 * this.tension, at: next, bus });
        }
        next += step; i++;
      }
      this.musicTimer = setTimeout(tick, 80);
    };
    tick();
  }
}
