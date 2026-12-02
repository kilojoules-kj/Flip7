/* Nova Streak — tiny WebAudio synth. No audio files needed. */
(function () {
  'use strict';
  const NS = (window.NS = window.NS || {});

  let muted = false;
  try {
    muted = localStorage.getItem('nova-muted') === '1';
  } catch (e) {
    /* storage unavailable */
  }

  const Sound = {
    ctx: null,
    master: null,
    noiseBuf: null,
    get muted() {
      return muted;
    },
    set muted(v) {
      muted = !!v;
      try {
        localStorage.setItem('nova-muted', muted ? '1' : '0');
      } catch (e) {
        /* ignore */
      }
    },

    ac() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.7;
        this.master.connect(this.ctx.destination);
        const len = this.ctx.sampleRate;
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    },

    tone(freq, dur, o = {}) {
      if (muted) return;
      const ac = this.ac();
      if (!ac) return;
      const { type = 'sine', vol = 0.15, at = 0, slide = null, attack = 0.006 } = o;
      const t = ac.currentTime + at;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    },

    noise(dur, o = {}) {
      if (muted) return;
      const ac = this.ac();
      if (!ac) return;
      const { vol = 0.15, freq = 2000, at = 0, q = 0.8, sweep = null } = o;
      const t = ac.currentTime + at;
      const src = ac.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = ac.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(freq, t);
      if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
      f.Q.value = q;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g).connect(this.master);
      src.start(t, Math.random() * 0.5);
      src.stop(t + dur + 0.05);
    },

    deal() {
      this.noise(0.09, { vol: 0.12, freq: 3500, sweep: 1500 });
    },
    flip() {
      this.tone(980, 0.05, { type: 'triangle', vol: 0.06 });
    },
    click() {
      this.tone(660, 0.04, { type: 'square', vol: 0.04 });
    },
    bust() {
      this.tone(240, 0.55, { type: 'sawtooth', vol: 0.12, slide: 50 });
      this.noise(0.4, { vol: 0.22, freq: 500, sweep: 120 });
    },
    stay() {
      this.tone(523, 0.16, { vol: 0.12, type: 'triangle' });
      this.tone(784, 0.28, { vol: 0.12, type: 'triangle', at: 0.09 });
    },
    stasis() {
      [1568, 2093, 2637, 3136].forEach((f, i) => this.tone(f, 0.5, { vol: 0.05, at: i * 0.05 }));
      this.noise(0.5, { vol: 0.06, freq: 6000 });
    },
    meteor() {
      this.noise(0.7, { vol: 0.25, freq: 1800, sweep: 200 });
      this.tone(700, 0.6, { type: 'sawtooth', vol: 0.05, slide: 70 });
    },
    shield() {
      this.tone(392, 0.35, { type: 'triangle', vol: 0.14, slide: 784 });
      this.tone(588, 0.35, { type: 'sine', vol: 0.06, slide: 1176, at: 0.04 });
    },
    bonus() {
      [523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) =>
        this.tone(f, 0.32, { vol: 0.1, at: i * 0.07, type: 'triangle' })
      );
    },
    shuffle() {
      for (let i = 0; i < 6; i++) this.noise(0.06, { vol: 0.1, freq: 2500 + i * 200, at: i * 0.05 });
    },
    win() {
      const notes = [523, 659, 784, 1047, 784, 1047, 1319];
      notes.forEach((f, i) => this.tone(f, i === notes.length - 1 ? 0.9 : 0.22, { vol: 0.12, at: i * 0.13, type: 'triangle' }));
      this.tone(262, 1.4, { vol: 0.06, at: 0.78, type: 'sine' });
    },
  };

  NS.Sound = Sound;
})();
