// 祈り紙 — 机の上の小物（本物の大きさ・m）
import * as THREE from 'three';
import { tex, rulerMarks, bookCover, canvas } from './tex.js?v=53b82a24969bc81c';

const shadowAll = (o) => { o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };

// 鉛筆（六角・黄色の塗装・削った先・消しゴムつき）
export function pencil() {
  const g = new THREE.Group();
  const R = 0.0041, L = 0.150;
  const paint = new THREE.MeshPhysicalMaterial({ color: 0xE9B32A, roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.2 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R, L, 6, 1), paint);
  body.rotation.z = Math.PI / 2;
  g.add(body);
  const wood = new THREE.MeshStandardMaterial({ color: 0xE3C397, roughness: 0.85 });
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.0013, R, 0.021, 6, 1), wood);
  cone.rotation.z = -Math.PI / 2; cone.position.x = L / 2 + 0.0105;
  g.add(cone);
  const lead = new THREE.Mesh(new THREE.ConeGeometry(0.0013, 0.0055, 12), new THREE.MeshStandardMaterial({ color: 0x2A2A2E, roughness: 0.35, metalness: 0.4 }));
  lead.rotation.z = -Math.PI / 2; lead.position.x = L / 2 + 0.021 + 0.0027;
  g.add(lead);
  const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.04, R * 1.04, 0.011, 16), new THREE.MeshStandardMaterial({ color: 0xC9B27A, metalness: 1, roughness: 0.3 }));
  ferrule.rotation.z = Math.PI / 2; ferrule.position.x = -L / 2 - 0.0055;
  g.add(ferrule);
  const rub = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.98, R * 0.98, 0.008, 16), new THREE.MeshStandardMaterial({ color: 0xE8A0A0, roughness: 0.7 }));
  rub.rotation.z = Math.PI / 2; rub.position.x = -L / 2 - 0.011 - 0.004;
  g.add(rub);
  g.position.y = R * 0.866;
  return shadowAll(g);
}

// 消しゴム（白い本体に、ひと色の紙のスリーブ）
export function eraser() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.043, 0.011, 0.019), new THREE.MeshStandardMaterial({ color: 0xF5F3EE, roughness: 0.55 }));
  body.position.y = 0.0055;
  g.add(body);
  const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.0118, 0.0198), new THREE.MeshStandardMaterial({ color: 0x3E7A63, roughness: 0.75 }));
  sleeve.position.set(0.005, 0.0055, 0);
  g.add(sleeve);
  return shadowAll(g);
}

// ステンレスの定規（30cm）
export function ruler() {
  const marks = tex(rulerMarks(30), { repeat: [1, 1] });
  marks.wrapS = marks.wrapT = THREE.ClampToEdgeWrapping;
  // くすんだ鋼の定規（白い紙のふちが溶けないように、明るすぎない）
  const top = new THREE.MeshStandardMaterial({ map: marks, metalness: 0.55, roughness: 0.45, color: 0x8C9298 });
  const side = new THREE.MeshStandardMaterial({ color: 0x6E747A, metalness: 0.8, roughness: 0.35 });
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.0009, 0.026), [side, side, top, side, side, side]);
  m.position.y = 0.00045;
  return shadowAll(m);
}

// マグカップ（つやのある釉薬・中にコーヒー）
export function mug() {
  const g = new THREE.Group();
  const pts = [];
  const r = 0.041, h = 0.094, t = 0.0035;
  pts.push(new THREE.Vector2(0.0, 0.0));
  pts.push(new THREE.Vector2(r - 0.006, 0.0));
  pts.push(new THREE.Vector2(r - 0.001, 0.003));
  pts.push(new THREE.Vector2(r, 0.012));
  pts.push(new THREE.Vector2(r + 0.0005, h - 0.004));
  pts.push(new THREE.Vector2(r - 0.0006, h));
  pts.push(new THREE.Vector2(r - t, h - 0.0005));
  pts.push(new THREE.Vector2(r - t, 0.008));
  pts.push(new THREE.Vector2(0.0, 0.008));
  const glaze = new THREE.MeshPhysicalMaterial({ color: 0x8FAE9A, roughness: 0.28, clearcoat: 0.9, clearcoatRoughness: 0.12 });
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 48), glaze);
  g.add(body);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0048, 12, 32, Math.PI * 1.15), glaze);
  handle.rotation.z = -Math.PI * 0.575 + Math.PI / 2;
  handle.position.set(r + 0.006, h * 0.5, 0);
  g.add(handle);
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(r - t - 0.0002, 40), new THREE.MeshPhysicalMaterial({ color: 0x2B1A10, roughness: 0.08, clearcoat: 1 }));
  coffee.rotation.x = -Math.PI / 2; coffee.position.y = h - 0.013;
  g.add(coffee);
  return shadowAll(g);
}

// 小さな多肉植物（素焼きの鉢）
export function succulent() {
  const g = new THREE.Group();
  const pot = [];
  pot.push(new THREE.Vector2(0, 0), new THREE.Vector2(0.032, 0), new THREE.Vector2(0.042, 0.058), new THREE.Vector2(0.046, 0.058), new THREE.Vector2(0.046, 0.066), new THREE.Vector2(0.040, 0.066), new THREE.Vector2(0.038, 0.06), new THREE.Vector2(0, 0.06));
  g.add(new THREE.Mesh(new THREE.LatheGeometry(pot, 40), new THREE.MeshStandardMaterial({ color: 0xC0704A, roughness: 0.92 })));
  const soil = new THREE.Mesh(new THREE.CircleGeometry(0.039, 32), new THREE.MeshStandardMaterial({ color: 0x4A3A2E, roughness: 1 }));
  soil.rotation.x = -Math.PI / 2; soil.position.y = 0.059; g.add(soil);
  const leafGeo = new THREE.SphereGeometry(1, 14, 10);
  const leafMat = new THREE.MeshPhysicalMaterial({ color: 0x8DB08A, roughness: 0.45, sheen: 0.5, sheenColor: new THREE.Color(0xC7E0C0) });
  const tipMat = new THREE.MeshPhysicalMaterial({ color: 0xB98A9A, roughness: 0.45 });
  const rings = [[10, 0.027, 0.95, 0.009], [8, 0.019, 0.75, 0.016], [6, 0.011, 0.5, 0.022], [3, 0.004, 0.25, 0.026]];
  rings.forEach(([n, rad, tilt, y], ri) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ri * 0.4;
      const leaf = new THREE.Mesh(leafGeo, ri === 0 && i % 3 === 0 ? tipMat : leafMat);
      leaf.scale.set(0.006, 0.0035, 0.016 - ri * 0.002);
      leaf.position.set(Math.cos(a) * rad, 0.06 + y * 0.6, Math.sin(a) * rad);
      leaf.rotation.set(0, -a + Math.PI / 2, 0);
      leaf.rotateX(-tilt * 0.6);
      g.add(leaf);
    }
  });
  return shadowAll(g);
}

// ノート（閉じた・紙の小口が見える）
export function notebook(color = '#2E4A6B') {
  const cover = new THREE.MeshStandardMaterial({ map: tex(bookCover(color, '#E9E1D0'), {}), roughness: 0.72 });
  const pages = new THREE.MeshStandardMaterial({ color: 0xF1EDE3, roughness: 0.95 });
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.009, 0.21), [pages, pages, cover, cover, pages, pages]);
  m.position.y = 0.0045;
  return shadowAll(m);
}

// 文庫本（7回の壁と並べる。厚み 1.5cm）
export function paperback() {
  const cover = new THREE.MeshStandardMaterial({ map: tex(bookCover('#3E5C76', '#F6E9D2'), {}), roughness: 0.6 });
  const pages = new THREE.MeshStandardMaterial({ color: 0xEFE6D2, roughness: 0.95 });
  const spine = new THREE.MeshStandardMaterial({ color: 0x2F4A60, roughness: 0.6 });
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.0148, 0.148), [pages, spine, cover, cover, pages, pages]);
  m.position.y = 0.0074;
  return shadowAll(m);
}

// 人（大人の身長 1.7m。顔は描かない、立ち姿のシルエット）
export function person(color = 0x5B6E8C) {
  const g = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xE2B996, roughness: 0.7 });
  const hair = new THREE.MeshStandardMaterial({ color: 0x2C241F, roughness: 0.8 });
  const legs = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.72, 4, 12), new THREE.MeshStandardMaterial({ color: 0x2F3440, roughness: 0.85 }));
  legs.scale.set(1.25, 1, 0.8); legs.position.y = 0.46; g.add(legs);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.42, 4, 16), cloth);
  torso.scale.set(1, 1, 0.62); torso.position.y = 1.15; g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 24, 18), skin);
  head.position.y = 1.57; head.scale.set(0.92, 1.05, 1); g.add(head);
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
  hairCap.position.y = 1.59; g.add(hairCap);
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.56, 4, 10), cloth);
    arm.position.set(sx * 0.215, 1.08, 0); arm.rotation.z = sx * 0.08; g.add(arm);
  }
  return shadowAll(g);
}

// 地面に落ちる、やわらかい接地の影（丸い板）
export function contactShadow(radius = 0.05, opacity = 0.35) {
  const c = canvas(128), ctx = c.getContext('2d');
  const grd = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, `rgba(0,0,0,${opacity})`); grd.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.0003;
  return m;
}
