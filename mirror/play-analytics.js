/* Paguon first-party play measurement. No game state depends on delivery. */
(() => {
  'use strict';
  const allowed = location.protocol === 'https:' && ['paguon.com', 'www.paguon.com'].includes(location.hostname)
    && !navigator.webdriver && !document.prerendering;
  const excluded = () => document.cookie.split(';').some(c => c.trim() === '__Host-paguon_analytics=off');
  const day = ms => new Date(ms + 32400000).toISOString().slice(0, 10);
  const DAY = 86400000;
  const noop = Object.freeze({ start() {}, pause() {}, resume() {}, finish() {}, activity() {}, waiting() {}, event() {}, screen() {}, leave() {} });
  const instances = new Set();
  const scriptRevision = document.currentScript?.dataset.gameRevision || null;
  const viewId = crypto.randomUUID();
  let session = null, launch = null;
  // 別のゲームの結果画面の「つぎのゲーム」札から来たページか（札は prepareHop で印を残してから移る）。読んだら印は消す
  const HOP_KEY = 'paguon-hop-v1', GAME_ID = /^[a-z0-9-]{1,40}$/;
  const arrivedFor = (() => { try { const h=JSON.parse(sessionStorage.getItem(HOP_KEY)); sessionStorage.removeItem(HOP_KEY); const age=Date.now()-h?.at; return h && GAME_ID.test(h.to) && age>=0 && age<60000 ? h.to : null; } catch { return null; } })();
  let identityQueue=Promise.resolve();
  function identityRequest(send) {
    try { if(window.parent && window.parent!==window && window.parent.location.origin===location.origin && window.parent.PaguonAnalytics?.identityRequest)return window.parent.PaguonAnalytics.identityRequest(send); } catch {}
    const run=()=>navigator.locks ? navigator.locks.request('paguon-play-cookie',send) : send();
    const pending=identityQueue.then(run,run);identityQueue=pending.catch(()=>{});return pending;
  }
  function context(gameId) {
    if (!allowed || excluded()) return null;
    try {
      if (window.parent && window.parent !== window && window.parent.location.origin === location.origin) {
        const inherited = window.parent.PaguonGarage?.contextFor(window, gameId) || window.parent.PaguonAnalytics?.launchContext(gameId);
        if (inherited) return { ...inherited,revision:scriptRevision };
      }
    } catch {}
    const now=Date.now();
    try { session=JSON.parse(sessionStorage.getItem('paguon-visit-v1')) || session; } catch {}
    if (!session || !/^[a-f0-9-]{36}$/.test(session.id) || !Number.isFinite(session.at) || now-session.at>=1800000 || session.at>now) session={id:crypto.randomUUID(),at:now};
    session.at=now;
    try { sessionStorage.setItem('paguon-visit-v1',JSON.stringify(session)); } catch {}
    return { version:1,sessionId:session.id,viewId,openId:null,source:gameId && gameId===arrivedFor ? 'result' : 'direct',position:null,
      device:typeof matchMedia==='function' ? matchMedia('(pointer: coarse)').matches ? 'touch' : 'pointer' : 'unknown',
      viewport:typeof innerWidth==='number' ? innerWidth<640 ? 'small' : innerWidth<1024 ? 'medium' : 'large' : 'unknown',revision:scriptRevision };
  }
  function touchSession(r) {
    if (!r.context || r.total<=(r.visitActive || 0) || !permittedSession()) return;
    r.visitActive=r.total;
    try { const s=JSON.parse(sessionStorage.getItem('paguon-visit-v1'));if(s?.id===r.context.sessionId)sessionStorage.setItem('paguon-visit-v1',JSON.stringify({...s,at:Date.now()})); } catch {}
    if(session?.id===r.context.sessionId)session.at=Date.now();
  }
  function permittedSession() { return allowed && !excluded(); }
  const sampled = id => permittedSession() && typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id) &&
    Number.parseInt(id.slice(0, 8), 16) < Math.ceil(0.1 * 2 ** 32);
  function sendEngagement(payload) {
    return identityRequest(() => permittedSession() && fetch('/api/play-events', {
      method: 'POST', credentials: 'same-origin', keepalive: true, signal: AbortSignal.timeout(7000),
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    }));
  }
  const garagePending = new Set();
  const GARAGE_SENT = 'paguon-garage-sent-v1';
  let garageSent = {};
  function recordGarageUsage(sessionId, kind) {
    if (!sampled(sessionId) || !['ready', 'used'].includes(kind)) return;
    try { garageSent = JSON.parse(sessionStorage.getItem(GARAGE_SENT)) || garageSent; } catch {}
    const key = sessionId + ':' + kind;
    if (garageSent.sessionId === sessionId && (garageSent[kind] || garageSent.used) || garagePending.has(key)) return;
    garagePending.add(key);
    sendEngagement({ type: 'garage-usage', version: 1, sessionId, kind }).then(response => {
      if (!response?.ok) return;
      if (garageSent.sessionId !== sessionId) garageSent = { sessionId };
      garageSent[kind] = true;
      try { sessionStorage.setItem(GARAGE_SENT, JSON.stringify(garageSent)); } catch {}
    }).catch(() => {}).finally(() => garagePending.delete(key));
  }
  let recommendationQueue = [], recommendationTimer = 0;
  function flushRecommendations() {
    if (!recommendationQueue.length) return;
    clearTimeout(recommendationTimer);
    recommendationTimer = 0;
    const batch = recommendationQueue;
    recommendationQueue = [];
    if (!permittedSession() || !batch.length) return;
    const { sessionId } = batch[0];
    const events = batch.filter(event => event.sessionId === sessionId).map(({ event }) => event);
    for (let index = 0; index < events.length; index += 20) {
      sendEngagement({ type: 'recommendation', version: 1, sessionId, events: events.slice(index, index + 20) }).catch(() => {});
    }
  }
  function recordRecommendation(sessionId, event) {
    if (!sampled(sessionId)) return;
    if (recommendationQueue.length && recommendationQueue[0].sessionId !== sessionId) flushRecommendations();
    recommendationQueue.push({ sessionId, event });
    if (recommendationQueue.length === 20) flushRecommendations();
    else if (!recommendationTimer) recommendationTimer = setTimeout(flushRecommendations, 500);
  }
  window.addEventListener('pagehide', flushRecommendations);
  function signalGarage(gameId, method, value) {
    try { if (window.parent !== window) window.parent.PaguonGarage?.signal(window, gameId, method, value); } catch {}
  }
  const countable = new Set(['pause','idle','disconnect']);
  function create(gameId, options = {}) {
    if (!allowed) {
      if (!window.PaguonGarageFrame) return noop;
      return Object.fromEntries(Object.keys(noop).map(method => [method, value => signalGarage(gameId, method, value)]));
    }
    let current = null, observer = null, restore = null;
    const heldKeys = new Set(), heldPointers = new Set();
    const permitted = () => !excluded();
    function capture(r) {
      if (!r.trace || r.finalized) return;
      try { r.snapshot = { ...options.snapshot(), paused: r.paused, hidden: !r.visible, idle: !r.waiting && !heldKeys.size && !heldPointers.size && performance.now() - r.lastInput >= 60000 }; } catch {}
    }
    function record(r, kind, data = {}, after = false, gameplay = false) {
      if (!r?.trace || !permitted()) return;
      if (!after && (gameplay || countable.has(kind))) r.counts[kind]=Math.min(1000000,(r.counts[kind] || 0)+1);
      const list = after ? r.after : r.events, atMs = Math.max(0, Math.floor(r.ready ? performance.now() - r.perfOrigin : 0));
      const previous = list.at(-1);
      if (previous && previous.kind === kind && atMs - previous.atMs < 1000 && JSON.stringify(previous.data) === JSON.stringify(data)) previous.count = Math.min(1000000, previous.count + 1);
      else list.push({ kind, atMs, activeMs: r.total, count: 1, data: { ...data } });
      if (!after) while (list.length && list[0].activeMs < r.total - 60000) list.shift();
      while (list.length > (after ? 12 : 40)) { list.shift(); r.omitted = Math.min(10000000, r.omitted + 1); }
      r.dirty = true;
    }
    function trace(r) {
      capture(r);
      if (!r.finalized) while (r.events.length && r.events[0].activeMs < r.total - 60000) r.events.shift();
      return { version: 1, snapshot: { ...r.snapshot }, screen: r.screen, events: r.events.map(e => ({ ...e, data: { ...e.data } })), after: r.after.map(e => ({ ...e, data: { ...e.data } })), omitted: r.omitted, exit: r.exit };
    }
    const post = async body => {
      for (let attempt = 0; attempt < 3 && permitted(); attempt++) {
        try {
          const response = await fetch('/api/play-events', { method: 'POST', credentials: 'same-origin', keepalive: true,
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(7000) });
          if (response.ok) return body.type === 'start' && response.status !== 204 ? await response.json() : true;
          if (response.status < 500 && response.status !== 429) return null;
        } catch { /* finite retries, no logging or persistent delivery queue */ }
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, (attempt + 1) * 1000));
      }
      return null;
    };
    function accrue(r) {
      const now = performance.now();
      if (!r.ready) { r.last = now; return; }
      const wall = r.serverOrigin + (now - r.perfOrigin);
      const delta = Math.max(0, now - r.last);
      let duration = 0;
      if (!r.paused && r.visible && permitted()) {
        const continuous = r.waiting || heldKeys.size > 0 || heldPointers.size > 0;
        duration = Math.min(delta, 2000, continuous ? delta : Math.max(0, r.lastInput + 60000 - r.last));
      }
      // Integer cumulative daily totals give retries the same immutable meaning.
      duration += r.fraction || 0;
      r.fraction = duration % 1;
      duration = Math.floor(duration);
      let from = wall - duration;
      while (duration > 0) {
        const date = day(from);
        const boundary = Date.parse(date + 'T00:00:00+09:00') + DAY;
        const part = Math.min(duration, Math.max(1, Math.ceil(boundary - from)));
        r.days[date] = (r.days[date] || 0) + part;
        r.total += part; duration -= part; from += part;
      }
      r.last = now;
    }
    function packet(r, type, outcome) {
      const detail = r.trace ? trace(r) : null;
      const { paused,hidden,idle,...state } = r.snapshot;
      return { type, playId: r.id, seq: ++r.seq, activeMs: r.total, days: { ...r.days }, ...(outcome ? { outcome } : {}), ...(detail ? { trace: detail } : {}),
        ...(detail && type!=='trace' ? {summary:{version:1,state,counts:{...r.counts}}} : {}) };
    }
    function queue(r, type, outcome) {
      if (!permitted() || r.failed) return;
      if (type!=='trace') touchSession(r);
      const message = packet(r, type, outcome);
      if (type === 'end') { r.ending = message; r.pending = null; } else r.pending = message;
      r.lastSent = performance.now(); r.dirty = false;
      drain(r).catch(() => { r.failed = true; });
    }
    async function drain(r) {
      if (r.sending || r.failed) return;
      r.sending = true;
      try {
        if (!r.ready) {
          const begin = () => post({ type: 'start', playId: r.id, gameId, mode: r.mode, ...(r.context ? {context:r.context} : {}), ...(r.trace ? { traceVersion: 1, trace: { ...trace(r), events: [], after: [] } } : {}) });
          const answer = await identityRequest(begin);
          if (!answer || typeof answer.serverTime !== 'number') { r.failed = true; return; }
          // A busy day: the server keeps only the basic record for this play (D1 write budget).
          if (answer.detail === 'basic') { r.trace = false; r.basic = true; r.events = []; r.after = []; }
          r.ready = true; r.serverOrigin = answer.serverTime; r.perfOrigin = r.last = performance.now();
        }
        while ((r.ending || r.pending) && permitted()) {
          const message = r.ending || r.pending;
          if (r.ending) r.ending = null; else r.pending = null;
          if (!await post(message)) { r.failed = true; break; }
        }
      } finally { r.sending = false; }
    }
    function finish(outcome = 'abandoned', leaving = false, reason = null) {
      const r = current; if (!r) return;
      accrue(r); capture(r); current = null;
      r.finalized = true; r.finalizedAt = performance.now();
      if (leaving) r.left = true;
      if (outcome === 'abandoned') { r.exit = reason || 'home'; r.screen = r.exit === 'home' ? 'title' : 'leaving'; record(r, r.exit === 'retry' ? 'retry' : r.exit === 'home' ? 'home' : 'leave', {}, true); }
      else { r.screen = 'result'; record(r, 'result', {}, true); }
      observer = r.trace ? r : null;
      if (leaving && r.ready && permitted()) {
        r.pending = null;
        const message = packet(r, 'end', outcome);
        fetch('/api/play-events', { method: 'POST', credentials: 'same-origin', keepalive: true,
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(message) }).catch(() => {});
      } else queue(r, 'end', outcome);
    }
    const api = {
      start(mode = 'default') {
        if (current) finish('abandoned', false, 'retry');
        else if (observer && observer.exit !== 'retry') { record(observer, 'retry', {}, true); queue(observer, 'trace'); }
        observer = null;
        if (!permitted()) return;
        const now = performance.now();
        current = { id: crypto.randomUUID(), mode, seq: 0, days: {}, total: 0, last: now, lastSent: now, lastInput: now, paused: false, visible: !document.hidden, waiting: false, ready: false,
          context:context(gameId),trace: typeof options.snapshot === 'function', snapshot: {}, counts:{}, events: [], after: [], omitted: 0, exit: null, screen: 'playing', finalized: false };
        drain(current).catch(() => {});
      },
      pause() { if (current && !current.paused) { accrue(current); current.paused = true; current.screen = 'paused'; record(current, 'pause'); queue(current, 'progress'); } heldKeys.clear(); heldPointers.clear(); },
      resume() { if (current?.paused) { accrue(current); current.paused = false; current.screen = 'playing'; current.lastInput = performance.now(); record(current, 'resume'); queue(current, 'progress'); } },
      finish(outcome = 'abandoned') { if (!current && observer && outcome === 'abandoned') { api.screen('title'); return; } finish(outcome); },
      activity() { if (current) { accrue(current); current.lastInput = performance.now(); } },
      waiting(value) { if (current && current.waiting !== !!value) { accrue(current); current.waiting = !!value; record(current, 'active'); } },
      event(kind, data = {}) { if (current?.trace && !current.paused && current.visible) { accrue(current); record(current, kind, data, false, true); } },
      screen(value) {
        const r = current || observer;
        if (!r?.trace || !['playing','paused','result','replay','title','waiting'].includes(value) || r.screen === value) return;
        r.screen = value;
        if (r.finalized) { record(r, value === 'replay' ? 'replay' : value === 'title' ? 'home' : 'result', {}, true); queue(r, 'trace'); }
        else { capture(r); queue(r, 'progress'); }
      },
      leave(reason = 'pagehide') {
        if (!['home','retry','player-close','pagehide','next'].includes(reason)) return;
        if (current) { finish('abandoned', true, reason); return; }
        const r = observer; if (!r?.trace || r.left || !permitted()) return;
        r.left = true; r.exit = reason; r.screen = 'leaving'; record(r, 'leave', {}, true);
        if (r.ready && !r.failed) { const message = packet(r, 'trace'); fetch('/api/play-events', { method:'POST',credentials:'same-origin',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify(message) }).catch(() => {}); }
      }
    };
    // Measurement must never break a game, even when storage, network, or crypto fail.
    const safe = Object.fromEntries(Object.entries(api).map(([name, fn]) => [name, (...args) => {
      signalGarage(gameId, name, args[0]);
      try { fn(...args); } catch {}
    }]));
    function visibility(visible) {
      if (!current || current.garageVisible === visible) return;
      accrue(current);
      current.garageVisible = visible;
      current.visible = visible && !document.hidden;
    }
    document.addEventListener('keydown', e => { if (!e.isTrusted || e.metaKey || e.ctrlKey || e.altKey) return; safe.activity(); heldKeys.add(e.code); }, { passive: true });
    document.addEventListener('keyup', e => { if (e.isTrusted) { safe.activity(); heldKeys.delete(e.code); } }, { passive: true });
    document.addEventListener('pointerdown', e => { if (e.isTrusted) { safe.activity(); heldPointers.add(e.pointerId); } }, { passive: true });
    document.addEventListener('pointermove', e => { if (e.isTrusted && (e.movementX || e.movementY)) safe.activity(); }, { passive: true });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) document.addEventListener(type, e => { if (e.isTrusted) { safe.activity(); heldPointers.delete(e.pointerId); } }, { passive: true });
    window.addEventListener('blur', () => { heldKeys.clear(); heldPointers.clear(); });
    document.addEventListener('visibilitychange', () => { if (current) { accrue(current); current.visible = !document.hidden && current.garageVisible !== false; current.screen = document.hidden ? 'hidden' : current.paused ? 'paused' : 'playing'; record(current, document.hidden ? 'hidden' : 'visible'); current.last = performance.now(); queue(current, 'progress'); } if (document.hidden) { heldKeys.clear(); heldPointers.clear(); } });
    window.addEventListener('pagehide', () => { restore = current ? { mode: current.mode, paused: current.paused } : null; safe.leave('pagehide'); });
    window.addEventListener('pageshow', e => { if (e.persisted && restore) { safe.start(restore.mode); if (restore.paused) safe.pause(); restore = null; } });
    window.addEventListener('storage', () => { if (!permitted()) { if (current) current.pending = null; current = observer = null; } });
    setInterval(() => {
      try {
        if (!permitted()) { if (current) current.pending = null; current = observer = null; return; }
        if (observer && performance.now() - observer.finalizedAt > 1800000) observer = null;
        if (current) {
          accrue(current); capture(current);
          const idle = !!current.snapshot.idle;
          if (current.trace && idle !== !!current.wasIdle) { current.wasIdle = idle; current.screen = idle ? 'idle' : current.paused ? 'paused' : 'playing'; record(current, idle ? 'idle' : 'active'); }
          if (performance.now() - (current.lastSent || 0) >= (current.basic ? 60000 : current.dirty ? 15000 : 30000)) queue(current, 'progress');
        }
      } catch {}
    }, 1000);
    instances.add({ leave: safe.leave, visibility });
    return Object.freeze(safe);
  }
  window.PaguonAnalytics = Object.freeze({ create, context, identityRequest, recordRecommendation, recordGarageUsage,
    prepareLaunch(gameId,position,revision) { const c=context(gameId); launch=c ? {gameId,context:{...c,source:'catalog',openId:crypto.randomUUID(),position,revision:revision || null}} : null; return launch?.context || null; },
    launchContext(gameId) { if (!launch || launch.gameId!==gameId) return null; const c=context(); return c && c.sessionId===launch.context.sessionId ? {...launch.context} : null; },
    clearLaunch() { launch=null; },
    garageVisibility(visible) { for (const instance of instances) instance.visibility(visible); },
    prepareHop(gameId) { try { if (GAME_ID.test(gameId)) sessionStorage.setItem(HOP_KEY,JSON.stringify({to:gameId,at:Date.now()})); } catch {} },
    leave(reason = 'player-close') { for (const instance of instances) instance.leave(reason); }
  });
})();
