/*
 * CS2 VR — боты: модель, здоровье, патрулирование, бой, смерть и респавн.
 */
import * as THREE from './vendor/three.module.js';
import { clamp, dampAngle, rand, randInt } from './utils.js';
import { makeRadialSprite } from './utils.js';

const BODY_Y = 1.18;
const HEAD_Y = 1.63;

export class Bot {
  constructor(scene, world, spawn, index, team = 'ct') {
    this.scene = scene;
    this.world = world;
    this.index = index;
    this.team = team;
    this.name = (team === 'ct' ? 'CT-' : 'T-') + (index + 1);
    this.spawn = spawn;
    this.pos = new THREE.Vector3(spawn.x, 0, spawn.z);
    this.yaw = spawn.yaw || 0;
    this.hp = 100;
    this.maxHp = 100;
    this.alive = true;
    this.deadT = 0;
    this.respawnT = 0;
    this.respawnEnabled = true;
    this.fireTimer = rand(1.0, 2.2);
    this.strafeT = rand(0.5, 2);
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.waypoint = null;
    this.patrolPause = 0;
    this.flashT = 0;
    this.deathSide = Math.random() < 0.5 ? -1 : 1;
    this.speed = rand(2.0, 2.9);
    this.stepT = rand(0, 1);
    this.group = new THREE.Group();
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
    this.materials = [];
    this.buildModel();
    scene.add(this.group);
  }

  buildModel() {
    const teamColor = this.team === 'ct' ? 0x3f5f8f : 0x8a6a3a;
    const base = new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.85, metalness: 0.05 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.95 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xc79a72, roughness: 0.8 });
    const vest = new THREE.MeshStandardMaterial({ color: this.team === 'ct' ? 0x26384f : 0x5b4628, roughness: 0.9 });
    const black = new THREE.MeshStandardMaterial({ color: 0x161719, roughness: 0.7, metalness: 0.2 });
    this.materials.push(base, pants, skin, vest, black);

    const add = (geo, m, x, y, z) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };

    // ноги
    this.legL = add(new THREE.BoxGeometry(0.17, 0.82, 0.21), pants, -0.12, 0.41, 0);
    this.legR = add(new THREE.BoxGeometry(0.17, 0.82, 0.21), pants, 0.12, 0.41, 0);
    // корпус
    add(new THREE.BoxGeometry(0.5, 0.62, 0.28), base, 0, 1.06, 0);
    add(new THREE.BoxGeometry(0.46, 0.40, 0.32), vest, 0, 1.12, 0.0);
    // голова
    this.head = add(new THREE.SphereGeometry(0.155, 14, 12), skin, 0, HEAD_Y, 0);
    const helmet = add(new THREE.SphereGeometry(0.17, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), black, 0, HEAD_Y + 0.02, 0);
    helmet.scale.y = 0.9;
    // руки
    this.armL = add(new THREE.BoxGeometry(0.13, 0.5, 0.14), base, -0.31, 1.16, 0.02);
    this.armR = add(new THREE.BoxGeometry(0.13, 0.5, 0.14), base, 0.31, 1.16, 0.02);
    this.armL.rotation.x = -0.9;
    this.armR.rotation.x = -1.05;
    // оружие
    const gun = new THREE.Group();
    gun.add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.55), black));
    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0.02, -0.32);
    gun.add(muzzle);
    gun.position.set(0.16, 1.18, -0.24);
    gun.rotation.x = -0.06;
    this.group.add(gun);
    this.gun = gun;
    this.muzzle = muzzle;

    // вспышка бота
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeRadialSprite('rgba(255,238,190,1)', 'rgba(255,140,30,0)'),
      transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.flash.scale.set(0.4, 0.4, 1);
    muzzle.add(this.flash);

    // маркер команды над головой
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeRadialSprite(this.team === 'ct' ? 'rgba(90,150,255,.9)' : 'rgba(240,170,80,.9)', 'rgba(0,0,0,0)'),
      transparent: true, opacity: 0.55, depthWrite: false,
    }));
    this.tag.scale.set(0.13, 0.13, 1);
    this.tag.position.set(0, 2.02, 0);
    this.group.add(this.tag);
  }

  headPos(out = new THREE.Vector3()) {
    return out.set(this.pos.x, this.pos.y + HEAD_Y, this.pos.z);
  }

  chestPos(out = new THREE.Vector3()) {
    return out.set(this.pos.x, this.pos.y + BODY_Y, this.pos.z);
  }

  muzzleWorld(out = new THREE.Vector3()) {
    return this.muzzle.getWorldPosition(out);
  }

  /** Луч против бота: возвращает {t, head} или null. */
  hitTest(ox, oy, oz, dx, dy, dz) {
    if (!this.alive) return null;
    let best = Infinity, head = false;
    const hx = this.pos.x, hz = this.pos.z;
    // голова
    let t = this.world.rayBotSphere(ox, oy, oz, dx, dy, dz, hx, this.pos.y + HEAD_Y, hz, 0.175);
    if (t < best) { best = t; head = true; }
    // грудь
    t = this.world.rayBotSphere(ox, oy, oz, dx, dy, dz, hx, this.pos.y + 1.18, hz, 0.34);
    if (t < best) { best = t; head = false; }
    // живот
    t = this.world.rayBotSphere(ox, oy, oz, dx, dy, dz, hx, this.pos.y + 0.82, hz, 0.3);
    if (t < best) { best = t; head = false; }
    return best < Infinity ? { t: best, head } : null;
  }

  damage(amount, head) {
    if (!this.alive) return false;
    this.hp -= amount;
    this.flashT = 0.12;
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.deadT = 0;
      this.respawnT = rand(4.5, 7.5);
      return true;
    }
    return false;
  }

  respawn(playerPos, spawnOverride = null) {
    const spots = this.world.botSpawns.filter((s) => Math.hypot(s.x - playerPos.x, s.z - playerPos.z) > 18);
    const s = spawnOverride || (spots.length ? spots[randInt(0, spots.length - 1)] : this.world.botSpawns[0]);
    this.spawn = s;
    this.pos.set(s.x, 0, s.z);
    this.yaw = s.yaw || 0;
    this.hp = this.maxHp;
    this.alive = true;
    this.deadT = 0;
    this.fireTimer = rand(0.8, 1.8);
    this.waypoint = null;
    this.patrolPause = 0;
    this.group.visible = true;
    this.group.position.copy(this.pos);
    this.group.rotation.set(0, this.yaw, 0);
    this.group.scale.set(1, 1, 1);
    this.tag.visible = true;
  }

  update(dt, ctx) {
    const player = ctx.player;
    if (!this.alive) {
      this.deadT += dt;
      const k = clamp(this.deadT / 0.45, 0, 1);
      this.group.rotation.z = this.deathSide * k * 1.45;
      this.group.position.y = -k * 0.12;
      this.flash.visible = false;
      if (this.deadT > 1.6) this.group.visible = false;
      if (this.respawnEnabled && this.deadT > this.respawnT) this.respawn(player.pos);
      return;
    }

    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
    this.group.position.y = 0;

    // фризтайм и конец раунда: боты стоят на местах
    if (ctx.frozen) {
      this.flash.visible = false;
      return;
    }

    // вспышка урона
    this.flashT = Math.max(-1, this.flashT - dt);
    const e = Math.max(0, this.flashT / 0.12) * 0.6;
    for (const m of this.materials) {
      if (m.emissive) m.emissive.setRGB(e, e * 0.12, e * 0.12);
    }

    // вспышка выстрела
    if (this.flash.material.opacity > 0) {
      this.flash.material.opacity = Math.max(0, this.flash.material.opacity - dt * 14);
    }

    const dx = player.pos.x - this.pos.x;
    const dz = player.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const eyeY = this.pos.y + 1.58;
    const canSee = player.alive && ctx.playerAlive &&
      this.world.hasLineOfSight(this.pos.x, eyeY, this.pos.z, player.pos.x, player.pos.y + 1.55, player.pos.z);

    if (dist < 42 && canSee) {
      // ---- бой ----
      this.fireTimer -= dt;
      this.strafeT -= dt;
      if (this.strafeT <= 0) {
        this.strafeT = rand(0.6, 1.6);
        this.strafeDir *= -1;
      }
      const targetYaw = Math.atan2(-dx, -dz);
      this.yaw = dampAngle(this.yaw, targetYaw, 7, dt);

      // стрейф и подход
      let mx = 0, mz = 0;
      if (dist > 16) { mx += (dx / dist) * this.speed; mz += (dz / dist) * this.speed; }
      else {
        mx += (-dz / dist) * this.strafeDir * this.speed * 0.55;
        mz += (dx / dist) * this.strafeDir * this.speed * 0.55;
      }
      this.move(mx * dt, mz * dt, dt);

      if (this.fireTimer <= 0 && dist < 40) {
        this.fireTimer = rand(0.65, 1.35) + (dist > 25 ? 0.25 : 0);
        this.fire(player, dist, ctx);
      }
    } else {
      // ---- патруль ----
      if (!this.waypoint || this.patrolPause > 0) {
        if (this.patrolPause > 0) {
          this.patrolPause -= dt;
        } else {
          const wp = this.world.waypoints;
          this.waypoint = wp[randInt(0, wp.length - 1)];
        }
      }
      if (this.waypoint) {
        const wx = this.waypoint.x - this.pos.x;
        const wz = this.waypoint.z - this.pos.z;
        const wd = Math.hypot(wx, wz);
        if (wd < 1.2) {
          this.waypoint = null;
          this.patrolPause = rand(0.3, 1.6);
        } else {
          this.yaw = dampAngle(this.yaw, Math.atan2(-wx, -wz), 5, dt);
          this.move((wx / wd) * this.speed * 0.72 * dt, (wz / wd) * this.speed * 0.72 * dt, dt);
        }
      }
    }

    // шаги и анимация ног
    const moving = Math.hypot(this.pos.x - this.group.position.x, this.pos.z - this.group.position.z);
    this.group.position.copy(this.pos);
    this.stepT += dt * (dist < 42 && canSee ? 8 : 6);
    if (this.legL) {
      this.legL.rotation.x = Math.sin(this.stepT) * 0.5;
      this.legR.rotation.x = -Math.sin(this.stepT) * 0.5;
      this.armL.rotation.x = -0.9 + Math.sin(this.stepT) * 0.08;
      this.armR.rotation.x = -1.05;
    }
  }

  move(dx, dz, dt) {
    const feetY = this.pos.y;
    this.world.moveEntity(this.pos, dx, dz, 0.33, 1.7, feetY, 0.35);
    const support = this.world.supportHeight(this.pos.x, this.pos.z, 0.33, feetY, 0.35);
    this.pos.y = support;
  }

  fire(player, dist, ctx) {
    const origin = this.muzzleWorld(new THREE.Vector3());
    const target = new THREE.Vector3(
      player.pos.x + rand(-0.15, 0.15),
      player.pos.y + 1.25 + rand(-0.25, 0.35),
      player.pos.z + rand(-0.15, 0.15)
    );
    // промах/попадание
    const chance = clamp(0.62 - dist * 0.012, 0.14, 0.62);
    const hit = Math.random() < chance;
    if (!hit) {
      target.x += rand(-1.6, 1.6);
      target.y += rand(-0.8, 0.8);
      target.z += rand(-1.6, 1.6);
    }
    this.flash.material.opacity = 0.95;
    this.flash.material.rotation = Math.random() * 6.28;
    ctx.onBotShoot(this, origin, target, hit, dist);
  }
}
