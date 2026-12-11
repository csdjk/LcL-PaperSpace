// 祈り紙 — 描画のまとめ役
// 手前（紙と塔：紙の大きさ ≈1 の単位）と、奥（景色：本物の m）を別々に描いて重ねる。
// 2つのカメラは向きが同じで、位置だけ「紙の単位 × mpu（1単位が何 m か）」でつながっている。だから重ねても遠近がぴったり合う。
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { PolyRenderer } from './poly-render.js?v=53b82a24969bc81c';
import { createPaperTextures } from './textures.js?v=53b82a24969bc81c';
import { PaperStack, SLAB_CAP, foldBands } from './paper.js?v=53b82a24969bc81c';
import { Cranes, CRANE_FROM } from './cranes.js?v=53b82a24969bc81c';
import { World, SUN_DIR, CEIL, FLOOR } from './world.js?v=53b82a24969bc81c';
import { ccw, centroid, minAreaRect, area, bestFold, sideOf, reflectPoint } from './fold.js?v=53b82a24969bc81c';
import { BASE_T, PRESS_TIME, thicknessMeters, lapBase, lapOf, worldFolds } from './game.js?v=53b82a24969bc81c';
import { EVENT_FOLDS, EVENT_DUR } from './events.js?v=53b82a24969bc81c';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth01 = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const ease = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const DEG = Math.PI / 180;

// 節目で引いて、塔ぜんたいと名所を見せる（奥の本物の m。cam：カメラの位置、look：見る所）
const SHOTS = {
  14: { cam: [0.3, 1.0, 2.95], look: [0.22, 0.68, 0.2] },
  15: { cam: [3.0, 7.0, 8.5], look: [0.6, 2.2, 0.3] },
  18: { cam: [22, 24, 88], look: [-12, 12, -10] },
  22: { cam: [330, 160, 1250], look: [95, 200, -180] },
  26: { cam: [2500, 1500, 19000], look: [0, 3200, 0] },
  30: { cam: [80000, 230000, 700000], look: [0, 40000, 0] },
};
const SHOT_IN = 0.75, SHOT_HOLD = 1.25, SHOT_OUT = 0.6;
// 折った直後の「見晴らし」：カメラが起きて地平線と景色を見せ、狙う向きに戻る（触ればすぐ戻る）。
// ずっと寝かせると、奥の角が手前の 1/3 に縮んで狙いにくいので、狙うときは今の向きのまま
const LIFT_IN = 0.35, LIFT_HOLD = 0.75, LIFT_OUT = 0.45;
export const LIFT_VIEW = { pitch: 16, fov: 64, dist: 1.35, up: 0.22 };
const LIFT_FROM = 16, LIFT_TO = 35;
// ワイプ（画面の上のすみの小窓）：大きい画面はずっと紙のまま、見晴らしと節目の引きの絵を小窓で見せる
export const WIPE = { lift: 2.6, shot: 3.6, popIn: 0.2, popOut: 0.18, pull: 1.1, fov: 44 };
// 小窓の濃さ（2026-12-09 依頼者「〇〇を超えた表示が邪魔らしい → 小さくして半透明」）。後ろの紙と景色が透けて見える
const WIPE_ALPHA = 0.7;
// folds は本当の回数でも、その周の中の回数でもよい（周の中の回数で決まる）
export const wipeKind = folds => { const w = worldFolds(folds); return EVENT_FOLDS.includes(w) ? 'event' : SHOTS[w] ? 'shot' : w >= LIFT_FROM && w <= LIFT_TO ? 'lift' : null; };
// べつの地球へのループ（117回）：障子のむこうの宇宙（その周の 102.5回の高さ）から、机まで落ちていく
export const DIVE_TIME = 3.6;
const DIVE_FROM = 102.5, RISE_TIME = 0.95;
const diveEase = t => { t = clamp(t, 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };
// 周ごとの景色の色（色相を回す。1周目はそのまま）
const LAP_HUE = [0, 2.5, 4.1, 1.2];
// 手前の紙だけを照らす光の向き：手前の左上から。めくった紙の影が、奥の紙の上に落ちて、角の位置が影で分かる
const FG_SUN_DIR = new THREE.Vector3(-0.32, 0.82, 0.48).normalize();
// 着地の手ごたえ：沈みこみ（カメラが寄る割合）・揺れ・戻る速さ
// 上の数字（左・真ん中・右）の後ろの点（画面の割合。y は上から）
const HUD_SPOTS = [[0.1, 0.03], [0.12, 0.07], [0.2, 0.1], [0.42, 0.04], [0.5, 0.07], [0.58, 0.04], [0.82, 0.03], [0.88, 0.06]];
const THUD = { perfect: { k: 0.05, shake: 0, decay: 16 }, good: { k: 0.045, shake: 0.05, decay: 14 }, slight: { k: 0.04, shake: 0.15, decay: 12 }, big: { k: 0.055, shake: 0.6, decay: 10 }, huge: { k: 0.07, shake: 1, decay: 9 } };

// 奥 → ぼかして敷く → 手前、の順に描くパス
class DualPass extends Pass {
  constructor(view) {
    super();
    this.view = view;
    this.needsSwap = false;
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tBg: { value: null }, uTexel: { value: new THREE.Vector2(1, 1) }, uBlur: { value: 0 }, uHue: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D tBg; uniform vec2 uTexel; uniform float uBlur; uniform float uHue; varying vec2 vUv;
        vec3 hueRot(vec3 c, float a) {
          const vec3 k = vec3(0.57735);
          float ca = cos(a);
          return max(c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca), 0.0);
        }
        void main(){
          vec3 c = texture2D(tBg, vUv).rgb;
          if (uBlur > 0.3) {
            vec3 acc = c; float w = 1.0;
            for (int i = 0; i < 12; i++) {
              float a = float(i) * 2.39996;
              float r = sqrt((float(i) + 0.5) / 12.0);
              vec2 o = vec2(cos(a), sin(a)) * r * uBlur * uTexel;
              acc += texture2D(tBg, vUv + o).rgb; w += 1.0;
            }
            c = acc / w;
          }
          if (uHue != 0.0) c = hueRot(c, uHue);
          gl_FragColor = vec4(c, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    }));
    this.full = null; this.half = null;
    this.samples = 0;
  }
  setSize(w, h) {
    this.full?.dispose(); this.half?.dispose();
    this.full = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.samples });
    this.half = new THREE.WebGLRenderTarget(Math.max(1, w >> 1), Math.max(1, h >> 1), { type: THREE.HalfFloatType });
    this.size = [w, h];
  }
  render(renderer, writeBuffer, readBuffer) {
    const v = this.view;
    const blurPx = v.blurPx * (this.size[0] / Math.max(1, v.cssW));
    const useHalf = blurPx > 2.5;
    const rt = useHalf ? this.half : this.full;
    const auto = renderer.autoClear;
    renderer.autoClear = true;
    renderer.setRenderTarget(rt);
    renderer.render(v.world.scene, v.world.camera);
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    const u = this.quad.material.uniforms;
    u.tBg.value = rt.texture;
    u.uTexel.value.set(1 / rt.width, 1 / rt.height);
    u.uBlur.value = useHalf ? blurPx * 0.5 : blurPx;
    u.uHue.value = v.hue || 0;
    renderer.clear();
    this.quad.render(renderer);
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(v.fgScene, v.fgCamera);
    if (v.wipeOn && !v.capturing) v.renderWipe(renderer, this.renderToScreen ? null : readBuffer);
    renderer.autoClear = auto;
  }
  dispose() { this.full?.dispose(); this.half?.dispose(); this.quad.dispose(); }
}

class DualRenderer extends PolyRenderer {
  constructor(container, view, opts) { super(container, opts); this.view = view; }
  build() {
    super.build();
    const dual = this.dual = new DualPass(this.view);
    // 奥の世界は、いつもぼかして敷くので、ふちのギザギザ消し（多重サンプル）は high と写真だけ（2026-12-10 軽く：スマホで重い）
    dual.samples = this.tier === 'high' ? 4 : this.tier === 'mid' && this.photo ? 2 : 0;
    const old = this.composer.passes[0];
    this.composer.removePass(old);
    old.dispose?.();
    this.composer.insertPass(dual, 0);
    const pr = this.renderer.getPixelRatio();
    dual.setSize(Math.round(this.size[0] * pr), Math.round(this.size[1] * pr));
  }
}

export class View {
  constructor(container, game) {
    this.container = container;
    this.game = game;
    this.cssW = 1; this.cssH = 1;
    // 手前の場面
    const fg = this.fgScene = new THREE.Scene();
    this.fgCamera = new THREE.PerspectiveCamera(40, 1, 0.02, 1e6);
    this.hemi = new THREE.HemisphereLight(0xD6E6FF, 0xB89C7E, 0.6);
    fg.add(this.hemi);
    // 紙を照らす光：強すぎると紙が白飛びして、めくれや折り目の陰影が消える（いちばん明るい所で 240 前後に）
    const sun = this.sun = new THREE.DirectionalLight(0xFFF5E8, 1.25);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.006;
    sun.shadow.radius = 2.5;
    sun.shadow.camera.left = -1.6; sun.shadow.camera.right = 1.6; sun.shadow.camera.top = 1.6; sun.shadow.camera.bottom = -1.6;
    sun.shadow.camera.near = 0.1; sun.shadow.camera.far = 12;
    fg.add(sun, sun.target);
    sun.position.copy(FG_SUN_DIR).multiplyScalar(5);
    this.paperGroupRoot = new THREE.Group();
    fg.add(this.paperGroupRoot);
    this.world = new World();
    // 軽く（2026-12-10 依頼者「8回目以降重い・まだ重い」）：mid はブルームなし（見た目はほぼ同じ）、
    //   毎フレームの画面の取りおきなし（写真は描いた直後に写す）、50fps を切ったら1段下げる
    this.fx = new DualRenderer(container, this, { background: 0xF8F3EA, ao: false, dof: false, bloom: 0.18, bloomThreshold: 1.05, vignette: 0.14, grain: 0.022, exposure: 1.0, knee: 0.8,
      midBloom: false, preserveDrawingBuffer: false, adaptMs: 20 });
    this.fx.attach(fg, this.fgCamera);
    this.world.scene.environment = this.fx.envTexture;
    this.maps = createPaperTextures();
    for (const t of [this.maps.map, this.maps.roughnessMap, this.maps.normalMap]) { if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; } }
    this.stack = new PaperStack(this.maps);
    this.cranes = new Cranes(this.stack.group);   // 千羽鶴（36回から、ピッタリ！で1羽）
    this.paperGroupRoot.add(this.stack.group);
    this.raycaster = new THREE.Raycaster();
    // 引いたときの塔（本物は細すぎて見えないので、画面で最低の太さを持たせる）
    const ng = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true); ng.translate(0, -0.5, 0);
    this.needle = new THREE.Mesh(ng, new THREE.MeshBasicMaterial({ color: 0xFFFDF6, fog: false }));
    this.needle.frustumCulled = false;
    this.needle.visible = false;
    this.world.scene.add(this.needle);
    this.shot = null;
    this.shotK = 0;
    this.wipe = null;
    this.wipeCam = new THREE.PerspectiveCamera(WIPE.fov, 1.5, 0.02, 1e6);
    this.wipeEl = null; this.wipeFrame = null; this.wipeCap = null;
    // 半透明の小窓：絵をいったん小さな板（wipeRT）に描いてから、透かして重ねる
    this.wipeRT = null;
    this.wipeQuad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tWipe: { value: null }, uAlpha: { value: WIPE_ALPHA }, uHue: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D tWipe; uniform float uAlpha; uniform float uHue; varying vec2 vUv;
        vec3 hueRot(vec3 c, float a) {
          const vec3 k = vec3(0.57735);
          float ca = cos(a);
          return max(c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca), 0.0);
        }
        void main() {
          vec3 c = texture2D(tWipe, vUv).rgb;
          if (uHue != 0.0) c = hueRot(c, uHue);
          gl_FragColor = vec4(c, uAlpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthTest: false, depthWrite: false,
    }));
    // 紙のふちの接地の影（机の上だけ）
    this.skirt = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
    this.skirt.frustumCulled = false;
    this.skirt.renderOrder = -1;
    this.stack.group.add(this.skirt);
    this.skirtKey = '';
    // ぴたり！の光の輪（合わせた角から広がる）
    this.rings = [0, 1].map(() => {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.6, 1.3), transparent: true, opacity: 0, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      m.rotation.x = -Math.PI / 2; m.renderOrder = 20; m.visible = false; m.frustumCulled = false;
      fg.add(m);
      return m;
    });
    this.ringT = -1;
    this.thud = null;
    this.reset();
  }

  reset() {
    const g = this.game;
    this.theta = 0; this.thetaFrom = 0; this.thetaTo = 0; this.thetaT = 1;
    this.mpu = g.metersPerUnit;
    this.Tdisp = thicknessMeters(0);
    this.riseFrom = this.Tdisp; this.riseTo = this.Tdisp; this.riseT = 1; this.riseDur = RISE_TIME;
    // 周（117回ごとに、べつの地球の机にもどる）。奥の世界は、その周の中の厚みで描く
    this.lap = 1; this.lapOff = 0; this.hue = 0;
    this.paperX = 0; this.paperZ = 0;
    this.target = new THREE.Vector3(0, 0, 0);
    this.D = null;
    this.zoomFrom = null; this.zoomT = 1;
    this.vis = null;              // 見た目の折り（{ G, F, w, hover, mode }）
    this.sinkT = 0;
    this.blurPx = 0;
    this.placeKey = 1;
    this.flash = 0;
    this.shot = null; this.shotK = 0;
    this.endWipe(true);
    this.world.events?.reset();
    this.thud = null; this.ringT = -1;
    for (const r of this.rings) r.visible = false;
    for (const p of this.stack.pieces.splice(0)) { this.stack.group.remove(p); p.geometry.dispose(); }
    this.cranes.reset();
    this.stack.hideCutLines();
    this._alignTheta(true);
    this._setPoly();
  }

  _setPoly(bands = null) {
    const g = this.game;
    this.stack.setPoly(g.poly, bands);
    this.cranes.setPoly(g.poly);
    this.stack.setThinness(g.folds);
    this._updateTVis();
  }

  _updateTVis() {
    const real = this.Tdisp / this.mpu;
    this.stack.tVis = Math.max(0.0012, Math.min(real, SLAB_CAP));
    this.stack.colLen = real;
    this.stack.setLayerDensity(this.mpu / BASE_T);
    this.stack.updateBandUniforms();
  }

  // 紙の長い辺を、縦の画面では縦に、横の画面では横に向ける（紙をくるっと回す）
  _alignTheta(instant = false) {
    const a = minAreaRect(this.game.poly).longAngle;
    const portrait = this.cssH >= this.cssW * 0.9;
    const base = portrait ? a + Math.PI / 2 : a;
    let best = base, bd = Infinity;
    for (let k = -3; k <= 3; k++) {
      const c = base + k * Math.PI;
      const d = Math.abs(c - this.theta);
      if (d < bd) { bd = d; best = c; }
    }
    if (instant) { this.theta = this.thetaTo = this.thetaFrom = best; this.thetaT = 1; return; }
    this.thetaFrom = this.theta; this.thetaTo = best; this.thetaT = 0;
  }

  get pitch() {
    if (this.pitchOverride) return this.pitchOverride * DEG;
    // 机では少し浅く、宇宙ではほぼ真下（地球が見えるように）
    const f = Math.log2(Math.max(this.Tdisp, BASE_T) / BASE_T);
    const pts = [[0, 54], [8, 55], [12, 60], [22, 61], [27, 66], [31, 74], [200, 74]];
    for (let i = 1; i < pts.length; i++) if (f <= pts[i][0]) {
      const [a, pa] = pts[i - 1], [b, pb] = pts[i];
      const t = (f - a) / (b - a);
      return lerp(pa, pb, t * t * (3 - 2 * t)) * DEG;
    }
    return 74 * DEG;
  }

  // 紙の座標（paper-local）→ 手前の世界
  localToWorld(x, y, z) {
    const c = Math.cos(this.theta), s = Math.sin(this.theta);
    return new THREE.Vector3(x * c + z * s, y, -x * s + z * c);
  }
  worldToLocal(v) {
    const c = Math.cos(this.theta), s = Math.sin(this.theta);
    return [v.x * c - v.z * s, v.x * s + v.z * c];
  }

  // 画面の点 → 紙の面（高さ y）の上の点（紙の座標）
  pick(clientX, clientY, y = 0) {
    const r = this.fx.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.fgCamera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(plane, hit)) return null;
    return this.worldToLocal(hit);
  }

  // 紙の座標 → 画面の点（CSS px）
  project(x, y, z) {
    const v = this.localToWorld(x, y, z).project(this.fgCamera);
    return [(v.x + 1) / 2 * this.cssW, (1 - v.y) / 2 * this.cssH];
  }

  // 紙の単位あたりの画面の px（ずれの見積もりに使う）
  pxPerUnit() {
    const a = this.project(0, 0, 0), b = this.project(0.1, 0, 0);
    return Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1;
  }

  // ------------------------------------------------------------ 出来事
  onRelease(p) {
    const d = this.game.drag;
    this.vis = { G: d.G, F: p.F, mode: 'press', t: 0, w0: this.vis?.w ?? 0.1, w: this.vis?.w ?? 0.1, hover: this.vis?.hover ?? 0.003 };
  }

  onLanded(ev) {
    // どこが切られるかを細い点線で見せる
    const { res } = ev;
    const segs = [];
    const next = res.next;
    const onBoundary = (poly, m) => {
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const ex = b[0] - a[0], ez = b[1] - a[1], L2 = ex * ex + ez * ez || 1;
        const t = clamp(((m[0] - a[0]) * ex + (m[1] - a[1]) * ez) / L2, 0, 1);
        if (Math.hypot(m[0] - a[0] - ex * t, m[1] - a[1] - ez * t) < 1e-5) return true;
      }
      return false;
    };
    const cutArea = res.trimTop.concat(res.trimLow).reduce((s, q) => s + area(q), 0);
    if (cutArea > 1e-4) {
      for (let i = 0; i < next.length; i++) {
        const a = next[i], b = next[(i + 1) % next.length];
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (!(onBoundary(res.A, m) && onBoundary(res.Bp, m))) segs.push([a, b]);
      }
    }
    this.stack.showCutLines(segs, this.stack.tVis + 0.003);
    // 手ごたえ：束がグッと沈んで戻る（ずれが大きいほど重く揺れる）
    const j = ev.judge, lv = j.level;
    this.thud = { t: 0, ...(THUD[lv] || THUD.slight) };
    // ぴたり！：合わせた角から光の輪
    if (j.kind === 'perfect' && this.vis?.F) {
      const F = this.vis.F;
      this.ringAt = this.localToWorld(F[0], this.stack.tVis + 0.002, F[1]);
      this.ringT = 0;
    }
  }

  // 紙のふちの接地の影：紙の外へ細く、外ほど薄く
  _updateSkirt(poly) {
    const st = this.stack;
    const bot = -Math.min(1e12, Math.max(st.tVis + 1e-4, st.colLen || 0));
    this.skirt.position.y = bot - 2e-5;
    this.skirt.visible = this.Tdisp < 60;
    const key = poly.map(p => p[0].toFixed(4) + ',' + p[1].toFixed(4)).join(';');
    if (key === this.skirtKey) return;
    this.skirtKey = key;
    const n = poly.length, c = centroid(poly), d = 0.024, a0 = 0.36;
    const nrm = [];
    for (let i = 0; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n];
      let nx = q[1] - p[1], nz = -(q[0] - p[0]);
      const L = Math.hypot(nx, nz) || 1; nx /= L; nz /= L;
      const mx = (p[0] + q[0]) / 2 - c[0], mz = (p[1] + q[1]) / 2 - c[1];
      if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; }
      nrm.push([nx, nz]);
    }
    const pos = [], col = [], idx = [];
    for (let i = 0; i < n; i++) {
      const p = poly[i], n1 = nrm[(i - 1 + n) % n], n2 = nrm[i];
      const dot = n1[0] * n2[0] + n1[1] * n2[1];
      const m = d / Math.max(0.35, 1 + dot);
      pos.push(p[0], 0, p[1], p[0] + (n1[0] + n2[0]) * m, 0, p[1] + (n1[1] + n2[1]) * m);
      col.push(0, 0, 0, a0, 0, 0, 0, 0);
    }
    for (let i = 0; i < n; i++) {
      const a = i * 2, b = ((i + 1) % n) * 2;
      idx.push(a, a + 1, b + 1, a, b + 1, b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    geo.setIndex(idx);
    this.skirt.geometry.dispose();
    this.skirt.geometry = geo;
    this.skirt.material.side = THREE.DoubleSide;
  }

  onBounce() {
    if (this.vis && this.vis.G) this.vis = { ...this.vis, mode: 'bounce', t: 0, F0: this.vis.F, open0: this.vis.open ?? 1 };
  }

  onCut(ev) {
    const st = this.stack;
    this.ringT = -1;
    for (const r of this.rings) r.visible = false;
    st.hideCutLines();
    const tv = st.tVis;
    const nc = centroid(ev.res.next);
    // はみ出しを切り落として飛ばす
    const pieces = [];
    for (const poly of ev.res.trimTop) { const c = centroid(poly); pieces.push({ poly, y: tv + 0.001, t: tv, dir: [c[0] - nc[0], c[1] - nc[1]], up: true }); }
    for (const poly of ev.res.trimLow) { const c = centroid(poly); pieces.push({ poly, y: 0, t: tv, dir: [c[0] - nc[0], c[1] - nc[1]] }); }
    st.spawnPieces(pieces);
    // 紙をそろえ直す（画面の見た目は変えない）
    const { k, c } = ev;
    // 束の横の面：どの辺が折り目（輪）で、どの辺が紙のふち（すじ）かを、折りに合わせて組みかえる
    const bands = foldBands(st.poly, st.bands, ev.res.line, this.game.poly, k, c);
    const shift = this.localToWorld(c[0], tv, c[1]);
    this.target.sub(shift).multiplyScalar(k);
    this.D *= k;
    st.renormalizePieces(c, tv, k);
    this.cranes.renormalize(c, tv, k);
    // 千羽鶴：36回からは、ピッタリ！で合わせた角から1羽うまれる
    if (ev.judge?.kind === 'perfect' && ev.folds >= CRANE_FROM) {
      const F = this.vis?.F;
      this.cranes.spawn(F ? [(F[0] - c[0]) * k, (F[1] - c[1]) * k] : null);
    }
    const wc = this.localToWorld(c[0], 0, c[1]);
    const base = lapBase(ev.folds), looped = base !== this.lapOff;
    if (looped) { this.paperX = 0; this.paperZ = 0; }   // べつの地球の机の、まん中から
    else { this.paperX += wc.x * this.mpu; this.paperZ += wc.z * this.mpu; }
    const Tnow = this.Tdisp + tv * this.mpu;
    this.lapOff = base; this.lap = lapOf(ev.folds);
    // 奥の世界の厚み・大きさは、その周の中の回数で（紙は、また机の上の1枚の大きさに見える）
    this.mpu = this.game.metersPerUnit * Math.pow(2, base / 2);
    this.riseTo = thicknessMeters(ev.folds - base); this.riseT = 0;
    if (looped) {
      this.riseFrom = thicknessMeters(DIVE_FROM); this.riseDur = DIVE_TIME;
      this.placeKey++; this.flash = 1;
      this.hue = LAP_HUE[(this.lap - 1) % LAP_HUE.length];
    } else { this.riseFrom = Tnow; this.riseDur = RISE_TIME; }
    this.Tdisp = this.riseFrom;
    this.zoomT = 0; this.zoomFrom = { D: this.D, target: this.target.clone() };
    this.vis = null;
    this.sinkT = 0;
    this._setPoly(bands);
    this._alignTheta(false);
    if (ev.folds - base === 15) this.flash = 1;
    // 見晴らしは、屋根より上（16回）から、地球が丸く見えるあたり（35回）まで
    // 見晴らし・引きの絵は、大きい画面ではなくワイプで見せる（app.js が startWipe を呼ぶ）
  }

  // 折った直後の見晴らし（節目の引きがある回はそちらに任せる）
  startLift() { this.lift = { t: 0 }; }
  get liftActive() { return !!this.lift; }
  // 触ったら、すぐ狙う向きへ（指の位置を読み直せるように、カメラも合わせる）
  cancelLift() {
    if (!this.lift) return false;
    this.lift = null;
    this.update(0, false);
    return true;
  }

  // 節目の引きの絵
  startShot(folds) {
    const sp = SHOTS[folds];
    if (sp) this.shot = { ...sp, t: 0 };
    return !!sp;
  }
  get shotActive() { return !!this.shot; }
  // べつの地球へ落ちていく間（さわれない）
  get diving() { return this.riseT < 1 && this.riseDur > 2; }
  cancelShot() {
    if (!this.shot) return;
    const end = SHOT_IN + SHOT_HOLD + SHOT_OUT;
    const k = this.shotK;
    this.shot.t = Math.max(this.shot.t, end - SHOT_OUT * k);
  }

  // ワイプ：{ el（小窓全体）, frame（絵の所）, cap（解説の帯） } を渡す
  attachWipe(el, frame, cap) { this.wipeEl = el; this.wipeFrame = frame; this.wipeCap = cap; }
  // kind：'lift'（てっぺんから見晴らし）か 'shot'（節目の引きの絵）。caption：解説の一言
  startWipe(kind, folds, caption = '') {
    if (!kind || !this.wipeEl) return false;
    folds = worldFolds(folds);
    const dur = kind === 'event' ? (EVENT_DUR[folds] || 4.0) : kind === 'shot' ? WIPE.shot : WIPE.lift;
    this.wipe = { kind, folds, t: 0, dur, sp: SHOTS[folds] || null };
    // 出来事は、ワイプが出た瞬間に始まる（ワイプの中で、最初から見えるように）
    if (kind === 'event') this.world.events.trigger(folds, { paperX: this.paperX, paperZ: this.paperZ, T: this.Tdisp });
    this._wipeHpx = 0;
    if (this.wipeCap) { this.wipeCap.textContent = caption; this.wipeCap.classList.toggle('hidden', !caption); }
    this.wipeEl.classList.remove('hidden');
    return true;
  }
  // すぐ消す（now）か、ポンと縮めて消す
  endWipe(now = false) {
    const w = this.wipe;
    if (!w) { this.wipeEl?.classList.add('hidden'); return; }
    if (now) { this.wipe = null; this.wipeEl?.classList.add('hidden'); return; }
    w.t = Math.max(w.t, w.dur - WIPE.popOut);
  }
  get wipeOn() { return !!this.wipe && this.wipeK > 0.02; }

  // ワイプのカメラ（手前の単位）と、奥の世界に渡す状態を作る
  _updateWipe(dt, mainPitch, mainFov) {
    const w = this.wipe;
    this.wipeK = 0;
    if (!w) return;
    w.t += dt;
    if (w.t >= w.dur) { this.wipe = null; this.wipeEl?.classList.add('hidden'); return; }
    const reduce = this.reduceMotion;
    const kIn = reduce ? 1 : clamp(w.t / WIPE.popIn, 0, 1), kOut = reduce ? 1 : clamp((w.dur - w.t) / WIPE.popOut, 0, 1);
    // ポンと出る（少し行きすぎて戻る）・縮んで消える
    const pop = kIn < 1 ? 1 - Math.pow(1 - kIn, 3) * Math.cos(kIn * 4.2) : 1;
    this.wipeK = clamp(Math.min(pop, ease(kOut)), 0, 1.08);
    if (this.wipeEl) this.wipeEl.style.transform = `scale(${this.wipeK.toFixed(3)})`;
    const cam = this.wipeCam;
    const aspect = this._wipeAspect || 1.5;
    cam.aspect = aspect;
    let fov = WIPE.fov, showFg = true, dist = this.D;
    this.wipeColR = 0;
    if (w.kind === 'event') {
      const sh = this.world.events.shot(w.folds, w.t);
      if (sh) return this._eventWipe(sh, aspect);
      w.kind = wipeKind(w.folds) === 'event' ? (SHOTS[w.folds] ? 'shot' : 'lift') : wipeKind(w.folds) || 'lift';
    }
    if (w.kind === 'lift') {
      // てっぺんから地平線へ。ゆっくり顔を上げる
      const LV = this.liftView || LIFT_VIEW;
      const fl = Math.log2(Math.max(this.Tdisp, BASE_T) / BASE_T);
      const liftPitch = fl <= 30 ? LV.pitch : fl >= 40 ? mainPitch / DEG : lerp(LV.pitch, Math.max(LV.pitch, mainPitch / DEG - 8), smooth01((fl - 30) / 8));
      const u = smooth01(w.t / (w.dur * 0.8));
      const pch = (liftPitch + 9 * (1 - u)) * DEG;
      const aim = this.target.clone(); aim.y += this.D * LV.up;
      cam.position.copy(aim).add(new THREE.Vector3(0, Math.sin(pch), Math.cos(pch)).multiplyScalar(this.D * 1.05));
      cam.up.set(0, 1, 0);
      cam.lookAt(aim);
      fov = 50;
    } else {
      // 紙の上から、本物の m で決めた引きの絵へ（距離は対数でなめらかに）
      const sh = w.sp;
      const k = smooth01(w.t / WIPE.pull);
      const toFg = a => new THREE.Vector3((a[0] - this.paperX) / this.mpu, (a[1] - this.Tdisp) / this.mpu, (a[2] - this.paperZ) / this.mpu);
      const sCam = toFg(sh.cam), sLook = toFg(sh.look);
      const sDist = sCam.distanceTo(sLook);
      dist = Math.exp(lerp(Math.log(this.D), Math.log(sDist), k));
      const wgt = clamp((dist - this.D) / Math.max(1e-9, sDist - this.D), 0, 1);
      const look = this.target.clone().lerp(sLook, wgt);
      const dirN = new THREE.Vector3(0, Math.sin(mainPitch), Math.cos(mainPitch)), dirS = sCam.clone().sub(sLook).normalize();
      const dir = dirN.lerp(dirS, k).normalize();
      cam.position.copy(look).addScaledVector(dir, dist);
      cam.up.set(0, 1, 0);
      cam.lookAt(look);
      fov = lerp(mainFov, WIPE.fov, k);
      showFg = k < 0.35;
    }
    cam.fov = fov;
    cam.near = Math.max(0.005, dist * 0.02);
    cam.far = Math.max(60, Math.min(1e13, this.stack.colLen * 1.3 + dist * 10));
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.wipeFg = showFg;
    const camPos = new THREE.Vector3(this.paperX, this.Tdisp, this.paperZ).addScaledVector(cam.position, this.mpu);
    this.wipeSt = {
      dt: 0, wipe: true, camPos, camQuat: cam.quaternion.clone(), fov, aspect, T: this.Tdisp, folds: Math.log2(Math.max(this.Tdisp, BASE_T) / BASE_T),
      paperX: this.paperX, paperZ: this.paperZ, thicknessAt: thicknessMeters, placeKey: this.placeKey, lap: this.lap,
    };
    // 引いたときの細い塔（画面で最低の太さ）
    const g = this.game;
    const halfW = Math.sqrt(area(g.poly)) * 0.5 * this.mpu;
    const yc = clamp(camPos.y, 0, this.Tdisp);
    const dM = Math.max(1e-6, Math.hypot(camPos.x - this.paperX, camPos.z - this.paperZ, camPos.y - yc));
    const pxM = dM * 2 * Math.tan(fov * DEG / 2) / Math.max(1, this._wipeHpx || 100);
    const rN = Math.max(halfW * 0.9, pxM * 1.4);
    this.wipeNeedle = !showFg && rN > halfW * 0.95 ? rN : 0;
  }

  // 出来事のワイプ：カメラは本物の m で置く（手前の紙は描かない）
  _eventWipe(sh, aspect) {
    const d = this._wipeDummy || (this._wipeDummy = new THREE.Object3D());
    d.position.copy(sh.cam);
    d.up.set(0, 1, 0);
    d.lookAt(sh.look);
    d.updateMatrixWorld();
    // three の Object3D.lookAt はカメラ以外では +z を向けるので、カメラ向き（-z）に直す
    const q = d.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
    const fov = sh.fov || WIPE.fov;
    this.wipeFg = false;
    this.wipeSt = {
      dt: 0, wipe: true, camPos: sh.cam.clone(), camQuat: q, fov, aspect, T: this.Tdisp, folds: Math.log2(Math.max(this.Tdisp, BASE_T) / BASE_T),
      paperX: this.paperX, paperZ: this.paperZ, thicknessAt: thicknessMeters, placeKey: this.placeKey, lap: this.lap, near: sh.near, far: sh.far,
    };
    const hpx = Math.max(1, this._wipeHpx || 100), tanH = Math.tan(fov * DEG / 2);
    if (sh.column) {
      // 宇宙の名所に当たる柱（ワイプの中だけ）。画面で 1.6px 以上の太さ
      this.wipeNeedle = 0;
      this.wipeColR = sh.cam.distanceTo(sh.look) * 2 * tanH / hpx * 1.6;
    } else {
      const g = this.game;
      const halfW = Math.sqrt(area(g.poly)) * 0.5 * this.mpu;
      const yc = clamp(sh.cam.y, 0, this.Tdisp);
      const dM = Math.max(1e-6, Math.hypot(sh.cam.x - this.paperX, sh.cam.z - this.paperZ, sh.cam.y - yc));
      const rN = Math.max(halfW * 0.9, dM * 2 * tanH / hpx * (sh.needlePx || 1.0));
      this.wipeNeedle = rN > halfW * 0.95 ? rN : 0;
    }
  }

  // ワイプを描く（奥の世界 → 手前の紙）。DualPass が、大きい画面を描いたあとに呼ぶ
  renderWipe(renderer, target) {
    const fr = this.wipeFrame;
    if (!fr || !this.wipeSt) return;
    const r = fr.getBoundingClientRect(), c = renderer.domElement.getBoundingClientRect();
    if (r.width < 6 || r.height < 6 || c.width < 1) return;
    const W = target ? target.width : renderer.domElement.width, H = target ? target.height : renderer.domElement.height;
    const sx = W / c.width, sy = H / c.height;
    const x = Math.round((r.left - c.left) * sx), y = Math.round((c.bottom - r.bottom) * sy);
    const w = Math.round(r.width * sx), h = Math.round(r.height * sy);
    if (w < 2 || h < 2) return;
    const world = this.world;
    // 奥の世界を、ワイプのカメラの高さに合わせる（影の有無で絵の作り直しが起きないように、影の設定は戻す）
    const cast = world.sun.castShadow;
    world.update(this.wipeSt);
    world.sun.castShadow = cast;
    world.events.showColumn(this.wipeColR > 0, this.wipeColR);
    if (this.wipeNeedle) {
      // カメラのまわりだけの塔にする（長すぎる線は、GPU の小数の精度で切り取りがくるって消える）
      const cy = this.wipeSt.camPos.y, span = Math.max(50, this.wipeSt.camPos.distanceTo(new THREE.Vector3(this.paperX, clamp(cy, 0, this.Tdisp), this.paperZ)) * 400);
      const yTop = Math.min(this.Tdisp, cy + span), yBot = Math.max(0, cy - span);
      if (yTop > yBot) {
        this.needle.visible = true;
        this.needle.scale.set(this.wipeNeedle, Math.max(1e-4, yTop - yBot), this.wipeNeedle);
        this.needle.position.set(this.paperX, yTop, this.paperZ);
      }
    }
    const sm = renderer.shadowMap, auto = sm.autoUpdate, ac = renderer.autoClear;
    sm.autoUpdate = false; sm.needsUpdate = false;
    renderer.autoClear = false;
    const set = on => {
      if (target) {
        if (on) { target.viewport.set(x, y, w, h); target.scissor.set(x, y, w, h); target.scissorTest = true; }
        else { target.viewport.set(0, 0, W, H); target.scissor.set(0, 0, W, H); target.scissorTest = false; }
        renderer.setRenderTarget(target);
      } else {
        const pr = renderer.getPixelRatio();
        if (on) { renderer.setViewport(x / pr, y / pr, w / pr, h / pr); renderer.setScissor(x / pr, y / pr, w / pr, h / pr); renderer.setScissorTest(true); }
        else { renderer.setViewport(0, 0, W / pr, H / pr); renderer.setScissorTest(false); }
      }
    };
    // 小窓の大きさの板（明るさをそのまま持てるように HalfFloat。ふちのギザギザを消すため、本体が多重サンプルなら板も）
    const samples = target?.samples ? 4 : 0;
    if (!this.wipeRT || this.wipeRT.samples !== samples) {
      this.wipeRT?.dispose();
      this.wipeRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples });
    } else if (this.wipeRT.width !== w || this.wipeRT.height !== h) this.wipeRT.setSize(w, h);
    try {
      renderer.setRenderTarget(this.wipeRT);
      renderer.clear(true, true, false);
      renderer.render(world.scene, world.camera);
      if (this.wipeFg) {
        renderer.clearDepth();
        renderer.render(this.fgScene, this.wipeCam);
      }
      renderer.setRenderTarget(target || null);
      set(true);
      this.wipeQuad.material.uniforms.tWipe.value = this.wipeRT.texture;
      this.wipeQuad.material.uniforms.uHue.value = this.hue || 0;
      this.wipeQuad.render(renderer);
    } finally {
      set(false);
      sm.autoUpdate = auto;
      renderer.autoClear = ac;
      this.needle.visible = false;
      world.events.showColumn(false);
    }
  }

  // 最初の実演（つまんで、角に合わせて、離す）
  setDemo(G, F) {
    if (G) this.vis = { G, F, mode: 'demo', w: 0, hover: 0.004 };
    else if (this.vis?.mode === 'demo') this.vis = null;
  }

  // 実演に使う折り：お手本の線で、画面の手前（下）の角を、向こうの角へ
  demoPair() {
    const poly = this.game.poly;
    const best = bestFold(poly, true);
    if (!best) return null;
    const line = best.line;
    const far = Math.max(...poly.map(p => Math.abs(sideOf(line, p))));
    const cands = poly.filter(p => Math.abs(sideOf(line, p)) > far * 0.85);
    let pick = null, score = -Infinity;
    for (const p of cands) {
      const [sx, sy] = this.project(p[0], 0, p[1]);
      const sc = sy + sx * 0.35;
      if (sc > score) { score = sc; pick = p; }
    }
    if (!pick) return null;
    const c = centroid(poly);
    const G = [pick[0] + (c[0] - pick[0]) * 0.015, pick[1] + (c[1] - pick[1]) * 0.015];
    const lineG = sideOf(line, G) > 0 ? line : { m: line.m, u: [-line.u[0], -line.u[1]] };
    return { G, F: reflectPoint(lineG, G) };
  }

  // カメラだけを今の状態に合わせる（描かない）。紙をそろえ直した直後に、指の位置を読み直すため
  syncCamera() { this.update(0, false); }

  // ------------------------------------------------------------ 毎フレーム
  resize() {
    const r = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    const changed = w !== this.cssW || h !== this.cssH;
    this.cssW = w; this.cssH = h;
    this.fx.setSize(w, h);
    if (changed) this._alignTheta(true);
  }

  update(dt, draw = true) {
    if (!this.capturing) this.resize();
    const g = this.game;
    // 紙をくるっと回す
    if (this.thetaT < 1) { this.thetaT = Math.min(1, this.thetaT + dt / 0.55); this.theta = lerp(this.thetaFrom, this.thetaTo, ease(this.thetaT)); }
    this.stack.group.rotation.y = this.theta;
    // 塔が伸びる（グン）
    if (this.riseT < 1) {
      this.riseT = Math.min(1, this.riseT + dt / this.riseDur);
      const t = this.riseDur > 2 ? diveEase(this.riseT) : ease(this.riseT);
      this.Tdisp = Math.exp(lerp(Math.log(this.riseFrom), Math.log(this.riseTo), t));
      this._updateTVis();
    }
    // 折りの見た目
    const st = this.stack;
    let fold = null, A = g.poly, B = null;
    if (g.phase === 'drag' && g.drag) {
      const d = g.drag;
      this.vis = { G: d.G, F: d.F, mode: 'drag', w: 0, hover: 0.004, open: d.open ?? 1 };
    }
    const v = this.vis;
    if (v && v.G) {
      if (v.mode === 'press') { v.t += dt; }
      if (v.mode === 'bounce') {
        v.t += dt;
        const k = ease(v.t / 0.22);
        v.F = [lerp(v.F0[0], v.G[0], k), lerp(v.F0[1], v.G[1], k)];
        v.open = (v.open0 ?? 1) * (1 - k);
        if (v.t >= 0.22) this.vis = null;
      }
      if (this.vis) {
        const dx = v.G[0] - v.F[0], dz = v.G[1] - v.F[1];
        const len = Math.hypot(dx, dz);
        if (len > 1e-4) {
          const half = len / 2;
          const u = [dx / len, dz / len];
          let w = clamp(half * 0.5, 0.004, 0.32), hover = 0.004;
          if (v.mode === 'press') { const k = ease(v.t / PRESS_TIME); w = lerp(v.w0 || w, 0.004, k); hover = lerp(0.004, 0.0012, k); }
          if (g.phase === 'look' && v.mode === 'press' && v.t > PRESS_TIME) { w = 0.004; hover = 0.0012; }
          v.w = w; v.hover = hover;
          const line = { m: [(v.G[0] + v.F[0]) / 2, (v.G[1] + v.F[1]) / 2], u };
          // 指を触った所まで戻しているときは、めくれを平らに戻す（open 0＝平ら）
          const open = v.mode === 'press' ? 1 : (v.open ?? 1);
          fold = { line, w, hover, phi: Math.PI * open, open };
          const s = this._split(line);
          A = s.A; B = s.B;
        }
      }
    }
    if (fold && g.phase !== 'idle') this.sinkT = Math.min(1, this.sinkT + dt / 0.22);
    else if (!fold) this.sinkT = 0;
    st.fold = fold;
    {
      const fu = st.faceMat.userData.uniforms;
      fu.uFlipK.value = fold ? fold.open : 1;
      fu.uEdgePx.value = 2 * this.fx.renderer.getPixelRatio();
    }
    st.deform();
    st.setStaticPolyA(fold ? A : null);
    st.updateColumns(fold ? A : g.poly, fold ? B : null, this.sinkT * (fold ? fold.open : 1));
    this._updateSkirt(fold ? A : g.poly);
    st.updatePieces(dt);
    this.cranes.update(dt, this.theta);

    // カメラ：紙が画面に収まる距離。紙の中心は画面の少し上
    const fov = this.fovOverride || (this.cssW < this.cssH ? 40 : 34);
    const aspect = this.cssW / this.cssH;
    const pitch = this.pitch;
    const P = g.poly.map(([x, z]) => this.localToWorld(x, 0, z));
    let hw = 0, hd = 0;
    for (const p of P) { hw = Math.max(hw, Math.abs(p.x)); hd = Math.max(hd, Math.abs(p.z)); }
    const tv = Math.tan(fov * DEG / 2), th = tv * aspect;
    const fitW = this.cssW < 420 ? 0.74 : 0.66, fitH = this.cssW < this.cssH ? 0.5 : 0.62;
    const Dfit = (Math.max(hw / (th * fitW), hd * Math.sin(pitch) / (tv * fitH)) + hd * Math.cos(pitch) * 0.5) * (this.zoomMul || 1);
    const tgt = new THREE.Vector3(0, 0, -hd * 0.08);
    if (this.D == null) { this.D = Dfit; this.target.copy(tgt); }
    if (this.zoomT < 1) {
      this.zoomT = Math.min(1, this.zoomT + dt / 0.8);
      const k = ease(this.zoomT);
      this.D = Math.exp(lerp(Math.log(this.zoomFrom.D), Math.log(Dfit), k));
      this.target.lerpVectors(this.zoomFrom.target, tgt, k);
    } else {
      this.D = lerp(this.D, Dfit, 1 - Math.exp(-dt * 6));
      this.target.lerp(tgt, 1 - Math.exp(-dt * 6));
    }
    // 見晴らしの度合い lk（0＝狙う向き、1＝起きて地平線）
    let lk = 0;
    if (this.lift) {
      const L = this.lift;
      L.t += dt;
      if (L.t >= LIFT_IN + LIFT_HOLD + LIFT_OUT) this.lift = null;
      else lk = L.t < LIFT_IN ? ease(L.t / LIFT_IN) : L.t < LIFT_IN + LIFT_HOLD ? 1 : 1 - ease((L.t - LIFT_IN - LIFT_HOLD) / LIFT_OUT);
    }
    if (this.liftKOverride != null) lk = this.liftKOverride;
    this.liftK = lk;
    const LV = this.liftView || LIFT_VIEW;
    // 見晴らしの向き：地上〜空では地平線、宇宙では真下の地球が入るように、高くなるほど下を向く
    const fl = Math.log2(Math.max(this.Tdisp, BASE_T) / BASE_T);
    const liftPitch = fl <= 30 ? LV.pitch : fl >= 40 ? pitch / DEG : lerp(LV.pitch, Math.max(LV.pitch, pitch / DEG - 8), smooth01((fl - 30) / 8));
    const pitchCam = lerp(pitch, liftPitch * DEG, lk);
    const fovCam = lerp(fov, LV.fov, lk);
    const cam = this.fgCamera;
    cam.fov = fovCam; cam.aspect = aspect;
    // 着地の手ごたえ：一瞬グッと寄って戻る＋ずれた時は揺れる
    let punch = 0;
    const shake = new THREE.Vector3();
    if (this.thud) {
      const th = this.thud;
      th.t += dt;
      const e = th.t < 0.035 ? th.t / 0.035 : Math.exp(-(th.t - 0.035) * th.decay);
      punch = th.k * e;
      if (th.shake > 0) {
        const s = this.D * 0.012 * th.shake * Math.exp(-th.t * 9);
        shake.set(Math.sin(th.t * 71) * s, Math.sin(th.t * 53 + 1.3) * s * 0.6, 0);
      }
      if (th.t > 0.8) this.thud = null;
    }
    const aim = this.target.clone().add(shake);
    aim.y += this.D * LV.up * lk;
    const off = new THREE.Vector3(0, Math.sin(pitchCam), Math.cos(pitchCam)).multiplyScalar(this.D * (1 - punch) * lerp(1, LV.dist, lk));
    cam.position.copy(aim).add(off);
    cam.up.set(0, 1, 0);
    let viewDist = this.D;
    // 節目の引き：見る所とカメラを、紙の上から「本物の m で決めた絵」へ、距離は対数でなめらかに
    let k = 0;
    if (this.shot) {
      const sh = this.shot;
      sh.t += dt;
      const end = SHOT_IN + SHOT_HOLD + SHOT_OUT;
      if (sh.t >= end) { this.shot = null; }
      else {
        k = sh.t < SHOT_IN ? ease(sh.t / SHOT_IN) : sh.t < SHOT_IN + SHOT_HOLD ? 1 : 1 - ease((sh.t - SHOT_IN - SHOT_HOLD) / SHOT_OUT);
        k = k * k * (3 - 2 * k);
        const toFg = a => new THREE.Vector3((a[0] - this.paperX) / this.mpu, (a[1] - this.Tdisp) / this.mpu, (a[2] - this.paperZ) / this.mpu);
        const sCam = toFg(sh.cam), sLook = toFg(sh.look);
        const sDist = sCam.distanceTo(sLook);
        const dist = Math.exp(lerp(Math.log(this.D), Math.log(sDist), k));
        const w = clamp((dist - this.D) / Math.max(1e-9, sDist - this.D), 0, 1);
        const look = this.target.clone().lerp(sLook, w);
        const dirN = off.clone().normalize(), dirS = sCam.clone().sub(sLook).normalize();
        const dir = dirN.lerp(dirS, k).normalize();
        cam.position.copy(look).addScaledVector(dir, dist);
        cam.lookAt(look);
        viewDist = dist;
      }
    }
    if (!this.shot || k === 0) cam.lookAt(aim);
    this.shotK = k;
    cam.near = Math.max(0.005, viewDist * 0.02);
    cam.far = Math.max(60, Math.min(1e13, st.colLen * 1.3 + viewDist * 10));
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    // ぴたり！の輪
    if (this.ringT >= 0) {
      this.ringT += dt;
      this.rings.forEach((r, i) => {
        const t = this.ringT - i * 0.07, dur = 0.34;
        r.visible = t > 0 && t < dur;
        if (!r.visible) return;
        const u = t / dur, sc = 0.03 + (0.2 + i * 0.08) * (1 - Math.pow(1 - u, 3));
        r.position.copy(this.ringAt);
        r.scale.setScalar(sc);
        r.material.opacity = (1 - u) * (i ? 0.55 : 0.9);
      });
      if (this.ringT > 0.5) { this.ringT = -1; for (const r of this.rings) r.visible = false; }
    }
    // 引いたときの細い塔（奥の景色の中に、本物の m で立てる。屋根や壁にちゃんと隠れる）
    if (k > 0.02) {
      const halfW = Math.sqrt(area(g.poly)) * 0.5 * this.mpu;
      const camM = new THREE.Vector3(this.paperX, this.Tdisp, this.paperZ).addScaledVector(cam.position, this.mpu);
      const yTop = this.Tdisp, yBot = 0;
      const yc = clamp(camM.y, yBot, yTop);
      const dM = Math.max(1e-6, Math.hypot(camM.x - this.paperX, camM.z - this.paperZ, camM.y - yc));
      const pxM = dM * 2 * Math.tan(fovCam * DEG / 2) / Math.max(1, this.cssH);
      const rN = Math.max(halfW * 0.9, pxM * 2.2);
      this.needle.visible = rN > halfW * 0.95;
      this.needle.scale.set(rN, Math.max(1e-4, yTop - yBot), rN);
      this.needle.position.set(this.paperX, yTop, this.paperZ);
    } else this.needle.visible = false;
    this.stack.group.visible = k < 0.35;
    // 手前の光（影の箱は紙のまわり）
    this.sun.target.position.set(0, 0, 0);
    this.sun.position.copy(FG_SUN_DIR).multiplyScalar(5);
    // 奥のカメラ：同じ向き、位置は紙の単位 × mpu
    const camPos = new THREE.Vector3(this.paperX, this.Tdisp, this.paperZ).addScaledVector(cam.position, this.mpu);
    // 奥のぼかし（近くの紙にピントがあると、遠くの地面はぼける）
    const paperDist = this.D * this.mpu;
    const groundDist = Math.max(paperDist, (camPos.y - (camPos.y > CEIL ? FLOOR : 0)) / Math.sin(pitch));
    const ratio = paperDist / groundDist;
    this.blurPx = 1.6 * Math.pow(clamp(1 - ratio, 0, 1), 1.4) * (this.cssW / 390) * (1 - Math.max(this.shotK, lk));
    // 束の本物の形（机への影）
    const real = g.poly.map(([x, z]) => [x * this.mpu, z * this.mpu]);
    this.world.setProxy(real, this.Tdisp, this.paperX, this.paperZ, this.theta);
    this.world.update({
      dt, camPos, camQuat: cam.quaternion, fov: fovCam, aspect, T: this.Tdisp, folds: Math.log2(Math.max(this.Tdisp, BASE_T) / BASE_T),
      paperX: this.paperX, paperZ: this.paperZ, thicknessAt: thicknessMeters, placeKey: this.placeKey, lap: this.lap,
    });
    // 環境の明るさを手前にも合わせる
    this.hemi.intensity = this.world.hemi.intensity * 0.8;
    // ワイプ（大きい画面のカメラは動かさない）
    if (this.wipeFrame && this.wipe && !this._wipeHpx) {
      const fw = this.wipeFrame.offsetWidth, fh = this.wipeFrame.offsetHeight;   // 拡大縮小の途中でも、元の大きさで測る
      if (fw > 0 && fh > 0) { this._wipeAspect = fw / fh; this._wipeHpx = fh; }
    }
    this._updateWipe(dt, pitch, fovCam);
    this.flash = Math.max(0, this.flash - dt * 1.6);
    if (draw) {
      this.fx.render(dt);
      this._sampleHud();
    }
  }

  // 上の数字の後ろの明るさを、描いた絵から直接測る（暗ければ白い文字にする）。
  // 12フレームに1回だけ。8点を1回の readPixels（点を囲む最小の箱）でまとめて読む
  // （readPixels は GPU を待たせるので、呼ぶ回数を減らすほど速い）
  _sampleHud() {
    this._hudN = ((this._hudN || 0) + 1) % 12;
    if (this._hudN !== 0 || this.capturing) return;
    const gl = this.fx.renderer.getContext();
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    if (!W || !H) return;
    let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
    for (const [x, y] of HUD_SPOTS) {
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const px = Math.round(x0 * (W - 1)), py = Math.round((1 - y1) * (H - 1));
    const pw = Math.max(1, Math.round(x1 * (W - 1)) - px + 1);
    const ph = Math.max(1, Math.round((1 - y0) * (H - 1)) - py + 1);
    const need = pw * ph * 4;
    const buf = (this._hudBuf && this._hudBuf.length === need) ? this._hudBuf : (this._hudBuf = new Uint8Array(need));
    gl.readPixels(px, py, pw, ph, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let sum = 0, n = 0;
    for (const [x, y] of HUD_SPOTS) {
      const ix = Math.round(x * (W - 1)) - px, iy = Math.round((1 - y) * (H - 1)) - py;
      const o = (iy * pw + ix) * 4;
      if (o < 0 || o + 3 >= need) continue;
      sum += (0.2126 * buf[o] + 0.7152 * buf[o + 1] + 0.0722 * buf[o + 2]) / 255; n++;
    }
    if (!n) return;
    const L = sum / n;
    // 少し粘らせて、境目でちらちら切り替わらないように
    this.hudDark = this.hudDark ? L < 0.56 : L < 0.46;
    this.hudLum = L;
  }

  _split(line) {
    const P = this.game.poly;
    const k = line.u[0] * line.m[0] + line.u[1] * line.m[1];
    const half = (sign) => {
      const out = [];
      for (let i = 0; i < P.length; i++) {
        const p = P[i], q = P[(i + 1) % P.length];
        const fp = sign * (k - (line.u[0] * p[0] + line.u[1] * p[1]));
        const fq = sign * (k - (line.u[0] * q[0] + line.u[1] * q[1]));
        if (fp >= 0) out.push(p);
        if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
      }
      return out.length >= 3 ? out : null;
    };
    return { A: half(1), B: half(-1) };
  }

  // 結果の写真：横長の画面だったときと同じ構図で1枚（カメラの比率も合わせる）
  snapshot(w, h) {
    const keep = { cssW: this.cssW, cssH: this.cssH, D: this.D, target: this.target.clone(), zoomT: this.zoomT, shot: this.shot };
    try {
      return this.fx.capture(w, h, () => {
        this.capturing = true;
        this.cssW = w / 2; this.cssH = h / 2;
        this.D = null; this.zoomT = 1; this.shot = null; this.wipeSt = null;
        this.update(0, false);
      });
    } finally {
      this.capturing = false;
      Object.assign(this, { cssW: keep.cssW, cssH: keep.cssH, D: keep.D, zoomT: keep.zoomT, shot: keep.shot });
      this.target.copy(keep.target);
      this.update(0, false);
    }
  }
}
