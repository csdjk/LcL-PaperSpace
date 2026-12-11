// 祈り紙 — スタジオ高精細テクスチャ（白飛びゼロの上質紙・折り筋・カッターマット・定規・2048px航空写真都市マップ）
import * as THREE from 'three';
import { noiseCanvas, canvasTexture } from './poly-render.js?v=53b82a24969bc81c';

// 高さ場（Float32Array）からクリーンなタンジェント空間法線マップを生成（バンプより圧倒的に繊細で白飛び・ざらつきゼロ！）
function heightToNormalCanvas(heightArr, size, strength = 1.8) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const at = (x, y) => heightArr[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      let nx = -dx, ny = -dy, nz = 1.0;
      const inv = 1.0 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;
      const idx = (y * size + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// 上質80gsmコピー用紙（1024×1024：抄紙地合い＋セルロース繊維＋ラフネス＋法線マップ＋動的折り筋刻印）
export function createPaperTextures() {
  const size = 1024;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = albedoCanvas.height = size;
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = roughCanvas.height = size;
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = normalCanvas.height = size;

  // 抄紙時の繊細な繊維ムラ（地合い・Formation）＋微細な紙目高さ場
  const baseHeight = new Float32Array(size * size);
  const workHeight = new Float32Array(size * size);

  const baseAlbedo = noiseCanvas(size, (ctx, s) => {
    ctx.fillStyle = '#F7F5EF';
    ctx.fillRect(0, 0, s, s);

    const img = ctx.getImageData(0, 0, s, s);
    const d = img.data;
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const idx = y * s + x;
        const i = idx * 4;
        // 抄紙ロール方向の穏やかな地合い（Formation）＋微細パルプ粒
        const form = Math.sin(x * 0.019 + Math.sin(y * 0.013) * 1.6) * Math.cos(y * 0.023 + x * 0.008) * 1.8
                   + Math.sin(x * 0.062 - y * 0.048) * 0.85;
        const grain = (Math.random() - 0.5) * 5.2;
        const n = form + grain;
        baseHeight[idx] = form * 0.14 + grain * 0.05;
        d[i] = Math.min(255, Math.max(0, d[i] + n));
        d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n * 0.99));
        d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n * 0.96));
      }
    }
    ctx.putImageData(img, 0, 0);

    // 顕微鏡レベルの極細セルロース繊維（縦流れ多め＝実物の紙目方向性！）
    for (let i = 0; i < 1800; i++) {
      const x = Math.random() * s;
      const y = Math.random() * s;
      const len = 4 + Math.random() * 14;
      const ang = (Math.random() < 0.65 ? 0 : Math.PI * 0.5) + (Math.random() - 0.5) * 0.85;
      const isDark = i % 3 === 0;
      ctx.strokeStyle = isDark ? 'rgba(118, 108, 96, 0.045)' : 'rgba(255, 254, 250, 0.11)';
      ctx.lineWidth = 0.45 + Math.random() * 0.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }

    // 断裁エッジの繊細な引き締め（4辺のギロチン裁断エッジ感）
    const edgeGrad = ctx.createRadialGradient(s / 2, s / 2, s * 0.36, s / 2, s / 2, s * 0.74);
    edgeGrad.addColorStop(0, 'rgba(58, 52, 62, 0)');
    edgeGrad.addColorStop(1, 'rgba(58, 52, 62, 0.048)');
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(72, 64, 72, 0.10)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, s - 3, s - 3);
  });

  // カレンダー仕上げの微細ラフネス（基本0.89のマット紙の中に極小の光沢繊維・填料粒）
  const baseRough = noiseCanvas(size, (ctx, s) => {
    ctx.fillStyle = '#E4E4E4'; // roughness ~0.89
    ctx.fillRect(0, 0, s, s);
    const img = ctx.getImageData(0, 0, s, s);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const idx = i >> 2;
      const v = Math.min(248, Math.max(198, Math.round(228 + baseHeight[idx] * 24 + (Math.random() - 0.5) * 14)));
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
  });

  const baseNormal = heightToNormalCanvas(baseHeight, size, 0.85);

  const map = canvasTexture(albedoCanvas, { repeat: 1, srgb: true });
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = 8;

  const roughnessMap = canvasTexture(roughCanvas, { repeat: 1, srgb: false });
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = 8;

  const normalMap = canvasTexture(normalCanvas, { repeat: 1, srgb: false });
  normalMap.wrapS = normalMap.wrapT = THREE.ClampToEdgeWrapping;
  normalMap.anisotropy = 8;

  function resetCreases() {
    albedoCanvas.getContext('2d').drawImage(baseAlbedo, 0, 0);
    roughCanvas.getContext('2d').drawImage(baseRough, 0, 0);
    normalCanvas.getContext('2d').drawImage(baseNormal, 0, 0);
    map.needsUpdate = true;
    roughnessMap.needsUpdate = true;
    normalMap.needsUpdate = true;
  }

  // 折り回数に応じた「本物の紙の折り筋」刻印（潰れた繊維の白筋＋V字溝法線＋擦れ光沢！）
  function stampCreases(folds) {
    if (folds <= 0) {
      resetCreases();
      return;
    }

    const actx = albedoCanvas.getContext('2d');
    const rctx = roughCanvas.getContext('2d');
    actx.drawImage(baseAlbedo, 0, 0);
    rctx.drawImage(baseRough, 0, 0);
    workHeight.set(baseHeight);

    const lines = Math.min(folds, 6);
    for (let k = 0; k < lines; k++) {
      const horiz = k % 2 === 1;
      const frac = k < 2 ? 0.5 : (k === 2 ? 0.25 : k === 3 ? 0.75 : (k === 4 ? 0.375 : 0.625));
      const pos = Math.round(frac * size);
      const strength = k < 2 ? 1.0 : 0.52;
      const halfW = k < 2 ? 9 : 6;

      // 1. アルベド：繊維が折れて白化した微細クラック筋＋谷影
      const gA = horiz
        ? actx.createLinearGradient(0, pos - halfW, 0, pos + halfW)
        : actx.createLinearGradient(pos - halfW, 0, pos + halfW, 0);
      gA.addColorStop(0.00, 'rgba(255,255,255,0)');
      gA.addColorStop(0.36, `rgba(255,254,250,${0.22 * strength})`);
      gA.addColorStop(0.50, `rgba(74,66,60,${0.15 * strength})`);
      gA.addColorStop(0.64, `rgba(255,253,246,${0.12 * strength})`);
      gA.addColorStop(1.00, 'rgba(74,66,60,0)');
      actx.fillStyle = gA;
      if (horiz) actx.fillRect(0, pos - halfW, size, halfW * 2);
      else actx.fillRect(pos - halfW, 0, halfW * 2, size);

      // 2. ラフネス：爪や指で押さえた折り目ラインだけ微妙に艶（burnish）が出る
      const gR = horiz
        ? rctx.createLinearGradient(0, pos - 5, 0, pos + 5)
        : rctx.createLinearGradient(pos - 5, 0, pos + 5, 0);
      gR.addColorStop(0, 'rgba(182,182,182,0)');
      gR.addColorStop(0.5, `rgba(178,178,178,${0.48 * strength})`);
      gR.addColorStop(1, 'rgba(182,182,182,0)');
      rctx.fillStyle = gR;
      if (horiz) rctx.fillRect(0, pos - 5, size, 10);
      else rctx.fillRect(pos - 5, 0, 10, size);

      // 3. 高さ場へV字折り溝＋両脇の微細な隆起を直接彫り込み、リアルな法線マップへ焼く！
      for (let t = -halfW; t <= halfW; t++) {
        const p = pos + t;
        if (p < 0 || p >= size) continue;
        const nt = Math.abs(t) / halfW;
        // 中心が鋭いV谷、両端(nt≈0.55)がわずかに盛り上がる紙の折れ皺プロファイル
        const profile = (-Math.exp(-nt * nt * 9.0) * 1.15 + Math.exp(-Math.pow((nt - 0.55) * 4.0, 2)) * 0.32) * strength;
        for (let u = 0; u < size; u++) {
          const micro = (Math.sin(u * 0.18 + k * 7.1) * 0.14 + Math.cos(u * 0.53) * 0.08);
          const idx = horiz ? (p * size + u) : (u * size + p);
          workHeight[idx] += profile * (1.0 + micro);
        }
      }
    }

    const bakedN = heightToNormalCanvas(workHeight, size, 1.35);
    normalCanvas.getContext('2d').drawImage(bakedN, 0, 0);

    map.needsUpdate = true;
    roughnessMap.needsUpdate = true;
    normalMap.needsUpdate = true;
  }

  resetCreases();
  return { map, roughnessMap, normalMap, stampCreases, resetCreases };
}

// 折り重なった紙の断裁小口（1024×1024 アルベド＋立体法線マップ：本物の本の小口・折り丁の段差感！）
export function createPaperEdgeTexture() {
  const size = 1024;
  const hArr = new Float32Array(size * size);

  const c = noiseCanvas(size, (ctx, s) => {
    ctx.fillStyle = '#EAE4D9';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 3) {
      // 1枚ずつの僅かな色の揺らぎと出っ張り（紙の微細な不揃い感）
      const sheetBump = (Math.random() - 0.5) * 1.2;
      const isSignature = y % 36 === 0;
      const isSubSig = y % 12 === 0;
      const shade = isSignature ? -34 : isSubSig ? -14 : Math.floor((Math.random() - 0.5) * 22);
      const r = Math.min(248, Math.max(148, 230 + shade));
      const g = Math.min(244, Math.max(142, 225 + shade));
      const b = Math.min(236, Math.max(134, 214 + shade));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(0, y, s, 3);

      const hv = isSignature ? -1.4 : isSubSig ? -0.55 : sheetBump * 0.35;
      for (let dy = 0; dy < 3 && y + dy < s; dy++) {
        const row = (y + dy) * s;
        for (let x = 0; x < s; x++) {
          // 横方向にもごく僅かな裁断筋の揺らぎ
          hArr[row + x] = hv + Math.sin(x * 0.04 + y * 0.2) * 0.08;
        }
      }
    }
  });

  const nCanvas = heightToNormalCanvas(hArr, size, 1.55);
  const map = canvasTexture(c, { repeat: 1, srgb: true });
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;

  const normalMap = canvasTexture(nCanvas, { repeat: 1, srgb: false });
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = 8;

  return { map, normalMap };
}

// 本格カッターマット（2048×2048）
export function createCuttingMatTextures() {
  const albedo = noiseCanvas(2048, (ctx, s) => {
    ctx.fillStyle = '#36504C';
    ctx.fillRect(0, 0, s, s);

    const img = ctx.getImageData(0, 0, s, s);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * 5.5;
      d[i] = Math.min(255, Math.max(0, d[i] + n));
      d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n));
      d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);

    const pad = 112;
    const gridW = s - pad * 2;
    const cells = 24;
    const step = gridW / cells;

    ctx.save();
    ctx.beginPath();
    ctx.rect(pad, pad, gridW, gridW);
    ctx.clip();
    ctx.strokeStyle = 'rgba(248, 243, 234, 0.08)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(pad, s - pad);
    ctx.lineTo(s - pad, pad);
    ctx.moveTo(pad, pad);
    ctx.lineTo(s - pad, s - pad);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.strokeStyle = 'rgba(248, 243, 234, 0.14)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i <= cells; i++) {
      const p = Math.round(pad + i * step) + 0.5;
      ctx.beginPath(); ctx.moveTo(p, pad); ctx.lineTo(p, s - pad); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pad, p); ctx.lineTo(s - pad, p); ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(248, 243, 234, 0.34)';
    ctx.lineWidth = 2.0;
    for (let i = 0; i <= cells; i += 4) {
      const p = Math.round(pad + i * step) + 0.5;
      ctx.beginPath(); ctx.moveTo(p, pad); ctx.lineTo(p, s - pad); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pad, p); ctx.lineTo(s - pad, p); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(248, 243, 234, 0.45)';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(pad, pad, gridW, gridW);

    ctx.strokeStyle = 'rgba(248, 243, 234, 0.32)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i <= cells * 5; i++) {
      const p = pad + (i / (cells * 5)) * gridW;
      const tick = i % 5 === 0 ? 12 : 6;
      ctx.beginPath(); ctx.moveTo(p, pad); ctx.lineTo(p, pad + tick); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p, s - pad); ctx.lineTo(p, s - pad - tick); ctx.stroke();
    }

    ctx.fillStyle = 'rgba(248, 243, 234, 0.42)';
    ctx.font = '500 20px "Noto Sans JP", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 4; i < cells; i += 4) {
      const p = pad + i * step;
      const cm = String(i * 2);
      ctx.fillText(cm, p, pad - 28);
      ctx.fillText(cm, p, s - pad + 28);
      ctx.fillText(cm, pad - 28, p);
      ctx.fillText(cm, s - pad + 28, p);
    }

    ctx.strokeStyle = 'rgba(18, 30, 28, 0.10)';
    ctx.lineWidth = 1.0;
    for (let i = 0; i < 16; i++) {
      const x = pad + Math.random() * gridW;
      const y = pad + Math.random() * gridW;
      const len = 45 + Math.random() * 160;
      const a = i % 3 === 0 ? 0 : (Math.random() - 0.5) * 0.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    }
  });

  const rough = noiseCanvas(512, (ctx, s) => {
    ctx.fillStyle = '#DCDCDC';
    ctx.fillRect(0, 0, s, s);
    const img = ctx.getImageData(0, 0, s, s);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = 216 + (Math.random() - 0.5) * 14;
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
  });

  const map = canvasTexture(albedo, { repeat: 1, srgb: true });
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = 8;
  const roughnessMap = canvasTexture(rough, { repeat: 3, srgb: false });
  return { map, roughnessMap };
}

// エッチング目盛り＋数字入りステンレス定規（2048×256）
export function createRulerTexture() {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#CED3D8';
  ctx.fillRect(0, 0, c.width, c.height);

  for (let y = 0; y < c.height; y++) {
    const a = 0.02 + Math.random() * 0.04;
    ctx.fillStyle = y % 2 === 0 ? `rgba(255,255,255,${a})` : `rgba(80,88,96,${a * 0.6})`;
    ctx.fillRect(0, y, c.width, 1);
  }

  ctx.strokeStyle = '#302D33';
  ctx.fillStyle = '#302D33';
  ctx.font = '500 32px "Noto Sans JP", system-ui, sans-serif';
  ctx.textAlign = 'center';

  const startX = 96;
  const mmPx = 12.2;
  for (let mm = 0; mm <= 150; mm++) {
    const x = Math.round(startX + mm * mmPx) + 0.5;
    const isCm = mm % 10 === 0;
    const isHalf = mm % 5 === 0;
    const h = isCm ? 74 : isHalf ? 52 : 32;
    ctx.lineWidth = isCm ? 3.2 : isHalf ? 2.4 : 1.8;
    ctx.beginPath();
    ctx.moveTo(x, c.height);
    ctx.lineTo(x, c.height - h);
    ctx.stroke();
    if (isCm) {
      ctx.fillText(String(mm / 10), x, c.height - 92);
    }
  }

  ctx.font = '400 22px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(51, 48, 54, 0.58)';
  ctx.fillText('STAINLESS  15cm  JIS', startX + 36, 62);

  ctx.beginPath();
  ctx.arc(1972, 128, 30, 0, Math.PI * 2);
  ctx.fillStyle = '#36504C';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#8F969E';
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// 温かいオーク材の机（1024×1024）
export function createWoodDeskTexture() {
  const c = noiseCanvas(1024, (ctx, s) => {
    ctx.fillStyle = '#CBB69B';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y++) {
      const wave = Math.sin(y * 0.045) * 6 + Math.sin(y * 0.16 + Math.sin(y * 0.015) * 3) * 3.5;
      ctx.fillStyle = wave > 0
        ? `rgba(255, 249, 238, ${wave * 0.008})`
        : `rgba(92, 70, 50, ${-wave * 0.011})`;
      ctx.fillRect(0, y, s, 1);
    }
    ctx.strokeStyle = 'rgba(98, 76, 54, 0.09)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 180; i++) {
      const y = Math.random() * s;
      const x = Math.random() * s;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 40 + Math.random() * 140, y + (Math.random() - 0.5) * 2);
      ctx.stroke();
    }
  });
  const tex = canvasTexture(c, { repeat: 4, srgb: true });
  tex.anisotropy = 8;
  return tex;
}

// 紙の下の柔らかな接地影
export function createContactShadowTexture() {
  const c = noiseCanvas(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const pad = 28;
    ctx.filter = 'blur(14px)';
    ctx.fillStyle = 'rgba(18, 22, 24, 0.42)';
    ctx.fillRect(pad, pad, s - pad * 2, s - pad * 2);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 文房具の下の細長い接地影
export function createPropShadowTexture() {
  const c = noiseCanvas(128, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const g = ctx.createRadialGradient(s / 2, s / 2, 10, s / 2, s / 2, s * 0.48);
    g.addColorStop(0, 'rgba(16, 22, 24, 0.36)');
    g.addColorStop(0.6, 'rgba(16, 22, 24, 0.14)');
    g.addColorStop(1, 'rgba(16, 22, 24, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 8〜22回：俯瞰航空写真級の2048px大都市＆河川マップ（道路網・交差点・川と橋・公園緑地・数百の屋根と影）
export function createAerialCityTexture() {
  const c = noiseCanvas(2048, (ctx, s) => {
    // 都市の落ち着いた舗装ベース
    ctx.fillStyle = '#5D636A';
    ctx.fillRect(0, 0, s, s);

    // 微細な都市コンクリート質感
    const img = ctx.getImageData(0, 0, s, s);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * 10;
      d[i] = Math.min(255, Math.max(0, d[i] + n));
      d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n));
      d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);

    // 決定論的擬似乱数（毎回端正な街並みになる）
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // 1. 街区ブロック（幹線道路で区切られた16×16区画）
    const blocks = 16;
    const cell = s / blocks;
    const roofPalette = [
      '#7E838A', '#8D8982', '#6C757D', '#999288', '#5E6670',
      '#766D66', '#848C94', '#6E747B', '#9D8674', '#555E68',
    ];

    for (let by = 0; by < blocks; by++) {
      for (let bx = 0; bx < blocks; bx++) {
        const isMajorX = bx % 4 === 0;
        const isMajorY = by % 4 === 0;
        const padL = isMajorX ? 18 : 7;
        const padT = isMajorY ? 18 : 7;
        const x0 = bx * cell + padL;
        const y0 = by * cell + padT;
        const bw = cell - padL - 7;
        const bh = cell - padT - 7;

        // 街区の歩道・敷地
        ctx.fillStyle = '#73787F';
        ctx.fillRect(x0, y0, bw, bh);

        // 都市公園区画（緑豊かな木々＋池）
        const isPark = (bx === 5 && by === 5) || (bx === 11 && by === 9) || (bx === 3 && by === 11) || (bx === 10 && by === 3);
        if (isPark) {
          ctx.fillStyle = '#4A684C';
          ctx.fillRect(x0 + 3, y0 + 3, bw - 6, bh - 6);
          // 園内の小径
          ctx.strokeStyle = '#9E9788';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(x0 + 6, y0 + bh * 0.5);
          ctx.quadraticCurveTo(x0 + bw * 0.5, y0 + bh * 0.2, x0 + bw - 6, y0 + bh * 0.65);
          ctx.stroke();
          // こんもりした木立のクラスタ
          for (let t = 0; t < 42; t++) {
            const tx = x0 + 10 + rand() * (bw - 20);
            const ty = y0 + 10 + rand() * (bh - 20);
            const tr = 4 + rand() * 7;
            ctx.fillStyle = 'rgba(22, 34, 24, 0.35)';
            ctx.beginPath(); ctx.arc(tx + 2.5, ty + 2.5, tr, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = t % 3 === 0 ? '#365239' : t % 3 === 1 ? '#4E6E4D' : '#2C4530';
            ctx.beginPath(); ctx.arc(tx, ty, tr, 0, Math.PI * 2); ctx.fill();
          }
          continue;
        }

        // 敷地内に密度高く並ぶ建物屋根＋斜光の落とし影＋屋上設備
        const subX = rand() > 0.35 ? 3 : 2;
        const subY = rand() > 0.35 ? 3 : 2;
        const sw = (bw - 6) / subX;
        const sh = (bh - 6) / subY;
        for (let sy = 0; sy < subY; sy++) {
          for (let sx = 0; sx < subX; sx++) {
            if (rand() < 0.08) continue;
            const margin = 2 + rand() * 3;
            const rx = x0 + 3 + sx * sw + margin;
            const ry = y0 + 3 + sy * sh + margin;
            const rw = Math.max(8, sw - margin * 2);
            const rh = Math.max(8, sh - margin * 2);
            const shadowOff = 3 + rand() * 5;

            // 建物の落ち影（斜光に合わせて右下へ落とす）
            ctx.fillStyle = 'rgba(24, 28, 36, 0.42)';
            ctx.fillRect(rx + shadowOff, ry + shadowOff, rw, rh);

            // 屋根本体
            ctx.fillStyle = roofPalette[Math.floor(rand() * roofPalette.length)];
            ctx.fillRect(rx, ry, rw, rh);

            // 屋根の縁ハイライト＆屋上空調ユニット
            ctx.strokeStyle = 'rgba(235, 232, 224, 0.22)';
            ctx.lineWidth = 1;
            ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
            if (rw > 18 && rh > 18 && rand() > 0.4) {
              ctx.fillStyle = 'rgba(65, 70, 78, 0.55)';
              ctx.fillRect(rx + rw * 0.28, ry + rh * 0.28, rw * 0.34, rh * 0.26);
            }
          }
        }
      }
    }

    // 2. 幹線道路（アスファルト＋白センターライン＋横断歩道）
    for (let i = 0; i <= blocks; i++) {
      const p = i * cell;
      const major = i % 4 === 0;
      const w = major ? 22 : 9;
      ctx.fillStyle = major ? '#3A3F47' : '#4A4F57';
      ctx.fillRect(p - w / 2, 0, w, s);
      ctx.fillRect(0, p - w / 2, s, w);

      if (major) {
        // 白い車線破線
        ctx.strokeStyle = 'rgba(238, 235, 226, 0.42)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([12, 14]);
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, s); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(s, p); ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 3. 街を蛇行する大河（深い川面＋河川敷の緑＋コンクリート護岸＋複数の橋）
    ctx.save();
    const traceRiver = () => {
      ctx.beginPath();
      ctx.moveTo(-80, s * 0.78);
      ctx.bezierCurveTo(s * 0.28, s * 0.62, s * 0.42, s * 0.84, s * 0.68, s * 0.56);
      ctx.bezierCurveTo(s * 0.85, s * 0.38, s * 0.92, s * 0.18, s + 80, s * 0.10);
    };
    // 河川敷の芝生帯
    ctx.lineCap = 'round';
    traceRiver();
    ctx.strokeStyle = '#536D52';
    ctx.lineWidth = 220;
    ctx.stroke();

    // コンクリート護岸
    traceRiver();
    ctx.strokeStyle = '#8F9396';
    ctx.lineWidth = 166;
    ctx.stroke();

    // 深い川面（青緑のグラデーション＋微かな川波反射）
    traceRiver();
    ctx.strokeStyle = '#24455A';
    ctx.lineWidth = 148;
    ctx.stroke();

    traceRiver();
    ctx.strokeStyle = 'rgba(84, 134, 162, 0.32)';
    ctx.lineWidth = 68;
    ctx.stroke();
    ctx.restore();

    // 川を跨ぐ幹線道路の橋（影付き）
    for (let i = 4; i < blocks; i += 4) {
      const p = i * cell;
      ctx.fillStyle = 'rgba(15, 25, 34, 0.40)';
      ctx.fillRect(p - 10, 0, 26, s); // 橋の影は川上のみ自然に見えるよう大動脈道路を再描画
      ctx.fillStyle = '#40464E';
      ctx.fillRect(p - 12, 0, 24, s);
      ctx.strokeStyle = 'rgba(235, 232, 224, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([10, 12]);
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, s); ctx.stroke();
      ctx.setLineDash([]);
    }
  });

  const tex = canvasTexture(c, { repeat: 2, srgb: true });
  tex.anisotropy = 8;
  return tex;
}

// 立体高層ビルのガラス＆コンクリート建築ファサード（512×512）
export function createBuildingFacadeTexture(tone = 'slate') {
  const c = noiseCanvas(512, (ctx, s) => {
    const base = tone === 'glass' ? '#46586C' : tone === 'warm' ? '#7D7872' : '#5C6470';
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);

    const cols = 12, rows = 28;
    const cw = s / cols, rh = s / rows;
    for (let r = 0; r < rows; r++) {
      const isMech = r === 9 || r === 19;
      for (let col = 0; col < cols; col++) {
        if (isMech) {
          ctx.fillStyle = 'rgba(30, 35, 42, 0.55)';
          ctx.fillRect(col * cw + 3, r * rh + 3, cw - 6, rh - 5);
          continue;
        }
        const lit = Math.random();
        if (tone === 'glass') {
          ctx.fillStyle = lit > 0.65 ? '#96B2C8' : lit > 0.25 ? '#6B869E' : '#394B5E';
        } else {
          ctx.fillStyle = lit > 0.72 ? '#BCC8D2' : lit > 0.30 ? '#8596A6' : '#3E4652';
        }
        ctx.fillRect(col * cw + 4, r * rh + 3, cw - 8, rh - 6);
      }
    }
    // 縦マリオン（繊細な構造柱）
    ctx.fillStyle = 'rgba(34, 38, 46, 0.42)';
    for (let col = 0; col <= cols; col++) {
      ctx.fillRect(col * cw - 1, 0, 2, s);
    }
  });
  const tex = canvasTexture(c, { repeat: 1, srgb: true });
  tex.anisotropy = 4;
  return tex;
}
