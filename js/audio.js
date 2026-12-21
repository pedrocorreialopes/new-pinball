/* ============================================================
   Pinball Brasil — efeitos sonoros sintetizados (WebAudio)
   Nenhum arquivo de áudio: tudo é gerado em tempo real.
   ============================================================ */
window.PinballAudio = (function () {
  'use strict';

  let ctx = null;
  let master = null;
  let enabled = true;
  let noiseBuffer = null;
  let lastWall = 0;
  let lastBump = 0;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);

      // ruído branco reutilizável
      const len = Math.floor(ctx.sampleRate * 0.6);
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  function resume() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }

  function tone(o) {
    if (!enabled) return;
    const c = ensure();
    if (!c) return;
    const t0 = c.currentTime + (o.delay || 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(o.freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + o.dur);
    const vol = (o.vol == null ? 0.2 : o.vol);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + o.dur + 0.03);
  }

  function noise(o) {
    if (!enabled) return;
    const c = ensure();
    if (!c || !noiseBuffer) return;
    const t0 = c.currentTime + (o.delay || 0);
    const src = c.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = c.createBiquadFilter();
    filter.type = o.filter || 'bandpass';
    filter.frequency.setValueAtTime(o.freq || 900, t0);
    if (o.to) filter.frequency.exponentialRampToValueAtTime(Math.max(40, o.to), t0 + o.dur);
    filter.Q.value = o.q == null ? 0.9 : o.q;
    const g = c.createGain();
    const vol = (o.vol == null ? 0.18 : o.vol);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    src.connect(filter).connect(g).connect(master);
    src.start(t0);
    src.stop(t0 + o.dur + 0.02);
  }

  const api = {
    unlock() { resume(); },
    setEnabled(v) {
      enabled = !!v;
      if (enabled) resume();
    },
    isEnabled() { return enabled; },

    flipper() {
      tone({ freq: 180, to: 90, dur: 0.08, type: 'triangle', vol: 0.12 });
      noise({ freq: 1400, dur: 0.045, vol: 0.05 });
    },

    bumper() {
      const now = performance.now();
      if (now - lastBump < 55) return;
      lastBump = now;
      tone({ freq: 620, to: 980, dur: 0.13, type: 'square', vol: 0.16 });
      tone({ freq: 1240, to: 1560, dur: 0.07, type: 'triangle', vol: 0.1, delay: 0.02 });
    },

    sling() {
      tone({ freq: 300, to: 140, dur: 0.09, type: 'sawtooth', vol: 0.14 });
      noise({ freq: 2200, dur: 0.05, vol: 0.07 });
    },

    wallHit(speed) {
      const now = performance.now();
      if (now - lastWall < 70) return;
      const v = Math.min(0.12, 0.012 * speed);
      if (v < 0.012) return;
      lastWall = now;
      noise({ freq: 700 + speed * 30, dur: 0.05, vol: v, q: 1.4 });
      tone({ freq: 120 + speed * 4, to: 70, dur: 0.05, type: 'sine', vol: v * 0.7 });
    },

    target() {
      tone({ freq: 880, dur: 0.06, type: 'square', vol: 0.13 });
      tone({ freq: 1320, dur: 0.09, type: 'square', vol: 0.11, delay: 0.05 });
    },

    rollover(n) {
      tone({ freq: 660 + n * 180, to: 990 + n * 220, dur: 0.12, type: 'triangle', vol: 0.12 });
    },

    bonus() {
      [0, 0.07, 0.14, 0.21].forEach((d, i) => {
        tone({ freq: 523.25 * Math.pow(1.26, i), dur: 0.16, type: 'triangle', vol: 0.14, delay: d });
      });
    },

    jackpot() {
      [0, 0.06, 0.12, 0.18, 0.26].forEach((d, i) => {
        tone({ freq: 784 * Math.pow(1.19, i), dur: 0.2, type: 'square', vol: 0.11, delay: d });
      });
      noise({ freq: 3200, to: 900, dur: 0.35, vol: 0.08, delay: 0.02 });
    },

    launch(power) {
      noise({ freq: 260, to: 2400, dur: 0.24, vol: 0.1 + power * 0.1, q: 1.2 });
      tone({ freq: 150, to: 520 + power * 220, dur: 0.2, type: 'sawtooth', vol: 0.1 });
    },

    charge() {
      tone({ freq: 90, to: 190, dur: 0.5, type: 'sawtooth', vol: 0.05 });
    },

    drain() {
      tone({ freq: 392, to: 92, dur: 0.55, type: 'sawtooth', vol: 0.16 });
      noise({ freq: 900, to: 120, dur: 0.5, vol: 0.08 });
    },

    gameOver() {
      [0, 0.18, 0.36, 0.58].forEach((d, i) => {
        tone({ freq: [523.25, 440, 349.23, 261.63][i], dur: 0.42, type: 'triangle', vol: 0.16, delay: d });
      });
    },

    start() {
      [0, 0.1, 0.2].forEach((d, i) => {
        tone({ freq: [392, 523.25, 659.25][i], dur: 0.2, type: 'square', vol: 0.12, delay: d });
      });
    },

    extraBall() {
      [0, 0.09, 0.18, 0.27, 0.36].forEach((d, i) => {
        tone({ freq: 659.25 * Math.pow(1.122, i), dur: 0.22, type: 'triangle', vol: 0.15, delay: d });
      });
    }
  };

  return api;
})();
