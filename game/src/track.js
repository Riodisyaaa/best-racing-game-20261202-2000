// track.js — the Ember Circuit: a closed-loop track built from a Catmull-Rom
// spline through control points, sampled into a centerline with edges, lengths
// and curvature. Everything the cars and the renderer need to know about the
// road lives here: nearest-point lookup, progress along the lap, off-track
// tests and corner labels.

export const TRACK_HALF_WIDTH = 95;

// Control points of the circuit, in world pixels. The loop runs clockwise:
// down the west side, across the north, down the east with a dent, home
// along the south. No two segments cross.
const CONTROL_POINTS = [
  [620, 1680],
  [420, 1080],
  [560, 520],
  [1180, 330],
  [1880, 390],
  [2260, 820],
  [2130, 1150],
  [2420, 1620],
  [1920, 1920],
  [1120, 1860],
];

const SAMPLES_PER_SEGMENT = 26;

// Named corners, placed by fraction of lap distance. Drawn on the track so
// the circuit has a shape you can remember and talk about.
export const CORNER_LABELS = [
  { at: 0.07, name: 'Ember Bend' },
  { at: 0.3, name: 'The Sweeper' },
  { at: 0.55, name: 'The Dent' },
  { at: 0.79, name: 'Carousel' },
];

/** One Catmull-Rom point on the closed loop between p1 and p2. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const x =
    0.5 *
    (2 * p1[0] +
      (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const y =
    0.5 *
    (2 * p1[1] +
      (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return { x, y };
}

/** Sample the closed Catmull-Rom loop into evenly spaced-ish centerline points. */
function sampleCenterline() {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let k = 0; k < SAMPLES_PER_SEGMENT; k++) {
      out.push(catmullRom(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT));
    }
  }
  return out;
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** The circuit: centerline samples, edges, cumulative length, curvature. */
export class Track {
  constructor() {
    this.halfWidth = TRACK_HALF_WIDTH;
    const raw = sampleCenterline();
    const n = raw.length;
    this.samples = raw.map((p, i) => {
      const prev = raw[(i - 1 + n) % n];
      const next = raw[(i + 1) % n];
      const tx = next.x - prev.x;
      const ty = next.y - prev.y;
      const len = Math.hypot(tx, ty) || 1;
      const nx = -ty / len;
      const ny = tx / len;
      return {
        x: p.x,
        y: p.y,
        // Unit tangent and left normal.
        tx: tx / len,
        ty: ty / len,
        nx,
        ny,
        angle: Math.atan2(ty, tx),
        leftX: p.x + nx * this.halfWidth,
        leftY: p.y + ny * this.halfWidth,
        rightX: p.x - nx * this.halfWidth,
        rightY: p.y - ny * this.halfWidth,
        s: 0,
        curve: 0,
      };
    });
    // Cumulative distance along the loop.
    let total = 0;
    for (let i = 0; i < n; i++) {
      this.samples[i].s = total;
      total += dist(this.samples[i], this.samples[(i + 1) % n]);
    }
    this.length = total;
    // Curvature: how much the heading turns per metre, smoothed. Positive
    // means a left-hander. AI braking and kerb painting both read this.
    for (let i = 0; i < n; i++) {
      const a0 = this.samples[(i - 3 + n) % n].angle;
      const a1 = this.samples[(i + 3) % n].angle;
      let d = a1 - a0;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      // Arc length from the sample 3 behind to the sample 3 ahead, wrapping
      // around the start/finish line (s jumps from ~length back to ~0 there).
      let seg = this.samples[(i + 3) % n].s - this.samples[(i - 3 + n) % n].s;
      if (seg <= 0) seg += this.length;
      this.samples[i].curve = d / Math.max(1, seg);
    }
    // World bounds, for the camera and the decoration scatter.
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const s of this.samples) {
      minX = Math.min(minX, s.leftX, s.rightX);
      minY = Math.min(minY, s.leftY, s.rightY);
      maxX = Math.max(maxX, s.leftX, s.rightX);
      maxY = Math.max(maxY, s.leftY, s.rightY);
    }
    this.bounds = { minX, minY, maxX, maxY };
  }

  /** Wrap a distance into [0, length). */
  wrap(s) {
    let v = s % this.length;
    if (v < 0) v += this.length;
    return v;
  }

  /** Centerline point (interpolated) at distance s along the lap. */
  pointAt(s) {
    const w = this.wrap(s);
    const n = this.samples.length;
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.samples[mid].s <= w) lo = mid;
      else hi = mid - 1;
    }
    const a = this.samples[lo];
    const b = this.samples[(lo + 1) % n];
    const segLen = b.s > a.s ? b.s - a.s : this.length - a.s + b.s;
    const t = segLen > 0 ? (w - a.s) / segLen : 0;
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      angle: a.angle,
      curve: a.curve,
      nx: a.nx,
      ny: a.ny,
    };
  }

  /** Curvature a little ahead of s, for braking decisions. */
  curveAhead(s, ahead) {
    return this.pointAt(s + ahead).curve;
  }

  /** Nearest centerline sample to a world point. */
  nearest(x, y) {
    let best = 0;
    let bestD = Infinity;
    const n = this.samples.length;
    for (let i = 0; i < n; i++) {
      const dx = this.samples[i].x - x;
      const dy = this.samples[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    const p = this.samples[best];
    // Signed lateral offset: positive means left of the centerline.
    const lateral = (x - p.x) * p.nx + (y - p.y) * p.ny;
    return { index: best, s: p.s, dist: Math.sqrt(bestD), lateral };
  }

  /** True when a world point is off the asphalt (past the white edge line). */
  isOffTrack(x, y) {
    return this.nearest(x, y).dist > this.halfWidth - 6;
  }

  /** Distance from the centerline, for slowdown strength and rumble. */
  offTrackDepth(x, y) {
    const near = this.nearest(x, y);
    return Math.max(0, near.dist - (this.halfWidth - 6));
  }
}
