// Ember Coast Grand Prix — bootstrap and game loop. Wires the modules
// together: reads the input, steps the race, plays the sounds and asks the
// renderer to paint. Also owns the demo (attract) mode used for screenshots:
// ?demo=1 lets the AI drive your car, and ?demo=1&lap=3 drops the field
// onto the final lap so the finish can be seen quickly.

import { buildTrack, nearestOnTrack, pointAtDistance, HALF_WIDTH } from './track.js';
import { updateCarPhysics, separateCars } from './car.js';
import {
  createRace, placeCarsOnGrid, startCountdown, countdownStep, beginRacing,
  updateRaceProgress, resetCarToTrack, raceTimeMs, TOTAL_LAPS,
} from './race.js';
import { createInput, readDriveInput, pressed, clickedIn, consumeClick } from './input.js';
import { createAudio, unlockAudio, setMuted, updateEngineSound, stopAllSound, playCountdownBeep, playFinishFanfare } from './audio.js';
import { createRenderer, render } from './render.js';
import { createParticles, addSkidMark, addSmokePuff, updateParticles } from './particles.js';
import { driveRival } from './rivals.js';

const canvas = document.getElementById('game');
const params = new URLSearchParams(window.location.search);
const DEMO_MODE = params.get('demo') === '1';
const DEMO_LAP = Math.max(1, Math.min(TOTAL_LAPS, Number(params.get('lap') || '1')));
const DEMO_PROGRESS = Math.max(0, Math.min(0.98, Number(params.get('prog') || '0')));

const track = buildTrack();
const race = createRace(track);
const input = createInput(canvas);
const audio = createAudio();
const renderer = createRenderer(canvas, track);
const particles = createParticles();

// Exposed for the screenshot tool: it waits until the game has painted a
// frame in the state it wants before capturing.
window.__gameReady = false;
window.__raceState = () => race.state;
window.__playerLap = () => (race.player ? race.player.lap : 0);
window.__playerSpeed = () => (race.player ? race.player.speed : 0);
window.__playerFinished = () => !!(race.player && race.player.finished);
window.__paused = () => race.paused;
window.__playerOffTrack = () => !!(race.player && race.player.offTrack);

placeCarsOnGrid(race);
centreCameraOnGrid();

function centreCameraOnGrid() {
  const p = race.player;
  renderer.camX = p.x;
  renderer.camY = p.y;
}

let lastNow = performance.now();
let lastCountdownStep = -1;
let fanfarePlayed = false;
let demoStarted = false;

function step(nowMs) {
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastNow) / 1000));
  lastNow = nowMs;

  // Global keys.
  if (pressed(input, 'KeyM')) setMuted(audio, !audio.muted);
  if (input.anyKeyPressed || input.clicked) unlockAudio(audio);

  if (race.state === 'title') {
    idleTitleCamera(nowMs, dt);
    const startClicked = clickedIn(input, 480, 340, 320, 76);
    if (startClicked || pressed(input, 'Enter', 'Space')) {
      unlockAudio(audio);
      startCountdown(race, nowMs);
      lastCountdownStep = -1;
      consumeClick(input);
    }
    if (DEMO_MODE && !demoStarted) {
      demoStarted = true;
      startCountdown(race, nowMs);
      jumpDemoToLap();
      lastCountdownStep = -1;
    }
  } else if (race.state === 'countdown') {
    const stepNow = countdownStep(race, nowMs);
    if (stepNow !== lastCountdownStep) {
      playCountdownBeep(audio, stepNow);
      lastCountdownStep = stepNow;
    }
    if (stepNow >= 3) beginRacing(race, nowMs);
  } else if (race.state === 'racing') {
    if (pressed(input, 'KeyP', 'Escape')) race.paused = !race.paused;
    if (race.paused) {
      // Freeze the car and the sound together; the frame still renders so
      // the PAUSED overlay paints over a live view of the track.
      stopAllSound(audio);
    }
    if (!race.paused) {
      race.raceClockMs = raceTimeMs(race, nowMs);
      drivePlayer(nowMs, dt);
      driveRivals(nowMs, dt);
      resolveCarCollisions();
      updateRaceProgress(race, nowMs);
      updateParticles(particles, dt);
      updateEngineSound(audio, race.player.speed, race.player.drifting, true);
      if (pressed(input, 'KeyR')) resetCarToTrack(race, race.player);
      if (race.player.finished && !fanfarePlayed) {
        fanfarePlayed = true;
        playFinishFanfare(audio);
      }
      if (race.state === 'finished') updateEngineSound(audio, 0, false, false);
    }
  } else if (race.state === 'finished') {
    updateParticles(particles, dt);
    const btn = race.resultsButton;
    const againClicked = btn ? clickedIn(input, btn.x, btn.y, btn.w, btn.h) : false;
    if (againClicked || pressed(input, 'KeyR', 'Enter')) {
      restartRace(nowMs);
    }
  }

  render(renderer, race, particles, input, nowMs);
  window.__gameReady = true;
  requestAnimationFrame(step);
}

function restartRace(nowMs) {
  placeCarsOnGrid(race);
  centreCameraOnGrid();
  fanfarePlayed = false;
  demoStarted = false;
  startCountdown(race, nowMs);
  lastCountdownStep = -1;
}

// On the title screen the camera slowly tours the circuit so the track
// itself is the backdrop.
function idleTitleCamera(nowMs, dt) {
  const t = nowMs / 26000;
  const idx = Math.floor(t * track.count) % track.count;
  const p = track.points[idx];
  renderer.camX += (p.x - renderer.camX) * Math.min(1, dt * 1.2);
  renderer.camY += (p.y - renderer.camY) * Math.min(1, dt * 1.2);
  // Keep the cars parked on the grid, engines off.
  for (const car of race.cars) {
    car.vx = 0; car.vy = 0; car.speed = 0;
  }
}

function drivePlayer(nowMs, dt) {
  const player = race.player;
  if (DEMO_MODE) {
    // The AI drives your car in demo mode, using the same brain as a rival.
    driveRival(player, { offset: -20, number: 1, aggression: 1.0, topTrim: 1.0 }, track, dt, race.cars, nowMs);
  } else {
    const drive = readDriveInput(input);
    player.throttle = drive.throttle;
    player.brake = drive.brake;
    player.steer = drive.steer;
    player.handbrake = drive.handbrake;
  }
  stepCar(player, dt);
}

function driveRivals(nowMs, dt) {
  const specs = [
    { offset: -52, number: 7, aggression: 1.00, topTrim: 0.99 },
    { offset: 46, number: 12, aggression: 0.97, topTrim: 0.97 },
    { offset: -12, number: 23, aggression: 1.02, topTrim: 1.00 },
    { offset: 74, number: 31, aggression: 0.95, topTrim: 0.96 },
    { offset: 8, number: 44, aggression: 1.03, topTrim: 1.01 },
  ];
  const rivals = race.cars.filter((c) => !c.isPlayer);
  rivals.forEach((car, i) => {
    if (car.finished) { car.throttle = 0; car.brake = 0.4; }
    else driveRival(car, specs[i], track, dt, race.cars, nowMs);
    stepCar(car, dt);
  });
}

function stepCar(car, dt) {
  const near = nearestOnTrack(track, car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  const surface = Math.abs(near.lateral) > HALF_WIDTH + 6 ? 'grass' : 'road';
  const wasDrifting = car.drifting;
  updateCarPhysics(car, dt, surface);
  // Soft walls: beyond a 260-unit runoff the track edge pushes the car
  // back and kills only the part of its velocity that points out of the
  // road, so a brush with the edge costs speed but never pins the car.
  // Inside the runoff the grass itself does the slowing.
  const wallAt = HALF_WIDTH + 260;
  if (Math.abs(near.lateral) > wallAt) {
    const p = near.point;
    const excess = Math.abs(near.lateral) - wallAt;
    const sign = Math.sign(near.lateral);
    car.x -= p.nx * sign * excess;
    car.y -= p.ny * sign * excess;
    const outwardX = p.nx * sign;
    const outwardY = p.ny * sign;
    const outwardSpeed = car.vx * outwardX + car.vy * outwardY;
    if (outwardSpeed > 0) {
      car.vx -= outwardX * outwardSpeed * 1.4;
      car.vy -= outwardY * outwardSpeed * 1.4;
    }
    if (car.speed > 200 && Math.random() < 0.5) {
      addSmokePuff(particles, car.x, car.y, 'rgba(200, 190, 160, A)', false);
    }
  }
  if (car.drifting) {
    addSkidMark(particles, car);
    if (car.smokeTimer <= 0) {
      car.smokeTimer = 0.05;
      addSmokePuff(particles, car.x - Math.cos(car.heading) * 18, car.y - Math.sin(car.heading) * 18, 'rgba(235, 235, 235, A)', true);
    }
  } else if (!car.offTrack && wasDrifting) {
    car.smokeTimer = 0;
  }
  if (car.offTrack && car.speed > 240) {
    addSmokePuff(particles, car.x, car.y, 'rgba(190, 175, 120, A)', false);
  }
}

function resolveCarCollisions() {
  const cars = race.cars;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      separateCars(cars[i], cars[j]);
    }
  }
}

// Demo mode only: put the field on the requested lap, near the requested
// point of the lap, so a finish-line screenshot needs no full race.
function jumpDemoToLap() {
  if (DEMO_LAP <= 1 && DEMO_PROGRESS <= 0) return;
  const lapDist = track.length * DEMO_PROGRESS;
  race.cars.forEach((car, i) => {
    const spot = pointAtDistance(track, lapDist - i * 30, (i % 2 === 0 ? -55 : 55));
    car.x = spot.x;
    car.y = spot.y;
    car.heading = spot.heading;
    car.lap = DEMO_LAP;
    car.checkpoints = DEMO_PROGRESS > 0.75 ? 3 : DEMO_PROGRESS > 0.5 ? 2 : DEMO_PROGRESS > 0.25 ? 1 : 0;
    car.lapStartTime = performance.now();
  });
  centreCameraOnGrid();
}

requestAnimationFrame(step);
