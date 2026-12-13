/*
 * CS2 VR — карта de_dust2 (упрощённая, но узнаваемая):
 * спавн T, центр с дверями, длинный A, кошачий мостик, тоннели и B,
 * спавн CT, две точки закладки, ящики, машины, мешки с песком.
 */
import * as THREE from './vendor/three.module.js';
import {
  makeSandTexture, makeWallTexture, makeWoodTexture, makeMetalTexture,
  makeSiteTexture, makeSpawnTexture, makeSkyDome, makeRadialSprite,
  rayAABB, raySphere, makeBox, rand,
} from './utils.js';

export function buildWorld(scene, opts = {}) {
  const colliders = [];
  const shadowSize = opts.shadowSize || 2048;

  /* ------------------------- Материалы ------------------------- */
  const sandTex = makeSandTexture();
  const wallTex = makeWallTexture();
  const woodTex = makeWoodTexture();
  const metalTex = makeMetalTexture();

  const groundMat = new THREE.MeshStandardMaterial({ map: sandTex, color: 0xd9c39a, roughness: 1, metalness: 0 });
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, color: 0xd6c3a0, roughness: 0.96, metalness: 0 });
  const wallMat2 = new THREE.MeshStandardMaterial({ map: wallTex, color: 0xc6b18b, roughness: 0.97 });
  const tunnelMat = new THREE.MeshStandardMaterial({ map: wallTex, color: 0x9d927e, roughness: 1 });
  const crateMat = new THREE.MeshStandardMaterial({ map: woodTex, color: 0xc9a06a, roughness: 0.9 });
  const metalMat = new THREE.MeshStandardMaterial({ map: metalTex, color: 0x9aa0a4, roughness: 0.55, metalness: 0.45 });
  const darkMetal = new THREE.MeshStandardMaterial({ map: metalTex, color: 0x4c5257, roughness: 0.6, metalness: 0.6 });
  const rustMat = new THREE.MeshStandardMaterial({ map: metalTex, color: 0x8a5a3a, roughness: 0.85, metalness: 0.3 });
  const bagMat = new THREE.MeshStandardMaterial({ map: wallTex, color: 0xb9a67e, roughness: 1 });
  const tarpMat = new THREE.MeshStandardMaterial({ color: 0xb35a2c, roughness: 0.9, side: THREE.DoubleSide });

  /* ------------------------- Небо и свет ------------------------- */
  scene.background = new THREE.Color(0xd8c8a8);
  scene.fog = new THREE.Fog(0xd6c5a4, 70, 230);

  const sky = makeSkyDome();
  sky.position.y = -12;
  scene.add(sky);

  const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeRadialSprite('rgba(255,244,214,1)', 'rgba(255,214,140,0)'),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9,
  }));
  sunSprite.scale.set(60, 60, 1);
  sunSprite.position.set(120, 130, -160);
  scene.add(sunSprite);

  const hemi = new THREE.HemisphereLight(0xfff0d2, 0x75603f, 1.0);
  scene.add(hemi);

  const amb = new THREE.AmbientLight(0xfff2dc, 0.22);
  scene.add(amb);

  const sun = new THREE.DirectionalLight(0xffe2b0, 2.7);
  sun.position.set(48, 72, 26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.near = 5;
  sun.shadow.camera.far = 220;
  sun.shadow.camera.left = -75;
  sun.shadow.camera.right = 75;
  sun.shadow.camera.top = 75;
  sun.shadow.camera.bottom = -75;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  scene.add(sun.target);
  sun.target.position.set(0, 0, 0);

  /* ------------------------- Земля ------------------------- */
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  /* ----------------------- Помощники ----------------------- */
  function addCollider(cx, cy, cz, w, h, d, walkable = true) {
    colliders.push({
      min: new THREE.Vector3(cx - w / 2, cy - h / 2, cz - d / 2),
      max: new THREE.Vector3(cx + w / 2, cy + h / 2, cz + d / 2),
      walkable,
    });
  }

  function wall(cx, cz, w, d, h = 4.4, mat = wallMat, y0 = 0) {
    const mesh = makeBox(w, h, d, mat, cx, y0 + h / 2, cz);
    scene.add(mesh);
    addCollider(cx, y0 + h / 2, cz, w, h, d);
    return mesh;
  }

  function crate(x, z, size = 1.1, h = null, mat = crateMat, y = 0) {
    const height = h == null ? size : h;
    const mesh = makeBox(size, height, size, mat, x, y + height / 2, z);
    mesh.rotation.y = (Math.random() - 0.5) * 0.06;
    scene.add(mesh);
    addCollider(x, y + height / 2, z, size, height, size);
    // обвязка ящика
    const strapMat = darkMetal;
    for (const off of [-size * 0.36, size * 0.36]) {
      const strap = makeBox(size * 1.01, 0.045, 0.06, strapMat, x, y + height * 0.5, z + off);
      strap.castShadow = false; strap.receiveShadow = false;
      scene.add(strap);
    }
    return mesh;
  }

  function barrel(x, z, y = 0) {
    const geo = new THREE.CylinderGeometry(0.32, 0.32, 1.0, 14);
    const m = new THREE.Mesh(geo, rustMat);
    m.position.set(x, y + 0.5, z);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
    addCollider(x, y + 0.5, z, 0.64, 1.0, 0.64);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.025, 6, 18), darkMetal);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, y + 0.82, z);
    scene.add(ring);
    return m;
  }

  function bagWall(cx, cz, w, rot = 0, y = 0) {
    const g = new THREE.Group();
    const count = Math.round(w / 0.65);
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2) * 0.66;
      const bag = makeBox(0.64, 0.26, 0.5, bagMat, off, 0.13 + (i % 2) * 0.02, (i % 2) * 0.05);
      bag.rotation.y = (Math.random() - 0.5) * 0.12;
      g.add(bag);
      if (i % 2 === 0) {
        const bag2 = makeBox(0.6, 0.24, 0.48, bagMat, off, 0.38, 0.02);
        bag2.rotation.y = (Math.random() - 0.5) * 0.12;
        g.add(bag2);
      }
    }
    g.position.set(cx, y, cz);
    g.rotation.y = rot;
    scene.add(g);
    addCollider(cx, y + 0.26, cz, w, 0.52, 0.6);
  }

  function marker(letter, x, z, size = 6.4) {
    const tex = makeSiteTexture(letter);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.03, z);
    scene.add(m);
  }

  function spawnMark(text, x, z, size = 3.2) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size * 2, size), new THREE.MeshBasicMaterial({
      map: makeSpawnTexture(text), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2,
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.025, z);
    scene.add(m);
  }

  /* ------------------------ Схема карты ------------------------ */
  // Периметр
  wall(0, -50, 100, 1, 5.2);
  wall(0, 46, 100, 1, 5.2);
  wall(-48, -2, 1, 97, 5.2);
  wall(48, -2, 1, 97, 5.2);

  // Спавн T (юг) x -14..14, z 30..46
  wall(-14, 29, 1, 6, 4.0, wallMat2);
  wall(-14, 41, 1, 6, 4.0, wallMat2);
  wall(14, 29, 1, 6, 4.0, wallMat2);
  wall(14, 41, 1, 6, 4.0, wallMat2);
  wall(-9.5, 30, 9, 1, 4.0, wallMat2);
  wall(9.5, 30, 9, 1, 4.0, wallMat2);

  // Центр x -5..5, z -36..30
  wall(-5, -3, 1, 66, 4.4);
  wall(5, -22, 1, 28, 4.4);
  wall(5, 14, 1, 32, 4.4);
  // центральные двери
  wall(-3.25, 6, 3.5, 1, 4.2);
  wall(3.25, 6, 3.5, 1, 4.2);

  // Спавн CT x -10..10, z -48..-36
  wall(-7.5, -36, 5, 1, 4.2);
  wall(7.5, -36, 5, 1, 4.2);
  wall(10, -45, 1, 6, 4.2);
  wall(10, -37, 1, 2, 4.2);
  wall(-10, -45, 1, 6, 4.2);
  wall(-10, -37, 1, 2, 4.2);

  // Точка A x 12..36, z -44..-18
  wall(24, -44, 24, 1, 5.0);
  wall(36, -31, 1, 26, 5.0);
  wall(12, -27, 1, 18, 5.0);
  wall(18.5, -18, 7, 1, 5.0);
  wall(31, -18, 10, 1, 5.0);

  // Длинный A x 15..33, z -18..36
  wall(15, -13, 1, 10, 4.4);
  wall(15, 15, 1, 34, 4.4);
  wall(33, 9, 1, 54, 4.4);
  wall(24, 36, 18, 1, 4.4);
  // длинные двери
  wall(18.5, 26, 7, 1, 4.2);
  wall(29, 26, 8, 1, 4.2);

  // Кошачий мостик и короткий проход
  wall(10, -2, 10, 1, 4.2);
  wall(8.5, -8, 7, 1, 4.2);
  wall(12, -13, 1, 10, 4.2);

  // Точка B x -36..-12, z -44..-18
  wall(-24, -44, 24, 1, 5.0);
  wall(-36, -31, 1, 26, 5.0);
  wall(-12, -27, 1, 18, 5.0);
  wall(-35, -18, 2, 1, 5.0);
  wall(-19, -18, 14, 1, 5.0);

  // Тоннели B x -34..-22, z -18..36
  wall(-34, 9, 1, 54, 4.6, tunnelMat);
  wall(-22, 7, 1, 50, 4.6, tunnelMat);
  wall(-28, 36, 12, 1, 4.6, tunnelMat);
  wall(-18, 32, 8, 1, 4.4);
  wall(-18, 38, 8, 1, 4.4);

  /* --------------------- Декоративные арки --------------------- */
  function arch(cx, cz, w, mat = tunnelMat) {
    const beam = makeBox(w, 0.55, 1.2, mat, cx, 3.5, cz);
    scene.add(beam);
    const l = makeBox(0.7, 4.0, 1.2, mat, cx - w / 2 + 0.35, 2.0, cz);
    const r = makeBox(0.7, 4.0, 1.2, mat, cx + w / 2 - 0.35, 2.0, cz);
    scene.add(l, r);
    addCollider(cx - w / 2 + 0.35, 2.0, cz, 0.7, 4.0, 1.2);
    addCollider(cx + w / 2 - 0.35, 2.0, cz, 0.7, 4.0, 1.2);
  }
  arch(-28, 24, 12);
  arch(-28, 4, 12);
  arch(-28, -12, 12);
  arch(24, 20, 18, wallMat2);

  // Дверные полотна (декор)
  function doorPanel(x, z, rotY = 0.5) {
    const g = new THREE.Group();
    const panel = makeBox(0.14, 3.2, 1.9, darkMetal, 0, 1.6, 0);
    g.add(panel);
    const handle = makeBox(0.08, 0.08, 0.22, metalMat, 0.1, 1.5, 0.7);
    g.add(handle);
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    scene.add(g);
  }
  doorPanel(-4.6, 4.6, 0.9);
  doorPanel(4.6, 7.4, -2.2);
  doorPanel(16.2, 24.6, 1.1);
  doorPanel(31.6, 27.4, -2.0);

  // Мешки с песком
  bagWall(26, -34, 5, 0);
  bagWall(-26, -34, 5, 0);
  bagWall(2.8, 16, 4, Math.PI / 2);
  bagWall(8.5, -4.5, 3, 0);

  /* ------------------------ Ящики и укрытия ------------------------ */
  crate(19.2, -22.2, 1.5);
  crate(20.8, -22.2, 1.5, 0.85);
  crate(20.0, -22.2, 1.1, 1.0, crateMat, 1.5);
  crate(22.3, -28.2, 1.15);
  crate(30.2, -40.3, 1.7);
  crate(32.8, -24.4, 1.25);
  crate(26.0, -21.2, 0.95);

  crate(-19.2, -22.2, 1.5);
  crate(-20.8, -22.2, 1.5, 0.85);
  crate(-20.0, -22.2, 1.1, 1.0, crateMat, 1.5);
  crate(-22.3, -28.2, 1.15);
  crate(-30.2, -40.3, 1.7);
  crate(-32.8, -24.4, 1.25);
  crate(-26.0, -21.2, 0.95);

  crate(7.1, -5.2, 1.05);
  crate(13.7, -15.2, 0.9);
  crate(0.9, 11.5, 1.15);
  crate(-2.4, 20.3, 1.0);
  crate(24.5, 15.2, 1.3);
  crate(-28.6, 18.5, 1.2);
  crate(-30.1, 19.7, 1.2);

  barrel(28.2, -33.0);
  barrel(29.0, -33.6);
  barrel(-28.2, -33.0);
  barrel(-29.0, -33.6);
  barrel(35.0, -19.6);
  barrel(-14.6, 34.2);
  barrel(16.2, 33.2);

  // Грузовик в длинном A
  const truck = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ map: metalTex, color: 0x6e7a6a, roughness: 0.7, metalness: 0.35 });
  const body = makeBox(3.0, 1.7, 5.2, bodyMat, 0, 1.0, 0);
  const cab = makeBox(2.9, 1.25, 1.8, bodyMat, 0, 1.9, 2.9);
  const glass = makeBox(2.55, 0.5, 0.12, new THREE.MeshStandardMaterial({ color: 0x1c2a30, roughness: 0.2, metalness: 0.8 }), 0, 2.15, 3.82);
  truck.add(body, cab, glass);
  for (const [wx, wz] of [[-1.35, 1.5], [1.35, 1.5], [-1.35, -1.6], [1.35, -1.6]]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.32, 14), new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.9 }));
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(wx, 0.43, wz);
    wheel.castShadow = true;
    truck.add(wheel);
  }
  truck.position.set(28.2, 0, 7.5);
  truck.rotation.y = 0.04;
  scene.add(truck);
  addCollider(28.2, 0.85, 7.5, 3.1, 1.7, 5.3);

  // Машина у B
  const car = new THREE.Group();
  const carMat = new THREE.MeshStandardMaterial({ map: metalTex, color: 0x6b4a3a, roughness: 0.75, metalness: 0.3 });
  const carBody = makeBox(2.0, 0.62, 4.1, carMat, 0, 0.62, 0);
  const carTop = makeBox(1.8, 0.55, 2.0, carMat, 0, 1.15, -0.1);
  car.add(carBody, carTop);
  for (const [wx, wz] of [[-1.0, 1.35], [1.0, 1.35], [-1.0, -1.35], [1.0, -1.35]]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 12), new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.9 }));
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(wx, 0.34, wz);
    car.add(wheel);
  }
  car.position.set(-29.4, 0, -27.0);
  car.rotation.y = 0.35;
  scene.add(car);
  addCollider(-29.4, 0.6, -27.0, 2.2, 1.2, 4.2);

  // Платформа на A
  const platA = makeBox(9, 0.32, 5, wallMat2, 28.5, 0.16, -38.5);
  scene.add(platA);
  addCollider(28.5, 0.16, -38.5, 9, 0.32, 5);
  // Платформа на B
  const platB = makeBox(9, 0.32, 5, wallMat2, -28.5, 0.16, -38.5);
  scene.add(platB);
  addCollider(-28.5, 0.16, -38.5, 9, 0.32, 5);

  // Навесы/тряпки для цвета
  function tarp(x, z, w, d, rot = 0) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), tarpMat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = rot;
    m.position.set(x, 0.06, z);
    m.receiveShadow = true;
    scene.add(m);
  }
  tarp(21, -25, 3, 2.2, 0.2);
  tarp(-21, -25, 3, 2.2, -0.2);
  tarp(26, 12, 2.6, 2, 0.1);

  // Разметка точек и спавнов
  marker('A', 24, -31, 6.6);
  marker('B', -24, -31, 6.6);
  spawnMark('T SPAWN', 0, 41, 2.6);
  spawnMark('CT SPAWN', 0, -43, 2.6);

  // Дальние дюны и силуэты
  const duneMat = new THREE.MeshStandardMaterial({ color: 0xcbb083, roughness: 1 });
  for (let i = 0; i < 9; i++) {
    const dune = new THREE.Mesh(new THREE.SphereGeometry(rand(18, 38), 16, 10), duneMat);
    const a = (i / 9) * Math.PI * 2;
    dune.scale.y = 0.16;
    dune.position.set(Math.cos(a) * rand(88, 110), -1.5, Math.sin(a) * rand(88, 110));
    dune.receiveShadow = true;
    scene.add(dune);
  }
  const cityMat = new THREE.MeshStandardMaterial({ color: 0xb7a17c, roughness: 1 });
  for (let i = 0; i < 16; i++) {
    const w = rand(4, 11), h = rand(4, 14), d = rand(4, 11);
    const b = makeBox(w, h, d, cityMat, rand(-100, 100), h / 2, rand(-115, -60));
    b.castShadow = false;
    scene.add(b);
  }

  /* --------------------------- Пыль --------------------------- */
  const dustCount = 650;
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(dustCount * 3);
  const dustSeed = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = rand(-52, 52);
    dustPos[i * 3 + 1] = rand(0.2, 14);
    dustPos[i * 3 + 2] = rand(-56, 48);
    dustSeed[i] = rand(0.2, 1);
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    map: makeRadialSprite('rgba(255,236,196,.9)', 'rgba(255,236,196,0)'),
    size: 0.11, transparent: true, opacity: 0.2, depthWrite: false,
    blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  scene.add(dust);

  /* ------------------- Оптимизация статики ------------------- */
  // Мелкие декоративные детали не отбрасывают тень — это заметно снижает
  // стоимость shadow pass в VR, не влияя на картинку.
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    if (g && !g.boundingSphere) g.computeBoundingSphere();
    const r = g?.boundingSphere?.radius || 0;
    const cheap = !!(o.material && (o.material.transparent || o.material.isSpriteMaterial));
    if (cheap || r < 0.45) o.castShadow = false;
  });

  // Склеиваем статичные меши по материалу: вместо ~150 draw call
  // получаем несколько крупных. Для Pico 4 это главный выигрыш по CPU.
  mergeStaticMeshes(scene);

  /* ------------------------- Коллайдеры ------------------------- */
  const world = {
    colliders,
    ground: ground,
    sun,
    dust,
    bounds: { minX: -47, maxX: 47, minZ: -49, maxZ: 45 },

    playerSpawn: { x: 0, z: 39.5, yaw: 0 },
    teleports: {
      T: { x: 0, z: 39.5, yaw: 0 },
      CT: { x: 0, z: -42, yaw: Math.PI },
      A: { x: 24, z: -31, yaw: 0.2 },
      B: { x: -24, z: -31, yaw: -0.2 },
      MID: { x: 0, z: -8, yaw: 0 },
    },

    botSpawns: [
      { x: 24, z: -30, yaw: Math.PI },
      { x: 31, z: -39, yaw: Math.PI },
      { x: -24, z: -30, yaw: Math.PI },
      { x: -31, z: -39, yaw: Math.PI },
      { x: 0, z: -42, yaw: 0 },
      { x: 5.5, z: -14, yaw: Math.PI },
    ],

    waypoints: [
      // центр / CT
      { x: 0, z: -30 }, { x: 3, z: -10 }, { x: 0, z: 12 }, { x: 0, z: 26 },
      { x: 10, z: -4 }, { x: 13, z: -13 },
      // A
      { x: 24, z: -30 }, { x: 28, z: -24 }, { x: 24, z: -38 },
      { x: 24, z: 20 }, { x: 24, z: 30 }, { x: 28, z: 8 },
      // B
      { x: -24, z: -30 }, { x: -28, z: -24 }, { x: -24, z: -38 },
      { x: -28, z: 20 }, { x: -28, z: 4 }, { x: -28, z: -10 },
      // спавн T
      { x: 0, z: 36 }, { x: 8, z: 40 }, { x: -8, z: 40 },
    ],

    /** Пересечение луча со стенами/пропами. */
    raycastWalls(ox, oy, oz, dx, dy, dz, maxDist = 200) {
      let best = maxDist, bestBox = null;
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        const t = rayAABB(ox, oy, oz, dx, dy, dz, c.min, c.max);
        if (t < best) { best = t; bestBox = c; }
      }
      if (!bestBox) return null;
      const px = ox + dx * best, py = oy + dy * best, pz = oz + dz * best;
      const eps = 0.01;
      const n = new THREE.Vector3();
      if (Math.abs(px - bestBox.min.x) < eps) n.set(-1, 0, 0);
      else if (Math.abs(px - bestBox.max.x) < eps) n.set(1, 0, 0);
      else if (Math.abs(py - bestBox.min.y) < eps) n.set(0, -1, 0);
      else if (Math.abs(py - bestBox.max.y) < eps) n.set(0, 1, 0);
      else if (Math.abs(pz - bestBox.min.z) < eps) n.set(0, 0, -1);
      else n.set(0, 0, 1);
      return { t: best, point: new THREE.Vector3(px, py, pz), normal: n, box: bestBox };
    },

    /** Есть ли прямая видимость между точками. */
    hasLineOfSight(ax, ay, az, bx, by, bz) {
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const len = Math.hypot(dx, dy, dz);
      if (len < 0.001) return true;
      const hit = world.raycastWalls(ax, ay, az, dx / len, dy / len, dz / len, len);
      return !hit;
    },

    /** Максимальная высота опоры под сущностью. */
    supportHeight(x, z, radius, feetY, maxStep = 0.55) {
      let top = 0;
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (c.max.y > feetY + maxStep + 0.02) continue;
        if (x + radius <= c.min.x || x - radius >= c.max.x) continue;
        if (z + radius <= c.min.z || z - radius >= c.max.z) continue;
        if (c.max.y > top) top = c.max.y;
      }
      return top;
    },

    /** Горизонтальное перемещение с учётом коллизий (квадратный радиус). */
    moveEntity(pos, dx, dz, radius, height, feetY, maxStep = 0.55) {
      const headY = feetY + height;
      const overlaps = (x, z, c) => {
        if (c.max.y <= feetY + maxStep + 0.01) return false;
        if (c.min.y >= headY) return false;
        return x + radius > c.min.x && x - radius < c.max.x &&
               z + radius > c.min.z && z - radius < c.max.z;
      };
      let hitX = false, hitZ = false;

      pos.x += dx;
      for (let iter = 0; iter < 4; iter++) {
        let found = null;
        for (let i = 0; i < colliders.length; i++) {
          if (overlaps(pos.x, pos.z, colliders[i])) { found = colliders[i]; break; }
        }
        if (!found) break;
        hitX = true;
        if (dx > 0) pos.x = found.min.x - radius - 0.001;
        else if (dx < 0) pos.x = found.max.x + radius + 0.001;
        else break;
      }

      pos.z += dz;
      for (let iter = 0; iter < 4; iter++) {
        let found = null;
        for (let i = 0; i < colliders.length; i++) {
          if (overlaps(pos.x, pos.z, colliders[i])) { found = colliders[i]; break; }
        }
        if (!found) break;
        hitZ = true;
        if (dz > 0) pos.z = found.min.z - radius - 0.001;
        else if (dz < 0) pos.z = found.max.z + radius + 0.001;
        else break;
      }

      const b = world.bounds;
      pos.x = Math.min(b.maxX, Math.max(b.minX, pos.x));
      pos.z = Math.min(b.maxZ, Math.max(b.minZ, pos.z));
      return { hitX, hitZ };
    },

    /** Пересечение луча с ботом (голова/тело) — используется в main. */
    rayBotSphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
      return raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r);
    },

    update(dt, t) {
      // пыль
      const arr = dustGeo.attributes.position.array;
      for (let i = 0; i < dustCount; i++) {
        const s = dustSeed[i];
        arr[i * 3] += Math.sin(t * 0.25 + s * 9) * dt * 0.35;
        arr[i * 3 + 1] += Math.sin(t * 0.4 + s * 4) * dt * 0.12 + dt * 0.03;
        arr[i * 3 + 2] += Math.cos(t * 0.2 + s * 7) * dt * 0.3;
        if (arr[i * 3 + 1] > 15) arr[i * 3 + 1] = 0.2;
      }
      dustGeo.attributes.position.needsUpdate = true;
    },
  };

  return world;
}

/**
 * Склейка статических мешей с одинаковым материалом и флагами теней.
 * Убирает львиную долю draw call'ов карты без внешних ассетов.
 */
function mergeStaticMeshes(scene) {
  scene.updateMatrixWorld(true);
  const buckets = new Map();
  const remove = [];

  scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData.noMerge) return;
    if (Array.isArray(o.material)) return;
    const g = o.geometry;
    if (!g || !g.index) return;
    if (!g.attributes.position || !g.attributes.normal || !g.attributes.uv) return;
    const key = [o.material.uuid, o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0].join('|');
    let b = buckets.get(key);
    if (!b) {
      b = { mat: o.material, cast: o.castShadow, receive: o.receiveShadow, list: [] };
      buckets.set(key, b);
    }
    b.list.push(o);
  });

  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const nm = new THREE.Matrix3();

  for (const b of buckets.values()) {
    if (b.list.length < 2) continue;
    const pos = [], norm = [], uv = [], idx = [];
    let vertOff = 0;

    for (const m of b.list) {
      const g = m.geometry;
      const p = g.attributes.position;
      const no = g.attributes.normal;
      const u = g.attributes.uv;
      nm.getNormalMatrix(m.matrixWorld);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
        pos.push(v.x, v.y, v.z);
        n.fromBufferAttribute(no, i).applyMatrix3(nm).normalize();
        norm.push(n.x, n.y, n.z);
        uv.push(u.getX(i), u.getY(i));
      }
      const ix = g.index.array;
      for (let i = 0; i < ix.length; i++) idx.push(ix[i] + vertOff);
      vertOff += p.count;
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    merged.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    merged.setIndex(idx.length > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    merged.computeBoundingSphere();

    const mesh = new THREE.Mesh(merged, b.mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    remove.push(...b.list);
  }

  for (const m of remove) {
    const parent = m.parent;
    if (!parent) continue;
    parent.remove(m);
  }
}
