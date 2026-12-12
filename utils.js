/*
 * CS2 VR — общие утилиты: математика, процедурные текстуры, пересечения лучей.
 */
import * as THREE from './vendor/three.module.js';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const choice = (arr) => arr[(Math.random() * arr.length) | 0];

export function dampAngle(a, b, lambda, dt) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-lambda * dt));
}

export function canvasTexture(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy || 4;
  if (opts.repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  return tex;
}

/* ---------------------------- Текстуры ---------------------------- */

export function makeSandTexture() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c3a878';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = rand(1, 12);
      ctx.fillStyle = `rgba(${randInt(120, 165)},${randInt(100, 140)},${randInt(65, 100)},${rand(0.03, 0.12).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
    for (let i = 0; i < 2600; i++) {
      const x = Math.random() * w, y = Math.random() * h;
      const l = rand(0.4, 2.2);
      ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,244,214,.20)' : 'rgba(80,62,40,.18)';
      ctx.fillRect(x, y, l, l);
    }
    // трещины
    ctx.strokeStyle = 'rgba(90,72,48,.16)';
    for (let i = 0; i < 26; i++) {
      ctx.beginPath();
      let x = Math.random() * w, y = Math.random() * h;
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s++) { x += rand(-26, 26); y += rand(-26, 26); ctx.lineTo(x, y); }
      ctx.lineWidth = rand(0.5, 1.4);
      ctx.stroke();
    }
  }, { repeat: [22, 22] });
}

export function makeWallTexture() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#cdbb9b';
    ctx.fillRect(0, 0, w, h);
    // горизонтальные слои штукатурки
    for (let y = 0; y < h; y += randInt(24, 46)) {
      ctx.fillStyle = `rgba(${randInt(110, 150)},${randInt(95, 125)},${randInt(70, 95)},${rand(0.03, 0.09).toFixed(3)})`;
      ctx.fillRect(0, y, w, rand(2, 7));
    }
    for (let i = 0; i < 700; i++) {
      const x = Math.random() * w, y = Math.random() * h, r = rand(1, 16);
      ctx.fillStyle = `rgba(${randInt(90, 130)},${randInt(78, 110)},${randInt(55, 85)},${rand(0.02, 0.1).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
    for (let i = 0; i < 1400; i++) {
      const x = Math.random() * w, y = Math.random() * h;
      ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,250,235,.18)' : 'rgba(70,55,38,.14)';
      ctx.fillRect(x, y, rand(0.5, 2), rand(0.5, 2));
    }
    // вертикальные подтёки
    for (let i = 0; i < 14; i++) {
      const x = Math.random() * w;
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(70,58,42,.10)');
      grad.addColorStop(1, 'rgba(70,58,42,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, rand(3, 14), h);
    }
  }, { repeat: [2, 1] });
}

export function makeWoodTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#9b6f42';
    ctx.fillRect(0, 0, w, h);
    const plank = 64;
    for (let y = 0; y < h; y += plank) {
      ctx.fillStyle = `rgba(0,0,0,${rand(0.02, 0.08).toFixed(3)})`;
      ctx.fillRect(0, y, w, plank);
      ctx.strokeStyle = 'rgba(45,28,14,.5)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      for (let i = 0; i < 18; i++) {
        ctx.strokeStyle = `rgba(${randInt(60, 95)},${randInt(42, 66)},${randInt(22, 40)},.25)`;
        ctx.lineWidth = rand(0.5, 1.6);
        ctx.beginPath();
        const yy = y + rand(4, plank - 4);
        ctx.moveTo(0, yy);
        ctx.bezierCurveTo(w * .3, yy + rand(-3, 3), w * .6, yy + rand(-3, 3), w, yy + rand(-2, 2));
        ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(30,20,10,.8)';
    for (let x = 10; x < w; x += 60) for (let y = 22; y < h; y += 64) ctx.fillRect(x, y, 3, 3);
  }, { repeat: [1, 1] });
}

export function makeMetalTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#5c6165';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = `rgba(${randInt(30, 120)},${randInt(30, 120)},${randInt(30, 125)},${rand(0.02, 0.12).toFixed(3)})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, rand(1, 22), rand(1, 3));
    }
    ctx.fillStyle = 'rgba(20,22,24,.5)';
    for (let x = 8; x < w; x += 32) ctx.fillRect(x, 6, 3, 3);
  });
}

export function makeSiteTexture(letter) {
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.strokeStyle = 'rgba(255, 168, 60, .9)';
    ctx.lineWidth = 16;
    ctx.beginPath(); ctx.arc(0, 0, 205, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(255, 168, 60, .14)';
    ctx.beginPath(); ctx.arc(0, 0, 205, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffb347';
    ctx.font = '900 250px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(letter, 0, 10);
    ctx.font = '700 34px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,235,205,.78)';
    ctx.fillText('BOMBSITE', 0, 158);
    ctx.restore();
  });
}

export function makeSpawnTexture(text) {
  return canvasTexture(512, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(240, 225, 195, .16)';
    ctx.fillRect(12, 12, w - 24, h - 24);
    ctx.strokeStyle = 'rgba(240, 225, 195, .4)';
    ctx.lineWidth = 5;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.fillStyle = 'rgba(245, 232, 205, .55)';
    ctx.font = '900 120px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 6);
  });
}

export function makeRadialSprite(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, inner);
    g.addColorStop(0.35, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

export function makeMuzzleTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,240,1)');
    g.addColorStop(0.18, 'rgba(255,220,130,.95)');
    g.addColorStop(0.45, 'rgba(255,150,40,.55)');
    g.addColorStop(1, 'rgba(255,120,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    for (let i = 0; i < 7; i++) {
      ctx.rotate(Math.PI / 3.5);
      ctx.fillStyle = 'rgba(255,225,160,.5)';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(10, -55); ctx.lineTo(-8, -55); ctx.closePath(); ctx.fill();
    }
  });
}

export function makeSkyDome() {
  const geo = new THREE.SphereGeometry(340, 32, 18);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x5b8db8) },
      mid: { value: new THREE.Color(0xb9c6c4) },
      bottom: { value: new THREE.Color(0xe4cfa4) },
    },
    vertexShader: `
      varying vec3 vPos;
      void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: `
      uniform vec3 top; uniform vec3 mid; uniform vec3 bottom;
      varying vec3 vPos;
      void main(){
        float h = clamp(normalize(vPos).y * 0.5 + 0.5, 0.0, 1.0);
        vec3 c = mix(bottom, mid, smoothstep(0.42, 0.62, h));
        c = mix(c, top, smoothstep(0.62, 0.95, h));
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.frustumCulled = false;
  return dome;
}

/* -------------------------- Пересечения --------------------------- */

/** Пересечение луча с AABB. Возвращает t (>=0) или Infinity. */
export function rayAABB(ox, oy, oz, dx, dy, dz, min, max) {
  let tmin = 0, tmax = Infinity;
  if (Math.abs(dx) < 1e-9) { if (ox < min.x || ox > max.x) return Infinity; }
  else {
    let t1 = (min.x - ox) / dx, t2 = (max.x - ox) / dx;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  if (Math.abs(dy) < 1e-9) { if (oy < min.y || oy > max.y) return Infinity; }
  else {
    let t1 = (min.y - oy) / dy, t2 = (max.y - oy) / dy;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  if (Math.abs(dz) < 1e-9) { if (oz < min.z || oz > max.z) return Infinity; }
  else {
    let t1 = (min.z - oz) / dz, t2 = (max.z - oz) / dz;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  return tmin;
}

/** Пересечение луча со сферой. Возвращает ближайший t или Infinity. */
export function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const lx = cx - ox, ly = cy - oy, lz = cz - oz;
  const tca = lx * dx + ly * dy + lz * dz;
  if (tca < 0) return Infinity;
  const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
  const r2 = r * r;
  if (d2 > r2) return Infinity;
  return tca - Math.sqrt(r2 - d2);
}

export function makeBox(w, h, d, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
