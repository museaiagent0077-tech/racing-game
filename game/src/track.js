// Sunset Coast Circuit: the track shape, its sampled centreline and the
// geometry helpers every other module uses (nearest point, curvature,
// racing-line lookups). Everything here is computed once at load time from
// a short list of hand-placed control points.

export const TRACK_WIDTH = 240;
export const HALF_WIDTH = TRACK_WIDTH / 2;

// Hand-placed control points for a coastal loop: a long beach straight, a
// tight hairpin at the lighthouse, sweeping S-curves through the dunes, a
// technical infield and a fast kink back onto the straight. The loop runs
// clockwise, so the start/finish straight sits at the bottom of the map.
const CONTROL_POINTS = [
  [  620, 2180], // start/finish straight (bottom)
  [ 1500, 2220],
  [ 2380, 2160],
  [ 3180, 2050], // beach straight, gentle right
  [ 3720, 1780],
  [ 3920, 1320], // lighthouse hairpin approach
  [ 3780,  900],
  [ 3380,  660], // hairpin exit, tight left
  [ 2880,  720],
  [ 2460,  980], // dune S-curves begin
  [ 2120,  700],
  [ 1680,  560],
  [ 1240,  760], // S-curves end
  [  980, 1080],
  [ 1080, 1520], // infield technical section
  [  760, 1780],
  [  460, 1640],
  [  380, 1980], // kink back onto the straight
];

const SAMPLES_PER_SEGMENT = 36;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Sample the closed Catmull-Rom spline into a dense centreline. Each sample
// carries its position, the direction of travel and the distance along the
// loop from the start/finish line.
export function buildTrack() {
  const n = CONTROL_POINTS.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s++) {
      raw.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
    }
  }
  const count = raw.length;
  const points = raw.map(([x, y], i) => {
    const next = raw[(i + 1) % count];
    const prev = raw[(i - 1 + count) % count];
    let dx = next[0] - prev[0];
    let dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    return { x, y, dx, dy, nx: -dy, ny: dx, dist: 0 };
  });
  let total = 0;
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % count];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    a.dist = total;
    total += seg;
  }
  // Curvature at each sample: how sharply the road turns ahead, used by the
  // AI to pick cornering speeds and by the player as a braking cue.
  for (let i = 0; i < count; i++) {
    const look = 14;
    const a = points[i];
    const b = points[(i + look) % count];
    const turn = Math.atan2(b.dy, b.dx) - Math.atan2(a.dy, a.dx);
    let wrapped = turn;
    while (wrapped > Math.PI) wrapped -= 2 * Math.PI;
    while (wrapped < -Math.PI) wrapped += 2 * Math.PI;
    points[i].curve = wrapped;
  }
  return { points, count, length: total };
}

// Brute-force nearest-centreline search, seeded from the previous index so
// it stays cheap while a car moves. Returns the sample index, the signed
// lateral offset (positive = left of travel) and the distance to the line.
export function nearestOnTrack(track, x, y, hintIndex) {
  const { points, count } = track;
  let best = hintIndex | 0;
  let bestD2 = Infinity;
  // Search a window around the hint first; fall back to the whole loop when
  // the hint is stale (after a reset or a teleport).
  const search = (from, to) => {
    for (let k = from; k < to; k++) {
      const i = ((k % count) + count) % count;
      const p = points[i];
      const ddx = p.x - x;
      const ddy = p.y - y;
      const d2 = ddx * ddx + ddy * ddy;
      if (d2 < bestD2) { bestD2 = d2; best = i; }
    }
  };
  search(best - 60, best + 60);
  if (bestD2 > HALF_WIDTH * HALF_WIDTH * 9) search(0, count);
  const p = points[best];
  const lateral = (x - p.x) * p.nx + (y - p.y) * p.ny;
  return { index: best, lateral, distance: Math.sqrt(bestD2), point: p };
}

// A point on the track at a given distance along the loop, shifted sideways
// by `offset` world units. Used for grid slots, the racing line and the AI.
export function pointAtDistance(track, dist, offset) {
  const { points, count, length } = track;
  let d = ((dist % length) + length) % length;
  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (points[mid].dist <= d) lo = mid; else hi = mid - 1;
  }
  const a = points[lo];
  const b = points[(lo + 1) % count];
  const span = (b.dist - a.dist + length) % length || 1;
  const t = Math.min(1, Math.max(0, (d - a.dist) / span));
  const x = a.x + (b.x - a.x) * t + a.nx * offset;
  const y = a.y + (b.y - a.y) * t + a.ny * offset;
  const heading = Math.atan2(a.dy, a.dx);
  return { x, y, heading };
}

// Named sectors of the lap, by fraction of the loop, so the HUD can tell
// the driver which corner is coming up.
const SECTORS = [
  { until: 0.20, name: 'BEACH STRAIGHT' },
  { until: 0.42, name: 'LIGHTHOUSE HAIRPIN' },
  { until: 0.66, name: 'DUNE ESSES' },
  { until: 0.84, name: 'INFIELD' },
  { until: 1.01, name: 'FINAL KINK' },
];

export function sectorNameAt(track, index) {
  const frac = track.points[index].dist / track.length;
  for (const sector of SECTORS) {
    if (frac < sector.until) return sector.name;
  }
  return 'BEACH STRAIGHT';
}

// How fast the road allows at a sample: slow for the hairpin, quick for the
// beach straight. The AI brakes toward this; the player learns it by feel.
export function cornerSpeedAt(track, index, baseSpeed) {
  const ahead = track.points[(index + 22) % track.count];
  const sharpness = Math.abs(ahead.curve);
  if (sharpness > 0.55) return baseSpeed * 0.30;
  if (sharpness > 0.38) return baseSpeed * 0.48;
  if (sharpness > 0.22) return baseSpeed * 0.68;
  if (sharpness > 0.10) return baseSpeed * 0.85;
  return baseSpeed;
}
