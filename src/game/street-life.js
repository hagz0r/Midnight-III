'use strict';

// Each block keeps its roadside objects for as long as it is streamed in.
// A short-lived record prevents a wrecked object from reappearing on a U-turn.
function createStreetLife({ taxi, session, trafficState, art }, city, audio) {
  const { abs, sin, cos, hypot, min, max, PI, floor } = Math;
  const { rng, clamp, mod, TAU, sq } = GameMath;
  const broken = new Map();
  const showers = [];
  let lastSound = -1;

  function populate(tile) {
    const { X, Z, D } = tile;
    const i = X / 128, j = Z / 128;
    const random = rng(1777 + Math.imul(i, 16381) + Math.imul(j, 11071));
    const h = D === 4 ? 0.26 : 0.145;
    const props = tile.props = [];
    function add(kind, x, z, r) {
      props.push({ key: X + '/' + Z + '/' + props.length, kind, x, z, r, h });
    }
    const strip = D === 0 && !Roads.offset(i) && !Roads.offset(j);
    const bridge = D === 2 && !Roads.offset(i) && Roads.localZ(Z) >= 0 && Roads.localZ(Z) <= 768;
    for (const side of [-1, 1]) {
      const along = side * (29 + random() * 5);
      const z = Z + side * (8.08 + Roads.avenue(j));
      const x = X + Roads.warp(z) + along;
      if (!bridge) add(side > 0 ? 'hydrant' : 'rack', x, z, side > 0 ? PI : 0);
      if (bridge || (D === 1 || D === 3) && side < 0 && Roads.offset(i) % 3 === 0) continue;
      const t = Z - side * (31 + random() * 10);
      add(random() < 0.55 ? 'sign' : 'hydrant', X + Roads.warp(t) + side * (8.08 + Roads.avenue(i)), t, -side * PI / 2);
    }
    if (bridge || (!strip && random() > 0.39)) return;
    const side = random() < 0.5 ? 1 : -1;
    const z = Z + side * (9.74 + Roads.avenue(j));
    const x = X + Roads.warp(z) - side * 35;
    const nightlife = D === 0 || D === 3 || D === 6;
    const kind = strip ? 'press' : ['service', 'works', 'press'][floor(random() * (nightlife ? 3 : 2))];
    const scene = { kind, x, z, h, side, phase: random() * TAU };
    if (kind === 'service') {
      // The stranded car sits fully on the verge. Leave both travel lanes clear.
      const vehicle = { x, z, h, r: -side * PI / 2, hw: 1.07, hl: 2.82, top: 1.72, material: 'CAR' };
      if (tile.fixtures.some((f) => VehicleHull.nearby({ x, z, boundRadius: 3.1 }, f))) return;
      tile.fixtures.push(vehicle);
      for (let n = 0; n < 3; n++) add('cone', x + side * (4 + n * 1.56), z - side * (1.3 - n * 0.35), 0);
    }
    if (kind === 'works') {
      for (const end of [-1, 1]) add('barrier', x + end * 2.54, z - side * 0.72, PI / 2);
      for (let n = -1; n <= 1; n++) add('cone', x + n * 1.7, z - side * 1.81, 0);
    }
    tile.incident = scene;
  }

  function prepare() {
    if (session.practice) return;
    for (const tile of city.near) if (!tile.props) populate(tile);
  }

  function sparks(x, y, z, force) {
    if (art.options.reducedMotion) return;
    const seed = Math.round(x * 370 + z * 491 + session.time * 17);
    const random = rng(seed);
    const count = min(36, 7 + floor(force));
    for (let i = 0; i < count; i++) {
      const direction = TAU * random();
      const speed = 1.3 + random() * min(force, 11);
      showers.push({
        x, y, z, at: session.time, life: 0.24 + random() * 0.46,
        dx: sin(direction) * speed, dz: cos(direction) * speed, dy: random() * 5.2,
      });
    }
  }

  function hit(prop, side) {
    const force = abs(taxi.speed);
    const yaw = taxi.heading + (taxi.speed < 0 ? PI : 0) + side * 0.25;
    const speed = min(13, force * 0.51);
    broken.set(prop.key, { prop, at: session.time, yaw, speed });
    const heavy = prop.kind !== 'cone';
    taxi.speed *= heavy ? 0.957 : 0.993;
    if (heavy) sparks(prop.x, prop.h + 0.33, prop.z, force);
    if (session.time - lastSound > 0.1) {
      audio.playFX('break', heavy ? 0.42 : 0.16, heavy ? 0.81 : 1.34, 0, 0.34, clamp(side, -1, 1));
      lastSound = session.time;
    }
  }

  function advance() {
    if (session.practice || taxi.viaduct !== null || abs(taxi.speed) < 0.9) return;
    const s = sin(taxi.yaw), c = cos(taxi.yaw);
    const base = taxi.elevation + taxi.spring;
    for (const tile of city.near) {
      for (const prop of tile.props) {
        const dx = prop.x - taxi.x, dz = prop.z - taxi.z;
        if (abs(dx) > 4 || abs(dz) > 4 || broken.has(prop.key)) continue;
        const clearance = prop.kind === 'cone' ? 0.51 : 0.89;
        if (base > prop.h + clearance) continue;
        const side = dx * c - dz * s;
        const along = dx * s + dz * c;
        const radius = prop.kind === 'barrier' ? 0.71 : 0.21;
        if (abs(side) < taxi.handling.halfTrack + radius + 0.11 &&
            abs(along) < taxi.handling.length * 0.5 + radius) hit(prop, side);
      }
    }
  }

  function fountain(prop, age) {
    const power = clamp(1 - (age - 6) / 3);
    const count = art.options.reducedMotion ? 15 : 54;
    for (let i = 0; i < count; i++) {
      const t = mod(age * 0.68 + i / count, 1);
      const radius = power * t * (0.36 + mod(i, 6) * 0.37);
      const x = prop.x + cos(i * 2.4) * radius;
      const z = prop.z + sin(i * 2.4) * radius;
      const y = prop.h + 12 * power * t * (1 - t);
      const b = (1 - t) * power;
      trafficState.flow.push([x, y, z, 0.12 * b, 0.41 * b, 0.67 * b, 0.08 + t * 0.09, 0.29, 0]);
    }
  }

  function illuminate(scene) {
    const { kind, x, h, z, side, phase } = scene;
    const time = session.time + phase;
    const reduced = art.options.reducedMotion;
    if (kind === 'service') {
      for (let i = 0; i < 6; i++) {
        const t = mod(time * 0.51 + i / 6, 1);
        trafficState.flow.push([x - side * 2.15 + t * t, h + 1.04 + 3 * t, z, 0.37 * (1 - t), phase + i, t,
          0.59 + t, 0.73 + t, 7]);
      }
      const blink = reduced ? 0.58 : 0.12 + 0.88 * clamp(sin(time * 7) * 3);
      for (const end of [-1, 1]) {
        for (const edge of [-1, 1]) {
          trafficState.flow.push([x + end * 2.87, h + 0.73, z + edge * 0.89, blink, 0.4 * blink, 0.013, 1.39, 0.88, 1]);
        }
      }
      trafficState.vehicleLights.push([[x, h + 0.65, z - side * 1.15], [1.32 * blink, 0.42 * blink, 0.05]]);
    } else if (kind === 'works') {
      const arc = mod(time, 4.7);
      const light = reduced ? 0.4 : 0.58 + 0.43 * sin(time * 4.8);
      trafficState.flow.push([x - 1.55, h + 1.48, z, light, 0.31 * light, 0.012, 1.44, 1.41, 1]);
      if (arc < 0.86) {
        if (arc < 0.1 && session.running && !session.rewinding && session.time > (scene.nextSpark ?? 0)) {
          sparks(x, h + 0.26, z, 4);
          scene.nextSpark = session.time + 1;
        }
        trafficState.vehicleLights.push([[x, h + 0.4, z], [0.23, 0.82, 1.63]]);
        trafficState.flow.push([x, h + 0.32, z, 0.13, 0.31, 0.63, 1.19, 0.68, 0]);
      }
    } else if (!reduced && session.running && !session.rewinding && hypot(x - taxi.x, z - taxi.z) < 21) {
      if (mod(time, 2.81) < 0.12 || session.time - session.hornAt < 0.12)
        trafficState.flow.push([x, h + 1.77, z - side * 0.43, 1.63, 1.92, 2.37, 1.32, 0.91, 1]);
    }
  }

  function render() {
    const { time } = session;
    for (const event of session.events) {
      if (event.type !== 'impact' || event.impulse < 4 || !event.contact) continue;
      const [x, z, y] = event.contact;
      sparks(taxi.x + x, taxi.elevation + taxi.spring + taxi.handling.originHeight + y, taxi.z + z, event.impulse);
    }
    for (const [key, { at, prop }] of broken) {
      const age = time - at;
      const distance = hypot(prop.x - taxi.x, prop.z - taxi.z);
      if (age > 45 && distance > 90) broken.delete(key);
      else if (prop.kind === 'hydrant' && age < 9 && distance < 82) fountain(prop, age);
    }
    for (const tile of city.near) {
      const spot = tile.incident;
      if (spot && sq(spot.x - taxi.x) + sq(spot.z - taxi.z) < sq(86)) illuminate(spot);
    }
    let count = 0;
    for (const spark of showers) {
      const age = time - spark.at;
      if (age >= spark.life) continue;
      const fade = 1 - age / spark.life;
      const x = spark.x + age * spark.dx, z = spark.z + age * spark.dz;
      const y = spark.y + age * (spark.dy - 13 * age);
      if (y < 0.01) continue;
      trafficState.flow.push([x, y, z, 2.72 * fade, 1.23 * fade, 0.17 * fade, 0.066, 0.129, 0]);
      showers[count++] = spark;
    }
    showers.length = count;
  }

  function reset() {
    broken.clear();
    showers.length = 0;
    lastSound = -1;
  }
  return { prepare, advance, render, broken, reset };
}
