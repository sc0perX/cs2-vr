/*
 * CS2 VR — главный модуль.
 *
 * Плоский режим: WASD + мышь, ЛКМ огонь, R перезарядка, 1/2 оружие, Space прыжок,
 * Shift бег, Esc пауза, F панель разработчика.
 *
 * VR: левый стик ходьба, правый поворот, trigger огонь, A перезарядка, B меню,
 * X смена оружия, Y режим разработчика (пароль 311014).
 */
import * as THREE from './vendor/three.module.js';
import { buildWorld } from './map.js';
import { createWeaponModel, createMagazineModel, WeaponState, WEAPON_DEFS } from './weapons.js';
import { Bot } from './bots.js';
import { HUD, VrMenu, WristHUD } from './ui.js';
import { AudioFX } from './audio.js';
import { FX } from './fx.js';
import { clamp, damp, rand, randInt } from './utils.js';

const $ = (id) => document.getElementById(id);
const DEV_PASSWORD = '311014';
const SETTINGS_KEY = 'cs2vr.settings.v1';

/* ================================================================== */
/*  Состояние                                                          */
/* ================================================================== */

const state = {
  started: false,
  paused: true,
  inVR: false,
  devUnlocked: false,
  dev: {
    noclip: false,
    god: false,
    infammo: false,
    slowmo: false,
    hitbox: false,
    showfps: false,
  },
  sens: 1,
  volume: 0.8,
  snapTurn: true,
  shadows: true,
  active: 'p2000',
  kills: 0,
  deaths: 0,
};

/* Соревновательный матч: фризтайм → раунд → итог. MR12, до 13 побед. */
const match = {
  active: false,
  phase: 'idle',          // idle | freeze | live | over | matchover
  round: 0,
  scoreT: 0,              // игрок — T
  scoreCT: 0,             // боты — CT
  money: 800,
  timer: 0,
  freezeTime: 15,
  roundTime: 115,
  overTime: 5,
  matchOverTime: 14,
  lossStreak: 0,
  lastWinner: null,
  lastSurvived: false,
  lastReason: '',
  maxWins: 13,
};

// Каталог закупки.
const BUY_ITEMS = [
  { id: 'p2000', name: 'P2000', price: 0, group: 'ПИСТОЛЕТЫ', sub: '13 · стартовый' },
  { id: 'deagle', name: 'Desert Eagle', price: 700, group: 'ПИСТОЛЕТЫ', sub: '63 · 7 патронов' },
  { id: 'mp9', name: 'MP9', price: 1250, group: 'ПИСТОЛЕТЫ-ПУЛЕМЁТЫ', sub: '26 · 30 патронов' },
  { id: 'ak47', name: 'AK-47', price: 2700, group: 'ВИНТОВКИ', sub: '36 · 30 патронов' },
  { id: 'awp', name: 'AWP', price: 4750, group: 'ВИНТОВКИ', sub: '115 · 10 патронов' },
  { id: 'armor', name: 'Кевлар + шлем', price: 1000, group: 'СНАРЯЖЕНИЕ', sub: 'броня 100' },
  { id: 'ammo', name: 'Патроны', price: 300, group: 'СНАРЯЖЕНИЕ', sub: 'полный боезапас' },
];

try {
  const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
  if (typeof saved.sens === 'number') state.sens = clamp(saved.sens, 0.2, 3);
  if (typeof saved.volume === 'number') state.volume = clamp(saved.volume, 0, 1);
  if (typeof saved.snapTurn === 'boolean') state.snapTurn = saved.snapTurn;
  if (typeof saved.shadows === 'boolean') state.shadows = saved.shadows;
} catch (e) { /* ignore */ }

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({
      sens: state.sens, volume: state.volume, snapTurn: state.snapTurn, shadows: state.shadows,
    }));
  } catch (e) { /* ignore */ }
}

/* ================================================================== */
/*  Рендерер, сцена, камера                                             */
/* ================================================================== */

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
  stencil: false,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.03;
renderer.shadowMap.enabled = state.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
$('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(76, window.innerWidth / window.innerHeight, 0.05, 420);
camera.rotation.order = 'YXZ';
camera.position.set(0, 1.62, 0);

const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);

/* ================================================================== */
/*  Мир, эффекты, звук, интерфейс                                      */
/* ================================================================== */

const world = buildWorld(scene, { shadowSize: 2048 });
const fx = new FX(scene);
const audio = new AudioFX();
audio.setVolume(state.volume);
const hud = new HUD();
const wrist = new WristHUD();

/* ================================================================== */
/*  Игрок                                                             */
/* ================================================================== */

const player = {
  pos: new THREE.Vector3(world.playerSpawn.x, 0, world.playerSpawn.z),
  vel: new THREE.Vector3(),
  yaw: world.playerSpawn.yaw,
  pitch: 0,
  recoil: 0,
  recoilYaw: 0,
  hp: 100,
  armor: 50,
  alive: true,
  respawnT: 0,
  radius: 0.36,
  height: 1.74,
  eye: 1.62,
  onGround: true,
  stepPhase: 0,
  stepAcc: 0,
  lean: 0,
};

rig.position.set(player.pos.x, player.pos.y, player.pos.z);
rig.rotation.y = player.yaw;

/* ================================================================== */
/*  Оружие                                                            */
/* ================================================================== */

const arsenal = {};
for (const id in WEAPON_DEFS) arsenal[id] = new WeaponState(id);

// Купленное оружие: стартовый набор — пистолет и нож.
const owned = new Set(['p2000', 'knife']);

const menu3d = new VrMenu(scene, state.dev, {
  resume: () => { state.paused = false; menu3d.close(); },
  submitPassword: (pw) => tryUnlock(pw),
  isDevUnlocked: () => state.devUnlocked,
  toggleDev: (k) => setDev(k, !state.dev[k]),
  teleport: (name) => teleport(name),
  setting: (k) => {
    if (k === 'snap') { state.snapTurn = !state.snapTurn; menu3d.snap = state.snapTurn; saveSettings(); }
    if (k === 'vol-up') { state.volume = clamp(state.volume + 0.1, 0, 1); applyVolume(); }
    if (k === 'vol-down') { state.volume = clamp(state.volume - 0.1, 0, 1); applyVolume(); }
  },
  extra: (id) => {
    if (id === 'spawn') spawnBotRandom();
    else if (id === 'nuke') nukeBots();
    else if (id === 'heal') healPlayer();
  },
  buy: (id) => buyItem(id),
  buyItems: BUY_ITEMS,
  buyState: () => ({
    active: match.active,
    round: match.round,
    phase: match.phase,
    timer: matchTimerText(),
    money: match.money,
    available: matchBuyAvailable(),
    owned,
    activeId: state.active,
    armor: player.armor,
  }),
  exitVR: () => { try { renderer.xr.getSession()?.end(); } catch (e) { /* ignore */ } },
});
menu3d.snap = state.snapTurn;
menu3d.volume = state.volume;

const weaponRig = new THREE.Group();
weaponRig.scale.setScalar(0.72);
camera.add(weaponRig);

// подсветка модели оружия, чтобы ствол не был чёрным силуэтом
const viewLight = new THREE.PointLight(0xffe9cf, 2.4, 2.4, 2);
viewLight.position.set(0.2, 0.08, -0.12);
camera.add(viewLight);

const weaponAnim = new THREE.Group();
weaponRig.add(weaponAnim);

const weaponModels = {};
for (const id in WEAPON_DEFS) weaponModels[id] = createWeaponModel(id);
for (const id in weaponModels) {
  weaponModels[id].visible = false;
  weaponAnim.add(weaponModels[id]);
}
weaponModels[state.active].visible = true;

let weaponKick = 0;
let meleeT = 0;
let shotHeld = false;
let jumpQueued = false;

function activeWeapon() { return arsenal[state.active]; }
function activeModel() { return weaponModels[state.active]; }

function setWeaponHost(vr) {
  if (vr) {
    if (weaponRig.parent !== controllerR) controllerR.add(weaponRig);
    viewLight.visible = false;
  } else {
    if (weaponRig.parent !== camera) camera.add(weaponRig);
    viewLight.visible = true;
  }
  layoutViewmodel(vr);
  weaponRig.visible = true;
}

function layoutViewmodel(vr = state.inVR) {
  if (vr) {
    const melee = state.active === 'knife';
    const s = melee ? 0.85 : (state.active === 'awp' ? 0.68 : state.active === 'mp9' ? 0.9 : 1.0);
    weaponRig.scale.setScalar(s);
    weaponRig.position.set(0.0, melee ? 0.0 : -0.01, melee ? -0.02 : -0.04);
    weaponRig.rotation.set(-0.02, 0, 0);
  } else if (state.active === 'knife') {
    weaponRig.scale.setScalar(0.62);
    weaponRig.position.set(0.27, -0.23, -0.5);
    weaponRig.rotation.set(0.06, 0.62, 0.2);
  } else {
    const s = state.active === 'awp' ? 0.52 : state.active === 'mp9' ? 0.66 : 0.72;
    weaponRig.scale.setScalar(s);
    weaponRig.position.set(0.24, -0.19, -0.5);
    weaponRig.rotation.set(0.015, 0.13, 0);
  }
}

function switchWeapon(id) {
  if (id === state.active || !arsenal[id] || !owned.has(id)) return;
  cancelManualReload(activeWeapon());
  state.active = id;
  for (const k in weaponModels) weaponModels[k].visible = k === id;
  weaponKick = 0.6;
  meleeT = 0;
  layoutViewmodel();
  audio.click();
  const def = arsenal[id].def;
  notify(`Оружие: ${def.name}`);
  syncHUD(true);
}

function weaponOrder() {
  const list = [];
  for (const id in arsenal) {
    if (!owned.has(id) || arsenal[id].def.melee) continue;
    list.push(id);
  }
  list.sort((a, b) => arsenal[a].def.slot - arsenal[b].def.slot || arsenal[a].def.price - arsenal[b].def.price);
  list.push('knife');
  return list;
}

function cycleWeapon(dir = 1) {
  const order = weaponOrder();
  const i = order.indexOf(state.active);
  const next = order[(i + dir + order.length) % order.length];
  switchWeapon(next);
}

function equipSlot(slot) {
  for (const id of weaponOrder()) {
    if (arsenal[id].def.slot === slot) { switchWeapon(id); return; }
  }
}

function reloadWeapon() {
  const ws = activeWeapon();
  if (!ws || !player.alive || ws.def.melee) return;
  if (ws.startReload()) audio.reloadStart();
}

/* ================================================================== */
/*  Магазины: пояс, рука, физика выпавших                              */
/* ================================================================== */

const MAG_RADIUS = 0.058;
const MAG_HALF = 0.105;

// магазин на поясе (левое бедро), виден только в VR
const beltAnchor = new THREE.Group();
beltAnchor.position.set(-0.245, 0.96, -0.03);
beltAnchor.rotation.set(0.35, 0.15, 0.55);
rig.add(beltAnchor);

const beltModels = {};
for (const id in WEAPON_DEFS) {
  if (WEAPON_DEFS[id].melee) continue;
  const m = createMagazineModel(id);
  m.visible = false;
  beltModels[id] = m;
  beltAnchor.add(m);
}

// магазин в левой руке
const handMag = new THREE.Group();
handMag.visible = false;
scene.add(handMag);
const handModels = {};
for (const id in WEAPON_DEFS) {
  if (WEAPON_DEFS[id].melee) continue;
  const m = createMagazineModel(id);
  m.visible = false;
  handModels[id] = m;
  handMag.add(m);
}

// выпавшие магазины с собственной физикой
const magBodies = [];
const _magWellPos = new THREE.Vector3();
const _handPos = new THREE.Vector3();
const _beltPos = new THREE.Vector3();
const _ctrlQ = new THREE.Quaternion();
const _spinQ = new THREE.Quaternion();
const _spinAxis = new THREE.Vector3();

/* ================================================================== */
/*  Ручная перезарядка в VR                                            */
/*  idle → drop → belt → hand → rack → idle                            */
/* ================================================================== */

const RELOAD_HINTS = {
  drop: 'МАГАЗИН ВЫПАЛ…',
  belt: 'ВОЗЬМИТЕ МАГАЗИН С ПОЯСА · TRIGGER',
  hand: 'ВСТАВЬТЕ МАГАЗИН В ОРУЖИЕ',
  rack: 'ПЕРЕДЁРНИТЕ ЗАТВОР · A / ЛЕВЫЙ TRIGGER',
  racking: 'ПЕРЕДЁРГИВАЕМ ЗАТВОР…',
};

function reloadHint(ws = activeWeapon()) {
  if (!ws || !ws.manualReload) return '';
  return RELOAD_HINTS[ws.reloadStage] || '';
}

function magWellWorld(out = new THREE.Vector3()) {
  const model = activeModel();
  return model.userData.magWell.getWorldPosition(out);
}

function updateReloadVisuals() {
  const ws = activeWeapon();
  const inVR = state.inVR;
  const id = ws.def.melee ? null : ws.id;
  const stage = ws.reloadStage;

  for (const k in beltModels) {
    beltModels[k].visible = inVR && stage === 'belt' && k === id;
  }
  handMag.visible = inVR && stage === 'hand' && !!id;
  for (const k in handModels) handModels[k].visible = k === id;

  const model = activeModel();
  for (const part of model.userData.magParts) part.visible = !ws.manualReload;

  const slide = model.userData.slide;
  if (slide) {
    let pull = 0;
    if (stage === 'racking' && ws.stageT > 0) {
      const p = clamp(1 - ws.stageT / (ws.rackDur || 0.42), 0, 1);
      pull = Math.sin(p * Math.PI);
    }
    slide.position.z = model.userData.slideZ + pull * 0.055;
  }
}

function cancelManualReload(ws) {
  if (!ws || ws.reloadStage === 'idle') return;
  // Если магазин уже вставлен и остался только затвор — считаем, что
  // перезарядку завершили, иначе оружие навсегда останется заблокированным.
  if (ws.slideLocked && (ws.reloadStage === 'rack' || ws.reloadStage === 'racking')) {
    ws.slideLocked = false;
  }
  ws.reloadStage = 'idle';
  ws.manualReload = false;
  ws.stageT = 0;
  ws.slideAnim = 0;
  handMag.visible = false;
  const model = weaponModels[ws.id];
  if (model?.userData.slide) model.userData.slide.position.z = model.userData.slideZ;
}

function spawnDroppedMag(id, pos, quat) {
  while (magBodies.length >= 8) disposeMagBody(0);
  const mesh = createMagazineModel(id);
  mesh.position.copy(pos);
  mesh.quaternion.copy(quat);
  scene.add(mesh);
  magBodies.push({
    mesh,
    pos: pos.clone(),
    quat: quat.clone(),
    vel: new THREE.Vector3(rand(-0.22, 0.22), -0.35, rand(-0.22, 0.22)),
    spin: new THREE.Vector3(rand(-5, 5), rand(-5, 5), rand(-5, 5)),
    rest: false,
    restT: 0,
    life: 0,
    grounded: false,
  });
}

function disposeMagBody(index) {
  const b = magBodies[index];
  if (!b) return;
  magBodies.splice(index, 1);
  scene.remove(b.mesh);
  b.mesh.traverse((o) => {
    if (o.isMesh) o.geometry?.dispose();
  });
}

function magOverlaps(b, c) {
  return b.pos.x + MAG_RADIUS > c.min.x && b.pos.x - MAG_RADIUS < c.max.x &&
    b.pos.y + MAG_HALF > c.min.y && b.pos.y - MAG_HALF < c.max.y &&
    b.pos.z + MAG_RADIUS > c.min.z && b.pos.z - MAG_RADIUS < c.max.z;
}

/** Один подшаг физики магазина: гравитация, AABB-коллизии, пол, вращение. */
function stepMagBody(b, dt) {
  b.vel.y -= 9.8 * dt;
  b.pos.x += b.vel.x * dt;
  b.pos.y += b.vel.y * dt;
  b.pos.z += b.vel.z * dt;

  const B = world.bounds;
  if (b.pos.x < B.minX + MAG_RADIUS) { b.pos.x = B.minX + MAG_RADIUS; b.vel.x = Math.abs(b.vel.x) * 0.25; }
  if (b.pos.x > B.maxX - MAG_RADIUS) { b.pos.x = B.maxX - MAG_RADIUS; b.vel.x = -Math.abs(b.vel.x) * 0.25; }
  if (b.pos.z < B.minZ + MAG_RADIUS) { b.pos.z = B.minZ + MAG_RADIUS; b.vel.z = Math.abs(b.vel.z) * 0.25; }
  if (b.pos.z > B.maxZ - MAG_RADIUS) { b.pos.z = B.maxZ - MAG_RADIUS; b.vel.z = -Math.abs(b.vel.z) * 0.25; }

  // Выталкиваем по оси наименьшего проникновения — магазин не проходит сквозь стены и ящики.
  for (let i = 0; i < world.colliders.length; i++) {
    const c = world.colliders[i];
    if (!magOverlaps(b, c)) continue;
    const pxp = c.max.x - (b.pos.x - MAG_RADIUS);
    const pxn = (b.pos.x + MAG_RADIUS) - c.min.x;
    const pyp = c.max.y - (b.pos.y - MAG_HALF);
    const pyn = (b.pos.y + MAG_HALF) - c.min.y;
    const pzp = c.max.z - (b.pos.z - MAG_RADIUS);
    const pzn = (b.pos.z + MAG_RADIUS) - c.min.z;
    let min = pyp, axis = 'y+';
    if (pxp < min) { min = pxp; axis = 'x+'; }
    if (pxn < min) { min = pxn; axis = 'x-'; }
    if (pyn < min) { min = pyn; axis = 'y-'; }
    if (pzp < min) { min = pzp; axis = 'z+'; }
    if (pzn < min) { min = pzn; axis = 'z-'; }

    if (axis === 'x+') { b.pos.x = c.max.x + MAG_RADIUS; b.vel.x = Math.abs(b.vel.x) * 0.2; }
    else if (axis === 'x-') { b.pos.x = c.min.x - MAG_RADIUS; b.vel.x = -Math.abs(b.vel.x) * 0.2; }
    else if (axis === 'y+') {
      b.pos.y = c.max.y + MAG_HALF;
      if (b.vel.y < -0.4) audio.magDrop();
      b.vel.y = 0;
      b.grounded = true;
    } else if (axis === 'y-') { b.pos.y = c.min.y - MAG_HALF; b.vel.y = -Math.abs(b.vel.y) * 0.2; }
    else if (axis === 'z+') { b.pos.z = c.max.z + MAG_RADIUS; b.vel.z = Math.abs(b.vel.z) * 0.2; }
    else { b.pos.z = c.min.z - MAG_RADIUS; b.vel.z = -Math.abs(b.vel.z) * 0.2; }
  }

  // Пол и крыши: магазин не проваливается сквозь низкие объекты.
  const support = world.supportHeight(b.pos.x, b.pos.z, MAG_RADIUS, b.pos.y - MAG_HALF, 0.7);
  if (b.pos.y - MAG_HALF <= support + 0.002) {
    if (b.vel.y < -0.6 && !b.grounded) audio.magDrop();
    b.pos.y = support + MAG_HALF;
    b.vel.y = 0;
    b.grounded = true;
  }
  if (b.pos.y < MAG_HALF) {
    b.pos.y = MAG_HALF;
    b.vel.y = 0;
    b.grounded = true;
  }

  if (b.grounded) {
    b.vel.x *= 1 - Math.min(1, 7 * dt);
    b.vel.z *= 1 - Math.min(1, 7 * dt);
    b.spin.multiplyScalar(1 - Math.min(1, 4 * dt));
    if (Math.hypot(b.vel.x, b.vel.z) < 0.06) b.restT += dt;
    else b.restT = 0;
    if (b.restT > 0.25) b.rest = true;
  }

  if (!b.rest) {
    const ang = b.spin.length();
    if (ang > 0.001) {
      _spinAxis.copy(b.spin).multiplyScalar(1 / ang);
      _spinQ.setFromAxisAngle(_spinAxis, ang * dt);
      b.quat.premultiply(_spinQ).normalize();
    }
  }
}

function updateMagPhysics(dt) {
  if (!magBodies.length) return;
  const steps = clamp(Math.ceil(dt / 0.008), 1, 6);
  const sdt = dt / steps;
  for (let i = magBodies.length - 1; i >= 0; i--) {
    const b = magBodies[i];
    b.life += dt;
    if (b.life > 45) { disposeMagBody(i); continue; }
    if (!b.rest) {
      for (let s = 0; s < steps; s++) stepMagBody(b, sdt);
    }
    b.mesh.position.copy(b.pos);
    b.mesh.quaternion.copy(b.quat);
  }
}

function clearDroppedMags() {
  while (magBodies.length) disposeMagBody(0);
}

function reloadWeaponStart() {
  const ws = activeWeapon();
  if (!ws || !player.alive || ws.def.melee) return;

  // A при затворе сзади — передёргиваем затвор.
  if (ws.reloadStage === 'rack') { rackWeapon(); return; }
  if (ws.reloadStage !== 'idle' || ws.reloading || ws.manualReload) return;

  if (ws.ammo >= ws.mag) { audio.click(); return; }
  if (ws.reserve <= 0) { audio.dryFire(); notify('Нет запасных патронов'); return; }

  const model = activeModel();
  model.updateWorldMatrix(true, false);
  model.userData.magWell.getWorldPosition(_magWellPos);
  model.getWorldQuaternion(_ctrlQ);
  spawnDroppedMag(ws.id, _magWellPos, _ctrlQ);

  ws.ammo = 0;
  ws.emptyClicked = false;
  ws.cooldown = 0;
  ws.manualReload = true;
  ws.reloadStage = 'drop';
  ws.stageT = 0.32;
  audio.magOut();
  notify('Магазин выпал · возьмите новый с пояса', 2600);
  syncHUD(true);
}

function leftHandWorld(out = new THREE.Vector3()) {
  return controllerL.getWorldPosition(out);
}

function isLeftHandNearBelt() {
  const ws = activeWeapon();
  const model = beltModels[ws.id];
  if (!model) return false;
  model.getWorldPosition(_beltPos);
  leftHandWorld(_handPos);
  return _handPos.distanceTo(_beltPos) < 0.34;
}

function grabBeltMag() {
  const ws = activeWeapon();
  if (!ws || !player.alive || ws.reloadStage !== 'belt') return false;
  ws.reloadStage = 'hand';
  ws.stageT = 0;
  audio.click();
  notify('Магазин в левой руке · вставьте в оружие', 2400);
  syncHUD(true);
  return true;
}

function insertMagazine() {
  const ws = activeWeapon();
  if (!ws || ws.reloadStage !== 'hand') return;
  const take = Math.min(ws.mag, ws.reserve);
  if (take <= 0) {
    ws.reloadStage = 'belt';
    notify('Нет патронов');
    return;
  }
  ws.ammo = take;
  ws.reserve -= take;
  ws.emptyClicked = false;
  audio.magIn();
  handMag.visible = false;

  if (ws.slideLocked) {
    ws.reloadStage = 'rack';
    ws.stageT = 0;
    notify('Затвор сзади · передёрните (A / левый trigger)', 3000);
  } else {
    ws.reloadStage = 'idle';
    ws.manualReload = false;
    ws.cooldown = 0;
    notify('Магазин вставлен · оружие готово', 1600);
  }
  syncHUD(true);
}

function rackWeapon() {
  const ws = activeWeapon();
  if (!ws || !player.alive || ws.reloadStage !== 'rack') return;
  ws.reloadStage = 'racking';
  ws.stageT = ws.rackDur;
  audio.rack();
  notify('Передёргиваем затвор…', 1200);
  syncHUD(true);
}

function finishRack() {
  const ws = activeWeapon();
  if (!ws) return;
  ws.slideLocked = false;
  ws.slideAnim = 0;
  ws.reloadStage = 'idle';
  ws.manualReload = false;
  ws.cooldown = 0;
  const model = weaponModels[ws.id];
  if (model?.userData.slide) model.userData.slide.position.z = model.userData.slideZ;
  notify('Затвор передёрнут · оружие готово', 1600);
  syncHUD(true);
}

function updateManualReload(dt) {
  const ws = activeWeapon();

  if (ws.reloadStage === 'drop') {
    ws.stageT -= dt;
    if (ws.stageT <= 0) {
      ws.reloadStage = 'belt';
      notify('Возьмите магазин с пояса левой рукой', 2600);
    }
  } else if (ws.reloadStage === 'hand') {
    leftHandWorld(handMag.position);
    controllerL.getWorldQuaternion(handMag.quaternion);
    handMag.translateY(-0.035);

    magWellWorld(_magWellPos);
    if (handMag.position.distanceTo(_magWellPos) < 0.28) insertMagazine();
  } else if (ws.reloadStage === 'racking') {
    ws.stageT -= dt;
    if (ws.stageT <= 0) finishRack();
  }
}

function dryFire(ws) {
  if (ws.emptyClicked) return;
  ws.emptyClicked = true;
  audio.dryFire();
  if (state.inVR) {
    notify(ws.reserve > 0 ? 'Пусто · A — ручная перезарядка' : 'Патроны кончились', 1600);
  } else if (ws.reserve > 0) {
    ws.startReload();
  }
}

/* ================================================================== */
/*  Боты                                                              */
/* ================================================================== */

const bots = [];
const botDebug = [];
const debugMat = new THREE.MeshBasicMaterial({ color: 0xff4d4d, wireframe: true, transparent: true, opacity: 0.55 });

function makeBotDebug(bot) {
  const g = new THREE.Group();
  const spheres = [
    [0.175, 1.63], [0.34, 1.18], [0.30, 0.82],
  ];
  for (const [r, y] of spheres) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), debugMat);
    m.position.y = y;
    g.add(m);
  }
  g.visible = false;
  scene.add(g);
  botDebug.push(g);
}

function addBot(spawn) {
  const bot = new Bot(scene, world, spawn, bots.length);
  bot.respawnEnabled = !match.active;
  bots.push(bot);
  makeBotDebug(bot);
  return bot;
}

for (let i = 0; i < 5; i++) addBot(world.botSpawns[i % world.botSpawns.length]);

function spawnBotRandom() {
  if (bots.length >= 12) { notify('Лимит ботов: 12'); return; }
  const s = world.botSpawns[randInt(0, world.botSpawns.length - 1)];
  addBot(s);
  notify('Бот заспавнен на точке ' + (s.x < 0 ? 'B' : 'A'));
  syncHUD(true);
}

function nukeBots() {
  let n = 0;
  for (const b of bots) {
    if (b.alive) { b.damage(999, false); n++; }
  }
  state.kills += n;
  if (n) { audio.kill(); notify(`Уничтожено ботов: ${n}`); }
  syncHUD(true);
}

function healPlayer() {
  player.hp = 100;
  player.armor = 100;
  player.alive = true;
  player.respawnT = 0;
  activeWeapon().refill();
  notify('Здоровье и броня восстановлены');
  syncHUD(true);
}

/* ================================================================== */
/*  Матч: раунды, экономика, закупка                                   */
/* ================================================================== */

function resetLoadout() {
  owned.clear();
  owned.add('p2000');
  owned.add('knife');
  for (const id in arsenal) {
    arsenal[id].refill();
    arsenal[id].emptyClicked = false;
  }
  clearDroppedMags();
  handMag.visible = false;
  state.active = 'p2000';
  for (const k in weaponModels) weaponModels[k].visible = k === state.active;
  layoutViewmodel();
}

function placePlayerAtSpawn() {
  player.alive = true;
  player.hp = 100;
  player.pos.set(world.playerSpawn.x, 0, world.playerSpawn.z);
  player.vel.set(0, 0, 0);
  player.yaw = world.playerSpawn.yaw;
  player.pitch = 0;
  player.recoil = 0;
  player.recoilYaw = 0;
  player.respawnT = 0;
  player.stepPhase = 0;
}

function startMatch() {
  match.active = true;
  match.phase = 'idle';
  match.round = 0;
  match.scoreT = 0;
  match.scoreCT = 0;
  match.money = 800;
  match.lossStreak = 0;
  match.lastSurvived = false;
  match.lastWinner = null;
  match.lastReason = '';
  state.kills = 0;
  state.deaths = 0;
  resetLoadout();
  startRound();
}

function startRound() {
  if (!match.active) return;
  match.round++;
  match.phase = 'freeze';
  match.timer = match.freezeTime;

  placePlayerAtSpawn();
  if (match.round > 1 && match.lastSurvived) {
    player.armor = clamp(player.armor, 0, 100);
    for (const id in arsenal) arsenal[id].refill();
    if (!owned.has(state.active)) state.active = 'p2000';
    for (const k in weaponModels) weaponModels[k].visible = k === state.active;
    clearDroppedMags();
    handMag.visible = false;
    layoutViewmodel();
  } else {
    player.armor = 0;
    resetLoadout();
  }
  match.lastSurvived = false;

  const spawns = world.botSpawns;
  for (let i = 0; i < bots.length; i++) {
    const b = bots[i];
    const base = spawns[i % spawns.length];
    const shift = i >= spawns.length ? ((i % 2) ? 0.9 : -0.9) : 0;
    b.respawnEnabled = false;
    b.respawn(player.pos, { x: base.x + shift, z: base.z + shift, yaw: base.yaw });
  }

  notify(`РАУНД ${match.round} · ЗАКУПКА · B — меню · $${match.money}`, 4200);
  audio.click();
  syncHUD(true);
}

function endRound(winner, reason) {
  if (!match.active || match.phase !== 'live') return;
  match.phase = 'over';
  match.timer = match.overTime;
  match.lastWinner = winner;
  match.lastReason = reason;
  match.lastSurvived = player.alive;

  if (winner === 't') {
    match.scoreT++;
    match.money = clamp(match.money + 3250, 0, 16000);
    match.lossStreak = 0;
  } else {
    match.scoreCT++;
    match.lossStreak++;
    const reward = 1400 + 500 * Math.min(match.lossStreak - 1, 4);
    match.money = clamp(match.money + reward, 0, 16000);
  }

  const title = winner === 't' ? 'T ПОБЕДА' : 'CT ПОБЕДА';
  const text = `РАУНД ${match.round} · ${title} · ${reason} · $${match.money}`;
  notify(text, 4500);
  if (winner === 't') audio.success(); else audio.error();
  syncHUD(true);
}

function updateMatch(dt) {
  if (!match.active) return;

  if (match.phase === 'freeze') {
    match.timer -= dt;
    if (match.timer <= 0) {
      match.timer = match.roundTime;
      match.phase = 'live';
      notify('В БОЙ! Уничтожьте всех противников', 2200);
      audio.click();
    }
    return;
  }

  if (match.phase === 'live') {
    match.timer -= dt;
    let alive = 0;
    for (const b of bots) if (b.alive) alive++;
    if (alive === 0) endRound('t', 'все противники уничтожены');
    else if (match.timer <= 0) endRound('ct', 'время вышло');
    return;
  }

  if (match.phase === 'over') {
    match.timer -= dt;
    if (match.timer > 0) return;
    if (match.scoreT >= match.maxWins || match.scoreCT >= match.maxWins) {
      match.phase = 'matchover';
      match.timer = match.matchOverTime;
      const won = match.scoreT > match.scoreCT;
      notify(won
        ? `МАТЧ ВЫИГРАН · T ${match.scoreT} : ${match.scoreCT} CT`
        : `МАТЧ ПРОИГРАН · T ${match.scoreT} : ${match.scoreCT} CT`, 6000);
      if (won) audio.success(); else audio.error();
      syncHUD(true);
    } else {
      startRound();
    }
    return;
  }

  if (match.phase === 'matchover') {
    match.timer -= dt;
    if (match.timer <= 0) startMatch();
  }
}

function matchBuyAvailable() {
  if (!match.active || match.phase !== 'freeze' || !player.alive) return false;
  const s = world.playerSpawn;
  return Math.hypot(player.pos.x - s.x, player.pos.z - s.z) <= 9;
}

function matchTimerText() {
  if (!match.active) return '';
  if (match.phase === 'freeze') {
    const t = Math.max(0, Math.ceil(match.timer));
    return `ЗАКУП ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  }
  if (match.phase === 'live') {
    const t = Math.max(0, Math.ceil(match.timer));
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  }
  if (match.phase === 'over') return 'ИТОГ РАУНДА';
  if (match.phase === 'matchover') return 'МАТЧ ОКОНЧЕН';
  return '';
}

function buyItem(id) {
  if (!matchBuyAvailable()) {
    notify('Закупка только в зоне спавна во время фризтайма', 2400);
    audio.error();
    return false;
  }
  if (id === 'armor') {
    if (player.armor >= 100) { notify('Броня уже полная'); audio.error(); return false; }
    if (match.money < 1000) { notify('Недостаточно денег'); audio.error(); return false; }
    match.money -= 1000;
    player.armor = 100;
    notify('Куплено: кевлар + шлем');
    audio.success();
    syncHUD(true);
    return true;
  }
  if (id === 'ammo') {
    const ws = activeWeapon();
    if (ws.def.melee) { notify('Для ножа патроны не нужны'); audio.error(); return false; }
    if (match.money < 300) { notify('Недостаточно денег'); audio.error(); return false; }
    match.money -= 300;
    ws.refill();
    notify(`Патроны: ${ws.def.name}`);
    audio.success();
    syncHUD(true);
    return true;
  }

  const def = WEAPON_DEFS[id];
  if (!def) return false;
  if (owned.has(id)) {
    switchWeapon(id);
    notify('Уже куплено');
    return false;
  }
  if (match.money < def.price) {
    notify(`Не хватает $${def.price - match.money}`);
    audio.error();
    return false;
  }
  match.money -= def.price;
  // В CS2 одновременно можно нести один «слот»: основное и пистолет.
  for (const other of Array.from(owned)) {
    if (other !== id && arsenal[other].def.slot === def.slot) owned.delete(other);
  }
  owned.add(id);
  arsenal[id].refill();
  switchWeapon(id);
  notify(`Куплено: ${def.name} · −$${def.price}`);
  audio.success();
  syncHUD(true);
  return true;
}

/* ================================================================== */
/*  Уведомления и HUD                                                  */
/* ================================================================== */

let hudSig = '';

function notify(text, ms = 2200) {
  if (state.inVR) wrist.flash(text, 3);
  else hud.toast(text, ms);
}

function syncHUD(force = false) {
  const ws = activeWeapon();
  const melee = !!ws.def.melee;
  const reloading = ws.reloading || ws.manualReload;
  const hint = reloadHint(ws);
  const aliveEnemies = bots.reduce((n, b) => n + (b.alive ? 1 : 0), 0);
  const timerText = matchTimerText();
  const buyable = matchBuyAvailable();
  const buyHint = match.active && match.phase === 'freeze'
    ? (buyable ? `B — МЕНЮ ЗАКУПКИ · $${match.money}` : 'ЗАКУПКА ТОЛЬКО В ЗОНЕ СПАВНА')
    : '';
  const sig = [player.hp, player.armor, ws.id, ws.ammo, ws.reserve, reloading ? 1 : 0,
    ws.reloadStage, hint, state.kills, state.deaths, aliveEnemies,
    match.round, match.scoreT, match.scoreCT, match.money, match.phase, timerText, buyable ? 1 : 0].join('|');
  if (!force && sig === hudSig) return;
  hudSig = sig;
  hud.setHealth(player.hp, player.armor);
  hud.setAmmo(ws.def.name, melee ? '∞' : ws.ammo, melee ? '' : ws.reserve, reloading);
  hud.setMatch({
    active: match.active,
    round: match.round,
    scoreT: match.scoreT,
    scoreCT: match.scoreCT,
    money: match.money,
    timer: timerText,
    phase: match.phase,
    aliveEnemies,
    buyHint,
  });
  wrist.update(0, {
    name: ws.def.name, ammo: melee ? '∞' : ws.ammo, reserve: melee ? '' : ws.reserve,
    melee, hp: player.hp, armor: player.armor, reloading,
    hint, kills: state.kills, deaths: state.deaths,
    round: match.round, scoreT: match.scoreT, scoreCT: match.scoreCT,
    money: match.money, timer: timerText, buyHint, matchActive: match.active,
  });
}

function syncDevUI() {
  document.querySelectorAll('[data-dev]').forEach((b) => {
    b.classList.toggle('on', !!state.dev[b.dataset.dev]);
    const st = b.querySelector('.st');
    if (st) st.textContent = state.dev[b.dataset.dev] ? 'ВКЛ' : 'ВЫКЛ';
  });
  hud.showFps(state.dev.showfps);
  hud.showDevHint(state.devUnlocked);
  for (let i = 0; i < bots.length; i++) botDebug[i].visible = state.dev.hitbox && bots[i].alive;
  updateDevPanelView();
}

function applyVolume() {
  audio.setVolume(state.volume);
  menu3d.volume = state.volume;
  const v = $('val-vol');
  if (v) v.textContent = Math.round(state.volume * 100) + '%';
  const input = $('opt-vol');
  if (input) input.value = state.volume;
  saveSettings();
}

/* ================================================================== */
/*  Панель разработчика                                               */
/* ================================================================== */

function updateDevPanelView() {
  const locked = !state.devUnlocked;
  $('dev-locked').classList.toggle('hidden', !locked);
  $('dev-content').classList.toggle('hidden', locked);
  $('dev-pass-note').textContent = 'Сессия разблокирована · пароль не сохраняется';
}

function tryUnlock(pw) {
  if (String(pw).trim() === DEV_PASSWORD) {
    unlockDev();
    return true;
  }
  audio.error();
  const err = $('dev-error2');
  if (err) err.textContent = 'Неверный пароль. Попробуйте ещё раз.';
  return false;
}

function unlockDev() {
  if (state.devUnlocked) return;
  state.devUnlocked = true;
  const err = $('dev-error2');
  if (err) err.textContent = '';
  syncDevUI();
  audio.success();
  notify('Режим разработчика разблокирован');
}

function setDev(key, value) {
  if (!state.devUnlocked) { notify('Сначала введите пароль разработчика'); return; }
  state.dev[key] = !!value;
  if (key === 'noclip' && !state.dev.noclip) {
    player.vel.set(0, 0, 0);
  }
  if (key === 'showfps') hud.showFps(state.dev.showfps);
  if (key === 'hitbox') {
    for (let i = 0; i < bots.length; i++) botDebug[i].visible = state.dev.hitbox && bots[i].alive;
  }
  syncDevUI();
  notify('DEV · ' + DEV_LABELS[key] + ': ' + (state.dev[key] ? 'ВКЛ' : 'ВЫКЛ'), 1400);
}

const DEV_LABELS = {
  noclip: 'полёт',
  god: 'бессмертие',
  infammo: 'патроны ∞',
  slowmo: 'замедление',
  hitbox: 'хитбоксы',
  showfps: 'FPS',
};

function openDevPanel() {
  $('devpanel').classList.remove('hidden');
  state.paused = true;
  shotHeld = false;
  ignoreUnlock = true;
  if (document.pointerLockElement) document.exitPointerLock();
  syncDevUI();
  if (!state.devUnlocked) setTimeout(() => $('dev-pass2')?.focus(), 60);
}

function closeDevPanel() {
  $('devpanel').classList.add('hidden');
  if (state.started && !state.inVR) {
    state.paused = false;
    requestLock();
  }
}

function teleport(name) {
  const t = world.teleports[name];
  if (!t) return;
  player.pos.set(t.x, 0, t.z);
  player.vel.set(0, 0, 0);
  player.yaw = t.yaw || 0;
  player.pitch = 0;
  player.recoil = 0;
  player.recoilYaw = 0;
  notify('Телепорт: ' + name, 1500);
}

/* ================================================================== */
/*  Стрельба                                                           */
/* ================================================================== */

const _origin = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _upWorld = new THREE.Vector3(0, 1, 0);

/** Мировая ось прицела: у Camera -Z, у контроллера three.js getWorldDirection даёт +Z (назад), поэтому через кватернион. */
function aimRay() {
  if (state.inVR) {
    controllerR.getWorldPosition(_origin);
    controllerR.getWorldQuaternion(_quat);
    _dir.set(0, 0, -1).applyQuaternion(_quat).normalize();
  } else {
    camera.getWorldPosition(_origin);
    camera.getWorldQuaternion(_quat);
    _dir.set(0, 0, -1).applyQuaternion(_quat).normalize();
    _origin.y -= 0.06;
  }
}

function hitBotResult(bot, dmg, head, point) {
  fx.blood(point, _dir);
  const died = bot.damage(dmg, head);
  hud.hit(head);
  audio.hit(head);
  if (died) {
    state.kills++;
    if (match.active && match.phase === 'live') {
      const reward = state.active === 'knife' ? 1500 : 300;
      match.money = clamp(match.money + reward, 0, 16000);
    }
    audio.kill();
    hud.addKill(bot.name, head);
    wrist.flash(`${bot.name} ликвидирован${head ? ' · в голову' : ''}`, 2.6);
    syncHUD(true);
  }
}

function tryShoot() {
  const ws = activeWeapon();
  if (!ws || !player.alive || menu3d.visible) return;
  if (match.active && match.phase !== 'live') return;
  if (ws.manualReload || ws.reloading) return;

  const def = ws.def;
  if (def.melee) { meleeAttack(); return; }

  if (ws.ammo <= 0) { dryFire(ws); return; }
  if (!ws.canFire()) return;

  aimRay();

  // разброс
  const spread = ws.getSpread();
  _right.set(1, 0, 0).applyQuaternion(_quat);
  _up.set(0, 1, 0).applyQuaternion(_quat);
  _dir.addScaledVector(_right, rand(-spread, spread))
    .addScaledVector(_up, rand(-spread, spread))
    .normalize();

  ws.fire();
  if (state.dev.infammo) { ws.ammo = ws.mag; ws.reserve = def.reserve; ws.slideLocked = false; }

  // вспышка и звук
  const model = activeModel();
  model.userData.muzzle.getWorldPosition(_muzzle);
  fx.muzzleFlash(_muzzle);
  audio.shot(def.sound, 0);

  const gp = srcR?.gamepad;
  try { gp?.hapticActuators?.[0]?.pulse?.(0.45, 45); } catch (e) { /* ignore */ }

  // ---- хитскан ----
  const wall = world.raycastWalls(
    _origin.x, _origin.y, _origin.z, _dir.x, _dir.y, _dir.z, def.range
  );
  let best = wall ? wall.t : def.range;
  let hitBot = null;
  let head = false;

  for (const b of bots) {
    if (!b.alive) continue;
    const h = b.hitTest(_origin.x, _origin.y, _origin.z, _dir.x, _dir.y, _dir.z);
    if (h && h.t < best) { best = h.t; hitBot = b; head = h.head; }
  }

  // мягкий автодовод: если луч прошёл рядом с корпусом — считаем попаданием
  if (!hitBot) {
    const assist = state.inVR ? 0.38 : 0.16;
    for (const b of bots) {
      if (!b.alive) continue;
      const px = b.pos.x - _origin.x;
      const py = b.pos.y + 1.15 - _origin.y;
      const pz = b.pos.z - _origin.z;
      const proj = px * _dir.x + py * _dir.y + pz * _dir.z;
      if (proj <= 0 || proj >= best) continue;
      const perp2 = px * px + py * py + pz * pz - proj * proj;
      if (perp2 <= assist * assist) { best = proj; hitBot = b; head = false; }
    }
  }

  const end = _origin.clone().addScaledVector(_dir, best);
  fx.tracer(_muzzle, end, def.tracer);

  if (hitBot) {
    hitBotResult(hitBot, def.damage * (head ? def.headMult : 1), head, end);
  } else if (wall) {
    fx.impact(wall.point, wall.normal, 'wall');
  }

  // отдача
  if (state.inVR) {
    weaponKick = Math.min(1.4, weaponKick + 0.9);
  } else {
    player.recoil += def.recoilPitch;
    player.recoilYaw += rand(-def.recoilYaw, def.recoilYaw);
  }
  syncHUD(true);
}

function meleeAttack() {
  const ws = arsenal.knife;
  if (!ws || !player.alive || menu3d.visible) return;
  if (match.active && match.phase !== 'live') return;
  if (ws.cooldown > 0) return;

  ws.cooldown = 60 / ws.def.rpm;
  meleeT = 1;
  audio.knife();
  aimRay();

  const range = ws.def.range;
  let target = null;
  let best = Infinity;

  for (const b of bots) {
    if (!b.alive) continue;
    const dx = b.pos.x - _origin.x;
    const dy = (b.pos.y + 1.15) - _origin.y;
    const dz = b.pos.z - _origin.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > range) continue;
    if (dist > 0.001) {
      const dot = (dx * _dir.x + dy * _dir.y + dz * _dir.z) / dist;
      if (dot < 0.5) continue;
    }
    if (!world.hasLineOfSight(_origin.x, _origin.y, _origin.z, b.pos.x, b.pos.y + 1.1, b.pos.z)) continue;
    if (dist < best) { best = dist; target = b; }
  }

  if (target) {
    const hx = target.pos.x - _origin.x;
    const hy = (target.pos.y + 1.63) - _origin.y;
    const hz = target.pos.z - _origin.z;
    const hl = Math.hypot(hx, hy, hz) || 1;
    const hdot = (hx * _dir.x + hy * _dir.y + hz * _dir.z) / hl;
    const head = hdot > 0.86;
    const point = _origin.clone().addScaledVector(_dir, Math.min(best, range * 0.75));
    audio.knifeHit(head);
    hitBotResult(target, ws.def.damage * (head ? ws.def.headMult : 1), head, point);
    weaponKick = 1.2;
    try { srcR?.gamepad?.hapticActuators?.[0]?.pulse?.(0.6, 60); } catch (e) { /* ignore */ }
  }

  if (!state.inVR) player.recoil += ws.def.recoilPitch * 0.4;
  syncHUD(true);
}

/* ---------------- реакция ботов на выстрел игрока ---------------- */

function handleBotShoot(bot, origin, target, hit, dist) {
  audio.shot('rifle', dist);
  const color = 0xffa060;
  if (hit && player.alive) {
    const head = Math.random() < 0.09;
    const dmg = head ? rand(16, 24) : rand(5, 10);
    damagePlayer(dmg);
    fx.tracer(origin, target, color);
    if (!state.inVR) {
      // лёгкий эффект попадания по камере
      player.recoil += 0.004;
    }
  } else {
    fx.tracer(origin, target, color);
    const dir = target.clone().sub(origin).normalize();
    const w = world.raycastWalls(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, dist + 3);
    if (w) fx.impact(w.point, w.normal);
  }
}

function damagePlayer(dmg) {
  if (!player.alive || state.dev.god) return;
  let rest = dmg;
  if (player.armor > 0) {
    const absorbed = Math.min(player.armor, rest * 0.5);
    player.armor -= absorbed;
    rest -= absorbed;
  }
  player.hp -= rest;
  audio.hurt();
  hud.damage();
  if (player.hp <= 0) die();
  syncHUD(true);
}

function die() {
  if (!player.alive) return;
  player.alive = false;
  player.hp = 0;
  state.deaths++;
  player.vel.set(0, 0, 0);
  shotHeld = false;
  if (match.active) {
    player.respawnT = 0;
    endRound('ct', 'вы ликвидированы');
  } else {
    player.respawnT = 2.8;
    notify('ВЫ ЛИКВИДИРОВАНЫ · респавн через 3 с', 2600);
  }
  hud.setHealth(0, player.armor);
  syncHUD(true);
}

function respawnPlayer() {
  player.alive = true;
  player.hp = 100;
  player.armor = 50;
  player.pos.set(world.playerSpawn.x, 0, world.playerSpawn.z);
  player.vel.set(0, 0, 0);
  player.yaw = world.playerSpawn.yaw;
  player.pitch = 0;
  player.recoil = 0;
  player.recoilYaw = 0;
  player.respawnT = 0;
  for (const id in arsenal) arsenal[id].refill();
  notify('Респавн · T SPAWN', 1600);
  syncHUD(true);
}

/* ================================================================== */
/*  Движение игрока                                                    */
/* ================================================================== */

const keys = Object.create(null);

function axis(gp, i) {
  if (!gp || !gp.axes || gp.axes.length <= i) return 0;
  const v = gp.axes[i];
  return Math.abs(v) < 0.14 ? 0 : v;
}
function btn(gp, i) {
  return !!(gp && gp.buttons && gp.buttons[i] && gp.buttons[i].pressed);
}

function updatePlayer(dt) {
  if (!player.alive) {
    if (!match.active) {
      player.respawnT -= dt;
      if (player.respawnT <= 0) respawnPlayer();
    }
    updateRig(dt);
    return;
  }

  const inVR = state.inVR;
  const q = _quat;
  if (inVR) camera.getWorldQuaternion(q);

  // направление «вперёд» по взгляду / по yaw
  const forward = new THREE.Vector3();
  if (inVR) {
    forward.set(0, 0, -1).applyQuaternion(q);
    forward.y = 0;
    if (forward.lengthSq() < 0.0001) forward.set(0, 0, -1);
    forward.normalize();
  } else {
    forward.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  }
  const right = new THREE.Vector3().crossVectors(forward, _upWorld).normalize();

  // ввод
  let ix = 0, iz = 0;
  if (inVR) {
    const gp = leftGamepad();
    ix = axis(gp, 2);
    iz = -axis(gp, 3);
  } else {
    if (keys.KeyW || keys.ArrowUp) iz += 1;
    if (keys.KeyS || keys.ArrowDown) iz -= 1;
    if (keys.KeyD || keys.ArrowRight) ix += 1;
    if (keys.KeyA || keys.ArrowLeft) ix -= 1;
  }
  const inputLen = Math.hypot(ix, iz);
  if (inputLen > 1) { ix /= inputLen; iz /= inputLen; }

  const sprint = inVR ? btn(leftGamepad(), 1) : (keys.ShiftLeft || keys.ShiftRight);
  const crouch = !inVR && (keys.ControlLeft || keys.ControlRight);

  // ---------------- noclip ----------------
  if (state.dev.noclip) {
    const flyDir = new THREE.Vector3();
    if (inVR) flyDir.set(0, 0, -1).applyQuaternion(q);
    else camera.getWorldDirection(flyDir);
    const flyRight = new THREE.Vector3().crossVectors(flyDir, _upWorld);
    if (flyRight.lengthSq() < 0.001) flyRight.set(1, 0, 0);
    flyRight.normalize();
    const speed = 11;
    player.pos.addScaledVector(flyDir, iz * speed * dt);
    player.pos.addScaledVector(flyRight, ix * speed * dt);
    if (!inVR) {
      if (keys.Space) player.pos.y += speed * dt;
      if (keys.ControlLeft || keys.ControlRight) player.pos.y -= speed * dt;
    }
    player.pos.y = clamp(player.pos.y, -2, 45);
    player.pos.x = clamp(player.pos.x, world.bounds.minX, world.bounds.maxX);
    player.pos.z = clamp(player.pos.z, world.bounds.minZ, world.bounds.maxZ);
    player.vel.set(0, 0, 0);
    player.onGround = false;
    updateRig(dt);
    return;
  }

  const speed = crouch ? 2.3 : (sprint ? 6.2 : 4.35);
  const targetVx = (forward.x * iz + right.x * ix) * speed;
  const targetVz = (forward.z * iz + right.z * ix) * speed;
  player.vel.x = damp(player.vel.x, targetVx, 13, dt);
  player.vel.z = damp(player.vel.z, targetVz, 13, dt);

  const moved = world.moveEntity(
    player.pos, player.vel.x * dt, player.vel.z * dt,
    player.radius, player.height, player.pos.y, 0.55
  );
  if (moved.hitX) player.vel.x *= 0.4;
  if (moved.hitZ) player.vel.z *= 0.4;

  // ступеньки / опора
  let support = world.supportHeight(player.pos.x, player.pos.z, player.radius, player.pos.y, 0.55);
  if (support > player.pos.y && support - player.pos.y <= 0.56) {
    player.pos.y = support;
    player.vel.y = 0;
  }

  if (jumpQueued && player.onGround) {
    player.vel.y = 5.4;
    player.onGround = false;
    audio.jump();
  }
  jumpQueued = false;

  player.vel.y -= 18 * dt;
  player.pos.y += player.vel.y * dt;

  support = world.supportHeight(player.pos.x, player.pos.z, player.radius, player.pos.y, 0.55);
  if (player.pos.y <= support) {
    if (player.vel.y < -4) audio.land();
    player.pos.y = support;
    player.vel.y = 0;
    player.onGround = true;
  } else {
    player.onGround = false;
  }
  if (player.pos.y < 0) { player.pos.y = 0; player.vel.y = 0; player.onGround = true; }

  // шаги и покачивание
  const hspeed = Math.hypot(player.vel.x, player.vel.z);
  if (player.onGround && hspeed > 0.6) {
    player.stepPhase += hspeed * dt * 2.4;
    player.stepAcc += hspeed * dt;
    if (player.stepAcc > 2.1) { player.stepAcc = 0; audio.footstep(); }
  } else {
    player.stepAcc = 0;
  }
  player.lean = damp(player.lean, -ix * 0.025, 6, dt);

  // поворот в VR
  if (inVR) {
    const gp = rightGamepad();
    const turn = axis(gp, 2);
    if (state.snapTurn) {
      if (Math.abs(turn) > 0.72) {
        if (turnReady) {
          player.yaw -= Math.sign(turn) * Math.PI / 4;
          turnReady = false;
          audio.click();
        }
      } else {
        turnReady = true;
      }
    } else {
      player.yaw -= turn * 2.3 * dt;
    }
  }

  updateRig(dt);
}

let turnReady = true;

function updateRig(dt) {
  rig.position.set(player.pos.x, player.pos.y, player.pos.z);
  rig.rotation.y = player.yaw;

  if (!state.inVR) {
    camera.position.y = player.eye + Math.sin(player.stepPhase) * 0.018;
    camera.rotation.x = player.pitch + player.recoil;
    camera.rotation.y = player.recoilYaw;
    camera.rotation.z = player.lean;
  }

  player.recoil = damp(player.recoil, 0, 9, dt);
  player.recoilYaw = damp(player.recoilYaw, 0, 9, dt);
  weaponKick = damp(weaponKick, 0, 12, dt);
  meleeT = Math.max(0, meleeT - dt / 0.3);
  const swing = meleeT > 0 ? Math.sin((1 - meleeT) * Math.PI) : 0;

  // анимация оружия
  const ws = activeWeapon();
  const rp = ws.reloading ? Math.sin(ws.reloadProgress * Math.PI) : 0;
  const manual = ws.manualReload ? 1 : 0;
  const bob = state.inVR ? 0 : Math.hypot(player.vel.x, player.vel.z);
  const t = performance.now() * 0.001;
  weaponAnim.position.set(
    Math.sin(t * 1.6) * 0.0035 + Math.sin(player.stepPhase) * 0.007 * Math.min(1, bob / 3) - swing * 0.03,
    Math.sin(t * 2.1) * 0.003 - rp * 0.13 - swing * 0.015 - manual * 0.03,
    -weaponKick * 0.02 + swing * 0.05
  );
  weaponAnim.rotation.set(
    rp * 0.75 - weaponKick * 0.09 - swing * 0.55 + manual * 0.12,
    Math.sin(t * 0.9) * 0.006 + swing * 0.85,
    Math.sin(player.stepPhase) * 0.008 * Math.min(1, bob / 3) + rp * 0.18 + swing * 0.35
  );

  updateReloadVisuals();
}

/* ================================================================== */
/*  Игровой шаг                                                        */
/* ================================================================== */

let vrTriggerHeld = false;

function updateGame(dt) {
  const gdt = dt * (state.dev.slowmo ? 0.35 : 1);

  updateMatch(gdt);
  updatePlayer(gdt);

  const frozen = match.active && match.phase !== 'live';
  const ctx = {
    player,
    playerAlive: player.alive,
    onBotShoot: handleBotShoot,
    frozen,
    roundLive: match.active && match.phase === 'live',
  };
  for (const bot of bots) bot.update(gdt, ctx);

  for (const id in arsenal) {
    const ws = arsenal[id];
    ws.update(gdt);
    if (ws.reloaded) {
      audio.reloadEnd();
      notify('Перезарядка завершена', 900);
    }
    if (state.dev.infammo) {
      ws.ammo = ws.mag;
      ws.reserve = ws.def.reserve;
      ws.slideLocked = false;
    }
  }

  updateManualReload(gdt);
  updateMagPhysics(gdt);

  if (!state.inVR && shotHeld && activeWeapon().def.auto) tryShoot();
  if (state.inVR && vrTriggerHeld && activeWeapon().def.auto) tryShoot();

  for (let i = 0; i < bots.length; i++) {
    const b = bots[i];
    botDebug[i].position.copy(b.pos);
    botDebug[i].visible = state.dev.hitbox && b.alive;
  }

  syncHUD();
}

/* ================================================================== */
/*  Контроллеры и XR                                                   */
/* ================================================================== */

function makeControllerModel(tint) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x232629, roughness: 0.55, metalness: 0.25 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.115, 0.095), mat);
  body.position.set(0, -0.02, 0.015);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.052, 0.009, 8, 22),
    new THREE.MeshStandardMaterial({ color: 0xd8d4cb, roughness: 0.4, metalness: 0.3 })
  );
  ring.position.set(0, -0.015, -0.045);
  ring.rotation.x = Math.PI / 2;
  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(0.01, 8, 6),
    new THREE.MeshBasicMaterial({ color: tint })
  );
  dot.position.set(0, 0.04, -0.06);
  g.add(body, ring, dot);
  return g;
}

const xrPairs = [
  { tap: renderer.xr.getController(0), grip: renderer.xr.getControllerGrip(0), src: null, model: makeControllerModel(0x6ea8ff) },
  { tap: renderer.xr.getController(1), grip: renderer.xr.getControllerGrip(1), src: null, model: makeControllerModel(0xffa53c) },
];

// Активные контроллеры: индексы three.js не гарантируют левую/правую руку,
// поэтому раскладываем их по handedness из WebXR.
let controllerL = xrPairs[0].tap;
let controllerR = xrPairs[1].tap;
let gripL = xrPairs[0].grip;
let gripR = xrPairs[1].grip;
let srcL = null;
let srcR = null;

for (const pair of xrPairs) {
  rig.add(pair.tap, pair.grip);
  pair.grip.add(pair.model);
  pair.grip.visible = false;
  pair.tap.addEventListener('connected', (e) => bindController(pair, e.data));
  pair.tap.addEventListener('disconnected', () => unbindController(pair));
}

function resolvePair(side) {
  const exact = xrPairs.find((p) => p.src && p.src.handedness === side);
  if (exact) return exact;
  const otherSide = side === 'left' ? 'right' : 'left';
  const other = xrPairs.find((p) => p.src && p.src.handedness === otherSide);
  if (other) return xrPairs.find((p) => p !== other);
  return side === 'left' ? xrPairs[0] : xrPairs[1];
}

function remapHands() {
  const pL = resolvePair('left');
  const pR = resolvePair('right');
  controllerL = pL.tap; controllerR = pR.tap;
  gripL = pL.grip; gripR = pR.grip;
  srcL = pL.src; srcR = pR.src;

  // указка и наручный HUD всегда на своих руках
  if (controllerRay.parent) controllerRay.parent.remove(controllerRay);
  controllerR.add(controllerRay);
  wrist.setParent(gripL);
  wrist.mesh.visible = state.inVR;
  if (state.inVR) setWeaponHost(true);
}

function bindController(pair, src) {
  pair.src = src;
  remapHands();
}

function unbindController(pair) {
  pair.src = null;
  if (state.inVR) {
    remapHands();
  } else {
    srcL = srcR = null;
  }
}

function leftGamepad() {
  return srcL?.gamepad || null;
}
function rightGamepad() {
  return srcR?.gamepad || null;
}


const rayGeo = new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1),
]);
const controllerRay = new THREE.Line(rayGeo, new THREE.LineBasicMaterial({
  color: 0xffa53c, transparent: true, opacity: 0.5, depthTest: false,
}));
controllerRay.scale.z = 4;
controllerRay.visible = false;
controllerRay.renderOrder = 25;
controllerR.add(controllerRay);

wrist.setParent(gripL);
wrist.mesh.visible = false;

setWeaponHost(false);

const prevBtn = Object.create(null);
function edge(key, val) {
  const was = !!prevBtn[key];
  prevBtn[key] = !!val;
  return !!val && !was;
}

/* ================================================================== */
/*  Ввод в VR                                                          */
/* ================================================================== */

function updateXRInput() {
  if (!state.inVR || !renderer.xr.isPresenting) {
    controllerRay.visible = false;
    return;
  }
  const gpR = rightGamepad();
  const gpL = leftGamepad();

  const trigger = btn(gpR, 0);
  const triggerEdge = edge('trigger', trigger);
  const triggerL = btn(gpL, 0);
  const triggerLEdge = edge('triggerL', triggerL);
  vrTriggerHeld = trigger;

  if (menu3d.visible) {
    const o = controllerR.getWorldPosition(new THREE.Vector3());
    const q = controllerR.getWorldQuaternion(new THREE.Quaternion());
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    menu3d.point(o, d);
    controllerRay.visible = true;

    // резервная навигация стиком: вверх/влево — назад, вниз/вправо — вперёд
    const sx = axis(gpR, 2);
    const sy = axis(gpR, 3);
    if (edge('menu-left', sx < -0.65)) menu3d.nav(-1);
    if (edge('menu-right', sx > 0.65)) menu3d.nav(1);
    if (edge('menu-up', sy < -0.65)) menu3d.nav(-1);
    if (edge('menu-down', sy > 0.65)) menu3d.nav(1);
  } else {
    controllerRay.visible = false;
  }

  const sim = state.started && !state.paused && !menu3d.visible;

  if (menu3d.visible) {
    if (triggerEdge) menu3d.click();
  } else if (sim) {
    if (triggerEdge && !activeWeapon().def.auto) tryShoot();
    if (triggerLEdge) {
      const ws = activeWeapon();
      if (ws.reloadStage === 'rack') rackWeapon();
      else if (ws.reloadStage === 'belt' && isLeftHandNearBelt()) grabBeltMag();
    }
  }

  if (edge('bB', btn(gpR, 5))) {
    audio.click();
    if (menu3d.visible) menu3d.close();
    else if (match.active && match.phase === 'freeze') menu3d.open('buy');
    else menu3d.open('main');
  }
  if (edge('bA', btn(gpR, 4)) && !menu3d.visible && sim) reloadWeaponStart();
  if (edge('bX', btn(gpL, 4)) && !menu3d.visible && sim) {
    cycleWeapon(1);
  }
  if (edge('bY', btn(gpL, 5))) {
    audio.click();
    menu3d.open(state.devUnlocked ? 'dev' : 'password');
  }
  if (edge('stickL', btn(gpL, 3)) && sim) jumpQueued = true;
}

/* ================================================================== */
/*  Сессия VR                                                          */
/* ================================================================== */

async function enterVR() {
  audio.ensure();
  if (!navigator.xr) {
    notify('WebXR не поддерживается этим браузером');
    return;
  }
  try {
    const session = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking', 'layers'],
    });
    await renderer.xr.setSession(session);
  } catch (err) {
    console.error(err);
    notify('Не удалось войти в VR: ' + (err?.message || err));
  }
}

renderer.xr.addEventListener('sessionstart', () => {
  state.inVR = true;
  state.started = true;
  state.paused = false;
  document.body.classList.add('xr');
  $('overlay').classList.add('closed');
  hud.hide();
  camera.position.set(0, 0, 0);
  camera.rotation.set(0, 0, 0);
  renderer.setPixelRatio(1);
  setShadowResolution(1024);
  for (const pair of xrPairs) pair.grip.visible = true;
  wrist.mesh.visible = true;
  setWeaponHost(true);
  startMatch();
  hud.showDevHint(state.devUnlocked);
  menu3d.open('main');
  turnReady = true;
  prevBtn.trigger = false;
});

renderer.xr.addEventListener('sessionend', () => {
  state.inVR = false;
  state.started = false;
  state.paused = true;
  document.body.classList.remove('xr');
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  setShadowResolution(2048);
  camera.position.set(0, 1.62, 0);
  camera.rotation.set(0, 0, 0);
  for (const pair of xrPairs) pair.grip.visible = false;
  wrist.mesh.visible = false;
  setWeaponHost(false);
  menu3d.close();
  hud.hide();
  $('overlay').classList.remove('closed');
  player.yaw = world.playerSpawn.yaw;
  player.pitch = 0;
});

/* ================================================================== */
/*  Сброс и старт                                                      */
/* ================================================================== */

function setShadowResolution(n) {
  if (world.sun.shadow.mapSize.x === n) return;
  world.sun.shadow.mapSize.set(n, n);
  if (world.sun.shadow.map) {
    world.sun.shadow.map.dispose();
    world.sun.shadow.map = null;
  }
}

function resetPlayer() {
  player.alive = true;
  player.hp = 100;
  player.armor = 0;
  player.pos.set(world.playerSpawn.x, 0, world.playerSpawn.z);
  player.vel.set(0, 0, 0);
  player.yaw = world.playerSpawn.yaw;
  player.pitch = 0;
  player.recoil = 0;
  player.recoilYaw = 0;
  player.respawnT = 0;
  player.stepPhase = 0;
  resetLoadout();
  state.kills = 0;
  state.deaths = 0;
  for (const b of bots) {
    b.hp = b.maxHp;
    b.alive = true;
    b.deadT = 0;
    b.respawnT = 0;
    b.respawnEnabled = !match.active;
    b.respawn(player.pos);
  }
  hudSig = '';
  syncHUD(true);
}

function startFlat() {
  audio.ensure();
  state.started = true;
  state.paused = false;
  startMatch();
  $('overlay').classList.add('closed');
  hud.show();
  syncHUD(true);
  requestLock();
}

function pauseGame() {
  if (!state.started || state.inVR) return;
  if (!$('buymenu').classList.contains('hidden')) return;
  state.paused = true;
  shotHeld = false;
  $('pause').classList.remove('hidden');
  if (document.pointerLockElement) {
    ignoreUnlock = true;
    document.exitPointerLock();
  }
}

function resumeGame() {
  $('pause').classList.add('hidden');
  state.paused = false;
  audio.ensure();
  requestLock();
}

function exitToMenu() {
  state.started = false;
  state.paused = true;
  state.kills = 0;
  state.deaths = 0;
  match.active = false;
  match.phase = 'idle';
  shotHeld = false;
  $('pause').classList.add('hidden');
  $('devpanel').classList.add('hidden');
  closeBuyMenu(false);
  $('overlay').classList.remove('closed');
  hud.hide();
  resetPlayer();
  if (document.pointerLockElement) {
    ignoreUnlock = true;
    document.exitPointerLock();
  }
}

/* ================================================================== */
/*  Меню закупки (ПК)                                                  */
/* ================================================================== */

function renderBuyMenu() {
  const list = $('buy-list');
  if (!list) return;
  const available = matchBuyAvailable();
  const moneyEl = $('buy-money');
  if (moneyEl) moneyEl.textContent = String(match.money);
  const sub = $('buy-sub');
  if (sub) {
    sub.textContent = match.active
      ? `Раунд ${match.round} · ${matchTimerText()}${available ? '' : ' · закупка недоступна вне зоны спавна'}`
      : 'Матч не начат';
  }

  let html = '';
  let group = '';
  for (const item of BUY_ITEMS) {
    if (item.group !== group) {
      group = item.group;
      html += `<div class="buy-group">${group}</div>`;
    }
    const isOwned = owned.has(item.id);
    const inHands = state.active === item.id;
    let disabled = !available;
    let note = '';
    if (item.id === 'armor') {
      if (player.armor >= 100) { disabled = true; note = 'куплено'; }
      else note = `${Math.round(player.armor)} → 100`;
    } else if (item.id === 'ammo') {
      if (activeWeapon().def.melee) { disabled = true; note = 'недоступно'; }
      else note = activeWeapon().def.name;
    } else if (isOwned) {
      if (inHands) { disabled = true; note = 'в руках'; }
      else note = 'надеть';
    } else if (match.money < item.price) {
      disabled = true; note = 'нет денег';
    }
    if (!available) note = 'не сейчас';
    html += `<button class="buy-item${inHands ? ' active' : ''}${disabled ? ' disabled' : ''}" data-buy="${item.id}"${disabled ? ' disabled' : ''}>` +
      `<span class="bi-name">${item.name}</span>` +
      `<span class="bi-sub">${item.sub}</span>` +
      `<span class="bi-price">${item.price ? '$' + item.price : 'БЕСПЛАТНО'}</span>` +
      `<span class="bi-note">${note}</span>` +
      `</button>`;
  }
  list.innerHTML = html;
}

function openBuyMenu() {
  if (!match.active) { notify('Сначала начните матч'); return; }
  if (!matchBuyAvailable()) {
    notify('Закупка доступна в зоне спавна во время фризтайма', 2600);
    return;
  }
  renderBuyMenu();
  $('pause').classList.add('hidden');
  $('buymenu').classList.remove('hidden');
  if (!state.inVR) {
    state.paused = true;
    shotHeld = false;
    ignoreUnlock = true;
    if (document.pointerLockElement) document.exitPointerLock();
  }
  audio.click();
}

function closeBuyMenu(resume = true) {
  const el = $('buymenu');
  if (el) el.classList.add('hidden');
  if (resume && state.started && !state.inVR) {
    state.paused = false;
    ignoreUnlock = false;
    requestLock();
  }
}

/* ================================================================== */
/*  Pointer lock                                                       */
/* ================================================================== */

let ignoreUnlock = false;

function requestLock() {
  if (state.inVR) return;
  ignoreUnlock = false;
  try {
    const p = renderer.domElement.requestPointerLock();
    if (p && p.catch) p.catch(() => { /* браузер может отклонить */ });
  } catch (e) { /* ignore */ }
}

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === renderer.domElement;
  document.body.classList.toggle('locked', locked);
  if (locked) {
    ignoreUnlock = false;
    state.paused = false;
    $('pause').classList.add('hidden');
  } else if (state.started && !state.inVR && !ignoreUnlock && !menu3d.visible) {
    if ($('devpanel').classList.contains('hidden')) pauseGame();
  }
});

document.addEventListener('pointerlockerror', () => {
  if (state.started && !state.inVR) notify('Кликните по экрану, чтобы захватить мышь', 2200);
});

/* ================================================================== */
/*  Интерфейс: меню, настройки, dev-панель                             */
/* ================================================================== */

$('btn-play').addEventListener('click', startFlat);
$('btn-vr').addEventListener('click', enterVR);
$('btn-dev').addEventListener('click', () => openDevPanel());
$('btn-settings').addEventListener('click', () => {
  audio.ensure();
  $('panel-settings').classList.toggle('active');
});

$('opt-sens').value = state.sens;
$('val-sens').textContent = state.sens.toFixed(2);
$('opt-sens').addEventListener('input', (e) => {
  state.sens = parseFloat(e.target.value);
  $('val-sens').textContent = state.sens.toFixed(2);
  saveSettings();
});

$('opt-vol').value = state.volume;
$('val-vol').textContent = Math.round(state.volume * 100) + '%';
$('opt-vol').addEventListener('input', (e) => {
  state.volume = parseFloat(e.target.value);
  applyVolume();
});

$('opt-snap').checked = state.snapTurn;
$('opt-snap').addEventListener('change', (e) => {
  state.snapTurn = e.target.checked;
  menu3d.snap = state.snapTurn;
  saveSettings();
});

$('opt-shadows').checked = state.shadows;
$('opt-shadows').addEventListener('change', (e) => {
  state.shadows = e.target.checked;
  renderer.shadowMap.enabled = state.shadows;
  world.sun.castShadow = state.shadows;
  if (!state.shadows) renderer.shadowMap.needsUpdate = true;
  saveSettings();
  notify('Тени: ' + (state.shadows ? 'вкл' : 'выкл'), 1200);
});

/* --- пароль в dev-панели --- */
$('dev-submit2').addEventListener('click', () => {
  const input = $('dev-pass2');
  if (!tryUnlock(input.value)) {
    input.value = '';
    input.focus();
  } else {
    input.value = '';
  }
});
$('dev-pass2').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    $('dev-submit2').click();
  }
});
$('dev-pass2').addEventListener('input', () => {
  $('dev-error2').textContent = '';
});

document.querySelectorAll('[data-dev]').forEach((b) => {
  b.addEventListener('click', () => setDev(b.dataset.dev, !state.dev[b.dataset.dev]));
});

document.querySelectorAll('[data-tp]').forEach((b) => {
  b.addEventListener('click', () => teleport(b.dataset.tp));
});

$('dev-spawn').addEventListener('click', spawnBotRandom);
$('dev-nuke').addEventListener('click', nukeBots);
$('dev-heal').addEventListener('click', healPlayer);
$('dev-ammo').addEventListener('click', () => {
  arsenal.ak47.refill();
  arsenal.p2000.refill();
  notify('Патроны выданы');
  syncHUD(true);
});
$('dev-close').addEventListener('click', closeDevPanel);

$('pause-resume').addEventListener('click', resumeGame);
$('pause-dev').addEventListener('click', () => {
  $('pause').classList.add('hidden');
  openDevPanel();
});
$('pause-exit').addEventListener('click', exitToMenu);

/* --- закупка на ПК --- */
$('buy-close').addEventListener('click', () => closeBuyMenu(true));
$('buy-list').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-buy]');
  if (!btn || btn.disabled) return;
  buyItem(btn.dataset.buy);
  renderBuyMenu();
});

/* ================================================================== */
/*  Клавиатура и мышь                                                  */
/* ================================================================== */

function isTypingTarget(t) {
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

window.addEventListener('keydown', (e) => {
  if (isTypingTarget(e.target)) return;

  keys[e.code] = true;

  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) jumpQueued = true;
  }
  if (e.repeat) return;

  if (e.code === 'KeyR') reloadWeapon();
  if (e.code === 'KeyB') {
    if (!state.started || state.inVR) return;
    if ($('buymenu').classList.contains('hidden')) openBuyMenu();
    else closeBuyMenu(true);
  }
  if (e.code === 'Digit1') equipSlot(1);
  if (e.code === 'Digit2') equipSlot(2);
  if (e.code === 'Digit3') switchWeapon('knife');
  if (e.code === 'KeyF') {
    if ($('devpanel').classList.contains('hidden')) openDevPanel();
    else closeDevPanel();
  }
  if (e.code === 'Escape') {
    if (!$('buymenu').classList.contains('hidden')) closeBuyMenu(true);
    else if (!$('devpanel').classList.contains('hidden')) closeDevPanel();
  }

  if (state.devUnlocked) {
    if (e.code === 'KeyV') setDev('noclip', !state.dev.noclip);
    if (e.code === 'KeyG') setDev('god', !state.dev.god);
    if (e.code === 'KeyI') setDev('infammo', !state.dev.infammo);
    if (e.code === 'KeyO') setDev('slowmo', !state.dev.slowmo);
    if (e.code === 'KeyH') setDev('hitbox', !state.dev.hitbox);
    if (e.code === 'KeyP') setDev('showfps', !state.dev.showfps);
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

renderer.domElement.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  if (!state.started || state.inVR) return;
  if (document.pointerLockElement !== renderer.domElement) {
    if (!state.paused && $('devpanel').classList.contains('hidden')) requestLock();
    return;
  }
  if (state.paused || menu3d.visible || !player.alive) return;
  audio.ensure();
  shotHeld = true;
  if (!activeWeapon().def.auto) tryShoot();
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) shotHeld = false;
});

document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== renderer.domElement || state.inVR) return;
  player.yaw -= e.movementX * 0.0022 * state.sens;
  player.pitch = clamp(player.pitch - e.movementY * 0.0022 * state.sens, -1.45, 1.45);
});

renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

/* ================================================================== */
/*  Поддержка VR                                                       */
/* ================================================================== */

const vrBtn = $('btn-vr');
const xrStatus = $('xr-status');

if (navigator.xr && navigator.xr.isSessionSupported) {
  navigator.xr.isSessionSupported('immersive-vr').then((ok) => {
    if (ok) {
      xrStatus.textContent = 'VR ГОТОВ · PICO 4';
      xrStatus.style.color = '#65e08a';
      vrBtn.disabled = false;
    } else {
      xrStatus.textContent = 'VR НЕ НАЙДЕН';
      xrStatus.style.color = '#ff9e2c';
      vrBtn.disabled = true;
    }
  }).catch(() => {
    xrStatus.textContent = 'VR НЕДОСТУПЕН';
    vrBtn.disabled = true;
  });
} else {
  xrStatus.textContent = 'БЕЗ WEBXR · ПК-РЕЖИМ';
  xrStatus.style.color = '#9b948a';
  vrBtn.disabled = true;
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ================================================================== */
/*  Главный цикл                                                       */
/* ================================================================== */

const _headPos = new THREE.Vector3();
const _headQuat = new THREE.Quaternion();
let lastT = performance.now();
let fpsFrames = 0;
let fpsAcc = 0;

function frame() {
  const now = performance.now();
  const dt = Math.min(0.05, Math.max(0.0001, (now - lastT) / 1000));
  lastT = now;

  world.update(dt, now * 0.001);
  fx.update(dt);

  if (!state.started && !state.inVR) {
    // живой фон под стартовым меню
    player.yaw = world.playerSpawn.yaw + Math.sin(now * 0.00017) * 0.42;
    player.pitch = damp(player.pitch, 0.02, 2, dt);
  }

  const sim = state.started && !state.paused && !menu3d.visible;

  if (sim) {
    updateGame(dt);
  } else {
    weaponKick = damp(weaponKick, 0, 9, dt);
    updateRig(dt);
  }

  // положение VR-меню и лазер
  if (menu3d.visible && state.inVR) {
    camera.getWorldPosition(_headPos);
    camera.getWorldQuaternion(_headQuat);
    menu3d.update(_headPos, _headQuat);
  }
  updateXRInput();

  if (state.inVR) {
    const ws = activeWeapon();
    const melee = !!ws.def.melee;
    wrist.update(dt, {
      name: ws.def.name, ammo: melee ? '∞' : ws.ammo, reserve: melee ? '' : ws.reserve,
      melee, hp: player.hp, armor: player.armor,
      reloading: ws.reloading || ws.manualReload,
      hint: reloadHint(ws),
      kills: state.kills, deaths: state.deaths,
      round: match.round, scoreT: match.scoreT, scoreCT: match.scoreCT,
      money: match.money, timer: matchTimerText(),
      buyHint: match.active && match.phase === 'freeze'
        ? (matchBuyAvailable() ? `ЗАКУПКА: B · $${match.money}` : 'ИДИТЕ НА СПАВН ДЛЯ ЗАКУПА')
        : '',
      matchActive: match.active,
    });
  }

  syncHUD();
  renderer.render(scene, camera);

  fpsFrames++;
  fpsAcc += dt;
  if (fpsAcc >= 0.5) {
    const fps = fpsFrames / fpsAcc;
    fpsFrames = 0;
    fpsAcc = 0;
    if (state.dev.showfps) {
      const info = renderer.info.render;
      hud.setFps(
        `FPS ${fps.toFixed(0)}\nDRAW ${info.calls}\nTRI ${(info.triangles / 1000).toFixed(1)}k` +
        (state.inVR ? '\nXR' : '')
      );
    }
  }
}

/* ================================================================== */
/*  Инициализация                                                      */
/* ================================================================== */

applyVolume();
updateDevPanelView();
syncDevUI();
resetPlayer();
hud.hide();
setWeaponHost(false);

// стартовая позиция камеры в меню
rig.position.set(player.pos.x, player.pos.y, player.pos.z);
rig.rotation.y = player.yaw;

renderer.setAnimationLoop(frame);

/* ================================================================== */
/*  Отладочный API                                                     */
/* ================================================================== */

window.__game = {
  state,
  player,
  bots,
  world,
  arsenal,
  owned,
  menu3d,
  camera,
  renderer,
  scene,
  hud,
  match,
  buyItems: BUY_ITEMS,
  buy: buyItem,
  buyAvailable: matchBuyAvailable,
  startMatch,
  endRound,
  updateMatch,
  openBuy: openBuyMenu,
  closeBuy: closeBuyMenu,
  setMoney: (n) => { match.money = clamp(n, 0, 16000); syncHUD(true); },
  xr: {
    pairs: xrPairs,
    bind: (i, src) => bindController(xrPairs[i], src),
    remapHands,
    input: () => ({ left: srcL, right: srcR }),
    pads: () => ({ left: leftGamepad(), right: rightGamepad() }),
    rayParent: () => controllerRay.parent,
    wristParent: () => wrist.mesh.parent,
    weaponParent: () => weaponRig.parent,
  },
  aim: () => {
    const o = new THREE.Vector3();
    const d = new THREE.Vector3();
    camera.getWorldPosition(o);
    camera.getWorldDirection(d);
    const wall = world.raycastWalls(o.x, o.y, o.z, d.x, d.y, d.z, 130);
    return {
      origin: o.toArray(),
      dir: d.toArray(),
      wall: wall ? { t: wall.t, point: wall.point.toArray() } : null,
      hits: bots.map((b) => ({ name: b.name, hit: b.hitTest(o.x, o.y, o.z, d.x, d.y, d.z) })),
    };
  },
  unlockDev: (pw = DEV_PASSWORD) => tryUnlock(pw),
  setDev: (key, value) => setDev(key, value === undefined ? !state.dev[key] : value),
  teleport,
  spawnBot: spawnBotRandom,
  nuke: nukeBots,
  heal: healPlayer,
  damage: damagePlayer,
  shoot: tryShoot,
  respawn: respawnPlayer,
  reload: {
    start: reloadWeaponStart,
    grab: grabBeltMag,
    insert: insertMagazine,
    rack: rackWeapon,
    cancel: () => cancelManualReload(activeWeapon()),
    stage: () => activeWeapon().reloadStage,
    hint: () => reloadHint(activeWeapon()),
    mags: () => magBodies.length,
    bodies: magBodies,
    belt: beltModels,
    hand: handModels,
    nearBelt: isLeftHandNearBelt,
    tickInput: () => updateXRInput(),
    dropAt: (x, y, z, id = 'ak47') =>
      spawnDroppedMag(id, new THREE.Vector3(x, y, z), new THREE.Quaternion()),
    step: (dt = 0.016, n = 1) => {
      for (let i = 0; i < n; i++) { updateManualReload(dt); updateMagPhysics(dt); }
    },
    resetVisuals: updateReloadVisuals,
  },
  start: startFlat,
  stop: exitToMenu,
  get running() { return state.started && !state.paused && !menu3d.visible; },
};

