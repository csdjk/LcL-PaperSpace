// 文字の動き（試し：つり革バランス。2026-11-11 依頼者が見本ページで決定）
//   U2「ぴょこぴょこ」：文字がそれぞれ、上へだけカクッと浮く（コマ撮りのように 10回/秒、下には沈まない）
//   ＋「気持ちで強さを変える」：出来事が強いほど大きく速く。予告の帯はほとんど動かない
//   文字は .fx-c（出方・消え方）の中の .fx-j（震え）に分ける。元の要素の中の作り（<br>・印など）は残す
export const MOTION = { amp: 1.2, fps: 10 }; // 見本ページの値（震え 1.2px・10回/秒）
export const MOOD = {
  safe: { a: 0.6, f: 1 },    // セーフ！・駅名など小さな出来事
  boom: { a: 2.0, f: 1.6 },  // 大迷惑！・転倒…
  count: { a: 1.0, f: 1.2 }, // 3・2・1・スタート！
  band: { a: 0.7, f: 1 },    // 「特急｜海沿い」の帯・めざせ
  ann: { a: 0.25, f: 0.8 },  // 予告の帯（読みやすさを優先）
  title: { a: 0.8, f: 0.9 }, // タイトルの文字
};
const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = n => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };

// 要素の中の文字を1文字ずつ .fx-c > .fx-j に分ける（空白はそのまま）。分けた .fx-c を返す
export function split(el) {
  const out = [];
  const walk = node => {
    for (const c of [...node.childNodes]) {
      if (c.nodeType === 3) {
        const frag = document.createDocumentFragment();
        for (const ch of c.textContent) {
          if (/\s/.test(ch)) { frag.append(ch); continue; }
          const s = document.createElement('span'); s.className = 'fx-c';
          const j = document.createElement('span'); j.className = 'fx-j'; j.textContent = ch;
          s.appendChild(j); frag.append(s); out.push(s);
        }
        c.replaceWith(frag);
      } else if (c.nodeType === 1 && !c.classList.contains('fx-c')) walk(c);
    }
  };
  walk(el);
  return out;
}

// ぴょこぴょこ：同じ文字列の文字は同じ時計で、コマごとに上へカクッと浮く
const items = new Set();
let raf = 0;
function loop(now) {
  raf = 0;
  for (const it of items) {
    if (!it.el.isConnected) { items.delete(it); continue; }
    const step = Math.floor((now - it.t0) / 1000 * it.fps);
    it.el.style.transform = `translateY(${(-rnd(step + it.seed) * it.amp * 1.6).toFixed(2)}px)`;
  }
  if (items.size) raf = requestAnimationFrame(loop);
}
export function hop(el, mood = 'safe', chars = null) {
  chars ||= split(el);
  if (reduce) return { stop() {} };
  const m = MOOD[mood] || MOOD.safe, t0 = performance.now(), mine = [];
  for (const c of chars) {
    const it = { el: c.querySelector('.fx-j') || c, t0, amp: MOTION.amp * m.a, fps: MOTION.fps * m.f, seed: Math.random() * 1000 };
    items.add(it); mine.push(it);
  }
  if (!raf) raf = requestAnimationFrame(loop);
  return { chars, stop() { for (const it of mine) { items.delete(it); it.el.style.transform = ''; } } };
}

// アニメーションの終わりを待つ。画面が裏で止まっていても進むように、タイマーの保険を付ける
const done = (a, ms) => Promise.race([a.finished.catch(() => {}), new Promise(r => setTimeout(r, ms + 80))]);
// 出方・消え方（短く素直に。震えが主役）
export function popIn(chars, stagger = 15) {
  return Promise.all(chars.map((c, i) => done(c.animate([
    { transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1.06)', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 },
  ], { duration: 220, delay: i * stagger, easing: 'ease-out', fill: 'both' }), 220 + i * stagger)));
}
export function popOut(chars, stagger = 9) {
  return Promise.all(chars.map((c, i) => done(c.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(.85)', opacity: 0 }],
    { duration: 180, delay: i * stagger, fill: 'both' }), 180 + i * stagger)));
}
// 1回出して、震わせて、消す（ポップ文字用）。終わったら resolve
export async function showText(el, mood, holdMs) {
  const chars = split(el);
  await popIn(chars);
  const h = hop(el, mood, chars);
  await new Promise(r => setTimeout(r, holdMs));
  h.stop();
  await popOut(chars);
}
