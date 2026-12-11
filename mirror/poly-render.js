// Poly の写実の描画（2026-11-26 依頼者の決定：画面の部品は超ミニマル、中の物は写実＋ポストプロセスで臨場感）
// three.js（0.160）の上で、次をまとめて用意する。
//   - 映り込み：RoomEnvironment（スタジオの箱）を環境光と反射に使う。金属・つや・ガラスが本物らしくなる
//   - 影：やわらかい影（PCF＋radius）
//   - ポストプロセス：AO（物と物の間の暗がり）・ブルーム（強い光のにじみ）・被写界深度（奥のボケ）・仕上げ
//   - 仕上げ：明るい所だけを丸める階調（Ivory の地はそのまま残る）・周辺減光・フィルムの粒子・sRGB への変換
// 重さは3段（low / mid / high）。PC は high、スマホは mid（遅い機種は low）。遅いと自動で1段ずつ下げる。
// 自動撮影（Actions の起動画面、navigator.webdriver）は low（重いと撮影が時間切れになる。2026-11-25 カクシモノ）。
// ?fx=low|mid|high で段を決めて試せる。
//
// 使い方：
//   const fx = new PolyRenderer(container, { background: 0xF8F3EA });
//   fx.attach(scene, camera);        // scene.environment も入る
//   毎フレーム：fx.setSize(w, h)（変わった時だけ中で作り直す）→ fx.render(dt)
//   被写界深度：fx.setFocus(距離)（カメラから見たい物までの距離。null で切る）
//   写真：fx.capture(960, 840, () => { カメラをその比率に置く }) → canvas
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const TIERS = ['potato', 'low', 'mid', 'high'];
const PIXEL = { potato: 0.5, low: 1, mid: 1.5, high: 2 };
const SAMPLES = { potato: 0, low: 0, mid: 2, high: 4 };

export function pickTier() {
  try {
    const q = new URLSearchParams(location.search).get('fx');
    if (TIERS.includes(q)) return q;
  } catch {}
  if (navigator.webdriver) return 'low';
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  if (!coarse) return cores >= 8 ? 'high' : 'mid';
  return cores <= 4 || mem <= 3 ? 'low' : 'mid';
}

// 仕上げ：明るさ → 明るい所だけ丸める → sRGB → 周辺減光 → 粒子（色の誤差を残さないため、最後に sRGB へ自分で変換する）
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    exposure: { value: 1 },
    knee: { value: 0.94 },
    vignette: { value: 0.16 },
    grain: { value: 0.028 },
    aberration: { value: 0 },
    time: { value: 0 },
  },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float exposure, knee, vignette, grain, aberration, time;
    varying vec2 vUv;
    vec3 shoulder(vec3 c){
      float peak = max(c.r, max(c.g, c.b));
      if (peak <= knee) return c;
      float d = 1.0 - knee;
      float np = 1.0 - d * d / (peak + d - knee);
      c *= np / peak;
      float g = 1.0 - 1.0 / (0.15 * (peak - np) + 1.0);
      return mix(c, vec3(np), g);
    }
    vec3 toSRGB(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5;
      float r = length(c) * 1.4142;
      vec3 col;
      if (aberration > 0.0) {
        vec2 off = c * aberration * r * r;
        col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      } else col = texture2D(tDiffuse, vUv).rgb;
      col = toSRGB(shoulder(col * exposure));
      col *= 1.0 - vignette * smoothstep(0.45, 1.05, r);
      col += (hash(gl_FragCoord.xy + fract(time) * vec2(97.0, 57.0)) - 0.5) * grain;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

// ?res=0.5 でレンダリング解像度を下げる（重い端末用。CSS 側で引き伸ばすので見た目の大きさは変わらない）
function pickRes() {
  try {
    const v = parseFloat(new URLSearchParams(location.search).get('res'));
    if (v > 0.2 && v <= 1) return v;
  } catch {}
  return 1;
}

export class PolyRenderer {
  constructor(container, {
    background = 0xF8F3EA, exposure = 1, knee = 0.94, vignette = 0.16, grain = 0.028, aberration = 0,
    bloom = 0.16, bloomThreshold = 1.0, ao = true, aoRadius = 0.12, dof = true, aperture = 0.006, maxblur = 0.006,
    shadows = true, tier = pickTier(), preserveDrawingBuffer = true, adapt = true, onTier = null,
    midBloom = true, adaptMs = 24, resScale = pickRes(),
  } = {}) {
    // midBloom：mid でもブルームを使うか。adaptMs：90フレームの平均がこれより遅いと1段下げる
    this.opts = { exposure, knee, vignette, grain, aberration, bloom, bloomThreshold, ao, aoRadius, dof, aperture, maxblur, adapt, midBloom, adaptMs, resScale };
    this.tier = TIERS.includes(tier) ? tier : 'mid';
    this.onTier = onTier;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, preserveDrawingBuffer, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = shadows && this.tier !== 'potato';
    r.shadowMap.type = THREE.PCFShadowMap;
    r.setClearColor(background, 1);
    const canvas = this.canvas = r.domElement;
    Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%' });
    container.appendChild(canvas);
    const pmrem = new THREE.PMREMGenerator(r);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(r), 0.04).texture;
    pmrem.dispose();
    this.size = [0, 0];
    this.focus = null;
    this.frames = [];
    this.lastFrame = 0;
    this.settle = 0;
  }

  get shadowMapSize() { return this.tier === 'high' ? 2048 : this.tier === 'potato' ? 512 : 1024; }

  attach(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    scene.environment = this.envTexture;
    if (this.size[0]) this.build();
  }

  build() {
    this.disposeComposer();
    const [w, h] = this.size, r = this.renderer, tier = this.tier, o = this.opts;
    const pr = Math.min(window.devicePixelRatio || 1, PIXEL[tier]) * (o.resScale || 1);
    r.setPixelRatio(pr);
    r.setSize(w, h, false);
    const rt = new THREE.WebGLRenderTarget(Math.round(w * pr), Math.round(h * pr), { type: THREE.HalfFloatType, samples: SAMPLES[tier] });
    const composer = this.composer = new EffectComposer(r, rt);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    composer.addPass(new RenderPass(this.scene, this.camera));
    this.gtao = this.bloomPass = this.bokeh = null;
    if (tier === 'high' && o.ao) {
      const gtao = this.gtao = new GTAOPass(this.scene, this.camera, w, h);
      gtao.updateGtaoMaterial({ radius: o.aoRadius, distanceExponent: 1, thickness: 1, scale: 1, samples: 16, distanceFallOff: 1 });
      gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, rings: 2, samples: 16 });
      composer.addPass(gtao);
    }
    if ((tier === 'high' || (tier === 'mid' && o.midBloom)) && o.bloom > 0) {
      composer.addPass(this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), o.bloom, 0.45, o.bloomThreshold));
    }
    if (tier === 'high' && o.dof) {
      this.bokeh = new BokehPass(this.scene, this.camera, { focus: this.focus ?? 1, aperture: o.aperture, maxblur: o.maxblur });
      this.bokeh.enabled = this.focus != null;
      composer.addPass(this.bokeh);
    }
    const grade = this.grade = new ShaderPass(GradeShader);
    for (const k of ['exposure', 'knee', 'vignette', 'grain', 'aberration']) grade.uniforms[k].value = o[k];
    composer.addPass(grade);
    for (const light of this.scene.children) if (light.isDirectionalLight && light.castShadow) {
      const s = this.shadowMapSize;
      if (light.shadow.mapSize.x !== s) { light.shadow.mapSize.set(s, s); light.shadow.map?.dispose(); light.shadow.map = null; }
    }
    // 作り直した直後は、準備（シェーダー・画像の読みこみ）で遅いコマが出るので、重さの判定に数えない
    this.frames.length = 0;
    this.settle = Math.max(this.settle, 60);
  }

  disposeComposer() {
    if (!this.composer) return;
    for (const p of this.composer.passes) p.dispose?.();
    this.composer.renderTarget1.dispose();
    this.composer.renderTarget2.dispose();
    this.composer = null;
  }

  setSize(w, h) {
    if (!w || !h || (w === this.size[0] && h === this.size[1] && this.composer)) return false;
    this.size = [w, h];
    if (this.scene) this.build();
    return true;
  }

  // 被写界深度の焦点（カメラからの距離）。null で切る（結果の写真など、全体をはっきり見せるとき）
  setFocus(distance) {
    this.focus = distance;
    if (!this.bokeh) return;
    this.bokeh.enabled = distance != null;
    if (distance != null) this.bokeh.uniforms.focus.value = distance;
  }

  setTier(tier) {
    if (!TIERS.includes(tier) || tier === this.tier) return;
    this.tier = tier;
    if (this.size[0] && this.scene) this.build();
    this.onTier?.(tier);
  }

  adaptFrame() {
    // 一番下（potato）まで来たら、もう下げない
    if (!this.opts.adapt || this.tier === TIERS[0]) return;
    const now = performance.now(), dt = now - this.lastFrame;
    this.lastFrame = now;
    // 250ms を超える帧は「タブが裏に回った」として捨てていたが、重い端末では
    // 1フレームが 300〜400ms になるので、その重さが永久に検出されず降格しなかった。
    // 捨てるのは本当に裏に回ったとき（1秒超）だけにする。
    // 裏に回ったときだけ捨てる。1秒を超える単発の重い帧は「記録しないだけ」にする
    // （捨てると、重い端末では毎回その1帧でサンプルが消え、いつまでも降格しなかった）
    if (document.hidden) { this.frames.length = 0; return; }
    if (dt > 1000 || dt <= 0) return;
    if (this.settle > 0) { this.settle--; return; }
    this.frames.push(dt);
    // 90帧も待つと重い端末では30秒かかる。20帧（重い端末で6〜8秒）で判断する
    if (this.frames.length < 20) return;
    const avg = this.frames.reduce((a, b) => a + b, 0) / this.frames.length;
    this.frames.length = 0;
    if (avg > this.opts.adaptMs) { this.setTier(TIERS[TIERS.indexOf(this.tier) - 1]); this.settle = 20; }
  }

  render(dt = 1 / 60) {
    if (!this.composer) return;
    this.adaptFrame();
    this.grade.uniforms.time.value = (this.grade.uniforms.time.value + dt) % 1000;
    this.composer.render(dt);
  }

  // 決まった大きさで1枚描いて canvas にして返す（結果の写真・共有画像）。prepare() でカメラを置く
  capture(width, height, prepare) {
    const [w, h] = this.size, prevFocus = this.focus;
    this.size = [width, height];
    this.photo = true;   // 写真の1枚だけ、ふちを丁寧に（build で見る）
    this.build();
    this.composer.setPixelRatio(1); this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false); this.composer.setSize(width, height);
    this.setFocus(null);
    prepare?.(width, height);
    this.composer.render(0);
    const out = document.createElement('canvas');
    out.width = width; out.height = height;
    out.getContext('2d').drawImage(this.canvas, 0, 0, width, height);
    this.photo = false;
    this.size = [w, h];
    this.build();
    this.setFocus(prevFocus);
    return out;
  }
}

// 手で作る質感の画像（外から画像を読まない）。紙・木・ヘアラインの金属など、主役のまわりの「本物らしさ」に使う
export function noiseCanvas(size, paint) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  paint(c.getContext('2d'), size);
  return c;
}
export function canvasTexture(canvas, { repeat = 1, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}
const cssColor = c => (typeof c === 'number' ? '#' + c.toString(16).padStart(6, '0') : String(c));
// 紙・漆喰のような細かい凹凸（明るさの揺れ）。base は '#rrggbb' か 0xrrggbb
export function paperTexture(base = '#F8F3EA', size = 512, amount = 10) {
  return noiseCanvas(size, (ctx, s) => {
    ctx.fillStyle = cssColor(base); ctx.fillRect(0, 0, s, s);
    const img = ctx.getImageData(0, 0, s, s), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * amount;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    ctx.putImageData(img, 0, 0);
    ctx.globalAlpha = 0.05; ctx.strokeStyle = '#000';
    for (let i = 0; i < 260; i++) { ctx.lineWidth = Math.random() * 0.8; ctx.beginPath(); const x = Math.random() * s, y = Math.random() * s, a = Math.random() * Math.PI; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 14, y + Math.sin(a) * 14); ctx.stroke(); }
  });
}
// ヘアライン（一方向に細かい筋）の粗さの画像。金属の roughnessMap に使う（白いほどざらざら）
export function brushedRoughness(size = 512, base = 0.42, spread = 0.18) {
  return noiseCanvas(size, (ctx, s) => {
    const img = ctx.createImageData(s, s), d = img.data;
    const row = new Float32Array(s);
    for (let y = 0; y < s; y++) row[y] = base + (Math.random() - 0.5) * spread;
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const v = Math.max(0, Math.min(1, row[y] + (Math.random() - 0.5) * spread * 0.35)) * 255, i = (y * s + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });
}
