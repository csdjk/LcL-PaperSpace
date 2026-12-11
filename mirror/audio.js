// 祈り紙 — ブラウザ内合成の超リアル紙フォーリー＆宇宙衝撃音（無音でも成立・iOS対策あり）

export class PaperAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuf = null;
    this.rustleGain = null;
    this.rustleFilter = null;
    this.bodyGain = null;
    this.bodyFilter = null;
    try {
      this.muted = localStorage.getItem('paper-space-muted') === '1';
    } catch {}
  }

  setMuted(m) {
    this.muted = !!m;
    try { localStorage.setItem('paper-space-muted', this.muted ? '1' : '0'); } catch {}
    if (this.muted && this.ctx) {
      this.rustleGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
      this.bodyGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this._initNoise();
      this._initRustleLoop();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    try {
      const b = this.ctx.createBuffer(1, 1, 22050);
      const s = this.ctx.createBufferSource();
      s.buffer = b;
      s.connect(this.ctx.destination);
      s.start(0);
    } catch {}
  }

  _initNoise() {
    const len = Math.floor(this.ctx.sampleRate * 1.6);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      // 乾いた上質紙らしい微細な高域の歯切れを混ぜたノイズ
      d[i] = w * 0.68 + (w - last) * 0.32;
      last = w;
    }
    this.noiseBuf = buf;
  }

  _initRustleLoop() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;

    // 1. 高域の乾いた紙擦れ（サッ／カサッ：3000〜5200Hz）
    const hiFilter = ctx.createBiquadFilter();
    hiFilter.type = 'bandpass';
    hiFilter.frequency.value = 3400;
    hiFilter.Q.value = 1.6;
    const hiGain = ctx.createGain();
    hiGain.gain.value = 0;

    // 2. 中低域の紙面のしなり・空気のたわみ音（パサッ／ペコッ：650〜1350Hz）
    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = 'bandpass';
    bodyFilter.frequency.value = 1050;
    bodyFilter.Q.value = 2.1;
    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0;

    src.connect(hiFilter);
    hiFilter.connect(hiGain);
    hiGain.connect(ctx.destination);

    src.connect(bodyFilter);
    bodyFilter.connect(bodyGain);
    bodyGain.connect(ctx.destination);

    src.start();

    this.rustleFilter = hiFilter;
    this.rustleGain = hiGain;
    this.bodyFilter = bodyFilter;
    this.bodyGain = bodyGain;
  }

  // 紙の端を掴んだ瞬間の極小「パッ／カサッ」めくり始め音
  playPickup(resistance = 0) {
    if (this.muted || !this.ctx || !this.noiseBuf) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(3400 - resistance * 1400, now);
    flt.Q.value = 1.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
    src.connect(flt);
    flt.connect(g);
    g.connect(ctx.destination);
    src.start(now, Math.random() * 0.5);
    src.stop(now + 0.05);
  }

  updateRustle(velocity, resistance, isOff) {
    if (!this.ctx || !this.rustleGain) return;
    const now = this.ctx.currentTime;
    if (this.muted || velocity < 0.05) {
      this.rustleGain.gain.setTargetAtTime(0, now, 0.032);
      this.bodyGain?.gain.setTargetAtTime(0, now, 0.035);
      return;
    }
    const hiVol = Math.min(0.095, 0.014 + velocity * 0.017);
    const bodyVol = Math.min(0.085, 0.010 + velocity * 0.015) * (0.7 + resistance * 0.55);
    const hiFreq = 3700 - resistance * 1700 + (isOff ? 400 : 0);
    const bodyFreq = 1150 - resistance * 520;
    this.rustleGain.gain.setTargetAtTime(hiVol, now, 0.025);
    this.rustleFilter.frequency.setTargetAtTime(Math.max(900, hiFreq), now, 0.035);
    this.bodyGain?.gain.setTargetAtTime(bodyVol, now, 0.03);
    this.bodyFilter?.frequency.setTargetAtTime(Math.max(320, bodyFreq), now, 0.04);
  }

  // 折り完了：着地空気クッション ＋ 指で折り目をしごく「キュッ・スーッ」音 ＋ 厚み重低音 ＋ 宇宙プリズム倍音！
  playFoldSnap(folds, quality, streak = 0) {
    if (this.muted || !this.ctx || !this.noiseBuf) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const jitter = 0.96 + Math.random() * 0.08;
    const heavy = Math.min(1, folds / 28);
    const cosmic = Math.max(0, Math.min(1, (folds - 29) / 36));

    // 1. 紙片がパタンと重なる乾いた着地スナップ
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime((2400 - heavy * 1250) * jitter, now);
    flt.Q.value = 1.3;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.3 + heavy * 0.08, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.08 + heavy * 0.05);
    src.connect(flt);
    flt.connect(ng);
    ng.connect(ctx.destination);
    src.start(now, Math.random() * 0.5);
    src.stop(now + 0.14);

    // 1b. 低い「パタン」：紙の束が重なる、こもった音と短い低音
    const body = ctx.createBufferSource();
    body.buffer = this.noiseBuf;
    const bf = ctx.createBiquadFilter();
    bf.type = 'lowpass';
    bf.frequency.setValueAtTime(900 - heavy * 400, now);
    bf.Q.value = 0.8;
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.55, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    body.connect(bf); bf.connect(bg); bg.connect(ctx.destination);
    body.start(now, Math.random() * 0.5);
    body.stop(now + 0.09);
    const thump = ctx.createOscillator();
    const tg = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(150 - heavy * 50, now);
    thump.frequency.exponentialRampToValueAtTime(52, now + 0.1);
    tg.gain.setValueAtTime(0.34, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    thump.connect(tg); tg.connect(ctx.destination);
    thump.start(now);
    thump.stop(now + 0.15);

    // 2. 折り目を指でしごく「スーッ／キュッ」のリアルな折り筋フォーリー（+24ms後から0.11秒スイープ！）
    const creaseSrc = ctx.createBufferSource();
    creaseSrc.buffer = this.noiseBuf;
    const cFlt = ctx.createBiquadFilter();
    cFlt.type = 'bandpass';
    const cStart = (2700 - heavy * 1100) * jitter;
    cFlt.frequency.setValueAtTime(Math.max(700, cStart), now + 0.022);
    cFlt.frequency.exponentialRampToValueAtTime(Math.max(1200, cStart * 1.85), now + 0.125);
    cFlt.Q.value = 2.6;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.001, now + 0.020);
    cg.gain.linearRampToValueAtTime(0.085 * (1 - heavy * 0.35), now + 0.045);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.135);
    creaseSrc.connect(cFlt);
    cFlt.connect(cg);
    cg.connect(ctx.destination);
    creaseSrc.start(now + 0.020, Math.random() * 0.4);
    creaseSrc.stop(now + 0.15);

    // 3. 厚みに応じた空気クッション＆重み着地音（30回〜サブベース衝撃！）
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = folds >= 30 ? 'sine' : 'triangle';
    const startFreq = (190 - heavy * 118) * jitter;
    osc.frequency.setValueAtTime(Math.max(46, startFreq), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, startFreq * (0.42 - cosmic * 0.14)), now + 0.11 + heavy * 0.13 + cosmic * 0.14);
    og.gain.setValueAtTime(0.075 + heavy * 0.17 + cosmic * 0.08, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.13 + heavy * 0.14 + cosmic * 0.18);
    osc.connect(og);
    og.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.48);

    // 4. 42回（月）以降：宇宙空間へ響く虹色プリズム倍音
    if (folds >= 42) {
      const prismScale = [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.5, 1567.98, 1975.5];
      const idx = (folds - 42) % prismScale.length;
      const baseF = prismScale[idx];
      [baseF, baseF * 1.5].forEach((freq, k) => {
        const p = ctx.createOscillator();
        const pg = ctx.createGain();
        p.type = 'sine';
        const t = now + k * 0.032;
        p.frequency.setValueAtTime(freq, t);
        p.frequency.exponentialRampToValueAtTime(freq * 1.03, t + 0.34);
        pg.gain.setValueAtTime(0.055 + cosmic * 0.03, t);
        pg.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
        p.connect(pg);
        pg.connect(ctx.destination);
        p.start(t);
        p.stop(t + 0.38);
      });
    }

    if (quality === 'good') {
      // いいね：小さく1回だけ「ポン」（ピッタリ！のキンより低く短い）
      const ping = ctx.createOscillator();
      const pg = ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(440, now);
      pg.gain.setValueAtTime(0.001, now);
      pg.gain.linearRampToValueAtTime(0.09, now + 0.008);
      pg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      ping.connect(pg);
      pg.connect(ctx.destination);
      ping.start(now);
      ping.stop(now + 0.25);
    }

    if (quality === 'perfect') {
      const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];
      const f = scale[Math.min(scale.length - 1, Math.max(0, streak - 1))];
      // 澄んだ「キン」：基音＋1オクターブ上を少し遅らせて。続けるほど上がる
      [[f, 0, 0.2, 0.5], [f * 2, 0.045, 0.12, 0.42], [f * 3, 0.045, 0.05, 0.3]].forEach(([fr, dl, gn, dur]) => {
        const ping = ctx.createOscillator();
        const pg = ctx.createGain();
        ping.type = 'sine';
        ping.frequency.setValueAtTime(fr, now + dl);
        pg.gain.setValueAtTime(0.001, now + dl);
        pg.gain.linearRampToValueAtTime(gn, now + dl + 0.008);
        pg.gain.exponentialRampToValueAtTime(0.001, now + dl + dur);
        ping.connect(pg);
        pg.connect(ctx.destination);
        ping.start(now + dl);
        ping.stop(now + dl + dur + 0.02);
      });
    }
  }

  playTrim() {
    if (this.muted || !this.ctx || !this.noiseBuf) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(3100, now);
    flt.frequency.linearRampToValueAtTime(1500, now + 0.16);
    flt.Q.value = 2.0;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(flt);
    flt.connect(g);
    g.connect(ctx.destination);
    src.start(now, Math.random() * 0.4);
    src.stop(now + 0.20);
  }

  playBounce() {
    if (this.muted || !this.ctx || !this.noiseBuf) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const jitter = 0.93 + Math.random() * 0.14;
    // パタッと弾性で開く紙のしなりノイズ＋低域エアパフ
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(1850 * jitter, now);
    flt.frequency.exponentialRampToValueAtTime(750 * jitter, now + 0.14);
    flt.Q.value = 1.6;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.10, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(flt);
    flt.connect(ng);
    ng.connect(ctx.destination);
    src.start(now, Math.random() * 0.4);
    src.stop(now + 0.18);

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220 * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(105 * jitter, now + 0.14);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playMilestone(folds) {
    if (this.muted || !this.ctx) return;
    if (folds >= 30) {
      this.playCosmicMilestone(folds);
      return;
    }
    const ctx = this.ctx, now = ctx.currentTime;
    const base = folds >= 25 ? 659.25 : folds >= 18 ? 587.33 : 523.25;
    [base, base * 1.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  // 千羽鶴がうまれた：紙のはばたき（パタパタ）と、小さな鈴。羽が増えるほど少しずつ高く
  playCrane(n = 1) {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx, now = ctx.currentTime + 0.02;
    for (let i = 0; i < 4; i++) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 2200 + i * 260; f.Q.value = 1.4;
      const g = ctx.createGain();
      const t = now + i * 0.075;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.11 - i * 0.018, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      src.connect(f); f.connect(g); g.connect(ctx.destination);
      src.start(t, Math.random() * 1.2, 0.08);
    }
    const scale = [0, 2, 4, 7, 9, 12, 14, 16];
    const base = 1318.5 * Math.pow(2, scale[(n - 1) % scale.length] / 12);
    [[1, 0.05], [2.76, 0.018], [5.4, 0.008]].forEach(([m, a]) => {
      const osc = ctx.createOscillator(), g = ctx.createGain();
      const t = now + 0.18;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * m, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(a, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9 / Math.sqrt(m));
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t); osc.stop(t + 1.0);
    });
  }

  playCosmicMilestone(folds) {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx, now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(folds >= 42 ? 96 : 82, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.65);
    sg.gain.setValueAtTime(0.24, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    sub.connect(sg);
    sg.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.75);

    let notes = [523.25, 659.25, 783.99, 987.77, 1318.5];
    if (folds >= 80) {
      notes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98, 2093.0, 2637.0];
    } else if (folds >= 51) {
      notes = [440.0, 554.37, 659.25, 880.0, 1108.73, 1318.5, 1760.0];
    } else if (folds >= 42) {
      notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
    }

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      const t = now + i * 0.068;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.075, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.05);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1.1);
    });
  }

  playCollapse() {
    this.playTrim();
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.45);
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = 420;
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(flt);
    flt.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.5);
  }
}
