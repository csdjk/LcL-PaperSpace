// 祈り紙 — 町とビル街の作り（窓の大きさは建物の大きさで伸びない・道のある区画・地面に焼いた影）
// 単位は m。机の面が y = 0、地面は FLOOR。
import * as THREE from 'three';
import * as T from './tex.js?v=53b82a24969bc81c';

// 箱の壁に、本物の寸法で窓を貼る材質（箱をどれだけ伸ばしても、窓は 1 階ぶんの大きさのまま）。
//   map の1枚＝ bays 列 × floors 階。屋根（上を向いた面）は roof 色の板＋設備の箱の模様。
//   瓦の屋根（tiles: true）は、高さ方向の段で瓦の筋を描く。
export function facadeMaterial({ map = null, bayW = 3.2, floorH = 3.6, bays = 8, floors = 16, roof = 0x8E8F8C, tiles = false, roughness = 0.85, metalness = 0, envMapIntensity = 0.4 } = {}) {
  const mat = new THREE.MeshStandardMaterial({ map, roughness, metalness, envMapIntensity, side: tiles ? THREE.DoubleSide : THREE.FrontSide });
  const u = { uTile: { value: new THREE.Vector2(bayW * bays, floorH * floors) }, uRoof: { value: new THREE.Color(roof) }, uTiles: { value: tiles ? 1 : 0 } };
  mat.userData.uniforms = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nvarying vec3 vWN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 wp = vec4(transformed, 1.0);
          vec3 wn = objectNormal;
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
            wn = mat3(instanceMatrix) * wn;
          #endif
          vWP = (modelMatrix * wp).xyz;
          vWN = normalize(mat3(modelMatrix) * wn);
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWP;
        varying vec3 vWN;
        uniform vec2 uTile;
        uniform vec3 uRoof;
        uniform float uTiles;
        float fhash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <map_fragment>', `
        {
          vec3 an = abs(vWN);
          if (uTiles > 0.5) {
            // 瓦：高さ 0.22m ごとの段（段の下に影）＋横 0.3m ごとのすじ
            float row = vWP.y / 0.22;
            float f = fract(row);
            float along = (an.x > an.z ? vWP.z : vWP.x) / 0.3 + floor(row) * 0.5;
            float k = mix(0.72, 1.0, smoothstep(0.0, 0.25, f)) * mix(0.9, 1.0, smoothstep(0.0, 0.08, fract(along)));
            k *= 0.92 + 0.08 * fhash(floor(vec2(along, row)));
            diffuseColor.rgb *= k;
          } else if (an.y > 0.6) {
            // 屋上：コンクリートのむら＋設備の箱の影
            vec2 q = vWP.xz;
            float n = fhash(floor(q / 2.0));
            float box = step(0.82, fhash(floor(q / 6.0) + 7.0)) * step(0.25, fract(q.x / 6.0)) * step(0.25, fract(q.y / 6.0));
            diffuseColor.rgb = uRoof * (0.9 + 0.1 * n) * (1.0 - 0.25 * box);
          } else {
            #ifdef USE_MAP
              float s = an.x > an.z ? vWP.z * sign(vWN.x) : -vWP.x * sign(vWN.z);
              vec2 fuv = vec2(s / uTile.x, (vWP.y + 0.74) / uTile.y);
              diffuseColor *= texture2D(map, fuv);
            #endif
          }
        }`);
  };
  mat.customProgramCacheKey = () => `facade-v1-${tiles ? 't' : 'f'}-${map ? 'm' : 'n'}`;
  return mat;
}

// 家の壁（白っぽい壁に、窓・雨戸・玄関）。1枚＝ 4 列 × 2 階（1列 3.0m、1階 2.8m）
export function houseWallTex(seed = 4) {
  const W = 512, H = 256, c = T.canvas(W, H), ctx = c.getContext('2d'), r = T.seeded(seed);
  ctx.fillStyle = '#F4F1EA'; ctx.fillRect(0, 0, W, H);
  // 壁のむら（サイディングの横すじ）
  for (let y = 0; y < H; y += 6) { ctx.fillStyle = `rgba(0,0,0,${0.025 + r() * 0.02})`; ctx.fillRect(0, y, W, 1); }
  const bw = W / 4, fh = H / 2;
  for (let f = 0; f < 2; f++) for (let b = 0; b < 4; b++) {
    const x = b * bw, y = H - (f + 1) * fh;   // f=0 が1階（下）
    const door = f === 0 && b === 1;
    if (door) {
      ctx.fillStyle = '#6B5546'; ctx.fillRect(x + bw * 0.34, y + fh * 0.18, bw * 0.32, fh * 0.82);
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x + bw * 0.36, y + fh * 0.22, bw * 0.06, fh * 0.5);
      continue;
    }
    if (r() < 0.18) continue;   // 窓のない所
    const ww = bw * (0.42 + r() * 0.2), wh = fh * (f === 0 ? 0.5 : 0.42);
    const wx = x + (bw - ww) / 2, wy = y + fh * 0.22;
    ctx.fillStyle = '#E6E2DA'; ctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 10);     // 窓わく
    const sky = 70 + r() * 40;
    ctx.fillStyle = `rgb(${sky * 0.7 | 0},${sky * 0.85 | 0},${sky | 0})`; ctx.fillRect(wx, wy, ww, wh);   // ガラス（暗い）
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(wx + ww * 0.08, wy, ww * 0.18, wh);           // うつりこみ
    if (r() < 0.5) { ctx.fillStyle = `rgba(${200 + r() * 40 | 0},${190 + r() * 30 | 0},${170 + r() * 30 | 0},0.85)`; ctx.fillRect(wx, wy, ww * (0.3 + r() * 0.3), wh); }  // カーテン
    ctx.fillStyle = '#CFCAC0'; ctx.fillRect(wx + ww / 2 - 1, wy, 2, wh);           // 引き違いの桟
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(wx - 4, wy + wh + 6, ww + 8, 3);  // 窓の下の影
  }
  // 1階と2階の間の帯
  ctx.fillStyle = 'rgba(0,0,0,0.06)'; ctx.fillRect(0, fh - 3, W, 4);
  // 足元（基礎）
  ctx.fillStyle = '#A9A49A'; ctx.fillRect(0, H - 10, W, 10);
  return c;
}

// ビルの壁（本物の寸法に合わせる。1枚＝ 8 列 × 16 階）
export function towerFacadeTex(tone = 'glass', seed = 2) {
  const W = 512, H = 1024, c = T.canvas(W, H), ctx = c.getContext('2d'), r = T.seeded(seed);
  const base = tone === 'glass' ? [70, 88, 104] : tone === 'stone' ? [184, 176, 164] : tone === 'brick' ? [150, 104, 84] : [226, 224, 218];
  ctx.fillStyle = `rgb(${base})`; ctx.fillRect(0, 0, W, H);
  const cols = 8, rows = 16, gw = W / cols, gh = H / rows;
  for (let y = 0; y < rows; y++) {
    // 階の帯（床の厚み）
    ctx.fillStyle = tone === 'glass' ? 'rgba(30,36,44,0.55)' : 'rgba(0,0,0,0.10)';
    ctx.fillRect(0, y * gh, W, tone === 'glass' ? 5 : 7);
    for (let x = 0; x < cols; x++) {
      const lit = r();
      if (tone === 'glass') {
        const v = 96 + lit * 70;
        ctx.fillStyle = `rgb(${v * 0.78 | 0},${v * 0.92 | 0},${v | 0})`;
        ctx.fillRect(x * gw + 2, y * gh + 6, gw - 4, gh - 8);
        ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(x * gw + 2, y * gh + 6, (gw - 4) * 0.3, gh - 8);
      } else {
        const v = 52 + lit * 46;
        ctx.fillStyle = `rgb(${v * 0.85 | 0},${v * 0.95 | 0},${v * 1.08 | 0})`;
        ctx.fillRect(x * gw + gw * 0.18, y * gh + gh * 0.22, gw * 0.64, gh * 0.56);
        ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(x * gw + gw * 0.18, y * gh + gh * 0.78, gw * 0.64, 3);
      }
    }
  }
  return c;
}

// ビル街：道のある区画に、敷地の大きさに合わせて建てる。中心ほど高い。
//   地面は、道・歩道・区画のコンクリート・公園に、建物の影（日の向きに伸びる）を焼き込む。
export function buildCityBlocks({ center = [300, -1900], x0 = -1750, x1 = 1750, z0 = -650, z1 = -3950, sunDir, floor = -0.74, seed = 91, exclude = [] } = {}) {
  const g = new THREE.Group();
  const rr = T.seeded(seed);
  const street = 16, blockW = 96, blockD = 72;
  const blds = [];
  const parks = [];
  for (let bx = x0; bx + blockW <= x1; bx += blockW + street) for (let bz = z0 - blockD; bz - 0 >= z1; bz -= blockD + street) {
    const cx = bx + blockW / 2, cz = bz + blockD / 2;
    const dc = Math.hypot(cx - center[0], cz - center[1]);
    if (rr() < 0.06) { parks.push([bx, bz, blockW, blockD]); continue; }
    const tall = Math.exp(-(dc * dc) / (2 * 650 * 650));
    // 区画を 1〜4 の敷地に分ける
    const split = tall > 0.6 && rr() < 0.5 ? 1 : rr() < 0.5 ? 2 : 4;
    const lots = split === 1 ? [[0, 0, 1, 1]] : split === 2 ? (rr() < 0.5 ? [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]] : [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]]) : [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]];
    for (const [lx, lz, lw, ld] of lots) {
      const W = blockW * lw, D = blockD * ld;
      const set = 3 + rr() * 4;
      const w = Math.max(10, W - set * 2), d = Math.max(10, D - set * 2);
      const x = bx + blockW * lx + W / 2, z = bz + blockD * lz + D / 2;
      if (exclude.some(([ex, ez, er]) => Math.hypot(x - ex, z - ez) < er)) continue;
      let h = 12 + rr() * 22;                                     // 外側：低いビル
      if (rr() < 0.35 + tall * 0.5) h = 28 + rr() * 50 + tall * (40 + rr() * 200);   // 中心ほど高い
      const type = h > 90 ? (rr() < 0.75 ? 0 : 2) : h > 40 ? ((rr() * 3) | 0) : (rr() < 0.6 ? 1 : 3);
      blds.push({ x, z, w, d, h, type });
    }
  }
  // 材質：0 ガラス／1 石／2 白／3 れんが
  const mats = [
    facadeMaterial({ map: T.tex(towerFacadeTex('glass', 20)), bayW: 3.0, floorH: 4.0, roof: 0x7E8287, roughness: 0.22, metalness: 0.5, envMapIntensity: 1.1 }),
    facadeMaterial({ map: T.tex(towerFacadeTex('stone', 21)), bayW: 3.4, floorH: 3.5, roof: 0x8B8C88 }),
    facadeMaterial({ map: T.tex(towerFacadeTex('white', 22)), bayW: 3.2, floorH: 3.6, roof: 0x9A9B97 }),
    facadeMaterial({ map: T.tex(towerFacadeTex('brick', 23)), bayW: 3.4, floorH: 3.2, roof: 0x7D7A74 }),
  ];
  const boxGeo = new THREE.BoxGeometry(1, 1, 1); boxGeo.translate(0, 0.5, 0);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
  for (let k = 0; k < 4; k++) {
    const list = blds.filter(b => b.type === k);
    if (!list.length) continue;
    const mesh = new THREE.InstancedMesh(boxGeo, mats[k], list.length);
    list.forEach((b, i) => {
      m4.compose(new THREE.Vector3(b.x, floor, b.z), q, new THREE.Vector3(b.w, b.h, b.d));
      mesh.setMatrixAt(i, m4);
      const t = 0.88 + rr() * 0.2;
      mesh.setColorAt(i, col.setRGB(t, t, t * (0.97 + rr() * 0.06)));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
  // 地面（道・歩道・区画・公園＋焼いた影）
  const S = 4096, span = Math.max(x1 - x0, z0 - z1) + 120;
  const gx = (x0 + x1) / 2, gz = (z0 + z1) / 2;
  const c = T.canvas(S), ctx = c.getContext('2d');
  const toPx = (x, z) => [(x - gx + span / 2) / span * S, (z - gz + span / 2) / span * S];
  const L = v => v / span * S;
  ctx.fillStyle = '#4D5054'; ctx.fillRect(0, 0, S, S);                         // 車道
  // 中央線（白い破線）
  ctx.strokeStyle = 'rgba(235,235,228,0.55)'; ctx.lineWidth = Math.max(1, L(0.3)); ctx.setLineDash([L(3), L(3)]);
  for (let bx = x0 + blockW; bx < x1; bx += blockW + street) { const [px] = toPx(bx + street / 2, 0); ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, S); ctx.stroke(); }
  for (let bz = z0 - blockD; bz > z1; bz -= blockD + street) { const [, pz] = toPx(0, bz - street / 2); ctx.beginPath(); ctx.moveTo(0, pz); ctx.lineTo(S, pz); ctx.stroke(); }
  ctx.setLineDash([]);
  const nz = T.seeded(seed + 1);
  for (let bx = x0; bx + blockW <= x1; bx += blockW + street) for (let bz = z0 - blockD; bz >= z1; bz -= blockD + street) {
    const [px, pz] = toPx(bx, bz);
    ctx.fillStyle = '#B4B1AA'; ctx.fillRect(px - L(3), pz - L(3), L(blockW + 6), L(blockD + 6));   // 歩道
    const v = 140 + nz() * 26;
    ctx.fillStyle = `rgb(${v | 0},${v - 2 | 0},${v - 8 | 0})`; ctx.fillRect(px, pz, L(blockW), L(blockD));   // 敷地
  }
  for (const [bx, bz, w, d] of parks) {
    const [px, pz] = toPx(bx, bz);
    ctx.fillStyle = '#6F8F58'; ctx.fillRect(px, pz, L(w), L(d));
    for (let i = 0; i < 40; i++) { ctx.fillStyle = `rgba(${50 + nz() * 30 | 0},${90 + nz() * 40 | 0},${45 + nz() * 20 | 0},0.9)`; ctx.beginPath(); ctx.arc(px + nz() * L(w), pz + nz() * L(d), L(2.5 + nz() * 3), 0, Math.PI * 2); ctx.fill(); }
  }
  // 建物の影（日と反対向きに、高さ×1.27 伸びる）
  const sd = sunDir || new THREE.Vector3(-0.36, 0.62, -0.70).normalize();
  const hx = -sd.x, hz = -sd.z, hl = Math.hypot(hx, hz), ux = hx / hl, uz = hz / hl;
  const slope = Math.hypot(sd.x, sd.z) / sd.y;    // 高さ1あたりの影の長さ
  ctx.fillStyle = 'rgba(20,24,32,0.32)';
  for (const b of blds) {
    const len = b.h * slope;
    const corners = [[b.x - b.w / 2, b.z - b.d / 2], [b.x + b.w / 2, b.z - b.d / 2], [b.x + b.w / 2, b.z + b.d / 2], [b.x - b.w / 2, b.z + b.d / 2]];
    const pts = corners.concat(corners.map(([x, z]) => [x + ux * len, z + uz * len]));
    // 8点の凸包を塗る
    const hull = convexHull(pts);
    ctx.beginPath();
    hull.forEach(([x, z], i) => { const [px, pz] = toPx(x, z); i ? ctx.lineTo(px, pz) : ctx.moveTo(px, pz); });
    ctx.closePath(); ctx.fill();
  }
  const gtex = T.tex(c, { aniso: 8 });
  gtex.wrapS = gtex.wrapT = THREE.ClampToEdgeWrapping;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(span, span), new THREE.MeshStandardMaterial({ map: gtex, roughness: 1, polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 3 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(gx, floor - 0.05, gz);
  ground.receiveShadow = true;
  g.add(ground);
  return { group: g, buildings: blds };
}

function convexHull(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}

// 大地（1km〜150km から見下ろす地面）。場所から計算して描くので、継ぎ目もくり返しもない。
//   都心（灰色の街区）→ 郊外（緑の区画と屋根）→ 畑のつぎはぎ・森・川・高速道路 → 右手の奥は海。
//   遠くて1画素に収まらない細かい模様は、平均の色に置きかえる（ちらつかない）。
export function landMaterial({ cityCenter = [300, -1900], mountain = [-18000, -62000], fadeR = [100000, 150000] } = {}) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, depthWrite: true, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 });
  const u = {
    uCity: { value: new THREE.Vector2(...cityCenter) },
    uMount: { value: new THREE.Vector2(...mountain) },
    uFade: { value: new THREE.Vector2(...fadeR) },
  };
  mat.userData.uniforms = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWP;
        uniform vec2 uCity;
        uniform vec2 uMount;
        uniform vec2 uFade;
        float gSea;
        float lh(vec2 p){ p = mod(p, 4096.0); p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
        float lvn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 w = f * f * (3.0 - 2.0 * f);
          return mix(mix(lh(i), lh(i + vec2(1, 0)), w.x), mix(lh(i + vec2(0, 1)), lh(i + vec2(1, 1)), w.x), w.y); }
        float lfbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a * lvn(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
        // 大まかな形（町の広がり・海岸・ゆがみ）は3段で足りる（軽くする）
        float lfbm3(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ v += a * lvn(p); p = p * 2.03 + 17.1; a *= 0.5; } return v / 0.875 * 0.96875; }
        vec3 sc(vec3 c){ return pow(c, vec3(2.2)); }
        // 細い線（幅 w m）の、画素に対する覆い率（遠いと薄くなる）
        float lineCov(float d, float w, float fw){ return clamp((w * 0.5 - d) / max(fw, 1e-3) + 0.5, 0.0, 1.0) * min(1.0, w / max(fw, 1e-3) + 0.15); }
        // 模様の細かさ s(m) に対して、画素の大きさ fw(m) が大きいほど 0（平均へ）
        float keep(float s, float fw){ return 1.0 - smoothstep(s * 0.2, s * 0.6, fw); }
      `)
      .replace('#include <map_fragment>', `
        {
          vec2 p = vWP.xz;
          float fw = max(max(fwidth(p.x), fwidth(p.y)), 0.01);
          vec2 wv = vec2(lfbm3(p / 9000.0), lfbm3(p / 9000.0 + 5.2)) - 0.5;
          vec2 q = p + wv * 7000.0;

          // ---- 畑のつぎはぎ（3km ごとに向きのちがう区画）
          vec2 rc = floor(q / 3000.0);
          float ang = lh(rc) * 3.1416;
          mat2 R = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
          vec2 fp = R * p;
          vec2 cs = vec2(140.0, 80.0) * (0.6 + 0.9 * lh(rc + 2.0));
          vec2 fc = floor(fp / cs), ff = fract(fp / cs);
          float fh = lh(fc + rc * 13.0);
          vec3 fA = sc(vec3(0.50, 0.60, 0.33)), fB = sc(vec3(0.64, 0.66, 0.40)), fC = sc(vec3(0.55, 0.48, 0.35)), fD = sc(vec3(0.72, 0.66, 0.47)), fE = sc(vec3(0.38, 0.50, 0.28));
          vec3 field = fh < 0.3 ? fA : fh < 0.5 ? fB : fh < 0.66 ? fC : fh < 0.8 ? fD : fE;
          field *= 0.92 + 0.16 * lvn(fp / 9.0) * keep(9.0, fw);
          vec3 fieldAvg = (fA * 0.3 + fB * 0.2 + fC * 0.16 + fD * 0.14 + fE * 0.2);
          field = mix(fieldAvg, field, keep(min(cs.x, cs.y), fw));
          float bd = min(min(ff.x, 1.0 - ff.x) * cs.x, min(ff.y, 1.0 - ff.y) * cs.y);
          field = mix(field, sc(vec3(0.33, 0.40, 0.25)), lineCov(bd, 3.0, fw) * 0.8);

          // ---- 森（山に近いほど多い）
          float toM = length(p - uMount);
          float hill = 1.0 - smoothstep(12000.0, 40000.0, toM);
          float fo = lfbm(q / 2600.0 + 3.3) + hill * 0.28;
          float forest = smoothstep(0.55, 0.57 + fw * 0.00002, fo);
          vec3 forC = mix(sc(vec3(0.20, 0.32, 0.18)), sc(vec3(0.27, 0.40, 0.22)), lvn(p / 14.0) * keep(14.0, fw));
          forC *= 0.85 + 0.3 * lvn(p / 160.0);
          vec3 col = mix(field, forC, forest);

          // ---- 郊外（作ってある町と同じ区画：54m×34m の中に 12m×14m の敷地が8つ）
          vec2 nb = floor((p + 900.0) / 1800.0);
          float nAng = (nb.x == 0.0 && nb.y == 0.0) ? 0.0 : (lh(nb + 21.0) - 0.5) * 1.6;
          mat2 NR = mat2(cos(nAng), -sin(nAng), sin(nAng), cos(nAng));
          vec2 sp = (nb.x == 0.0 && nb.y == 0.0) ? p - vec2(-4.0, -3.5) : NR * p + lh(nb + 5.0) * 54.0;
          vec2 sb = mod(sp, vec2(54.0, 34.0));
          vec2 lotI = floor(sp / vec2(12.0, 14.0));
          vec2 lotF = fract(sp / vec2(12.0, 14.0)) * vec2(12.0, 14.0);
          float rh = lh(lotI + 0.5);
          vec3 roofC = rh < 0.25 ? sc(vec3(0.31, 0.33, 0.36)) : rh < 0.5 ? sc(vec3(0.42, 0.31, 0.25)) : rh < 0.7 ? sc(vec3(0.25, 0.29, 0.35)) : rh < 0.85 ? sc(vec3(0.54, 0.35, 0.27)) : sc(vec3(0.85, 0.83, 0.79));
          float inHouse = step(2.0, lotF.x) * step(lotF.x, 10.0) * step(2.5, lotF.y) * step(lotF.y, 10.5);
          vec3 lotC = mix(sc(vec3(0.56, 0.66, 0.45)), roofC, inHouse);
          float sroad = max(lineCov(abs(sb.x - 51.0), 6.0, fw), lineCov(abs(sb.y - 31.0), 6.0, fw));
          vec3 subAvg = sc(vec3(0.56, 0.66, 0.45)) * 0.55 + sc(vec3(0.40, 0.36, 0.34)) * 0.45;
          vec3 sub = mix(subAvg, lotC, keep(8.0, fw));
          sub = mix(sub, sc(vec3(0.43, 0.44, 0.45)), sroad);
          sub *= 0.9 + 0.2 * lvn(p / 300.0);

          // ---- 都心（街区 110m・道 12m・屋上の色ちがい・ところどころ公園）
          vec2 ub = floor(p / 2500.0);
          float uAng = (lh(ub + 31.0) - 0.5) * 1.2;
          vec2 up = mat2(cos(uAng), -sin(uAng), sin(uAng), cos(uAng)) * p;
          vec2 bf = mod(up, 110.0);
          float st = max(lineCov(abs(bf.x - 104.0), 12.0, fw), lineCov(abs(bf.y - 104.0), 12.0, fw));
          float bh = lh(floor(up / 22.0) + 9.0);
          vec3 urb = mix(sc(vec3(0.56, 0.55, 0.53)), sc(vec3(0.78, 0.76, 0.72)), bh);
          urb = mix(sc(vec3(0.64, 0.63, 0.60)), urb, keep(22.0, fw));
          float park = step(0.93, lh(floor(up / 110.0) + 4.0));
          urb = mix(urb, sc(vec3(0.36, 0.48, 0.28)), park);
          urb = mix(urb, sc(vec3(0.36, 0.37, 0.39)), st);

          // 都心と郊外と町（ところどころ）の広がり
          float dc = length((q - uCity) * vec2(1.0, 0.8)) + (lfbm3(p / 1500.0) - 0.5) * 3000.0;
          float core = 1.0 - smoothstep(2500.0, 4500.0, dc);
          float suburb = 1.0 - smoothstep(6000.0, 10000.0, dc);
          vec2 tc = floor(p / 14000.0);
          vec2 tpos = (tc + 0.2 + 0.6 * vec2(lh(tc), lh(tc + 3.1))) * 14000.0;
          float tr = 900.0 + 1800.0 * lh(tc + 7.7);
          float dt = length(p - tpos) + (lfbm3(p / 700.0) - 0.5) * 900.0;
          float hasTown = step(lh(tc + 1.3), 0.55);
          core = max(core, hasTown * (1.0 - smoothstep(tr * 0.25, tr * 0.45, dt)));
          suburb = max(suburb, hasTown * (1.0 - smoothstep(tr * 0.7, tr, dt)));
          suburb *= 1.0 - hill;
          col = mix(col, sub, suburb);
          col = mix(col, urb, core);

          // ---- 川（くねくね）と高速道路
          float rv = abs(lfbm(q / 6000.0 + 9.1) - 0.5) * 6000.0;
          float river = lineCov(rv, 70.0, fw);
          col = mix(col, sc(vec3(0.30, 0.45, 0.52)), river);
          vec2 hq = p + wv * 2500.0;
          float hw1 = abs(mod(hq.x * 0.8 + hq.y * 0.6, 11000.0) - 5500.0);
          float hw2 = abs(mod(hq.x * 0.6 - hq.y * 0.8, 13000.0) - 6500.0);
          float hwy = max(lineCov(hw1, 26.0, fw), lineCov(hw2, 26.0, fw)) * (1.0 - hill * 0.7);
          col = mix(col, sc(vec3(0.46, 0.46, 0.47)), hwy);

          // ---- 海（右手の奥）と砂浜
          float coast = p.x - 26000.0 - p.y * 0.22 + (lfbm3(q / 7000.0) - 0.5) * 10000.0;
          gSea = smoothstep(-fw, fw, coast);
          float beach = smoothstep(-160.0 - fw, -60.0, coast) * (1.0 - gSea);
          col = mix(col, sc(vec3(0.84, 0.79, 0.64)), beach);
          vec3 seaC = mix(sc(vec3(0.33, 0.56, 0.62)), sc(vec3(0.16, 0.33, 0.48)), smoothstep(0.0, 2500.0, coast));
          seaC *= 0.94 + 0.12 * lvn(p / 40.0) * keep(40.0, fw);
          col = mix(col, seaC, gSea);

          diffuseColor.rgb *= col;
          float rr = length(p);
          diffuseColor.a *= 1.0 - smoothstep(uFade.x, uFade.y, rr);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.32, gSea);');
  };
  mat.customProgramCacheKey = () => 'land-v3';
  return mat;
}

// ---------------------------------------------------------------- 名所（本物の高さ）
// 世界一高いビル（約830m）：六角の段を重ねて細くなる超高層＋先の塔。特定の建物には似せない
export function buildSupertall(floor = -0.74) {
  const g = new THREE.Group();
  const glass = facadeMaterial({ map: T.tex(towerFacadeTex('glass', 31)), bayW: 3.0, floorH: 4.2, roof: 0x9A9EA3, roughness: 0.2, metalness: 0.6, envMapIntensity: 1.2 });
  const tiers = [[0, 210, 36], [210, 390, 28], [390, 540, 21], [540, 650, 15], [650, 730, 9.5]];
  for (const [y0, y1, r] of tiers) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r, y1 - y0, 6), glass);
    m.position.y = floor + (y0 + y1) / 2;
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.94, r * 0.94, 3, 6), new THREE.MeshStandardMaterial({ color: 0xD9DDE2, roughness: 0.5, metalness: 0.4 }));
    ring.position.y = floor + y1 + 1.5;
    g.add(ring);
  }
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 4.5, 100, 8), new THREE.MeshStandardMaterial({ color: 0xE6EAEE, roughness: 0.35, metalness: 0.7 }));
  spire.position.y = floor + 780;
  spire.castShadow = true;
  g.add(spire);
  return g;
}

// 旅客機（全長約38m）＋飛行機雲。+x の向きに飛ぶ
export function buildAirliner() {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xF3F4F6, roughness: 0.35, metalness: 0.15 });
  const grey = new THREE.MeshStandardMaterial({ color: 0xA7AEB7, roughness: 0.45, metalness: 0.35 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x2F5C8F, roughness: 0.4 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(2.0, 33, 6, 14), white);
  body.rotation.z = Math.PI / 2;
  g.add(body);
  const flat = (pts, depth, mat) => {
    const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
    geo.translate(0, 0, -depth / 2);
    return new THREE.Mesh(geo, mat);
  };
  // 主翼（後ろへ流れた形）。x：前後、y：横（あとで寝かせる）
  for (const s of [1, -1]) {
    const wing = flat([[3, 0], [-5, 0], [-12, 17], [-9.5, 17]], 0.5, grey);
    wing.rotation.x = s * Math.PI / 2;
    wing.position.set(0, -1.0, 0);
    g.add(wing);
    const stab = flat([[-14, 0], [-18, 0], [-21, 6.5], [-19.5, 6.5]], 0.3, grey);
    stab.rotation.x = s * Math.PI / 2;
    stab.position.set(0, 0.6, 0);
    g.add(stab);
    const eng = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.9, 4.2, 12), grey);
    eng.rotation.z = Math.PI / 2;
    eng.position.set(-1.5, -2.2, s * 6.2);
    g.add(eng);
  }
  const fin = flat([[-13, 0], [-19.5, 0], [-21, 8.5], [-18.5, 8.5]], 0.35, blue);
  fin.position.set(0, 1.4, 0);
  g.add(fin);
  // 飛行機雲（エンジンの後ろに、うすく広がりながら消える）
  const trailMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying float vT; void main(){ vT = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float vT; void main(){ float t = 1.0 - vT; float a = 0.62 * pow(clamp(vT, 1e-4, 1.0), 1.6) * smoothstep(0.0, 0.02, t); gl_FragColor = vec4(vec3(0.97, 0.98, 1.0), a); }',   // pow の底は正に（Metal で NaN → 画面が黒くなる）
  });
  const L = 6000;
  for (const s of [1, -1]) {
    const geo = new THREE.CylinderGeometry(2.5, 26, L, 10, 1, true);   // 上（uv.y=1）がエンジン側
    const tr = new THREE.Mesh(geo, trailMat);
    tr.rotation.z = -Math.PI / 2;           // 円柱の上（+y、細い方）を +x（エンジン側）へ向け、-x へ伸ばす
    tr.position.set(-3.5 - L / 2, -2.2, s * 6.2);
    tr.renderOrder = 3;
    g.add(tr);
  }
  return g;
}

// 宇宙ステーション（約110m）：はりの両はしに太陽電池パネル、真ん中にモジュール
export function buildStation() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xB9BDC2, roughness: 0.45, metalness: 0.6 });
  const whiteM = new THREE.MeshStandardMaterial({ color: 0xEEEDEA, roughness: 0.6, metalness: 0.1 });
  const c = T.canvas(256, 128), x = c.getContext('2d');
  x.fillStyle = '#1C2B4A'; x.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 16; i++) for (let j = 0; j < 8; j++) { x.fillStyle = `rgb(${30 + (i * 7 + j * 3) % 14},${48 + (i * 5 + j) % 16},${88 + (i + j * 7) % 20})`; x.fillRect(i * 16 + 1, j * 16 + 1, 14, 14); }
  x.fillStyle = '#C9A24A'; x.fillRect(0, 62, 256, 4);
  const panelMat = new THREE.MeshStandardMaterial({ map: T.tex(c), roughness: 0.3, metalness: 0.5, side: THREE.DoubleSide });
  const truss = new THREE.Mesh(new THREE.BoxGeometry(108, 3, 3), metal);
  g.add(truss);
  for (const sx of [-1, 1]) for (const k of [0, 1]) {
    for (const sz of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.15, 34), panelMat);
      p.position.set(sx * (40 + k * 13), 0, sz * 19);
      g.add(p);
    }
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 72, 6), metal);
    mast.rotation.x = Math.PI / 2;
    mast.position.set(sx * (40 + k * 13), 0, 0);
    g.add(mast);
  }
  for (const [px, pz, len, rot] of [[0, 0, 14, 0], [0, -14, 12, 0], [0, 13, 12, 0], [-8, 0, 10, 1], [8, 0, 10, 1], [0, -26, 9, 0]]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, len, 16), whiteM);
    m.rotation.set(Math.PI / 2, 0, rot ? Math.PI / 2 : 0);
    m.position.set(px, -3, pz);
    g.add(m);
  }
  for (const sx of [-1, 1]) {
    const rad = new THREE.Mesh(new THREE.BoxGeometry(3, 0.12, 14), whiteM);
    rad.position.set(sx * 22, 0, -9);
    g.add(rad);
  }
  return g;
}
