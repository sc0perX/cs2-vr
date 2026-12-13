/*
 * CS2 VR — оружие: модели из примитивов, данные, состояние (патроны/перезарядка/разброс).
 */
import * as THREE from './vendor/three.module.js';

export const WEAPON_DEFS = {
  ak47: {
    id: 'ak47',
    name: 'AK-47',
    slot: 1,
    price: 2700,
    auto: true,
    damage: 36,
    headMult: 3.6,
    rpm: 600,
    mag: 30,
    reserve: 90,
    reloadTime: 2.35,
    spread: 0.0085,
    spreadPerShot: 0.0042,
    spreadMax: 0.06,
    recoilPitch: 0.0125,
    recoilYaw: 0.004,
    range: 130,
    sound: 'rifle',
    tracer: 0xffcf7a,
  },
  p2000: {
    id: 'p2000',
    name: 'P2000',
    slot: 2,
    price: 0,
    auto: false,
    damage: 24,
    headMult: 3.4,
    rpm: 380,
    mag: 13,
    reserve: 52,
    reloadTime: 1.85,
    spread: 0.0065,
    spreadPerShot: 0.007,
    spreadMax: 0.05,
    recoilPitch: 0.021,
    recoilYaw: 0.006,
    range: 90,
    sound: 'pistol',
    tracer: 0xffe0a0,
  },
  deagle: {
    id: 'deagle',
    name: 'Desert Eagle',
    slot: 2,
    price: 700,
    auto: false,
    damage: 63,
    headMult: 4.0,
    rpm: 267,
    mag: 7,
    reserve: 35,
    reloadTime: 2.15,
    spread: 0.0055,
    spreadPerShot: 0.016,
    spreadMax: 0.075,
    recoilPitch: 0.034,
    recoilYaw: 0.009,
    range: 110,
    sound: 'pistol',
    tracer: 0xffe0a0,
  },
  mp9: {
    id: 'mp9',
    name: 'MP9',
    slot: 1,
    price: 1250,
    auto: true,
    damage: 26,
    headMult: 4.0,
    rpm: 857,
    mag: 30,
    reserve: 120,
    reloadTime: 2.1,
    spread: 0.012,
    spreadPerShot: 0.0022,
    spreadMax: 0.052,
    recoilPitch: 0.009,
    recoilYaw: 0.005,
    range: 90,
    sound: 'smg',
    tracer: 0xffd08a,
  },
  awp: {
    id: 'awp',
    name: 'AWP',
    slot: 1,
    price: 4750,
    auto: false,
    damage: 115,
    headMult: 1.6,
    rpm: 41,
    mag: 10,
    reserve: 30,
    reloadTime: 3.4,
    spread: 0.0012,
    spreadPerShot: 0.05,
    spreadMax: 0.09,
    recoilPitch: 0.05,
    recoilYaw: 0.012,
    range: 200,
    sound: 'sniper',
    tracer: 0xffffff,
  },
  knife: {
    id: 'knife',
    name: 'НОЖ',
    slot: 3,
    price: 0,
    auto: false,
    melee: true,
    damage: 65,
    headMult: 2,
    rpm: 150,
    mag: 0,
    reserve: 0,
    reloadTime: 0,
    spread: 0,
    spreadPerShot: 0,
    spreadMax: 0,
    recoilPitch: 0.02,
    recoilYaw: 0.004,
    range: 2.6,
    sound: 'knife',
    tracer: 0xffffff,
  },
};

function mat(color, metal = 0.4, rough = 0.55) {
  return new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough });
}

const MAT = {
  steel: mat(0x3f444a, 0.7, 0.42),
  dark: mat(0x2a2d30, 0.45, 0.6),
  wood: mat(0xa06a38, 0.05, 0.85),
  woodDark: mat(0x7d5026, 0.05, 0.9),
  glock: mat(0x4b535b, 0.55, 0.48),
  accent: mat(0x50565c, 0.8, 0.35),
  blade: mat(0xcdd4dc, 0.25, 0.32),
  hand: mat(0x120f0c, 0.0, 1),
  brass: mat(0xb38b3a, 0.85, 0.35),
};

function box(w, h, d, m, x, y, z, rx = 0, ry = 0, rz = 0) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z);
  b.rotation.set(rx, ry, rz);
  return b;
}

function cyl(r1, r2, len, m, x, y, z) {
  const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, 12), m);
  c.rotation.x = Math.PI / 2;
  c.position.set(x, y, z);
  return c;
}

/** Модель оружия. Ствол смотрит в -Z, начало координат — у рукояти. */
export function createWeaponModel(id) {
  const g = new THREE.Group();
  g.name = 'weapon-' + id;
  let muzzleZ = -0.5;

  const magParts = [];
  let slidePart = null;

  if (id === 'ak47') {
    g.add(box(0.062, 0.085, 0.34, MAT.steel, 0, 0.015, -0.04));
    slidePart = box(0.05, 0.045, 0.30, MAT.dark, 0, 0.075, -0.02); // крышка
    g.add(slidePart);
    g.add(cyl(0.012, 0.012, 0.30, MAT.steel, 0, 0.045, -0.34));
    g.add(cyl(0.017, 0.017, 0.05, MAT.dark, 0, 0.045, -0.49)); // дуло
    g.add(box(0.055, 0.055, 0.20, MAT.wood, 0, 0.005, -0.27)); // цевьё
    g.add(box(0.05, 0.05, 0.12, MAT.wood, 0, 0.02, 0.10));
    g.add(box(0.05, 0.085, 0.24, MAT.wood, 0, 0.005, 0.27)); // приклад
    g.add(box(0.045, 0.13, 0.05, MAT.woodDark, 0, -0.075, 0.10, -0.18)); // рукоять
    const magA = box(0.045, 0.17, 0.085, MAT.dark, 0, -0.10, 0.015, -0.32);
    magA.userData.magPart = true;
    magParts.push(magA);
    g.add(magA);
    const magB = box(0.05, 0.15, 0.07, MAT.woodDark, 0, -0.09, 0.07, -0.10);
    magB.userData.magPart = true;
    magParts.push(magB);
    g.add(magB); // вторая часть магазина
    g.add(box(0.012, 0.05, 0.02, MAT.dark, 0, 0.105, -0.42)); // мушка
    g.add(box(0.035, 0.035, 0.02, MAT.dark, 0, 0.10, 0.02)); // целик
    g.add(box(0.055, 0.02, 0.16, MAT.dark, 0, 0.06, 0.18)); // планка
    muzzleZ = -0.53;

    const hand = box(0.075, 0.075, 0.10, MAT.hand, 0, -0.075, 0.10, -0.18);
    hand.name = 'hand';
    g.add(hand);
  } else if (id === 'knife') {
    // клинок
    g.add(box(0.024, 0.06, 0.30, MAT.blade, 0, 0.022, -0.25));
    g.add(box(0.02, 0.05, 0.09, MAT.blade, 0, 0.02, -0.41));
    // гарда
    g.add(box(0.09, 0.02, 0.03, MAT.dark, 0, 0.015, -0.10));
    // рукоять
    g.add(box(0.034, 0.045, 0.15, MAT.woodDark, 0, 0.0, -0.01));
    g.add(box(0.038, 0.012, 0.03, MAT.dark, 0, 0.0, 0.07));
    muzzleZ = -0.46;

    const hand = box(0.055, 0.062, 0.075, MAT.hand, 0, -0.012, 0.035);
    hand.name = 'hand';
    g.add(hand);
  } else if (id === 'p2000') {
    slidePart = box(0.05, 0.062, 0.24, MAT.glock, 0, 0.025, -0.06); // затвор
    g.add(slidePart);
    g.add(box(0.047, 0.05, 0.20, MAT.dark, 0, -0.01, -0.05)); // рамка
    g.add(cyl(0.010, 0.010, 0.10, MAT.steel, 0, 0.025, -0.20));
    g.add(box(0.048, 0.15, 0.07, MAT.glock, 0, -0.085, 0.06, -0.16)); // рукоять
    g.add(box(0.055, 0.012, 0.06, MAT.dark, 0, -0.055, -0.03)); // скоба
    g.add(box(0.008, 0.02, 0.012, MAT.dark, 0, 0.065, -0.17)); // мушка
    g.add(box(0.03, 0.012, 0.012, MAT.dark, 0, 0.062, 0.03)); // целик
    muzzleZ = -0.255;

    const hand = box(0.072, 0.075, 0.09, MAT.hand, 0, -0.08, 0.065, -0.16);
    hand.name = 'hand';
    g.add(hand);
  } else if (id === 'deagle') {
    slidePart = box(0.058, 0.07, 0.28, MAT.steel, 0, 0.03, -0.08);
    g.add(slidePart);
    g.add(box(0.052, 0.055, 0.22, MAT.dark, 0, -0.012, -0.06));
    g.add(cyl(0.013, 0.013, 0.13, MAT.steel, 0, 0.03, -0.25));
    g.add(box(0.05, 0.16, 0.075, MAT.dark, 0, -0.09, 0.06, -0.16)); // рукоять
    g.add(box(0.058, 0.014, 0.06, MAT.dark, 0, -0.06, -0.02)); // скоба
    g.add(box(0.009, 0.022, 0.012, MAT.dark, 0, 0.078, -0.20)); // мушка
    g.add(box(0.034, 0.012, 0.012, MAT.dark, 0, 0.074, 0.03)); // целик
    muzzleZ = -0.31;

    const mag = box(0.042, 0.15, 0.062, MAT.glock, 0, -0.095, 0.062, -0.16);
    mag.userData.magPart = true;
    magParts.push(mag);
    g.add(mag);

    const hand = box(0.075, 0.08, 0.095, MAT.hand, 0, -0.085, 0.065, -0.16);
    hand.name = 'hand';
    g.add(hand);
  } else if (id === 'mp9') {
    g.add(box(0.062, 0.09, 0.34, MAT.dark, 0, 0.012, -0.04));
    slidePart = box(0.05, 0.038, 0.27, MAT.steel, 0, 0.066, -0.03);
    g.add(slidePart);
    g.add(cyl(0.011, 0.011, 0.13, MAT.steel, 0, 0.035, -0.25));
    g.add(box(0.046, 0.145, 0.062, MAT.dark, 0, -0.09, 0.05, -0.18)); // рукоять
    const mag = box(0.036, 0.12, 0.045, MAT.dark, 0, -0.125, 0.005, -0.1);
    mag.userData.magPart = true;
    magParts.push(mag);
    g.add(mag);
    g.add(box(0.03, 0.035, 0.20, MAT.dark, 0, 0.02, 0.20)); // складной приклад
    g.add(box(0.012, 0.05, 0.02, MAT.dark, 0, 0.098, -0.15)); // мушка
    g.add(box(0.032, 0.014, 0.02, MAT.dark, 0, 0.09, 0.06)); // целик
    muzzleZ = -0.33;

    const hand = box(0.074, 0.08, 0.095, MAT.hand, 0, -0.09, 0.055, -0.18);
    hand.name = 'hand';
    g.add(hand);
  } else if (id === 'awp') {
    g.add(box(0.06, 0.085, 0.64, MAT.steel, 0, 0.012, -0.03));
    slidePart = box(0.042, 0.036, 0.30, MAT.dark, 0, 0.075, 0.04); // затворная группа
    g.add(slidePart);
    g.add(cyl(0.013, 0.013, 0.44, MAT.steel, 0, 0.04, -0.46));
    g.add(cyl(0.021, 0.021, 0.07, MAT.dark, 0, 0.04, -0.69)); // дульный тормоз
    g.add(box(0.056, 0.10, 0.30, MAT.woodDark, 0, -0.008, 0.37)); // приклад
    g.add(box(0.046, 0.15, 0.055, MAT.woodDark, 0, -0.09, 0.08, -0.18)); // рукоять
    const mag = box(0.052, 0.125, 0.085, MAT.dark, 0, -0.095, -0.045, -0.2);
    mag.userData.magPart = true;
    magParts.push(mag);
    g.add(mag);
    // оптика
    g.add(cyl(0.046, 0.046, 0.30, MAT.dark, 0, 0.14, -0.02));
    g.add(cyl(0.052, 0.052, 0.035, MAT.steel, 0, 0.14, -0.18));
    g.add(cyl(0.052, 0.052, 0.035, MAT.steel, 0, 0.14, 0.14));
    g.add(box(0.012, 0.07, 0.02, MAT.dark, 0, 0.12, -0.50)); // мушка
    g.add(box(0.04, 0.016, 0.26, MAT.dark, 0, 0.07, 0.16)); // планка
    muzzleZ = -0.73;

    const hand = box(0.078, 0.082, 0.10, MAT.hand, 0, -0.09, 0.08, -0.18);
    hand.name = 'hand';
    g.add(hand);
  }

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, id === 'ak47' ? 0.045 : 0.025, muzzleZ);
  g.add(muzzle);
  g.userData.muzzle = muzzle;
  g.userData.def = WEAPON_DEFS[id];
  g.userData.magParts = magParts;
  g.userData.slide = slidePart;
  g.userData.slideZ = slidePart ? slidePart.position.z : 0;

  // точка, откуда выпадает магазин и куда вставляется новый
  const well = new THREE.Object3D();
  if (id === 'ak47') well.position.set(0, -0.185, 0.04);
  else if (id === 'awp') well.position.set(0, -0.185, -0.04);
  else if (id === 'mp9') well.position.set(0, -0.155, 0.005);
  else if (id === 'deagle') well.position.set(0, -0.165, 0.06);
  else well.position.set(0, -0.165, 0.075);
  g.add(well);
  g.userData.magWell = well;

  g.traverse((o) => {
    if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; }
  });
  return g;
}

/** Отдельная модель магазина для выпадения / руки / пояса. */
export function createMagazineModel(id) {
  const g = new THREE.Group();
  g.name = 'magazine-' + id;
  if (id === 'ak47' || id === 'awp' || id === 'mp9') {
    g.add(box(0.048, 0.17, 0.085, MAT.dark, 0, 0, 0, -0.28));
    g.add(box(0.048, 0.075, 0.085, MAT.dark, 0, -0.108, -0.014, -0.5));
    g.add(box(0.053, 0.018, 0.09, MAT.steel, 0, 0.086, 0));
    g.add(box(0.03, 0.024, 0.028, MAT.brass, 0, 0.104, -0.024));
  } else {
    g.add(box(0.036, 0.148, 0.06, MAT.glock, 0, 0, 0, -0.16));
    g.add(box(0.043, 0.013, 0.067, MAT.dark, 0, -0.08, 0.011));
    g.add(box(0.026, 0.022, 0.026, MAT.brass, 0, 0.084, -0.018));
  }
  g.traverse((o) => {
    if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; }
  });
  return g;
}

export class WeaponState {
  constructor(id) {
    this.id = id;
    this.def = WEAPON_DEFS[id];
    this.ammo = this.def.mag;
    this.reserve = this.def.reserve;
    this.cooldown = 0;
    this.heat = 0;
    this.reloading = false;
    this.reloadT = 0;
    this.reloaded = false;
    this.emptyClicked = false;
    this.manualReload = false;

    // Ручная перезарядка (VR): idle → drop → belt → hand → rack → idle
    this.reloadStage = 'idle';
    this.stageT = 0;
    this.rackDur = 0.42;
    this.slideAnim = 0;

    // последний патрон израсходован — затвор остался сзади
    this.slideLocked = false;
  }

  get mag() { return this.def.mag; }
  get reloadProgress() { return this.reloading ? 1 - this.reloadT / this.def.reloadTime : 0; }

  update(dt) {
    this.reloaded = false;
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    this.heat = Math.max(0, this.heat - dt * 0.055);
    if (this.reloading) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        this.reloading = false;
        const need = this.mag - this.ammo;
        const take = Math.min(need, this.reserve);
        this.ammo += take;
        this.reserve -= take;
        this.reloaded = true;
        this.slideLocked = false;
      }
    }
  }

  canFire() {
    return !this.reloading && !this.manualReload && !this.slideLocked &&
      this.cooldown <= 0 && this.ammo > 0;
  }

  fire() {
    if (!this.canFire()) return false;
    this.ammo--;
    if (this.ammo <= 0) this.slideLocked = true;
    this.cooldown = 60 / this.def.rpm;
    this.heat = Math.min(this.def.spreadMax, this.heat + this.def.spreadPerShot);
    return true;
  }

  startReload() {
    if (this.reloading || this.manualReload || this.ammo >= this.mag || this.reserve <= 0) return false;
    this.reloading = true;
    this.reloadT = this.def.reloadTime;
    return true;
  }

  getSpread() {
    return this.def.spread + this.heat;
  }

  refill() {
    this.reserve = this.def.reserve;
    this.ammo = this.mag;
    this.reloading = false;
    this.reloadT = 0;
    this.cooldown = 0;
    this.manualReload = false;
    this.reloadStage = 'idle';
    this.stageT = 0;
    this.slideAnim = 0;
    this.emptyClicked = false;
    this.slideLocked = false;
  }
}
