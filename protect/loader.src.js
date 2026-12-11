// paper-space 运行时装载器（构建时由 build.mjs 填充占位符）
// 流程：域名锁 → 取 payload.bin → PBKDF2 派生密钥 → AES-GCM 解密（header 作 AAD）
//       → 块置换还原 → gunzip → 执行
(function () {
  'use strict';

  var SITE = '__SITE__';          // 构建站点（参与密钥派生）
  var ALLOW = __ALLOW__;          // 允许运行的域名
  var TAG = '__TAG__';            // 本次构建标签
  var PARTS = __SECRET__;         // 三段十六进制，异或还原出 32 字节构建密钥
  var SALT = '__SALT__';          // base64，PBKDF2 盐
  var ITER = __ITER__;            // PBKDF2 迭代数
  var PAYLOAD = '__PAYLOAD__';    // 载荷文件名

  __CODEC__

  function die(code) {
    try {
      var d = document.createElement('div');
      d.setAttribute(
        'style',
        'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;' +
          'background:#F8F3EA;color:#47404A;font:500 14px/1.6 system-ui,-apple-system,sans-serif;' +
          'letter-spacing:.08em;text-align:center;padding:24px'
      );
      d.textContent = code;
      (document.body || document.documentElement).appendChild(d);
    } catch (e) {}
  }

  // ---- 域名锁：先于任何网络请求。换域名复制页面时连载荷都取不到
  function hostOk() {
    var h = (location.hostname || '').toLowerCase().replace(/^www\./, '');
    for (var i = 0; i < ALLOW.length; i++) {
      var a = ALLOW[i];
      if (h === a) return true;
      if (h.length > a.length && h.slice(-(a.length + 1)) === '.' + a) return true;
    }
    return false;
  }
  if (!hostOk()) {
    die('E1001');
    return;
  }

  // ---- 安全上下文检查（WebCrypto 只在 https / localhost 可用）
  if (!window.crypto || !crypto.subtle) {
    die('E1002');
    return;
  }

  function b64(s) {
    var bin = atob(s);
    var n = bin.length;
    var u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return u;
  }

  var SECRET_HEX = null;
  function material() {
    if (!SECRET_HEX) {
      // 密钥四段异或还原：三段在本文件，第四段在 HTML 的 data-k 上。
      // 只拿 loader.js + payload.bin 少一段，派生出的密钥就是错的。
      var a = PARTS[0], b = PARTS[1], c = PARTS[2];
      var d = '';
      try {
        var raw = atob((document.body && document.body.getAttribute('data-k')) || '');
        for (var k = 0; k < raw.length; k++) {
          var ch = raw.charCodeAt(k);
          d += (ch < 16 ? '0' : '') + ch.toString(16);
        }
      } catch (e) {}
      if (d.length !== a.length) {
        SECRET_HEX = '';
        return new TextEncoder().encode('');
      }
      var n = a.length / 2;
      var h = '';
      for (var i = 0; i < n; i++) {
        var v =
          parseInt(a.substr(i * 2, 2), 16) ^
          parseInt(b.substr(i * 2, 2), 16) ^
          parseInt(c.substr(i * 2, 2), 16) ^
          parseInt(d.substr(i * 2, 2), 16);
        h += (v < 16 ? '0' : '') + v.toString(16);
      }
      SECRET_HEX = h;
    }
    return new TextEncoder().encode(SITE + '|' + TAG + '|' + SECRET_HEX);
  }

  function keyOf(salt) {
    return crypto.subtle
      .importKey('raw', material(), 'PBKDF2', false, ['deriveKey'])
      .then(function (base) {
        return crypto.subtle.deriveKey(
          { name: 'PBKDF2', salt: salt, iterations: ITER, hash: 'SHA-256' },
          base,
          { name: 'AES-GCM', length: 256 },
          false,
          ['decrypt']
        );
      });
  }

  function inflate(gz) {
    if (typeof DecompressionStream !== 'function') return Promise.reject(new Error('E2004'));
    var st = new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(st).text();
  }

  function run(code) {
    var fn = null;
    try {
      fn = new Function(code);
    } catch (e) {
      fn = null;
    }
    if (fn) {
      fn();
      return;
    }
    // CSP 禁 eval 时退回 blob script
    var url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    var s = document.createElement('script');
    s.src = url;
    document.head.appendChild(s);
  }

  function boot() {
    return fetch(PAYLOAD, { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error('E2001');
        return r.arrayBuffer();
      })
      .then(function (ab) {
        var buf = new Uint8Array(ab);
        if (buf.length < 45) throw new Error('E2002');
        if (buf[0] !== 0x50 || buf[1] !== 0x53 || buf[2] !== 0x50 || buf[3] !== 0x31) throw new Error('E2003');
        var dv = new DataView(ab, 0, 44);
        var B = buf[5];
        var gzLen = dv.getUint32(8, true);
        var seed = dv.getUint32(12, true);
        var iv = buf.subarray(16, 28);
        var salt = buf.subarray(28, 44);
        var aad = buf.subarray(0, 44);
        if (!B || !gzLen) throw new Error('E2005');
        return keyOf(salt).then(function (k) {
          // header 作 AAD：改动头部任何一个字节，认证标签即校验失败
          return crypto.subtle
            .decrypt({ name: 'AES-GCM', iv: iv, additionalData: aad }, k, buf.subarray(44))
            .then(function (pt) {
              var gz = unpermuteBlocks(new Uint8Array(pt), seed, B).subarray(0, gzLen);
              return inflate(gz);
            });
        });
      })
      .then(run);
  }

  boot().catch(function (e) {
    try {
      console.error('[L]', (e && (e.message || e.name)) || '');
    } catch (x) {}
    die('E1003');
  });
})();
