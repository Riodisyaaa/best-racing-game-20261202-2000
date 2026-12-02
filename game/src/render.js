// render.js — everything the player sees: the grass and trees, the asphalt
// with kerbs and a checkered start line, the cars with skid marks and drift
// sparks, and the HUD (lap, position, speed, times, minimap) plus the title,
// countdown and results screens. The interface stays off the road.

import { TOTAL_LAPS, formatTime } from './race.js';
import { CORNER_LABELS } from './track.js';

/** Deterministic pseudo-random from a seed, so the scenery never changes. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Skid marks fade over a few seconds. */
class SkidMarks {
  constructor() {
    this.marks = [];
  }

  add(x, y, angle, strength) {
    this.marks.push({ x, y, angle, strength, age: 0 });
    if (this.marks.length > 500) this.marks.splice(0, this.marks.length - 500);
  }

  step(dt) {
    for (const m of this.marks) m.age += dt;
    this.marks = this.marks.filter((m) => m.age < 5);
  }

  draw(ctx) {
    for (const m of this.marks) {
      const a = Math.max(0, 0.55 * (1 - m.age / 5)) * m.strength;
      if (a <= 0.01) continue;
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      ctx.fillStyle = `rgba(20,20,24,${a.toFixed(3)})`;
      ctx.fillRect(-7, -3, 14, 6);
      ctx.restore();
    }
  }
}

/** Short-lived sparks and dust puffs when a car drifts or runs wide. */
class Particles {
  constructor() {
    this.list = [];
  }

  burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 140;
      this.list.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        age: 0,
        life: 0.25 + Math.random() * 0.35,
        color,
        size: 2 + Math.random() * 3,
      });
    }
    if (this.list.length > 300) this.list.splice(0, this.list.length - 300);
  }

  step(dt) {
    for (const p of this.list) {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - 3 * dt;
      p.vy *= 1 - 3 * dt;
    }
    this.list = this.list.filter((p) => p.age < p.life);
  }

  draw(ctx) {
    for (const p of this.list) {
      ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }
}

/** Draws the whole game each frame. */
export class Renderer {
  constructor(canvas, track) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.track = track;
    this.skids = new SkidMarks();
    this.particles = new Particles();
    this.camera = { x: 0, y: 0, zoom: 0.8 };
    this.shake = 0;
    this.decor = this.buildDecor();
  }

  /** Trees, bushes and grass patches, scattered where the road is not. */
  buildDecor() {
    const rnd = mulberry32(20261202);
    const trees = [];
    const patches = [];
    const b = this.track.bounds;
    let guard = 0;
    while (trees.length < 90 && guard++ < 3000) {
      const x = b.minX - 120 + rnd() * (b.maxX - b.minX + 240);
      const y = b.minY - 120 + rnd() * (b.maxY - b.minY + 240);
      if (this.track.nearest(x, y).dist < this.track.halfWidth + 55) continue;
      trees.push({ x, y, r: 13 + rnd() * 14, shade: rnd() });
    }
    guard = 0;
    while (patches.length < 70 && guard++ < 2000) {
      const x = b.minX + rnd() * (b.maxX - b.minX);
      const y = b.minY + rnd() * (b.maxY - b.minY);
      if (this.track.nearest(x, y).dist < this.track.halfWidth + 20) continue;
      patches.push({ x, y, r: 30 + rnd() * 70, shade: rnd() });
    }
    return { trees, patches };
  }

  /** Snap the camera to a car at once (scene setup, race start). */
  snapCamera(car) {
    this.camera.x = car.x;
    this.camera.y = car.y;
    this.shake = 0;
  }

  /** Follow the player, with a little shake at speed and off the road. */
  updateCamera(player, dt) {
    const target = { x: player.x, y: player.y };
    const k = 1 - Math.pow(0.0001, dt);
    this.camera.x += (target.x - this.camera.x) * k;
    this.camera.y += (target.y - this.camera.y) * k;
    const wantShake = Math.abs(player.speed) > 520 ? 2.2 : player.offTrack && Math.abs(player.speed) > 120 ? 3.5 : 0;
    this.shake += (wantShake - this.shake) * Math.min(1, 6 * dt);
  }

  /** World -> screen transform for this frame. */
  applyCamera(ctx) {
    const { width, height } = this.canvas;
    const shx = this.shake > 0.1 ? (Math.random() - 0.5) * this.shake : 0;
    const shy = this.shake > 0.1 ? (Math.random() - 0.5) * this.shake : 0;
    ctx.setTransform(
      this.camera.zoom,
      0,
      0,
      this.camera.zoom,
      width / 2 - this.camera.x * this.camera.zoom + shx,
      height / 2 - this.camera.y * this.camera.zoom + shy,
    );
  }

  draw(game) {
    const ctx = this.ctx;
    const { width, height } = this.canvas;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#2f7a33';
    ctx.fillRect(0, 0, width, height);
    this.applyCamera(ctx);
    this.drawGrass(ctx);
    this.drawTrack(ctx);
    this.skids.draw(ctx);
    this.drawStartLine(ctx);
    this.drawCornerLabels(ctx);
    for (const car of game.race.cars) this.drawCar(ctx, car);
    this.particles.draw(ctx);
    // Screen-space HUD and menus.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.drawHud(ctx, game);
    if (game.race.state === 'title') this.drawTitle(ctx, game);
    else if (game.race.state === 'countdown') this.drawCountdown(ctx, game);
    else if (game.race.state === 'finished') this.drawResults(ctx, game);
    else if (game.race.messageT > 0) this.drawFlash(ctx, game);
  }

  drawGrass(ctx) {
    for (const p of this.decor.patches) {
      ctx.fillStyle = p.shade > 0.5 ? 'rgba(46,125,50,0.5)' : 'rgba(96,170,80,0.35)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.r, p.r * 0.7, p.shade * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const t of this.decor.trees) {
      ctx.fillStyle = t.shade > 0.5 ? '#1f5c26' : '#2a6e2f';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.arc(t.x + t.r * 0.25, t.y + t.r * 0.3, t.r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawTrack(ctx) {
    const s = this.track.samples;
    const n = s.length;
    // Asphalt: one polygon from the left edge out and the right edge back.
    ctx.beginPath();
    ctx.moveTo(s[0].leftX, s[0].leftY);
    for (let i = 1; i < n; i++) ctx.lineTo(s[i].leftX, s[i].leftY);
    ctx.closePath();
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(s[i].rightX, s[i].rightY);
    ctx.closePath();
    ctx.fillStyle = '#3d3d44';
    ctx.fill();
    // Red/white kerbs where the road bends hard.
    for (let i = 0; i < n; i += 2) {
      const p = s[i];
      if (Math.abs(p.curve) < 0.00045) continue;
      const side = p.curve > 0 ? 1 : -1; // outside of the bend
      const ex = side > 0 ? p.leftX : p.rightX;
      const ey = side > 0 ? p.leftY : p.rightY;
      const nx = side > 0 ? p.nx : -p.nx;
      const ny = side > 0 ? p.ny : -p.ny;
      const stripe = Math.floor(i / 4) % 2 === 0;
      ctx.fillStyle = stripe ? '#d23b2e' : '#f2f2f2';
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(p.angle);
      ctx.fillRect(-9, -7, 18, 14);
      ctx.restore();
    }
    // White edge lines.
    ctx.strokeStyle = 'rgba(240,240,240,0.85)';
    ctx.lineWidth = 3;
    for (const edge of ['left', 'right']) {
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const p = s[i % n];
        const x = edge === 'left' ? p.leftX : p.rightX;
        const y = edge === 'left' ? p.leftY : p.rightY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Dashed centre line.
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 4;
    ctx.setLineDash([26, 34]);
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const p = s[i % n];
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  drawStartLine(ctx) {
    const p = this.track.pointAt(0);
    const w = this.track.halfWidth;
    const squares = 8;
    for (let row = -1; row <= 1; row++) {
      for (let i = 0; i < squares; i++) {
        const across = -w + (i + 0.5) * ((2 * w) / squares);
        const along = row * 7;
        const x = p.x + p.nx * across + p.tx * along;
        const y = p.y + p.ny * across + p.ty * along;
        ctx.fillStyle = (i + row) % 2 === 0 ? '#111111' : '#f5f5f5';
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.angle);
        ctx.fillRect(-((2 * w) / squares / 2), -3.5, (2 * w) / squares, 7);
        ctx.restore();
      }
    }
  }

  drawCornerLabels(ctx) {
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const c of CORNER_LABELS) {
      const p = this.track.pointAt(c.at * this.track.length);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillText(c.name, p.x, p.y - this.track.halfWidth - 26);
    }
  }

  drawCar(ctx, car) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.roundRect(-22, -10, 46, 24, 8);
    ctx.fill();
    // Body: a rounded wedge, nose forward.
    ctx.fillStyle = car.dark;
    ctx.beginPath();
    ctx.roundRect(-24, -13, 48, 26, 9);
    ctx.fill();
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.roundRect(-22, -11, 44, 22, 8);
    ctx.fill();
    // Cabin + windshield.
    ctx.fillStyle = '#1b2a3a';
    ctx.beginPath();
    ctx.roundRect(-6, -8, 14, 16, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(180,220,255,0.85)';
    ctx.beginPath();
    ctx.roundRect(6, -7, 6, 14, 3);
    ctx.fill();
    // Rear wing and nose stripe.
    ctx.fillStyle = car.dark;
    ctx.fillRect(-24, -12, 5, 24);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(-2, -2, 24, 4);
    // Headlights.
    ctx.fillStyle = '#fff6b0';
    ctx.fillRect(20, -10, 3, 4);
    ctx.fillRect(20, 6, 3, 4);
    ctx.restore();
    // Name tag above AI cars; the player gets a marker instead.
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    if (car.isPlayer) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(car.x, car.y - 34);
      ctx.lineTo(car.x - 8, car.y - 46);
      ctx.lineTo(car.x + 8, car.y - 46);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillText(car.name, car.x, car.y - 32);
    }
  }

  // ---- HUD ----

  panel(ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(12,16,22,0.72)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  drawHud(ctx, game) {
    const race = game.race;
    const player = race.player;
    const { width, height } = this.canvas;
    // Lap counter, top left.
    this.panel(ctx, 16, 14, 190, 64);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`LAP ${race.playerLap}/${TOTAL_LAPS}`, 30, 44);
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = '#c9d4de';
    ctx.fillText(`POS ${race.playerPosition()}/4`, 30, 66);
    // Speed readout, top right — big, so speed reads at a glance.
    this.panel(ctx, width - 206, 14, 190, 64);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(`${player.kmh()}`, width - 74, 48);
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = '#c9d4de';
    ctx.fillText('km/h', width - 30, 48);
    // Speed bar under the number.
    const frac = Math.min(1, Math.abs(player.speed) / player.topSpeed);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(width - 192, 60, 162, 6);
    ctx.fillStyle = player.offTrack ? '#ff5d5d' : '#ff9f1c';
    ctx.fillRect(width - 192, 60, 162 * frac, 6);
    // Times, bottom left.
    this.panel(ctx, 16, height - 108, 250, 94);
    ctx.textAlign = 'left';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillStyle = '#c9d4de';
    ctx.fillText(`TIME  ${formatTime(race.raceTime)}`, 30, height - 78);
    ctx.fillText(`LAST  ${formatTime(race.lastLap)}`, 30, height - 54);
    ctx.fillText(`BEST  ${formatTime(race.bestLap)}`, 30, height - 30);
    if (player.offTrack && race.state === 'racing') {
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.fillStyle = '#ffb020';
      ctx.textAlign = 'center';
      ctx.fillText('OFF TRACK — SLOWING', width / 2, height - 24);
    }
    this.drawMinimap(ctx, game);
    // Mute hint, top centre, clear of the HUD panels.
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.textAlign = 'center';
    ctx.fillText(game.sound.muted ? 'M — sound off' : 'M — mute', width / 2, 30);
  }

  drawMinimap(ctx, game) {
    const { width, height } = this.canvas;
    const mw = 190;
    const mh = 132;
    const mx = width - mw - 16;
    const my = height - mh - 16;
    this.panel(ctx, mx, my, mw, mh);
    const b = this.track.bounds;
    const sx = (mw - 24) / (b.maxX - b.minX);
    const sy = (mh - 24) / (b.maxY - b.minY);
    const sc = Math.min(sx, sy);
    const ox = mx + 12 + ((mw - 24) - (b.maxX - b.minX) * sc) / 2;
    const oy = my + 12 + ((mh - 24) - (b.maxY - b.minY) * sc) / 2;
    const px = (x) => ox + (x - b.minX) * sc;
    const py = (y) => oy + (y - b.minY) * sc;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    const s = this.track.samples;
    for (let i = 0; i <= s.length; i++) {
      const p = s[i % s.length];
      if (i === 0) ctx.moveTo(px(p.x), py(p.y));
      else ctx.lineTo(px(p.x), py(p.y));
    }
    ctx.stroke();
    for (const car of game.race.cars) {
      ctx.fillStyle = car.isPlayer ? '#ff9f1c' : car.color;
      ctx.beginPath();
      ctx.arc(px(car.x), py(car.y), car.isPlayer ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // ---- Screens ----

  dim(ctx) {
    ctx.fillStyle = 'rgba(8,12,18,0.62)';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  drawFlash(ctx, game) {
    const { width } = this.canvas;
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 12;
    ctx.fillText(game.race.message, width / 2, 150);
    ctx.shadowBlur = 0;
  }

  drawCountdown(ctx, game) {
    const { width, height } = this.canvas;
    const label = game.race.countdownLabel();
    ctx.font = 'bold 150px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = label === 'GO!' ? '#7ee081' : '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 18;
    ctx.fillText(label, width / 2, height / 2 - 40);
    ctx.shadowBlur = 0;
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('Hold UP to launch — brake early for the corners', width / 2, height / 2 + 30);
  }

  drawTitle(ctx, game) {
    const { width, height } = this.canvas;
    this.dim(ctx);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff9f1c';
    ctx.font = 'bold 84px system-ui, sans-serif';
    ctx.fillText('EMBER CIRCUIT', width / 2, 130);
    ctx.fillStyle = '#ffffff';
    ctx.font = '24px system-ui, sans-serif';
    ctx.fillText('A three-lap sprint around a track that bites back.', width / 2, 172);
    // Car choice cards.
    const cards = game.carChoices;
    const cw = 250;
    const ch = 150;
    const gap = 30;
    const total = cards.length * cw + (cards.length - 1) * gap;
    let x = (width - total) / 2;
    const y = 220;
    game.carCardRects = [];
    cards.forEach((c, i) => {
      const selected = game.selectedCar === i;
      const hover = game.input.hoverIn(x, y, cw, ch);
      ctx.fillStyle = selected ? 'rgba(255,159,28,0.25)' : hover ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.07)';
      ctx.beginPath();
      ctx.roundRect(x, y, cw, ch, 12);
      ctx.fill();
      ctx.strokeStyle = selected ? '#ff9f1c' : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = selected ? 3 : 1;
      ctx.stroke();
      // Little car drawing.
      ctx.save();
      ctx.translate(x + cw / 2, y + 58);
      ctx.fillStyle = c.dark;
      ctx.beginPath();
      ctx.roundRect(-52, -16, 104, 32, 10);
      ctx.fill();
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.roundRect(-49, -13, 98, 26, 9);
      ctx.fill();
      ctx.fillStyle = '#1b2a3a';
      ctx.beginPath();
      ctx.roundRect(-12, -9, 26, 18, 5);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.fillText(c.name, x + cw / 2, y + 108);
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillStyle = '#c9d4de';
      ctx.fillText(c.blurb, x + cw / 2, y + 132);
      game.carCardRects.push({ x, y, w: cw, h: ch, index: i });
      x += cw + gap;
    });
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillStyle = '#c9d4de';
    ctx.fillText('Click a car, or press 1 / 2 / 3, then START', width / 2, y + ch + 36);
    // Start button.
    const bw = 260;
    const bh = 62;
    const bx = width / 2 - bw / 2;
    const by = y + ch + 62;
    const hover = game.input.hoverIn(bx, by, bw, bh);
    ctx.fillStyle = hover ? '#ffb84d' : '#ff9f1c';
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 12);
    ctx.fill();
    ctx.fillStyle = '#1a1206';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('START RACE', width / 2, by + 41);
    game.startButtonRect = { x: bx, y: by, w: bw, h: bh };
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText('Arrows / WASD to drive · Space to brake · R to restart · P to pause', width / 2, by + bh + 34);
    ctx.fillText('3 laps · 3 rivals · brake early, the corners reward it', width / 2, by + bh + 58);
  }

  drawResults(ctx, game) {
    const { width, height } = this.canvas;
    const race = game.race;
    this.dim(ctx);
    const pos = race.playerPosition();
    const standings = race.standings();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff9f1c';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText(pos === 1 ? 'YOU WIN!' : 'RACE OVER', width / 2, 120);
    ctx.fillStyle = '#ffffff';
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillText(`You finished P${pos} of 4 — ${formatTime(race.raceTime)} total`, width / 2, 164);
    // Standings table.
    const tw = 420;
    const tx = width / 2 - tw / 2;
    let ty = 210;
    standings.forEach((car, i) => {
      this.panel(ctx, tx, ty, tw, 46);
      ctx.textAlign = 'left';
      ctx.fillStyle = car.isPlayer ? '#ff9f1c' : '#ffffff';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText(`${i + 1}. ${car.name}`, tx + 18, ty + 30);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#c9d4de';
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText(car.finished ? formatTime(car.finishTime) : 'DNF', tx + tw - 18, ty + 30);
      ty += 56;
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '19px system-ui, sans-serif';
    ctx.fillText(`Best lap ${formatTime(race.bestLap)}  ·  Last lap ${formatTime(race.lastLap)}`, width / 2, ty + 22);
    ctx.fillStyle = '#c9d4de';
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillText('Press R or click to race again', width / 2, ty + 56);
    game.resultsRect = { x: 0, y: 0, w: width, h: height };
  }
}
