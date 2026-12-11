// 祈り紙 — 奥の景色（本物の大きさ・単位は m）
// 机の面が y = 0。紙は机の上の原点のあたり。カメラは −z の向き（窓のある壁の方）を見下ろす。
// 折るたびに束（塔）が倍に伸び、カメラはそのてっぺんにいる。机 → 部屋 → 天井 → 町 → 都市 → 雲 → 地球 → 月 → 太陽 → 銀河。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './tex.js?v=53b82a24969bc81c';
import * as P from './props.js?v=53b82a24969bc81c';
import { WorldEvents } from './events.js?v=53b82a24969bc81c';
import { Beyond, buildTakoBoat } from './beyond.js?v=53b82a24969bc81c';
import { facadeMaterial, houseWallTex, towerFacadeTex, buildCityBlocks, landMaterial, buildSupertall, buildAirliner, buildStation } from './scenery.js?v=53b82a24969bc81c';
import {
  createSkyDome, createCloudSeaMaterial, createAlpineTerrainMesh, createStarfield, createEarthShaderMaterial,
  createMoonShaderMaterial, createSunShaderMaterial, createSunCoronaMaterial, createSaturnBodyMaterial,
  createSaturnRingMaterial, createGalaxyShaderMaterial, createAtmoGlow,
} from './cosmos.js?v=53b82a24969bc81c';

export const FLOOR = -0.74;          // 床（＝地面）
export const CEIL = 1.66;            // 天井（床から 2.4m）
export const RIDGE = CEIL + 1.42;    // 屋根のてっぺん
export const EARTH_R = 6.371e6;
export const SUN_DIR = new THREE.Vector3(-0.36, 0.62, -0.70).normalize();

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ramp = (x, a, b) => clamp((x - a) / (b - a), 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;

export class World {
  constructor() {
    const s = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
    this.time = 0;

    // 光：窓から入る日ざし＋空の明るさ
    this.hemi = new THREE.HemisphereLight(0xD6E6FF, 0xB89C7E, 0.75);
    s.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xFFF0DA, 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0002;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 3;
    s.add(sun, sun.target);

    this.skyHor = new THREE.Color();
    this.skyZen = new THREE.Color();
    s.fog = new THREE.FogExp2(0xBFD5EA, 0.0);

    this._buildSky();
    this._buildDesk();
    this._buildRoom();
    this._buildHouseAndYard();
    this._buildTown();
    this._buildCity();
    this._buildLand();
    this._buildClouds();
    this._buildEarth();
    // 旅客機（27回・高さ約12.6km）と宇宙ステーション（32回・約428km）
    this.jet = buildAirliner(); this.jet.visible = false; s.add(this.jet);
    this.station = buildStation(); this.station.visible = false; s.add(this.station);
    this._buildSpace();
    this.beyond = new Beyond(this);
    this._buildProxy();
    // 紙の塔が、天井・屋根・雲・旅客機・月などを本当に壊す／動かす出来事
    this.events = new WorldEvents(this, { CEIL, FLOOR, RIDGE });
    // 静的な物を素材ごとに1つへまとめる（描画呼び出し 383 → 数十。見た目は変わらない）
    this._bakeStatic();
  }

  // ------------------------------------------------------------------ 静的合批
  // 同じ素材（色・粗さ・金属感・貼り紙が同じ）の静止した mesh を1つに繋げる。
  // 描画呼び出しが減るので、GPU の無い環境（ソフトウェア描画）で特に効く。
  // 動く物・透明な物・InstancedMesh・ShaderMaterial はそのまま残す（見た目と挙動を変えないため）。
  _bakeStatic() {
    const skip = new Set();
    const mark = o => { if (!o) return; if (Array.isArray(o)) { o.forEach(mark); return; } skip.add(o); };
    [this.book, this.takoBoat, this.human, this.jet, this.station, this.ceiling, this.roof,
     this.leafPlanes, this.tree, this.moon, this.sunBody, this.saturn, this.roofParts,
     this.wallMeshes, this.atmo, this.earth].forEach(mark);

    const groups = [this.deskGroup, this.roomGroup, this.houseGroup, this.townGroup,
      this.cityGroup, this.landGroup, this.cloudGroup, this.earthGroup].filter(Boolean);
    const inv = new THREE.Matrix4();
    for (const g of groups) {
      g.updateWorldMatrix(true, true);
      inv.copy(g.matrixWorld).invert();
      const buckets = new Map();
      g.traverse(o => {
        if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
        if (skip.has(o) || Array.isArray(o.material)) return;
        const m = o.material;
        if (!m || m.isShaderMaterial || m.transparent || m.opacity < 1 || m.alphaTest > 0) return;
        if (!o.geometry || !o.geometry.attributes.position) return;
        const key = [m.type, m.color && m.color.getHexString(), m.roughness, m.metalness,
          m.map && m.map.uuid, m.normalMap && m.normalMap.uuid, m.emissive && m.emissive.getHexString(),
          m.emissiveIntensity, m.flatShading, m.side, m.vertexColors].join('|');
        let b = buckets.get(key);
        if (!b) buckets.set(key, b = { mat: m, items: [] });
        b.items.push(o);
      });
      for (const b of buckets.values()) {
        if (b.items.length < 2) continue;
        const geos = [];
        for (const o of b.items) {
          const c = o.geometry.clone();
          // mergeGeometries は属性の顔ぶれが同じ物しか繋げない。position/normal/uv にそろえる
          for (const k of Object.keys(c.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') c.deleteAttribute(k);
          if (!c.attributes.normal) c.computeVertexNormals();
          if (!c.attributes.uv) c.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(c.attributes.position.count * 2), 2));
          if (!c.index) {
            const n = c.attributes.position.count, idx = new Uint32Array(n);
            for (let i = 0; i < n; i++) idx[i] = i;
            c.setIndex(new THREE.BufferAttribute(idx, 1));
          }
          c.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
          geos.push(c);
        }
        if (geos.length < 2) { geos.forEach(x => x.dispose()); continue; }
        const merged = mergeGeometries(geos, false);
        geos.forEach(x => x.dispose());
        if (!merged) continue;
        const mesh = new THREE.Mesh(merged, b.mat);
        mesh.castShadow = true; mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        g.add(mesh);
        for (const o of b.items) o.visible = false;   // 参照は残したまま、描かないだけにする
      }
    }
  }

  // ------------------------------------------------------------------ 空
  _buildSky() {
    this.sky = createSkyDome();
    this.sky.material.depthTest = false;
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
    const st = createStarfield();
    this.stars = st.points; this.starMat = st.mat;
    this.starMat.depthTest = false;
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -9;
    this.scene.add(this.stars);
  }

  // ------------------------------------------------------------------ 机の上
  _buildDesk() {
    const g = this.deskGroup = new THREE.Group();
    const top = new THREE.MeshStandardMaterial({ map: T.tex(T.oakDesk(1.4, 0.72)), roughness: 0.55, metalness: 0, envMapIntensity: 0.5 });
    top.map.wrapS = top.map.wrapT = THREE.ClampToEdgeWrapping;
    const edge = new THREE.MeshStandardMaterial({ color: 0x5A3C2A, roughness: 0.6 });
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.03, 0.72), [edge, edge, top, edge, edge, edge]);
    desk.position.set(-0.05, -0.015, -0.06);
    desk.receiveShadow = true; desk.castShadow = true;
    g.add(desk);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x4E3424, roughness: 0.6 });
    for (const [x, z] of [[-0.72, -0.39], [0.62, -0.39], [-0.72, 0.27], [0.62, 0.27]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.71, 0.045), legMat);
      leg.position.set(x, -0.03 - 0.355, z); leg.castShadow = leg.receiveShadow = true;
      g.add(leg);
    }
    // 小物（紙のまわり）
    const pen = P.pencil(); pen.position.x = 0.185; pen.position.z = -0.03; pen.rotation.y = 0.42; g.add(pen);
    const er = P.eraser(); er.position.set(0.16, 0, 0.15); er.rotation.y = -0.35; g.add(er);
    const ru = P.ruler(); ru.position.set(0.02, 0, -0.215); ru.rotation.y = 0.03; g.add(ru);
    const mug = P.mug(); mug.position.set(0.31, 0, -0.27); mug.rotation.y = 2.4; g.add(mug);
    const plant = P.succulent(); plant.position.set(-0.32, 0, -0.29); g.add(plant);
    const nb = P.notebook(); nb.position.set(-0.29, 0, 0.03); nb.rotation.y = 0.12; g.add(nb);
    for (const [o, r] of [[mug, 0.05], [plant, 0.05]]) { const cs = P.contactShadow(r, 0.4); cs.position.x = o.position.x; cs.position.z = o.position.z; g.add(cs); }
    // べつの地球（2周目〜）の机だけにある、舟皿のたこ焼き（さっきの宇宙は、たぶんこの中）
    this.takoBoat = buildTakoBoat();
    this.takoBoat.position.set(0.045, 0, 0.215); this.takoBoat.rotation.y = 0.3;   // 紙の手前（2周目の最初に見える所）
    this.takoBoat.visible = false;
    g.add(this.takoBoat);
    // 7回の壁と並べる文庫本
    this.book = P.paperback();
    this.book.visible = false;
    g.add(this.book);
    this.scene.add(g);
  }

  // ------------------------------------------------------------------ 部屋
  _buildRoom() {
    const g = this.roomGroup = new THREE.Group();
    const floorTex = T.tex(T.floorPlanks(), { repeat: [3, 3] });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.48), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.5, envMapIntensity: 0.6 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0.2, FLOOR, 1.26);
    g.add(floor);
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.25), new THREE.MeshStandardMaterial({ map: T.tex(T.rug()), roughness: 1 }));
    rug.rotation.x = -Math.PI / 2; rug.position.set(-0.05, FLOOR + 0.004, 0.75);
    g.add(rug);
    // 壁はくすんだ青緑（白い紙の束が壁に溶けないように）
    const wallMat = this.wallMat = new THREE.MeshStandardMaterial({ map: T.tex(T.plaster(), { repeat: [2, 2] }), color: 0x7F9A9C, roughness: 0.95, envMapIntensity: 0.4 });
    this.wallMeshes = [];
    const W = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat); m.position.set(x, y, z); g.add(m); this.wallMeshes.push(m); return m; };
    const H = CEIL - FLOOR, cy = (CEIL + FLOOR) / 2;
    // 窓の壁（z=-0.48 が内側の面）。窓 x:-0.66..0.56 / y:0.18..1.36
    const wz = -0.48 - 0.075;
    const wx0 = -0.66, wx1 = 0.56, wy0 = 0.18, wy1 = 1.36;
    W(wx0 + 1.75, H, 0.15, (-1.75 + wx0) / 2, cy, wz);
    W(2.15 - wx1, H, 0.15, (wx1 + 2.15) / 2, cy, wz);
    W(wx1 - wx0, wy0 - FLOOR, 0.15, (wx0 + wx1) / 2, (FLOOR + wy0) / 2, wz);
    W(wx1 - wx0, CEIL - wy1, 0.15, (wx0 + wx1) / 2, (wy1 + CEIL) / 2, wz);
    W(0.15, H, 3.78, -1.675, cy, 1.26);
    W(0.15, H, 3.78, 2.075, cy, 1.26);
    W(3.9, H, 0.15, 0.2, cy, 3.075);
    // 窓わく（白）と、引き違いの真ん中の桟
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xF2F0EA, roughness: 0.4 });
    const F = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), frameMat); m.position.set(x, y, z); g.add(m); };
    F(wx1 - wx0, 0.045, 0.1, (wx0 + wx1) / 2, wy0 + 0.0225, -0.52);
    F(wx1 - wx0, 0.045, 0.1, (wx0 + wx1) / 2, wy1 - 0.0225, -0.52);
    F(0.045, wy1 - wy0, 0.1, wx0 + 0.0225, (wy0 + wy1) / 2, -0.52);
    F(0.045, wy1 - wy0, 0.1, wx1 - 0.0225, (wy0 + wy1) / 2, -0.52);
    F(0.05, wy1 - wy0, 0.06, 0.38, (wy0 + wy1) / 2, -0.52);
    // ガラス（うっすら映り込む）
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(wx1 - wx0, wy1 - wy0), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.08, envMapIntensity: 1 }));
    glass.position.set((wx0 + wx1) / 2, (wy0 + wy1) / 2, -0.53);
    glass.userData.noShadow = true;
    g.add(glass);
    // カーテン（窓の両わき）
    const cur = new THREE.MeshStandardMaterial({ color: 0xE9E1D3, roughness: 1, side: THREE.DoubleSide });
    for (const x of [wx0 - 0.2, wx1 + 0.2]) {
      const geo = new THREE.PlaneGeometry(0.34, H - 0.2, 24, 1);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 60) * 0.025);
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, cur); m.position.set(x, cy - 0.05, -0.43); g.add(m);
    }
    // 天井（下向き）
    this.ceiling = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.48), new THREE.MeshStandardMaterial({ color: 0xF6F3EE, roughness: 0.95, transparent: true }));
    this.ceiling.rotation.x = Math.PI / 2; this.ceiling.position.set(0.2, CEIL, 1.26);
    this.ceiling.userData.noShadow = true;
    g.add(this.ceiling);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.05, 40), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xFFF6E8, emissiveIntensity: 0.25 }));
    lamp.position.set(0.2, CEIL - 0.025, 1.3); g.add(lamp);
    // ベッド（右）・本棚（左）・椅子（机の前）
    const sheet = new THREE.MeshStandardMaterial({ color: 0xF3F1EC, roughness: 0.9 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x9C7652, roughness: 0.6 });
    const bedF = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.3, 2.0), wood); bedF.position.set(1.45, FLOOR + 0.15, 1.6); g.add(bedF);
    const mat = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.2, 1.96), sheet); mat.position.set(1.45, FLOOR + 0.4, 1.6); g.add(mat);
    const quilt = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.06, 1.3), new THREE.MeshStandardMaterial({ color: 0x9FB7C9, roughness: 0.95 })); quilt.position.set(1.45, FLOOR + 0.52, 1.95); g.add(quilt);
    const pillow = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.5, 4, 12), sheet); pillow.rotation.z = Math.PI / 2; pillow.position.set(1.45, FLOOR + 0.56, 0.85); g.add(pillow);
    const shelf = new THREE.Group();
    const sb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.8, 0.9), wood); sb.position.y = 0.9; shelf.add(sb);
    const bookColors = [0x7E4E3B, 0x3E5C76, 0xC7A64B, 0x5E7D5A, 0xB8574A, 0xE0D6C2, 0x46424F];
    const br = T.seeded(12);
    for (let row = 0; row < 5; row++) {
      let z = -0.42;
      while (z < 0.4) {
        const w = 0.02 + br() * 0.03, h = 0.2 + br() * 0.1;
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.22, h, w), new THREE.MeshStandardMaterial({ color: bookColors[(br() * bookColors.length) | 0], roughness: 0.7 }));
        b.position.set(0.06, 0.06 + row * 0.34 + h / 2, z + w / 2); shelf.add(b); z += w + 0.002;
      }
    }
    shelf.position.set(-1.44, FLOOR, 1.0);
    g.add(shelf);
    const chair = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.44), new THREE.MeshStandardMaterial({ color: 0x4F5661, roughness: 0.8 })); seat.position.y = 0.46; chair.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.48, 0.05), seat.material); back.position.set(0, 0.76, 0.2); chair.add(back);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.4, 12), new THREE.MeshStandardMaterial({ color: 0x888C92, metalness: 1, roughness: 0.3 })); post.position.y = 0.23; chair.add(post);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.03, 5), post.material); base.position.y = 0.05; chair.add(base);
    chair.position.set(-0.05, FLOOR, 0.62); chair.rotation.y = 0.15;
    g.add(chair);
    // 人（14回：大人の身長と並ぶ）
    this.human = P.person();
    this.human.position.set(0.5, FLOOR, 0.62);
    this.human.rotation.y = -0.6;
    this.human.visible = false;
    g.add(this.human);
    g.traverse(m => { if (m.isMesh && !m.userData.noShadow) { m.castShadow = true; m.receiveShadow = true; } });
    this.scene.add(g);
  }

  // ------------------------------------------------------------------ 家と庭（窓の外の木は、机に葉の影を落とす）
  _buildHouseAndYard() {
    const g = this.houseGroup = new THREE.Group();
    const ext = new THREE.MeshStandardMaterial({ color: 0xE8E0D2, roughness: 0.9 });
    const annex = new THREE.Mesh(new THREE.BoxGeometry(4.6, CEIL - FLOOR, 3.78), ext);
    annex.position.set(2.15 + 2.3, (CEIL + FLOOR) / 2, 1.26); annex.castShadow = annex.receiveShadow = true;
    g.add(annex);
    // 切妻屋根（棟は x 方向）
    const roofMat = this.roofMat = new THREE.MeshStandardMaterial({ color: 0x5A5F66, roughness: 0.7, map: T.tex(T.roofTex(), { repeat: [6, 3] }), transparent: true, side: THREE.DoubleSide });
    const x0 = -1.95, x1 = 7.0, z0 = -0.85, z1 = 3.35, zm = (z0 + z1) / 2, yE = CEIL + 0.08;
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute([x0, yE, z0, x1, yE, z0, x1, RIDGE, zm, x0, RIDGE, zm, x0, yE, z1, x1, yE, z1], 3));
    shape.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0], 2));
    shape.setIndex([0, 2, 1, 0, 3, 2, 4, 5, 2, 4, 2, 3]);
    shape.computeVertexNormals();
    const roof = this.roof = new THREE.Mesh(shape, roofMat);
    roof.castShadow = roof.receiveShadow = true;
    g.add(roof);
    const gable = new THREE.BufferGeometry();
    gable.setAttribute('position', new THREE.Float32BufferAttribute([x0 + 0.1, yE, z0 + 0.15, x0 + 0.1, yE, z1 - 0.15, x0 + 0.1, RIDGE - 0.05, zm, x1 - 0.1, yE, z0 + 0.15, x1 - 0.1, RIDGE - 0.05, zm, x1 - 0.1, yE, z1 - 0.15], 3));
    gable.setIndex([0, 1, 2, 3, 4, 5]);
    gable.computeVertexNormals();
    const gm = new THREE.Mesh(gable, new THREE.MeshStandardMaterial({ color: 0xE8E0D2, roughness: 0.9, side: THREE.DoubleSide }));
    g.add(gm);
    this.roofParts = [roof, gm];
    // 庭の木（窓の外）。葉は切り抜きの板の集まり。ゆっくりゆれる
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6A5240, roughness: 0.9 });
    const tree = this.tree = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 3.2, 10), trunkMat);
    trunk.position.y = FLOOR + 1.6; trunk.castShadow = true; tree.add(trunk);
    const leafTex = [T.tex(T.leafCluster(3)), T.tex(T.leafCluster(9)), T.tex(T.leafCluster(15))];
    this.leafPlanes = [];
    const r = T.seeded(42);
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.MeshStandardMaterial({ map: leafTex[i % 3], alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8 });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), mat);
      m.position.set((r() - 0.5) * 2.4, FLOOR + 2.6 + r() * 1.6, (r() - 0.5) * 1.6);
      m.rotation.set(r() * 3, r() * 3, r() * 3);
      m.castShadow = true;
      m.userData.base = m.rotation.clone(); m.userData.ph = r() * 6.28;
      tree.add(m); this.leafPlanes.push(m);
    }
    tree.position.set(1.45, 0, -2.3);
    g.add(tree);
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(12, 14), new THREE.MeshStandardMaterial({ map: T.tex(T.lawn()), roughness: 1 }));
    lawn.rotation.x = -Math.PI / 2; lawn.position.set(2, FLOOR - 0.005, 3.5); lawn.receiveShadow = true;
    g.add(lawn);
    this.scene.add(g);
  }

  // ------------------------------------------------------------------ 町（家・道・木・車）
  _buildTown() {
    const g = this.townGroup = new THREE.Group();
    const R = 520;
    const lotW = 12, lotD = 14, road = 6, bx = lotW * 4 + road, bz = lotD * 2 + road;
    const ox = -4, oz = -3.5;
    const S = 2048, span = 1100, c = T.canvas(S), ctx = c.getContext('2d');
    const toPx = (x, z) => [(x + span / 2) / span * S, (z + span / 2) / span * S];
    ctx.fillStyle = '#8FA472'; ctx.fillRect(0, 0, S, S);
    const rr = T.seeded(5);
    const x0 = ox - bx * 12, z0 = oz - bz * 18;
    for (let x = x0; x < span / 2; x += bx) for (let z = z0; z < span / 2; z += bz) {
      const [px, pz] = toPx(x, z);
      ctx.fillStyle = `rgb(${150 + rr() * 20 | 0},${152 + rr() * 18 | 0},${134 + rr() * 14 | 0})`;
      ctx.fillRect(px, pz, (lotW * 4) / span * S, (lotD * 2) / span * S);
      for (let i = 0; i < 8; i++) {
        const lx = x + (i % 4) * lotW + 1, lz = z + Math.floor(i / 4) * lotD + 1;
        const [qx, qz] = toPx(lx, lz);
        ctx.fillStyle = rr() < 0.5 ? '#8FAE74' : '#A0B27E';
        ctx.fillRect(qx, qz, (lotW - 2) / span * S, (lotD - 2) / span * S);
      }
    }
    ctx.fillStyle = '#6E7074';
    for (let x = x0 + lotW * 4; x < span / 2; x += bx) { const [px] = toPx(x, 0); ctx.fillRect(px, 0, road / span * S, S); }
    for (let z = z0 + lotD * 2; z < span / 2; z += bz) { const [, pz] = toPx(0, z); ctx.fillRect(0, pz, S, road / span * S); }
    ctx.strokeStyle = 'rgba(245,245,240,0.8)'; ctx.lineWidth = 0.6; ctx.setLineDash([3, 3]);
    for (let x = x0 + lotW * 4 + road / 2; x < span / 2; x += bx) { const [px] = toPx(x, 0); ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, S); ctx.stroke(); }
    for (let z = z0 + lotD * 2 + road / 2; z < span / 2; z += bz) { const [, pz] = toPx(0, z); ctx.beginPath(); ctx.moveTo(0, pz); ctx.lineTo(S, pz); ctx.stroke(); }
    ctx.setLineDash([]);
    ctx.fillStyle = '#5F8FA8';
    ctx.beginPath(); ctx.moveTo(...toPx(-span / 2, -300));
    for (let x = -span / 2; x <= span / 2; x += 20) ctx.lineTo(...toPx(x, -300 + Math.sin(x * 0.006) * 40));
    for (let x = span / 2; x >= -span / 2; x -= 20) ctx.lineTo(...toPx(x, -268 + Math.sin(x * 0.006) * 40));
    ctx.fill();
    { const [px, pz] = toPx(110, -120); ctx.fillStyle = '#7FA866'; ctx.fillRect(px, pz, 90 / span * S, 60 / span * S); }
    { const [px, pz] = toPx(-180, 60); ctx.fillStyle = '#C4AE8A'; ctx.fillRect(px, pz, 110 / span * S, 70 / span * S); }
    const groundTex = T.tex(c, { aniso: 8 });
    groundTex.wrapS = groundTex.wrapT = THREE.ClampToEdgeWrapping;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(span, span), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(0, FLOOR - 0.02, 0);
    ground.receiveShadow = true;
    g.add(ground);
    const houses = [];
    for (let x = x0; x < R; x += bx) for (let z = z0; z < R; z += bz) for (let i = 0; i < 8; i++) {
      const lx = x + (i % 4) * lotW + lotW / 2, lz = z + Math.floor(i / 4) * lotD + lotD / 2;
      if (Math.hypot(lx, lz) > R) continue;
      if (Math.abs(lx - 2) < 7 && Math.abs(lz - 3.5) < 8) continue;
      if (lz > -330 && lz < -240) continue;
      if (lx > 105 && lx < 205 && lz > -125 && lz < -55) continue;
      if (lx > -185 && lx < -65 && lz > 55 && lz < 135) continue;
      if (lx > -48 && lx < -20 && lz > -50 && lz < -30) continue;
      houses.push({ x: lx + (rr() - 0.5) * 2, z: lz + (rr() - 0.5) * 2, w: 7 + rr() * 3, d: 7 + rr() * 2.5, h: rr() < 0.7 ? 5.6 : 3.0, rot: rr() < 0.5 ? 0 : Math.PI / 2 });
    }
    const boxGeo = new THREE.BoxGeometry(1, 1, 1); boxGeo.translate(0, 0.5, 0);
    const roofGeo = new THREE.BufferGeometry();
    roofGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.55, 0, -0.55, 0.55, 0, -0.55, 0.55, 0.42, 0, -0.55, 0.42, 0, -0.55, 0, 0.55, 0.55, 0, 0.55, -0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 0.4, 0, 0.5, 0, -0.5, 0.5, 0.4, 0, 0.5, 0, 0.5], 3));
    roofGeo.setIndex([0, 2, 1, 0, 3, 2, 4, 5, 2, 4, 2, 3, 6, 7, 8, 9, 10, 11]);
    roofGeo.computeVertexNormals();
    const wallMat = facadeMaterial({ map: T.tex(houseWallTex(4)), bayW: 3.0, floorH: 2.8, bays: 4, floors: 2, roof: 0x8E8F8C, roughness: 0.9 });
    const roofMat = facadeMaterial({ tiles: true, roughness: 0.7 });
    const walls = new THREE.InstancedMesh(boxGeo, wallMat, houses.length);
    const roofs = new THREE.InstancedMesh(roofGeo, roofMat, houses.length);
    const wallCols = [0xF1ECE2, 0xE7DCC8, 0xD9D4CB, 0xC9B9A2, 0xEFE8DA, 0xB8BEC4];
    const roofCols = [0x4E545C, 0x6B4E3F, 0x3F4A5A, 0x8A5A44, 0x5E636B, 0x2F3640];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color(), Y = new THREE.Vector3(0, 1, 0);
    houses.forEach((h, i) => {
      q.setFromAxisAngle(Y, h.rot);
      m4.compose(new THREE.Vector3(h.x, FLOOR, h.z), q, new THREE.Vector3(h.w, h.h, h.d)); walls.setMatrixAt(i, m4);
      walls.setColorAt(i, col.setHex(wallCols[(rr() * wallCols.length) | 0]));
      m4.compose(new THREE.Vector3(h.x, FLOOR + h.h, h.z), q, new THREE.Vector3(h.w, h.w * 0.9, h.d)); roofs.setMatrixAt(i, m4);
      roofs.setColorAt(i, col.setHex(roofCols[(rr() * roofCols.length) | 0]));
    });
    walls.castShadow = walls.receiveShadow = roofs.castShadow = roofs.receiveShadow = true;
    g.add(walls, roofs);
    const trees = [];
    for (let i = 0; i < 1400; i++) {
      const a = rr() * Math.PI * 2, d = 15 + Math.sqrt(rr()) * R;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (rr() < 0.35) continue;
      if (z > -335 && z < -235) continue;
      trees.push([x, z, 2.5 + rr() * 3.5]);
    }
    for (let i = 0; i < 70; i++) trees.push([112 + rr() * 86, -118 + rr() * 56, 4 + rr() * 4]);
    const treeMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), trees.length);
    trees.forEach(([x, z, s], i) => {
      m4.compose(new THREE.Vector3(x, FLOOR + s * 0.9, z), q.identity(), new THREE.Vector3(s, s * 0.85, s)); treeMesh.setMatrixAt(i, m4);
      treeMesh.setColorAt(i, col.setRGB(0.25 + rr() * 0.12, 0.42 + rr() * 0.14, 0.2 + rr() * 0.08));
    });
    treeMesh.castShadow = treeMesh.receiveShadow = true;
    g.add(treeMesh);
    const cars = [];
    for (let i = 0; i < 260; i++) {
      const horiz = rr() < 0.5;
      const k = Math.floor((rr() - 0.5) * 18);
      const along = (rr() - 0.5) * R * 1.8;
      const lane = (rr() < 0.5 ? -1 : 1) * 1.4;
      let x, z;
      if (horiz) { z = z0 + lotD * 2 + road / 2 + (k + 18) * bz + lane; x = along; } else { x = x0 + lotW * 4 + road / 2 + (k + 12) * bx + lane; z = along; }
      if (Math.hypot(x, z) > R) continue;
      cars.push([x, z, horiz ? 0 : Math.PI / 2]);
    }
    const carMesh = new THREE.InstancedMesh(boxGeo, new THREE.MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 1 }), cars.length);
    const carCols = [0xF2F2F2, 0x1E2024, 0xA8ADB3, 0x9E2B2B, 0x2C4C7A, 0xE6E0D0];
    cars.forEach(([x, z, r2], i) => {
      q.setFromAxisAngle(Y, r2);
      m4.compose(new THREE.Vector3(x, FLOOR, z), q, new THREE.Vector3(4.4, 1.45, 1.75)); carMesh.setMatrixAt(i, m4);
      carMesh.setColorAt(i, col.setHex(carCols[(rr() * carCols.length) | 0]));
    });
    carMesh.castShadow = true;
    g.add(carMesh);
    const school = new THREE.Mesh(new THREE.BoxGeometry(80, 13, 16), facadeMaterial({ map: T.tex(towerFacadeTex('white', 3)), bayW: 3.6, floorH: 4.2, roof: 0x9C9D99 }));
    school.position.set(-125, FLOOR + 6.5, 145); school.castShadow = school.receiveShadow = true;
    g.add(school);
    // 8階建てのビル（18回の名所）
    const bld = this.building8 = new THREE.Mesh(new THREE.BoxGeometry(18, 26, 14), facadeMaterial({ map: T.tex(towerFacadeTex('stone', 8)), bayW: 3.0, floorH: 3.25, roof: 0x8B8C88 }));
    bld.position.set(-27, FLOOR + 13, -22); bld.castShadow = bld.receiveShadow = true;
    g.add(bld);
    this.scene.add(g);
  }

  // ------------------------------------------------------------------ 都市（前方の高いビル街）と電波塔
  _buildCity() {
    const g = this.cityGroup = new THREE.Group();
    // 道のある区画に、敷地に合わせたビル（中心ほど高い）。地面には道・歩道・公園と、ビルの影を焼き込む
    const city = buildCityBlocks({ center: [300, -1900], sunDir: SUN_DIR, floor: FLOOR, exclude: [[-200, -1150, 70]] });
    g.add(city.group);
    // 世界一高いビル（23回の名所・約830m）
    const tall = this.supertall = buildSupertall(FLOOR);
    tall.position.set(-200, 0, -1150);
    g.add(tall);
    const tower = this.tower = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: 0xE8ECEF, roughness: 0.4, metalness: 0.6 });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(4, 34, 500, 12, 8), new THREE.MeshStandardMaterial({ color: 0xDDE3E8, roughness: 0.5, metalness: 0.5 }));
    shaft.position.y = 250; tower.add(shaft);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 4, 134, 8), steel); mast.position.y = 567; tower.add(mast);
    for (const [y, r] of [[350, 22], [450, 15]]) { const deck = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 14, 24), new THREE.MeshStandardMaterial({ color: 0x8FA2B5, roughness: 0.2, metalness: 0.7 })); deck.position.y = y; tower.add(deck); }
    tower.position.set(180, FLOOR, -380);
    tower.scale.setScalar(0.6); // 約380m（22回＝419m で追いこす）
    tower.traverse(m => { if (m.isMesh) m.castShadow = true; });
    g.add(tower);
    this.scene.add(g);
  }

  // ------------------------------------------------------------------ 大地・山・海
  _buildLand() {
    const g = this.landGroup = new THREE.Group();
    // 畑・森・川・郊外・海岸を、場所から計算して描く地面（継ぎ目なし）。端はうすくして、丸い地球につなぐ
    const land = this.land = new THREE.Mesh(new THREE.PlaneGeometry(300000, 300000), landMaterial({ cityCenter: [300, -1900], mountain: [-18000, -62000] }));
    land.rotation.x = -Math.PI / 2; land.position.y = FLOOR - 0.1;
    land.receiveShadow = true;
    g.add(land);
    const { mesh, mat } = createAlpineTerrainMesh();
    mesh.scale.set(650, 204, 650);   // 山すそ 約20km（遠くの平地まで山脈で埋めない）
    mesh.position.set(-18000, FLOOR, -62000);
    mesh.renderOrder = 1;   // 地面のあとに描く（半透明のふちが空の色と混ざらないように）
    this.terrainMat = mat;
    mat.uniforms.uSunDir.value.copy(SUN_DIR);
    g.add(mesh);
    this.scene.add(g);
  }

  // ------------------------------------------------------------------ 雲（2〜3km）
  _buildClouds() {
    const g = this.cloudGroup = new THREE.Group();
    this.cloudMats = [];
    // 積雲（1つ 1〜3km）。すき間から地面が見える量にする
    [[1900, 26, 0, [0.56, 0.70]], [2700, 15, 3.7, [0.6, 0.74]]].forEach(([y, sc, seed, cover]) => {
      const mat = createCloudSeaMaterial(sc, seed);
      mat.uniforms.uCover.value.set(...cover);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(70000, 70000), mat);
      m.rotation.x = -Math.PI / 2; m.position.set(0, y, -15000);
      m.renderOrder = 2;
      g.add(m); this.cloudMats.push(mat);
    });
    this.scene.add(g);
  }

  // ------------------------------------------------------------------ 地球（真下・本物の大きさ）
  _buildEarth() {
    const g = this.earthGroup = new THREE.Group();
    this.earthMat = createEarthShaderMaterial();
    // 平らな地面（polygonOffset で奥へずらしてある）より、さらに奥に置く。でないと 15km あたりで丸い地球が地面を隠す
    Object.assign(this.earthMat, { polygonOffset: true, polygonOffsetFactor: 8, polygonOffsetUnits: 8 });
    this.earthMat.uniforms.uSunDir.value.set(-0.3, 0.55, -0.78).normalize();
    const earth = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, 128, 96), this.earthMat);
    earth.rotation.set(0.96, 2.2, 0);    // 紙の真下が北緯35度くらいの大陸の中（平らな地面の外も陸につながる）
    g.add(earth);
    this.atmo = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R * 1.03, 96, 64), createAtmoGlow());
    g.add(this.atmo);
    g.position.set(0, FLOOR - EARTH_R - 30, 0);
    g.visible = false;
    this.scene.add(g);
  }

  // ------------------------------------------------------------------ 宇宙の名所
  _buildSpace() {
    const add = (obj) => { obj.visible = false; this.scene.add(obj); return obj; };
    this.moon = add(new THREE.Group());
    this.moon.add(new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), createMoonShaderMaterial()));
    this.sunBody = add(new THREE.Group());
    this.sunMat = createSunShaderMaterial();
    this.sunBody.add(new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), this.sunMat));
    this.coronaMat = createSunCoronaMaterial();
    const corona = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), this.coronaMat);
    this.sunBody.add(corona); this.corona = corona;
    this.saturn = add(new THREE.Group());
    this.saturnMat = createSaturnBodyMaterial();
    this.saturn.add(new THREE.Mesh(new THREE.SphereGeometry(6.2, 64, 48), this.saturnMat));
    const ring = new THREE.Mesh(new THREE.RingGeometry(8.0, 16.5, 128), createSaturnRingMaterial(6.2, 8.0, 16.5));
    ring.rotation.x = Math.PI * 0.42; ring.rotation.y = 0.2;
    this.saturn.add(ring);
    this.galaxyMat = createGalaxyShaderMaterial();
    this.galaxy = add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.galaxyMat));
    this.andromedaMat = createGalaxyShaderMaterial();
    this.andromeda = add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.andromedaMat));
    const c = T.canvas(128), ctx = c.getContext('2d');
    const grd = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.15, 'rgba(255,236,200,0.9)'); grd.addColorStop(1, 'rgba(255,200,150,0)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, 128, 128);
    this.starSprite = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, color: 0xFFF2DD })));
    this.spaceItems = [
      { obj: this.moon, folds: 42, size: 1.737e6, ang: 9, up: 11, right: 7 },
      { obj: this.sunBody, folds: 51, size: 6.96e8, ang: 13, up: 11, right: -8 },
      { obj: this.saturn, folds: 54, size: 5.8e7 / 6.2, radius: 5.8e7 / 6.2 * 16.5, ang: 24, up: 9, right: 6 },
      { obj: this.starSprite, folds: 69, size: 1, ang: 10, up: 11, right: -6, sprite: true },
      { obj: this.galaxy, folds: 83, size: 5e20, ang: 70, up: 4, right: 0, flat: true },
      { obj: this.andromeda, folds: 88, size: 1.1e21, ang: 26, up: 10, right: 8, flat: true },
    ];
  }

  // 束の本物の形（机・部屋に影を落とす。見えない）
  _buildProxy() {
    this.proxy = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    this.proxy.castShadow = true;
    this.proxy.frustumCulled = false;
    this.scene.add(this.proxy);
    this._proxyKey = '';
  }

  setProxy(polyReal, height, cx, cz, theta) {
    const key = polyReal.length + '|' + height.toPrecision(4) + '|' + polyReal.map(p => p[0].toPrecision(4) + ',' + p[1].toPrecision(4)).join(';');
    if (key !== this._proxyKey) {
      this._proxyKey = key;
      const shape = new THREE.Shape(polyReal.map(([x, z]) => new THREE.Vector2(x, -z)));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: Math.max(height, 1e-5), bevelEnabled: false, curveSegments: 1 });
      geo.rotateX(-Math.PI / 2);
      this.proxy.geometry.dispose();
      this.proxy.geometry = geo;
    }
    this.proxy.position.set(cx, 0, cz);
    this.proxy.rotation.y = theta;
    this.proxy.visible = height < 30;
  }

  _placeSpace(camDir, viewUp, viewRight, paperX, paperZ, thicknessAt) {
    for (const it of this.spaceItems) {
      const H = thicknessAt(it.folds);
      const C = new THREE.Vector3(paperX, H, paperZ);
      const a = THREE.MathUtils.degToRad(it.up), b = THREE.MathUtils.degToRad(it.right);
      const dir = camDir.clone().multiplyScalar(Math.cos(a) * Math.cos(b)).addScaledVector(viewUp, Math.sin(a)).addScaledVector(viewRight, Math.sin(b)).normalize();
      const radius = it.radius || it.size;
      const dist = radius / Math.tan(THREE.MathUtils.degToRad(it.ang / 2));
      it.obj.position.copy(C).addScaledVector(dir, dist);
      if (it.sprite) it.obj.scale.setScalar(dist * Math.tan(THREE.MathUtils.degToRad(it.ang / 2)) * 2);
      else it.obj.scale.setScalar(it.size);
      if (it.flat) { it.obj.lookAt(C); it.obj.rotateX(-0.9); }
      it.H = H;
    }
  }

  // ---------------------------------------------------------------- 毎フレーム
  update(st) {
    const dt = st.dt ?? 0.016;   // ワイプを描くときは 0（時間を進めない）
    this.time += dt;
    const cam = this.camera;
    cam.position.copy(st.camPos);
    cam.quaternion.copy(st.camQuat);
    cam.fov = st.fov; cam.aspect = st.aspect;
    const h = Math.max(1e-4, st.camPos.y - FLOOR);
    const above = Math.max(1e-4, st.camPos.y);
    cam.near = clamp(above * 0.05, 1e-4, 1e30);
    if (h > 30) cam.near = Math.max(cam.near, h * 2e-3);
    if (st.folds > 30.5 && st.folds < 34.5) cam.near = Math.min(cam.near, 400);   // 近くの宇宙ステーションを切らない
    // 宇宙の名所（月など）は、高さの 1/20 くらいの近さに置くので、それより手前まで描く（でないと月が切れて消える）
    if (h > 3e6) cam.near = Math.min(cam.near, above * 0.004);
    cam.far = Math.max(60, h * 3e3);
    if (st.near) cam.near = st.near;   // ワイプの出来事（近くの物を本物の大きさで見る）
    if (st.far) cam.far = st.far;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const viewUp = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const viewRight = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const y = st.camPos.y;
    const inRoom = y < CEIL - 0.02;

    this.deskGroup.visible = h < 60;
    this.roomGroup.visible = h < 400 && y < RIDGE + 0.3;
    this.houseGroup.visible = h < 4000;
    this.townGroup.visible = h > 1.2 && h < 25000;
    this.cityGroup.visible = h > 4 && h < 60000;
    this.landGroup.visible = h > 1.2 && h < 120000;
    this.cloudGroup.visible = h > 300 && h < 200000;
    this.earthGroup.visible = h > 15000;
    // 天井と屋根：カメラがくぐる間は消す（つきやぶる）
    this.ceiling.material.opacity = 1 - ramp(y, CEIL - 0.08, CEIL - 0.01);
    this.ceiling.visible = this.ceiling.material.opacity > 0.01;
    const overHouse = cam.position.x > -1.95 && cam.position.x < 7 && cam.position.z > -0.85 && cam.position.z < 3.35;
    this.roofMat.opacity = overHouse && y > CEIL - 0.05 ? ramp(y, RIDGE + 0.02, RIDGE + 0.14) : 1;
    this.roof.visible = this.roofMat.opacity > 0.01;
    this.roofParts[1].visible = y < CEIL - 0.05 || y > RIDGE + 0.2;

    this.book.visible = st.folds > 5.5 && st.folds < 11;
    this.takoBoat.visible = (st.lap || 1) > 1;
    if (this.book.visible) { this.book.position.set(st.paperX + 0.062, 0, st.paperZ - 0.035); this.book.rotation.y = 0.25; }
    this.human.visible = st.folds > 12.5 && st.folds < 16.5;
    // 旅客機：紙の少し先を、時速900kmくらいで横切る（飛行機雲つき）
    this.jet.visible = st.folds > 25.5 && st.folds < 29.5;
    if (this.jet.visible) {
      const run = 7000, x = ((this.time * 240) % run) - run * 0.35;
      this.jet.position.set(st.paperX + x, 12900, st.paperZ - 1300);
    }
    // 宇宙ステーション：32回の高さの少し下、紙の前方
    this.station.visible = st.folds > 30.5 && st.folds < 34.5;
    if (this.station.visible) {
      this.station.position.set(st.paperX + 260, 428600, st.paperZ - 1550);
      this.station.rotation.set(0.25, this.time * 0.02, 0.1);
    }

    for (const m of this.leafPlanes) {
      const b = m.userData.base;
      m.rotation.set(b.x + Math.sin(this.time * 0.9 + m.userData.ph) * 0.06, b.y + Math.sin(this.time * 0.6 + m.userData.ph * 1.3) * 0.05, b.z);
    }

    // 空の色（地上の青 → 成層圏 → 宇宙の黒）
    const la = Math.log10(Math.max(1, h));
    const k1 = ramp(la, 3.6, 4.6), k2 = ramp(la, 4.4, 5.1), k3 = ramp(la, 16.5, 19);
    this.skyHor.set('#BFDCF5').lerp(new THREE.Color('#5C8CC4'), k1).lerp(new THREE.Color('#05070F'), k2).lerp(new THREE.Color('#080512'), k3);
    this.skyZen.set('#6FA6DA').lerp(new THREE.Color('#163363'), k1).lerp(new THREE.Color('#010205'), k2).lerp(new THREE.Color('#020108'), k3);
    const su = this.sky.material.uniforms;
    su.uHorizon.value.copy(this.skyHor); su.uZenith.value.copy(this.skyZen);
    su.uTime.value = this.time;
    su.uNebula.value = ramp(la, 15.0, 16.0) * (1 - ramp(la, 19.5, 20.5)) * 0.9 + ramp(la, 24, 26) * 0.6;
    su.uRainbow.value = 0;
    this.sky.position.copy(cam.position);
    this.sky.scale.setScalar(cam.far * 0.5 / 260);
    this.stars.position.copy(cam.position);
    this.stars.scale.setScalar(cam.far * 0.4 / 200);
    this.starMat.uniforms.uOpacity.value = ramp(la, 4.4, 5.2);
    this.starMat.uniforms.uTime.value = this.time;
    this.scene.fog.color.copy(this.skyHor);
    // もやは地面の近く（〜2km）にしかないので、上から見るほど薄い
    this.scene.fog.density = la > 4.8 ? 0 : h < 3 ? 0.0004 : 1 / (36000 + h * 2.2 + Math.max(0, h - 1500) * 7);
    this.terrainMat.uniforms.uOpacity.value = 1 - ramp(la, 4.6, 5.0);
    this.terrainMat.uniforms.uFogColor.value.copy(this.skyHor);
    this.terrainMat.uniforms.uFogDensity.value = this.scene.fog.density;
    for (const m of this.cloudMats) { m.uniforms.uOpacity.value = ramp(la, 2.6, 3.0) * (1 - ramp(la, 4.6, 5.0)); m.uniforms.uTime.value = this.time; }
    this.earthMat.uniforms.uTime.value = this.time;

    // 影：見えている地面の範囲に影の箱を合わせる
    const span = clamp(above * 2.6 + 0.3, 0.45, 1800);
    const sh = this.sun.shadow.camera;
    const flat = new THREE.Vector3(camDir.x, 0, camDir.z);
    if (flat.lengthSq() > 1e-6) flat.normalize();
    const focus = new THREE.Vector3(st.paperX, inRoom ? 0 : FLOOR, st.paperZ).addScaledVector(flat, span * 0.3);
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(SUN_DIR, span * 2 + 4);
    sh.left = -span; sh.right = span; sh.top = span; sh.bottom = -span;
    sh.near = 0.01; sh.far = span * 4 + 12;
    sh.updateProjectionMatrix();
    this.sun.castShadow = h < 5000;
    this.sun.shadow.normalBias = 0.012 * Math.max(0.04, span / 1.5);
    this.hemi.intensity = lerp(0.75, 0.2, ramp(la, 4.5, 5.2));

    if (la > 6.5) {
      if (this._spacePlaced !== st.placeKey) {
        this._placeSpace(camDir, viewUp, viewRight, st.paperX, st.paperZ, st.thicknessAt);
        this._spacePlaced = st.placeKey;
      }
      for (const it of this.spaceItems) {
        const rel = Math.log2(Math.max(1e-30, st.T / it.H));
        it.obj.visible = rel > -1.6 && rel < 1.4;
        if (it.obj === this.galaxy) this.galaxyMat.uniforms.uOpacity.value = clamp(1 - Math.abs(rel) * 0.5, 0, 1);
        if (it.obj === this.andromeda) this.andromedaMat.uniforms.uOpacity.value = clamp(1 - Math.abs(rel) * 0.6, 0, 1) * 0.8;
      }
      this.corona.lookAt(cam.position);
      for (const m of [this.sunMat, this.coronaMat, this.galaxyMat, this.andromedaMat, this.saturnMat]) if (m.uniforms.uTime) m.uniforms.uTime.value = this.time;
    } else for (const it of this.spaceItems) it.obj.visible = false;
    if (this.earthGroup.visible) this.earthGroup.visible = (y - this.earthGroup.position.y) < EARTH_R * 5e3;
    this.beyond.update(st.dt ?? dt, st);
    this.events.update(st.dt ?? dt, st);
  }
}
