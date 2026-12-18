'use strict';

function createStreetRenderer({ street, session, taxi, weather, trafficState, trip }, geometry, models, avoidTaxi) {
  const { box, pole, mesh } = geometry;
  const { ink, chrome, black, amber, nickel, red, cream, metal } = Materials;
  const { sin, cos, abs, atan2, PI, floor, max, min, hypot } = Math;
  const { smooth, sq, mod } = GameMath;
  const { warp, avenue } = Roads;
  const { walker, fleet } = models;
  const orange = [0.98, 0.18, 0.02];
  const objects = {};

  box(0, 0.049, 0, 0.45, 0.098, 0.45, ink);
  pole([0, 0.093, 0], [0, 0.61, 0], 0.181, orange, 1, 0.034, 9);
  pole([0, 0.296, 0], [0, 0.382, 0], 0.131, cream, 2, 0.107, 9);
  objects.cone = mesh();

  for (const side of [-1, 1]) {
    box(side * 0.538, 0.039, 0, 0.147, 0.078, 0.545, ink);
    box(side * 0.538, 0.469, 0, 0.089, 0.887, 0.098, nickel);
  }
  for (const y of [0.392, 0.78]) {
    box(0, y, 0, 1.424, 0.203, 0.118, cream);
    for (let i = -2; i <= 2; i++) box(i * 0.31, y, 0, 0.148, 0.207, 0.133, orange);
  }
  objects.barrier = mesh();

  pole([0, 0, 0], [0, 0.736, 0], 0.14, [0.72, 0.055, 0.03], 2, 0.119, 8);
  pole([0, 0.69, 0], [0, 0.821, 0], 0.178, red, 2, 0.081, 8);
  pole([-0.239, 0.457, 0], [0.239, 0.457, 0], 0.074, red, 2);
  for (const y of [0.08, 0.56]) pole([0, y, 0], [0, y + 0.067, 0], 0.153, chrome, 2, 0.149, 8);
  objects.hydrant = mesh();

  box(0, 0.031, 0, 0.368, 0.062, 0.368, black);
  pole([0, 0, 0], [0, 1.72, 0], 0.041, nickel);
  pole([0, 1.62, -0.035], [0, 1.62, 0.045], 0.371, [0.857, 0.044, 0.025], 2, 0.371, 16);
  box(0, 1.62, 0.052, 0.53, 0.116, 0.024, cream, 4);
  objects.sign = mesh();

  box(0, 0.53, 0, 0.544, 1.06, 0.432, [0.122, 0.239, 0.353], 2);
  box(0, 1.058, 0, 0.595, 0.129, 0.487, amber);
  box(0, 0.757, 0.223, 0.431, 0.364, 0.018, cream);
  for (let i = 0; i < 4; i++) box(0, 0.882 - 0.056 * i, 0.239, 0.35, i ? 0.016 : 0.053, 0.023, black);
  box(0, 0.458, 0.225, 0.404, 0.068, 0.05, ink);
  objects.rack = mesh();
  box(0, 0, 0, 0.32, 0.011, 0.42, cream);
  const paper = mesh();

  pole([0, 0.032, 0], [0, 0.054, 0], 0.67, metal, 1, 0.665, 12);
  for (let i = -2; i <= 2; i++) box(i * 0.17, 0.058, 0, 0.068, 0.023, 0.842, ink);
  pole([-1.55, 0, 0], [-1.55, 1.36, 0], 0.063, black);
  box(-1.55, 0.113, 0, 0.43, 0.226, 0.43, black);
  pole([-1.55, 1.34, 0], [-1.55, 1.548, 0], 0.11, orange, 4);
  const manhole = mesh();

  function pedestrian(pose, x, z, angle, h, style, frame, wave = false) {
    const dx = taxi.x - x, dz = taxi.z - z;
    const distance = dx * dx + dz * dz;
    if (distance > 68 ** 2) return;
    if (trip.target && !trip.riding && sq(x - trip.target[0]) + sq(z - trip.target[1]) < 1.25) return;
    const hailed = session.time - session.hornAt < 1.48 && distance < 15 ** 2 && style !== 'press';
    if (hailed) {
      angle = atan2(dx, dz);
      wave = true;
      frame = session.time * 11;
    }
    const bob = wave || frame == null ? 0 : 0.032 * abs(sin(frame * PI / 4));
    pose(walker(style, frame, wave), ...avoidTaxi(x, z), angle, 0, h + bob);
  }

  function crowds(tile, pose) {
    for (const [a, b, horizontal, , phase, seed] of tile.crowds) {
      if (sq(a - taxi.x) + sq(b - taxi.z) > 82 ** 2) continue;
      const pace = 0.073 + 0.048 * seed;
      const q = session.time * pace + phase;
      const offset = sin(q) * 13.9;
      let x = a + (horizontal ? offset : warp(b + offset) - warp(b));
      let z = b + (horizontal ? 0 : offset);
      // Separate oncoming pedestrians and curve around obstructions on the pavement.
      const lane = 0.46 + 0.52 * Math.tanh(5 * cos(q));
      if (horizontal) {
        const side = Math.sign(b - tile.Z);
        z += side * lane;
        const spot = tile.incident;
        if (spot && spot.side === side) {
          const width = spot.kind === 'press' ? 5 : 4;
          const dodge = smooth((width + 2.4 - abs(x - spot.x)) / 2.4);
          const path = spot.kind === 'works' ? 7.24 : 7.96;
          z += (tile.Z + side * (path + avenue(tile.Z / 128)) - z) * dodge;
        }
      } else {
        x += Math.sign(a - tile.X - warp(b)) * lane;
      }
      const umbrella = phase > PI ? 'raincoat' : 'umbrella';
      const style = weather.rain > 0.25 && seed < 0.35 ? umbrella
        : tile.D === 4 || seed > 0.69 ? 'scarf' : seed < 0.43 ? 'coat' : 'satchel';
      const heading = (horizontal ? PI / 2 : 0) + (cos(q) < 0 ? PI : 0);
      // Advance the feet with the distance walked, including the slow turns.
      const distance = 27.8 * floor((q + PI / 2) / PI) + (cos(q) < 0 ? -offset : offset) + 13.9;
      const h = Roads.sample(x, z, null).height;
      pedestrian(pose, x, z, heading, h, style, distance * 5.2);
    }
  }

  function crossing(tile, pose) {
    const i = tile.X / 128, j = tile.Z / 128;
    if (!tile.actors.length || avenue(i) || avenue(j)) return;
    const clock = trafficState.signalTime ?? session.time;
    const cycle = clock + i * 3 + j * 5;
    for (const horizontal of [false, true]) {
      if (!horizontal && greenWave(i, j, trafficState.firstRide)) continue;
      const elapsed = cycle - (horizontal ? 9.4 : 0);
      const direction = mod(elapsed, 36) < 18 ? 1 : -1;
      const green = greenSignal(clock, i, j, horizontal, trafficState.firstRide);
      const side = mod(i + j, 2) ? -1 : 1;
      for (let n = 0; n < (horizontal ? 2 : 1); n++) {
        const run = (mod(elapsed, 18) - 0.15 - n * 0.44) / 7.07;
        const along = direction * (17.6 * min(1, max(0, run)) - 8.8);
        const across = (horizontal ? 8.54 + n * 1.15 : 10.02) * side;
        let z = tile.Z + (horizontal ? across : along);
        let x = tile.X + warp(z) + (horizontal ? along : across);
        const walking = green && run > 0 && run < 1;
        const facing = run > 1 ? -direction : direction;
        const angle = (horizontal ? PI / 2 : 0) + (facing < 0 ? PI : 0);
        // Yield to a vehicle already across its stop line.
        for (const [a, b, r, , height] of trafficState.cars) {
          if (height > 1.5 || abs(a - x) > 5 || abs(b - z) > 5) continue;
          const dx = x - a, dz = z - b;
          const normal = dx * cos(r) - dz * sin(r);
          const forward = dx * sin(r) + dz * cos(r);
          const step = (normal < 0 ? -1 : 1) * max(0, 1.95 - abs(normal)) * smooth((4.8 - abs(forward)) / 1.6);
          x += cos(r) * step;
          z -= sin(r) * step;
        }
        const umbrella = horizontal === (side > 0) ? 'raincoat' : 'umbrella';
        const outfit = n ? 'coat' : weather.rain > 0.25 ? umbrella : 'satchel';
        pedestrian(pose, x, z, angle, Roads.sample(x, z, null).height, outfit, walking ? run * 91 : null);
      }
    }
  }

  function incident(scene, pose) {
    const { x, h, z, side, kind, phase } = scene;
    const clock = session.time + phase;
    if (kind === 'service') {
      pose(fleet[2], x, z, -side * PI / 2, 0, h);
      pedestrian(pose, x - side * 3.32, z, side * PI / 2, h, 'crew', null);
      pedestrian(pose, x + side * 1.76, z + side * 1.45, side > 0 ? PI : 0, h, 'coat', null);
    } else if (kind === 'works') {
      pose(manhole, x, z, 0, 0, h);
      pedestrian(pose, x + 0.85, z, -PI / 2, h, 'crew', null);
      pedestrian(pose, x - 1.06, z + side * 0.55, side > 0 ? PI : 0, h, 'crew', clock * 3, true);
    } else {
      const angle = hypot(x - taxi.x, z - taxi.z) < 23 ? atan2(taxi.x - x, taxi.z - z) : side > 0 ? PI : 0;
      pedestrian(pose, x, z, angle, h, 'press', null);
      for (let k = -3; k <= 3; k++) {
        if (!k) continue;
        const offset = 0.69 * (1 + sin(k * 13.52));
        const wave = cos(clock * 1.1 + k) > 0.32;
        pedestrian(pose, x + k * 1.24, z + side * (offset - 0.2), angle + k * 0.075, h,
          ['scarf', 'satchel', 'coat'][abs(k) - 1], wave ? clock * 6 + k : null, wave);
      }
    }
  }

  function props(tile, pose, orient) {
    for (const prop of tile.props ?? []) {
      const { x, z, r, h, kind, key } = prop;
      if (sq(x - taxi.x) + sq(z - taxi.z) > 75 ** 2) continue;
      const hit = street.broken.get(key);
      if (!hit) {
        pose(objects[kind], x, z, r, 0, h);
        continue;
      }
      const age = session.time - hit.at;
      if (age >= 10) continue;
      const duration = 0.41 + 0.036 * hit.speed;
      const t = min(age / duration, 1);
      const distance = hit.speed * duration * (t - t * t * 0.36);
      const lift = t * (1 - t) * (1.72 + hit.speed * 0.4) + 0.21 * t;
      const heading = hit.yaw + sin(t * PI) * 0.57;
      orient(VehicleBody.axes({ yaw: heading, pitchCar: -t * 2.5 * PI, lean: sin(t * PI) }));
      pose(objects[kind], x + distance * sin(hit.yaw), z + distance * cos(hit.yaw), heading, 3,
        h + lift - max(0, age - 9), 0);
      if (kind !== 'rack' || age > 2.9) continue;
      for (let i = 0; i < 6; i++) {
        const paperHeight = 0.5 + age * (3 + sin(i) - 1.55 * age);
        if (paperHeight > 0)
          pose(paper, x + age * 1.67 * sin(i), z + age * 1.42 * cos(i), age * 5 + i, 0, h + paperHeight, sin(i + age * 9));
      }
    }
  }

  return function drawStreet(tile, pose, orient) {
    if (session.practice || abs(tile.X - taxi.x) > 167 || abs(tile.Z - taxi.z) > 151) return;
    props(tile, pose, orient);
    crowds(tile, pose);
    if (sq(tile.X - taxi.x) + sq(tile.Z - taxi.z) < 84 ** 2) crossing(tile, pose);
    const spot = tile.incident;
    if (spot && sq(spot.x - taxi.x) + sq(spot.z - taxi.z) < 86 ** 2) incident(spot, pose);
  };
}
