// 祈り紙 — 本体（v23〜 角合わせの折り・伸びる塔）
//   つまむ → 運ぶ（めくれる）→ 離す → 押さえる → 判定の名前 → はみ出しを切る → 塔がグンと伸びる
import { FoldGame, BASE_T, END_KEEP, LOOK_TIME, DEBUG_MAX_FOLDS, formatThickness, landmarkFor, nextLandmark, thicknessMeters, worldFolds, lapOf } from './game.js?v=53b82a24969bc81c';
import { View, wipeKind, DIVE_TIME } from './view.js?v=53b82a24969bc81c';
import { CRANE_FROM } from './cranes.js?v=53b82a24969bc81c';
import { PaperAudio } from './audio.js?v=53b82a24969bc81c';
import { detectLang, getDict, saveLang } from './i18n.js?v=53b82a24969bc81c';
import { renderResultCard, shareResult } from './share.js?v=53b82a24969bc81c';
import { minAreaRect } from './fold.js?v=53b82a24969bc81c';
import { hop, split, popIn } from './textfx.js?v=53b82a24969bc81c';
import { watchBottomInset } from './viewport.js?v=53b82a24969bc81c';

watchBottomInset();
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

let lang = detectLang();
let dict = getDict(lang);

const appEl = $('app'), stageEl = $('stage');
const game = new FoldGame();
const view = new View(stageEl, game);
view.attachWipe($('wipe'), $('wipe-frame'), $('wipe-cap'));
view.reduceMotion = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const audio = new PaperAudio();

// 確かめ用（?debug・?debug&to=N）は、手元・LAN・試遊（*.paguon-try.pages.dev）だけ。公開版（paguon.com）では使えない
const wantDebug = new URLSearchParams(location.search).has('debug');
const debugHost = (h => h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h.endsWith('.localhost')
  || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h)
  || h === 'paguon-try.pages.dev' || h.endsWith('.paguon-try.pages.dev'))(location.hostname);
const isDebug = wantDebug && debugHost;
// 計測：?debug を付けた回は計測しない（公開版でパネルが出なくても）
const analytics = wantDebug ? null : window.PaguonAnalytics?.create('paper-space', {
  snapshot: () => ({
    phase: game.phase,
    folds: game.folds,
    keepPct: game.keepPct,
    perfects: game.perfects,
    bounces: game.bounces,
    streak: game.perfectStreak,
  }),
});

// ------------------------------------------------------------ 状態
let started = false;       // 計測のひと区切り（最初につまんだとき）
let touchedEver = false;
let skipping = false;   // 確かめ用の飛ばし見の最中（音・振動を出さない）
let idle = 0;
let settingsOpen = false;
let resultOpen = false;
let endTimer = -1;         // 終わりの名前 → 結果
let endName = '';
let endReached = false;
let milestone = null;      // { folds, wait }
let wipeWait = null;       // { kind, folds, wait }：折れたあと、評価の文字が消えてからワイプを出す
let loopWait = null;       // { lap, folds, wait }：べつの地球の机に着いたら、大きな文字
// 名所の名前（2周目からは「2周目の〜」）
const landName = (key, lap) => { const n = dict.landmarks[key] || ''; return lap > 1 ? dict.lapLand(lap, n) : n; };
const WIPE_DELAY = 0.6;
let foldsShown = 0;
let lastSummary = null, lastCard = null;

// ------------------------------------------------------------ 大きな文字（失敗の名前・ぴたり・節目）
const banner = $('event-banner'), bTitle = $('event-title'), bSub = $('event-sub');
let bHop = null, bTime = 0, bPrio = 0;
function showBanner(text, sub = '', { mood = 'safe', dur = 1, prio = 1 } = {}) {
  if (bTime > 0 && prio < bPrio) return false;
  bHop?.stop();
  bTitle.textContent = text;
  bSub.textContent = sub;
  banner.classList.remove('hidden');
  const chars = split(bTitle);
  popIn(chars, 12);
  bHop = hop(bTitle, mood, chars);
  bTime = dur; bPrio = prio;
  return true;
}
function hideBanner() {
  bHop?.stop(); bHop = null;
  banner.classList.add('hidden');
  bTime = 0; bPrio = 0;
}

// ------------------------------------------------------------ 遊んでいる間の数字
const hudAltVal = $('hud-alt-val'), hudAltUnit = $('hud-alt-unit'), hudLand = $('hud-landmark');
const hudFolds = $('hud-folds'), hudKeep = $('hud-keep'), keepWrap = $('hud-keep-wrap');
const countEl = $('hud-count'), countIn = $('hud-count-in');
const hudCrane = $('hud-crane'), hudLap = $('hud-lap'), hudLimit = $('hud-limit');
const LIMIT_PCT = Math.round(END_KEEP * 100);   // 負けの線（%）
function setText(el, t) { if (el.textContent !== t) el.textContent = t; }
function updateHud() {
  const f = formatThickness(view.Tdisp, lang);
  setText(hudAltVal, f.value);
  setText(hudAltUnit, f.unit);
  const reached = Math.floor(Math.log2(Math.max(view.Tdisp, BASE_T) / BASE_T) + 1e-6);
  // 何周目かは回数の下に出す（名前に付けると 320px で切れる）
  setText(hudLand, dict.landmarks[landmarkFor(reached).key] || '');
  setText(hudLap, view.lap > 1 ? dict.lap(view.lap) : '');
  hudLap.classList.toggle('hidden', view.lap <= 1);
  const fs = String(foldsShown);
  if (hudFolds.textContent !== fs) {
    hudFolds.textContent = fs;
    countEl.classList.toggle('wide', fs.length >= 3);
    if (foldsShown > 0) { countIn.classList.remove('pop'); void countIn.offsetWidth; countIn.classList.add('pop'); }
  }
  setText(hudKeep, `${game.keepPct}%`);
  // 千羽鶴の数（ここから千羽鶴の合図のあとから出す）
  const showCrane = foldsShown >= CRANE_FROM - 1;
  hudCrane.classList.toggle('hidden', !showCrane);
  if (showCrane) {
    const t = dict.craneCount(view.cranes.count);
    if (hudCrane.textContent !== t) {
      const grew = hudCrane.textContent !== '' && view.cranes.count > 0;
      hudCrane.textContent = t;
      if (grew) { hudCrane.classList.remove('pop'); void hudCrane.offsetWidth; hudCrane.classList.add('pop'); }
    }
  } else if (hudCrane.textContent) hudCrane.textContent = '';
  keepWrap.classList.toggle('danger', game.keep < END_KEEP + 0.05);   // 負けの線の手前 5%
  if (!resultOpen) appEl.classList.toggle('po-dark', !!view.hudDark);   // 数字の後ろの明るさを測って決める
}

// ------------------------------------------------------------ 出来事
game.on('grab', () => {
  touchedEver = true;
  idle = 0;
  stopDemo();
  if (!started) { started = true; analytics?.start('default'); }
  audio.playPickup(Math.min(1, game.folds / 30));
});

game.on('bounce', ev => {
  view.onBounce();
  audio.playBounce();
  if (ev.flapArea > 0.03) showBanner(dict.bounce, '', { mood: 'safe', dur: 0.8, prio: 0 });
  if (!ev.cancel) analytics?.event?.('bounce', { value: game.bounces });
});

game.on('release', p => view.onRelease(p));

game.on('landed', ev => {
  view.onLanded(ev);
  view.endWipe();   // 評価の文字と重ねない
  wipeWait = null;
  const j = ev.judge;
  const streak = j.kind === 'perfect' ? game.perfectStreak + 1 : 0;
  audio.playFoldSnap(ev.folds, j.level, streak);
  // 上に評価、下にピッタリ度（毎回）
  const sub = dict.score(j.score);
  if (j.kind === 'perfect') {
    showBanner(streak >= 2 ? dict.perfectStreak(streak) : dict.perfect, sub, { mood: 'safe', dur: LOOK_TIME.perfect + 0.6 });
  } else if (j.kind === 'good') {
    showBanner(dict.good, sub, { mood: 'safe', dur: LOOK_TIME.good + 0.6 });
  } else {
    const name = dict.fails[j.kind]?.[j.level] || '';
    showBanner(name, sub, { mood: j.level === 'slight' ? 'safe' : 'boom', dur: (LOOK_TIME[j.level] ?? 0.6) + 0.55 });
  }
  foldsShown = ev.folds;
  // スマホの振動（Android など対応している所だけ）：折れた時は短く、ぴたりは2回
  if (!skipping) try { navigator.vibrate?.(j.kind === 'perfect' ? [14, 60, 14] : j.level === 'big' || j.level === 'huge' ? 34 : 18); } catch {}
  // 出来事の名前＝評価（perfect／good）かずれの種類（skew／over／short）、値＝失った面積の%
  analytics?.event?.(j.kind, { value: Math.round(j.loss * 1000) / 10 });
});

game.on('cut', ev => {
  view.onCut(ev);
  if (1 - ev.keepFold > 0.004) audio.playTrim();
  foldsShown = ev.folds;
  if (!ev.over && ev.loop) loopWait = { lap: ev.lap, folds: ev.folds, wait: DIVE_TIME - 0.1 };
  else if (!ev.over && ev.milestone) milestone = { folds: ev.folds, wait: WIPE_DELAY };
  else if (!ev.over && wipeKind(ev.folds)) wipeWait = { kind: wipeKind(ev.folds), folds: ev.folds, wait: WIPE_DELAY };
  // 千羽鶴：うまれたら鈴とはばたき（始まりの合図は、35回の小窓の解説）
  if (ev.judge?.kind === 'perfect' && ev.folds >= CRANE_FROM && !skipping) audio.playCrane?.(view.cranes.count);
});

game.on('over', ev => {
  endReached = ev.reachedEnd;
  if (endReached) endName = dict.ends.universe;
  else {
    const r = minAreaRect(game.poly);
    endName = r.long / Math.max(1e-6, r.short) > 3.2 ? dict.ends.thin : dict.ends.small;
  }
  endTimer = 0;
  analytics?.event?.('end', endReached ? { value: game.folds, reason: 'clear' } : { value: game.folds });
});

function updateTimers(dt) {
  if (bTime > 0) { bTime -= dt; if (bTime <= 0) hideBanner(); }
  if (milestone) {
    milestone.wait -= dt;
    if (milestone.wait <= 0) {
      const f = milestone.folds, w = worldFolds(f);
      milestone = null;
      const text = dict.milestones[w];
      if (text) {
        // 見晴らし・引きの絵がある回は、ワイプに解説をつける（カメラは紙からはなれない）。ない回は大きな文字
        if (!view.startWipe(wipeKind(f), f, text)) showBanner(text, formatThickness(thicknessMeters(w), lang).text, { mood: w >= 30 ? 'boom' : 'safe', dur: 1.6, prio: 2 });
        audio.playMilestone(w);
        analytics?.event?.('milestone', { value: f });
      }
    }
  }
  if (wipeWait) {
    wipeWait.wait -= dt;
    if (wipeWait.wait <= 0) {
      const { kind, folds } = wipeWait;
      wipeWait = null;
      const nx = nextLandmark(folds), w = worldFolds(folds);
      // 千羽鶴の始まりの解説は、1周目だけ
      const evText = w === 35 && folds !== w ? '' : dict.events?.[w];
      view.startWipe(kind, folds, evText || (nx ? dict.wipeNext(dict.landmarks[nx.key] || '', nx.folds - folds) : ''));
    }
  }
  if (loopWait) {
    loopWait.wait -= dt;
    if (loopWait.wait <= 0) {
      const { lap, folds } = loopWait;
      loopWait = null;
      showBanner(dict.loopTitle, dict.lap(lap), { mood: 'boom', dur: 2.0, prio: 2 });
      audio.playMilestone(42);
      analytics?.event?.('milestone', { value: folds });
    }
  }
  if (endTimer >= 0) {
    const before = endTimer;
    endTimer += dt;
    if (before < 0.7 && endTimer >= 0.7) {
      // 終わった理由（のこりが負けの線を切った）を見せる（2026-12-10 依頼者「80%で終わるのを説明してない」）
      const why = endReached ? `${formatThickness(thicknessMeters(worldFolds(game.folds)), lang).text} ｜ ${landName(landmarkFor(game.folds).key, lapOf(game.folds))}` : dict.endWhy(game.keepPct, LIMIT_PCT);
      showBanner(endName, why, { mood: 'boom', dur: 1.7, prio: 3 });
      if (endReached) audio.playCosmicMilestone(game.folds); else audio.playCollapse();
    }
    if (before < 2.5 && endTimer >= 2.5) { endTimer = -1; openResult(); }
  }
}

// ------------------------------------------------------------ 合図（触る前・しばらく触らないとき）
const hintEl = $('hint'), fingerEl = $('finger');
let demo = null, demoT = 0;
function stopDemo() {
  if (demo) view.setDemo(null);
  demo = null; demoT = 0;
  fingerEl.classList.remove('show', 'press');
}
function updateDemo(dt) {
  const want = !settingsOpen && !resultOpen && endTimer < 0 && game.phase === 'idle' && !game.over && !view.shotActive && !view.wipe && !milestone && !wipeWait && !loopWait && !view.diving && (!touchedEver || idle > 7) && !window.__paper?.noDemo;
  hintEl.classList.toggle('show', want && bTime <= 0);
  if (!want) { if (demo || demoT) stopDemo(); return; }
  const T = 2.7;
  const t0 = demoT % T;
  demoT += dt;
  const t = demoT % T;
  if (!demo || t < t0) demo = view.demoPair();
  if (!demo) return;
  let k = 0;
  if (t < 0.45) k = 0;
  else if (t < 1.55) k = ease((t - 0.45) / 1.1);
  else if (t < 1.95) k = 1;
  else if (t < 2.25) k = 1 - ease((t - 1.95) / 0.3);
  const F = [demo.G[0] + (demo.F[0] - demo.G[0]) * k, demo.G[1] + (demo.F[1] - demo.G[1]) * k];
  if (k > 0.002) view.setDemo(demo.G, F); else view.setDemo(null);
  const [sx, sy] = view.project(F[0], 0.004, F[1]);
  fingerEl.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
  fingerEl.classList.toggle('show', t > 0.12 && t < 2.45);
  fingerEl.classList.toggle('press', t > 0.3 && t < 1.95);
}

// ------------------------------------------------------------ 指・マウス
const LIFT = 46;          // スマホでは、つまんだ所を指の少し上に浮かせる（指で角が隠れないように）
const CANCEL_PX = 56;     // 一度外へ動かしてから、触った所のこの距離まで指を戻すと、めくれが平らに戻っていく（42px より内側で離すと、やめる）
let pid = null, isTouch = false, downX = 0, downY = 0, lift = 0, wentOut = false;
let lastF = null, lastMoveT = 0, vel = 0;

function blocked() { return settingsOpen || resultOpen || endTimer >= 0 || game.over || view.diving; }

stageEl.addEventListener('pointerdown', e => {
  if (blocked() || pid !== null) return;
  e.preventDefault();
  audio.unlock();
  if (view.shotActive) { view.cancelShot(); return; }
  if (game.phase === 'look') { game._cut(); view.syncCamera(); }
  view.cancelLift();   // 見晴らしの途中でも、触ればすぐ狙う向きに戻してつまむ
  if (!game.canGrab || game.over) return;
  const p = view.pick(e.clientX, e.clientY, 0);
  if (!p) return;
  const margin = Math.max(0.03, 30 / Math.max(1, view.pxPerUnit()));
  if (!game.tryGrab(p, margin)) return;
  pid = e.pointerId;
  isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
  downX = e.clientX; downY = e.clientY; lift = 0; wentOut = false;
  lastF = p; lastMoveT = performance.now(); vel = 0;
  try { stageEl.setPointerCapture(e.pointerId); } catch {}
});

function pointerF(e) {
  if (isTouch) {
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    lift = Math.max(lift, LIFT * clamp(moved / 30, 0, 1));
  }
  return view.pick(e.clientX, e.clientY - lift, 0);
}

stageEl.addEventListener('pointermove', e => {
  if (e.pointerId !== pid || game.phase !== 'drag') return;
  const F = pointerF(e);
  if (!F) return;
  const now = performance.now();
  const dt = Math.max(0.004, (now - lastMoveT) / 1000);
  if (lastF) vel = vel * 0.6 + 0.4 * Math.hypot(F[0] - lastF[0], F[1] - lastF[1]) / dt;
  lastF = F; lastMoveT = now;
  const back = Math.hypot(e.clientX - downX, e.clientY - downY);
  if (back > CANCEL_PX) wentOut = true;
  const k = clamp((back - CANCEL_PX * 0.5) / (CANCEL_PX * 0.5), 0, 1);
  game.moveDrag(F, wentOut ? k * k * (3 - 2 * k) : 1);
});

function endPointer(e, cancel) {
  if (e.pointerId !== pid) return;
  pid = null;
  vel = 0;
  if (game.phase !== 'drag') return;
  if (cancel) game.cancelDrag(); else game.endDrag();
}
stageEl.addEventListener('pointerup', e => endPointer(e, false));
stageEl.addEventListener('pointercancel', e => endPointer(e, true));
window.addEventListener('blur', () => { if (pid !== null) { pid = null; game.cancelDrag(); } });

// ------------------------------------------------------------ 設定
const settingsModal = $('settings-modal'), soundToggle = $('sound-toggle'), midRestart = $('mid-restart-btn');
const langBtns = [...document.querySelectorAll('[data-lang]')];
function openSettings() {
  settingsOpen = true;
  if (pid !== null) { pid = null; game.cancelDrag(); }
  midRestart.classList.toggle('hidden', !started && game.folds === 0);
  settingsModal.classList.remove('hidden');
  analytics?.pause?.();
}
function closeSettings() {
  settingsOpen = false;
  settingsModal.classList.add('hidden');
  analytics?.resume?.();
}
$('settings-btn').addEventListener('click', e => { e.stopPropagation(); openSettings(); });
$('settings-close').addEventListener('click', closeSettings);
window.addEventListener('keydown', e => { if (e.code === 'Escape' && settingsOpen) closeSettings(); });
soundToggle.addEventListener('click', () => {
  audio.unlock();
  audio.setMuted(!audio.muted);
  soundToggle.textContent = audio.muted ? dict.soundOff : dict.soundOn;
});
for (const b of langBtns) b.addEventListener('click', () => { lang = b.dataset.lang; saveLang(lang); applyLang(); });
midRestart.addEventListener('click', () => { closeSettings(); restart(true); });

function applyLang() {
  dict = getDict(lang);
  document.documentElement.lang = lang;
  document.title = dict.title;
  $('lbl-alt').textContent = dict.altLabel;
  $('lbl-folds').textContent = dict.foldLabel;
  $('lbl-keep').textContent = dict.keepLabel;
  $('hud-fold-unit').textContent = dict.foldUnit;
  $('lbl-settings').textContent = dict.settingsTitle;
  $('settings-btn').setAttribute('aria-label', dict.settingsTitle);
  $('settings-btn').title = dict.settingsTitle;
  $('lbl-sound').textContent = dict.soundLabel;
  $('lbl-lang').textContent = dict.langLabel;
  $('lbl-how-title').textContent = dict.howTitle;
  $('lbl-how-body').textContent = dict.howBody;
  $('settings-close').textContent = dict.close;
  midRestart.textContent = dict.restartMid;
  $('retry-btn').textContent = dict.retry;
  $('share-btn').textContent = dict.share;
  const rule = document.createElement('span');
  rule.className = 'hint-rule';
  rule.textContent = dict.hintRule(LIMIT_PCT);
  hintEl.replaceChildren(dict.hint, rule);
  hudLimit.textContent = dict.keepLimit(LIMIT_PCT);
  soundToggle.textContent = audio.muted ? dict.soundOff : dict.soundOn;
  for (const b of langBtns) b.classList.toggle('active', b.dataset.lang === lang);
  if (resultOpen && lastSummary) fillResult(lastSummary, true);
  // 確かめ用パネル（?debug のときだけ）の文字も言語に合わせる
  const dbgPanel = document.getElementById('dbg');
  if (dbgPanel) {
    const d = dict.dbg, q = a => dbgPanel.querySelector(`[data-a="${a}"]`);
    q('next').textContent = d.next; q('p').textContent = d.perfect;
    q('g').textContent = d.good; q('s').textContent = d.skew;
    q('go').textContent = d.go; q('reset').textContent = d.reset;
    const inp = dbgPanel.querySelector('input');
    if (inp) inp.placeholder = d.ph;
  }
}

// ------------------------------------------------------------ 結果
const resultLayer = $('result-layer');
function titleKey(folds) {
  if (lapOf(folds) > 1) return 'otherEarth';
  if (folds >= 116) return 'shoji';
  if (folds >= 113) return 'takoyaki';
  if (folds >= 110) return 'cat';
  if (folds >= 105) return 'box';
  if (folds >= 103) return 'universe';
  if (folds >= 88) return 'andromeda';
  if (folds >= 69) return 'star';
  if (folds >= 51) return 'sun';
  if (folds >= 42) return 'moon';
  if (folds >= 30) return 'space';
  if (folds >= 26) return 'fuji';
  if (folds >= 22) return 'tower';
  if (folds >= 15) return 'ceiling';
  if (folds >= 8) return 'wall';
  return 'start';
}
function styleKey(history) {
  if (history.length < 3) return null;
  const n = { perfect: 0, good: 0, skew: 0, over: 0, short: 0 };
  for (const h of history) n[h.kind] = (n[h.kind] || 0) + 1;
  if ((n.perfect + n.good) / history.length >= 0.6) return n.perfect >= n.good ? 'perfect' : 'good';
  return ['skew', 'over', 'short'].sort((a, b) => n[b] - n[a])[0];
}
function makeSummary() {
  const folds = game.folds;
  const r = minAreaRect(game.poly);
  const ca = Math.cos(-r.longAngle), sa = Math.sin(-r.longAngle);
  const sk = styleKey(game.history);
  return {
    folds,
    thicknessM: thicknessMeters(worldFolds(folds)),
    landmarkKey: landmarkFor(folds).key,
    lap: lapOf(folds),
    keepPct: game.keepPct,
    perfects: game.perfects,
    cranes: folds >= CRANE_FROM ? view.cranes.count : null,
    bestStreak: game.bestStreak,
    titleKey: titleKey(folds),
    styleKey: sk,
    shape: game.poly.map(([x, z]) => [x * ca - z * sa, x * sa + z * ca]),
  };
}
let snapCanvas = null;
function fillResult(s, redraw = false) {
  s.title = dict.titles[s.titleKey];
  s.style = s.styleKey ? dict.styles[s.styleKey] : '';
  const alt = formatThickness(s.thicknessM, lang);
  const next = nextLandmark(s.folds);
  $('result-meta').textContent = dict.resultMeta(s.folds, s.keepPct, s.perfects, s.cranes);
  $('result-num-val').textContent = alt.value;
  $('result-num-unit').textContent = alt.unit;
  $('result-land').textContent = dict.resultLand(landName(s.landmarkKey, s.lap), next ? dict.landmarks[next.key] : '', next ? next.folds - s.folds : 0);
  $('result-name').textContent = s.title;
  if (redraw) drawCard(s);
}
async function drawCard(s) {
  // 字体可能加载不到（离线 / 字体 CDN 被挡）。最多等 2.5 秒，然后用系统字体照常画
  try {
    await Promise.race([
      Promise.all([
        document.fonts?.load?.('48px "Mochiy Pop One"'),
        document.fonts?.load?.('48px "ZCOOL KuaiLe"'),
        document.fonts?.load?.('48px "Noto Sans SC"'),
      ]),
      new Promise(r => setTimeout(r, 2500)),
    ]);
  } catch {}
  lastCard = renderResultCard({ snapshotCanvas: snapCanvas, summary: s, dict, lang });
  $('result-img').src = lastCard.toDataURL('image/png');
}
function openResult() {
  hideBanner();
  if (started) { started = false; analytics?.finish('completed'); }
  try { snapCanvas = view.snapshot(960, 444); } catch { snapCanvas = null; }
  lastSummary = makeSummary();
  resultOpen = true;
  $('share-toast').textContent = '';
  fillResult(lastSummary, false);
  resultLayer.classList.remove('hidden');
  resultLayer.scrollTop = 0;
  window.PaguonAds?.result($('rAd'));
  drawCard(lastSummary);
  const slot = $('next-slot');
  slot.innerHTML = '';
  import('./paguon-next.js?v=53b82a24969bc81c')
    .then(m => m.nextGameCard('paper-space', { analytics, big: lastSummary.folds >= 30 }))
    .then(card => { if (card && resultOpen && slot.isConnected) slot.append(card); })
    .catch(() => {});
}
function restart(abandoned) {
  if (abandoned && started) analytics?.finish('abandoned');
  started = false;
  resultOpen = false;
  resultLayer.classList.add('hidden');
  window.PaguonAds?.clear($('rAd'));
  $('next-slot').innerHTML = '';
  hideBanner();
  milestone = null; wipeWait = null; loopWait = null; endTimer = -1;
  if (pid !== null) pid = null;
  game.reset();
  view.reset();
  foldsShown = 0;
  idle = 0;
  lastSummary = null; lastCard = null; snapCanvas = null;
}
$('retry-btn').addEventListener('click', () => { audio.unlock(); restart(false); });
$('share-btn').addEventListener('click', async () => {
  if (!lastCard || !lastSummary) return;
  const res = await shareResult({ cardCanvas: lastCard, summary: lastSummary, dict, lang });
  if (res === 'shared') $('share-toast').textContent = dict.sharedToast;
  else if (res === 'saved') $('share-toast').textContent = dict.savedToast;
});

// ------------------------------------------------------------ 毎フレーム
applyLang();
let last = performance.now();
function tick(dt, draw = true) {
  if (!settingsOpen) {
    game.update(dt);
    idle = game.phase === 'drag' ? 0 : idle + dt;
    updateTimers(dt);
    updateDemo(dt);
    vel *= Math.pow(0.02, dt);
    audio.updateRustle(game.phase === 'drag' ? vel * 2.2 : 0, Math.min(1, game.folds / 30), false);
  }
  view.update(settingsOpen ? 0 : dt, draw);
  updateHud();
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  tick(dt);
}
requestAnimationFrame(frame);

// 試すとき用（?debug）：コンソールから折りを進める
if (isDebug) {
  window.__paper = {
    game, view,
    // 時間を進める（画面が裏にあっても確かめられるように）
    // draw=false のときは描かない（飛ばし見で数百回まわすと、描画だけで数十秒かかるため）
    step(sec, dt = 1 / 30, draw = false) { for (let t = 0; t < sec; t += dt) tick(dt, draw); view.update(0, draw); },
    // お手本どおりに折る（err：指を離す点のずれ）
    fold(err = 0, side = 0) {
      if (game.phase === 'look') { game._cut(); view.syncCamera(); }
      const d = view.demoPair(); if (!d) return 'no';
      const L = Math.hypot(d.F[0] - d.G[0], d.F[1] - d.G[1]) || 1, ux = (d.F[0] - d.G[0]) / L, uz = (d.F[1] - d.G[1]) / L;
      game.tryGrab(d.G); game.moveDrag([d.F[0] + ux * err + uz * side, d.F[1] + uz * err - ux * side]); game.endDrag();
      return game.phase;
    },
  };
  const api = window.__paper;
  // n 回まで一気に進める（音・振動・節目の絵は飛ばす）。n が今より前なら最初からやり直す
  api.jumpTo = n => {
    n = Math.max(0, Math.min(DEBUG_MAX_FOLDS, n | 0));
    if (n < game.folds || game.over || resultOpen) restart(true);
    skipping = true;
    const wasMuted = audio.muted; audio.muted = true;
    const clear = () => { milestone = null; wipeWait = null; loopWait = null; view.shot = null; view.lift = null; view.endWipe(true); };
    for (let guard = 0; game.folds < n && !game.over && guard < DEBUG_MAX_FOLDS + 50; guard++) {
      const before = game.folds;
      if (api.fold(0) === 'no') break;
      // 1回分が数えられるまで進める（数える前に次を折ると、1回多くなる）
      for (let t = 0; t < 4 && game.folds === before && !game.over; t += 0.1) api.step(0.1);
      clear();
    }
    api.step(1.0); clear(); hideBanner();
    // 飛ばし見のあと、最後に1回だけ描いて画面を合わせる
    view.syncCamera(); view.update(0, true);
    audio.muted = wasMuted; skipping = false;
    touchedEver = true; idle = 0;
    return game.folds;
  };
  // 次の名所の1回手前まで飛ばして、その1回はふつうに折る（出来事と解説を見る）
  api.nextEvent = () => {
    const nx = nextLandmark(game.folds);
    if (!nx) return game.folds;
    if (nx.folds - 1 > game.folds) api.jumpTo(nx.folds - 1);
    api.fold(0);
    return nx.folds;
  };
  // 飛ばし見パネル（?debug のときだけ。左はしの縦一列で、紙の操作のじゃまをしない）
  const panel = document.createElement('div');
  panel.id = 'dbg';
  panel.innerHTML = `
    <button data-a="toggle" class="dbg-tog">DBG</button>
    <div class="dbg-body">
      <button data-a="next">${dict.dbg.next}</button>
      <button data-a="p">${dict.dbg.perfect}</button>
      <button data-a="g">${dict.dbg.good}</button>
      <button data-a="s">${dict.dbg.skew}</button>
      <div class="dbg-row"><input type="number" min="0" max="102" inputmode="numeric" placeholder="${dict.dbg.ph}"><button data-a="go">${dict.dbg.go}</button></div>
      <button data-a="reset">${dict.dbg.reset}</button>
    </div>`;
  document.body.append(panel);
  const input = panel.querySelector('input');
  panel.addEventListener('click', e => {
    const a = e.target.closest('button')?.dataset.a;
    if (!a) return;
    audio.unlock();
    if (a === 'toggle') { panel.classList.toggle('closed'); return; }
    if (game.over || resultOpen) restart(true);
    if (a === 'next') api.nextEvent();
    else if (a === 'p') api.fold(0);
    else if (a === 'g') api.fold(0.0075);
    else if (a === 's') api.fold(0.03);
    else if (a === 'go' && input.value !== '') { api.jumpTo(+input.value); input.blur(); }
    else if (a === 'reset') restart(true);
  });
  // ?debug&to=26 なら、開いてすぐ 26 回まで進める
  const to = new URLSearchParams(location.search).get('to');
  if (to !== null) setTimeout(() => api.jumpTo(+to), 400);
}
