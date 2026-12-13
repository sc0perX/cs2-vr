/*
 * CS2 VR — интерфейс: HTML-HUD, наручный HUD в VR и трёхмерное меню с лазерной указкой.
 */
import * as THREE from './vendor/three.module.js';
import { clamp } from './utils.js';

const $ = (id) => document.getElementById(id);

export class HUD {
  constructor() {
    this.root = $('hud');
    this.hp = $('hp');
    this.armor = $('armor');
    this.ammo = $('ammo');
    this.reserve = $('ammo-reserve');
    this.weapon = $('weapon-name');
    this.tScore = $('score-t');
    this.ctScore = $('score-ct');
    this.roundLabel = $('round-label');
    this.roundTimer = $('round-timer');
    this.money = $('money');
    this.enemies = $('enemy-count');
    this.buyHint = $('buy-hint');
    this.feed = $('killfeed');
    this.crosshair = $('crosshair');
    this.hitmarkerEl = $('hitmarker');
    this.toastEl = $('toast');
    this.damageEl = $('damage-flash');
    this.fpsEl = $('fps');
    this.devHint = $('dev-hint');
    this.toastTimer = null;
    this.damageTimer = null;
    this.hmTimer = null;
  }

  show() { this.root.classList.remove('hidden'); }
  hide() { this.root.classList.add('hidden'); }

  setHealth(hp, armor) {
    this.hp.textContent = Math.max(0, Math.round(hp));
    this.hp.classList.toggle('low', hp <= 25);
    this.armor.textContent = Math.max(0, Math.round(armor));
  }

  setAmmo(weaponName, ammo, reserve, reloading) {
    this.weapon.textContent = weaponName;
    if (reloading) {
      this.ammo.textContent = 'ПЕРЕЗАРЯДКА';
      this.ammo.classList.add('reload');
      this.ammo.style.fontSize = '';
      this.reserve.textContent = '';
    } else {
      this.ammo.classList.remove('reload');
      this.ammo.textContent = ammo;
      this.reserve.textContent = reserve === '' ? '' : '/ ' + reserve;
    }
  }

  setMatch(data) {
    if (this.tScore) this.tScore.textContent = data.scoreT ?? 0;
    if (this.ctScore) this.ctScore.textContent = data.scoreCT ?? 0;
    if (this.roundLabel) {
      this.roundLabel.textContent = data.active
        ? (data.phase === 'matchover' ? 'МАТЧ' : 'РАУНД ' + data.round)
        : 'DUST II';
    }
    if (this.roundTimer) this.roundTimer.textContent = data.timer || '';
    if (this.money) this.money.textContent = '$ ' + (data.money ?? 0);
    if (this.enemies) this.enemies.textContent = 'Противников: ' + (data.aliveEnemies ?? 0);
    if (this.buyHint) {
      const hint = data.buyHint || '';
      this.buyHint.textContent = hint;
      this.buyHint.classList.toggle('hidden', !hint);
    }
  }

  addKill(text, head = false) {
    const el = document.createElement('div');
    el.className = 'kf';
    el.innerHTML = `<span class="me">ВЫ</span><span style="opacity:.6">›</span><span class="victim">${text}</span>` +
      (head ? '<span class="hs">В ГОЛОВУ</span>' : '');
    this.feed.appendChild(el);
    while (this.feed.children.length > 5) this.feed.removeChild(this.feed.firstChild);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 500); }, 4200);
  }

  hit(head = false) {
    this.hitmarkerEl.classList.remove('show', 'head');
    void this.hitmarkerEl.offsetWidth;
    this.hitmarkerEl.classList.add('show');
    if (head) this.hitmarkerEl.classList.add('head');
    this.crosshair.classList.add('hit');
    clearTimeout(this.hmTimer);
    this.hmTimer = setTimeout(() => this.crosshair.classList.remove('hit'), 120);
  }

  damage() {
    this.damageEl.classList.add('show');
    clearTimeout(this.damageTimer);
    this.damageTimer = setTimeout(() => this.damageEl.classList.remove('show'), 110);
  }

  toast(text, ms = 2200) {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), ms);
  }

  setFps(text) { this.fpsEl.textContent = text; }
  showFps(on) { this.fpsEl.classList.toggle('hidden', !on); }
  showDevHint(on) { this.devHint.classList.toggle('hidden', !on); }
}

/* ==================================================================== */
/*                       Трёхмерное меню в VR                            */
/* ==================================================================== */

const CW = 1024, CH = 768;

export class VrMenu {
  constructor(scene, state, callbacks) {
    this.scene = scene;
    this.state = state;
    this.cb = callbacks;
    this.visible = false;
    this.screen = 'main';
    this.hover = null;
    this.focus = null;
    this.buttons = [];
    this.password = '';
    this.error = '';
    this.snap = true;
    this.volume = 0.8;

    this.canvas = document.createElement('canvas');
    this.canvas.width = CW; this.canvas.height = CH;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;

    const mat = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.125), mat);
    this.mesh.visible = false;
    this.mesh.renderOrder = 20;
    scene.add(this.mesh);

    this.raycaster = new THREE.Raycaster();

    this.cursor = new THREE.Mesh(
      new THREE.SphereGeometry(0.012, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffb040, depthTest: false })
    );
    this.cursor.renderOrder = 30;
    this.cursor.visible = false;
    scene.add(this.cursor);

    this.rayLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
      new THREE.LineBasicMaterial({ color: 0xffa53c, transparent: true, opacity: 0.5 })
    );
    this.rayLine.visible = false;
    scene.add(this.rayLine);

    this.redraw();
  }

  open(screen = 'main') {
    this.visible = true;
    this.screen = screen;
    this.error = '';
    this.password = '';
    this.hover = null;
    this.focus = null;
    this.mesh.visible = true;
    this.redraw();
  }

  close() {
    this.visible = false;
    this.mesh.visible = false;
    this.cursor.visible = false;
    this.rayLine.visible = false;
    this.hover = null;
    this.focus = null;
  }

  toggle() {
    if (this.visible) this.close(); else this.open('main');
  }

  update(headPos, headQuat) {
    if (!this.visible) return;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(headQuat);
    fwd.y = 0;
    if (fwd.lengthSq() < 0.001) fwd.set(0, 0, -1);
    fwd.normalize();
    this.mesh.position.set(headPos.x, headPos.y - 0.02, headPos.z).addScaledVector(fwd, 1.5);
    this.mesh.position.y = (headPos.y > 0.7 ? headPos.y : 1.55) - 0.03;
    this.mesh.lookAt(headPos.x, this.mesh.position.y, headPos.z);
  }

  /** Лазерная указка: возвращает id кнопки под лучом. */
  point(origin, dir) {
    if (!this.visible) return null;
    this.raycaster.set(origin, dir);
    this.raycaster.far = 4.5;
    const hits = this.raycaster.intersectObject(this.mesh, false);
    if (!hits.length) {
      this.cursor.visible = false;
      const next = this.focus || null;
      if (next !== this.hover) { this.hover = next; this.redraw(); }
      return null;
    }
    const hit = hits[0];
    const x = hit.uv.x * CW;
    const y = (1 - hit.uv.y) * CH;
    this.cursor.position.copy(hit.point).addScaledVector(dir, -0.01);
    this.cursor.visible = true;

    let found = null;
    for (const b of this.buttons) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { found = b.id; break; }
    }
    if (found) this.focus = found;
    if (found !== this.hover) {
      this.hover = found;
      this.redraw();
    }
    return found;
  }

  /** Навигация стиком/крестовиной, если луч не удобен. */
  nav(step) {
    if (!this.visible || !this.buttons.length) return;
    let i = this.buttons.findIndex((b) => b.id === (this.focus || this.hover));
    i = i < 0 ? 0 : (i + step + this.buttons.length) % this.buttons.length;
    this.focus = this.buttons[i].id;
    this.hover = this.focus;
    this.redraw();
  }

  click() {
    const id = this.hover || this.focus;
    if (!this.visible || !id) return false;
    this.action(id);
    return true;
  }

  action(id) {
    switch (id) {
      case 'resume': this.close(); this.cb.resume?.(); break;
      case 'buy': this.open('buy'); break;
      case 'dev': this.open(this.cb.isDevUnlocked?.() ? 'dev' : 'password'); break;
      case 'settings': this.open('settings'); break;
      case 'back': this.open('main'); break;
      case 'exit':
        this.close();
        this.cb.exitVR?.();
        break;
      case 'pw-clear': this.password = ''; this.error = ''; this.redraw(); break;
      case 'pw-ok': {
        const ok = this.cb.submitPassword?.(this.password);
        if (ok) {
          this.password = '';
          this.open('dev');
        } else {
          this.error = 'Неверный пароль';
          this.password = '';
          this.redraw();
        }
        break;
      }
      case 'dev-unlock':
        this.open('password');
        break;
      case 'settings-back':
        this.open('main');
        break;
      default:
        if (id.startsWith('pw-')) {
          const d = id.slice(3);
          if (this.password.length < 6) this.password += d;
          this.error = '';
          this.redraw();
          break;
        }
        if (id.startsWith('toggle-')) {
          this.cb.toggleDev?.(id.slice(7));
          this.redraw();
          break;
        }
        if (id.startsWith('tp-')) {
          this.cb.teleport?.(id.slice(3));
          this.close();
          this.cb.resume?.();
          break;
        }
        if (id.startsWith('set-')) {
          this.cb.setting?.(id.slice(4));
          this.redraw();
          break;
        }
        if (id.startsWith('buy-')) {
          this.cb.buy?.(id.slice(4));
          this.redraw();
          break;
        }
        this.cb.extra?.(id);
        break;
    }
  }

  /* ----------------------------- отрисовка ----------------------------- */
  redraw() {
    const c = this.ctx;
    this.buttons = [];
    c.clearRect(0, 0, CW, CH);

    // фон
    const grad = c.createLinearGradient(0, 0, 0, CH);
    grad.addColorStop(0, 'rgba(24,28,30,0.97)');
    grad.addColorStop(1, 'rgba(9,12,13,0.98)');
    c.fillStyle = grad;
    this.roundRect(10, 10, CW - 20, CH - 20, 26);
    c.fill();
    c.strokeStyle = 'rgba(214,178,118,0.32)';
    c.lineWidth = 3;
    c.stroke();

    // шапка
    c.fillStyle = '#ff9e2c';
    c.font = '900 22px "Segoe UI", Arial, sans-serif';
    c.textAlign = 'left';
    c.fillText('CS2 VR', 52, 66);
    c.fillStyle = '#8f887c';
    c.font = '700 13px "Segoe UI", Arial, sans-serif';
    c.fillText('DUST II · СТЕНД В ШЛЕМЕ', 52, 88);
    c.fillStyle = 'rgba(214,178,118,0.25)';
    c.fillRect(52, 108, CW - 104, 2);

    if (this.screen === 'main') this.drawMain(c);
    else if (this.screen === 'buy') this.drawBuy(c);
    else if (this.screen === 'password') this.drawPassword(c);
    else if (this.screen === 'dev') this.drawDev(c);
    else if (this.screen === 'settings') this.drawSettings(c);

    // подвал
    c.fillStyle = '#6f6a60';
    c.font = '600 12px "Segoe UI", Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText('Trigger — выбор · B — закрыть · Левый стик — ходьба', CW / 2, CH - 34);

    this.texture.needsUpdate = true;
  }

  drawMain(c) {
    c.fillStyle = '#f3eadb';
    c.font = '900 58px "Segoe UI", Arial, sans-serif';
    c.textAlign = 'left';
    c.fillText('ГЛАВНОЕ МЕНЮ', 52, 190);
    c.fillStyle = '#9a9387';
    c.font = '600 16px "Segoe UI", Arial, sans-serif';
    c.fillText('Соревновательный матч · до 13 побед · экономика и закупка', 52, 220);

    const bs = this.cb.buyState?.() || {};
    const buySub = !bs.active
      ? 'матч не начат'
      : (bs.phase === 'freeze'
        ? (bs.available ? `раунд ${bs.round} · $${bs.money}` : 'вернитесь на спавн')
        : 'доступно во фризтайм');
    const items = [
      ['buy', 'ЗАКУПКА', buySub],
      ['resume', 'ПРОДОЛЖИТЬ', 'вернуться в бой'],
      ['dev', 'РЕЖИМ РАЗРАБОТЧИКА', 'нужен пароль'],
      ['settings', 'НАСТРОЙКИ', 'поворот и звук'],
      ['exit', 'ВЫЙТИ ИЗ VR', 'завершить сессию'],
    ];
    let y = 260;
    for (const [id, label, sub] of items) {
      this.button(c, id, 52, y, CW - 104, 78, label, sub);
      y += 90;
    }
  }

  drawBuy(c) {
    const bs = this.cb.buyState?.() || {};
    const items = this.cb.buyItems || [];
    c.fillStyle = '#f3eadb';
    c.font = '900 46px "Segoe UI", Arial, sans-serif';
    c.textAlign = 'left';
    c.fillText('ЗАКУПКА', 52, 166);
    c.fillStyle = bs.available ? '#65e08a' : '#ff9e2c';
    c.font = '700 16px "Segoe UI", Arial, sans-serif';
    c.fillText(bs.active
      ? `РАУНД ${bs.round} · $${bs.money} · ${bs.timer}${bs.available ? '' : ' · ВНЕ ЗОНЫ ЗАКУПА'}`
      : 'МАТЧ НЕ НАЧАТ', 52, 194);

    const bw = 440, bh = 64, gapX = 40, gapY = 12;
    const startX = 52, startY = 214;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const col = i % 2, row = (i / 2) | 0;
      const isOwned = bs.owned ? bs.owned.has(item.id) : false;
      const active = bs.activeId === item.id;
      let note;
      if (!bs.available) note = 'НЕ СЕЙЧАС';
      else if (active) note = 'В РУКАХ';
      else if (item.id === 'armor' && bs.armor >= 100) note = 'КУПЛЕНО';
      else if (isOwned) note = 'НАДЕТЬ';
      else if ((bs.money ?? 0) < item.price) note = 'НЕТ ДЕНЕГ';
      else note = item.price ? '$' + item.price : 'БЕСПЛАТНО';
      const label = `${item.name}  ${note}`;
      this.button(c, 'buy-' + item.id, startX + col * (bw + gapX), startY + row * (bh + gapY), bw, bh, label, item.sub);
    }

    c.fillStyle = '#8f887c';
    c.font = '600 13px "Segoe UI", Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText('Покупки списываются с баланса · купленное оружие заменяет слот', CW / 2, 580);
    this.button(c, 'back', 52, 610, 240, 56, 'НАЗАД', '');
  }

  drawPassword(c) {
    c.fillStyle = '#f3eadb';
    c.font = '900 44px "Segoe UI", Arial, sans-serif';
    c.textAlign = 'left';
    c.fillText('ПАРОЛЬ', 52, 176);
    c.fillStyle = '#9a9387';
    c.font = '600 15px "Segoe UI", Arial, sans-serif';
    c.fillText('Доступ к полёту, бессмертию и телепортам', 52, 204);

    // поле ввода
    const fx = 242, fy = 220, fw = 540, fh = 62;
    c.fillStyle = 'rgba(0,0,0,0.4)';
    this.roundRect(fx, fy, fw, fh, 10); c.fill();
    c.strokeStyle = this.error ? 'rgba(255,80,80,.6)' : 'rgba(214,178,118,.35)';
    c.lineWidth = 2; this.roundRect(fx, fy, fw, fh, 10); c.stroke();
    c.fillStyle = '#ffd27a';
    c.font = '900 34px ui-monospace, Consolas, monospace';
    c.textAlign = 'center';
    c.fillText(this.password.replace(/./g, '•').padEnd(6, '·'), fx + fw / 2, fy + 44);
    c.font = '600 14px "Segoe UI", Arial, sans-serif';
    if (this.error) {
      c.fillStyle = '#ff7070';
      c.fillText(this.error, CW / 2, fy + fh + 26);
    } else {
      c.fillStyle = '#8f887c';
      c.fillText('Цифры — лучом правого контроллера и Trigger · или стиком вверх/вниз', CW / 2, fy + fh + 26);
    }

    const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
    const bw = 150, bh = 64, gap = 12;
    const startX = (CW - (bw * 3 + gap * 2)) / 2;
    const startY = 336;
    for (let i = 0; i < 9; i++) {
      const col = i % 3, row = (i / 3) | 0;
      this.button(c, 'pw-' + digits[i], startX + col * (bw + gap), startY + row * (bh + gap), bw, bh, digits[i], '', true);
    }
    this.button(c, 'pw-clear', startX, startY + 3 * (bh + gap), bw, bh, 'СБРОС', '', true);
    this.button(c, 'pw-0', startX + bw + gap, startY + 3 * (bh + gap), bw, bh, '0', '', true);
    this.button(c, 'pw-ok', startX + (bw + gap) * 2, startY + 3 * (bh + gap), bw, bh, 'ВОЙТИ', '', true, true);
    this.button(c, 'back', 52, 652, 200, 52, 'НАЗАД', '');
  }

  drawDev(c) {
    c.fillStyle = '#f3eadb';
    c.font = '900 38px "Segoe UI", Arial, sans-serif';
    c.textAlign = 'left';
    c.fillText('РЕЖИМ РАЗРАБОТЧИКА', 52, 172);
    c.fillStyle = '#ff9e2c';
    c.font = '700 14px "Segoe UI", Arial, sans-serif';
    c.fillText('ДОСТУП РАЗРЕШЁН', 52, 196);

    const toggles = [
      ['noclip', 'Полёт / noclip', this.state.noclip],
      ['god', 'Бессмертие', this.state.god],
      ['infammo', 'Патроны ∞', this.state.infammo],
      ['slowmo', 'Замедление', this.state.slowmo],
      ['hitbox', 'Хитбоксы', this.state.hitbox],
      ['showfps', 'FPS', this.state.showfps],
    ];
    let y = 218;
    for (let i = 0; i < toggles.length; i += 2) {
      this.button(c, 'toggle-' + toggles[i][0], 52, y, 440, 62, toggles[i][1], toggles[i][2] ? 'ВКЛ' : 'ВЫКЛ');
      this.button(c, 'toggle-' + toggles[i + 1][0], 532, y, 440, 62, toggles[i + 1][1], toggles[i + 1][2] ? 'ВКЛ' : 'ВЫКЛ');
      y += 72;
    }

    const acts = [
      ['tp-A', 'ТЕЛЕПОРТ A'], ['tp-B', 'ТЕЛЕПОРТ B'], ['tp-T', 'СПАВН T'],
      ['tp-CT', 'СПАВН CT'], ['spawn', 'ЗАСПАВНИТЬ БОТА'], ['nuke', 'УБИТЬ ВСЕХ'],
      ['heal', 'ЛЕЧЕНИЕ'], ['back', 'НАЗАД'],
    ];
    y = 460;
    for (let i = 0; i < acts.length; i += 2) {
      this.button(c, acts[i][0], 52, y, 440, 56, acts[i][1], '');
      this.button(c, acts[i + 1][0], 532, y, 440, 56, acts[i + 1][1], '');
      y += 66;
    }
  }

  drawSettings(c) {
    c.fillStyle = '#f3eadb';
    c.font = '900 44px "Segoe UI", Arial, sans-serif';
    c.textAlign = 'left';
    c.fillText('НАСТРОЙКИ', 52, 186);

    let y = 236;
    this.button(c, 'set-snap', 52, y, CW - 104, 76, 'Поворот стиком',
      this.snap ? 'ШАГАМИ 45°' : 'ПЛАВНЫЙ');
    y += 92;
    this.button(c, 'set-vol-down', 52, y, 220, 76, '− ГРОМКОСТЬ', '');
    c.fillStyle = '#ffd27a';
    c.font = '900 34px "Segoe UI", Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText(Math.round(this.volume * 100) + '%', CW / 2, y + 50);
    this.button(c, 'set-vol-up', CW - 272, y, 220, 76, '+ ГРОМКОСТЬ', '');
    y += 116;
    this.button(c, 'back', 52, y, 300, 64, 'НАЗАД', '');
  }

  button(c, id, x, y, w, h, label, sub, small = false, primary = false) {
    this.buttons.push({ id, x, y, w, h });
    const hovered = this.hover === id;
    c.save();
    if (primary) {
      c.fillStyle = hovered ? '#ffc46a' : '#ff9e2c';
      this.roundRect(x, y, w, h, 11); c.fill();
    } else if (hovered) {
      c.fillStyle = 'rgba(255,158,44,0.18)';
      c.strokeStyle = 'rgba(255,158,44,0.75)';
      c.lineWidth = 2;
      this.roundRect(x, y, w, h, 11); c.fill(); c.stroke();
    } else {
      c.fillStyle = 'rgba(255,255,255,0.045)';
      c.strokeStyle = 'rgba(255,255,255,0.09)';
      c.lineWidth = 1.5;
      this.roundRect(x, y, w, h, 11); c.fill(); c.stroke();
    }
    c.textAlign = small ? 'center' : 'left';
    c.fillStyle = primary ? '#221302' : (hovered ? '#ffe1b1' : '#e9e1d3');
    c.font = `800 ${small ? 30 : 23}px "Segoe UI", Arial, sans-serif`;
    const tx = small ? x + w / 2 : x + 26;
    const ty = sub ? y + h / 2 - 2 : y + h / 2 + (small ? 10 : 8);
    c.fillText(label, tx, ty);
    if (sub) {
      c.fillStyle = hovered ? 'rgba(255,225,177,.75)' : 'rgba(155,148,138,.85)';
      c.font = '600 13px "Segoe UI", Arial, sans-serif';
      c.fillText(sub, x + 26, y + h / 2 + 20);
    }
    c.restore();
  }

  roundRect(x, y, w, h, r) {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
}

/* ==================================================================== */
/*                         Наручный HUD (VR)                            */
/* ==================================================================== */

export class WristHUD {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512; this.canvas.height = 320;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.125), mat);
    this.mesh.renderOrder = 10;
    this.signature = '';
    this.message = '';
    this.messageT = 0;
    this.time = 0;
  }

  setParent(parent) {
    parent.add(this.mesh);
    this.mesh.position.set(0.055, 0.045, -0.075);
    this.mesh.rotation.set(-1.15, -0.35, 0.1);
  }

  flash(text, seconds = 2.5) {
    this.message = text;
    this.messageT = seconds;
  }

  update(dt, data) {
    this.time += dt;
    if (this.messageT > 0) this.messageT -= dt;

    const sig = [data.name, data.ammo, data.reserve, data.hp, data.armor, Math.round(data.reloading), data.hint || '',
      data.kills, data.deaths, data.round, data.scoreT, data.scoreCT, data.money, data.timer || '',
      data.buyHint || '', data.matchActive ? 1 : 0,
      this.message, this.messageT > 0 ? 1 : 0].join('|');
    if (sig === this.signature) return;
    this.signature = sig;

    const c = this.ctx;
    c.clearRect(0, 0, 512, 320);
    c.fillStyle = 'rgba(8,11,12,0.9)';
    this.round(c, 6, 6, 500, 308, 22); c.fill();
    c.strokeStyle = 'rgba(214,178,118,0.4)'; c.lineWidth = 3;
    this.round(c, 6, 6, 500, 308, 22); c.stroke();

    c.fillStyle = '#ff9e2c';
    c.fillRect(24, 22, 6, 276);

    c.textAlign = 'left';
    c.fillStyle = '#9c9588';
    c.font = '700 17px "Segoe UI", Arial, sans-serif';
    c.fillText('ЗДОРОВЬЕ', 46, 48);
    c.fillStyle = data.hp <= 25 ? '#ff5252' : '#ffffff';
    c.font = '900 66px "Segoe UI", Arial, sans-serif';
    c.fillText(Math.max(0, Math.round(data.hp)), 44, 112);

    c.fillStyle = '#8fa4b5';
    c.font = '700 20px "Segoe UI", Arial, sans-serif';
    c.fillText('+' + Math.max(0, Math.round(data.armor)), 190, 110);

    c.fillStyle = '#f0cf9a';
    c.font = '800 22px "Segoe UI", Arial, sans-serif';
    c.textAlign = 'right';
    c.fillText(data.name, 478, 52);

    c.fillStyle = '#ffffff';
    c.font = '900 64px "Segoe UI", Arial, sans-serif';
    c.fillText(data.reloading ? '···' : data.ammo, 420, 122);
    c.fillStyle = '#9c9588';
    c.font = '700 24px "Segoe UI", Arial, sans-serif';
    if (data.reserve === '') {
      c.font = '700 14px "Segoe UI", Arial, sans-serif';
      c.fillText('БЛИЖНИЙ БОЙ', 478, 168);
    } else {
      c.fillText('/ ' + data.reserve, 478, 122);
    }

    c.textAlign = 'left';
    c.fillStyle = '#6f6a60';
    c.font = '700 15px "Segoe UI", Arial, sans-serif';
    c.fillText(data.matchActive ? 'РАУНД ' + (data.round || 0) : 'DUST II', 46, 186);
    c.textAlign = 'right';
    c.fillStyle = '#65e08a';
    c.font = '800 20px "Segoe UI", Arial, sans-serif';
    c.fillText('$' + (data.money ?? 0), 478, 187);
    c.textAlign = 'left';
    c.fillStyle = '#ffd27a';
    c.font = '900 30px "Segoe UI", Arial, sans-serif';
    c.fillText('T ' + (data.scoreT ?? 0), 46, 224);
    c.fillStyle = '#9aa7b5';
    c.fillText('CT ' + (data.scoreCT ?? 0), 152, 224);
    c.textAlign = 'right';
    c.fillStyle = '#f0cf9a';
    c.font = '800 18px "Segoe UI", Arial, sans-serif';
    c.fillText(data.timer || '', 478, 222);

    if (this.messageT > 0) {
      c.fillStyle = 'rgba(255,158,44,0.14)';
      this.round(c, 24, 246, 464, 50, 10); c.fill();
      c.fillStyle = '#ffd27a';
      c.font = '700 19px "Segoe UI", Arial, sans-serif';
      c.textAlign = 'center';
      c.fillText(this.message, 256, 278);
    } else if (data.hint) {
      c.fillStyle = 'rgba(255,158,44,0.18)';
      this.round(c, 24, 246, 464, 50, 10); c.fill();
      c.strokeStyle = 'rgba(255,158,44,0.55)'; c.lineWidth = 2;
      this.round(c, 24, 246, 464, 50, 10); c.stroke();
      c.fillStyle = '#ffd27a';
      c.font = '800 17px "Segoe UI", Arial, sans-serif';
      c.textAlign = 'center';
      c.fillText(data.hint, 256, 278);
    } else if (data.buyHint) {
      c.fillStyle = 'rgba(101,224,138,0.14)';
      this.round(c, 24, 246, 464, 50, 10); c.fill();
      c.strokeStyle = 'rgba(101,224,138,0.5)'; c.lineWidth = 2;
      this.round(c, 24, 246, 464, 50, 10); c.stroke();
      c.fillStyle = '#a9f0c0';
      c.font = '800 17px "Segoe UI", Arial, sans-serif';
      c.textAlign = 'center';
      c.fillText(data.buyHint, 256, 278);
    } else {
      c.fillStyle = '#5f5a52';
      c.font = '600 15px "Segoe UI", Arial, sans-serif';
      c.textAlign = 'center';
      c.fillText(data.matchActive ? 'B — закупка · A — перезарядка · X — оружие' : 'A — перезарядка · LT — магазин · X — оружие', 256, 272);
    }
    this.texture.needsUpdate = true;
  }

  round(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
}
