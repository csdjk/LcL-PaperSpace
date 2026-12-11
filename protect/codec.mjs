// 构建期与运行时共用：按固定大小块做确定性置换（种子来自构建期随机数）。
// 两端必须逐字节一致，否则解不开。这一段会被原样注入 loader.js。

// 32 位确定性伪随机（mulberry32）
export function mulberry32(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fisher-Yates 生成块序号置换表
export function blockOrder(n, seed) {
  const idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  const rnd = mulberry32(seed);
  for (let i = n - 1; i > 0; i--) {
    const j = (rnd() * (i + 1)) | 0;
    const t = idx[i];
    idx[i] = idx[j];
    idx[j] = t;
  }
  return idx;
}

// 打乱：out[i] = in[perm[i]]
export function permuteBlocks(buf, seed, B) {
  const n = (buf.length / B) | 0;
  const idx = blockOrder(n, seed);
  const out = new Uint8Array(buf.length);
  for (let i = 0; i < n; i++) {
    const s = idx[i] * B;
    out.set(buf.subarray(s, s + B), i * B);
  }
  return out;
}

// 还原：out[perm[i]] = in[i]
export function unpermuteBlocks(buf, seed, B) {
  const n = (buf.length / B) | 0;
  const idx = blockOrder(n, seed);
  const out = new Uint8Array(buf.length);
  for (let i = 0; i < n; i++) {
    const d = idx[i] * B;
    out.set(buf.subarray(i * B, i * B + B), d);
  }
  return out;
}
