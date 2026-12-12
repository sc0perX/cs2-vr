/*
 * CS2 VR — эффекты: трассеры, вспышки, попадания, декали, кровь, пыль.
 */
import * as THREE from './vendor/three.module.js';
import { makeRadialSprite, rand, clamp } from './utils.js';

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const Z = new THREE.Vector3(0, 0, 1);

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.tracers = [];
    this.puffs = [];
    this.bloodPuffs = [];
    this.decals = [];
    this.time = 0;

    // ---- Трассеры ----
    for (let i = 0; i < 28; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0xffcf7a, transparent: true, opacity: 0, depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.visible = false;
      scene.add(line);
      this.tracers.push({ line, life: 0, max: 0.09 });
    }

    // ---- Пыль от попаданий ----
    const puffTex = makeRadialSprite('rgba(228,210,170,.95)', 'rgba(228,210,170,0)');
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.SpriteMaterial({
        map: puffTex, transparent: true, opacity: 0, depthWrite: false,
        color: 0xd8c39a,
      });
      const s = new THREE.Sprite(mat);
      s.visible = false;
      s.scale.set(0.5, 0.5, 1);
      scene.add(s);
      this.puffs.push({ sprite: s, life: 0, max: 0.5, vy: 0, size: 0.5 });
    }

    // ---- Кровь ----
    const bloodTex = makeRadialSprite('rgba(150,16,16,.95)', 'rgba(120,8,8,0)');
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.SpriteMaterial({
        map: bloodTex, transparent: true, opacity: 0, depthWrite: false,
      });
      const s = new THREE.Sprite(mat);
      s.visible = false;
      scene.add(s);
      this.bloodPuffs.push({ sprite: s, life: 0, max: 0.4, size: 0.4 });
    }

    // ---- Декали ----
    const holeTex = makeRadialSprite('rgba(24,18,12,.95)', 'rgba(24,18,12,0)');
    const geo = new THREE.PlaneGeometry(0.17, 0.17);
    for (let i = 0; i < 70; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: holeTex, transparent: true, opacity: 0, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      scene.add(m);
      this.decals.push({ mesh: m, life: 0, max: 25 });
    }
    this.decalIndex = 0;

    // ---- Вспышка ----
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeRadialSprite('rgba(255,244,205,1)', 'rgba(255,150,30,0)'),
      transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.flash.scale.set(0.55, 0.55, 1);
    this.flash.visible = false;
    scene.add(this.flash);
    this.flashTime = 0;

    this.flashLight = new THREE.PointLight(0xffbe6a, 0, 9, 2);
    scene.add(this.flashLight);
    this.lightTime = 0;
  }

  tracer(from, to, color = 0xffd28a) {
    let slot = this.tracers.find((t) => t.life <= 0);
    if (!slot) slot = this.tracers[0];
    const pos = slot.line.geometry.attributes.position;
    pos.setXYZ(0, from.x, from.y, from.z);
    pos.setXYZ(1, to.x, to.y, to.z);
    pos.needsUpdate = true;
    slot.line.material.color.setHex(color);
    slot.line.material.opacity = 0.85;
    slot.line.visible = true;
    slot.life = slot.max;
  }

  impact(point, normal, kind = 'wall') {
    // пыль
    let p = this.puffs.find((x) => x.life <= 0);
    if (!p) p = this.puffs[0];
    p.sprite.position.copy(point).addScaledVector(normal, 0.08);
    p.sprite.material.opacity = 0.75;
    p.sprite.material.color.setHex(kind === 'metal' ? 0xffe2a8 : 0xd8c39a);
    p.size = rand(0.35, 0.6);
    p.sprite.scale.set(p.size, p.size, 1);
    p.sprite.visible = true;
    p.life = p.max;
    p.vy = rand(0.2, 0.6);

    // декаль
    const d = this.decals[this.decalIndex++ % this.decals.length];
    d.mesh.position.copy(point).addScaledVector(normal, 0.015);
    _q.setFromUnitVectors(Z, normal);
    d.mesh.quaternion.copy(_q);
    d.mesh.rotateZ(Math.random() * Math.PI);
    d.mesh.material.opacity = 0.9;
    d.mesh.scale.setScalar(rand(0.75, 1.25));
    d.mesh.visible = true;
    d.life = d.max;

    // искры для металла
    if (kind === 'metal') {
      const s = this.puffs.find((x) => x.life <= 0);
      if (s) {
        s.sprite.position.copy(point);
        s.sprite.material.opacity = 0.9;
        s.sprite.material.color.setHex(0xfff0b0);
        s.size = 0.2;
        s.sprite.scale.set(0.2, 0.2, 1);
        s.sprite.visible = true;
        s.life = 0.15;
      }
    }
  }

  blood(point, dir) {
    let b = this.bloodPuffs.find((x) => x.life <= 0);
    if (!b) b = this.bloodPuffs[0];
    b.sprite.position.copy(point);
    b.sprite.material.opacity = 0.85;
    b.size = rand(0.3, 0.5);
    b.sprite.scale.set(b.size, b.size, 1);
    b.sprite.visible = true;
    b.life = b.max;
    if (dir) b.sprite.position.addScaledVector(dir, 0.12);
  }

  muzzleFlash(muzzleWorld) {
    this.flash.position.copy(muzzleWorld);
    this.flash.material.rotation = Math.random() * Math.PI * 2;
    const s = rand(0.35, 0.6);
    this.flash.scale.set(s, s, 1);
    this.flash.visible = true;
    this.flash.material.opacity = 0.95;
    this.flashTime = 0.055;

    this.flashLight.position.copy(muzzleWorld);
    this.flashLight.intensity = 7;
    this.lightTime = 0.06;
  }

  update(dt) {
    this.time += dt;

    for (const t of this.tracers) {
      if (t.life <= 0) continue;
      t.life -= dt;
      t.line.material.opacity = Math.max(0, (t.life / t.max) * 0.9);
      if (t.life <= 0) t.line.visible = false;
    }

    for (const p of this.puffs) {
      if (p.life <= 0) continue;
      p.life -= dt;
      const k = clamp(p.life / p.max, 0, 1);
      p.sprite.material.opacity = k * 0.75;
      p.sprite.position.y += p.vy * dt;
      p.sprite.scale.setScalar(p.size * (1.6 - k * 0.6));
      if (p.life <= 0) p.sprite.visible = false;
    }

    for (const b of this.bloodPuffs) {
      if (b.life <= 0) continue;
      b.life -= dt;
      const k = clamp(b.life / b.max, 0, 1);
      b.sprite.material.opacity = k;
      b.sprite.scale.setScalar(b.size * (1.5 - k * 0.5));
      if (b.life <= 0) b.sprite.visible = false;
    }

    for (const d of this.decals) {
      if (d.life <= 0) continue;
      d.life -= dt;
      if (d.life < 3) d.mesh.material.opacity = clamp(d.life / 3, 0, 1) * 0.9;
      if (d.life <= 0) d.mesh.visible = false;
    }

    if (this.flashTime > 0) {
      this.flashTime -= dt;
      this.flash.material.opacity = Math.max(0, this.flashTime / 0.055);
      if (this.flashTime <= 0) this.flash.visible = false;
    }
    if (this.lightTime > 0) {
      this.lightTime -= dt;
      this.flashLight.intensity = Math.max(0, (this.lightTime / 0.06) * 7);
    }
  }
}
