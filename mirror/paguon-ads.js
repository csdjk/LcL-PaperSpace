// 結果画面の広告（2026-11-24〜、依頼者の決定「結果画面に毎回出す」）
//   ゲーム側：<script src="/paguon-ads.js?v=1"></script> を読み、結果画面を出すたびに
//   window.PaguonAds?.result(枠の要素)、結果画面を閉じるときに window.PaguonAds?.clear(枠の要素)。
//   SDK が読めなくてもゲームは止まらないように、呼ぶ側は必ず ?. で呼ぶ。
// 決まり：
//   - 出すのは結果画面だけ。タイトル・イントロ・カウントダウン・プレイ中・リプレイには出さない。
//   - 枠は「もう一回」などのボタンから離す（誤タップ防止）。画面の最下部に置かない（Android の X のアプリ内ブラウザで隠れる）。
//   - 本物の広告は paguon.com だけ。localhost・pages.dev（試遊）・自動操作では「試験表示」の箱を出す（架空の表示を数えさせない）。
//     試遊で本物を1回だけ見たいときは URL に ?paguon-ads-real を付ける。
//   - 中身は媒体ごとの枠のページ（dist/ad-frame*.html、媒体のタグをそのまま。Pages は .html を付けると拡張子なしへ転送するので、はじめから付けない）。
//   - 媒体の出し分け（2026-12-10〜、依頼者の決定「AdSense までのつなぎに、AdMax とアイモバイルを比べる」）：
//     表示のたびに weight の割合でくじを引く。比べるのは各媒体の管理画面の「1000回表示あたりの報酬」。
//     試遊で決め打ちするときは ?paguon-ads=admax / ?paguon-ads=imobile。
(() => {
  const W = 300, H = 250;
  const FRAMES = {
    admax: { src: '/ad-frame?v=1', weight: 1 },            // 忍者AdMax（dist/ad-frame.html）
    imobile: { src: '/ad-frame-imobile?v=1', weight: 1 }   // アイモバイル（dist/ad-frame-imobile.html、2026-12-11 タグを貼った）
  };
  const params = new URLSearchParams(location.search);
  const real = params.has('paguon-ads-real') ||
    (/(^|\.)paguon\.com$/.test(location.hostname) && !navigator.webdriver);
  function pick(rand = Math.random()) {
    const forced = params.get('paguon-ads');
    if (FRAMES[forced]) return forced;
    const names = Object.keys(FRAMES).filter(n => FRAMES[n].weight > 0);
    const total = names.reduce((a, n) => a + FRAMES[n].weight, 0);
    let r = rand * total;
    for (const n of names) { r -= FRAMES[n].weight; if (r < 0) return n; }
    return names[names.length - 1] || 'admax';
  }
  function clear(slot) {
    if (!slot) return;
    slot.replaceChildren(); slot.hidden = true; delete slot.dataset.adAt;
  }
  function result(slot) {
    if (!slot) return;
    // 同じ結果画面で2回呼ばれても、出したばかりの広告を取り替えない
    if (slot.firstChild && Date.now() - Number(slot.dataset.adAt || 0) < 15000) return;
    clear(slot);
    // 300px に足りない所では出さない（枠を見せてから幅を測る。見えていない画面で呼ばれたら測らずに置く）
    slot.hidden = false;
    if (slot.clientWidth && slot.clientWidth < W) { clear(slot); return; }
    const AD_ZH = (document.documentElement.lang || 'ja').toLowerCase().startsWith('zh');
    const label = document.createElement('span');
    label.textContent = AD_ZH ? '广告' : '広告';
    label.style.cssText = 'display:block;font-size:11px;line-height:1.4;color:#47404A;text-align:center;margin:0 0 2px';
    const net = pick();
    let unit;
    if (real) {
      unit = document.createElement('iframe');
      unit.src = FRAMES[net].src; unit.title = AD_ZH ? '广告' : '広告';
      unit.width = W; unit.height = H; unit.scrolling = 'no'; unit.setAttribute('frameborder', '0');
    } else {
      unit = document.createElement('div');
      unit.textContent = AD_ZH ? `广告（测试展示｜${net}）` : '広告（試験表示｜' + net + '）';
      unit.style.cssText = 'display:flex;align-items:center;justify-content:center;font-size:13px;color:#47404A;background:#E9E2D6';
    }
    unit.style.display = unit.style.display || 'block';
    unit.style.width = W + 'px'; unit.style.height = H + 'px'; unit.style.border = '0'; unit.style.margin = '0 auto';
    slot.replaceChildren(label, unit);
    slot.dataset.adNet = net;
    slot.dataset.adAt = String(Date.now());
    slot.hidden = false;
  }
  window.PaguonAds = { result, clear, pick };
})();
