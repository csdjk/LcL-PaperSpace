// 祈り紙 — 折りの計算（2D・本物の紙と同じ折り方）
// つまんだ点 G を指の点 F まで運ぶと、折り目は「G と F のちょうど真ん中の線（垂直二等分線）」になる。
// 角を反対の角にぴったり重ねれば、まっすぐ半分。ずれれば斜めに折れる。
// 折ったあとは、2枚そろった所（動かない側 A と、折り返した側 B' の重なり）だけを残し、はみ出しは切り落とす。
// 紙の形はいつも凸の多角形のまま（凸を直線で切る・折り返す・重ねる、のどれでも凸のまま）。
// 座標は [x, z]（上から見た机の面。x が右、z が手前）。

export const EPS = 1e-9;

export function area(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) / 2;
}

function signedArea(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

// 向きをそろえる（面積が正＝反時計回り、x 右・z 手前の座標で）
export function ccw(poly) {
  return signedArea(poly) >= 0 ? poly : poly.slice().reverse();
}

export function centroid(poly) {
  let cx = 0, cz = 0, a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const c = p[0] * q[1] - q[0] * p[1];
    a += c; cx += (p[0] + q[0]) * c; cz += (p[1] + q[1]) * c;
  }
  if (Math.abs(a) < EPS) {
    let sx = 0, sz = 0;
    for (const p of poly) { sx += p[0]; sz += p[1]; }
    return [sx / poly.length, sz / poly.length];
  }
  return [cx / (3 * a), cz / (3 * a)];
}

// 近すぎる点・一直線に並んだ点を取り除く（切り落としを重ねても点が増えすぎないように）
export function tidy(poly, tol = 1e-7) {
  let out = [];
  for (const p of poly) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > tol) out.push(p);
  }
  if (out.length > 1) {
    const a = out[0], b = out[out.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol) out.pop();
  }
  let changed = true;
  while (changed && out.length > 3) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i - 1 + out.length) % out.length], b = out[i], c = out[(i + 1) % out.length];
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      if (Math.abs(cross) / len < tol) { out.splice(i, 1); changed = true; break; }
    }
  }
  return out;
}

// 直線で切って、片側を残す：nx*x + nz*z <= c の側
export function clipHalf(poly, nx, nz, c) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const fp = c - (nx * p[0] + nz * p[1]);
    const fq = c - (nx * q[0] + nz * q[1]);
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) {
      const t = fp / (fp - fq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out.length >= 3 ? out : [];
}

// 凸どうしの重なり（どちらも反時計回り）
export function intersectConvex(subject, clipper) {
  let out = subject;
  const c = ccw(clipper);
  for (let i = 0; i < c.length && out.length; i++) {
    const p = c[i], q = c[(i + 1) % c.length];
    // 辺 p→q の左側（内側）を残す
    const nx = (q[1] - p[1]), nz = -(q[0] - p[0]);
    out = clipHalf(out, nx, nz, nx * p[0] + nz * p[1]);
  }
  return out.length >= 3 ? tidy(out) : [];
}

// 凸 P から凸 Q を引いた残り（凸のかけらの列で返す。切り落とした紙片に使う）
export function subtractConvex(P, Q) {
  const pieces = [];
  let rest = P;
  const c = ccw(Q);
  for (let i = 0; i < c.length && rest.length; i++) {
    const p = c[i], q = c[(i + 1) % c.length];
    const nx = (q[1] - p[1]), nz = -(q[0] - p[0]);
    const k = nx * p[0] + nz * p[1];
    const outside = clipHalf(rest, -nx, -nz, -k);
    if (outside.length >= 3 && area(outside) > 1e-7) pieces.push(tidy(outside));
    rest = clipHalf(rest, nx, nz, k);
  }
  return pieces.filter(p => p.length >= 3);
}

// 折り目：G（つまんだ点）を F（指の点）に重ねる線。u は動く側（G の側）を向く単位ベクトル、m は線の上の点
export function foldLine(G, F) {
  const dx = G[0] - F[0], dz = G[1] - F[1];
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return null;
  return { m: [(G[0] + F[0]) / 2, (G[1] + F[1]) / 2], u: [dx / len, dz / len], half: len / 2 };
}

// 線からの符号つき距離（動く側が正）
export const sideOf = (line, p) => (p[0] - line.m[0]) * line.u[0] + (p[1] - line.m[1]) * line.u[1];

export function reflectPoint(line, p) {
  const d = sideOf(line, p);
  return [p[0] - 2 * d * line.u[0], p[1] - 2 * d * line.u[1]];
}

export function splitByLine(poly, line) {
  const k = line.u[0] * line.m[0] + line.u[1] * line.m[1];
  const A = clipHalf(poly, line.u[0], line.u[1], k);       // 動かない側
  const B = clipHalf(poly, -line.u[0], -line.u[1], -k);    // 動く側
  return { A: A.length ? tidy(A) : [], B: B.length ? tidy(B) : [] };
}

// 最小の外接長方形（回るノギス）。紙の向き（長い辺の向き）と、斜めの判定に使う
export function minAreaRect(poly) {
  const P = ccw(poly);
  let best = null;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    const ex = b[0] - a[0], ez = b[1] - a[1];
    const L = Math.hypot(ex, ez);
    if (L < 1e-9) continue;
    const ux = ex / L, uz = ez / L, vx = -uz, vz = ux;
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const p of P) {
      const su = p[0] * ux + p[1] * uz, sv = p[0] * vx + p[1] * vz;
      if (su < minU) minU = su; if (su > maxU) maxU = su;
      if (sv < minV) minV = sv; if (sv > maxV) maxV = sv;
    }
    const w = maxU - minU, h = maxV - minV, ar = w * h;
    if (!best || ar < best.area - 1e-12) {
      const cu = (minU + maxU) / 2, cv = (minV + maxV) / 2;
      best = { area: ar, w, h, ux, uz, center: [cu * ux + cv * vx, cu * uz + cv * vz] };
    }
  }
  if (!best) return { area: 0, w: 0, h: 0, ux: 1, uz: 0, center: [0, 0], longAngle: 0, long: 0, short: 0 };
  // 長い辺の向き（角度、-π/2〜π/2）
  let lx = best.ux, lz = best.uz, long = best.w, short = best.h;
  if (best.h > best.w) { lx = -best.uz; lz = best.ux; long = best.h; short = best.w; }
  let ang = Math.atan2(lz, lx);
  if (ang > Math.PI / 2) ang -= Math.PI; if (ang <= -Math.PI / 2) ang += Math.PI;
  return { ...best, longAngle: ang, long, short };
}

// 多角形のふちで、点にいちばん近い所（ふちの少し外をさわっても、ふちをつまめるように）
export function closestOnBoundary(poly, p) {
  let best = null, bd = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0], ez = b[1] - a[1];
    const L2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / L2));
    const q = [a[0] + ex * t, a[1] + ez * t];
    const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (d < bd) { bd = d; best = q; }
  }
  return { point: best, dist: bd };
}

export function containsPoint(poly, p) {
  const P = ccw(poly);
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) < -1e-9) return false;
  }
  return true;
}

// いちばん近い角（角のすい寄せはしない。どこをつまんだか、の表示と判定の名前にだけ使う）
export function nearestVertex(poly, p) {
  let bi = 0, bd = Infinity;
  poly.forEach((q, i) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; bi = i; } });
  return { index: bi, dist: bd, point: poly[bi] };
}

// その形で取れる、いちばんよい折り（重なりが最大の線）を数値で探す。
// 判定の名前（斜め・寸足らず・はみ出し）を決めるための「お手本の線」。欠けの計算には使わない（欠けは本物の面積）。
export function bestFold(poly, longOnly = false) {
  const rect = minAreaRect(poly);
  const c = centroid(poly);
  const a0 = rect.longAngle; // 長い辺を半分に折る線は、長い辺に直角
  let best = null;
  const tryLine = (ang, off) => {
    // 線の法線は長い辺の向き(ang)。線は重心から off だけずれた所
    const u = [Math.cos(ang), Math.sin(ang)];
    const line = { m: [c[0] + u[0] * off, c[1] + u[1] * off], u };
    const { A, B } = splitByLine(poly, line);
    if (!A.length || !B.length) return;
    const Bp = B.map(p => reflectPoint(line, p));
    const ov = intersectConvex(ccw(A), ccw(Bp));
    const keep = ov.length ? area(ov) : 0;
    if (!best || keep > best.keep) best = { keep, line, ang, off };
  };
  const span = rect.long * 0.08;
  // 長い辺を半分にする向きと、短い辺を半分にする向きの両方を探す（どちらで折ってもよい）
  for (const base of longOnly ? [a0] : [a0, a0 + Math.PI / 2]) {
    for (let ia = -6; ia <= 6; ia++) for (let io = -6; io <= 6; io++) tryLine(base + ia * 0.012, io * span / 6);
  }
  if (best) {
    const { ang, off } = best;
    for (let ia = -5; ia <= 5; ia++) for (let io = -5; io <= 5; io++) tryLine(ang + ia * 0.0025, off + io * span / 30);
  }
  return best && { line: best.line, keep: best.keep / (area(poly) / 2) };
}

// 指を離したときの折りを確定する。
//   poly：いまの紙の形 / G：つまんだ点 / F：指を離した点
// 返す物：
//   next   ：重なった所（次の紙の形）
//   keep   ：残った割合（重なり ÷ いまの面積の半分）。1 が完璧
//   trimTop：折り返した側のはみ出し（上の層から切り落とす）
//   trimLow：動かない側の、覆われなかった所（下の層から切り落とす）
//   flapArea：動いた側の面積の割合（浅すぎる折りを跳ね返すのに使う）
export function resolveFold(poly, G, F) {
  const line = foldLine(G, F);
  if (!line) return null;
  const P = ccw(poly);
  const { A, B } = splitByLine(P, line);
  const total = area(P);
  if (!A.length || !B.length) return { line, valid: false, flapArea: B.length ? 1 : 0 };
  const Bp = ccw(B.map(p => reflectPoint(line, p)));
  const next = intersectConvex(ccw(A), Bp);
  const keepArea = next.length ? area(next) : 0;
  return {
    line,
    valid: next.length >= 3,
    A: ccw(A), B: ccw(B), Bp,
    next: next.length ? ccw(next) : [],
    keep: keepArea / (total / 2),
    flapArea: area(B) / total,
    trimTop: subtractConvex(Bp, next.length ? next : []),
    trimLow: next.length ? subtractConvex(ccw(A), next) : [ccw(A)],
  };
}

// 判定の名前。お手本の線とくらべて、斜め／寸足らず／はみ出し を決める
//   loss = 1 - keep（欠けた割合）
// ピッタリ度（0〜100）：減った紙 1% ごとに 10 下がる。360px 幅の画面で、ずれ 1px ≈ 0.4% ≈ 4 下がる
export const PITTARI = { perfect: 96, good: 90 };   // ピッタリ！＝96以上（ずれ約1px以内）、いいね＝90以上（約2.5px以内）
export function pittariScore(loss) { return Math.max(0, Math.round(100 - Math.max(0, loss) * 1000)); }

export function classifyFold(poly, res) {
  const loss = Math.max(0, 1 - res.keep);
  const score = pittariScore(loss);
  const ideal = bestFold(poly);
  let skewDeg = 0, kind = 'perfect';
  if (ideal) {
    const a1 = Math.atan2(res.line.u[1], res.line.u[0]);
    const a0 = Math.atan2(ideal.line.u[1], ideal.line.u[0]);
    let d = a1 - a0;
    while (d > Math.PI / 2) d -= Math.PI;
    while (d < -Math.PI / 2) d += Math.PI;
    skewDeg = d * 180 / Math.PI;
  }
  const topCut = res.trimTop.reduce((s, p) => s + area(p), 0);
  const lowCut = res.trimLow.reduce((s, p) => s + area(p), 0);
  if (score >= PITTARI.perfect) kind = 'perfect';
  else if (score >= PITTARI.good) kind = 'good';
  else if (Math.abs(skewDeg) >= 2.2 && Math.min(topCut, lowCut) > 0.25 * Math.max(topCut, lowCut)) kind = 'skew';
  else kind = topCut > lowCut ? 'over' : 'short';
  let level = kind === 'perfect' || kind === 'good' ? kind : loss < 0.04 ? 'slight' : loss < 0.12 ? 'big' : 'huge';
  return { kind, level, loss, score, skewDeg, topCut, lowCut };
}

// A判（1:√2）の紙。面積がちょうど ref になる大きさで、長い辺を x に置く
export function a4Sheet(refArea = 1.4142) {
  const h = Math.sqrt(refArea / Math.SQRT2), w = h * Math.SQRT2;
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
}

// 面積を ref にそろえ、重心を原点へ。拡大率 k を返す（画面の紙の大きさを保つため）
export function normalize(poly, refArea) {
  const c = centroid(poly);
  const k = Math.sqrt(refArea / Math.max(area(poly), 1e-12));
  return { poly: poly.map(p => [(p[0] - c[0]) * k, (p[1] - c[1]) * k]), k, c };
}
