// Reine 2D-Kreisphysik und Verschmelzungs-Logik für Tier-Suika (ohne DOM-Zugriff, in Node testbar).

import { ANIMALS, mergePoints } from './animals.js';

export const WORLD_WIDTH = 360;
export const WORLD_HEIGHT = 560;
export const DANGER_Y = 82;
export const DROP_Y = 44;
export const GRAVITY = 1550;
export const DROP_COOLDOWN = 0.42;
export const OVERFLOW_GRACE = 2.4;
export const SUBSTEPS = 6;
export const SOLVER_ITERATIONS = 4;

const MAX_SPEED = 1400;
const COMBO_WINDOW = 0.9;

export function clampAimX(x, tier) {
  const r = ANIMALS[tier]?.radius ?? ANIMALS[0].radius;
  const minX = r + 2;
  const maxX = WORLD_WIDTH - r - 2;
  if (!Number.isFinite(x)) return WORLD_WIDTH / 2;
  return Math.max(minX, Math.min(maxX, x));
}

function makeBody(id, tier, x, y, extra = {}) {
  const r = ANIMALS[tier].radius;
  const mass = r * r;
  return {
    id,
    tier,
    x,
    y,
    vx: 0,
    vy: 0,
    r,
    mass,
    invMass: 1 / mass,
    angle: 0,
    omega: 0,
    age: 0,
    touched: false,
    scaleX: 1,
    scaleY: 1,
    merged: false,
    ...extra,
  };
}

export function restoreBalls(world, balls) {
  world.bodies = [];
  if (!Array.isArray(balls)) return world.bodies;
  for (const entry of balls) {
    if (!Array.isArray(entry) || entry.length < 3) continue;
    const tier = Math.round(entry[0]);
    if (!Number.isInteger(tier) || tier < 0 || tier >= ANIMALS.length) continue;
    const r = ANIMALS[tier].radius;
    const x = Number(entry[1]);
    const y = Number(entry[2]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const cx = Math.max(r, Math.min(WORLD_WIDTH - r, x));
    const cy = Math.max(r, Math.min(WORLD_HEIGHT - r, y));
    world.bodies.push(makeBody(world.nextId++, tier, cx, cy, { age: 1, touched: true }));
    world.bestTier = Math.max(world.bestTier, tier);
  }
  return world.bodies;
}

export function serializeBalls(world) {
  return world.bodies.map((b) => [b.tier, Math.round(b.x), Math.round(b.y)]);
}

export function createWorld({
  score = 0,
  bestTier = 0,
  drops = 0,
  whales = 0,
  doubleWhales = 0,
  maxCombo = 0,
  status = 'playing',
  balls = [],
} = {}) {
  const world = {
    bodies: [],
    nextId: 1,
    time: 0,
    cooldown: 0,
    overflowTime: 0,
    overflowIds: [],
    combo: 0,
    lastMergeTime: -1,
    score: Number(score) > 0 ? Math.round(Number(score)) : 0,
    bestTier: Number.isInteger(bestTier) ? Math.max(0, Math.min(ANIMALS.length - 1, bestTier)) : 0,
    drops: Number(drops) > 0 ? Math.round(Number(drops)) : 0,
    whales: Number(whales) > 0 ? Math.round(Number(whales)) : 0,
    doubleWhales: Number(doubleWhales) > 0 ? Math.round(Number(doubleWhales)) : 0,
    maxCombo: Number(maxCombo) > 0 ? Math.round(Number(maxCombo)) : 0,
    status: status === 'over' ? 'over' : 'playing',
  };
  if (world.status === 'playing') restoreBalls(world, balls);
  return world;
}

export function dropAnimal(world, tier, x) {
  if (!world || world.status !== 'playing' || world.cooldown > 0) return null;
  if (!Number.isInteger(tier) || tier < 0 || tier >= ANIMALS.length) return null;
  const cx = clampAimX(x, tier);
  const body = makeBody(world.nextId++, tier, cx, DROP_Y, { vy: 40 });
  world.bodies.push(body);
  world.drops += 1;
  world.bestTier = Math.max(world.bestTier, tier);
  world.cooldown = DROP_COOLDOWN;
  return body;
}

function clampSpeed(b) {
  const speedSq = b.vx * b.vx + b.vy * b.vy;
  if (speedSq > MAX_SPEED * MAX_SPEED) {
    const scale = MAX_SPEED / Math.sqrt(speedSq);
    b.vx *= scale;
    b.vy *= scale;
  }
  b.omega = Math.max(-18, Math.min(18, b.omega));
}

export function stepWorld(world, rawDt) {
  if (!world || world.status !== 'playing') {
    return { merges: [], impacts: [], gameOver: false };
  }
  const dt = Math.min(Math.max(Number(rawDt) || 0, 0), 1 / 30);
  if (dt === 0) return { merges: [], impacts: [], gameOver: false };

  world.time += dt;
  world.cooldown = Math.max(0, world.cooldown - dt);

  const subDt = dt / SUBSTEPS;
  const linearDamp = 1 - 0.35 * subDt;
  const angularDamp = 1 - 1.4 * subDt;
  const relax = Math.min(1, subDt * 14);
  const merges = [];
  const impacts = [];

  for (let sub = 0; sub < SUBSTEPS; sub++) {
    const bodies = world.bodies;

    // 1. Bewegung integrieren
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      b.age += subDt;
      b.vy += GRAVITY * subDt;
      b.vx *= linearDamp;
      b.vy *= linearDamp;
      b.omega *= angularDamp;
      b.x += b.vx * subDt;
      b.y += b.vy * subDt;
      b.angle += b.omega * subDt;
      b.scaleX += (1 - b.scaleX) * relax;
      b.scaleY += (1 - b.scaleY) * relax;
    }

    // 2. Wände & Boden
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.x - b.r < 0) {
        b.x = b.r;
        if (b.vx < 0) {
          const speed = -b.vx;
          if (speed > 220) impacts.push({ id: b.id, tier: b.tier, speed, x: 0, y: b.y });
          b.vx = -b.vx * 0.18;
          const slip = b.vy - b.omega * b.r;
          b.vy -= slip * 0.15;
          b.omega += (slip / b.r) * 0.3;
          b.touched = true;
        }
      } else if (b.x + b.r > WORLD_WIDTH) {
        b.x = WORLD_WIDTH - b.r;
        if (b.vx > 0) {
          const speed = b.vx;
          if (speed > 220) impacts.push({ id: b.id, tier: b.tier, speed, x: WORLD_WIDTH, y: b.y });
          b.vx = -b.vx * 0.18;
          const slip = b.vy + b.omega * b.r;
          b.vy -= slip * 0.15;
          b.omega -= (slip / b.r) * 0.3;
          b.touched = true;
        }
      }

      if (b.y + b.r > WORLD_HEIGHT) {
        b.y = WORLD_HEIGHT - b.r;
        if (b.vy > 0) {
          const speed = b.vy;
          if (speed > 220) impacts.push({ id: b.id, tier: b.tier, speed, x: b.x, y: WORLD_HEIGHT });
          b.vy = speed > 40 ? -b.vy * 0.14 : 0;
          const slip = b.vx - b.omega * b.r;
          b.vx -= slip * 0.25;
          b.omega += (slip / b.r) * 0.5;
          b.touched = true;
        }
      }
    }

    // 3. Kreis-Kollisionen & Verschmelzen
    const pendingMerges = [];
    for (let iter = 0; iter < SOLVER_ITERATIONS; iter++) {
      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i];
        if (a.merged) continue;
        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j];
          if (b.merged) continue;

          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minDist = a.r + b.r;
          const touchDist = a.tier === b.tier ? minDist + 0.6 : minDist;
          const distSq = dx * dx + dy * dy;
          if (distSq >= touchDist * touchDist) continue;

          a.touched = true;
          b.touched = true;

          if (a.tier === b.tier) {
            a.merged = true;
            b.merged = true;
            pendingMerges.push([a, b]);
            break;
          }

          let dist = Math.sqrt(distSq);
          let nx;
          let ny;
          if (dist < 1e-4) {
            const angle = ((a.id * 7 + b.id * 13) % 360) * (Math.PI / 180);
            nx = Math.cos(angle);
            ny = Math.sin(angle);
            dist = 0;
          } else {
            nx = dx / dist;
            ny = dy / dist;
          }

          const overlap = minDist - dist;
          const invMassSum = a.invMass + b.invMass;
          if (overlap > 0.25) {
            const corr = ((overlap - 0.25) * 0.78) / invMassSum;
            a.x -= nx * corr * a.invMass;
            a.y -= ny * corr * a.invMass;
            b.x += nx * corr * b.invMass;
            b.y += ny * corr * b.invMass;
          }

          const tx = -ny;
          const ty = nx;
          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const vn = rvx * nx + rvy * ny;
          if (vn < 0) {
            const restitution = -vn > 90 ? 0.14 : 0;
            const jn = (-(1 + restitution) * vn) / invMassSum;
            a.vx -= nx * jn * a.invMass;
            a.vy -= ny * jn * a.invMass;
            b.vx += nx * jn * b.invMass;
            b.vy += ny * jn * b.invMass;

            if (iter === 0 && -vn > 220) {
              impacts.push({
                id: a.id,
                tier: Math.max(a.tier, b.tier),
                speed: -vn,
                x: a.x + nx * a.r,
                y: a.y + ny * a.r,
              });
            }

            const vt = rvx * tx + rvy * ty - b.omega * b.r - a.omega * a.r;
            const invMassTangential = 3 * invMassSum;
            let jt = -vt / invMassTangential;
            const maxJt = jn * 0.28;
            jt = Math.max(-maxJt, Math.min(maxJt, jt));

            a.vx -= tx * jt * a.invMass;
            a.vy -= ty * jt * a.invMass;
            b.vx += tx * jt * b.invMass;
            b.vy += ty * jt * b.invMass;
            a.omega -= (2 * jt * a.invMass) / a.r;
            b.omega -= (2 * jt * b.invMass) / b.r;
          }
        }
      }
    }

    // 4. Verschmelzungen ausführen
    if (pendingMerges.length > 0) {
      world.bodies = bodies.filter((b) => !b.merged);
      for (const [a, b] of pendingMerges) {
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        if (world.lastMergeTime >= 0 && world.time - world.lastMergeTime <= COMBO_WINDOW) {
          world.combo += 1;
        } else {
          world.combo = 1;
        }
        world.lastMergeTime = world.time;
        world.maxCombo = Math.max(world.maxCombo, world.combo);

        const points = mergePoints(a.tier);
        world.score += points;

        if (a.tier < ANIMALS.length - 1) {
          const nextTier = a.tier + 1;
          const r = ANIMALS[nextTier].radius;
          const nx = Math.max(r + 1, Math.min(WORLD_WIDTH - r - 1, mx));
          const ny = Math.max(r + 1, Math.min(WORLD_HEIGHT - r, my));
          const vx = Math.max(-280, Math.min(280, (a.vx + b.vx) * 0.35));
          const vy = Math.min(-45, Math.max(-220, (a.vy + b.vy) * 0.35));
          const spawned = makeBody(world.nextId++, nextTier, nx, ny, {
            vx,
            vy,
            angle: (a.angle + b.angle) * 0.5,
            omega: (a.omega + b.omega) * 0.25,
            age: Math.max(a.age, b.age),
            touched: true,
            scaleX: 1.24,
            scaleY: 0.8,
          });
          world.bodies.push(spawned);
          world.bestTier = Math.max(world.bestTier, nextTier);
          if (nextTier === ANIMALS.length - 1) world.whales += 1;
          merges.push({
            tier: nextTier,
            fromTier: a.tier,
            x: nx,
            y: ny,
            points,
            combo: world.combo,
            doubleWhale: false,
          });
        } else {
          world.doubleWhales += 1;
          merges.push({
            tier: a.tier,
            fromTier: a.tier,
            x: Math.max(24, Math.min(WORLD_WIDTH - 24, mx)),
            y: Math.max(24, Math.min(WORLD_HEIGHT - 24, my)),
            points,
            combo: world.combo,
            doubleWhale: true,
          });
        }
      }
    }

    // 5. Grenzen & Geschwindigkeit absichern
    for (let i = 0; i < world.bodies.length; i++) {
      const b = world.bodies[i];
      clampSpeed(b);
      b.x = Math.max(b.r, Math.min(WORLD_WIDTH - b.r, b.x));
      b.y = Math.max(b.r * 0.2, Math.min(WORLD_HEIGHT - b.r, b.y));
    }
  }

  // 6. Überlauf-Prüfung (Game Over)
  const overflowIds = [];
  for (let i = 0; i < world.bodies.length; i++) {
    const b = world.bodies[i];
    if ((b.touched || b.age > 0.9) && b.y - b.r < DANGER_Y) {
      overflowIds.push(b.id);
    }
  }
  world.overflowIds = overflowIds;

  let gameOver = false;
  if (overflowIds.length > 0) {
    world.overflowTime += dt;
    if (world.overflowTime >= OVERFLOW_GRACE) {
      world.status = 'over';
      gameOver = true;
    }
  } else {
    world.overflowTime = Math.max(0, world.overflowTime - dt * 2.5);
  }

  return { merges, impacts, gameOver };
}
