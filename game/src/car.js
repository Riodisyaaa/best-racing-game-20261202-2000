// car.js — one race car: arcade physics for the player and a racing-line
// driver for the AI. A car has a top speed, acceleration and grip; the three
// cars you can pick trade those against each other, so they play differently.

export const CAR_CHOICES = [
  {
    id: 'comet',
    name: 'Comet',
    blurb: 'Balanced — quick everywhere',
    color: '#ff9f1c',
    dark: '#c96a00',
    topSpeed: 640,
    accel: 470,
    grip: 1.0,
  },
  {
    id: 'falcon',
    name: 'Falcon',
    blurb: 'Fastest straight, loose in corners',
    color: '#2ec4e6',
    dark: '#0f7ea6',
    topSpeed: 710,
    accel: 400,
    grip: 0.9,
  },
  {
    id: 'badger',
    name: 'Badger',
    blurb: 'Grippy — brakes late, turns hard',
    color: '#7ee081',
    dark: '#3f9e4d',
    topSpeed: 590,
    accel: 530,
    grip: 1.14,
  },
];

// AI opponents, each with a skill that sets how close to the ideal line and
// speed they run. They stay in the fight: a little rubber-banding keeps the
// field together for the whole race.
export const AI_DRIVERS = [
  { name: 'Vex', color: '#b388ff', dark: '#6a3fb5', skill: 0.99, lineOffset: -14 },
  { name: 'Mira', color: '#ff5d8f', dark: '#b32a58', skill: 0.96, lineOffset: 12 },
  { name: 'Juno', color: '#ffe066', dark: '#b89a1e', skill: 0.93, lineOffset: -4 },
];

const CAR_LENGTH = 46;
const CAR_WIDTH = 24;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/** A car on the track. */
export class Car {
  constructor(opts) {
    this.name = opts.name;
    this.color = opts.color;
    this.dark = opts.dark;
    this.topSpeed = opts.topSpeed;
    this.accel = opts.accel;
    this.grip = opts.grip;
    this.isPlayer = !!opts.isPlayer;
    this.skill = opts.skill ?? 1;
    this.lineOffset = opts.lineOffset ?? 0;
    this.x = opts.x ?? 0;
    this.y = opts.y ?? 0;
    this.angle = opts.angle ?? 0;
    this.speed = 0;
    this.slide = 0; // lateral drift velocity, px/s
    this.steer = 0; // smoothed steering input, -1..1
    this.drifting = false;
    this.offTrack = false;
    this.s = opts.s ?? 0; // distance along the lap
    this.lap = 0;
    this.started = false; // true once the car has crossed the line to start lap 1
    this.progress = 0; // lap * trackLength + s, for positions
    this.finished = false;
    this.finishTime = null;
    this.passedHalf = false; // checkpoint: must pass mid-lap to count a lap
    this.skid = 0; // 0..1, how hard the tyres are sliding (for sound/marks)
  }

  /** Place the car on the grid at distance s, offset sideways by `lateral`. */
  placeOnTrack(track, s, lateral) {
    const p = track.pointAt(s);
    this.x = p.x + p.nx * lateral;
    this.y = p.y + p.ny * lateral;
    this.angle = p.angle;
    this.s = track.wrap(s);
    this.speed = 0;
    this.slide = 0;
    this.started = false;
    this.passedHalf = false;
    // Cars gridded behind the line (s wraps near the lap's end) count as
    // negative progress until they cross it, so nobody starts in first.
    this.progress = this.s > track.length / 2 ? this.s - track.length : this.s;
  }

  /** One physics step. `drive` is { throttle: -1..1, steer: -1..1 }. */
  step(track, dt, drive) {
    const near = track.nearest(this.x, this.y);
    this.offTrack = near.dist > track.halfWidth - 6;
    const offDepth = Math.max(0, near.dist - (track.halfWidth - 6));

    // Steering: sharper at low speed, lazier flat-out, weaker off the road.
    const steerTarget = clamp(drive.steer, -1, 1);
    const steerRate = 6.5;
    this.steer += clamp(steerTarget - this.steer, -steerRate * dt, steerRate * dt);
    const speedFactor = clamp(Math.abs(this.speed) / 320, 0.15, 1);
    const highSpeedCalm = 1 / (1 + Math.abs(this.speed) / 620);
    const gripFactor = this.grip * (this.offTrack ? 0.55 : 1);
    this.angle +=
      this.steer * 2.7 * speedFactor * highSpeedCalm * gripFactor * dt * Math.sign(this.speed || 1);

    // Throttle / brake / reverse.
    const maxSpeed = this.topSpeed * (this.offTrack ? 0.45 : 1);
    if (drive.throttle > 0) {
      this.speed += this.accel * drive.throttle * (this.offTrack ? 0.55 : 1) * dt;
    } else if (drive.throttle < 0) {
      if (this.speed > 30) this.speed += 780 * drive.throttle * dt; // braking
      else this.speed += 300 * drive.throttle * dt; // reversing
    }
    // Drag and rolling resistance, stronger off the road.
    const drag = 0.22 + (this.offTrack ? 0.9 : 0) + offDepth * 0.004;
    this.speed -= this.speed * drag * dt;
    if (this.speed > maxSpeed) this.speed = Math.max(maxSpeed, this.speed - 500 * dt);
    if (this.speed < -170) this.speed = -170;

    // Drift: hard steering at speed slides the tail out and leaves marks.
    const wantDrift = Math.abs(this.steer) > 0.62 && Math.abs(this.speed) > 360 && !this.offTrack;
    this.drifting = wantDrift;
    const slideTarget = wantDrift ? this.steer * 150 * gripFactor : 0;
    this.slide += (slideTarget - this.slide) * Math.min(1, 7 * dt);
    this.skid = clamp(Math.abs(this.slide) / 150 + (this.offTrack ? 0.25 : 0), 0, 1);

    const fx = Math.cos(this.angle);
    const fy = Math.sin(this.angle);
    const px = -fy;
    const py = fx;
    this.x += (fx * this.speed + px * this.slide) * dt;
    this.y += (fy * this.speed + py * this.slide) * dt;

    this.updateProgress(track);
  }

  /** Advance lap counting from the centerline position. */
  updateProgress(track) {
    const near = track.nearest(this.x, this.y);
    const prevS = this.s;
    this.s = near.s;
    const crossedForward = prevS > track.length * 0.75 && this.s < track.length * 0.25;
    if (!this.started) {
      // Still gridded behind the line: the first forward crossing starts
      // lap 1, it does not count as a lap.
      if (crossedForward) this.started = true;
    } else {
      // Mid-lap checkpoint, then a lap when the line is crossed again.
      if (this.s > track.length * 0.5) this.passedHalf = true;
      if (crossedForward && this.passedHalf) {
        this.lap += 1;
        this.passedHalf = false;
        this.onLapCrossed?.();
      }
    }
    // Before the start, a car behind the line sits at negative progress;
    // after it, progress is lap * length + s as usual.
    this.progress = !this.started ? this.s - track.length : this.lap * track.length + this.s;
  }

  /** Simple circle push-apart so cars cannot drive through each other.
   * Positions only: touching cars keep their own speed, so a door-to-door
   * fight does not tax both cars every frame. */
  collideWith(other) {
    const dx = other.x - this.x;
    const dy = other.y - this.y;
    const d = Math.hypot(dx, dy);
    const min = 30;
    if (d > 0.01 && d < min) {
      const push = (min - d) / 2;
      const ux = dx / d;
      const uy = dy / d;
      this.x -= ux * push;
      this.y -= uy * push;
      other.x += ux * push;
      other.y += uy * push;
    }
  }

  /** Speed in km/h for the HUD (world px/s scaled to feel like a race car). */
  kmh() {
    return Math.round(Math.abs(this.speed) * 0.42);
  }
}

/**
 * Drive an AI car: steer at a point ahead on the racing line, brake early
 * for corners by the curvature ahead, and ease off when well ahead of the
 * player so the field stays close.
 */
export function driveAi(car, track, playerProgress, dt) {
  const lookAhead = 60 + Math.abs(car.speed) * 0.55;
  const target = track.pointAt(car.s + lookAhead);
  // Aim slightly inside on corners: cut the apex a touch. Each driver holds
  // their own line offset, so rivals do not all aim at the same point and
  // grind door-to-door the whole race.
  const apex = clamp(-target.curve * 900, -28, 28) + (car.lineOffset ?? 0);
  const aimX = target.x + target.nx * apex;
  const aimY = target.y + target.ny * apex;
  const wantAngle = Math.atan2(aimY - car.y, aimX - car.x);
  const steer = clamp(angleDiff(wantAngle, car.angle) * 2.2, -1, 1);

  // Corner speed: slow for what is coming, not for where we are. Take the
  // worst bend in the window ahead and smooth the target, so the car brakes
  // once, early, instead of stabbing the brakes every frame.
  let worstCurve = 0;
  for (let d = 80; d <= 380; d += 40) {
    worstCurve = Math.max(worstCurve, Math.abs(track.curveAhead(car.s, d)));
  }
  const rawTarget = Math.min(car.topSpeed, 620 / (1 + worstCurve * 1500)) * car.skill;
  car._smoothTarget =
    car._smoothTarget === undefined
      ? rawTarget
      : car._smoothTarget + (rawTarget - car._smoothTarget) * Math.min(1, 3 * dt);
  let targetSpeed = car._smoothTarget;
  // Rubber-band: chase when behind, cruise when far ahead.
  const gap = playerProgress - car.progress;
  if (gap > 500) targetSpeed *= 1.05;
  else if (gap < -900) targetSpeed *= 0.94;
  const throttle = car.speed < targetSpeed ? 1 : car.speed > targetSpeed + 60 ? -0.7 : 0.15;
  return { throttle, steer };
}
