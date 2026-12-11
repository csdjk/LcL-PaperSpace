// 宇宙の材質（v22 の Gemini 版 world.js から移した。地球・月・太陽・土星・銀河・星空・雲海・山・大気のにじみ）
// 形の大きさに依らない（球の中の位置を正規化して使う）ので、本物の大きさの球にそのまま貼れる。
// ※ GLSL で pow(0,x)・atan(0,0)・normalize(0) を出さない（Apple の Metal で NaN → ブルームで画面が真っ黒になる）
import * as THREE from 'three';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};


export const GLSL_NOISE_2D = /* glsl */`
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    v += a * vnoise2(p);
    p = rot * p * 2.04 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}
`;

export const GLSL_NOISE_3D = /* glsl */`
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i);
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);
  float nxy0 = mix(nx00, nx10, u.y);
  float nxy1 = mix(nx01, nx11, u.y);
  return mix(nxy0, nxy1, u.z);
}
float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * vnoise3(p);
    p = p * 2.05 + vec3(13.7, -9.2, 21.3);
    a *= 0.5;
  }
  return v;
}
float fbm3_6(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 6; i++) {
    v += a * vnoise3(p);
    p = p * 2.08 + vec3(11.3, 19.7, -7.1);
    a *= 0.5;
  }
  return v;
}
`;

export function createSkyDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uHorizon: { value: new THREE.Color('#E6DFD3') },
      uZenith: { value: new THREE.Color('#D4CCC0') },
      uNebula: { value: 0.0 },
      uRainbow: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uHorizon;
      uniform vec3 uZenith;
      uniform float uNebula;
      uniform float uRainbow;
      uniform float uTime;
      varying vec3 vDir;
      ${GLSL_NOISE_3D}

      vec3 spectrum(float t) {
        return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
      }

      void main() {
        // 地平線がいちばん明るく（もやの色＝霧の色）、上へいくほど深い青
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.42));

        // 58回〜：漆黒の深宇宙に浮かぶ立体ドメインワープ・フィラメント星雲！
        if (uNebula > 0.001) {
          vec3 p = vDir * 3.4;
          vec3 q = vec3(
            fbm3(p + vec3(0.0, uTime * 0.025, 0.0)),
            fbm3(p + vec3(4.2, -2.1, uTime * 0.02)),
            fbm3(p + vec3(-3.1, 5.4, 1.7))
          );
          float d1 = fbm3(p + 2.2 * q);
          float d2 = fbm3(p * 2.1 - 1.5 * q + vec3(uTime * 0.03));

          // 鋭いフィラメント稜線（1 - |2n - 1|）と暗いダスト空洞で圧倒的奥行き！
          float fil = 1.0 - abs(d1 * 2.0 - 1.0);
          fil = fil * fil * fil;
          float cloud = smoothstep(0.44, 0.82, d1) * (0.45 + 0.55 * d2);
          float voidCut = smoothstep(0.28, 0.58, d2);

          vec3 nebA = mix(vec3(0.05, 0.32, 0.85), vec3(0.82, 0.10, 0.62), smoothstep(0.35, 0.72, q.x));
          vec3 nebB = mix(vec3(0.06, 0.85, 0.78), vec3(1.0, 0.58, 0.14), smoothstep(0.4, 0.8, q.y));
          vec3 nebCol = mix(nebA, nebB, smoothstep(0.3, 0.75, q.z));

          col += nebCol * (cloud * 0.55 + fil * 0.88) * voidCut * uNebula;
        }

        // 64回〜：漆黒を切り裂く極彩レインボー・プリズム波動フィラメント（深黒コントラスト維持！）
        if (uRainbow > 0.001) {
          vec3 rp = vDir * 4.2 + vec3(0.0, uTime * 0.08, -uTime * 0.06);
          float rw = fbm3(rp);
          float ridge = 1.0 - abs(fbm3(rp * 1.4 + vec3(rw * 2.4)) * 2.0 - 1.0);
          float core = ridge * ridge * ridge * ridge;
          float ang = atan(vDir.x, -vDir.z + 0.0001);
          vec3 rain = spectrum(rw * 1.65 + ang * 0.25 + vDir.y * 0.6 - uTime * 0.16);
          col += rain * (core * 0.92 + smoothstep(0.60, 0.90, rw) * 0.16) * uRainbow;
        }

        gl_FragColor = vec4(clamp(col, 0.0, 1.9), 1.0);
      }
    `,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(260, 48, 32), mat);
}

// -----------------------------------------------------------------------------
// 2. 13.5〜28.8回：多層ボリュメトリック風 fBM 雲海シェーダ（太陽光ハイライト＋青い雲底影）
// -----------------------------------------------------------------------------
export function createCloudSeaMaterial(scale = 2.8, seedOffset = 0.0) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0.0 },
      uOpacity: { value: 0.0 },
      uScale: { value: scale },
      uSeed: { value: seedOffset },
      uCover: { value: new THREE.Vector2(0.49, 0.78) },
      uHole: { value: new THREE.Vector4(0, 0, 0, 0) },   // 紙がつきぬけた穴（uv の中心・半径・うず）
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform float uOpacity;
      uniform float uScale;
      uniform float uSeed;
      uniform vec2 uCover;
      uniform vec4 uHole;
      varying vec2 vUv;
      ${GLSL_NOISE_2D}

      void main() {
        vec2 c = (vUv - 0.5) * 2.0;
        float radialFade = 1.0 - smoothstep(0.45, 1.0, length(c));
        // 紙がつきぬけた所：まわりの雲をうずに巻いて、丸く穴をあける
        vec2 uv = vUv;
        float dh = 1.0;
        if (uHole.z > 0.0) {
          vec2 rel = vUv - uHole.xy;
          dh = length(rel);
          float a = uHole.w * exp(-dh / (uHole.z * 1.7));
          float cs = cos(a), sn = sin(a);
          uv = uHole.xy + vec2(cs * rel.x - sn * rel.y, sn * rel.x + cs * rel.y);
        }
        vec2 p = uv * uScale + vec2(uTime * 0.022 + uSeed, uTime * 0.009 - uSeed * 0.5);

        // ドメインワープによる自然な積雲のうねり
        vec2 warp = vec2(fbm2(p + vec2(3.1, 1.7)), fbm2(p + vec2(-2.4, 5.2)));
        float dens = fbm2(p + warp * 0.85);
        // 太陽方向（左上）へずらしてサンプリングし、雲の立体陰影を計算！
        float densSun = fbm2(p + warp * 0.85 + vec2(-0.14, -0.10));

        float cloudMask = smoothstep(uCover.x, uCover.y, dens);
        if (uHole.z > 0.0) {
          float holeK = smoothstep(uHole.z * (0.5 + 0.35 * dens), uHole.z * 1.12, dh);
          float rq = (dh - uHole.z * 1.18) / (uHole.z * 0.28);   // pow(負, 2.0) は GPU によって NaN になるので、かけ算で2乗する
          float rim = exp(-rq * rq) * smoothstep(0.25, 0.55, dens);
          cloudMask = clamp(cloudMask * holeK + rim * 0.7, 0.0, 1.0);
        }
        float lit = clamp((dens - densSun) * 3.8 + 0.58, 0.0, 1.0);
        float silverEdge = smoothstep(0.40, 0.58, dens) * (1.0 - smoothstep(0.58, 0.78, dens));

        vec3 shadowCol = vec3(0.44, 0.56, 0.72);
        vec3 midCol = vec3(0.84, 0.87, 0.91);
        vec3 sunCol = vec3(0.98, 0.96, 0.93);
        vec3 col = mix(shadowCol, midCol, smoothstep(0.15, 0.75, lit));
        col = mix(col, sunCol, smoothstep(0.55, 0.95, lit) * 0.75 + silverEdge * 0.25);

        float alpha = cloudMask * radialFade * uOpacity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

// -----------------------------------------------------------------------------
// 3. 14〜28.5回：雪を頂く3D山岳稜線・富士山シェーダ（岩稜・雪渓・森林・青白い大気遠近）
// -----------------------------------------------------------------------------
export function createAlpineTerrainMesh() {
  const geo = new THREE.PlaneGeometry(118, 118, 96, 96);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;

  // CPU側で決定論的な山脈＋雄大な独立峰（富士山シルエット）を立体変位
  const hash = (x, z) => {
    const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
    return s - Math.floor(s);
  };
  const vnoise = (x, z) => {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
    return (a + (b - a) * ux) + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uz;
  };
  const ridgeFbm = (x, z) => {
    let v = 0, amp = 0.55, freq = 1;
    for (let k = 0; k < 4; k++) {
      const n = 1 - Math.abs(vnoise(x * freq, z * freq) * 2 - 1);
      v += n * n * amp;
      freq *= 2.1;
      amp *= 0.48;
    }
    return v;
  };

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    // 中心やや左奥に雄大な富士山級の独立峰、周囲に連なるアルプス稜線
    const fx = (x + 8) / 26;
    const fz = (z + 4) / 26;
    const fr = Math.hypot(fx, fz);
    const fuji = Math.max(0, 1 - fr * 0.85);
    const crater = Math.exp(-fr * fr * 48) * 1.4;
    const coneH = Math.pow(fuji, 1.55) * 18.5 - crater;

    // 周囲の鋭い連山（中央の谷を避けつつ立体的に隆起）
    const chain = ridgeFbm(x * 0.048 + 4.2, z * 0.048 - 2.1) * 12.5 * smoothstep((fr - 0.35) / 0.9);
    const detail = ridgeFbm(x * 0.14, z * 0.14) * 1.8;
    const radialDrop = 1 - smoothstep((Math.hypot(x, z) - 34) / 26);

    const h = Math.max(0, (coneH + chain + detail) * radialDrop);
    pos.setY(i, h);
  }
  geo.computeVertexNormals();

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uOpacity: { value: 0.0 },
      uSunDir: { value: new THREE.Vector3(-0.68, 0.58, 0.45).normalize() },
      uHazeColor: { value: new THREE.Color('#7CA6CB') },
      uFogColor: { value: new THREE.Color('#BFDCF5') },
      uFogDensity: { value: 0 },
    },
    vertexShader: /* glsl */`
      varying vec3 vNormalW;
      varying vec3 vPos;
      varying float vDist;
      void main() {
        vPos = position;
        // 横と縦で伸ばし方がちがうので、本物（世界）の向きの法線にする
        vNormalW = normalize(transpose(inverse(mat3(modelMatrix))) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDist = length(wp.xyz - cameraPosition);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uOpacity;
      uniform vec3 uSunDir;
      uniform vec3 uHazeColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vNormalW;
      varying vec3 vPos;
      varying float vDist;
      ${GLSL_NOISE_2D}

      void main() {
        float h = vPos.y;
        vec3 N = normalize(vNormalW);
        float slope = 1.0 - clamp(N.y, 0.0, 1.0);
        float n = fbm2(vPos.xz * 0.18);

        // 標高と傾斜で森林 → 岩稜 → 鮮やかな雪渓を自然に描き分け
        // 色は平らな地面（大地のシェーダ）の森と同じ明るさ（線形の値）
        vec3 forest = mix(vec3(0.030, 0.070, 0.028), vec3(0.060, 0.115, 0.045), n);
        vec3 rock = mix(vec3(0.085, 0.085, 0.090), vec3(0.16, 0.155, 0.15), n);
        vec3 snow = vec3(0.82, 0.86, 0.92);

        float rockMask = smoothstep(7.0, 11.0, h + slope * 7.0 + (n - 0.5) * 2.8);
        float snowLine = smoothstep(11.5, 14.5, h - slope * 4.2 + (n - 0.5) * 3.2);   // 雪は 2.3km より上（富士山の頂と高い尾根だけ）
        vec3 base = mix(forest, rock, rockMask);
        base = mix(base, snow, snowLine);

        // 斜光＋冷たい青影＋ほどよい大気遠近フォグ（雪山稜線をくっきり見せる）
        float diff = max(0.0, dot(N, uSunDir));
        vec3 lit = base * (vec3(0.50, 0.60, 0.75) * 0.55 + vec3(1.0, 0.96, 0.88) * diff * 1.6);
        float edgeFade = 1.0 - smoothstep(34.0, 56.0, length(vPos.xz));
        float haze = clamp(1.0 - h / 20.0, 0.0, 0.50);
        vec3 finalCol = lit;
        float fd = uFogDensity * vDist;
        finalCol = mix(finalCol, uFogColor, 1.0 - exp(-fd * fd));

        float aT = edgeFade * uOpacity;
        if (aT < 0.02) discard;   // 透明なふちが奥行きだけ書いて、下の地面を消さないように
        gl_FragColor = vec4(finalCol, aT);
      }
    `,
  });

  return { mesh: new THREE.Mesh(geo, mat), mat };
}

// -----------------------------------------------------------------------------
// 4. 25〜44回：2,400星・多色温度・等級差・瞬き付きシェーダ星空
// -----------------------------------------------------------------------------
export function createStarfield() {
  const count = 2400;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);

  // 実際の恒星スペクトル型（O/B青白・A白・F淡黄・G黄・K橙）
  const palette = [
    new THREE.Color('#B5D4FF'),
    new THREE.Color('#DCEBFF'),
    new THREE.Color('#FFFBF2'),
    new THREE.Color('#FFE9C4'),
    new THREE.Color('#FFC994'),
  ];

  for (let i = 0; i < count; i++) {
    const u = Math.random();
    const v = Math.random();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const r = 115 + Math.random() * 85;
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi);
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

    const c = palette[Math.floor(Math.pow(Math.random(), 0.85) * palette.length)];
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;

    // べき乗則の等級分布：ほとんどは繊細な微星、数%がひときわ輝く1等星
    const mag = Math.pow(Math.random(), 5.5);
    sizes[i] = 1.4 + mag * 7.5;
    phases[i] = Math.random() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOpacity: { value: 0.0 },
      uTime: { value: 0.0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: /* glsl */`
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vColor = aColor;
        vTwinkle = 0.74 + 0.26 * sin(uTime * 1.9 + aPhase);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * uPixelRatio * (130.0 / max(10.0, -mv.z)), 1.0, 16.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float r = length(p) * 2.0;
        if (r > 1.0) discard;
        // 芯が鋭く光り、外周が自然に滲むエアリーディスク星像
        float core = exp(-r * r * 9.5);
        float halo = exp(-r * 3.4) * 0.35;
        float glow = (core + halo) * vTwinkle;
        gl_FragColor = vec4(vColor * (1.0 + core * 0.6), glow * uOpacity);
      }
    `,
  });

  return { points: new THREE.Points(geo, mat), mat };
}

// -----------------------------------------------------------------------------
// 5. 28〜38回（30回宇宙到達）：リアルタイムGLSL衛星写真級・青い地球（大陸・渦雲・雲影・夜景・大気）
// -----------------------------------------------------------------------------
export function createEarthShaderMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0.0 },
      uSunDir: { value: new THREE.Vector3(-0.72, 0.45, 0.52).normalize() },
    },
    vertexShader: /* glsl */`
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying float vCamDist;
      void main() {
        vLocalPos = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vCamDist = length(cameraPosition - wp.xyz);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform vec3 uSunDir;
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      varying float vCamDist;
      ${GLSL_NOISE_3D}

      void main() {
        vec3 p = vLocalPos;
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        vec3 L = normalize(uSunDir);

        // 1. 複雑な海岸線を持つ6オクターブ球面大陸ノイズ（青い海と緑大陸がしっかり映える比率！）
        vec3 warp = vec3(
          fbm3(p * 2.2 + vec3(1.2, 4.1, 2.3)),
          fbm3(p * 2.2 + vec3(-3.5, 1.7, 5.1)),
          fbm3(p * 2.2 + vec3(2.8, -4.4, -1.9))
        );
        float elev = fbm3_6(p * 2.35 + warp * 0.55);
        float seaLevel = 0.545;
        float landMask = smoothstep(seaLevel - 0.010, seaLevel + 0.014, elev);
        float lat = abs(p.y);

        // 海（本物の地球と同じ7割の深いサファイア海洋 → 浅瀬のターコイズブルー）
        float shallow = smoothstep(seaLevel - 0.11, seaLevel, elev);
        vec3 oceanCol = mix(vec3(0.02, 0.14, 0.40), vec3(0.06, 0.50, 0.72), shallow * shallow);

        // 陸（豊かな深緑 → 温帯の緑 → 砂漠のオーカー → 高山・極冠の雪）
        float moist = fbm3(p * 4.5 + vec3(7.2, -3.1, 2.4));
        vec3 forest = mix(vec3(0.08, 0.30, 0.14), vec3(0.24, 0.44, 0.19), moist);
        vec3 desert = mix(vec3(0.62, 0.50, 0.32), vec3(0.74, 0.58, 0.38), moist);
        float arid = smoothstep(0.48, 0.74, 1.0 - moist) * smoothstep(0.65, 0.12, lat);
        vec3 landCol = mix(forest, desert, arid);
        float mountainSnow = smoothstep(0.67, 0.78, elev);
        float polarIce = smoothstep(0.76, 0.89, lat + (elev - 0.5) * 0.22);
        landCol = mix(landCol, vec3(0.90, 0.94, 0.98), max(mountainSnow, polarIce));

        // 低い軌道から見たときだけ、細かい模様（畑・森のむら、海の色むら）を足す
        float nearK = 1.0 - smoothstep(4.0e5, 4.0e6, vCamDist);
        if (nearK > 0.001) {
          float d1 = fbm3(p * 160.0 + vec3(2.1));
          float d2 = vnoise3(p * 900.0);
          vec3 patchC = mix(vec3(0.20, 0.30, 0.14), vec3(0.42, 0.42, 0.26), smoothstep(0.35, 0.7, d1));
          landCol = mix(landCol, mix(landCol, patchC, 0.55) * (0.85 + 0.3 * d2), nearK * (1.0 - max(mountainSnow, polarIce)));
          oceanCol *= 1.0 + (d1 - 0.5) * 0.25 * nearK;
        }
        vec3 surf = mix(oceanCol, landCol, landMask);

        // 2. 繊細な35%被覆の渦巻き雲（大陸と青い海がはっきり透けて見える本物の衛星写真バランス！）
        float ca = uTime * 0.014;
        mat2 rotY = mat2(cos(ca), -sin(ca), sin(ca), cos(ca));
        vec3 cp = vec3(rotY * p.xz, p.y).xzy;
        vec3 cw = vec3(fbm3(cp * 3.1), fbm3(cp * 3.1 + vec3(5.3)), fbm3(cp * 3.1 - vec3(4.1)));
        float cloud = smoothstep(0.57, 0.80, fbm3(cp * 3.6 + cw * 1.15));
        if (nearK > 0.001) cloud *= mix(1.0, smoothstep(0.35, 0.62, fbm3(cp * 70.0 + cw * 3.0)), nearK);
        float cloudShadow = smoothstep(0.59, 0.82, fbm3((cp + vec3(-0.022, 0.01, 0.018)) * 3.6 + cw * 1.15));

        surf *= 1.0 - cloudShadow * 0.28;

        // 3. 太陽光ライティング・海のスペキュラ輝き・夕焼けターミネータ・夜側の黄金都市光！
        float ndl = dot(N, L);
        float day = smoothstep(-0.12, 0.22, ndl);
        float diff = max(0.0, ndl);

        vec3 H = normalize(L + V);
        float ndh = max(0.0, dot(N, H));
        float spec = pow(max(ndh, 0.0001), 42.0) * (1.0 - landMask) * (1.0 - cloud) * 0.55;

        // 昼夜境界のほのかな夕焼け大気散乱
        float twi = exp(-ndl * ndl * 45.0);
        vec3 daySurf = surf * (0.04 + diff * 1.08) + vec3(0.75, 0.88, 1.0) * spec + vec3(0.35, 0.16, 0.08) * twi * 0.28;

        // 雲の昼面ライティング
        vec3 cloudCol = vec3(0.95, 0.97, 1.0) * (0.04 + smoothstep(-0.08, 0.45, ndl) * 0.96);
        vec3 col = mix(daySurf, cloudCol, cloud * 0.88);

        // 夜側の陸地に瞬く黄金の都市光クラスター！
        float nightMask = smoothstep(0.05, -0.22, ndl) * landMask * (1.0 - polarIce) * (1.0 - cloud * 0.75);
        float cityCluster = smoothstep(0.62, 0.82, fbm3(p * 14.0)) * smoothstep(0.54, 0.78, vnoise3(p * 52.0));
        col += vec3(1.0, 0.76, 0.36) * cityCluster * nightMask * 1.15;

        // 4. 縁に輝くレイリー散乱の青い大気ベール
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        // 縁の大気：低い軌道からは、斜めに見る面がほとんどなので、細い帯にする
        float rim = pow(1.0 - ndv, mix(3.0, 7.0, nearK));
        col += vec3(0.24, 0.62, 1.0) * rim * (0.20 + day * 0.85) * mix(1.0, 0.7, nearK);

        gl_FragColor = vec4(clamp(col, 0.0, 1.6), 1.0);
      }
    `,
  });
}

// -----------------------------------------------------------------------------
// 6. 39〜47回（42回月到達！）：法線凹凸クレーター＆ティコ光条＆ターミネータのNASA級月面シェーダ
// -----------------------------------------------------------------------------
export function createMoonShaderMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(-0.78, 0.32, 0.54).normalize() },
      uCrackDir: { value: new THREE.Vector3(0, -1, 0) },   // 紙の塔が当たった所（月の中心からの向き）
      uCrack: { value: 0 },                                  // ひびの広がり 0〜1
    },
    vertexShader: /* glsl */`
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vLocalPos = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uSunDir;
      uniform vec3 uCrackDir;
      uniform float uCrack;
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      ${GLSL_NOISE_3D}

      // 疎らで自然な本物のNASA月面クレーター（セルの約28%だけ出現・半径バラつき・蜂の巣感ゼロ！）
      float sparseCraters(vec3 p, float scale, float density, float seedShift) {
        vec3 sp = p * scale;
        vec3 cell = floor(sp);
        vec3 f = fract(sp);
        float h = 0.0;
        for (int z = -1; z <= 1; z++) {
          for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
              vec3 off = vec3(float(x), float(y), float(z));
              vec3 cid = cell + off;
              float spawn = hash31(cid + vec3(seedShift, 13.7, 51.3));
              if (spawn > density) continue;
              vec3 rnd = vec3(
                hash31(cid + vec3(seedShift, 3.1, 7.9)),
                hash31(cid + vec3(19.1, seedShift, 41.7)),
                hash31(cid + vec3(63.4, 29.2, seedShift))
              );
              float rad = 0.16 + hash31(cid + vec3(4.2, 88.1, seedShift)) * 0.26;
              float d = length(off + rnd - f) / rad;
              if (d < 1.35) {
                // 滑らかな椀状窪み（d < 1）＋ 繊細で自然な外輪リム（d ≈ 1.0）
                float bowl = (d < 1.0) ? (d * d - 1.0) * 0.55 : 0.0;
                float rimT = (d - 1.02) * 5.2;
                float rim = exp(-rimT * rimT) * 0.18;
                h += bowl + rim;
              }
            }
          }
        }
        return h;
      }

      float moonHeight(vec3 p, float mareMask) {
        // 高地には疎らなクレーター群、暗い玄武岩の海（mareMask低）は滑らかな溶岩平原！
        float bigC = sparseCraters(p, 3.2, 0.24, 1.0) * (0.35 + 0.65 * mareMask) * 0.65;
        float medC = sparseCraters(p, 6.8, 0.28, 17.0) * (0.28 + 0.72 * mareMask) * 0.34;
        float micro = (fbm3(p * 16.0) - 0.5) * 0.16;
        return bigC + medC + micro;
      }

      void main() {
        vec3 p = normalize(vLocalPos);
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(vViewDir);

        // 玄武岩の暗い「海（マレ：静かの海・嵐の大洋）」と明るい高地レゴリス
        float mareNoise = fbm3_6(p * 2.15 + vec3(1.8, -0.7, 3.1));
        float mareMask = smoothstep(0.45, 0.60, mareNoise);
        float regolith = fbm3(p * 13.0);

        // 有限差分による繊細な法線凹凸（蜂の巣ではなくアポロ11号写真のような静謐な陰影！）
        float eps = 0.011;
        float h0 = moonHeight(p, mareMask);
        vec3 grad = vec3(
          moonHeight(normalize(p + vec3(eps, 0.0, 0.0)), mareMask) - h0,
          moonHeight(normalize(p + vec3(0.0, eps, 0.0)), mareMask) - h0,
          moonHeight(normalize(p + vec3(0.0, 0.0, eps)), mareMask) - h0
        ) / eps;
        vec3 surfGrad = grad - p * dot(grad, p);
        vec3 bumpN = normalize(N - surfGrad * 0.16);

        vec3 highland = mix(vec3(0.58, 0.57, 0.55), vec3(0.76, 0.75, 0.73), regolith);
        vec3 mare = mix(vec3(0.24, 0.25, 0.27), vec3(0.36, 0.36, 0.38), regolith);
        vec3 albedo = mix(mare, highland, mareMask);

        // 繊細なティコ放射状光条（やりすぎない上品な明暗）
        vec3 tychoDir = normalize(vec3(-0.30, -0.35, 0.88));
        float td = length(p - tychoDir);
        float ang = atan(p.y - tychoDir.y, p.x - tychoDir.x + 0.0001);
        float rays = smoothstep(0.58, 0.94, sin(ang * 12.0 + fbm3(p * 5.0) * 2.5)) * exp(-td * 2.8);
        albedo += vec3(0.11, 0.11, 0.10) * rays;

        // 紙の塔が当たった所：くぼみ・放射状のひび・輪のひび・白い噴出物
        if (uCrack > 0.001) {
          vec3 cd = normalize(uCrackDir);
          float dd = length(p - cd);
          vec3 t1 = normalize(cross(cd, abs(cd.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
          vec3 t2 = cross(cd, t1);
          vec3 q = p - cd * dot(p, cd);
          float cang = length(q) > 1e-5 ? atan(dot(q, t2), dot(q, t1)) : 0.0;   // atan(0,0) を出さない
          float CR = 0.62 * uCrack;
          float wob = fbm3(p * 22.0) * 3.6 + fbm3(p * 61.0) * 0.8;
          float taper = 1.0 - clamp(dd / max(CR, 1e-3), 0.0, 1.0);
          float radial = 1.0 - smoothstep(0.0, 0.06 + 0.12 * taper, abs(sin(cang * 4.5 + wob)));
          radial = max(radial, (1.0 - smoothstep(0.0, 0.05 + 0.05 * taper, abs(sin(cang * 8.0 + wob * 1.7 + 1.3)))) * step(dd, CR * 0.7) * 0.8);
          radial *= (1.0 - smoothstep(CR * 0.55, CR, dd)) * step(0.05, dd);
          float ringC = (1.0 - smoothstep(0.0, 0.02, abs(dd - CR * 0.42 - (fbm3(p * 30.0) - 0.5) * 0.04))) * step(dd, CR);
          float pit = 1.0 - smoothstep(0.05, 0.11, dd);
          float ejecta = (1.0 - smoothstep(0.08, 0.3 * uCrack + 0.09, dd)) * (1.0 - pit);
          albedo += vec3(0.13) * ejecta * uCrack;
          albedo *= 1.0 - 0.9 * max(radial, ringC * 0.9);
          albedo *= 1.0 - 0.85 * pit;
        }

        // リアルな月のマット照明＋鋭い昼夜ターミネータ（斜光でクレーターの片側だけ上品に光る）
        float ndl = max(0.0, dot(bumpN, L));
        float macroShade = smoothstep(-0.14, 0.18, dot(N, L));
        float earthshine = 0.025;
        vec3 col = albedo * (earthshine + ndl * macroShade * 1.15);

        float rim = 1.0 - clamp(dot(N, V), 0.0, 1.0);
        col += vec3(0.68, 0.72, 0.80) * (rim * rim * rim) * macroShade * 0.20;

        gl_FragColor = vec4(clamp(col, 0.0, 1.12), 1.0);
      }
    `,
  });
}

// -----------------------------------------------------------------------------
// 7. 48〜53回（51回太陽到達！）：6オクターブ対流粒状斑・黒点・コロナ炎のプラズマ太陽
// -----------------------------------------------------------------------------
export function createSunShaderMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0.0 } },
    vertexShader: /* glsl */`
      varying vec3 vPos;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vPos = normalize(position);
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      varying vec3 vPos;
      varying vec3 vNormal;
      varying vec3 vView;
      ${GLSL_NOISE_3D}

      void main() {
        // 3Dドメインワープによる沸騰する太陽対流セル（粒状斑・グラニュレーション！）
        vec3 p = vPos * 5.8;
        vec3 q = vec3(
          fbm3(p + vec3(uTime * 0.18, 0.0, 0.0)),
          fbm3(p + vec3(0.0, uTime * 0.15, 4.1)),
          fbm3(p + vec3(3.2, -2.7, -uTime * 0.16))
        );
        float gran = fbm3_6(p * 1.45 + q * 1.85);
        float fineCell = 1.0 - abs(vnoise3(vPos * 26.0 + q * 3.0) * 2.0 - 1.0);

        // 暗い黒点（サンスポット）群＋周囲の白熱ファキュラ
        float spotField = fbm3(vPos * 3.2 + vec3(0.0, uTime * 0.03, 2.5));
        float umbra = smoothstep(0.24, 0.15, spotField);
        float penumbra = smoothstep(0.30, 0.20, spotField);

        float heat = clamp(gran * 0.85 + fineCell * 0.25 - penumbra * 0.45 - umbra * 0.42, 0.0, 1.0);

        // 温度勾配：深紅の暗部 → 灼熱オレンジ → 黄金 → 白熱コア
        vec3 cDark = vec3(0.28, 0.03, 0.005);
        vec3 cRed = vec3(0.86, 0.18, 0.02);
        vec3 cGold = vec3(1.0, 0.64, 0.12);
        vec3 cWhite = vec3(1.0, 0.96, 0.78);

        vec3 col = mix(cDark, cRed, smoothstep(0.05, 0.36, heat));
        col = mix(col, cGold, smoothstep(0.34, 0.68, heat));
        col = mix(col, cWhite, smoothstep(0.66, 0.94, heat));

        // 物理的な周辺減光（リムダークニング）＋縁で噴き出す彩層の赤い炎リム
        float ndv = clamp(abs(dot(normalize(vNormal), normalize(vView))), 0.0, 1.0);
        float limbDark = mix(0.48, 1.0, pow(max(ndv, 0.0001), 0.48));
        col *= limbDark;
        float chromo = (1.0 - ndv);
        col += vec3(1.0, 0.34, 0.06) * (chromo * chromo * chromo) * 1.15;

        gl_FragColor = vec4(clamp(col, 0.0, 1.65), 1.0);
      }
    `,
  });
}

// 太陽の背後に噴き上がるアニメーション・コロナ炎＆太陽風プロミネンス！
export function createSunCoronaMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0.0 } },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      varying vec2 vUv;
      ${GLSL_NOISE_2D}
      void main() {
        vec2 c = (vUv - 0.5) * 2.0;
        float r = length(c);
        if (r > 1.0) discard;
        float ang = (r > 0.002 ? atan(c.y, c.x) : 0.0);
        // 放射状にうねるコロナストリーマー＆太陽風フレア
        float rays1 = fbm2(vec2(ang * 4.5 + uTime * 0.14, r * 3.2 - uTime * 0.35));
        float rays2 = fbm2(vec2(ang * 9.0 - uTime * 0.22, r * 5.0 - uTime * 0.55));
        float flare = smoothstep(0.32, 0.85, rays1 * 0.65 + rays2 * 0.35);

        float ringFalloff = exp(-max(0.0, r - 0.46) * 5.6) * smoothstep(0.36, 0.50, r);
        float outerGlow = exp(-max(0.0, r - 0.44) * 3.0) * 0.36;
        float intensity = ringFalloff * (0.45 + flare * 1.15) + outerGlow * (0.55 + flare * 0.5);
        intensity *= (1.0 - smoothstep(0.84, 1.0, r));

        vec3 col = mix(vec3(1.0, 0.28, 0.04), vec3(1.0, 0.82, 0.34), clamp(ringFalloff + flare * 0.4, 0.0, 1.0));
        gl_FragColor = vec4(col * 1.1, clamp(intensity * 0.85, 0.0, 1.0));
      }
    `,
  });
}

// -----------------------------------------------------------------------------
// 8. 54〜62回（54回土星の輪突破！）：流体帯状雲シェーダ土星 ＋ リアルタイム本影リングシャドウ
// -----------------------------------------------------------------------------
export function createSaturnBodyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(-0.74, 0.42, 0.52).normalize() },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */`
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uSunDir;
      uniform float uTime;
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      ${GLSL_NOISE_3D}

      void main() {
        vec3 p = normalize(vLocalPos);
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(vViewDir);

        // 緯度帯＋気流渦ノイズ（白飛びしない豊かなクリーム・アンバー・北極スレートブルー）
        float turb = (fbm3(vec3(p.x * 3.0 + uTime * 0.02, p.y * 12.0, p.z * 3.0)) - 0.5) * 0.08;
        float lat = p.y + turb;
        float b1 = sin(lat * 26.0) * 0.5 + 0.5;
        float b2 = sin(lat * 58.0 + 1.2) * 0.5 + 0.5;

        vec3 cream = vec3(0.76, 0.69, 0.54);
        vec3 amber = vec3(0.58, 0.47, 0.34);
        vec3 ochre = vec3(0.67, 0.57, 0.42);
        vec3 polar = vec3(0.32, 0.38, 0.46);

        vec3 albedo = mix(amber, cream, b1);
        albedo = mix(albedo, ochre, b2 * 0.35);
        albedo = mix(albedo, polar, smoothstep(0.68, 0.94, abs(p.y)));

        // リングが土星表面へ落とす微かな帯影
        float ringBandShadow = smoothstep(-0.34, -0.22, p.y) * (1.0 - smoothstep(-0.18, -0.06, p.y));
        albedo *= 1.0 - ringBandShadow * 0.32;

        float ndl = max(0.0, dot(N, L));
        float shade = smoothstep(-0.12, 0.25, dot(N, L)) * (0.14 + ndl * 0.92);
        float rim = 1.0 - clamp(dot(N, V), 0.0, 1.0);

        vec3 col = albedo * (0.03 + shade) + vec3(0.85, 0.78, 0.62) * (rim * rim * rim) * max(0.0, ndl) * 0.24;
        gl_FragColor = vec4(clamp(col, 0.0, 1.1), 1.0);
      }
    `,
  });
}

export function createSaturnRingMaterial(planetRadius = 6.2, innerR = 8.0, outerR = 16.5) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(-0.74, 0.42, 0.52).normalize() },
      uPlanetR: { value: planetRadius },
      uInnerR: { value: innerR },
      uOuterR: { value: outerR },
    },
    vertexShader: /* glsl */`
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uSunDir;
      uniform float uPlanetR;
      uniform float uInnerR;
      uniform float uOuterR;
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;

      void main() {
        float r = length(vLocalPos.xy);
        float t = clamp((r - uInnerR) / (uOuterR - uInnerR), 0.0, 1.0);
        if (t <= 0.005 || t >= 0.995) discard;

        // Cリング（半透明暗め）→ Bリング（高密度）→ カッシーニの間隙 → Aリング → エンケの間隙
        float cRing = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.18, 0.22, t)) * 0.28;
        float bRing = smoothstep(0.19, 0.23, t) * (1.0 - smoothstep(0.58, 0.61, t)) * 0.92;
        float aRing = smoothstep(0.665, 0.69, t) * (1.0 - smoothstep(0.95, 1.0, t)) * 0.70;
        float encke = 1.0 - smoothstep(0.86, 0.875, t) * (1.0 - smoothstep(0.885, 0.90, t)) * 0.82;

        // 無数の微細氷リング溝
        float ringlets = 0.72 + 0.16 * sin(t * 145.0) + 0.12 * sin(t * 340.0 + 1.7);
        float alpha = clamp((cRing + bRing + aRing * encke) * ringlets, 0.0, 0.92);

        vec3 col = mix(vec3(0.54, 0.49, 0.43), vec3(0.84, 0.78, 0.66), clamp(bRing + aRing * 0.75, 0.0, 1.0));
        col *= 0.88 + 0.16 * sin(t * 92.0);

        // 土星本体がリングへ落とす本影（ローカル空間での球交差判定 → カッシーニ探査機写真そのもの！）
        // 太陽方向をリングローカルへ近似（本体が原点にあるため、光線反対側の円柱影を正確に切る）
        vec3 sunLocal = normalize(vec3(-0.70, 0.56, 0.44));
        vec3 p3 = vec3(vLocalPos.x, vLocalPos.y, 0.0);
        float proj = dot(p3, sunLocal);
        float perpDist = length(p3 - sunLocal * proj);
        // 太陽と反対側（proj < 0）で球半径内なら本影！
        float planetShadow = 1.0 - smoothstep(uPlanetR * 0.94, uPlanetR * 1.03, perpDist) * step(proj, 0.0);
        // 影側（proj < 0）のリングを鋭く黒く落とす
        float shadowMask = (proj < 0.0) ? smoothstep(uPlanetR * 0.92, uPlanetR * 1.03, perpDist) : 1.0;
        col *= mix(0.06, 1.0, shadowMask);

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

// -----------------------------------------------------------------------------
// 9. 66〜103回（80回天の川銀河突破！）：暗黒ダストレーン＋星形成領域＋数千の微細星団 GLSL螺旋銀河
// -----------------------------------------------------------------------------
export function createGalaxyShaderMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0.0 },
      uOpacity: { value: 0.0 },
      uRipple: { value: new THREE.Vector4(0, 0, -1, 0) },   // 紙の塔がつらぬいた所（xy）と、そこからの時間（z）
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform float uOpacity;
      uniform vec4 uRipple;
      varying vec2 vUv;
      ${GLSL_NOISE_2D}

      vec3 spectrum(float t) {
        return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        float ang = (r > 0.002 ? atan(p.y, p.x) : 0.0);
        float logR = log(max(r, 0.025));

        // 2本の主腕＋2本の副腕による対数螺旋
        // つらぬいた所から広がる波（腕が明るくなり、少しねじれる）
        float rip = 0.0, hit = 0.0;
        if (uRipple.w > 0.0 && uRipple.z > 0.0) {
          float dr = length(p - uRipple.xy), rt = uRipple.z;
          float front = rt * 0.3;
          float q1 = (dr - front) / 0.035, q2 = (dr - front * 0.62) / 0.025;
          rip = exp(-q1 * q1) * exp(-rt * 0.4) + exp(-q2 * q2) * exp(-rt * 0.55) * 0.6;
          hit = exp(-dr * dr * 700.0) * (0.35 + 0.65 * exp(-rt * 0.9));
        }
        float twist = ang - logR * 3.1 - uTime * 0.14 + rip * 0.9;
        float armMain = pow(max(0.5 + 0.5 * cos(twist * 2.0), 0.0001), 2.4);
        float armSub = pow(max(0.5 + 0.5 * cos(twist * 4.0 + 1.1), 0.0001), 3.0) * 0.45;
        float arms = armMain + armSub;

        // 螺旋座標に沿う星間ガス＆暗黒ダストレーン（白丸ボケゼロ！）
        vec2 sp = vec2(cos(twist) * r * 5.0, sin(twist) * r * 5.0);
        float gas = fbm2(sp + vec2(3.4, -1.9));
        float dust = smoothstep(0.46, 0.72, fbm2(sp * 2.2 + vec2(-2.1, 4.7)));
        float radialEnv = exp(-r * 3.1) * (1.0 - smoothstep(0.75, 1.0, r));

        // 眩い黄金の銀河中心バルジ
        float core = exp(-r * r * 36.0);
        vec3 coreCol = vec3(1.0, 0.92, 0.74) * core * 1.45;

        // 腕の色：シアン青白の若い星＋ピンク/マゼンタのHII星形成領域＋極彩プリズム光沢
        vec3 armBlue = vec3(0.34, 0.72, 1.0);
        vec3 armH2 = vec3(1.0, 0.28, 0.72);
        vec3 prism = spectrum(r * 1.4 + ang * 0.32 - uTime * 0.12);
        float h2Knots = smoothstep(0.64, 0.86, fbm2(p * 11.0 + vec2(gas * 1.5)));

        vec3 armCol = mix(armBlue, prism, 0.45);
        armCol = mix(armCol, armH2, h2Knots * 0.75);

        // 暗黒ダストレーンが腕の内側を鋭く切り抜くことで圧倒的リアリティが出る！
        float armDensity = arms * (0.45 + gas * 0.85) * (1.0 - dust * 0.52) * radialEnv;

        // 銀河腕に沿って瞬く数千の微細な星粒（グリッドセル内シャープ点光源）
        vec2 starGrid = floor(p * 42.0);
        vec2 starF = fract(p * 42.0) - 0.5;
        float sRand = hash21(starGrid);
        float starDot = exp(-dot(starF, starF) * 58.0) * step(0.84, sRand) * (0.4 + arms * 1.4) * radialEnv;

        armDensity *= 1.0 + rip * 2.4;
        vec3 col = coreCol + armCol * armDensity * 1.35 + vec3(0.95, 0.97, 1.0) * starDot * 1.3 + vec3(1.0, 0.9, 0.78) * (hit * 2.2 + rip * 0.35 * radialEnv) + vec3(0.72, 0.86, 1.0) * rip * 0.75;
        float alpha = clamp((core + armDensity * 1.2 + starDot + hit + rip * 0.6) * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(clamp(col, 0.0, 1.8), alpha);
      }
    `,
  });
}

// 地球・月の大気ハローシェーダ（NaNゼロ）
export function createAtmoGlow() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color('#4EB8FF') },
      uOpacity: { value: 0.55 },
    },
    vertexShader: /* glsl */`
      varying vec3 vNorm;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNorm = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec3 vNorm;
      varying vec3 vView;
      void main() {
        float d = clamp(1.0 - abs(dot(vNorm, vView)), 0.0, 1.0);
        float rim = d * d * d;
        gl_FragColor = vec4(uColor, rim * uOpacity);
      }
    `,
  });
}

// 42回〜103回の宇宙空間にうねる3Dレインボーオーロラ・プリズムカーテン
export function createRainbowRibbonMaterial(phaseOffset = 0) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uPhase: { value: phaseOffset },
    },
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform float uPhase;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.y += sin(uv.x * 7.5 + uTime * 1.5 + uPhase) * 1.6;
        p.z += cos(uv.x * 5.0 - uTime * 1.1 + uPhase) * 2.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform float uOpacity;
      uniform float uPhase;
      varying vec2 vUv;
      vec3 spectrum(float t) {
        return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
      }
      void main() {
        float edgeV = clamp(sin(vUv.y * 3.14159265), 0.0, 1.0);
        float edgeU = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
        float streak = 0.45 + 0.55 * sin(vUv.x * 34.0 - uTime * 3.2 + vUv.y * 7.0);
        vec3 col = spectrum(vUv.x * 1.55 - uTime * 0.36 + uPhase * 0.2);
        float alpha = (edgeV * edgeV * edgeV) * edgeU * streak * uOpacity;
        gl_FragColor = vec4(col * 1.15, alpha);
      }
    `,
  });
}

// 折り衝撃波リング用（通常＝白／シアン、42回〜＝鮮烈な虹色プリズム衝撃波！）
export function createShockwaveMaterial(rainbow = false) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uAlpha: { value: 1.0 },
      uTime: { value: 0.0 },
      uRainbow: { value: rainbow ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uAlpha;
      uniform float uTime;
      uniform float uRainbow;
      varying vec2 vUv;
      vec3 spectrum(float t) {
        return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
      }
      void main() {
        vec2 c = vUv - 0.5;
        float r = length(c) * 2.0;
        float ring = smoothstep(0.50, 0.84, r) * (1.0 - smoothstep(0.87, 1.0, r));
        float ang = (r > 0.002 ? atan(c.y, c.x) : 0.0) / 6.28318 + 0.5;
        vec3 baseCol = vec3(0.82, 0.94, 1.0);
        vec3 rainCol = spectrum(ang * 2.0 + r * 0.8 - uTime * 1.6) * 1.45;
        vec3 col = mix(baseCol, rainCol, uRainbow);
        gl_FragColor = vec4(col, ring * uAlpha);
      }
    `,
  });
}

// -----------------------------------------------------------------------------
// PaperWorld 本体
