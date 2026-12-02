// Skid marks, tyre smoke and dust: the visible evidence of speed and
// sliding. Marks fade slowly; puffs drift and grow, then die.

export function createParticles() {
  return { marks: [], puffs: [] };
}

const MAX_MARKS = 420;
const MAX_PUFFS = 160;

// A skid mark is a short segment between the two rear wheels' positions.
export function addSkidMark(particles, car) {
  const backX = car.x - Math.cos(car.heading) * 16;
  const backY = car.y - Math.sin(car.heading) * 16;
  const px = -Math.sin(car.heading);
  const py = Math.cos(car.heading);
  const w = 9;
  particles.marks.push({
    x1: backX + px * w, y1: backY + py * w,
    x2: backX - px * w, y2: backY - py * w,
    life: 1,
  });
  if (particles.marks.length > MAX_MARKS) particles.marks.splice(0, particles.marks.length - MAX_MARKS);
}

export function addSmokePuff(particles, x, y, color, big) {
  particles.puffs.push({
    x, y,
    vx: (Math.random() - 0.5) * 40,
    vy: (Math.random() - 0.5) * 40 - 20,
    radius: big ? 16 : 10,
    growth: big ? 46 : 30,
    life: 1,
    color,
  });
  if (particles.puffs.length > MAX_PUFFS) particles.puffs.shift();
}

export function updateParticles(particles, dt) {
  // Marks fade in about 8 seconds: long enough to read a drift, short
  // enough that the hairpin never turns into a black carpet.
  for (const m of particles.marks) m.life -= dt * 0.12;
  particles.marks = particles.marks.filter((m) => m.life > 0);
  for (const p of particles.puffs) {
    p.life -= dt * 1.5;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.radius += p.growth * dt;
  }
  particles.puffs = particles.puffs.filter((p) => p.life > 0);
}

export function drawParticles(ctx, particles) {
  ctx.save();
  ctx.lineCap = 'round';
  for (const m of particles.marks) {
    ctx.strokeStyle = `rgba(20, 18, 16, ${0.42 * m.life})`;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(m.x1, m.y1);
    ctx.lineTo(m.x2, m.y2);
    ctx.stroke();
  }
  for (const p of particles.puffs) {
    ctx.fillStyle = p.color.replace('A', String(0.30 * p.life));
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
