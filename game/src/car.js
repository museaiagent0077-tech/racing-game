// One racing car: its state and its arcade physics. The model is a simple
// velocity-vector car — the body points where it is heading, the velocity
// lags behind it when you slide — which gives drift you can feel without a
// full tyre simulation.

export const CAR_LENGTH = 46;
export const CAR_WIDTH = 24;

export const ENGINE_ACCEL = 980;    // world units / s^2 at full throttle
export const BRAKE_DECEL = 1500;
export const REVERSE_ACCEL = 520;
export const TOP_SPEED = 960;       // world units / s (~250 km/h on the HUD)
export const OFFTRACK_TOP_SPEED = 380;
export const STEER_RATE = 2.55;     // rad / s at low speed, eased off as speed rises

// World units per second -> the km/h number on the speedometer.
export function speedKmh(speed) {
  return Math.round(speed * 0.26);
}

export function createCar(spec) {
  return {
    name: spec.name,
    color: spec.color,
    accent: spec.accent,
    stripe: spec.stripe,
    number: spec.number,
    isPlayer: !!spec.isPlayer,
    // Pose and motion.
    x: spec.x, y: spec.y,
    heading: spec.heading,
    vx: 0, vy: 0,
    speed: 0,
    // Driving inputs, set every frame by the player or the AI.
    throttle: 0, brake: 0, steer: 0, handbrake: false,
    // Track position, refreshed by the race module.
    trackIndex: 0,
    lateral: 0,
    offTrack: false,
    drifting: false,
    // Race bookkeeping.
    lap: 1,
    progress: 0,
    bestProgress: 0,
    checkpoints: 0,
    lapStartTime: 0,
    lastLapMs: 0,
    bestLapMs: 0,
    finishTimeMs: 0,
    finished: false,
    position: 0,
    // Visual state.
    steerVisual: 0,
    smokeTimer: 0,
  };
}

// Advance one car by dt seconds. `surface` tells us whether the car is on
// asphalt (grip) or off it (grass/sand: loose and slow).
export function updateCarPhysics(car, dt, surface) {
  const onRoad = surface === 'road';
  const forwardX = Math.cos(car.heading);
  const forwardY = Math.sin(car.heading);
  const rightX = -forwardY;
  const rightY = forwardX;

  // Split velocity into forward and sideways parts; the sideways part is
  // what grip eats away every frame, and the handbrake eats much less of.
  let forwardSpeed = car.vx * forwardX + car.vy * forwardY;
  let lateralSpeed = car.vx * rightX + car.vy * rightY;

  const grip = car.handbrake ? 2.2 : (onRoad ? 9.5 : 5.0);
  lateralSpeed *= Math.exp(-grip * dt);

  // Throttle, brake and reverse along the car's heading.
  if (car.throttle > 0) {
    const top = onRoad ? TOP_SPEED : OFFTRACK_TOP_SPEED;
    const pull = ENGINE_ACCEL * (1 - Math.max(0, forwardSpeed) / (top * 1.12));
    forwardSpeed += Math.max(0, pull) * car.throttle * dt;
  }
  if (car.brake > 0) {
    if (forwardSpeed > 30) forwardSpeed -= BRAKE_DECEL * car.brake * dt;
    else forwardSpeed -= REVERSE_ACCEL * car.brake * dt;
  }
  // Drag and rolling resistance, stronger off the road.
  const drag = onRoad ? 0.12 : 0.55;
  forwardSpeed *= Math.exp(-drag * dt);
  if (forwardSpeed < 0 && car.throttle <= 0) forwardSpeed = Math.min(0, forwardSpeed + 320 * dt);
  const cap = onRoad ? TOP_SPEED * 1.05 : OFFTRACK_TOP_SPEED;
  forwardSpeed = Math.max(-260, Math.min(cap, forwardSpeed));

  // Steering bites harder at low speed and washes out at the top end, so
  // fast corners need an early lift instead of a late yank.
  const speedFactor = 1 / (1 + Math.max(0, Math.abs(forwardSpeed)) / 520);
  const steerAuthority = STEER_RATE * (0.35 + 0.65 * speedFactor);
  const driftBoost = car.handbrake ? 1.65 : 1;
  car.heading += car.steer * steerAuthority * driftBoost * dt * Math.sign(forwardSpeed || 1);
  car.steerVisual += (car.steer - car.steerVisual) * Math.min(1, dt * 10);

  car.vx = forwardX * forwardSpeed + rightX * lateralSpeed;
  car.vy = forwardY * forwardSpeed + rightY * lateralSpeed;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);

  // Drifting reads as speed plus slide: sideways velocity while moving fast.
  car.drifting = car.handbrake && car.speed > 260 && Math.abs(lateralSpeed) > 60;
  car.smokeTimer -= dt;
}

// Keep two cars from occupying the same paint: push them apart along the
// line between their centres and trade a little of their velocity.
export function separateCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const minDist = CAR_LENGTH * 0.82;
  if (dist >= minDist || dist < 0.001) return;
  const push = (minDist - dist) / 2;
  const nx = dx / dist;
  const ny = dy / dist;
  a.x -= nx * push; a.y -= ny * push;
  b.x += nx * push; b.y += ny * push;
  const swap = 0.35;
  const avx = a.vx; const avy = a.vy;
  a.vx = a.vx * (1 - swap) + b.vx * swap;
  a.vy = a.vy * (1 - swap) + b.vy * swap;
  b.vx = b.vx * (1 - swap) + avx * swap;
  b.vy = b.vy * (1 - swap) + avy * swap;
}
