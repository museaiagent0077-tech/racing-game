// The race itself: states (title, countdown, racing, finished), the grid,
// lap and checkpoint bookkeeping, positions and the clock. It owns no
// drawing and no input — it only answers "what is happening right now".

import { createCar } from './car.js';
import { nearestOnTrack, pointAtDistance, HALF_WIDTH } from './track.js';
import { rivalSpecs } from './rivals.js';

export const TOTAL_LAPS = 3;
export const COUNTDOWN_MS = 3200; // 3-2-1-GO, 800 ms a light

const CHECKPOINT_FRACTIONS = [0.25, 0.5, 0.75];

export const PLAYER_SPEC = {
  name: 'YOU', color: '#ff6b1a', accent: '#b73e00', stripe: '#fff3e0', number: 1, offset: 0,
  isPlayer: true,
};

export function formatTime(ms) {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return '--:--.---';
  const total = Math.max(0, Math.floor(ms));
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export function createRace(track) {
  return {
    track,
    state: 'title', // title | countdown | racing | finished
    cars: [],
    countdownStartMs: 0,
    raceStartMs: 0,
    raceClockMs: 0,
    player: null,
    winner: null,
    paused: false,
    results: [],
    message: '',
    messageUntilMs: 0,
  };
}

// Line the six cars up on the grid behind the start/finish line: two rows,
// the player at the back of the front row so the opening lap is a fight.
export function placeCarsOnGrid(race) {
  const track = race.track;
  const specs = [PLAYER_SPEC, ...rivalSpecs()];
  const cars = [];
  const slots = [
    { dist: -70, offset: -55 }, { dist: -70, offset: 55 },
    { dist: -150, offset: -55 }, { dist: -150, offset: 55 },
    { dist: -230, offset: -55 }, { dist: -230, offset: 55 },
  ];
  // Player starts P2; rivals fill the rest by their aggression order.
  const order = [0, 1, 3, 2, 5, 4];
  for (let i = 0; i < 6; i++) {
    const spec = specs[order[i]];
    const slot = slots[i];
    const spot = pointAtDistance(track, slot.dist, slot.offset);
    const car = createCar({ ...spec, x: spot.x, y: spot.y, heading: spot.heading });
    car.trackIndex = nearestOnTrack(track, car.x, car.y, 0).index;
    // Grid position until the race starts re-sorting by progress.
    car.position = i + 1;
    cars.push(car);
  }
  race.cars = cars;
  race.player = cars.find((c) => c.isPlayer);
  return cars;
}

export function startCountdown(race, nowMs) {
  race.state = 'countdown';
  race.countdownStartMs = nowMs;
  race.raceClockMs = 0;
  race.message = '';
  race.winner = null;
  race.results = [];
  race.paused = false;
  for (const car of race.cars) {
    car.lap = 1; car.progress = 0; car.bestProgress = 0; car.checkpoints = 0;
    car.vx = 0; car.vy = 0; car.speed = 0;
    car.throttle = 0; car.brake = 0; car.steer = 0; car.handbrake = false;
    car.finished = false; car.finishTimeMs = 0; car.bestLapMs = 0; car.lastLapMs = 0;
    car.lapStartTime = 0;
  }
}

// Which countdown light is lit: 0, 1, 2, then 3 means GO.
export function countdownStep(race, nowMs) {
  const elapsed = nowMs - race.countdownStartMs;
  if (elapsed < 800) return 0;
  if (elapsed < 1600) return 1;
  if (elapsed < 2400) return 2;
  return 3;
}

export function beginRacing(race, nowMs) {
  race.state = 'racing';
  race.raceStartMs = nowMs;
  for (const car of race.cars) car.lapStartTime = nowMs;
}

// Refresh every car's track position, lap count and race progress. A lap
// counts only when the car crossed all three checkpoints first, so cutting
// the infield can never steal a lap.
export function updateRaceProgress(race, nowMs) {
  const track = race.track;
  for (const car of race.cars) {
    if (car.finished) continue;
    const near = nearestOnTrack(track, car.x, car.y, car.trackIndex);
    const prevIndex = car.trackIndex;
    car.trackIndex = near.index;
    car.lateral = near.lateral;
    car.offTrack = Math.abs(near.lateral) > HALF_WIDTH + 6;

    const frac = track.points[near.index].dist / track.length;
    const nextCheckpoint = CHECKPOINT_FRACTIONS[car.checkpoints];
    // Only count a checkpoint in the quarter of the lap just after it, so
    // the grid (which sits at frac ~0.99) can never collect them for free.
    if (nextCheckpoint !== undefined && frac >= nextCheckpoint && frac < nextCheckpoint + 0.25) {
      car.checkpoints++;
    }
    // Crossed the start/finish line (index wrapped around the loop).
    if (prevIndex > track.count * 0.85 && near.index < track.count * 0.15) {
      if (car.checkpoints >= CHECKPOINT_FRACTIONS.length) {
        const lapMs = nowMs - car.lapStartTime;
        car.lastLapMs = lapMs;
        if (!car.bestLapMs || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
        car.lapStartTime = nowMs;
        car.checkpoints = 0;
        if (car.lap >= TOTAL_LAPS) {
          car.finished = true;
          car.finishTimeMs = nowMs - race.raceStartMs;
        } else {
          car.lap++;
        }
      } else {
        // Crossed the line without the checkpoints: wrong way or a cut.
        car.checkpoints = 0;
      }
    }
    // Total race progress for the standings: laps done plus position on lap.
    // On lap 1 the grid sits behind the line (dist near the loop's end), so
    // measure those cars as negative progress — otherwise the back of the
    // grid would wrongly outrank the front before the lights go out.
    let relDist = track.points[near.index].dist;
    if (car.lap === 1 && car.checkpoints === 0 && relDist > track.length * 0.5) {
      relDist -= track.length;
    }
    car.progress = (car.finished ? TOTAL_LAPS : car.lap - 1) * track.length + relDist;
    if (car.progress > (car.bestProgress || 0)) car.bestProgress = car.progress;
  }

  // Positions, best first: finished cars by their finish time, the rest by
  // progress. A car that crossed the line first stays ahead of one that
  // crossed it later, whatever its sample distance past the line was.
  const ordered = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  ordered.forEach((car, i) => { car.position = i + 1; });

  // Wrong-way warning for the player: progress falling well behind the
  // furthest point it has ever reached on this lap.
  const player = race.player;
  if (player && !player.finished && race.raceClockMs > 5000) {
    if (player.bestProgress - player.progress > track.length * 0.02) {
      race.message = 'WRONG WAY — TURN AROUND';
      race.messageUntilMs = nowMs + 1200;
    }
  }

  if (race.cars.every((c) => c.finished)) {
    finishRace(race);
  } else if (race.player && race.player.finished && !race.winner) {
    race.winner = race.player;
  }
}

function finishRace(race) {
  race.state = 'finished';
  race.results = [...race.cars].sort((a, b) => {
    if (a.finishTimeMs && b.finishTimeMs) return a.finishTimeMs - b.finishTimeMs;
    return b.progress - a.progress;
  });
}

// Put a spun-out car back on the road just behind where it left it.
export function resetCarToTrack(race, car) {
  const spot = pointAtDistance(race.track, race.track.points[car.trackIndex].dist, 0);
  car.x = spot.x;
  car.y = spot.y;
  car.heading = spot.heading;
  car.vx = 0; car.vy = 0; car.speed = 0;
}

export function raceTimeMs(race, nowMs) {
  return race.state === 'racing' || race.state === 'finished'
    ? nowMs - race.raceStartMs
    : 0;
}
