// 祈り紙 — ゲームの進み方（v23〜 角合わせの折り）
// つまむ → 運ぶ → 離す → 折り目を押さえる → 判定 → はみ出しを切る → 塔が伸びる
import {
  a4Sheet, area, ccw, containsPoint, closestOnBoundary, resolveFold, classifyFold, foldLine, splitByLine, normalize,
  minAreaRect,
} from './fold.js?v=53b82a24969bc81c';

export const REF_AREA = 1.0;              // 画面の紙の面積（いつもこの大きさにそろえる）
export const A4_AREA_M2 = 0.297 * 0.210;  // 本物の A4 の面積
export const BASE_T = 0.0001;             // 0.1mm
export const END_KEEP = 0.80;             // 残りが 80% を切ったら終わり（2026-12-09 依頼者：25% は簡単すぎ。80〜85% の案から、千羽鶴の36回に上手な人が届く 80%）
export const BOUNCE_FLAP = 0.22;          // 動いた側が紙の22%より小さいと、折れずに戻る（減点なし）
export const LIGHT_YEAR_M = 9.4607304725808e15;
export const PRESS_TIME = 0.16;           // 折り目を押さえる時間
export const LOOK_TIME = { perfect: 0.34, good: 0.42, slight: 0.55, big: 0.7, huge: 0.8 }; // どう折れたか見る時間

// 名所（厚み＝届いた高さ）。数字は本物の値で合わせてある
export const LANDMARKS = [
  { folds: 0, key: 'sheet' },
  { folds: 3, key: 'card' },
  { folds: 7, key: 'paperback' },
  { folds: 10, key: 'bread' },
  { folds: 13, key: 'desk' },
  { folds: 14, key: 'human' },
  { folds: 15, key: 'ceiling' },
  { folds: 18, key: 'building' },
  { folds: 22, key: 'tower' },
  { folds: 23, key: 'tallest' },
  { folds: 26, key: 'fuji' },
  { folds: 27, key: 'jet' },
  { folds: 30, key: 'space' },
  { folds: 32, key: 'station' },
  { folds: 37, key: 'earth' },
  { folds: 42, key: 'moon' },
  { folds: 51, key: 'sun' },
  { folds: 54, key: 'saturn' },
  { folds: 58, key: 'voyager' },
  { folds: 69, key: 'star' },
  { folds: 83, key: 'galaxy' },
  { folds: 88, key: 'andromeda' },
  { folds: 103, key: 'universe' },
  // 宇宙の果ての先（2026-12-09 依頼者「もっと先・どんどんファンタジー／バカに・別宇宙の別地球でループ」）
  { folds: 105, key: 'box' },
  { folds: 108, key: 'room' },
  { folds: 110, key: 'cat' },
  { folds: 113, key: 'takoyaki' },
  { folds: 116, key: 'shoji' },
];
// 節目（その周の中の回数。117回で べつの地球の机にもどり、2周目は 117 を 0 として同じ景色をくり返す）
export const MILESTONES = new Set([7, 14, 15, 18, 22, 26, 27, 30, 42, 51, 54, 58, 69, 83, 88, 103, 105, 108, 110, 113, 116]);
export const LOOP_FOLDS = 117;
export const DEBUG_MAX_FOLDS = 400;   // 飛ばし見の上限（ゲームそのものに終わりはない）
export const lapOf = folds => Math.floor(Math.max(0, folds) / LOOP_FOLDS) + 1;
export const lapBase = folds => (lapOf(folds) - 1) * LOOP_FOLDS;
export const worldFolds = folds => folds - lapBase(folds);

export const thicknessMeters = folds => BASE_T * Math.pow(2, Math.max(0, folds));

// 名所は、その周の中の回数で決まる（2周目の 120回 は 3回＝カード1枚）
export function landmarkFor(folds) {
  const w = worldFolds(folds);
  let cur = LANDMARKS[0];
  for (const l of LANDMARKS) if (w >= l.folds) cur = l;
  return cur;
}
// つぎの名所（folds は本当の回数で返す）。障子の先は「べつの地球」
export function nextLandmark(folds) {
  const base = lapBase(folds), w = folds - base;
  const l = LANDMARKS.find(l => l.folds > w) || { folds: LOOP_FOLDS, key: 'nextEarth' };
  return { key: l.key, folds: l.folds + base };
}

// 0.1mm → cm → m → km → 万km → 億km → 光年 → 万光年 → 億光年
export function formatThickness(meters, lang = 'ja') {
  const fix = (v, d) => v.toFixed(d);
  const grp = v => Math.round(v).toLocaleString('en-US');
  if (meters < 0.01) return pack(fix(meters * 1000, 1), 'mm');
  if (meters < 1) { const cm = meters * 100; return pack(cm < 10 ? fix(cm, 1) : grp(cm), 'cm'); }
  if (meters < 1000) return pack(meters < 10 ? fix(meters, 2) : meters < 100 ? fix(meters, 1) : grp(meters), 'm');
  const km = meters / 1000;
  if (km < 10000) return pack(km < 10 ? fix(km, 2) : km < 1000 ? fix(km, 1) : grp(km), 'km');
  const ly = meters / LIGHT_YEAR_M;
  if (ly < 0.1) {
    if (lang === 'en') {
      if (km < 1e6) return pack(fix(km / 1e3, 0), 'K km');
      if (km < 1e9) return pack(fix(km / 1e6, km < 1e7 ? 2 : 1), 'M km');
      return pack(fix(km / 1e9, 1), 'B km');
    }
    const man = lang === 'ko' ? '만km' : '万km', oku = lang === 'ko' ? '억km' : lang === 'zh' ? '亿km' : '億km';
    if (km < 1e8) { const v = km / 1e4; return pack(v < 100 ? fix(v, 1) : grp(v), man); }
    const v = km / 1e8; return pack(v < 10 ? fix(v, 2) : v < 100 ? fix(v, 1) : grp(v), oku);
  }
  if (lang === 'en') {
    if (ly < 1e3) return pack(ly < 10 ? fix(ly, 2) : ly < 100 ? fix(ly, 1) : grp(ly), 'ly');
    if (ly < 1e6) return pack(fix(ly / 1e3, ly < 1e4 ? 2 : 1), 'K ly');
    if (ly < 1e9) return pack(fix(ly / 1e6, ly < 1e7 ? 2 : 1), 'M ly');
    if (ly < 1e12) return pack(fix(ly / 1e9, 1), 'B ly');
    if (ly < 1e15) return pack(fix(ly / 1e12, 1), 'T ly');
    return pack(fix(ly / 1e15, 1), 'Q ly');
  }
  const ko = lang === 'ko';
  const zh = lang === 'zh';
  const uLy = ko ? '광년' : '光年', uMan = ko ? '만광년' : '万光年', uOku = ko ? '억광년' : zh ? '亿光年' : '億光年', uCho = ko ? '조광년' : '兆光年', uKei = ko ? '경광년' : '京光年';
  if (ly < 1e4) return pack(ly < 10 ? fix(ly, 2) : ly < 100 ? fix(ly, 1) : grp(ly), uLy);
  if (ly < 1e8) { const v = ly / 1e4; return pack(v < 100 ? fix(v, 1) : grp(v), uMan); }
  if (ly < 1e12) { const v = ly / 1e8; return pack(v < 100 ? fix(v, 1) : grp(v), uOku); }
  if (ly < 1e16) { const v = ly / 1e12; return pack(v < 100 ? fix(v, 1) : grp(v), uCho); }
  const v = ly / 1e16; return pack(v < 100 ? fix(v, 1) : grp(v), uKei);
}
function pack(value, unit) { return { value, unit, text: `${value}${unit}` }; }

// ---------------------------------------------------------------------------
export class FoldGame {
  constructor() {
    this.listeners = {};
    this.reset();
  }

  on(name, fn) { (this.listeners[name] ||= []).push(fn); }
  emit(name, ev) { for (const fn of this.listeners[name] || []) fn(ev); }

  reset() {
    this.poly = ccw(a4Sheet(REF_AREA));
    this.folds = 0;
    this.keep = 1;               // 残り（重なりで欠けた分を掛け算でためる）
    this.realArea = A4_AREA_M2;  // 本物の紙の面積（m²）
    this.phase = 'idle';         // idle | drag | press | look | over
    this.drag = null;            // { G, F, line, A, B, flapArea }
    this.pending = null;         // 離したあとの折り（判定の前）
    this.timer = 0;
    this.perfectStreak = 0;
    this.bestStreak = 0;
    this.perfects = 0;
    this.bounces = 0;
    this.history = [];
    this.lastLoss = 0;
    this.over = false;
  }

  get thickness() { return thicknessMeters(this.folds); }
  get metersPerUnit() { return Math.sqrt(this.realArea / REF_AREA); }
  // 負けの線を切ったのに四捨五入で「80%」と出ないように、切ったときは線より下の数にする
  get keepPct() {
    const p = Math.round(this.keep * 100);
    return Math.max(0, this.keep < END_KEEP ? Math.min(p, Math.ceil(END_KEEP * 100) - 1) : p);
  }
  get canGrab() { return this.phase === 'idle' || this.phase === 'look'; }

  // p：紙の面の上の点（紙の座標）。ふちの少し外（margin）までなら、ふちをつまむ
  tryGrab(p, margin = 0.08) {
    if (!this.canGrab || this.over) return false;
    if (this.phase === 'look') this._cut();     // 見ている間に次をつまんだら、すぐ確定して次へ
    if (this.over) return false;
    let G = p;
    if (!containsPoint(this.poly, p)) {
      const c = closestOnBoundary(this.poly, p);
      if (c.dist > margin) return false;
      G = c.point;
    }
    this.phase = 'drag';
    this.drag = { G: [G[0], G[1]], F: [G[0], G[1]], line: null, A: this.poly, B: [], flapArea: 0, t0: performance.now() };
    this.trail = [];
    this.emit('grab', { G });
    return true;
  }

  // open：1＝ふつう。0 に近いほど、指を触った所まで戻している（めくれを平らに戻していき、半分より戻して離すと、やめる）。
  // 戻している間は、折る向きを外にいたときの向きに止める（触った所の近くでは、少し動いただけで向きが大きく回るため）
  moveDrag(F, open = 1) {
    if (this.phase !== 'drag') return;
    const d = this.drag;
    d.open = open;
    const dx = F[0] - d.G[0], dz = F[1] - d.G[1], r = Math.hypot(dx, dz);
    if (open >= 1) { if (r > 1e-6) d.dir = [dx / r, dz / r]; }
    else if (d.dir && r > 1e-6) {
      const w = open * open;
      const ex = d.dir[0] * (1 - w) + dx / r * w, ez = d.dir[1] * (1 - w) + dz / r * w, el = Math.hypot(ex, ez);
      if (el > 1e-6) F = [d.G[0] + ex / el * r, d.G[1] + ez / el * r];
    }
    d.F = [F[0], F[1]];
    this.trail.push({ t: performance.now(), F: d.F });
    if (this.trail.length > 6) this.trail.shift();
    d.line = foldLine(d.G, d.F);
    if (!d.line) { d.A = this.poly; d.B = []; d.flapArea = 0; return; }
    const s = splitByLine(this.poly, d.line);
    d.A = s.A; d.B = s.B;
    d.flapArea = s.B.length ? area(s.B) / area(this.poly) : 0;
  }

  // 指を離すときに、指が少し戻る・ぶれる分を消す（最後の40ms の小さな戻りは無視して、その前の点を使う）
  _releasePoint() {
    const tr = this.trail || [];
    if (tr.length < 3) return this.drag.F;
    const now = performance.now();
    const last = tr[tr.length - 1];
    for (let i = tr.length - 2; i >= 0; i--) {
      const p = tr[i];
      if (now - p.t > 60) break;
      const jump = Math.hypot(last.F[0] - p.F[0], last.F[1] - p.F[1]);
      // 0.6% より小さい「離しぎわのぶれ」だけを消す（わざと動かしたのは消さない）
      if (jump < 0.006 * Math.sqrt(REF_AREA) && now - p.t < 45) return p.F;
    }
    return last.F;
  }

  endDrag() {
    if (this.phase !== 'drag') return;
    const d = this.drag;
    if ((d.open ?? 1) < 0.5) { this.cancelDrag(); return; }   // 触った所まで指を戻して離した：やめる
    const F = this._releasePoint();
    const res = resolveFold(this.poly, d.G, F);
    if (!res || !res.valid || res.flapArea < BOUNCE_FLAP) {
      this.phase = 'idle';
      this.bounces++;
      const flap = d.flapArea;
      this.drag = null;
      this.emit('bounce', { flapArea: flap });
      return;
    }
    const judge = classifyFold(this.poly, res);
    this.pending = { res, judge, G: d.G, F, prevPoly: this.poly };
    this.drag = { ...d, F, line: res.line, A: res.A, B: res.B };
    this.phase = 'press';
    this.timer = 0;
    this.emit('release', this.pending);
  }

  cancelDrag() {
    if (this.phase !== 'drag') return;
    this.phase = 'idle';
    this.drag = null;
    this.emit('bounce', { flapArea: 0, cancel: true });
  }

  update(dt) {
    if (this.phase === 'press') {
      this.timer += dt;
      if (this.timer >= PRESS_TIME) {
        this.phase = 'look';
        this.timer = 0;
        const p = this.pending;
        const lossPct = Math.round(p.judge.loss * 100);
        this.emit('landed', { ...p, folds: this.folds + 1, lossPct });
      }
    } else if (this.phase === 'look') {
      this.timer += dt;
      if (this.timer >= (LOOK_TIME[this.pending.judge.level] ?? 0.6)) this._cut();
    }
  }

  // はみ出しを切って、次の紙にする
  _cut() {
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    this.drag = null;
    const { res, judge } = p;
    const keepFold = Math.min(1, res.keep);
    this.keep *= keepFold;
    this.folds++;
    // 本物の面積：重なり ÷ いまの面積 × いまの本物の面積
    this.realArea *= area(res.next) / area(this.poly);
    if (judge.kind === 'perfect') { this.perfectStreak++; this.perfects++; } else this.perfectStreak = 0;
    this.bestStreak = Math.max(this.bestStreak, this.perfectStreak);
    this.history.push({ loss: judge.loss, kind: judge.kind, skew: judge.skewDeg });
    this.lastLoss = judge.loss;
    const norm = normalize(res.next, REF_AREA);
    const before = this.poly;
    this.poly = ccw(norm.poly);
    this.phase = 'idle';
    // 終わりは、残りが負けの線を切ったときだけ（宇宙の果ての先も、べつの地球も、ずっと続く）
    const over = this.keep < END_KEEP;
    const w = worldFolds(this.folds);
    const ev = {
      folds: this.folds, keep: this.keep, keepFold, judge, res, before,
      k: norm.k, c: norm.c, poly: this.poly, thickness: this.thickness,
      landmark: landmarkFor(this.folds), milestone: MILESTONES.has(w), loop: w === 0, lap: lapOf(this.folds),
      perfectStreak: this.perfectStreak, over,
    };
    this.emit('cut', ev);
    if (over) {
      this.over = true;
      this.phase = 'over';
      this.emit('over', { folds: this.folds, keep: this.keep, reachedEnd: false });
    }
  }

  // 紙の向き（長い辺の向き）
  get longAngle() { return minAreaRect(this.poly).longAngle; }
}
