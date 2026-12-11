// 祈り紙 — 折った紙の塔が、まわりの物を本当に壊す・動かす出来事（見た目だけ。ルールと判定は変えない）
//   15回：天井にひび → しっくいが落ちる → 屋根をつき破って瓦が飛ぶ
//   25回：雲に丸い穴があいて、うずを巻く
//   27回：旅客機が紙に気づいて、傾いてよける
//   42回：月にひびが入り、砂ぼこりが舞う
//   51回：太陽からフレアが吹き上がる
//   54回：土星の環をつらぬいて、氷のつぶが散る
//   58回：探査機に当たって、くるくる回って飛んでいく
//   83回：銀河をつらぬいて、腕に波が広がる
//   103〜116回：宇宙の果ての先（段ボール箱・和室・ねこ・たこ焼き・障子）は beyond.js
// 出来事はワイプが出た瞬間に始まり、こわれた所（穴・ひび）はその回のあいだ残る。
// f は、その周の中の回数（2周目も同じ所で同じ出来事）。
import * as THREE from 'three';
import { BEYOND_EVENTS, BEYOND_DUR } from './beyond.js?v=53b82a24969bc81c';

export const EVENT_FOLDS = [15, 25, 27, 42, 51, 54, 58, 83, ...BEYOND_EVENTS];
export const EVENT_DUR = { 15: 4.3, ...BEYOND_DUR };   // ワイプの長さ（ほかは 4.0 秒）

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth01 = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const easeOut = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const rnd = (() => { let s = 1234567; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })();
const range = (a, b) => a + (b - a) * rnd();

// ------------------------------------------------------------ 絵（canvas）
function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
// 天井のひび（真ん中に穴、放射状のひび、外側の輪のひび）
function crackTexture(seed, { hole = 0.11, rays = 11, ring = true, dark = 'rgba(40,34,30,' } = {}) {
  const c = canvas(512), x = c.getContext('2d'), cx = 256, cy = 256;
  let s = seed;
  const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  x.lineCap = 'round'; x.lineJoin = 'round';
  // 割れ目のまわりの薄いよごれ
  const g = x.createRadialGradient(cx, cy, 10, cx, cy, 250);
  g.addColorStop(0, dark + '0.55)'); g.addColorStop(0.4, dark + '0.18)'); g.addColorStop(1, dark + '0)');
  x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  // 放射状のひび（枝分かれ）
  const branch = (px, py, ang, len, w, depth) => {
    let qx = px, qy = py;
    x.beginPath(); x.moveTo(qx, qy);
    const steps = 7;
    for (let i = 0; i < steps; i++) {
      ang += (r() - 0.5) * 0.7;
      qx += Math.cos(ang) * len / steps; qy += Math.sin(ang) * len / steps;
      x.lineTo(qx, qy);
      if (depth > 0 && r() < 0.22) { x.strokeStyle = dark + '0.9)'; x.lineWidth = w; x.stroke(); branch(qx, qy, ang + (r() < 0.5 ? -1 : 1) * range2(0.4, 0.9), len * 0.45, w * 0.6, depth - 1); x.beginPath(); x.moveTo(qx, qy); }
    }
    x.strokeStyle = dark + '0.9)'; x.lineWidth = w; x.stroke();
  };
  const range2 = (a, b) => a + (b - a) * r();
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2 + r() * 0.5;
    branch(cx + Math.cos(a) * hole * 230, cy + Math.sin(a) * hole * 230, a, range2(120, 220), range2(5, 9), 2);
  }
  if (ring) {
    x.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2, rr = 118 + (r() - 0.5) * 26;
      const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
      i ? x.lineTo(px, py) : x.moveTo(px, py);
    }
    x.strokeStyle = dark + '0.6)'; x.lineWidth = 4; x.stroke();
  }
  // 真ん中の穴（ぎざぎざ）
  x.beginPath();
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2, rr = hole * 230 * (0.75 + r() * 0.5);
    const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
    i ? x.lineTo(px, py) : x.moveTo(px, py);
  }
  x.closePath(); x.fillStyle = 'rgba(18,15,14,0.96)'; x.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
// やわらかい土ぼこり
function puffTexture() {
  const c = canvas(128), x = c.getContext('2d');
  for (let i = 0; i < 9; i++) {
    const px = 64 + (Math.random() - 0.5) * 40, py = 64 + (Math.random() - 0.5) * 40, rr = 22 + Math.random() * 20;
    const g = x.createRadialGradient(px, py, 0, px, py, rr);
    g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(c);
}
function glowTexture() {
  const c = canvas(128), x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,240,210,0.85)'); g.addColorStop(1, 'rgba(255,190,120,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// ------------------------------------------------------------ 飛び散るかけら（1つの InstancedMesh）
class Debris {
  constructor(geo, mat, n, parent) {
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.castShadow = true;
    this.items = [];
    this.n = n;
    this._m = new THREE.Matrix4(); this._dq = new THREE.Quaternion(); this._axis = new THREE.Vector3();
    parent.add(this.mesh);
  }
  // origin：このかけらの組の基準（遠い宇宙でも、かけらの位置は基準からの近い値で持つ）
  spawn(origin, list, colors) {
    this.mesh.position.copy(origin);
    this.mesh.updateMatrixWorld();
    this.items = list.slice(0, this.n);
    this.items.forEach((it, i) => {
      it.q = it.q || new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6));
      it.age = 0; it.rest = false;
      if (colors) this.mesh.setColorAt(i, colors[i % colors.length]);
    });
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.count = this.items.length;
    this.mesh.visible = true;
    this.update(0);
  }
  clear() { this.items = []; this.mesh.count = 0; this.mesh.visible = false; }
  update(dt) {
    if (!this.items.length) return;
    const o = this.mesh.position;
    this.items.forEach((it, i) => {
      it.age += dt;
      if (!it.rest && dt > 0) {
        it.v.y -= (it.g ?? 0) * dt;
        if (it.drag) it.v.multiplyScalar(Math.exp(-it.drag * dt));
        it.p.addScaledVector(it.v, dt);
        const ax = it.w.length();
        if (ax > 0) { this._dq.setFromAxisAngle(this._axis.copy(it.w).divideScalar(ax), ax * dt); it.q.premultiply(this._dq); }
        if (it.ground) {
          const gy = it.ground(o.x + it.p.x, o.z + it.p.z) - o.y + it.s.y * 0.5;
          if (it.p.y < gy) {
            it.p.y = gy;
            if (Math.abs(it.v.y) > 0.8) { it.v.y = -it.v.y * 0.22; it.v.x *= 0.5; it.v.z *= 0.5; it.w.multiplyScalar(0.5); }
            else { it.rest = true; }
          }
        }
      }
      let sc = 1;
      if (it.life) { const k = it.age / it.life; sc = k > 1 ? 0 : 1 - smooth01((k - 0.7) / 0.3); }
      this._m.compose(it.p, it.q, V(it.s.x * sc, it.s.y * sc, it.s.z * sc));
      this.mesh.setMatrixAt(i, this._m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------ 土ぼこり・光（Sprite の組）
class Puffs {
  constructor(parent, tex, n, { additive = false } = {}) {
    this.list = [];
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false }));
      s.visible = false; s.frustumCulled = false; s.renderOrder = 4;
      parent.add(s);
      this.list.push({ s, on: false });
    }
  }
  spawn(o) {
    const it = this.list.find(x => !x.on) || this.list[0];
    Object.assign(it, { on: true, t: 0, delay: o.delay || 0, p: o.p.clone(), v: o.v ? o.v.clone() : V(), s0: o.s0, s1: o.s1, life: o.life, op: o.op ?? 0.6 });
    it.s.material.color.set(o.color ?? 0xffffff);
    it.s.material.rotation = rnd() * 6.28;
    it.s.visible = false;
  }
  clear() { for (const it of this.list) { it.on = false; it.s.visible = false; } }
  update(dt) {
    for (const it of this.list) {
      if (!it.on) continue;
      it.t += dt;
      const t = it.t - it.delay;
      if (t < 0) { it.s.visible = false; continue; }
      if (t > it.life) { it.on = false; it.s.visible = false; continue; }
      const k = t / it.life;
      it.s.visible = true;
      it.s.position.copy(it.p).addScaledVector(it.v, t);
      it.s.scale.setScalar(it.s0 + (it.s1 - it.s0) * easeOut(k));
      it.s.material.opacity = it.op * Math.min(1, t / 0.12) * (1 - smooth01((k - 0.35) / 0.65));
    }
  }
}

// ------------------------------------------------------------ 出来事の本体
export class WorldEvents {
  // C：{ CEIL, FLOOR, RIDGE }（world.js の定数。循環 import を避けて受け取る）
  constructor(world, C) {
    this.world = world;
    this.C = C;
    this.t = 0;
    this.queue = [];
    this.ev = null;      // いま動いている出来事 { f, t0, ... }
    const sc = world.scene;
    this.puffTex = puffTexture();
    this.glowTex = glowTexture();

    // 15回：天井のひび（下から見える面）・屋根の穴
    this.ceilCrack = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: crackTexture(77), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.ceilCrack.rotation.x = Math.PI / 2;
    this.ceilCrack.visible = false;
    this.ceilCrack.renderOrder = 3;   // 天井（透ける板）より あとに描く
    world.roomGroup.add(this.ceilCrack);
    this.roofHole = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: crackTexture(311, { hole: 0.2, rays: 9, ring: false, dark: 'rgba(28,26,26,' }), transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.roofHole.visible = false;
    this.roofHole.renderOrder = 3;
    world.houseGroup.add(this.roofHole);
    this.plaster = new Debris(new THREE.DodecahedronGeometry(0.5, 0), new THREE.MeshStandardMaterial({ color: 0xF1ECE4, roughness: 1 }), 46, world.roomGroup);
    this.tiles = new Debris(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), 40, world.houseGroup);
    this.roomPuffs = new Puffs(world.roomGroup, this.puffTex, 8);
    this.roofPuffs = new Puffs(world.houseGroup, this.puffTex, 8);

    // 宇宙：かけら・ほこり・光・フレア
    this.rocks = new Debris(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshStandardMaterial({ color: 0x9A9894, roughness: 1 }), 40, sc);
    this.ice = new Debris(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshStandardMaterial({ color: 0xE6DCC6, roughness: 0.6, emissive: 0x3A352C }), 90, sc);
    this.spacePuffs = new Puffs(sc, this.puffTex, 10);
    this.glows = new Puffs(sc, this.glowTex, 6, { additive: true });
    const flareMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.3, 0.02), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
    this.flares = [0, 1, 2].map(i => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.1 - i * 0.02, 8, 64, Math.PI), flareMat.clone());
      m.visible = false; m.frustumCulled = false;
      sc.add(m);
      return m;
    });
    // 宇宙で紙の塔を見せる柱（ワイプの中だけ。本物の塔は細すぎて見えない）
    const cg = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true); cg.translate(0, -0.5, 0);
    this.column = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: 0xFFFDF6, fog: false }));
    this.column.frustumCulled = false; this.column.visible = false;
    sc.add(this.column);
    this.colTop = V(); this.colLen = 1;
    // 58回：探査機（皿のアンテナ＋本体＋のびた棒）
    this.probe = buildProbe();
    this.probe.visible = false;
    sc.add(this.probe);
  }

  reset() {
    this.queue = []; this.ev = null;
    this.ceilCrack.visible = false; this.roofHole.visible = false;
    for (const d of [this.plaster, this.tiles, this.rocks, this.ice]) d.clear();
    for (const p of [this.roomPuffs, this.roofPuffs, this.spacePuffs, this.glows]) p.clear();
    for (const f of this.flares) f.visible = false;
    this.probe.visible = false;
    this.column.visible = false;
    for (const m of this.world.cloudMats) m.uniforms.uHole?.value.set(0, 0, 0, 0);
    const mm = this.world.moon.children[0].material;
    if (mm.uniforms.uCrack) mm.uniforms.uCrack.value = 0;
    if (this.world.galaxyMat.uniforms.uRipple) this.world.galaxyMat.uniforms.uRipple.value.set(0, 0, -1, 0);
    this.jetOverride = null;
    this.world.beyond?.reset();
  }

  at(dt, fn) { this.queue.push({ at: this.t + dt, fn }); }

  // ワイプが出た瞬間に呼ぶ。ctx：{ paperX, paperZ, T }
  trigger(f, ctx) {
    if (!EVENT_FOLDS.includes(f)) return false;
    this.queue = [];
    this.ev = { f, t0: this.t, ...ctx };
    if (BEYOND_EVENTS.includes(f)) { this.world.beyond.trigger(f); return true; }
    const fn = this['_e' + f];
    if (fn) fn.call(this, this.ev);
    return true;
  }
  get age() { return this.ev ? this.t - this.ev.t0 : 0; }

  // ---------------------------------------------------------- 15回：天井 → 屋根
  _roofY(x, z) {
    const { CEIL, FLOOR, RIDGE } = this.C;
    const yE = CEIL + 0.08;
    if (x > -1.95 && x < 7 && z > -0.85 && z < 3.35) return yE + (RIDGE - yE) * (1 - Math.abs(z - 1.25) / 2.1);
    return FLOOR;
  }
  _e15(ev) {
    const { CEIL, FLOOR } = this.C;
    const x = ev.paperX, z = ev.paperZ;
    this.ceilCrack.position.set(x, CEIL - 0.004, z);
    this.ceilCrack.rotation.z = rnd() * 6.28;
    this.ceilCrack.scale.setScalar(0.001);
    this.ceilCrack.visible = true;
    ev.crack = 0.15;
    const deskOrFloor = (px, pz) => (px > -0.75 && px < 0.65 && pz > -0.42 && pz < 0.30) ? 0 : FLOOR;
    this.at(0.2, () => {
      const list = [];
      for (let i = 0; i < 42; i++) {
        const a = rnd() * 6.28, r = rnd() * 0.22, s = range(0.025, 0.09);
        list.push({ p: V(Math.cos(a) * r, -0.02, Math.sin(a) * r), v: V(Math.cos(a) * range(0.1, 0.7), range(-1.6, -0.2), Math.sin(a) * range(0.1, 0.7)), s: V(s, s * range(0.5, 1), s), w: V(range(-9, 9), range(-9, 9), range(-9, 9)), g: 9.8, ground: deskOrFloor, delay: 0 });
      }
      this.plaster.spawn(V(x, CEIL, z), list, [new THREE.Color(0xF4F0E8), new THREE.Color(0xE4DDD2), new THREE.Color(0xCFC6B8)]);
      for (let i = 0; i < 7; i++) this.roomPuffs.spawn({ p: V(x + range(-0.15, 0.15), CEIL - 0.1 - i * 0.07, z + range(-0.15, 0.15)), v: V(range(-0.08, 0.08), -0.18, range(-0.08, 0.08)), s0: 0.2, s1: 1.0, life: 2.6, op: 0.6, color: 0xE2DACD, delay: i * 0.05 });
    });
    // 屋根：外のカメラに切りかわった直後に、瓦がはじけ飛ぶ
    this.at(1.85, () => {
      const y = this._roofY(x, z);
      const n = V(0, 2.1, -1.34).normalize();
      this.roofHole.position.set(x, y, z).addScaledVector(n, 0.006);
      this.roofHole.quaternion.setFromUnitVectors(V(0, 0, 1), n);
      this.roofHole.rotateZ(rnd() * 6.28);
      this.roofHole.scale.setScalar(0.85);
      this.roofHole.visible = true;
      const list = [];
      for (let i = 0; i < 34; i++) {
        const a = rnd() * 6.28, r = range(0.05, 0.4);
        const out = V(Math.cos(a), 0, Math.sin(a));
        // 紙のてっぺん（カメラ）より上へは飛ばさない（大きい画面で、目の前を瓦がふさがないように）
        const v = n.clone().multiplyScalar(range(1.6, 3.6)).addScaledVector(out, range(0.8, 2.8));
        list.push({ p: V(Math.cos(a) * r, 0.02, Math.sin(a) * r), v, s: V(0.27, 0.016, 0.21), w: V(range(-14, 14), range(-6, 6), range(-14, 14)), g: 9.8, ground: (px, pz) => this._roofY(px, pz) });
      }
      const tc = [new THREE.Color(0x585D64), new THREE.Color(0x4C5158), new THREE.Color(0x676B72), new THREE.Color(0x3F4349)];
      this.tiles.spawn(V(x, y, z), list, tc);
      for (let i = 0; i < 6; i++) this.roofPuffs.spawn({ p: V(x + range(-0.2, 0.2), y + 0.1 + i * 0.08, z + range(-0.2, 0.2)), v: V(range(-0.2, 0.2), 0.45, range(-0.2, 0.2)), s0: 0.2, s1: 1.4, life: 2.2, op: 0.5, color: 0xB9B3AA, delay: i * 0.05 });
    });
  }
  _shot15(t, ev) {
    const { CEIL } = this.C;
    const x = ev.paperX, z = ev.paperZ;
    if (t < 1.75) {
      // 部屋の中から見上げる（少しずつ寄る）
      const k = smooth01(t / 1.75);
      return { cam: V(x - 0.9 + 0.1 * k, 0.78 + 0.08 * k, z + 1.45 - 0.15 * k), look: V(x + 0.05, CEIL - 0.3, z), fov: 56, near: 0.02 };
    }
    const k = smooth01((t - 1.75) / 2.5), y = this._roofY(x, z);
    return { cam: V(x - 3.4 + 0.3 * k, y + 2.3 + 0.2 * k, z - 3.1 + 0.3 * k), look: V(x + 0.15, y + 0.45, z), fov: 50, near: 0.05 };
  }

  // ---------------------------------------------------------- 25回：雲の穴
  _e25(ev) { ev.hole = { x: ev.paperX, z: ev.paperZ }; }
  _shot25(t, ev) {
    const a = 0.6 + t * 0.05;
    return { cam: V(ev.paperX + Math.cos(a) * 2600, 4300, ev.paperZ + Math.sin(a) * 2600), look: V(ev.paperX, 2300, ev.paperZ), fov: 46, near: 20 };
  }

  // ---------------------------------------------------------- 27回：旅客機がよける
  _e27(ev) { this.jetOverride = { x: ev.paperX, z: ev.paperZ, t0: this.t }; }
  _jetPose(s, o) {
    const dodge = smooth01((s - 1.3) / 2.0);
    const x = o.x - 900 + 240 * s, z = o.z - 15 - 230 * dodge, y = 12900 - 40 * dodge;
    const dzds = -230 * (6 * ((s - 1.3) / 2.0) * (1 - (s - 1.3) / 2.0)) / 2.0 * (s > 1.3 && s < 3.3 ? 1 : 0);
    const yaw = Math.atan2(-dzds, 240);
    const bank = Math.sin(clamp((s - 0.9) / 3.2, 0, 1) * Math.PI) * 0.95;
    return { p: V(x, y, z), yaw, bank };
  }
  _shot27(t, ev) {
    // 紙の塔のそばから、近づいてくる機体を追う（機体と塔が いっしょに入るように、見る所は その間）
    const jet = this._jetPose(Math.min(t, 9), { x: ev.paperX, z: ev.paperZ }).p;
    const col = V(ev.paperX, 12890, ev.paperZ);
    return { cam: V(ev.paperX + 150, 12945, ev.paperZ + 150), look: jet.multiplyScalar(0.62).addScaledVector(col, 0.38), fov: 32, near: 2 };
  }

  // ---------------------------------------------------------- 宇宙の名所に、下から紙の塔が当たる
  _contact(obj, R, n) {
    const P = obj.getWorldPosition(V());
    return { P, R, n: n.clone().normalize(), Pc: P.clone().addScaledVector(n.clone().normalize(), R) };
  }
  _spaceShot(ev, t, { back = 2.3, side = 1.1, down = 0.75, lookUp = 0.3, fov = 44 } = {}) {
    const { Pc, R, n } = ev.c;
    const h = V(n.x, 0, n.z); if (h.lengthSq() < 1e-6) h.set(1, 0, 0); h.normalize();
    const sd = V().crossVectors(UP, h).normalize();
    const drift = 1 - 0.06 * smooth01(t / 4);
    const cam = Pc.clone().addScaledVector(h, back * R * drift).addScaledVector(sd, side * R * drift).addScaledVector(UP, -down * R);
    const look = Pc.clone().addScaledVector(UP, lookUp * R);
    return { cam, look, fov, near: cam.distanceTo(Pc) * 0.02, far: cam.distanceTo(Pc) * 80, column: true };
  }
  // 当たった面を正面から（ひびが見えるように）。塔は下から画面の中へのびる
  _faceShot(ev, t, { out = 2.3, side = 0.9, up = 0.25, fov = 46 } = {}) {
    const { Pc, R, n } = ev.c;
    const h = V(n.x, 0, n.z); if (h.lengthSq() < 1e-6) h.set(1, 0, 0); h.normalize();
    const sd = V().crossVectors(UP, h).normalize();
    const drift = 1 - 0.07 * smooth01(t / 4);
    const cam = Pc.clone().addScaledVector(n, out * R * drift).addScaledVector(sd, side * R).addScaledVector(UP, up * R);
    const look = Pc.clone().addScaledVector(UP, 0.12 * R);
    return { cam, look, fov, near: cam.distanceTo(Pc) * 0.02, far: cam.distanceTo(Pc) * 80, column: true };
  }
  _poke(ev, t) {
    // 塔が下からのびて、当たる（0.35秒）
    const k = easeOut(t / 0.35), over = ev.c.over || 0;
    this.colTop.copy(ev.c.Pc).addScaledVector(UP, -(1 - k) * 0.5 * ev.c.R + over * k);
    this.colLen = (ev.c.colLen || ev.c.R * 6) + over;
  }

  // 42回：月にひび
  _e42(ev) {
    const moon = this.world.moon, R = moon.scale.x;
    ev.c = this._contact(moon, R, V(-0.49, -0.8, 0.34));
    const u = moon.children[0].material.uniforms;
    u.uCrackDir.value.copy(ev.c.n); u.uCrack.value = 0;
    this.at(0.33, () => {
      const list = [];
      for (let i = 0; i < 36; i++) {
        const d = ev.c.n.clone().multiplyScalar(range(0.3, 1)).add(V(range(-1, 1), range(-1, 1), range(-1, 1)).multiplyScalar(0.8)).normalize();
        const s = range(0.008, 0.03) * R;
        list.push({ p: d.clone().multiplyScalar(0.02 * R), v: d.multiplyScalar(range(0.08, 0.3) * R), s: V(s, s * 0.8, s), w: V(range(-3, 3), range(-3, 3), range(-3, 3)), drag: 0.5, life: 3.6 });
      }
      this.rocks.spawn(ev.c.Pc, list);
      for (let i = 0; i < 6; i++) this.spacePuffs.spawn({ p: ev.c.Pc.clone().addScaledVector(ev.c.n, 0.08 * R), v: ev.c.n.clone().multiplyScalar(0.07 * R).add(V(range(-1, 1), range(-1, 1), range(-1, 1)).multiplyScalar(0.07 * R)), s0: 0.06 * R, s1: 0.5 * R, life: 2.4, op: 0.4, color: 0xB8B4AE, delay: i * 0.05 });
    });
  }
  // 51回：太陽フレア
  _e51(ev) {
    const sun = this.world.sunBody, R = sun.scale.x;
    ev.c = this._contact(sun, R, V(-0.3, -0.85, 0.42));
    this.at(0.33, () => {
      this.flares.forEach((m, i) => {
        m.visible = true;
        m.userData = { t: -i * 0.18, s: R * (0.28 + i * 0.12) };
        m.position.copy(ev.c.Pc);
        // 輪の半分を、表面から外へ立てる（輪の面は表面に垂直）
        const tq = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), ev.c.n);
        m.quaternion.copy(tq).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), i * 0.7 + 0.3));
      });
      for (let i = 0; i < 3; i++) this.glows.spawn({ p: ev.c.Pc.clone().addScaledVector(ev.c.n, 0.05 * R), s0: 0.2 * R, s1: (1.4 - i * 0.3) * R, life: 1.4 + i * 0.4, op: 0.9, color: i ? 0xFFB866 : 0xFFF3DD, delay: i * 0.08 });
    });
  }
  // 54回：土星の環を つらぬく（日の当たる側の環に、下から塔が通る）
  _e54(ev) {
    const sat = this.world.saturn, u = sat.scale.x;
    const ring = sat.children[1];
    ring.updateMatrixWorld();
    const nrm = V(0, 0, 1).transformDirection(ring.matrixWorld);
    const L = V(-0.74, 0.42, 0.52).normalize();
    const Lp = L.clone().addScaledVector(nrm, -L.dot(nrm)).normalize();
    const inPlane = Lp.clone().applyAxisAngle(nrm, 1.0).normalize();   // 光の側から少しずらす（塔が土星にかさならない）
    const S = sat.getWorldPosition(V());
    const Q = S.clone().addScaledVector(inPlane, 12.2 * u);
    ev.c = { P: S, R: 2.5 * u, n: UP.clone(), Pc: Q, ringN: nrm, u, over: 4 * u, L };
    this.at(0.33, () => {
      const t2 = V().crossVectors(nrm, inPlane).normalize();
      const list = [];
      for (let i = 0; i < 88; i++) {
        const a = rnd() * 6.28;
        const d = inPlane.clone().multiplyScalar(Math.cos(a)).addScaledVector(t2, Math.sin(a)).addScaledVector(nrm, range(-0.3, 0.3)).normalize();
        const s = range(0.12, 0.32) * u;
        list.push({ p: d.clone().multiplyScalar(range(0, 0.4) * u), v: d.multiplyScalar(range(0.8, 2.6) * u), s: V(s, s * 0.8, s), w: V(range(-4, 4), range(-4, 4), range(-4, 4)), drag: 0.4, life: 3.8 });
      }
      this.ice.spawn(Q, list);
      this.glows.spawn({ p: Q, s0: 0.5 * u, s1: 5 * u, life: 1.3, op: 0.7, color: 0xFFF2DA });
    });
  }
  _shot54(t, ev) {
    const { P: S, Pc: Q, u, L } = ev.c;
    const drift = 1 - 0.05 * smooth01(t / 4);
    const cam = S.clone().addScaledVector(L, 46 * u * drift).addScaledVector(UP, 9 * u);
    const look = S.clone().lerp(Q, 0.62);
    return { cam, look, fov: 40, near: 0.5 * u, far: 400 * u, column: true };
  }
  // 58回：探査機に当たる
  _e58(ev) {
    const top = V(ev.paperX, ev.T, ev.paperZ);
    ev.probe = { top, hitY: ev.T - 7 };
    this.probe.visible = true;
  }
  _probePose(t, ev) {
    const { top, hitY } = ev.probe;
    const hit = 1.5;
    const p = V(), q = new THREE.Quaternion();
    if (t < hit) {
      p.set(top.x - 2.2 - 7 * (hit - t), hitY, top.z - 0.6);
      q.setFromEuler(new THREE.Euler(0.1, 0.4 + t * 0.05, 0.05));
    } else {
      const s = t - hit;
      p.set(top.x - 2.2 - 3.2 * s, hitY + 1.4 * s, top.z - 0.6 - 2.4 * s);
      q.setFromEuler(new THREE.Euler(0.1 + s * 2.6, 0.4 + s * 1.7, 0.05 + s * 3.4));
    }
    return { p, q };
  }
  _shot58(t, ev) {
    const { top, hitY } = ev.probe;
    return { cam: V(top.x + 9, hitY + 2.2, top.z + 13), look: V(top.x - 3.2, hitY + 0.4, top.z - 0.6), fov: 50, near: 0.05, far: 4e5 };
  }
  // 83回：銀河をつらぬいて、波が広がる
  _e83(ev) {
    const gal = this.world.galaxy, S = gal.scale.x;
    gal.updateMatrixWorld();
    const p0 = new THREE.Vector2(0.34, -0.22);
    const G = V(p0.x, p0.y, 0).applyMatrix4(gal.matrixWorld);
    ev.c = { P: gal.getWorldPosition(V()), R: 0.12 * S, n: UP.clone(), Pc: G, S, over: 0.25 * S };
    ev.p0 = p0;
    // 面の向き（紙の側）と、銀河の中心
    const N = V(0, 0, 1).transformDirection(gal.matrixWorld);
    if (N.dot(V(0, 1, 0)) > 0) N.negate();   // 塔が来る側（下）
    ev.c.N = N;
    ev.c.colLen = 4 * S;   // 塔の下の端が画面に入らない長さ
  }
  _shot83(t, ev) {
    // 銀河を ななめ上から。塔が下から渦をつきぬけて、波の輪が広がるのを見る
    const { P, Pc: G, S, N } = ev.c;
    const look = G.clone().lerp(P, 0.3);
    const drift = 1 - 0.08 * smooth01(t / 4);
    const side = V().crossVectors(N, UP).normalize();
    const cam = look.clone().addScaledVector(N, -1.15 * S * drift).addScaledVector(side, 0.45 * S).addScaledVector(UP, -0.2 * S);
    return { cam, look, fov: 50, near: S * 0.01, far: S * 40, column: true };
  }

  // ワイプのカメラ（本物の m）。null なら出来事なし
  shot(f, t) {
    const ev = this.ev;
    if (!ev || ev.f !== f) return null;
    if (BEYOND_EVENTS.includes(f)) return this.world.beyond.shot(f, t, ev.paperX, ev.paperZ);
    switch (f) {
      case 15: return this._shot15(t, ev);
      case 25: return this._shot25(t, ev);
      case 27: return this._shot27(t, ev);
      case 42: return this._faceShot(ev, t, { out: 2.4, side: 1.0, up: 0.35 });
      case 51: return this._spaceShot(ev, t, { back: 2.6, side: 1.3, down: 0.6, lookUp: 0.45, fov: 48 });
      case 54: return this._shot54(t, ev);
      case 58: return this._shot58(t, ev);
      case 83: return this._shot83(t, ev);
    }
    return null;
  }

  // 毎フレーム（ワイプを描くときは dt＝0 で呼ばれる）
  update(dt, st) {
    if (dt > 0) {
      this.t += dt;
      const due = this.queue.filter(q => q.at <= this.t);
      this.queue = this.queue.filter(q => q.at > this.t);
      for (const q of due) q.fn();
    }
    const ev = this.ev, age = this.age;
    // 天井のひびが広がる（天井といっしょに消える）
    if (this.ceilCrack.visible) {
      const k = ev && ev.f === 15 ? easeOut((age - 0.15) / 0.35) : 1;
      this.ceilCrack.scale.setScalar(Math.max(0.001, 1.7 * k));
      this.ceilCrack.material.opacity = this.world.ceiling.material.opacity;
    }
    if (this.roofHole.visible) this.roofHole.material.opacity = this.world.roofMat.opacity;
    if (st.folds < 13.5 || st.folds > 17.5) { if (this.ceilCrack.visible || this.roofHole.visible) { this.ceilCrack.visible = false; this.roofHole.visible = false; this.plaster.clear(); this.tiles.clear(); } }
    // 雲の穴（その回のあいだ残る。うずはだんだん弱まる）
    if (ev && ev.f === 25 && ev.hole) {
      const r = 430 * easeOut(age / 1.5), sw = 1.5 * Math.exp(-age / 1.6) + 0.25;
      const u = ev.hole.x / 70000 + 0.5, v = 0.5 - (ev.hole.z + 15000) / 70000;
      for (const m of this.world.cloudMats) m.uniforms.uHole.value.set(u, v, r / 70000, sw);
    }
    // 旅客機
    if (this.jetOverride && st.folds > 26.5 && st.folds < 27.8) {
      const o = this.jetOverride, s = this.t - o.t0;
      const pose = this._jetPose(Math.min(s, 9), o);
      const jet = this.world.jet;
      jet.visible = true;
      jet.position.copy(pose.p);
      jet.rotation.order = 'YXZ';
      jet.rotation.set(-pose.bank, pose.yaw, 0);
    } else if (this.world.jet.rotation.x !== 0) this.world.jet.rotation.set(0, 0, 0);
    // 月・太陽・土星・銀河：塔が当たる
    if (ev && ev.c) this._poke(ev, age);
    if (ev && ev.f === 42) {
      this.world.moon.children[0].material.uniforms.uCrack.value = easeOut((age - 0.3) / 0.7);
    }
    for (const m of this.flares) {
      if (!m.visible) continue;
      if (dt > 0) m.userData.t += dt;
      const t = m.userData.t;
      const grow = easeOut(t / 0.8), fade = 1 - smooth01((t - 2.4) / 1.2);
      m.scale.setScalar(Math.max(1e-6, m.userData.s * (0.2 + 0.8 * grow) * (1 + Math.max(0, t - 0.8) * 0.18)));
      m.material.opacity = t < 0 ? 0 : 0.95 * Math.min(1, t / 0.15) * fade;
      if (t > 3.8) m.visible = false;
    }
    if (ev && ev.f === 83) {
      const u = this.world.galaxyMat.uniforms.uRipple;
      if (u) u.value.set(ev.p0.x, ev.p0.y, age - 0.3, 1);
    }
    if (ev && ev.f === 58 && this.probe.visible) {
      const pose = this._probePose(age, ev);
      this.probe.position.copy(pose.p); this.probe.quaternion.copy(pose.q);
    }
    if (this.probe.visible && (st.folds < 57.5 || st.folds > 58.8)) this.probe.visible = false;
    // 宇宙の出来事は、その回をすぎたら片づける
    if (ev && ev.c && Math.abs(st.folds - ev.f) > 0.8) { this.rocks.clear(); this.ice.clear(); }
    this.plaster.update(dt); this.tiles.update(dt); this.rocks.update(dt); this.ice.update(dt);
    // 部屋と屋根のかけら・ほこりは、ワイプの中だけに出す（大きい画面のカメラは紙のすぐ上なので、目の前をふさいでしまう）
    const inWipe = !!st.wipe;
    this.plaster.mesh.visible = inWipe && this.plaster.items.length > 0;
    this.tiles.mesh.visible = inWipe && this.tiles.items.length > 0;
    this.roomPuffs.update(dt); this.roofPuffs.update(dt); this.spacePuffs.update(dt); this.glows.update(dt);
    for (const pf of [this.roomPuffs, this.roofPuffs]) for (const it of pf.list) if (!inWipe) it.s.visible = false;
  }

  // ワイプを描く前後で呼ぶ：宇宙の柱を出す（pxR：画面で最低の太さ）
  showColumn(on, pxR = 0) {
    const ev = this.ev;
    if (!on || !ev || !ev.c) { this.column.visible = false; return; }
    this.column.visible = true;
    this.column.position.copy(this.colTop);
    const r = Math.max(pxR, 1e-6);
    this.column.scale.set(r, this.colLen, r);
  }
}

// 探査機（大きさは本物ぐらい：皿の直径 3.7m）
function buildProbe() {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xEDEDEA, roughness: 0.45, metalness: 0.1, side: THREE.DoubleSide });
  const gold = new THREE.MeshStandardMaterial({ color: 0xC9A24E, roughness: 0.35, metalness: 0.75 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x4A4C50, roughness: 0.6, metalness: 0.4 });
  // 皿（くぼみを前へ）
  const dish = new THREE.Mesh(new THREE.SphereGeometry(2.4, 32, 12, 0, Math.PI * 2, 0, 0.88), white);
  dish.rotation.x = Math.PI / 2; dish.position.z = 2.0;
  g.add(dish);
  const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 8), dark); feed.rotation.x = Math.PI / 2; feed.position.z = 0.95; g.add(feed);
  // 本体（十角柱）
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.5, 10), gold); bus.rotation.x = Math.PI / 2; bus.position.z = -0.15; g.add(bus);
  // のびた棒（磁力計・電源）
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 9, 6), dark); boom.rotation.z = Math.PI / 2; boom.position.set(-4.6, -0.2, -0.2); g.add(boom);
  const rtg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.6, 10), dark); rtg.rotation.z = Math.PI / 2.6; rtg.position.set(1.9, -0.7, -0.3); g.add(rtg);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6), dark); arm.rotation.z = -Math.PI / 3.2; arm.position.set(1.2, 0.8, -0.3); g.add(arm);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.4), white); box.position.set(2.2, 1.55, -0.3); g.add(box);
  g.traverse(o => { o.frustumCulled = false; });
  return g;
}
