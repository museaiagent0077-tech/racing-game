// All drawing: the world (grass, beach, track, kerbs, grandstands), the
// cars, the particles and the HUD (lap, position, speed, times, minimap)
// plus the title, countdown and results screens. Nothing here changes game
// state — it only paints what race.js and the cars already decided.

import { HALF_WIDTH, sectorNameAt } from './track.js';
import { CAR_LENGTH, CAR_WIDTH, speedKmh } from './car.js';
import { TOTAL_LAPS, formatTime } from './race.js';
import { drawParticles } from './particles.js';

const VIEW_W = 1280;
const VIEW_H = 720;

// Decorations scattered beside the road, placed once so the scenery never
// jumps: palm trees, dunes, grandstand blocks and the lighthouse.
function buildScenery(track) {
  const rng = mulberry32(20261202);
  const trees = [];
  const dunes = [];
  for (let i = 0; i < 130; i++) {
    const p = track.points[Math.floor(rng() * track.count)];
    const side = rng() > 0.5 ? 1 : -1;
    const off = HALF_WIDTH + 90 + rng() * 420;
    trees.push({ x: p.x + p.nx * side * off, y: p.y + p.ny * side * off, r: 16 + rng() * 22, shade: rng() });
  }
  for (let i = 0; i < 46; i++) {
    const p = track.points[Math.floor(rng() * track.count)];
    const side = rng() > 0.5 ? 1 : -1;
    const off = HALF_WIDTH + 160 + rng() * 500;
    dunes.push({ x: p.x + p.nx * side * off, y: p.y + p.ny * side * off, r: 60 + rng() * 130 });
  }
  return { trees, dunes };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRenderer(canvas, track) {
  return {
    ctx: canvas.getContext('2d'),
    track,
    scenery: buildScenery(track),
    zoom: 0.52,
    camX: 0,
    camY: 0,
  };
}

function drawTrack(ctx, track, scenery) {
  const { points, count } = track;
  // Asphalt ribbon.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < count; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.strokeStyle = '#3a3f4a';
  ctx.lineWidth = HALF_WIDTH * 2;
  ctx.stroke();
  // Red/white kerbs on both edges.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i < count; i += 2) {
      const p = points[i];
      const ex = p.x + p.nx * side * HALF_WIDTH;
      const ey = p.y + p.ny * side * HALF_WIDTH;
      if (i === 0) ctx.moveTo(ex, ey); else ctx.lineTo(ex, ey);
    }
    ctx.closePath();
    ctx.strokeStyle = side < 0 ? '#e8e8e8' : '#d23b2e';
    ctx.lineWidth = 14;
    ctx.setLineDash([46, 46]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Centre dashes.
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < count; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 5;
  ctx.setLineDash([34, 52]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Start/finish line: a checkered band across the road at sample 0.
  const s = points[0];
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(Math.atan2(s.dy, s.dx));
  const rows = 2;
  const cols = 8;
  const cellW = HALF_WIDTH * 2 / cols;
  const cellH = 12;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f5f5';
      ctx.fillRect(-HALF_WIDTH + c * cellW, -8 + r * cellH, cellW, cellH);
    }
  }
  ctx.restore();

  // Dunes and palms beside the road.
  for (const d of scenery.dunes) {
    ctx.fillStyle = 'rgba(214, 186, 120, 0.5)';
    ctx.beginPath();
    ctx.ellipse(d.x, d.y, d.r, d.r * 0.55, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const t of scenery.trees) {
    ctx.fillStyle = t.shade > 0.5 ? '#1d6b34' : '#2a8a44';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.beginPath();
    ctx.arc(t.x - t.r * 0.3, t.y - t.r * 0.3, t.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
  // The lighthouse at the hairpin (top-right of the map).
  const lh = track.points[Math.floor(track.count * 0.20)];
  ctx.save();
  ctx.translate(lh.x + lh.nx * (HALF_WIDTH + 150), lh.y + lh.ny * (HALF_WIDTH + 150));
  ctx.fillStyle = '#f3ede0';
  ctx.fillRect(-16, -70, 32, 70);
  ctx.fillStyle = '#d23b2e';
  ctx.fillRect(-16, -70, 32, 14);
  ctx.fillRect(-16, -40, 32, 12);
  ctx.fillStyle = '#22303e';
  ctx.fillRect(-10, -88, 20, 18);
  ctx.fillStyle = 'rgba(255, 240, 160, 0.75)';
  ctx.beginPath();
  ctx.arc(0, -79, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Grandstands along the start straight.
  const gs = track.points[4];
  ctx.save();
  ctx.translate(gs.x + gs.nx * (HALF_WIDTH + 130), gs.y + gs.ny * (HALF_WIDTH + 130));
  ctx.rotate(Math.atan2(gs.dy, gs.dx));
  for (let row = 0; row < 4; row++) {
    ctx.fillStyle = ['#e2583e', '#f2f2f2', '#2e6fb0', '#f2c14e'][row];
    ctx.fillRect(-170, -58 + row * 30, 340, 24);
  }
  ctx.fillStyle = '#5b4636';
  ctx.fillRect(-180, 62, 360, 14);
  ctx.restore();
}

function drawCar(ctx, car, isPlayer, timeMs) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.heading);
  // Shadow.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
  ctx.beginPath();
  ctx.ellipse(2, 5, CAR_LENGTH * 0.55, CAR_WIDTH * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  // Body: a rounded wedge, wider at the back, with a nose that reads at a glance.
  ctx.fillStyle = car.accent;
  roundRect(ctx, -CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 9);
  ctx.fill();
  ctx.fillStyle = car.color;
  roundRect(ctx, -CAR_LENGTH / 2 + 3, -CAR_WIDTH / 2 + 3, CAR_LENGTH - 6, CAR_WIDTH - 6, 7);
  ctx.fill();
  // Racing stripe and number.
  ctx.fillStyle = car.stripe;
  ctx.fillRect(-6, -CAR_WIDTH / 2 + 3, 9, CAR_WIDTH - 6);
  ctx.fillStyle = car.accent;
  ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), -CAR_LENGTH / 2 + 11, 0);
  // Windshield, rear wing and headlights.
  ctx.fillStyle = 'rgba(20, 30, 44, 0.85)';
  ctx.fillRect(2, -CAR_WIDTH / 2 + 5, 12, CAR_WIDTH - 10);
  ctx.fillStyle = car.accent;
  ctx.fillRect(-CAR_LENGTH / 2 - 3, -CAR_WIDTH / 2 - 2, 6, CAR_WIDTH + 4);
  ctx.fillStyle = '#fff6c9';
  ctx.fillRect(CAR_LENGTH / 2 - 3, -CAR_WIDTH / 2 + 4, 3, 5);
  ctx.fillRect(CAR_LENGTH / 2 - 3, CAR_WIDTH / 2 - 9, 3, 5);
  // Front wheels show the steering angle.
  ctx.fillStyle = '#14181f';
  const steerAngle = car.steerVisual * 0.45;
  for (const [wx, wy] of [[14, -CAR_WIDTH / 2], [14, CAR_WIDTH / 2], [-14, -CAR_WIDTH / 2], [-14, CAR_WIDTH / 2]]) {
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(wx > 0 ? steerAngle : 0);
    ctx.fillRect(-7, -4, 14, 8);
    ctx.restore();
  }
  ctx.restore();
  // Player marker: a floating arrow so your car is never lost in the pack.
  if (isPlayer) {
    const bob = Math.sin(timeMs / 240) * 4;
    ctx.save();
    ctx.translate(car.x, car.y - 44 + bob);
    ctx.fillStyle = '#ffd23e';
    ctx.strokeStyle = '#7a4d00';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(-11, -6);
    ctx.lineTo(11, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawMinimap(ctx, race, x, y, w, h) {
  const { points, count } = race.track;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const scale = Math.min(w / (maxX - minX), h / (maxY - minY)) * 0.92;
  const ox = x + (w - (maxX - minX) * scale) / 2;
  const oy = y + (h - (maxY - minY) * scale) / 2;
  const map = (px, py) => [ox + (px - minX) * scale, oy + (py - minY) * scale];
  ctx.save();
  ctx.fillStyle = 'rgba(8, 14, 26, 0.72)';
  roundRect(ctx, x - 8, y - 8, w + 16, h + 16, 10);
  ctx.fill();
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const [mx, my] = map(points[i].x, points[i].y);
    if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
  }
  ctx.closePath();
  ctx.strokeStyle = '#c8ccd4';
  ctx.lineWidth = 5;
  ctx.stroke();
  for (const car of race.cars) {
    const [mx, my] = map(car.x, car.y);
    ctx.fillStyle = car.isPlayer ? '#ffd23e' : car.color;
    ctx.beginPath();
    ctx.arc(mx, my, car.isPlayer ? 6 : 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(8, 14, 26, 0.72)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
}

export function render(renderer, race, particles, input, nowMs) {
  const { ctx, track } = renderer;
  const player = race.player;
  // Camera follows the player, looking a little way ahead of the car.
  if (player) {
    const lookX = player.x + Math.cos(player.heading) * 120;
    const lookY = player.y + Math.sin(player.heading) * 120;
    renderer.camX += (lookX - renderer.camX) * 0.12;
    renderer.camY += (lookY - renderer.camY) * 0.12;
  }
  const zoom = renderer.zoom;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // Grass base with a mown checkerboard, plus the sandy beach band on the
  // right-hand side of the map.
  ctx.fillStyle = '#3d8a44';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.translate(VIEW_W / 2 - renderer.camX * zoom, VIEW_H / 2 - renderer.camY * zoom);
  ctx.scale(zoom, zoom);
  ctx.fillStyle = '#2f7a3d';
  const tile = 460;
  const startX = Math.floor((renderer.camX - VIEW_W / 2 / zoom) / tile) * tile;
  const startY = Math.floor((renderer.camY - VIEW_H / 2 / zoom) / tile) * tile;
  for (let gx = startX; gx < renderer.camX + VIEW_W / zoom; gx += tile) {
    for (let gy = startY; gy < renderer.camY + VIEW_H / zoom; gy += tile) {
      if (((gx + gy) / tile) % 2 === 0) ctx.fillRect(gx, gy, tile, tile);
    }
  }
  ctx.fillStyle = '#d9c07a';
  ctx.fillRect(3450, 500, 700, 1900);
  ctx.fillStyle = '#4d8fc9';
  ctx.fillRect(4150, 500, 700, 1900);

  drawTrack(ctx, track, renderer.scenery);
  drawParticles(ctx, particles);
  const ordered = [...race.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const car of ordered) drawCar(ctx, car, car.isPlayer, nowMs);
  ctx.restore();

  // ---- HUD (screen space) ----
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (race.state === 'racing' || race.state === 'countdown' || race.state === 'finished') {
    drawHud(ctx, race, nowMs);
  }
  if (race.state === 'title') drawTitle(ctx, race, input, nowMs);
  if (race.state === 'countdown') drawCountdown(ctx, race, nowMs);
  if (race.state === 'finished') drawResults(ctx, race, input);
  if (race.paused && race.state === 'racing') {
    ctx.fillStyle = 'rgba(5, 8, 16, 0.6)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2 - 10);
    ctx.font = '20px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#c8d2e0';
    ctx.fillText('Press P to keep racing', VIEW_W / 2, VIEW_H / 2 + 32);
  }
  if (race.message && nowMs < race.messageUntilMs) {
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 30px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(race.message, VIEW_W / 2, 150);
  }
}

function drawHud(ctx, race, nowMs) {
  const player = race.player;
  // Lap + position, top left.
  panel(ctx, 18, 16, 250, 92);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = 'bold 34px "Trebuchet MS", sans-serif';
  ctx.fillText(`LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 36, 56);
  ctx.font = 'bold 26px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#ffd23e';
  ctx.fillText(`P${player.position} / 6`, 36, 92);
  // Race clock + best lap, top centre.
  panel(ctx, VIEW_W / 2 - 150, 16, 300, 92);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px "Trebuchet MS", sans-serif';
  const clock = race.state === 'finished'
    ? player.finishTimeMs
    : race.state === 'racing' ? nowMs - race.raceStartMs : 0;
  ctx.fillText(formatTime(clock), VIEW_W / 2, 52);
  ctx.font = '17px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#9fb4cc';
  ctx.fillText(`BEST LAP  ${formatTime(player.bestLapMs)}`, VIEW_W / 2, 82);
  ctx.fillText(`LAST LAP  ${formatTime(player.lastLapMs)}`, VIEW_W / 2, 100);
  // Speed, bottom right — big, because speed is the point.
  panel(ctx, VIEW_W - 218, VIEW_H - 118, 200, 100);
  ctx.textAlign = 'right';
  ctx.fillStyle = player.offTrack ? '#ff9d5c' : '#ffffff';
  ctx.font = 'bold 56px "Trebuchet MS", sans-serif';
  ctx.fillText(String(speedKmh(player.speed)), VIEW_W - 96, VIEW_H - 52);
  ctx.font = 'bold 20px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#9fb4cc';
  ctx.fillText('km/h', VIEW_W - 34, VIEW_H - 52);
  if (player.drifting) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 20px "Trebuchet MS", sans-serif';
    ctx.fillText('DRIFT!', VIEW_W - 118, VIEW_H - 128);
  }
  if (player.offTrack) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff9d5c';
    ctx.font = 'bold 20px "Trebuchet MS", sans-serif';
    ctx.fillText('OFF TRACK', VIEW_W - 118, VIEW_H - 128);
  }
  // Minimap, bottom left, with the sector the player is in named above it.
  drawMinimap(ctx, race, 34, VIEW_H - 168, 200, 140);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e6ecf3';
  ctx.font = 'bold 17px "Trebuchet MS", sans-serif';
  ctx.fillText(sectorNameAt(race.track, player.trackIndex), 34, VIEW_H - 178);
}

function drawCountdown(ctx, race, nowMs) {
  const step = Math.floor((nowMs - race.countdownStartMs) / 800);
  const lights = [0, 1, 2];
  const cx = VIEW_W / 2;
  const cy = 210;
  panel(ctx, cx - 190, cy - 46, 380, 92);
  for (let i = 0; i < 3; i++) {
    const lit = step > i;
    const isGo = step >= 3;
    ctx.fillStyle = isGo ? '#35d461' : (lit ? '#ff3b30' : '#3a4556');
    ctx.beginPath();
    ctx.arc(cx - 110 + i * 110, cy, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px "Trebuchet MS", sans-serif';
  ctx.fillText(step >= 3 ? 'GO!' : ['3', '2', '1'][Math.min(step, 2)], cx, cy + 130);
}

function drawTitle(ctx, race, input, nowMs) {
  ctx.fillStyle = 'rgba(5, 8, 16, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 64px "Trebuchet MS", sans-serif';
  ctx.fillText('EMBER COAST', VIEW_W / 2, 170);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px "Trebuchet MS", sans-serif';
  ctx.fillText('GRAND PRIX', VIEW_W / 2, 240);
  ctx.fillStyle = '#9fb4cc';
  ctx.font = '22px "Trebuchet MS", sans-serif';
  ctx.fillText('Sunset Coast Circuit  ·  3 laps  ·  6 cars  ·  one lighthouse hairpin', VIEW_W / 2, 290);
  // Start button.
  const bx = VIEW_W / 2 - 160;
  const by = 340;
  const hover = input.mouseX >= bx && input.mouseX <= bx + 320 && input.mouseY >= by && input.mouseY <= by + 76;
  ctx.fillStyle = hover ? '#ff7d2e' : '#ff6b1a';
  roundRect(ctx, bx, by, 320, 76, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px "Trebuchet MS", sans-serif';
  ctx.fillText('START RACE', VIEW_W / 2, by + 50);
  ctx.fillStyle = '#c8d2e0';
  ctx.font = '19px "Trebuchet MS", sans-serif';
  ctx.fillText('WASD or arrow keys to drive  ·  SPACE to handbrake-drift', VIEW_W / 2, 470);
  ctx.fillText('Brake early for the hairpin — the dunes forgive nothing', VIEW_W / 2, 502);
  ctx.fillText('Click START RACE or press ENTER', VIEW_W / 2, 556);
  const pulse = 0.6 + 0.4 * Math.sin(nowMs / 400);
  ctx.fillStyle = `rgba(255, 210, 62, ${pulse})`;
  ctx.font = 'bold 20px "Trebuchet MS", sans-serif';
  ctx.fillText('▶  6 drivers on the grid', VIEW_W / 2, 610);
}

function drawResults(ctx, race, input) {
  ctx.fillStyle = 'rgba(5, 8, 16, 0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const player = race.player;
  // The place in the results table is the truth; the live position can lag
  // it by a frame at the moment the last car crosses the line.
  const place = race.results.findIndex((c) => c.isPlayer) + 1 || player.position;
  ctx.textAlign = 'center';
  ctx.fillStyle = place === 1 ? '#ffd23e' : '#ffffff';
  ctx.font = 'bold 52px "Trebuchet MS", sans-serif';
  ctx.fillText(
    place === 1 ? 'YOU WIN THE GRAND PRIX!' : `FINISHED  P${place}  OF 6`,
    VIEW_W / 2, 120,
  );
  ctx.fillStyle = '#c8d2e0';
  ctx.font = '22px "Trebuchet MS", sans-serif';
  ctx.fillText(`Your time ${formatTime(player.finishTimeMs)}  ·  Best lap ${formatTime(player.bestLapMs)}`, VIEW_W / 2, 160);
  // Results table.
  const tx = VIEW_W / 2 - 300;
  const ty = 200;
  panel(ctx, tx, ty, 600, 46 + race.results.length * 40);
  ctx.textAlign = 'left';
  race.results.forEach((car, i) => {
    const y = ty + 34 + i * 40;
    ctx.font = 'bold 22px "Trebuchet MS", sans-serif';
    ctx.fillStyle = car.isPlayer ? '#ffd23e' : '#ffffff';
    ctx.fillText(`${i + 1}.`, tx + 24, y);
    ctx.fillStyle = car.color;
    ctx.fillRect(tx + 64, y - 16, 22, 22);
    ctx.fillStyle = car.isPlayer ? '#ffd23e' : '#e6ecf3';
    ctx.fillText(car.isPlayer ? 'YOU' : car.name, tx + 100, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9fb4cc';
    ctx.fillText(formatTime(car.finishTimeMs), tx + 576, y);
    ctx.textAlign = 'left';
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px "Trebuchet MS", sans-serif';
  ctx.fillText('Press R or click below to race again', VIEW_W / 2, ty + 46 + race.results.length * 40 + 48);
  const bx = VIEW_W / 2 - 130;
  const by = ty + 46 + race.results.length * 40 + 68;
  ctx.fillStyle = '#ff6b1a';
  roundRect(ctx, bx, by, 260, 56, 10);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px "Trebuchet MS", sans-serif';
  ctx.fillText('RACE AGAIN', VIEW_W / 2, by + 37);
  race.resultsButton = { x: bx, y: by, w: 260, h: 56 };
}
