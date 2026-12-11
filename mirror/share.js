// 祈り紙 — 1080×1080 の到達記録（結果画像）と、2段構えの共有
//   写真（さいごの塔と景色）＋大きな厚み＋名所のはしご＋称号＋さいごの紙のかたち（人ごとに違う）
import { formatThickness } from './game.js?v=53b82a24969bc81c';

// 名所の名前（2周目からは「2周目の〜」）
const landOf = (dict, s) => { const n = dict.landmarks[s.landmarkKey] || ''; return s.lap > 1 ? dict.lapLand(s.lap, n) : n; };
const LADDER = [
  { f: 0, k: 'sheet' },
  { f: 26, k: 'fuji' },
  { f: 30, k: 'space' },
  { f: 42, k: 'moon' },
  { f: 51, k: 'sun' },
  { f: 83, k: 'galaxy' },
  { f: 103, k: 'universe' },
  { f: 113, k: 'takoyaki' },
  { f: 117, k: 'nextEarth' },
];

// 中国語は「Mochiy Pop One」に漢字が無く、先頭に置くと黒体に落ちてしまう。言語ごとに書体を切り替える
const DISPLAY_JA = '"Mochiy Pop One", "Noto Sans JP", sans-serif';
const DISPLAY_ZH = '"ZCOOL KuaiLe", "YouYuan", "Yuanti SC", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
const SANS_JA = '"Noto Sans JP", sans-serif';
const SANS_ZH = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans JP", sans-serif';
const displayOf = lang => (lang === 'zh' ? DISPLAY_ZH : DISPLAY_JA);
const sansOf = lang => (lang === 'zh' ? SANS_ZH : SANS_JA);

export function renderResultCard({ snapshotCanvas, summary, dict, lang = 'ja' }) {
  const W = 1080, H = 1080;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const SANS = sansOf(lang), DISPLAY = displayOf(lang);
  const dark = summary.folds >= 30;
  const bg = dark ? '#1E1C26' : '#F8F3EA';
  const ink = dark ? '#F8F3EA' : '#47404A';
  const rule = dark ? '#6E6876' : '#BAB4B2';
  const gold = '#F2D98F';
  const accent = '#CE9697';

  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = ink; ctx.lineWidth = 3; ctx.strokeRect(36, 36, W - 72, H - 72);
  ctx.lineWidth = 1.2; ctx.strokeRect(48, 48, W - 96, H - 96);

  // 見出し
  ctx.fillStyle = ink;
  ctx.font = `500 22px ${SANS}`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(dict.certHead, 76, 100);
  ctx.textAlign = 'right';
  ctx.fillText(dict.title, W - 76, 100);
  ctx.strokeStyle = rule; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(76, 120); ctx.lineTo(W - 76, 120); ctx.stroke();

  // 写真
  const px = 76, py = 140, pw = W - 152, ph = 430;
  ctx.save();
  ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.clip();
  if (snapshotCanvas) {
    const sw = snapshotCanvas.width, sh = snapshotCanvas.height;
    const s = Math.max(pw / sw, ph / sh);
    ctx.drawImage(snapshotCanvas, px + (pw - sw * s) / 2, py + (ph - sh * s) / 2, sw * s, sh * s);
  } else { ctx.fillStyle = dark ? '#0D101B' : '#EAE2D6'; ctx.fillRect(px, py, pw, ph); }
  ctx.restore();
  ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.strokeRect(px, py, pw, ph);

  // 大きな厚み
  const alt = formatThickness(summary.thicknessM, lang);
  ctx.textAlign = 'center';
  ctx.fillStyle = dark ? gold : ink;
  ctx.font = `300 ${alt.text.length > 9 ? 78 : 92}px ${SANS}`;
  ctx.fillText(alt.text, W / 2, 668);
  ctx.fillStyle = ink;
  ctx.font = `500 24px ${SANS}`;
  ctx.fillText(landOf(dict, summary), W / 2, 708);

  // 称号（縁取り文字）
  const title = summary.title;
  ctx.font = `400 ${title.length > 12 ? 40 : 48}px ${DISPLAY}`;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 10; ctx.strokeStyle = bg; ctx.strokeText(title, W / 2, 776);
  ctx.fillStyle = ink; ctx.fillText(title, W / 2, 776);
  if (summary.style) {
    ctx.font = `500 22px ${SANS}`;
    ctx.fillText(summary.style, W / 2, 812);
  }

  // 名所のはしご
  const ly = 856, lx1 = 104, lx2 = W - 104;
  let frac = 0;
  for (let i = 1; i < LADDER.length; i++) {
    const a = LADDER[i - 1], b = LADDER[i];
    if (summary.folds >= b.f) frac = i / (LADDER.length - 1);
    else { frac = (i - 1 + (summary.folds - a.f) / (b.f - a.f)) / (LADDER.length - 1); break; }
  }
  ctx.strokeStyle = rule; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(lx1, ly); ctx.lineTo(lx2, ly); ctx.stroke();
  ctx.strokeStyle = dark ? gold : accent; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(lx1, ly); ctx.lineTo(lx1 + (lx2 - lx1) * Math.max(0, frac), ly); ctx.stroke();
  ctx.font = `500 17px ${SANS}`;
  LADDER.forEach((st, i) => {
    const sx = lx1 + (lx2 - lx1) * (i / (LADDER.length - 1));
    const reached = summary.folds >= st.f;
    ctx.fillStyle = reached ? (dark ? gold : ink) : rule;
    ctx.beginPath(); ctx.arc(sx, ly, reached ? 7 : 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = reached ? ink : rule;
    ctx.fillText(dict.ladder[st.k] || st.k, sx, ly + 30);
  });

  // 数字3つ＋さいごの紙のかたち
  ctx.strokeStyle = rule; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(76, 912); ctx.lineTo(W - 76, 912); ctx.stroke();
  const cols = [
    { label: dict.statFolds, val: `${summary.folds}${dict.foldUnit}` },
    { label: dict.statKeep, val: `${summary.keepPct}%` },
    { label: dict.statPerfect, val: `${summary.perfects}${dict.foldUnit}` },
  ];
  if (summary.cranes != null) cols.push({ label: dict.statCrane, val: `${summary.cranes}${dict.craneUnit}` });
  const colW = (W - 152 - 200) / cols.length;
  cols.forEach((col, i) => {
    const cx = 76 + colW * (i + 0.5);
    ctx.fillStyle = ink; ctx.font = `500 18px ${SANS}`;
    ctx.fillText(col.label, cx, 950);
    ctx.font = `400 36px ${SANS}`;
    ctx.fillText(col.val, cx, 996);
  });
  drawShape(ctx, summary.shape, W - 76 - 200, 920, 200, 100, ink, dark ? '#3A3644' : '#EFE7DA');
  ctx.font = `500 15px ${SANS}`; ctx.fillStyle = ink; ctx.textAlign = 'center';
  ctx.fillText(dict.shapeLabel, W - 76 - 100, 1036);

  ctx.textAlign = 'left';
  ctx.font = `500 18px ${SANS}`;
  ctx.fillText('— Poly', 76, 1036);
  return c;
}

// さいごの紙のかたち（はじめの A4 の何分の1かは関係なく、形だけを枠に収める）
function drawShape(ctx, poly, x, y, w, h, ink, fill) {
  if (!poly || poly.length < 3) return;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [px, pz] of poly) { minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, pz); maxY = Math.max(maxY, pz); }
  const s = Math.min((w - 20) / (maxX - minX || 1), (h - 24) / (maxY - minY || 1));
  const ox = x + w / 2 - (minX + maxX) / 2 * s, oy = y + (h - 8) / 2 - (minY + maxY) / 2 * s;
  ctx.beginPath();
  poly.forEach(([px, pz], i) => { const X = ox + px * s, Y = oy + pz * s; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.stroke();
}

export async function shareResult({ cardCanvas, summary, dict, lang = 'ja' }) {
  const alt = formatThickness(summary.thicknessM, lang).text;
  const land = landOf(dict, summary);
  const text = dict.shareText(summary, alt, land, summary.title);
  const blob = await new Promise(res => cardCanvas.toBlob(res, 'image/png'));
  const file = blob ? new File([blob], 'paper-space-result.png', { type: 'image/png' }) : null;
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ text, files: [file] });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
    }
  }
  if (blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'paper-space-result.png';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  return 'saved';
}
