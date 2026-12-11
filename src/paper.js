// 祈り紙 — 手前の紙（束の上の1枚と、下へ続く塔）
// 紙の座標：[x, z]（上から見た面）。束のいちばん上の面が y = 0。上の板（厚み tVis）を折り、下は塔（柱）になって地面まで続く。
// 折り：折り目（線）より動く側を、線のまわりに回して裏返す。折り目の近く（幅 w）は丸くふくらみ、離すと押さえられて平らになる。
import * as THREE from 'three';
import { ccw, centroid, area, clipHalf } from './fold.js?v=53b82a24969bc81c';
import { BASE_T } from './game.js?v=53b82a24969bc81c';

export const SLAB_CAP = 0.085;   // 折る板の見た目の厚みの上限（紙の幅 ≈1 に対して）
const MAX_POLY = 24;
// 束の横の面の「層」：辺ごとに、上から下へ [始め, 終わり, 輪か] の帯（束の厚みに対する割合）。
//   輪＝折り目（紙がくるっと回って、外の1枚が丸く見える）。輪でない＝紙のふちが並んだ すじ。
const BAND_W = 256;            // 1辺あたりの帯の数の上限＋1（0番目に帯の数）
const MIN_LOOP = 1 / 160;      // これより薄い輪は、すじとして描く
export const ROUND_CAP = 0.06; // 折り目の丸みの半径の上限（紙の幅 ≈1 に対して）
const UP0 = [0, 1, 0];
const smooth = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (x * 6 - 15) + 10));
const smoothD = x => (x <= 0 || x >= 1 ? 0 : 30 * x * x * (x - 1) * (x - 1));

// ---------------------------------------------------------------------------
// 材質
function makeFaceMaterial(maps) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xF7F4EE,
    map: maps.map,
    roughnessMap: maps.roughnessMap,
    normalMap: maps.normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.92,
    metalness: 0,
    envMapIntensity: 0.32,
    side: THREE.DoubleSide,
    shadowSide: THREE.FrontSide,
  });
  const uniforms = {
    uPolyA: { value: Array.from({ length: MAX_POLY }, () => new THREE.Vector2()) },
    uPolyN: { value: 0 },
    uThin: { value: 0 },
    uTint: { value: new THREE.Color(0xC9A97E) },
    uSheen: { value: 0 },
    uFlipK: { value: 1 },
    // 紙の外周（折る前の紙の座標）。ふちに細い暗い線を入れる
    uOut: { value: Array.from({ length: MAX_POLY }, () => new THREE.Vector2()) },
    uOutN: { value: 0 },
    uEdgePx: { value: 2 },
    uEdgeDark: { value: 0.66 },   // 光の計算の前に掛けるので、画面では約4割暗くなる
    // 折り目の辺は、上の面のふちが丸く落ちる（半径・外向き）。切り落とした紙片では使わない
    uEdgeR: { value: new Array(MAX_POLY).fill(0) },
    uEdgeO: { value: Array.from({ length: MAX_POLY }, () => new THREE.Vector2()) },
    uRoundK: { value: 1 },
  };
  mat.userData.uniforms = uniforms;
  // 紙片は自分の外周を持つので、uniform はこの材質の userData から取る（function にして this を材質にする）
  mat.onBeforeCompile = function (sh) {
    Object.assign(sh.uniforms, this.userData.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFlip;\nattribute float aRound;\nvarying float vFlip;\nvarying float vRound;\nvarying vec2 vLocal;\nvarying vec2 vRest;\nvarying vec3 vBX;\nvarying vec3 vBZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlip = aFlip;\nvRound = aRound;\nvLocal = position.xz;\nvRest = (uv - 0.5) / 0.62;\nvBX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));\nvBZ = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec2 uPolyA[${MAX_POLY}];
        uniform int uPolyN;
        uniform float uThin;
        uniform vec3 uTint;
        uniform float uSheen;
        uniform float uFlipK;
        uniform vec2 uOut[${MAX_POLY}];
        uniform int uOutN;
        uniform float uEdgePx;
        uniform float uEdgeDark;
        uniform float uEdgeR[${MAX_POLY}];
        uniform vec2 uEdgeO[${MAX_POLY}];
        uniform float uRoundK;
        varying float vFlip;
        varying float vRound;
        varying vec2 vLocal;
        varying vec2 vRest;
        varying vec3 vBX;
        varying vec3 vBZ;
        float edgeDistI(vec2 p, out int idx, out vec2 en){
          float d = 1e9; idx = 0; en = vec2(0.0, 1.0);
          for (int i = 0; i < ${MAX_POLY}; i++) {
            if (i >= uOutN) break;
            vec2 a = uOut[i];
            vec2 b = uOut[(i + 1 == uOutN) ? 0 : i + 1];
            vec2 pa = p - a, ba = b - a;
            float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-12), 0.0, 1.0);
            float di = length(pa - ba * h);
            if (di < d) { d = di; idx = i; en = normalize(vec2(-ba.y, ba.x) + 1e-12); }
          }
          return d;
        }
        bool insideA(vec2 p){
          if (uPolyN < 3) return false;
          for (int i = 0; i < ${MAX_POLY}; i++) {
            if (i >= uPolyN) break;
            vec2 a = uPolyA[i];
            vec2 b = uPolyA[(i + 1 == uPolyN) ? 0 : i + 1];
            if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) < 0.0) return false;
          }
          return true;
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        // 薄い紙（1〜2枚）を折り返して、はみ出した所は下の机がうっすら透ける（本物と同じ。離す前の色の合図ではない）
        if (uThin > 0.001 && vFlip > 0.5 && !insideA(vLocal)) diffuseColor.rgb = mix(diffuseColor.rgb, uTint, uThin * uFlipK);
        diffuseColor.rgb *= 1.0 + uSheen;
        // ふちの暗い線（画面でおよそ uEdgePx の太さ。遠くても近くても同じ太さに見える）
        int eI = 0;
        vec2 eN = vec2(0.0, 1.0);
        float eD = uOutN >= 3 ? edgeDistI(vRest, eI, eN) : 1e9;
        // 1画素で、ふちからの距離がどれだけ変わるか（辺の向きで測る。fwidth(eD) は、ふちの真上で 0 に近くなって線が途切れる）
        vec2 rdx = dFdx(vRest), rdy = dFdy(vRest);
        float eW = max(abs(dot(eN, rdx)) + abs(dot(eN, rdy)), 1e-7);
        if (uOutN >= 3) {
          float px = eD / eW;
          diffuseColor.rgb *= 1.0 - uEdgeDark * (1.0 - smoothstep(uEdgePx * 0.55, uEdgePx * 1.35, px));
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // 折り目の辺：上の面が、ふちへ向かって丸く落ちる（横の面と合わせて、半分ずつ曲がる）
        {
          float rT = uOutN >= 3 ? uEdgeR[eI] * uRoundK * vRound : 0.0;
          if (rT > 0.0 && eD < rT) {
            float vis = smoothstep(1.5, 4.0, rT / eW);
            float ang = asin(clamp(1.0 - eD / rT, 0.0, 1.0)) * 0.5 * vis;
            vec3 o = normalize(vBX * uEdgeO[eI].x + vBZ * uEdgeO[eI].y);
            normal = normalize(normal * cos(ang) + o * sin(ang));
          }
        }`);
  };
  mat.customProgramCacheKey = () => 'paper-face-v29';
  return mat;
}

// 束の横（小口）：辺ごとの帯で、紙のふちの すじ と、折り目の輪（丸いふくらみ）を描き分ける。
//   細かすぎるときは平均の色になる（ちらつかない）
function makeEdgeMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, envMapIntensity: 0.25, side: THREE.DoubleSide });
  const bandTex = new THREE.DataTexture(new Float32Array(BAND_W * MAX_POLY * 4), BAND_W, MAX_POLY, THREE.RGBAFormat, THREE.FloatType);
  bandTex.minFilter = bandTex.magFilter = THREE.NearestFilter;
  bandTex.generateMipmaps = false;
  bandTex.needsUpdate = true;
  const uniforms = {
    uLayersPerUnit: { value: 1 }, uLayerOffset: { value: 0 },
    uBands: { value: bandTex }, uTotal: { value: 1 }, uRCap: { value: ROUND_CAP },
  };
  mat.userData.uniforms = uniforms;
  mat.userData.bandTex = bandTex;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aH;\nattribute float aEdge;\nattribute vec3 aUp;\nvarying float vH;\nvarying float vEdge;\nvarying vec3 vUpV;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = aH;\nvEdge = aEdge;\nvUpV = normalize(normalMatrix * aUp);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uLayersPerUnit;
        uniform float uLayerOffset;
        uniform sampler2D uBands;
        uniform float uTotal;
        uniform float uRCap;
        varying float vH;
        varying float vEdge;
        varying vec3 vUpV;
        float lhash(float n){ return fract(sin(n * 91.3458) * 47453.5453); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float bandTilt = 0.0;
        {
          float z = -vH;                         // 束のいちばん上からの深さ
          float zpx = max(fwidth(z), 1e-12);     // 1画素あたりの深さ
          // 紙のふちの すじ（1枚ずつ、少し明るさと出っぱりがちがう）
          float L = z * uLayersPerUnit + uLayerOffset;
          float fw = fwidth(L);
          float idx = floor(L);
          float f = fract(L);
          float tone = 0.93 + 0.07 * lhash(idx);
          float seam = smoothstep(0.0, 0.22, f) * smoothstep(1.0, 0.78, f);
          float detail = mix(0.8, 1.0, seam) * tone;
          float k = clamp(1.6 - fw * 2.2, 0.0, 1.0);
          float shade = mix(0.95, detail, k);
          // 何枚かずつのかたまりで、少し出っぱったり引っこんだり（1枚ずつが見えないほど遠くても、すじが残る）
          float grp = 0.0;
          for (int o = 1; o < 5; o++) {
            float gsz = exp2(float(o) * 2.0);           // 4・16・64・256 枚ずつ
            float vis = smoothstep(1.5, 5.0, gsz / max(fw, 1e-9));
            grp += vis * (lhash(floor(L / gsz) + float(o) * 37.0) - 0.5) * 0.07;
          }
          shade *= 1.0 + grp;
          if (vEdge > -0.5) {
            int row = int(vEdge + 0.5);
            int n = int(texelFetch(uBands, ivec2(0, row), 0).r);
            float fr = z / max(uTotal, 1e-12);
            int lo = 0, hi = n - 1;
            for (int s = 0; s < 8; s++) {
              if (lo >= hi) break;
              int mid = (lo + hi + 1) / 2;
              if (texelFetch(uBands, ivec2(1 + mid, row), 0).r <= fr) lo = mid; else hi = mid - 1;
            }
            vec4 bd = texelFetch(uBands, ivec2(1 + lo, row), 0);
            if (n > 0 && bd.b > 0.5) {
              // 輪：外の1枚がくるっと回った丸い面。上と下が丸く、つなぎ目は暗い
              float z0 = bd.r * uTotal, z1 = bd.g * uTotal;
              float r = min((z1 - z0) * 0.5, uRCap);
              float vis = smoothstep(1.5, 4.0, r / zpx);
              float dt = z - z0, db = z1 - z;
              bool first = bd.r < 1e-6;
              float th = 0.0;
              if (dt < r) th = asin(clamp(1.0 - dt / r, 0.0, 1.0)) * (first ? 0.5 : 1.0);
              else if (db < r) th = -asin(clamp(1.0 - db / r, 0.0, 1.0));
              bandTilt = th * vis;
              float ao = (first ? 1.0 : mix(0.55, 1.0, smoothstep(0.0, 0.4 * r, dt))) * mix(0.72, 1.0, smoothstep(0.0, 0.3 * r, db));
              shade = mix(0.93, 1.0, vis) * mix(1.0, ao, vis);
            }
          }
          diffuseColor.rgb *= vec3(0.985, 0.975, 0.955) * shade;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (abs(bandTilt) > 1e-4) normal = normalize(normal * cos(bandTilt) + normalize(vUpV) * sin(bandTilt));`);
  };
  mat.customProgramCacheKey = () => 'paper-edge-v29';
  return mat;
}

// 辺ごとの帯 ----------------------------------------------------------------
// 帯のならびを整える：薄すぎる輪はすじに、となりあう すじ はひとつに
function cleanBands(list) {
  const out = [];
  for (const [h0, h1, lp] of list) {
    if (h1 - h0 < 1e-12) continue;
    const l = lp && h1 - h0 >= MIN_LOOP ? 1 : 0;
    const last = out[out.length - 1];
    if (last && !l && !last[2]) last[1] = h1; else out.push([h0, h1, l]);
  }
  while (out.length > BAND_W - 1) {
    let j = -1, best = Infinity;
    for (let i = 0; i < out.length; i++) if (out[i][2] && out[i][1] - out[i][0] < best) { best = out[i][1] - out[i][0]; j = i; }
    if (j < 0) break;
    out[j][2] = 0;
    return cleanBands(out);
  }
  return out;
}
export const initialBands = poly => poly.map(() => [[0, 1, 0]]);
const segDist = (p, a, b) => {
  const ex = b[0] - a[0], ez = b[1] - a[1], L2 = ex * ex + ez * ez || 1e-30;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / L2));
  return Math.hypot(p[0] - a[0] - ex * t, p[1] - a[1] - ez * t);
};
// 点 p がのっている辺の番号（なければ -1）
function edgeIndexAt(P, p, eps = 1e-6) {
  let best = -1, bd = eps;
  for (let i = 0; i < P.length; i++) {
    const d = segDist(p, P[i], P[(i + 1) % P.length]);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
// 折ったあとの帯。下の半分＝動かない側 A、上の半分＝裏返った B（上下が逆になる）、折り目の辺＝ぜんぶを包む輪。
//   newPoly は、そろえ直したあと（p_new = (p_old − c) × k）の形（ccw）
export function foldBands(oldPoly, oldBands, line, newPoly, k, c) {
  const n = newPoly.length, eps = 2e-5;
  const at = p => { const i = edgeIndexAt(oldPoly, p, eps); return i >= 0 ? oldBands[i] : null; };
  return newPoly.map((a, i) => {
    const b = newPoly[(i + 1) % n];
    const m = [(a[0] + b[0]) / 2 / k + c[0], (a[1] + b[1]) / 2 / k + c[1]];
    const s = (m[0] - line.m[0]) * line.u[0] + (m[1] - line.m[1]) * line.u[1];
    if (Math.abs(s) < eps) return [[0, 1, 1]];
    const lo = at(m);
    const up = at([m[0] - 2 * s * line.u[0], m[1] - 2 * s * line.u[1]]);
    const upper = up ? up.map(([h0, h1, l]) => [(1 - h1) * 0.5, (1 - h0) * 0.5, l]).reverse() : [[0, 0.5, 0]];
    const lower = lo ? lo.map(([h0, h1, l]) => [0.5 + h0 * 0.5, 0.5 + h1 * 0.5, l]) : [[0.5, 1, 0]];
    return cleanBands(upper.concat(lower));
  });
}

// ---------------------------------------------------------------------------
// 板（上の1枚）の形を、いまの折りに合わせて作る。
//   動かない側 A：平らな板。動く側 B：折り目に平行な細い帯に分けて、帯ごとに折り目のまわりへ回す
//   （帯の境目は折り目に平行なので、丸まった所がギザギザにならない）。
//   fold：{ line:{m,u}, w, hover, phi } か null。t：板の厚み
function buildFoldGeometry(poly, fold, t) {
  const P = ccw(poly);
  const pos = [], nor = [], uv = [], flip = [], hh = [], idxF = [], idxW = [];
  const rest = [], edg = [], upA = [], rnd = [];
  const V = (x, y, z, n, rx, ry, rz, f, h, e = -1, up = UP0, rd = 0) => {
    pos.push(x, y, z); nor.push(n[0], n[1], n[2]); uv.push(rx * 0.62 + 0.5, rz * 0.62 + 0.5);
    flip.push(f); hh.push(h); rest.push(rx, ry, rz);
    edg.push(e); upA.push(up[0], up[1], up[2]); rnd.push(rd);
    return pos.length / 3 - 1;
  };
  const edgeOf = (a, b) => edgeIndexAt(P, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  // 四角（i0-i1-i2-i3 のまわり）を、止まっているときの向き rn が表になるように張る
  const quad = (list, i0, i1, i2, i3, rn) => {
    // ニューウェルの方法で、4点のまわりの向きを出す（つぶれた四角でも向きが決まる）
    const ids = [i0, i1, i2, i3];
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < 4; k++) {
      const p = ids[k] * 3, q = ids[(k + 1) % 4] * 3;
      cx += (rest[p + 1] - rest[q + 1]) * (rest[p + 2] + rest[q + 2]);
      cy += (rest[p + 2] - rest[q + 2]) * (rest[p] + rest[q]);
      cz += (rest[p] - rest[q]) * (rest[p + 1] + rest[q + 1]);
    }
    if (cx * rn[0] + cy * rn[1] + cz * rn[2] >= 0) list.push(i0, i1, i2, i0, i2, i3);
    else list.push(i0, i2, i1, i0, i3, i2);
  };
  const tri = (list, i0, i1, i2, rn) => {
    const ax = rest[i1 * 3] - rest[i0 * 3], ay = rest[i1 * 3 + 1] - rest[i0 * 3 + 1], az = rest[i1 * 3 + 2] - rest[i0 * 3 + 2];
    const bx = rest[i2 * 3] - rest[i0 * 3], by = rest[i2 * 3 + 1] - rest[i0 * 3 + 1], bz = rest[i2 * 3 + 2] - rest[i0 * 3 + 2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    if (cx * rn[0] + cy * rn[1] + cz * rn[2] >= 0) list.push(i0, i1, i2); else list.push(i0, i2, i1);
  };

  let A = P, B = [];
  let m = [0, 0], u = [1, 0];
  if (fold && fold.line) {
    m = fold.line.m; u = fold.line.u;
    const k = u[0] * m[0] + u[1] * m[1];
    A = clipHalf(P, u[0], u[1], k);
    B = clipHalf(P, -u[0], -u[1], -k);
  }
  const sOf = p => (p[0] - m[0]) * u[0] + (p[1] - m[1]) * u[1];

  // ---- A（平ら）：上の面と、折り目以外の横の面
  if (A.length >= 3) {
    const top = A.map(p => V(p[0], 0, p[1], [0, 1, 0], p[0], 0, p[1], 0, 0, -1, UP0, 1));
    for (let i = 1; i < A.length - 1; i++) tri(idxF, top[0], top[i], top[i + 1], [0, 1, 0]);
    const c = centroid(A);
    for (let i = 0; i < A.length; i++) {
      const a = A[i], b = A[(i + 1) % A.length];
      if (B.length && Math.abs(sOf(a)) < 1e-7 && Math.abs(sOf(b)) < 1e-7) continue;
      const ex = b[0] - a[0], ez = b[1] - a[1], L = Math.hypot(ex, ez) || 1;
      let nx = ez / L, nz = -ex / L;
      if ((a[0] - c[0]) * nx + (a[1] - c[1]) * nz < 0) { nx = -nx; nz = -nz; }
      const n = [nx, 0, nz], e = edgeOf(a, b);
      const i0 = V(a[0], 0, a[1], n, a[0], 0, a[1], 0, 0, e), i1 = V(b[0], 0, b[1], n, b[0], 0, b[1], 0, 0, e);
      const i2 = V(b[0], -t, b[1], n, b[0], -t, b[1], 0, -t, e), i3 = V(a[0], -t, a[1], n, a[0], -t, a[1], 0, -t, e);
      quad(idxW, i0, i1, i2, i3, n);
    }
  }

  // ---- B（折る側）：折り目に平行な帯
  if (B.length >= 3) {
    const { w, hover, phi } = fold;
    const W = Math.max(1e-4, w);
    const v = [-u[1], u[0]];
    const sv = B.map(sOf);
    const smax = Math.max(...sv);
    const levels = [];
    const NC = 26;
    for (let i = 0; i <= NC; i++) { const s = Math.min(W, smax) * i / NC; levels.push(s); }
    for (const s of sv) levels.push(Math.max(0, s));
    levels.push(smax);
    levels.sort((a, b) => a - b);
    const L = [];
    for (const s of levels) if (!L.length || s - L[L.length - 1] > 1e-6) L.push(s);
    // その高さ s で、B を横切る線分 [t0, t1]
    const span = s => {
      let t0 = Infinity, t1 = -Infinity;
      for (let i = 0; i < B.length; i++) {
        const a = B[i], b = B[(i + 1) % B.length], sa = sv[i], sb = sv[(i + 1) % B.length];
        const pts = [];
        if (Math.abs(sa - s) < 1e-7) pts.push(a);
        if (Math.abs(sb - s) < 1e-7) pts.push(b);
        if ((sa - s) * (sb - s) < 0) { const k = (s - sa) / (sb - sa); pts.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); }
        for (const p of pts) { const tt = (p[0] - m[0]) * v[0] + (p[1] - m[1]) * v[1]; t0 = Math.min(t0, tt); t1 = Math.max(t1, tt); }
      }
      return t0 <= t1 ? [t0, t1] : null;
    };
    // 曲げ：s と h（板の中の高さ）→ 位置と、面の向き
    const bend = (s, h) => {
      const r = s / W, S = smooth(r), Sd = smoothD(r) / W;
      const a = phi * S, ad = phi * Sd, ca = Math.cos(a), sa = Math.sin(a);
      const s2 = s * ca - h * sa;
      const y = s * sa + h * ca + hover * S;
      let ts = ca - (s * sa + h * ca) * ad, ty = sa + (s * ca - h * sa) * ad + hover * Sd;
      const Ln = Math.hypot(ts, ty) || 1; ts /= Ln; ty /= Ln;
      return { s2, y, ns: -ty, ny: ts, ca, sa, flip: a > Math.PI * 0.5 ? 1 : 0 };
    };
    const P3 = (s2, tt) => [m[0] + u[0] * s2 + v[0] * tt, m[1] + u[1] * s2 + v[1] * tt];
    const R = (s, tt) => [m[0] + u[0] * s + v[0] * tt, m[1] + u[1] * s + v[1] * tt];
    const rows = [];
    for (const s of L) {
      const sp = span(s);
      if (!sp) continue;
      const top = bend(s, 0), bot = bend(s, -t);
      const row = { s, sp, ids: {}, up: [u[0] * top.ns, top.ny, u[1] * top.ns] };
      // 持ち上がり始めたら、上の面の丸みは消す（向きが変わるので）
      const rdTop = Math.max(0, 1 - Math.abs(Math.atan2(top.sa, top.ca)) / 0.2);
      for (const [key, b, h, sign] of [['top', top, 0, 1], ['bot', bot, -t, -1]]) {
        const n = [u[0] * b.ns * sign, b.ny * sign, u[1] * b.ns * sign];
        const ids = [];
        for (const tt of sp) {
          const p = P3(b.s2, tt), r = R(s, tt);
          ids.push(V(p[0], b.y, p[1], n, r[0], h, r[1], b.flip, h, -1, UP0, sign > 0 ? rdTop : 0));
        }
        row.ids[key] = ids;
      }
      row.top = top; row.bot = bot;
      rows.push(row);
    }
    for (let i = 0; i + 1 < rows.length; i++) {
      const r0 = rows[i], r1 = rows[i + 1];
      quad(idxF, r0.ids.top[0], r0.ids.top[1], r1.ids.top[1], r1.ids.top[0], [0, 1, 0]);
      quad(idxF, r0.ids.bot[0], r0.ids.bot[1], r1.ids.bot[1], r1.ids.bot[0], [0, -1, 0]);
      // 横の面（t0 側と t1 側）
      for (const side of [0, 1]) {
        const a = R(r0.s, r0.sp[side]), b = R(r1.s, r1.sp[side]);
        const e = edgeOf(a, b);
        const ex = b[0] - a[0], ez = b[1] - a[1], Le = Math.hypot(ex, ez) || 1;
        let nx = ez / Le, nz = -ex / Le;
        const out = side === 0 ? -1 : 1;
        if (nx * v[0] + nz * v[1] < 0 === out > 0) { nx = -nx; nz = -nz; }
        const ids = [];
        for (const [row, rs] of [[r0, a], [r1, b]]) {
          for (const [bb, h] of [[row.top, 0], [row.bot, -t]]) {
            const nsr = nx * u[0] + nz * u[1], nvr = nx * v[0] + nz * v[1];
            const n = [v[0] * nvr + u[0] * nsr * bb.ca, nsr * bb.sa, v[1] * nvr + u[1] * nsr * bb.ca];
            const p = P3(bb.s2, row.sp[side]);
            ids.push(V(p[0], bb.y, p[1], n, rs[0], h, rs[1], bb.flip, h, e, row.up));
          }
        }
        // ids: r0.top, r0.bot, r1.top, r1.bot
        quad(idxW, ids[0], ids[2], ids[3], ids[1], [nx, 0, nz]);
      }
    }
    // 向こうの端（s = smax）に辺があるときの横の面
    const lastRow = rows[rows.length - 1];
    if (lastRow && lastRow.sp[1] - lastRow.sp[0] > 1e-5) {
      const n0 = [u[0], 0, u[1]];
      const ids = [];
      const e = edgeOf(R(lastRow.s, lastRow.sp[0]), R(lastRow.s, lastRow.sp[1]));
      for (const side of [0, 1]) {
        const rs = R(lastRow.s, lastRow.sp[side]);
        for (const [bb, h] of [[lastRow.top, 0], [lastRow.bot, -t]]) {
          const n = [u[0] * bb.ca, bb.sa, u[1] * bb.ca];
          const p = P3(bb.s2, lastRow.sp[side]);
          ids.push(V(p[0], bb.y, p[1], n, rs[0], h, rs[1], bb.flip, h, e, lastRow.up));
        }
      }
      quad(idxW, ids[0], ids[2], ids[3], ids[1], n0);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aFlip', new THREE.Float32BufferAttribute(flip, 1));
  g.setAttribute('aH', new THREE.Float32BufferAttribute(hh, 1));
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edg, 1));
  g.setAttribute('aUp', new THREE.Float32BufferAttribute(upA, 3));
  g.setAttribute('aRound', new THREE.Float32BufferAttribute(rnd, 1));
  g.setIndex([...idxF, ...idxW]);
  g.addGroup(0, idxF.length, 0);
  g.addGroup(idxF.length, idxW.length, 1);
  return g;
}

// 柱（塔）：多角形を、上 yTop から下 yBot まで伸ばす。横の面だけ（上のふたは cap=true のとき）
function buildPrism(poly, yTop, yBot, cap = false, P0 = null) {
  const P = ccw(poly);
  const n = P.length;
  const pos = [], nor = [], hh = [], idx = [], edg = [], upA = [];
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n];
    const ex = b[0] - a[0], ez = b[1] - a[1], L = Math.hypot(ex, ez) || 1;
    const onx = ez / L, onz = -ex / L;
    const base = pos.length / 3;
    pos.push(a[0], yTop, a[1], a[0], yBot, a[1], b[0], yTop, b[1], b[0], yBot, b[1]);
    for (let k = 0; k < 4; k++) nor.push(onx, 0, onz);
    hh.push(yTop, yBot, yTop, yBot);
    const e = P0 ? edgeIndexAt(P0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) : -1;
    for (let k = 0; k < 4; k++) { edg.push(e); upA.push(0, 1, 0); }
    idx.push(base, base + 2, base + 1, base + 2, base + 3, base + 1);
  }
  if (cap) {
    const base = pos.length / 3;
    for (const p of P) { pos.push(p[0], yTop, p[1]); nor.push(0, 1, 0); hh.push(yTop); edg.push(-1); upA.push(0, 1, 0); }
    for (let i = 1; i < n - 1; i++) idx.push(base, base + i + 1, base + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aH', new THREE.Float32BufferAttribute(hh, 1));
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edg, 1));
  g.setAttribute('aUp', new THREE.Float32BufferAttribute(upA, 3));
  g.setIndex(idx);
  return g;
}

// 切り落とした紙片（ふつうの板）
function buildPieceGeometry(poly, t) {
  const P = ccw(poly);
  const c = centroid(P);
  const n = P.length;
  const pos = [], nor = [], uv = [], hh = [], idxF = [], idxW = [];
  const push = (x, y, z, a, b, d, h) => { pos.push(x - c[0], y, z - c[1]); nor.push(a, b, d); uv.push(x * 0.62 + 0.5, z * 0.62 + 0.5); hh.push(h); return pos.length / 3 - 1; };
  const top = P.map(p => push(p[0], 0, p[1], 0, 1, 0, 0));
  const bot = P.map(p => push(p[0], -t, p[1], 0, -1, 0, -t));
  for (let i = 1; i < n - 1; i++) { idxF.push(top[0], top[i + 1], top[i]); idxF.push(bot[0], bot[i], bot[i + 1]); }
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n];
    const ex = b[0] - a[0], ez = b[1] - a[1], L = Math.hypot(ex, ez) || 1;
    const onx = ez / L, onz = -ex / L;
    const v0 = push(a[0], 0, a[1], onx, 0, onz, 0), v1 = push(a[0], -t, a[1], onx, 0, onz, -t);
    const v2 = push(b[0], 0, b[1], onx, 0, onz, 0), v3 = push(b[0], -t, b[1], onx, 0, onz, -t);
    idxW.push(v0, v2, v1, v2, v3, v1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aH', new THREE.Float32BufferAttribute(hh, 1));
  g.setAttribute('aFlip', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3), 1));
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3).fill(-1), 1));
  g.setAttribute('aUp', new THREE.Float32BufferAttribute(Array.from({ length: pos.length / 3 }, () => [0, 1, 0]).flat(), 3));
  g.setIndex([...idxF, ...idxW]);
  g.addGroup(0, idxF.length, 0);
  g.addGroup(idxF.length, idxW.length, 1);
  return { geo: g, c };
}

function setOutline(u, poly) {
  const P = poly && poly.length >= 3 ? poly : [];
  u.uOutN.value = Math.min(MAX_POLY, P.length);
  for (let i = 0; i < u.uOutN.value; i++) u.uOut.value[i].set(P[i][0], P[i][1]);
}

// ---------------------------------------------------------------------------
export class PaperStack {
  constructor(maps) {
    this.group = new THREE.Group();          // 紙の座標（世界の中で θ だけ回す）
    this.faceMat = makeFaceMaterial(maps);
    this.edgeMat = makeEdgeMaterial();
    this.colMat = this.edgeMat;
    this.slab = null;
    this.poly = null;
    this.tVis = 0.001;
    this.colLen = 0;
    this.colA = new THREE.Mesh(new THREE.BufferGeometry(), this.edgeMat);
    this.colB = new THREE.Mesh(new THREE.BufferGeometry(), [this.edgeMat]);
    for (const m of [this.colA, this.colB]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); }
    this.pieces = [];
    this.cutLines = null;
    this.fold = null;     // { line, w, hover, phi, sink }
    this.sinkT = 0;
    this._colKey = '';
  }

  setPoly(poly, bands = null) {
    this.poly = ccw(poly);
    setOutline(this.faceMat.userData.uniforms, this.poly);
    this.setBands(bands && bands.length === this.poly.length ? bands : initialBands(this.poly));
    if (!this.slab) {
      this.slab = new THREE.Mesh(new THREE.BufferGeometry(), [this.faceMat, this.edgeMat]);
      this.slab.castShadow = this.slab.receiveShadow = true;
      this.slab.frustumCulled = false;
      this.group.add(this.slab);
    }
    this._slabKey = '';
    this._colKey = '';
    this.deform();
  }

  // 辺ごとの帯を、横の面の材質（テクスチャ）と、上の面の丸みに渡す
  setBands(bands) {
    this.bands = bands;
    const tex = this.edgeMat.userData.bandTex, d = tex.image.data;
    d.fill(0);
    const P = this.poly, c = centroid(P), fu = this.faceMat.userData.uniforms;
    this.topLoop = [];
    for (let e = 0; e < Math.min(MAX_POLY, bands.length); e++) {
      const list = bands[e], row = e * BAND_W * 4;
      d[row] = list.length;
      list.forEach(([h0, h1, l], j) => { const o = row + (1 + j) * 4; d[o] = h0; d[o + 1] = h1; d[o + 2] = l; });
      this.topLoop[e] = list[0] && list[0][2] ? list[0][1] - list[0][0] : 0;
      const a = P[e], b = P[(e + 1) % P.length];
      let nx = b[1] - a[1], nz = -(b[0] - a[0]);
      const L = Math.hypot(nx, nz) || 1; nx /= L; nz /= L;
      if (((a[0] + b[0]) / 2 - c[0]) * nx + ((a[1] + b[1]) / 2 - c[1]) * nz < 0) { nx = -nx; nz = -nz; }
      fu.uEdgeO.value[e].set(nx, nz);
    }
    tex.needsUpdate = true;
    this.updateBandUniforms();
  }

  // 束の厚みが変わったら（塔が伸びる間も）、帯の深さと丸みの半径を合わせる
  updateBandUniforms() {
    const total = Math.max(this.colLen || 0, this.tVis);
    this.edgeMat.userData.uniforms.uTotal.value = total;
    const r = this.faceMat.userData.uniforms.uEdgeR.value;
    for (let e = 0; e < MAX_POLY; e++) r[e] = this.topLoop && this.topLoop[e] ? Math.min(this.topLoop[e] * total * 0.5, ROUND_CAP) : 0;
  }

  // 1枚目・2枚目は、はみ出した所に下の机がうっすら透ける
  setThinness(folds) {
    this.faceMat.userData.uniforms.uThin.value = folds === 0 ? 0.16 : folds === 1 ? 0.07 : 0;
  }

  setLayerDensity(layersPerUnit) {
    this.edgeMat.userData.uniforms.uLayersPerUnit.value = layersPerUnit;
  }

  setStaticPolyA(A) {
    const u = this.faceMat.userData.uniforms;
    const P = A && A.length >= 3 ? ccw(A) : [];
    u.uPolyN.value = Math.min(MAX_POLY, P.length);
    for (let i = 0; i < u.uPolyN.value; i++) u.uPolyA.value[i].set(P[i][0], P[i][1]);
  }

  // 折りの形を板に当てる（形が変わったときだけ作り直す）
  deform() {
    if (!this.slab || !this.poly) return;
    const f = this.fold;
    const key = f && f.line
      ? `${f.line.m[0].toFixed(5)},${f.line.m[1].toFixed(5)},${f.line.u[0].toFixed(5)},${f.line.u[1].toFixed(5)},${f.w.toFixed(5)},${f.hover.toFixed(5)},${f.phi.toFixed(4)},${this.tVis.toFixed(6)}`
      : `flat,${this.tVis.toFixed(6)}`;
    if (key === this._slabKey) return;
    this._slabKey = key;
    this.slab.geometry.dispose();
    this.slab.geometry = buildFoldGeometry(this.poly, f && f.line ? f : null, this.tVis);
  }

  // 下の塔（柱）。折っている間は、動く側の柱が下へ沈んで消える（上の板に吸い上げられる）
  updateColumns(A, B, sink) {
    const top = -this.tVis, bot = -Math.min(1e12, Math.max(this.tVis + 1e-4, this.colLen));
    const has = this.colLen > this.tVis + 1e-4;
    const key = `${has}|${top.toFixed(5)}|${bot.toFixed(3)}|${sink.toFixed(3)}|${JSON.stringify(A)}|${JSON.stringify(B)}`;
    if (key === this._colKey) return;
    this._colKey = key;
    this.colA.geometry.dispose();
    this.colB.geometry.dispose();
    this.colA.geometry = has && A?.length >= 3 ? buildPrism(A, top, bot, false, this.poly) : new THREE.BufferGeometry();
    if (has && B?.length >= 3 && sink < 0.999) {
      const drop = sink * sink * Math.min(60, this.colLen * 0.8 + 2);
      this.colB.geometry = buildPrism(B, top - drop, bot - drop * 0.2, true, this.poly);
    } else this.colB.geometry = new THREE.BufferGeometry();
  }

  // 切り落とした紙片を飛ばす。pieces は [{ poly, y, t, dir }]
  spawnPieces(list, dt0 = 0) {
    for (const p of list) {
      if (!p.poly || p.poly.length < 3 || area(p.poly) < 1e-5) continue;
      const { geo, c } = buildPieceGeometry(p.poly, p.t);
      const face = this.faceMat.clone(); face.onBeforeCompile = this.faceMat.onBeforeCompile; face.customProgramCacheKey = this.faceMat.customProgramCacheKey;
      // 紙片のふちも暗く：外周だけ自分の形にする（ほかの uniform は共有）
      const su = this.faceMat.userData.uniforms;
      face.userData = { uniforms: { ...su, uOut: { value: Array.from({ length: MAX_POLY }, () => new THREE.Vector2()) }, uOutN: { value: 0 }, uRoundK: { value: 0 } } };
      setOutline(face.userData.uniforms, ccw(p.poly));
      face.transparent = true;
      const edge = this.edgeMat.clone(); edge.onBeforeCompile = this.edgeMat.onBeforeCompile; edge.customProgramCacheKey = this.edgeMat.customProgramCacheKey; edge.userData = this.edgeMat.userData;
      edge.transparent = true;
      const mesh = new THREE.Mesh(geo, [face, edge]);
      mesh.castShadow = true;
      mesh.position.set(c[0], p.y, c[1]);
      const away = p.dir || [c[0], c[1]];
      const L = Math.hypot(away[0], away[1]) || 1;
      const sp = 0.55 + Math.random() * 0.4;
      mesh.userData = {
        v: new THREE.Vector3(away[0] / L * sp, p.up ? 0.9 + Math.random() * 0.4 : 0.15, away[1] / L * sp),
        w: new THREE.Vector3((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 5),
        life: 0, max: 1.1 + Math.random() * 0.3, mats: [face, edge], delay: dt0,
      };
      this.group.add(mesh);
      this.pieces.push(mesh);
    }
  }

  updatePieces(dt) {
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const m = this.pieces[i], u = m.userData;
      if (u.delay > 0) { u.delay -= dt; continue; }
      u.life += dt;
      u.v.y -= 3.2 * dt;
      u.v.multiplyScalar(Math.pow(0.4, dt));
      m.position.addScaledVector(u.v, dt);
      m.rotation.x += u.w.x * dt; m.rotation.y += u.w.y * dt; m.rotation.z += u.w.z * dt;
      const o = 1 - Math.max(0, (u.life - u.max * 0.55) / (u.max * 0.45));
      for (const mat of u.mats) mat.opacity = Math.max(0, o);
      if (u.life >= u.max) {
        this.group.remove(m);
        m.geometry.dispose();
        for (const mat of u.mats) mat.dispose();
        this.pieces.splice(i, 1);
      }
    }
  }

  // 正規化（紙を同じ大きさにそろえ直す）のとき、飛んでいる紙片も同じだけ動かす
  renormalizePieces(c, yShift, k) {
    for (const m of this.pieces) {
      m.position.set((m.position.x - c[0]) * k, (m.position.y - yShift) * k, (m.position.z - c[1]) * k);
      m.scale.multiplyScalar(k);
      m.userData.v.multiplyScalar(k);
    }
  }

  // 切る線（判定のあと、どこが切られるかを細い線で見せる）
  showCutLines(segments, y) {
    this.hideCutLines();
    if (!segments.length) return;
    const pts = [];
    for (const [a, b] of segments) pts.push(a[0], y, a[1], b[0], y, b[1]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const mat = new THREE.LineDashedMaterial({ color: 0x47404A, dashSize: 0.022, gapSize: 0.016, transparent: true, opacity: 0.85, depthTest: false });
    this.cutLines = new THREE.LineSegments(g, mat);
    this.cutLines.computeLineDistances();
    this.cutLines.renderOrder = 5;
    this.group.add(this.cutLines);
  }

  hideCutLines() {
    if (!this.cutLines) return;
    this.group.remove(this.cutLines);
    this.cutLines.geometry.dispose();
    this.cutLines.material.dispose();
    this.cutLines = null;
  }
}
