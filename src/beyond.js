// 祈り紙 — 宇宙の果ての先（103〜116回）と、べつの地球へのループ（117回）
//   103回：宇宙の果て（下から見ると、茶色い天井）
//   105回：宇宙は 段ボール箱の中だった（ふたが はじけて開く。箱には「うちゅう」と書いてある）
//   108回：箱は 和室に置いてあった（たたみ・ちゃぶ台・みかん・ねこ）
//   110回：ねこが じゃれてきた（ねこパンチ）
//   113回：部屋ごと たこ焼きの中だった（かつおぶしが踊る・湯気）
//   116回：空は 障子だった（ぷすっと穴があく。むこうは べつの宇宙）
//   117回：障子のむこうの べつの宇宙へ落ちていき、べつの地球の机に出る（view.js。2周目は色がちがう）
// 大きさは 105回の厚み S を1とした単位で作り、まとめて S 倍して、本物の m の世界にそのまま置く。
// 出来事は見た目だけ（ルールと判定は変えない）。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { thicknessMeters } from './game.js?v=53b82a24969bc81c';

export const BEYOND_EVENTS = [103, 105, 108, 110, 113, 116];
export const BEYOND_DUR = { 110: 4.4, 116: 4.2 };

const S = thicknessMeters(105);
const LID = 0.7, BOX = 1.1, FLOOR = -1.3;          // 箱：ふたの高さ・半分の幅・底（＝たたみ）
const WALL_H = 13.2;                                  // 和室のかべ（2.4m）
const TAKO_R = 110, TAKO_Y = 82;                      // たこ焼き（てっぺん 192）
const GRID = 2.3 * TAKO_R;                            // たこ焼き器の穴の間かく
const PLATE_Y = TAKO_Y - 0.45 * TAKO_R;               // 鉄板の上の面
const SHOJI_Y = 1536, SHOJI_HALF = 2200, PATCH = 300; // 障子（てっぺんの面）・半分の大きさ・穴のまわりの板の半分
const CAT = { x: 1.78, z: -0.98 };

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ramp = (x, a, b) => clamp((x - a) / (b - a), 0, 1);
const smooth01 = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const easeOut = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const rndGen = seed => { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; };
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...o });
const FONT = '"Mochiy Pop One", "Hiragino Maru Gothic ProN", sans-serif';

function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function texOf(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

// ------------------------------------------------------------ 絵（canvas）
// 段ボールの面（うすい段のすじ）。label があれば、マジックの手書き＋赤い「ワレモノ」
function kraftTexture(label = false, seam = false) {
  const c = canvas(512), x = c.getContext('2d');
  x.fillStyle = '#C79C64'; x.fillRect(0, 0, 512, 512);
  const r = rndGen(41);
  for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '120,84,44' : '232,200,150'},${0.05 + r() * 0.07})`; x.fillRect(r() * 512, r() * 512, 1 + r() * 3, 1 + r() * 3); }
  for (let y = 0; y < 512; y += 9) { x.fillStyle = 'rgba(110,76,38,0.05)'; x.fillRect(0, y, 512, 3); }
  if (seam) {
    // 内がわから見た ふたの合わせ目（すき間から光がもれる）と、ふちの影
    x.fillStyle = 'rgba(60,40,20,0.5)'; x.fillRect(0, 250, 512, 12);
    x.fillStyle = 'rgba(255,236,190,0.9)'; x.fillRect(0, 254, 512, 4);
    const g = x.createRadialGradient(256, 256, 120, 256, 256, 380);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(40,24,10,0.45)');
    x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  }
  if (label) {
    x.save();
    x.translate(256, 250); x.rotate(-0.06);
    x.fillStyle = '#1E1A18';
    x.font = `118px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('うちゅう', 0, 0);
    x.restore();
    // 赤いシール（ワレモノ）
    x.save(); x.translate(405, 420); x.rotate(0.08);
    x.fillStyle = '#D8432F'; x.fillRect(-78, -34, 156, 68);
    x.fillStyle = '#FFF6EC'; x.font = `36px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('ワレモノ', 0, 2);
    x.restore();
  }
  return texOf(c);
}
// 箱の中（暗い宇宙：星と、うすい星雲）
function starBoxTexture() {
  const c = canvas(512), x = c.getContext('2d'), r = rndGen(7);
  x.fillStyle = '#07060F'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 7; i++) {
    const g = x.createRadialGradient(r() * 512, r() * 512, 0, r() * 512, r() * 512, 90 + r() * 140);
    const col = ['120,70,170', '60,90,190', '190,80,140'][i % 3];
    g.addColorStop(0, `rgba(${col},0.32)`); g.addColorStop(1, `rgba(${col},0)`);
    x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  }
  for (let i = 0; i < 380; i++) { const b = r(); x.fillStyle = `rgba(255,${230 + b * 25 | 0},${200 + b * 55 | 0},${0.4 + b * 0.6})`; x.fillRect(r() * 512, r() * 512, b > 0.93 ? 2 : 1, b > 0.93 ? 2 : 1); }
  return texOf(c);
}
// 6畳のたたみ（3.6m × 2.7m を 0.9m のます 4×3 で。縁は緑）
function tatamiTexture() {
  const W = 1024, H = 768, u = W / 4, c = canvas(W, H), x = c.getContext('2d'), r = rndGen(5);
  x.fillStyle = '#2F4733'; x.fillRect(0, 0, W, H);
  const mats = [[0, 0, 2, 1], [2, 0, 2, 1], [0, 1, 1, 2], [1, 1, 2, 1], [1, 2, 2, 1], [3, 1, 1, 2]];
  for (const [mx, my, mw, mh] of mats) {
    const px = mx * u, py = my * u, pw = mw * u, ph = mh * u, horiz = mw > mh;
    const tone = 0.94 + r() * 0.1;
    x.fillStyle = `rgb(${200 * tone | 0},${194 * tone | 0},${122 * tone | 0})`;
    x.fillRect(px + 2, py + 2, pw - 4, ph - 4);
    // い草のすじ
    x.fillStyle = 'rgba(110,104,40,0.18)';
    if (horiz) for (let k = py + 6; k < py + ph - 4; k += 5) x.fillRect(px + 2, k, pw - 4, 1.5);
    else for (let k = px + 6; k < px + pw - 4; k += 5) x.fillRect(k, py + 2, 1.5, ph - 4);
    // 縁（長い辺）
    x.fillStyle = '#2F4733';
    if (horiz) { x.fillRect(px, py, pw, 9); x.fillRect(px, py + ph - 9, pw, 9); }
    else { x.fillRect(px, py, 9, ph); x.fillRect(px + pw - 9, py, 9, ph); }
  }
  return texOf(c);
}
// ふすま（白っぽい紙に、金のうすい雲。まるい引き手）
function fusumaTexture() {
  const c = canvas(256, 512), x = c.getContext('2d'), r = rndGen(19);
  x.fillStyle = '#EFE7D3'; x.fillRect(0, 0, 256, 512);
  x.strokeStyle = 'rgba(205,176,110,0.55)'; x.lineWidth = 7; x.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const cx = 40 + r() * 180, cy = 60 + i * 120 + r() * 30;
    x.beginPath(); x.arc(cx, cy, 26, Math.PI, 0); x.arc(cx + 46, cy, 20, Math.PI, 0); x.arc(cx + 84, cy, 14, Math.PI, 0); x.stroke();
  }
  x.fillStyle = '#7A5A3A'; x.beginPath(); x.arc(218, 270, 13, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#EFE7D3'; x.beginPath(); x.arc(218, 270, 7, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#6E4A2C'; x.fillRect(0, 0, 256, 10); x.fillRect(0, 502, 256, 10); x.fillRect(0, 0, 10, 512); x.fillRect(246, 0, 10, 512);
  return texOf(c);
}
// たこ焼きの生地（こんがりのムラ）
function takoTexture() {
  const c = canvas(512, 256), x = c.getContext('2d'), r = rndGen(23);
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#D49A4C'); g.addColorStop(0.6, '#C4863A'); g.addColorStop(1, '#8A5420');
  x.fillStyle = g; x.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 520; i++) {
    x.fillStyle = r() < 0.55 ? `rgba(130,74,26,${0.12 + r() * 0.22})` : `rgba(238,190,112,${0.12 + r() * 0.2})`;
    x.beginPath(); x.ellipse(r() * 512, r() * 256, 3 + r() * 14, 2 + r() * 8, r() * 3, 0, Math.PI * 2); x.fill();
  }
  return texOf(c);
}
// ソースのたれ（上はべったり、下のふちは たれる）。透明度だけを使う
function sauceAlpha() {
  const c = canvas(512, 128), x = c.getContext('2d'), r = rndGen(31);
  x.fillStyle = '#000'; x.fillRect(0, 0, 512, 128);
  x.fillStyle = '#fff'; x.fillRect(0, 0, 512, 70);
  for (let px = 0; px < 512; px += 6 + r() * 10) {
    const len = 8 + r() * 46, w = 6 + r() * 12;
    x.beginPath(); x.moveTo(px - w, 66); x.lineTo(px - w * 0.5, 70 + len * 0.7);
    x.arc(px, 70 + len * 0.7, w * 0.5, Math.PI, 0, true); x.lineTo(px + w, 66); x.fill();
  }
  return texOf(c, false);
}
// 障子紙（せんいのすじ）。hole なら、まん中に ぎざぎざの穴（透明度で、あく順番を持つ）
function shojiTexture(hole = false) {
  const N = 512, c = canvas(N), x = c.getContext('2d'), r = rndGen(hole ? 61 : 53);
  x.fillStyle = '#F8F2E4'; x.fillRect(0, 0, N, N);
  for (let i = 0; i < 260; i++) {
    x.strokeStyle = `rgba(${200 + r() * 30 | 0},${188 + r() * 30 | 0},${160 + r() * 30 | 0},${0.25 + r() * 0.3})`;
    x.lineWidth = 0.8 + r();
    const px = r() * N, py = r() * N, a = r() * Math.PI, l = 6 + r() * 26;
    x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a + 0.6) * l * 0.5, py + Math.sin(a + 0.6) * l * 0.5, px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
  }
  if (hole) {
    const img = x.getImageData(0, 0, N, N), d = img.data, R = N * 0.42;
    const ph = [r() * 6, r() * 6, r() * 6];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const dx = i - N / 2, dy = j - N / 2, dist = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
      const jag = 1 + 0.16 * Math.sin(7 * th + ph[0]) + 0.09 * Math.sin(13 * th + ph[1]) + 0.05 * Math.sin(29 * th + ph[2]);
      d[(j * N + i) * 4 + 3] = clamp(dist / (R * jag), 0, 1) * 255;
    }
    x.putImageData(img, 0, 0);
    // 破れたふちは 少し黄ばむ
  }
  return texOf(c);
}
// やわらかい丸（湯気・光）
function softDot(col = '255,255,255') {
  const c = canvas(128), x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, `rgba(${col},0.9)`); g.addColorStop(0.35, `rgba(${col},0.35)`); g.addColorStop(1, `rgba(${col},0)`);
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return texOf(c);
}

// ------------------------------------------------------------ 形
// 球の上の点（緯度 lat：0 がてっぺん、経度 lon）
const onSphere = (lat, lon, rad = 1) => V(Math.sin(lat) * Math.cos(lon) * rad, Math.cos(lat) * rad, Math.sin(lat) * Math.sin(lon) * rad);

// たこ焼きを まとめて作る（半径1の玉を specs の数だけ。ソース・マヨ・青のり・かつおぶし）
//   描く回数を減らすため、玉・ソース・青のりは InstancedMesh、マヨは1つの形、かつおぶしは色ごとの InstancedMesh にする
//   specs: [{ pos:[x,y,z], scale, rotY, seed, flakes }]。update(t) で かつおぶしが踊る
function makeTakoyakiSet(m, specs) {
  const g = new THREE.Group(), n = specs.length;
  const balls = new THREE.InstancedMesh(m.ballGeo, m.ball, n);
  const sauces = new THREE.InstancedMesh(m.sauceGeo, m.sauce, n);
  const nori = new THREE.InstancedMesh(m.noriGeo, m.nori, n * 90);
  const mayoGeos = [], items = [], perColor = m.flakes.map(() => 0);
  const d = new THREE.Object3D(), tmp = new THREE.Matrix4();
  specs.forEach((sp, bi) => {
    const r = rndGen(sp.seed);
    const ballM = new THREE.Matrix4().compose(V(...sp.pos), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), sp.rotY), V(sp.scale, sp.scale, sp.scale));
    balls.setMatrixAt(bi, ballM);
    sauces.setMatrixAt(bi, tmp.multiplyMatrices(ballM, new THREE.Matrix4().makeRotationY(r() * 6)));
    // マヨネーズ（ジグザグ3本）
    for (let k = 0; k < 3; k++) {
      const pts = [], lon0 = r() * 6;
      for (let i = 0; i <= 12; i++) {
        const s = i / 12;
        pts.push(onSphere(0.15 + 0.62 * Math.abs(((s * 3) % 2) - 1) * 0.9 + (k - 1) * 0.1, lon0 + (s - 0.5) * 1.6 + (k - 1) * 0.55, 1.03));
      }
      mayoGeos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.028, 6).applyMatrix4(ballM));
    }
    // 青のり
    for (let i = 0; i < 90; i++) {
      const p = onSphere(r() * 0.95, r() * Math.PI * 2, 1.036);
      d.position.copy(p); d.quaternion.identity(); d.lookAt(p.clone().multiplyScalar(2)); d.rotateZ(r() * 6); d.scale.setScalar(0.6 + r() * 0.9); d.updateMatrix();
      nori.setMatrixAt(bi * 90 + i, tmp.multiplyMatrices(ballM, d.matrix));
    }
    // かつおぶし（根もとを球の上に置いて、ゆらゆら踊る）
    for (let i = 0; i < sp.flakes; i++) {
      const piv = new THREE.Object3D();
      const lat = 0.08 + r() * 0.62, lon = r() * Math.PI * 2;
      piv.position.copy(onSphere(lat, lon, 1.03));
      piv.lookAt(piv.position.clone().multiplyScalar(2));
      piv.rotateX(Math.PI / 2);
      const leaf = new THREE.Object3D();
      leaf.position.y = 0.11; leaf.rotation.y = r() * 6;
      const c = i % m.flakes.length;
      items.push({ ballM, piv, leaf, c, k: perColor[c]++, u: { ph: r() * 6.28, sp: 2.2 + r() * 2.6, amp: 0.25 + r() * 0.35, base: piv.quaternion.clone() } });
    }
  });
  g.add(balls, sauces, nori);
  g.add(new THREE.Mesh(mergeGeometries(mayoGeos), m.mayo));
  mayoGeos.forEach(x => x.dispose());
  const flakeMeshes = m.flakes.map((fm, c) => new THREE.InstancedMesh(m.flakeGeo, fm, Math.max(1, perColor[c])));
  flakeMeshes.forEach((f, c) => { f.count = perColor[c]; if (perColor[c]) g.add(f); });
  const M = new THREE.Matrix4();
  const place = (t, dance) => {
    for (const it of items) {
      const u = it.u;
      it.piv.quaternion.copy(u.base);
      if (dance) {
        it.piv.rotateX(Math.sin(t * u.sp + u.ph) * u.amp);
        it.piv.rotateZ(Math.sin(t * u.sp * 0.73 + u.ph * 1.7) * u.amp * 0.7);
        it.leaf.scale.y = 1 + Math.sin(t * u.sp * 1.3 + u.ph) * 0.18;
      }
      it.piv.updateMatrix(); it.leaf.updateMatrix();
      flakeMeshes[it.c].setMatrixAt(it.k, M.multiplyMatrices(it.ballM, it.piv.matrix).multiply(it.leaf.matrix));
    }
    for (const f of flakeMeshes) f.instanceMatrix.needsUpdate = true;
  };
  place(0, false);
  return { group: g, update: t => place(t, true) };
}

// 面ごとに材料が分かれた箱の形を、同じ材料の面どうしで1つの組にする（6回→2回で描ける）。見えない材料の面は消す
function regroup(geo, mats) {
  const uniq = [...new Set(mats.filter(m => m.visible !== false))];
  const idx = geo.index.array, out = [], groups = [];
  for (const m of uniq) {
    const start = out.length;
    for (const g of geo.groups) if (mats[g.materialIndex] === m) for (let i = g.start; i < g.start + g.count; i++) out.push(idx[i]);
    groups.push([start, out.length - start, uniq.indexOf(m)]);
  }
  geo.setIndex(out); geo.clearGroups();
  for (const [a, n, k] of groups) geo.addGroup(a, n, k);
  return uniq;
}

// 動かない部品を、材料ごとに1つの形にまとめる（描く回数を減らす）。skip の物と、その下は そのまま
function bakeStatic(group, skip = []) {
  const skipSet = new Set(skip), byMat = new Map(), drop = [];
  group.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material)) return;
    for (let p = o; p && p !== group; p = p.parent) if (skipSet.has(p)) return;
    const src = o.geometry;
    if (!src.attributes.normal || !src.attributes.uv) return;
    const geo = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv']) geo.setAttribute(k, src.attributes[k].clone());
    geo.setIndex(src.index ? src.index.clone() : Array.from({ length: src.attributes.position.count }, (_, i) => i));
    const rel = new THREE.Matrix4();
    for (let p = o; p && p !== group; p = p.parent) { p.updateMatrix(); rel.premultiply(p.matrix); }
    geo.applyMatrix4(rel);
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(geo);
    drop.push(o);
  });
  for (const o of drop) o.parent.remove(o);
  for (const [m, list] of byMat) {
    group.add(new THREE.Mesh(mergeGeometries(list), m));
    list.forEach(x => x.dispose());
  }
}

// すわった ねこ（茶トラ）。前を +z。頭・右の前足・しっぽは動かせる
function makeCat() {
  const orange = mat('#E79B4C', { roughness: 0.9 }), white = mat('#FBF3E6', { roughness: 0.9 }), pink = mat('#F2A0A6', { roughness: 0.7 });
  const dark = mat('#2A2220', { roughness: 0.35 }), stripe = mat('#C9742E', { roughness: 0.9 });
  const sph = new THREE.SphereGeometry(1, 28, 20);
  const put = (parent, geo, m, p, s, r = [0, 0, 0]) => { const o = new THREE.Mesh(geo, m); o.position.set(...p); o.scale.set(...s); o.rotation.set(...r); parent.add(o); return o; };
  const root = new THREE.Group();
  put(root, sph, orange, [0, 0.72, -0.05], [0.66, 0.78, 0.74]);          // からだ
  put(root, sph, orange, [0.42, 0.34, -0.12], [0.36, 0.34, 0.5]);        // こし（右）
  put(root, sph, orange, [-0.42, 0.34, -0.12], [0.36, 0.34, 0.5]);       // こし（左）
  put(root, sph, white, [0, 0.82, 0.38], [0.42, 0.56, 0.34]);            // むね
  for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) put(root, sph, stripe, [sx * 0.6, 0.62 + k * 0.2, -0.12 - k * 0.05], [0.09, 0.05, 0.34], [0, 0, sx * 0.25]);
  put(root, sph, white, [0.3, 0.06, 0.5], [0.16, 0.08, 0.2]);            // 足先（右うしろ）
  put(root, sph, white, [-0.3, 0.06, 0.5], [0.16, 0.08, 0.2]);
  // 左の前足（動かない）
  put(root, new THREE.CylinderGeometry(0.12, 0.13, 0.78, 12), orange, [-0.22, 0.39, 0.42], [1, 1, 1]);
  put(root, sph, white, [-0.22, 0.04, 0.48], [0.16, 0.08, 0.19]);
  // 右の前足（肩から回す）
  const paw = new THREE.Group(); paw.position.set(0.22, 0.92, 0.38); root.add(paw);
  put(paw, new THREE.CylinderGeometry(0.12, 0.13, 0.86, 12), orange, [0, -0.45, 0.02], [1, 1, 1]);
  put(paw, sph, white, [0, -0.88, 0.07], [0.16, 0.08, 0.19]);
  // 頭
  const head = new THREE.Group(); head.position.set(0, 1.42, 0.16); root.add(head);
  put(head, sph, orange, [0, 0.26, 0.02], [0.56, 0.48, 0.5]);
  for (const sx of [-1, 1]) {
    put(head, new THREE.ConeGeometry(0.2, 0.36, 14), orange, [sx * 0.32, 0.72, -0.02], [1, 1, 0.7], [0, 0, -sx * 0.32]);
    put(head, new THREE.ConeGeometry(0.12, 0.24, 12), pink, [sx * 0.31, 0.69, 0.04], [1, 1, 0.5], [0, 0, -sx * 0.32]);
    put(head, sph, white, [sx * 0.12, 0.1, 0.42], [0.17, 0.13, 0.13]);   // ほお
    put(head, sph, dark, [sx * 0.2, 0.33, 0.43], [0.085, 0.11, 0.05]);  // 目
    put(head, sph, white, [sx * 0.2 + 0.03, 0.37, 0.475], [0.025, 0.03, 0.01]);
    put(head, sph, stripe, [sx * 0.14, 0.62, 0.22], [0.05, 0.12, 0.05], [0.4, 0, sx * 0.3]);
  }
  put(head, sph, pink, [0, 0.19, 0.53], [0.06, 0.045, 0.04]);           // 鼻
  // しっぽ（根もとで ゆらす）
  const tail = new THREE.Group(); tail.position.set(0, 0.22, -0.7); root.add(tail);
  const tc = new THREE.CatmullRomCurve3([V(0, 0, 0), V(0.25, -0.12, -0.25), V(0.7, -0.16, -0.1), V(0.95, -0.15, 0.3), V(0.9, -0.1, 0.62)]);
  put(tail, new THREE.TubeGeometry(tc, 40, 0.1, 10), orange, [0, 0, 0], [1, 1, 1]);
  root.userData = { head, paw, tail };
  // 動かない部品は材料ごとにまとめる（頭・前足は それぞれの中で）
  bakeStatic(root, [head, paw, tail]);
  bakeStatic(head);
  bakeStatic(paw);
  return root;
}

// ------------------------------------------------------------ 本体
export class Beyond {
  constructor(world) {
    this.world = world;
    this.root = new THREE.Group();
    this.root.scale.setScalar(S);
    this.root.visible = false;
    world.scene.add(this.root);
    this.t = 0;
    this.ev = null;
    this.flapK = 0; this.flapV = 0; this.flapOpen = false;
    this.holeK = 0; this.holeOpen = false;
    this.labelDrawn = false;
    this._buildBox();
    this._buildRoom();
    this._buildTako();
    this._buildShoji();
    this.root.traverse(o => { o.frustumCulled = false; });
    this.base = { sun: world.sun.intensity, hemiSky: world.hemi.color.clone(), hemiGround: world.hemi.groundColor.clone() };
  }

  // ---------------------------------------------------------- 段ボール箱
  _buildBox() {
    const g = this.box = new THREE.Group();
    this.root.add(g);
    this.kraft = mat('#FFFFFF', { map: kraftTexture(false) });
    this.kraftLabel = mat('#FFFFFF', { map: kraftTexture(false) });
    const inner = mat('#9C7448', { side: THREE.DoubleSide });
    const none = new THREE.MeshBasicMaterial({ visible: false });
    const H = LID - FLOOR;
    const bodyGeo = new THREE.BoxGeometry(BOX * 2, H, BOX * 2);
    const body = new THREE.Mesh(bodyGeo, regroup(bodyGeo, [this.kraft, this.kraft, none, this.kraft, this.kraftLabel, this.kraft]));
    body.position.y = FLOOR + H / 2;
    g.add(body);
    // ふちの厚み（段の断面）
    const rimMat = mat('#E2C595');
    for (const [w, d, x, z] of [[BOX * 2, 0.05, 0, BOX - 0.025], [BOX * 2, 0.05, 0, -BOX + 0.025], [0.05, BOX * 2, BOX - 0.025, 0], [0.05, BOX * 2, -BOX + 0.025, 0]]) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, d), rimMat); rim.position.set(x, LID + 0.004, z); g.add(rim);
    }
    // 中（上から見ると暗い宇宙）
    this.boxFill = new THREE.Mesh(new THREE.BoxGeometry(BOX * 2 - 0.06, H - 0.04, BOX * 2 - 0.06), new THREE.MeshBasicMaterial({ map: starBoxTexture(), side: THREE.BackSide }));
    this.boxFill.position.y = FLOOR + H / 2 - 0.01;
    g.add(this.boxFill);
    // 中から見た かべと天井（103回のワイプだけ）
    const shellWall = new THREE.MeshBasicMaterial({ color: '#A2814F', map: kraftTexture(false), side: THREE.BackSide });
    const shellLid = new THREE.MeshBasicMaterial({ color: '#C6A26C', map: kraftTexture(false, true), side: THREE.BackSide });
    // ふた（厚み 0.03）より少し下を天井にする（重なると、ふたの裏の暗い面が見える）
    const shellGeo = new THREE.BoxGeometry(BOX * 2 - 0.04, H - 0.1, BOX * 2 - 0.04);
    this.boxShell = new THREE.Mesh(shellGeo, regroup(shellGeo, [shellWall, shellWall, shellLid, shellWall, shellWall, shellWall]));
    this.boxShell.position.y = FLOOR + (H - 0.1) / 2;
    g.add(this.boxShell);
    // ふた4まい（ちょうつがいは上のふち。0＝とじた、1＝開いて外へたれる）
    this.flaps = [];
    const flapGeoL = new THREE.BoxGeometry(BOX * 2, 0.03, BOX), flapGeoS = new THREE.BoxGeometry(BOX, 0.03, BOX * 2 - 0.08);
    const flapMats = [this.kraft, this.kraft, this.kraft, inner, this.kraft, this.kraft];
    regroup(flapGeoL, flapMats);
    const flapUniq = regroup(flapGeoS, flapMats);
    const tapeMat = mat('#E9D7A6', { roughness: 0.3, transparent: true, opacity: 0.88 });
    const mk = (geo, pos, axis, sign, off, long, y) => {
      const piv = new THREE.Group(); piv.position.set(...pos); g.add(piv);
      const f = new THREE.Mesh(geo, flapUniq);
      f.position.set(...off); f.position.y = y; piv.add(f);
      if (long) {
        // ちぎれたガムテープ（ふたの先に半分ずつ）
        const tape = new THREE.Mesh(new THREE.BoxGeometry(BOX * 2 + 0.02, 0.035, 0.2), tapeMat);
        tape.position.set(off[0], y + 0.002, off[2] + sign * (BOX / 2 - 0.1) * -1); piv.add(tape);
      }
      this.flaps.push({ piv, axis, sign, long });
    };
    // 長いふた（±z のふち）は上、短いふた（±x）は下
    mk(flapGeoL, [0, LID, BOX], 'x', 1, [0, 0, -BOX / 2], true, 0.032);
    mk(flapGeoL, [0, LID, -BOX], 'x', -1, [0, 0, BOX / 2], true, 0.032);
    mk(flapGeoS, [BOX, LID, 0], 'z', -1, [-BOX / 2, 0, 0], false, 0.0);
    mk(flapGeoS, [-BOX, LID, 0], 'z', 1, [BOX / 2, 0, 0], false, 0.0);
    bakeStatic(g, [this.boxFill, this.boxShell, ...this.flaps.map(f => f.piv)]);
  }
  _setFlaps(k) {
    for (const f of this.flaps) {
      // 長いふたは ななめ外へ、短いふたは かべにそって下へたれる（ねこの前足が見えるように）
      const a = Math.min(3.06, (f.long ? 1.95 : 2.95) * k);
      if (f.axis === 'x') f.piv.rotation.set(f.sign * a, 0, 0);
      else f.piv.rotation.set(0, 0, f.sign * a);
    }
  }

  // ---------------------------------------------------------- 和室
  _buildRoom() {
    const g = this.room = new THREE.Group();
    this.root.add(g);
    const x0 = -12, x1 = 8, z0 = -11, z1 = 4, W = x1 - x0, D = z1 - z0;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat('#FFFFFF', { map: tatamiTexture(), roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set((x0 + x1) / 2, FLOOR, (z0 + z1) / 2);
    g.add(floor);
    const wallM = mat('#D9C39B', { roughness: 0.98 }), wood = mat('#8A6440', { roughness: 0.7 });
    const box = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
    const yc = FLOOR + WALL_H / 2;
    box(W + 1, WALL_H, 0.5, (x0 + x1) / 2, yc, z0 - 0.25, wallM);     // おく
    box(0.5, WALL_H, D, x0 - 0.25, yc, (z0 + z1) / 2, wallM);         // 左
    box(0.5, WALL_H, D, x1 + 0.25, yc, (z0 + z1) / 2, wallM);         // 右
    // 柱・長押・かもい
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [x0, -3.5], [x1, -3.5]]) box(0.7, WALL_H, 0.7, x, yc, z, wood);
    box(W, 0.55, 0.3, (x0 + x1) / 2, FLOOR + 9.9, z0 + 0.1, wood);
    box(0.3, 0.55, D, x0 + 0.1, FLOOR + 9.9, (z0 + z1) / 2, wood);
    box(0.3, 0.55, D, x1 - 0.1, FLOOR + 9.9, (z0 + z1) / 2, wood);
    // おくの ふすま4まい
    const fus = mat('#FFFFFF', { map: fusumaTexture(), roughness: 0.95 });
    for (let i = 0; i < 4; i++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(W / 4, 9.6), fus);
      p.position.set(x0 + W / 8 + i * W / 4, FLOOR + 4.8, z0 + 0.02 + (i % 2) * 0.12);
      g.add(p);
    }
    // ちゃぶ台・みかん・湯のみ・ざぶとん
    const tbl = new THREE.Group(); tbl.position.set(-5.6, FLOOR, -5.4); g.add(tbl);
    const tw = mat('#704628', { roughness: 0.55 });
    const top = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.2, 40), tw); top.position.y = 1.85; tbl.add(top);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.6; const l = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.75, 0.26), tw); l.position.set(Math.cos(a) * 1.35, 0.88, Math.sin(a) * 1.35); tbl.add(l); }
    const mik = mat('#F28A1E', { roughness: 0.75 }), leaf = mat('#3F7A2E', { roughness: 0.8 });
    for (const [x, z] of [[0.3, 0.2], [0.75, -0.15], [0.62, 0.52]]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 14), mik); m.scale.y = 0.82; m.position.set(x, 1.95 + 0.25, z); tbl.add(m);
      const lf = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 6), leaf); lf.scale.set(1.4, 0.4, 0.8); lf.position.set(x + 0.05, 2.45, z); tbl.add(lf);
    }
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.21, 0.55, 20), mat('#5F7F5B', { roughness: 0.4 })); cup.position.set(-0.7, 1.95 + 0.27, -0.3); tbl.add(cup);
    const tea = new THREE.Mesh(new THREE.CircleGeometry(0.22, 20), mat('#8E9A3A', { roughness: 0.2 })); tea.rotation.x = -Math.PI / 2; tea.position.set(-0.7, 2.47, -0.3); tbl.add(tea);
    const zab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.45, 2.6), mat('#9E3B4B', { roughness: 0.9 })); zab.position.set(-1.2, FLOOR + 0.22, -2.2); zab.rotation.y = 0.3; g.add(zab);
    // ねこ（箱のよこで、紙の塔を見上げる）
    this.cat = makeCat();
    this.cat.position.set(CAT.x, FLOOR, CAT.z);
    this.cat.rotation.y = Math.atan2(-CAT.x, -CAT.z);
    this.cat.scale.setScalar(1.15);
    g.add(this.cat);
    bakeStatic(g, [this.cat]);
  }

  // ---------------------------------------------------------- たこ焼き器
  _buildTako() {
    const g = this.tako = new THREE.Group();
    this.root.add(g);
    const m = {
      ballGeo: new THREE.SphereGeometry(1, 64, 40), ball: (() => { const t = takoTexture(); return mat('#FFFFFF', { map: t, roughness: 0.72, emissive: '#FFFFFF', emissiveMap: t, emissiveIntensity: 0.32 }); })(),
      sauceGeo: new THREE.SphereGeometry(1.012, 64, 24, 0, Math.PI * 2, 0, 1.2),
      sauce: mat('#43200F', { roughness: 0.28, alphaMap: sauceAlpha(), alphaTest: 0.5 }),
      mayo: mat('#F7F0DA', { roughness: 0.45, emissive: '#F7F0DA', emissiveIntensity: 0.3 }),
      noriGeo: new THREE.CircleGeometry(0.022, 5), nori: mat('#3D6A22', { roughness: 0.9, side: THREE.DoubleSide }),
      flakeGeo: (() => {
        const geo = new THREE.PlaneGeometry(0.26, 0.2, 8, 4), p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, Math.sin(x * 9) * 0.03 + (y + 0.1) * (y + 0.1) * 0.9); }
        geo.computeVertexNormals();
        return geo;
      })(),
      flakes: ['#E2A58A', '#D99278', '#EBBDA3', '#C98066'].map(c => mat(c, { roughness: 0.9, side: THREE.DoubleSide, emissive: c, emissiveIntensity: 0.3 })),
    };
    const specs = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const center = i === 0 && j === 0;
      specs.push({ pos: [i * GRID, TAKO_Y - (center ? 0 : 4), j * GRID], scale: TAKO_R * (center ? 1 : 0.94 + ((i * 7 + j * 3) & 3) * 0.02), rotY: (i * 3 + j) * 0.9, seed: 11 + (i + 1) * 3 + (j + 1), flakes: center ? 22 : 9 });
    }
    this.takoSet = makeTakoyakiSet(m, specs);
    g.add(this.takoSet.group);
    // 鉄板と穴
    const iron = mat('#2C2A29', { roughness: 0.55, metalness: 0.35 });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(GRID * 3 + 70, 46, GRID * 3 + 70), iron);
    plate.position.y = PLATE_Y - 23; g.add(plate);
    const ringGeo = new THREE.TorusGeometry(TAKO_R * 0.93, 7, 8, 48);
    const ringMat = mat('#1A1817', { roughness: 0.6, metalness: 0.3 });
    for (const b of specs) { const r = new THREE.Mesh(ringGeo, ringMat); r.rotation.x = Math.PI / 2; r.position.set(b.pos[0], PLATE_Y + 1, b.pos[2]); g.add(r); }
    // 屋台の台（木）と、赤いちょうちん
    const wood = mat('#A87447', { roughness: 0.75 });
    const half = GRID * 1.5 + 35, rimW = 90;
    for (const [w, d, x, z] of [[half * 2 + rimW * 2, rimW, 0, half + rimW / 2], [half * 2 + rimW * 2, rimW, 0, -half - rimW / 2], [rimW, half * 2, half + rimW / 2, 0], [rimW, half * 2, -half - rimW / 2, 0]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, 60, d), wood); b.position.set(x, PLATE_Y - 30, z); g.add(b);
    }
    this.lanterns = [];
    const lanMat = new THREE.MeshStandardMaterial({ color: '#E2452E', emissive: '#FF4A26', emissiveIntensity: 1.4, roughness: 0.8 });
    const capMat = mat('#1E1A18');
    const glowTex = softDot('255,150,90');
    for (const x of [-420, 430]) {
      const lan = new THREE.Group(); lan.position.set(x, PLATE_Y + 330, -half - 140);
      const body = new THREE.Mesh(new THREE.SphereGeometry(70, 24, 16), lanMat); body.scale.y = 1.25; lan.add(body);
      for (const y of [-86, 86]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(40, 40, 14, 20), capMat); c.position.y = y; lan.add(c); }
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 }));
      glow.scale.setScalar(520); lan.add(glow);
      g.add(lan); this.lanterns.push(lan);
    }
    // 湯気（まん中のたこ焼きから）
    this.steamTex = softDot('255,250,240');
    this.steam = [];
    for (let i = 0; i < 7; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.steamTex, transparent: true, depthWrite: false, opacity: 0 }));
      s.userData = { ph: i / 7, x: (i % 3 - 1) * 40, z: ((i * 2) % 3 - 1) * 40 };
      g.add(s); this.steam.push(s);
    }
    bakeStatic(g, [this.takoSet.group, ...this.lanterns]);
  }

  // ---------------------------------------------------------- 障子（空）
  _buildShoji() {
    const g = this.shoji = new THREE.Group();
    g.position.y = SHOJI_Y;
    this.root.add(g);
    const paperTex = shojiTexture(false);
    paperTex.wrapS = paperTex.wrapT = THREE.RepeatWrapping;
    const paper = (w, d, x, z) => {
      const t = paperTex.clone(); t.needsUpdate = true; t.repeat.set(w / (PATCH * 2), d / (PATCH * 2));
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: '#FFF3DA', map: t, transparent: true, opacity: 0.94, side: THREE.DoubleSide, depthWrite: false }));
      p.rotation.x = -Math.PI / 2; p.position.set(x, 0, z); g.add(p); return p;
    };
    const L = SHOJI_HALF, P = PATCH;
    paper(L * 2, L - P, 0, -(L + P) / 2);
    paper(L * 2, L - P, 0, (L + P) / 2);
    paper(L - P, P * 2, -(L + P) / 2, 0);
    paper(L - P, P * 2, (L + P) / 2, 0);
    // 穴のあく所（透明度の順に ぬける）
    this.holeMat = new THREE.MeshBasicMaterial({ color: '#FFF3DA', map: shojiTexture(true), transparent: true, opacity: 0.94, alphaTest: 0.002, side: THREE.DoubleSide, depthWrite: false });
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(P * 2, P * 2), this.holeMat);
    patch.rotation.x = -Math.PI / 2; g.add(patch);
    // 破れて めくれた紙（6まい）
    this.tears = [];
    const tearGeo = new THREE.BufferGeometry();
    tearGeo.setAttribute('position', new THREE.Float32BufferAttribute([-26, 0, 0, 26, 0, 0, 0, 0, 64], 3));
    tearGeo.computeVertexNormals();
    const tearMat = new THREE.MeshBasicMaterial({ color: '#FFF0D2', side: THREE.DoubleSide });
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + 0.3;
      // 根もとは穴のふち、先は穴のまん中を向く（塔に押されて上へめくれる）
      const piv = new THREE.Group(); piv.position.set(Math.cos(a) * 92, 2, Math.sin(a) * 92); piv.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
      const tr = new THREE.Mesh(tearGeo, tearMat); tr.scale.set(0.8 + (i % 3) * 0.25, 1, 0.8 + ((i + 1) % 3) * 0.3); piv.add(tr);
      g.add(piv); this.tears.push(piv);
    }
    // 組子（木の格子。上の面に）。むこうがわは暗い宇宙なので、光に頼らない色にする
    const wood = new THREE.MeshBasicMaterial({ color: '#A98458' });
    const cw = 280, ch = 360;
    // 穴（塔）が ますのまん中に来るように、桟は ±cw/2 から並べる
    for (let k = -8; k <= 7; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(16, 22, L * 2), wood); b.position.set(cw / 2 + k * cw, 11, 0); g.add(b); }
    for (let k = -6; k <= 5; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(L * 2, 22, 16), wood); b.position.set(0, 11, ch / 2 + k * ch); g.add(b); }
    for (const [w, d, x, z] of [[L * 2, 120, 0, L], [L * 2, 120, 0, -L], [120, L * 2, L, 0], [120, L * 2, -L, 0]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, 40, d), wood); b.position.set(x, 18, z); g.add(b);
    }
    // 穴から もれる光
    this.holeGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot('255,214,150'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    this.holeGlow.position.y = 30; this.holeGlow.scale.setScalar(520);
    g.add(this.holeGlow);
    bakeStatic(g, [patch, ...this.tears]);
  }

  reset() {
    this.ev = null;
    this.flapK = 0; this.flapV = 0; this.flapOpen = false;
    this.holeK = 0; this.holeOpen = false;
  }

  // 出来事（ワイプが出た瞬間）
  trigger(f) {
    this.ev = { f, t0: this.t };
    if (f === 105) { this.flapK = Math.min(this.flapK, 0.25); this.flapV = 0; this.flapOpen = true; }
    if (f === 116) { this.holeK = 0; this.holeOpen = true; }
  }
  get age() { return this.ev ? this.t - this.ev.t0 : 0; }

  // ワイプのカメラ（本物の m）
  shot(f, t, paperX, paperZ) {
    const at = (x, y, z) => V(paperX + x * S, y * S, paperZ + z * S);
    const drift = 1 - 0.07 * smooth01(t / 4);
    const mk = (c, l, fov) => {
      const look = at(...l), cam = at(l[0] + (c[0] - l[0]) * drift, l[1] + (c[1] - l[1]) * drift, l[2] + (c[2] - l[2]) * drift);
      const d = cam.distanceTo(look);
      return { cam, look, fov, near: d * 0.01, far: d * 120, needlePx: 1.8 };
    };
    switch (f) {
      case 103: return mk([0.66, 0.24, 0.86], [-0.05, 0.62, -0.15], 58);
      case 105: return mk([3.3, 2.15, 3.9], [0, 0.3, 0], 46);
      case 108: return mk([5.2, 6.4, 3.4], [-3.2, -0.2, -5.2], 62);
      case 110: return mk([2.05, 1.55, 2.6], [0.8, 0.95, -0.5], 50);
      case 113: return mk([310, 300, 380], [0, 150, 0], 44);
      case 116: return mk([330, SHOJI_Y + 150, 470], [0, SHOJI_Y + 70, 0], 50);
    }
    return null;
  }

  // 毎フレーム（ワイプを描くときは dt＝0）
  update(dt, st) {
    if (dt > 0) this.t += dt;
    const w = st.folds;
    const on = w > 102.4 && w < 117.2;
    this.root.visible = on;
    const world = this.world;
    if (!on) {
      // ほかの回は、空と光をそのまま
      world.sun.intensity = this.base.sun;
      world.hemi.color.copy(this.base.hemiSky); world.hemi.groundColor.copy(this.base.hemiGround);
      return;
    }
    if (!this.labelDrawn && document.fonts?.check?.(`40px ${FONT}`) !== false) {
      this.kraftLabel.map = kraftTexture(true); this.kraftLabel.needsUpdate = true; this.labelDrawn = true;
    }
    this.root.position.set(st.paperX, 0, st.paperZ);
    const top = Math.pow(2, w - 105);           // 塔のてっぺん（S）
    const camY = st.camPos.y / S;
    // どこにいるか：箱の中（宇宙）→ 和室 → たこ焼きの屋台（夜）→ 障子のむこう（べつの宇宙）
    const kIn = ramp(w, 104.3, 104.7) * (1 - ramp(w, 112.45, 112.75));
    const kNight = ramp(w, 112.45, 112.75) * (1 - ramp(w, 115.45, 115.7));
    const kNew = ramp(w, 115.45, 115.7);
    const su = world.sky.material.uniforms;
    const mixCol = (base, inC, nightC, newC) => base.clone().lerp(new THREE.Color(inC), kIn).lerp(new THREE.Color(nightC), kNight).lerp(new THREE.Color(newC), kNew);
    su.uHorizon.value.copy(mixCol(su.uHorizon.value, '#4E3A2A', '#1E2346', '#1A0D2E'));
    su.uZenith.value.copy(mixCol(su.uZenith.value, '#7A6149', '#0A0C22', '#05030D'));
    su.uNebula.value = su.uNebula.value * (1 - kIn - kNight) * (1 - kNew) + kNew * 0.85;
    // 星は いちばん手前に描かれるので、箱の中を見るワイプ・部屋・夜の屋台では消す
    const inBoxWipe = !!st.wipe && st.camPos.y / S < LID - 0.02;
    world.starMat.uniforms.uOpacity.value *= (1 - kIn - kNight) * (inBoxWipe ? 0 : 1);
    world.scene.fog.color.copy(su.uHorizon.value);
    // 夜の屋台は、裸電球の暖かい明かり
    world.hemi.intensity = world.hemi.intensity * (1 - kIn - kNight) + kIn * 0.95 + kNight * 0.9;
    world.hemi.color.copy(this.base.hemiSky).lerp(new THREE.Color('#FFE6C4'), kIn).lerp(new THREE.Color('#FFD7A8'), kNight);
    world.hemi.groundColor.copy(this.base.hemiGround).lerp(new THREE.Color('#8A6A40'), kIn).lerp(new THREE.Color('#6A3A26'), kNight);
    world.sun.intensity = this.base.sun * (1 - 0.15 * kNight);

    // 見える物
    const inBox = camY < LID - 0.02;
    this.box.visible = w < 114.5;
    this.boxFill.visible = !inBox;
    this.boxShell.visible = inBox && !!st.wipe;
    // 箱の中・たこ焼きの中からは、外の物を見せない（裏から見えてしまう）
    // 見えない物は描かない：たこ焼きの外からは中の和室と箱、障子の上からは下のたこ焼き、たこ焼きの所からは遠い障子
    const aboveShoji = camY > SHOJI_Y + 2;
    this.tako.visible = w > 112.2 && camY > TAKO_Y + TAKO_R * 0.97 && !aboveShoji;
    const outsideTako = camY > TAKO_Y + TAKO_R * 0.97;
    this.box.visible = w < 114.5 && !outsideTako;
    this.room.visible = !inBox && w > 104.2 && w < 114.5 && !outsideTako;
    this.shoji.visible = w > 113.6;

    // ふた：塔がふたを通りすぎたら、はじけて開く（ばね）
    if (top > LID - 0.05 && !this.flapOpen) { this.flapOpen = true; this.flapV = 0; }
    if (top < LID - 0.2) { this.flapOpen = false; this.flapK = 0; this.flapV = 0; }
    if (dt > 0) {
      const target = this.flapOpen ? 1 : 0;
      this.flapV += ((target - this.flapK) * 120 - this.flapV * 9) * dt;
      this.flapK += this.flapV * dt;
    }
    this._setFlaps(clamp(this.flapK, 0, 1.12));

    // ねこ：塔のてっぺんを見上げる。110回はねこパンチ
    const cu = this.cat.userData, tt = this.t;
    const headPitch = clamp(Math.atan2(Math.min(top, 30) - (FLOOR + 2.0), Math.hypot(CAT.x, CAT.z)) * 0.8, -0.2, 0.75);
    cu.head.rotation.set(-headPitch + Math.sin(tt * 0.7) * 0.03, Math.sin(tt * 0.45) * 0.08, Math.sin(tt * 1.1) * 0.04);
    cu.tail.rotation.set(0, Math.sin(tt * 1.6) * 0.35, Math.sin(tt * 2.3) * 0.1);
    let pawX = 0, pawZ = 0, pawLen = 1;
    const ev = this.ev, age = this.age;
    if (ev && ev.f === 110 && age < 3.6) {
      // 0.5 秒ごとに、上げて → ななめに はたく（3回）
      const k = age - 0.35;
      if (k > 0 && k < 2.6) {
        const ph = (k % 0.85) / 0.85;
        const up = ph < 0.45 ? easeOut(ph / 0.45) : 1 - smooth01((ph - 0.45) / 0.4);
        pawX = -2.7 * up;
        pawZ = (ph < 0.45 ? 0.35 : 0.35 - 1.1 * smooth01((ph - 0.45) / 0.25)) * up;
        pawLen = 1 + 0.75 * up;   // 前足が のびる
        cu.head.rotation.x -= 0.12 * up;
      }
    }
    cu.paw.rotation.set(pawX, 0, pawZ);
    cu.paw.scale.set(1, pawLen, 1);

    // かつおぶしが おどる（たこ焼きの熱で）
    if (this.tako.visible) {
      this.takoSet.update(tt);
      for (const s of this.steam) {
        const u = s.userData, p = (tt * 0.22 + u.ph) % 1;
        s.position.set(u.x + Math.sin(tt + u.ph * 9) * 30, TAKO_Y + TAKO_R * 0.95 + p * 260, u.z);
        s.scale.setScalar(90 + p * 200);
        s.material.opacity = 0.32 * Math.sin(p * Math.PI);
      }
      for (const l of this.lanterns) l.rotation.z = Math.sin(tt * 0.8 + l.position.x) * 0.04;
    }

    // 障子の穴：塔が通ったら ぷすっと あく
    if (top > SHOJI_Y - 4 && !this.holeOpen) { this.holeOpen = true; this.holeK = 0; }
    if (top < SHOJI_Y - 60) { this.holeOpen = false; this.holeK = 0; }
    if (dt > 0 && this.holeOpen) this.holeK = Math.min(1, this.holeK + dt / 0.28);
    const hk = easeOut(this.holeK);
    this.holeMat.alphaTest = 0.002 + 0.38 * hk;
    this.tears.forEach((tr, i) => { tr.rotation.x = 0; tr.children[0].rotation.x = -(0.15 + 1.05 * hk) * (0.8 + (i % 3) * 0.15); tr.visible = hk > 0.05; });
    const pulse = ev && ev.f === 116 ? Math.exp(-Math.max(0, age - 0.1) * 1.4) : 0;
    this.holeGlow.material.opacity = hk * (0.55 + 0.45 * pulse);
    this.holeGlow.scale.setScalar(480 + 520 * pulse);
  }
}

// べつの地球の机にのせる、舟皿のたこ焼き（ループの小ネタ。本物の大きさ：舟 16cm）
export function buildTakoBoat() {
  const g = new THREE.Group();
  const boatMat = mat('#E3C996', { roughness: 0.8 });
  const shape = new THREE.Shape();
  shape.moveTo(-0.08, -0.04); shape.quadraticCurveTo(0, -0.055, 0.08, -0.04); shape.lineTo(0.09, 0.04); shape.quadraticCurveTo(0, 0.055, -0.09, 0.04); shape.closePath();
  const boat = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false }), boatMat);
  boat.rotation.x = -Math.PI / 2; g.add(boat);
  const m = {
    ballGeo: new THREE.SphereGeometry(1, 28, 18), ball: mat('#FFFFFF', { map: takoTexture(), roughness: 0.72 }),
    sauceGeo: new THREE.SphereGeometry(1.012, 28, 10, 0, Math.PI * 2, 0, 1.2),
    sauce: mat('#43200F', { roughness: 0.28, alphaMap: sauceAlpha(), alphaTest: 0.5 }),
    mayo: mat('#F7F0DA', { roughness: 0.45 }),
    noriGeo: new THREE.CircleGeometry(0.03, 5), nori: mat('#3D6A22', { roughness: 0.9, side: THREE.DoubleSide }),
    flakeGeo: new THREE.PlaneGeometry(0.3, 0.22), flakes: [mat('#E2A58A', { side: THREE.DoubleSide })],
  };
  const specs = [];
  for (let i = 0; i < 6; i++) specs.push({ pos: [-0.05 + (i % 3) * 0.05, 0.026, i < 3 ? -0.018 : 0.018], scale: 0.0165, rotY: 0, seed: 70 + i, flakes: 3 });
  g.add(makeTakoyakiSet(m, specs).group);
  const pick = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 0.09, 6), mat('#D8BE8A'));
  pick.position.set(0.05, 0.06, 0.018); pick.rotation.z = -0.6; g.add(pick);
  g.traverse(o => { o.castShadow = true; });
  return g;
}
