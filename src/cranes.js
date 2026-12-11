// 祈り紙 — 千羽鶴（後半、ピッタリ！1回ごとに折り鶴が1羽うまれて、塔のまわりを飛ぶ。見た目だけ。ルールは変えない）
// 座標は紙の束の座標（紙の幅 ≈1、束のいちばん上が y = 0）。鶴は紙の上をふさがないように、束の外を、上の面より下で回る
// （縦長の画面は紙が横はばいっぱいなので、真横の鶴は画面の外。手前と奥を通る鶴が見える）。
import * as THREE from 'three';

export const CRANE_FROM = 36;   // この回から、ピッタリ！で鶴がうまれる
const MAX = 80;                 // 36〜103回でいちばん多くて 68羽
const SIZE = 0.1;               // 鶴の大きさ（胴から首の先まで ≈ 1.1 × SIZE）
// 千羽鶴の色紙（明るい単色）
const COLORS = [0xE5483D, 0xF28BA8, 0xF2B33D, 0x4A9BDB, 0x4DB37A, 0x8F6BCB, 0xF0793B, 0xF6F1E7, 0x2D93A3, 0xDCC33F, 0xD9465E, 0x6FC1E8];

const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// 折り鶴の形：前が +x、上が +y。胴の背（つばさのつけ根）が y = 0 の x 軸
function triGeometry(tris) {
  const pos = [];
  for (const t of tris) for (const p of t) pos.push(p[0], p[1], p[2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
function bodyGeometry() {
  const T0 = [-0.22, 0, 0], N0 = [0.22, 0, 0], B = [0, -0.2, 0], S1 = [0, -0.03, 0.075], S2 = [0, -0.03, -0.075];
  return triGeometry([
    // 胴（ひし形のふくらみ）
    [T0, S1, N0], [T0, N0, S2],
    [T0, B, S1], [S1, B, N0], [N0, B, S2], [S2, B, T0],
    // 首と頭（先を前へ折る）
    [[0.1, -0.05, 0.012], [0.27, -0.11, 0], [0.5, 0.36, 0]],
    [[0.1, -0.05, -0.012], [0.5, 0.36, 0], [0.27, -0.11, 0]],
    [[0.5, 0.36, 0], [0.46, 0.29, 0.008], [0.63, 0.29, 0]],
    [[0.5, 0.36, 0], [0.63, 0.29, 0], [0.46, 0.29, -0.008]],
    // しっぽ
    [[-0.1, -0.05, 0.012], [-0.56, 0.4, 0], [-0.27, -0.11, 0]],
    [[-0.1, -0.05, -0.012], [-0.27, -0.11, 0], [-0.56, 0.4, 0]],
  ]);
}
// つばさ（つけ根が x 軸、+z へのびる。まん中に折り目）
function wingGeometry() {
  const A = [-0.21, 0, 0], Bw = [0.21, 0, 0], C = [0.02, 0.035, 0.31], D = [-0.1, -0.01, 0.66];
  return triGeometry([[A, C, Bw], [A, D, C], [C, D, Bw]]);
}

export class Cranes {
  constructor(parent) {
    this.group = new THREE.Group();
    parent.add(this.group);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0, flatShading: true, side: THREE.DoubleSide, envMapIntensity: 0.4 });
    this.body = new THREE.InstancedMesh(bodyGeometry(), mat, MAX);
    this.wingL = new THREE.InstancedMesh(wingGeometry(), mat, MAX);
    this.wingR = new THREE.InstancedMesh(wingGeometry(), mat, MAX);
    for (const m of [this.body, this.wingL, this.wingR]) {
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(m);
    }
    this.list = [];
    this.t = 0;
    this.R = 0.8;          // 紙の外の半径（紙の形に合わせて、ゆっくり変わる）
    // 紙をそろえ直したとき（折るたびに座標が k 倍）に、見た目が飛ばないようにする：
    //   そろえ直した瞬間は前の場所・大きさのまま、カメラが寄るのと同じ 0.8 秒で、新しい紙のまわりへ移る
    this.off = new THREE.Vector3();
    this.off0 = new THREE.Vector3();
    this.sizeK = 1; this.sizeK0 = 1; this.R0 = 0.8;
    this.reT = 1;
    // 束の向き（縦長の画面では、折るたびに束が 90° 回る）。鶴の輪は束といっしょに回らず、世界の向きで回る
    this.theta = 0;
    this._m = new THREE.Matrix4();
    this._w = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler(0, 0, 0, 'YXZ');
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._hinge = new THREE.Matrix4();
    this._flap = new THREE.Matrix4();
    this._mirror = new THREE.Matrix4().makeScale(1, 1, -1);
    this._col = new THREE.Color();
  }

  get count() { return this.list.length; }

  reset() {
    this.list.length = 0;
    this.off.set(0, 0, 0); this.sizeK = 1; this.reT = 1;
    for (const m of [this.body, this.wingL, this.wingR]) m.count = 0;
  }

  // 紙の外まわりの大きさ（中心から いちばん遠い角まで）
  setPoly(poly) {
    let r = 0;
    for (const p of poly) r = Math.max(r, Math.hypot(p[0], p[1]));
    this.targetR = r;
  }

  // 紙をそろえ直す：新しい座標 = (前の座標 − (c, yShift)) × k
  renormalize(c, yShift, k) {
    this.off0.set((this.off.x - c[0]) * k, (this.off.y - yShift) * k, (this.off.z - c[1]) * k);
    this.sizeK0 = this.sizeK * k;
    this.R0 = this.R * k;
    this.reT = 0;
    for (const cr of this.list) cr.from.set((cr.from.x - c[0]) * k, (cr.from.y - yShift) * k, (cr.from.z - c[1]) * k);
    this.off.copy(this.off0); this.sizeK = this.sizeK0; this.R = this.R0;
  }

  // ピッタリ！でうまれる（from：合わせた角。紙の座標 [x, z]）
  spawn(from) {
    if (this.list.length >= MAX) return;
    const i = this.list.length;
    const h1 = hash(i + 1), h2 = hash(i + 7.3), h3 = hash(i + 19.1);
    const c = {
      born: this.t,
      from: new THREE.Vector3(from ? from[0] : 0, 0.004, from ? from[1] : 0),
      a0: Math.atan2(from ? from[1] : 0, from ? from[0] : 1) - this.theta,   // うまれた角の向きから回りはじめる（世界の向き）
      w: 0.42 + 0.2 * h1,                                       // 回る速さ（rad/秒）
      dr: 0.04 + 0.24 * h2,                                     // 紙のふちからの はなれ
      y: -0.3 - 0.9 * h3,                                       // 塔の上の面より下（紙の面をふさがない）
      ph: h1 * 6.283,
      flap: 2.1 + 0.8 * h2,
    };
    this.list.push(c);
    this._col.setHex(COLORS[(i * 5 + Math.floor(h3 * 3)) % COLORS.length]);
    for (const m of [this.body, this.wingL, this.wingR]) {
      m.setColorAt(i, this._col);
      m.count = this.list.length;
      m.instanceColor.needsUpdate = true;
    }
  }

  update(dt, theta = this.theta) {
    this.t += dt;
    this.theta = theta;
    if (this.reT < 1) {
      this.reT = Math.min(1, this.reT + dt / 0.8);
      const e = ease(this.reT);
      this.off.copy(this.off0).multiplyScalar(1 - e);
      this.sizeK = 1 + (this.sizeK0 - 1) * (1 - e);
      this.R = this.R0 + ((this.targetR ?? this.R0) - this.R0) * e;
    } else if (this.targetR != null) this.R += (this.targetR - this.R) * Math.min(1, dt * 2);
    const n = this.list.length;
    if (!n) return;
    const t = this.t;
    for (let i = 0; i < n; i++) {
      const c = this.list[i];
      const age = t - c.born;
      // 回る位置
      const a = c.a0 + c.w * Math.max(0, age - 1.4) + theta;   // 束の座標での向き
      const K = this.sizeK, R = this.R + c.dr * K;
      const bob = Math.sin(t * 1.3 + c.ph) * 0.025;
      const ox = this.off.x + R * Math.cos(a), oz = this.off.z + R * Math.sin(a), oy = this.off.y + (c.y + bob) * K;
      // うまれてから：角でポンと出て（0〜0.35秒）、少し上がり（〜0.7秒）、輪へ入る（〜1.9秒）
      const pop = ease(age / 0.35);
      const rise = ease((age - 0.15) / 0.55);
      const join = ease((age - 0.7) / 1.2);
      const bx = c.from.x, bz = c.from.z, by = c.from.y + 0.22 * rise;
      const x = bx + (ox - bx) * join, y = by + (oy - by) * join, z = bz + (oz - bz) * join;   // うまれた場所 → 輪
      // 向き：輪の上では進む向き（反時計まわり）。うまれたては くるっと回る
      const yawOrbit = -a - Math.PI / 2;
      const spin = (1 - join) * (1 - pop * 0.3) * 6.283 * 0.75;
      const yaw = yawOrbit + spin;
      const bank = 0.28 * join + Math.sin(t * 0.9 + c.ph) * 0.06;
      const pitch = Math.cos(t * 1.3 + c.ph) * 0.12 * join + 0.25 * (rise - join) * (1 - join);
      this._e.set(bank, yaw, pitch, 'YXZ');
      this._q.setFromEuler(this._e);
      const s = SIZE * K * Math.max(1e-4, pop) * (1 + 0.25 * Math.max(0, 1 - age / 0.35) * pop);
      this._p.set(x, y, z);
      this._s.set(s, s, s);
      this._m.compose(this._p, this._q, this._s);
      this.body.setMatrixAt(i, this._m);
      // はばたき
      const f = 0.18 + 0.62 * (0.5 + 0.5 * Math.sin(t * c.flap * 6.283 + c.ph)) * (0.55 + 0.45 * join);
      this._hinge.copy(this._m);
      this._flap.makeRotationX(-f);
      this._w.multiplyMatrices(this._hinge, this._flap);
      this.wingL.setMatrixAt(i, this._w);
      this._flap.makeRotationX(f).multiply(this._mirror);
      this._w.multiplyMatrices(this._hinge, this._flap);
      this.wingR.setMatrixAt(i, this._w);
    }
    this.body.instanceMatrix.needsUpdate = true;
    this.wingL.instanceMatrix.needsUpdate = true;
    this.wingR.instanceMatrix.needsUpdate = true;
  }
}
