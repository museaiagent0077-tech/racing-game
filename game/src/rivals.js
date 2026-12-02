// The five AI rivals. Each one chases a point on the racing line a little
// way ahead of itself, brakes for corners the way the track tells it to,
// and rubber-bands gently so the field stays close for the whole race —
// ahead cars ease off, trailing cars find a little extra pace.

import { cornerSpeedAt, pointAtDistance } from './track.js';

// Per-driver character: a lateral offset from the racing line (so the cars
// spread across the road), a touch of aggression and a top-speed trim.
const RIVALS = [
  { name: 'VEX',   color: '#19b8a6', accent: '#0d7a6e', stripe: '#e8fff9', number: 7,  offset: -52, aggression: 1.00, topTrim: 0.99 },
  { name: 'JUNO',  color: '#8b5cf6', accent: '#5b34b8', stripe: '#f1eaff', number: 12, offset: 46,  aggression: 0.97, topTrim: 0.97 },
  { name: 'MOSS',  color: '#4ade80', accent: '#1f9d4d', stripe: '#0c2b16', number: 23, offset: -12, aggression: 1.02, topTrim: 1.00 },
  { name: 'ASH',   color: '#94a3b8', accent: '#5b6b80', stripe: '#1e293b', number: 31, offset: 74,  aggression: 0.95, topTrim: 0.96 },
  { name: 'RIO',   color: '#facc15', accent: '#b45309', stripe: '#451a03', number: 44, offset: 8,   aggression: 1.03, topTrim: 1.01 },
];

export function rivalSpecs() {
  return RIVALS.map((r) => ({ ...r }));
}

// How far ahead of the car the driver looks, in world units: further when
// fast, so braking starts before the corner instead of inside it.
function lookAheadDistance(speed) {
  return 170 + speed * 0.42;
}

// One AI decision per frame: set throttle, brake, steering and handbrake on
// the car. `field` is every car, used only for the rubber-band.
export function driveRival(car, spec, track, dt, field, raceClockMs) {
  const speed = car.speed;
  const look = lookAheadDistance(speed);
  const aheadDist = track.points[car.trackIndex].dist + look;
  const target = pointAtDistance(track, aheadDist, spec.offset * 0.6);

  // Steer toward the look-ahead point.
  const desired = Math.atan2(target.y - car.y, target.x - car.x);
  let diff = desired - car.heading;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  car.steer = steer;

  // Pick a target speed from the corner ahead, then brake or floor it.
  const cornerLimit = cornerSpeedAt(track, car.trackIndex, 940) * spec.topTrim;
  let targetSpeed = cornerLimit;
  // Rubber-band: a rival a lap-position behind the player gains up to 7%,
  // one ahead of the player loses up to 5%. The field stays close.
  const player = field.find((c) => c.isPlayer);
  if (player && !player.finished) {
    const gap = player.progress - car.progress;
    if (gap > 0) targetSpeed *= 1 + Math.min(0.07, gap * 0.000012);
    else targetSpeed *= 1 - Math.min(0.05, -gap * 0.000008);
    // A rival that has fallen a long way back gets a bigger catch-up push
    // so a single mistake cannot end its race.
    if (gap > 900) targetSpeed *= 1.06;
  }
  // The leaders bunch up on the straights so nobody runs away early.
  if (car.position === 1 && speed > 700) targetSpeed *= 0.985;

  if (speed < targetSpeed) {
    car.throttle = 1;
    car.brake = 0;
  } else {
    car.throttle = 0;
    car.brake = speed > targetSpeed + 60 ? 1 : 0.35;
  }

  // A sharp turn taken too fast: dab the handbrake to rotate the car.
  car.handbrake = Math.abs(diff) > 0.85 && speed > 420;

  // Gentle wobble so rivals do not look glued to a rail.
  car.steer += Math.sin(raceClockMs / 900 + spec.number) * 0.03;
}
