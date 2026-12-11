// 祈り紙 — 景色の質感（すべて手で描く。外から画像を読まない）
import * as THREE from 'three';

const rnd = (() => { let s = 1234567; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
export const seeded = (seed) => { let s = seed % 2147483647 || 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

export function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
export function tex(c, { repeat = [1, 1], srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = aniso;
  return t;
}

// 値のノイズ（なめらか）
function makeNoise(seed = 1) {
  const r = seeded(seed);
  const P = new Float32Array(512);
  for (let i = 0; i < 512; i++) P[i] = r();
  const h = (x, y) => P[((x & 255) + ((y & 255) * 57)) & 511];
  return (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
}
function fbm(n, x, y, oct = 4) {
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { v += n(x * f, y * f) * a; f *= 2.03; a *= 0.5; }
  return v;
}

// 明るいオークの天板（木目＋板の継ぎ目）。幅 w(m) × 奥行き d(m)、1px ≈ 0.6mm
export function oakDesk(wM = 1.4, dM = 0.7) {
  const W = 1280, H = Math.round(W * dM / wM);
  const c = canvas(W, H), ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H), d = img.data;
  const n = makeNoise(7), n2 = makeNoise(19);
  const planks = 4;
  for (let y = 0; y < H; y++) {
    const plank = Math.floor(y / H * planks);
    const py = y / H * planks - plank;
    const off = plank * 131.7;
    for (let x = 0; x < W; x++) {
      const u = x / W * 6 + off;
      const warp = fbm(n, u * 0.35, py * 2 + plank * 3, 3) * 3.2;
      const ring = Math.sin((py * 22 + warp * 2.6 + fbm(n2, u * 0.08, plank, 2) * 6) * Math.PI);
      const grain = Math.pow(Math.abs(ring), 0.6);
      const fleck = fbm(n2, x * 0.09, y * 0.9, 2);
      // こげ茶の木（白い紙との明るさの差を大きく）
      let r = 118, g = 80, b = 56;
      const k = 0.78 + grain * 0.22 + (fleck - 0.5) * 0.06 + (fbm(n, u * 0.6, py * 0.5 + plank, 2) - 0.5) * 0.12;
      r *= k; g *= k; b *= k * 0.98;
      // 板の継ぎ目
      const edge = Math.min(py, 1 - py) * H / planks;
      if (edge < 1.6) { const s = 0.62 + edge * 0.2; r *= s; g *= s; b *= s; }
      const i = (y * W + x) * 4;
      d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// 床のフローリング（少し濃い木・細い板）
export function floorPlanks() {
  const W = 1024, c = canvas(W), ctx = c.getContext('2d');
  const img = ctx.createImageData(W, W), d = img.data;
  const n = makeNoise(31), r = seeded(77);
  const rows = 8, rh = W / rows;
  const cuts = [];
  for (let row = 0; row < rows; row++) {
    const list = []; let x = -r() * 300;
    while (x < W) { const len = 260 + r() * 380; list.push({ x0: x, x1: x + len, tone: 0.82 + r() * 0.22 }); x += len; }
    cuts.push(list);
  }
  for (let y = 0; y < W; y++) {
    const row = Math.floor(y / rh), yy = y - row * rh;
    const list = cuts[row];
    let j = 0;
    for (let x = 0; x < W; x++) {
      while (j < list.length - 1 && x >= list[j].x1) j++;
      const pl = list[j];
      const u = x * 0.01, v = y * 0.06;
      const g = Math.sin((v * 3 + fbm(n, u * 0.4 + row * 9, v * 0.2, 3) * 5) * Math.PI);
      let k = pl.tone * (0.86 + Math.abs(g) * 0.14);
      if (yy < 2 || Math.abs(x - pl.x0) < 2) k *= 0.55;
      const i = (y * W + x) * 4;
      d[i] = 172 * k; d[i + 1] = 128 * k; d[i + 2] = 88 * k; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// しっくいの壁（細かいむら）
export function plaster(base = [244, 240, 232], amount = 10, size = 512) {
  const c = canvas(size), ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size), d = img.data, n = makeNoise(5);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = (fbm(n, x * 0.03, y * 0.03, 4) - 0.5) * amount + (Math.random() - 0.5) * amount * 0.5;
    const i = (y * size + x) * 4;
    d[i] = base[0] + v; d[i + 1] = base[1] + v; d[i + 2] = base[2] + v; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// 葉の影を作る枝（アルファで切り抜く）
export function leafCluster(seed = 3) {
  const S = 512, c = canvas(S), ctx = c.getContext('2d'), r = seeded(seed);
  ctx.clearRect(0, 0, S, S);
  ctx.strokeStyle = 'rgba(60,70,40,1)';
  ctx.lineCap = 'round';
  const branch = (x, y, a, len, w, depth) => {
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke();
    if (depth <= 0) {
      for (let k = 0; k < 7; k++) {
        const lx = x2 + (r() - 0.5) * 40, ly = y2 + (r() - 0.5) * 40, la = r() * Math.PI * 2, ls = 14 + r() * 14;
        ctx.fillStyle = `rgba(${70 + r() * 30 | 0},${110 + r() * 40 | 0},${50 + r() * 20 | 0},1)`;
        ctx.save(); ctx.translate(lx, ly); ctx.rotate(la);
        ctx.beginPath(); ctx.ellipse(0, 0, ls, ls * 0.45, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      return;
    }
    const n = 2 + (r() * 2 | 0);
    for (let i = 0; i < n; i++) branch(x2, y2, a + (r() - 0.5) * 1.3, len * (0.6 + r() * 0.2), w * 0.65, depth - 1);
  };
  branch(S * 0.5, S, -Math.PI / 2 + (r() - 0.5) * 0.4, 150, 10, 4);
  return c;
}

// ラグ（毛足のある織物。単色の上に、ゆるい格子）
export function rug(colA = [200, 186, 160], colB = [150, 120, 96]) {
  const S = 512, c = canvas(S), ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S), d = img.data;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const band = (Math.floor(x / 64) + Math.floor(y / 64)) % 2;
    const border = x < 24 || y < 24 || x > S - 25 || y > S - 25;
    const base = border ? colB : (band ? colA : colA.map((v, k) => v * 0.94 + colB[k] * 0.06));
    const f = 0.9 + Math.random() * 0.12;
    const i = (y * S + x) * 4;
    d[i] = base[0] * f; d[i + 1] = base[1] * f; d[i + 2] = base[2] * f; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// 上から見た地面（芝・土・畑のむら）
export function groundAerial(seed = 11) {
  const S = 1024, c = canvas(S), ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S), d = img.data, n = makeNoise(seed);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = fbm(n, x * 0.012, y * 0.012, 5);
    const g = fbm(n, x * 0.08 + 50, y * 0.08, 3);
    let r = 112 + v * 40, gg = 132 + v * 36, b = 82 + v * 20;
    if (v > 0.58) { r = 146 + g * 30; gg = 136 + g * 24; b = 104 + g * 18; }
    const i = (y * S + x) * 4;
    d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// 庭の芝（刈ったすじ・むら・飛び石・花だん）。12m×14m に1枚
export function lawn(seed = 21) {
  const S = 1024, c = canvas(S), ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S), d = img.data, n = makeNoise(seed);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = fbm(n, x * 0.02, y * 0.02, 4);
    const fine = fbm(n, x * 0.35 + 9, y * 0.35, 2);
    const stripe = (Math.floor(x / 64) % 2) ? 1.06 : 0.95;
    const k = (0.82 + v * 0.3) * stripe * (0.9 + fine * 0.2);
    const i = (y * S + x) * 4;
    d[i] = 92 * k; d[i + 1] = 124 * k; d[i + 2] = 66 * k; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const r = seeded(seed + 3);
  // 飛び石
  for (let i = 0; i < 9; i++) {
    const x = 300 + i * 52 + r() * 10, y = 120 + i * 70 + r() * 14;
    ctx.fillStyle = `rgb(${160 + r() * 20},${156 + r() * 16},${146 + r() * 14})`;
    ctx.beginPath(); ctx.ellipse(x, y, 22 + r() * 6, 16 + r() * 5, r() * 3, 0, Math.PI * 2); ctx.fill();
  }
  // 花だん
  ctx.fillStyle = '#6B5440'; ctx.fillRect(40, 760, 360, 90);
  for (let i = 0; i < 220; i++) {
    const cols = ['#D9785F', '#E8C35A', '#F1EDE4', '#B86A8E', '#5F8A4E'];
    ctx.fillStyle = cols[(r() * cols.length) | 0];
    ctx.beginPath(); ctx.arc(48 + r() * 344, 768 + r() * 74, 3 + r() * 5, 0, Math.PI * 2); ctx.fill();
  }
  return c;
}

// アスファルト
export function asphalt() {
  const S = 256, c = canvas(S), ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S), d = img.data;
  for (let i = 0; i < S * S; i++) { const v = 86 + Math.random() * 26; d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v + 3; d[i * 4 + 3] = 255; }
  ctx.putImageData(img, 0, 0);
  return c;
}

// ビルの壁（窓の格子）。tone: 'glass' | 'stone' | 'white'
export function facade(tone = 'glass', seed = 2) {
  const W = 256, H = 512, c = canvas(W, H), ctx = c.getContext('2d'), r = seeded(seed);
  const base = tone === 'glass' ? [92, 118, 140] : tone === 'stone' ? [196, 188, 176] : [232, 230, 224];
  ctx.fillStyle = `rgb(${base})`; ctx.fillRect(0, 0, W, H);
  const cols = 8, rows = 16, gw = W / cols, gh = H / rows;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const lit = r();
    const win = tone === 'glass'
      ? `rgb(${120 + lit * 60 | 0},${150 + lit * 60 | 0},${176 + lit * 50 | 0})`
      : `rgb(${70 + lit * 50 | 0},${86 + lit * 50 | 0},${104 + lit * 50 | 0})`;
    ctx.fillStyle = win;
    const m = tone === 'glass' ? 2 : 6;
    ctx.fillRect(x * gw + m, y * gh + m * 0.8, gw - m * 2, gh - m * 1.6);
  }
  return c;
}

// 屋根（瓦・板金の筋）
export function roofTex() {
  const S = 256, c = canvas(S), ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 16) {
    ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(0, y, S, 3);
    for (let x = (y / 16) % 2 ? 0 : 12; x < S; x += 24) { ctx.fillStyle = 'rgba(0,0,0,0.08)'; ctx.fillRect(x, y, 2, 16); }
  }
  return c;
}

// 本の表紙（文庫本・ノート）
export function bookCover(bg = '#2F5D62', fg = '#F2E6CF', title = '') {
  const W = 256, H = 384, c = canvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = fg; ctx.fillRect(20, 40, W - 40, 6); ctx.fillRect(20, H - 70, W - 40, 3);
  if (title) { ctx.fillStyle = fg; ctx.font = '600 28px "Noto Sans JP", sans-serif'; ctx.fillText(title, 24, 96); }
  for (let i = 0; i < 1600; i++) { ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`; ctx.fillRect(Math.random() * W, Math.random() * H, 1, 1); }
  return c;
}

// 定規の目盛り（ステンレスの上に黒い線）
export function rulerMarks(lengthCm = 30) {
  const W = 2048, H = 160, c = canvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = '#C9CDD1'; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 4000; i++) { ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.12})`; ctx.fillRect(Math.random() * W, Math.random() * H, 3 + Math.random() * 30, 1); }
  const pxPerMm = W / (lengthCm * 10 + 10);
  ctx.fillStyle = '#1E1E22';
  for (let mm = 0; mm <= lengthCm * 10; mm++) {
    const x = (mm + 5) * pxPerMm;
    const L = mm % 10 === 0 ? 46 : mm % 5 === 0 ? 32 : 20;
    ctx.fillRect(x - 0.9, 0, 1.8, L);
    if (mm % 10 === 0 && mm > 0) { ctx.font = '600 22px "Noto Sans JP", sans-serif'; ctx.textAlign = 'center'; ctx.fillText(String(mm / 10), x, 74); }
  }
  return c;
}

// 鉛筆の軸（塗装＋つや）
export function solid(color) {
  const c = canvas(4), ctx = c.getContext('2d');
  ctx.fillStyle = color; ctx.fillRect(0, 0, 4, 4);
  return c;
}

export { rnd };
