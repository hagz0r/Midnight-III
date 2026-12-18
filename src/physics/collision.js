'use strict';

// Cheap footprint test for seeding distant traffic and reserving race routes.
function penetration(a, b) {
  const { abs, sin, cos } = Math;
  const dx = a.x - b.x,
    dz = a.z - b.z;
  if (abs(dx) > 6.3 || abs(dz) > 6.3 || abs((a.h || 0) - (b.h || 0)) > 1.6) return false;
  const u = sin(a.r),
    v = cos(a.r),
    s = sin(b.r),
    c = cos(b.r);
  const d = abs(u * s + v * c),
    e = abs(u * c - v * s);
  const l = a.id === 4 ? 1.25 : 2.82,
    w = a.id === 4 ? 0.78 : 1.094;
  const m = b.id === 4 ? 1.25 : 2.82,
    n = b.id === 4 ? 0.78 : 1.094;
  return (
    abs(v * dx - u * dz) < w + n * d + m * e &&
    abs(u * dx + v * dz) < l + m * d + n * e &&
    abs(c * dx - s * dz) < n + w * d + l * e &&
    abs(s * dx + c * dz) < m + l * d + w * e
  );
}

// PC 1.0 CPhysical: ProcessCollision, ApplyCollisionAlt, ApplyCollision,
// ApplyFriction and ProcessShift. Impulses use the same tick units as the tyres.
const VehicleCollision = (() => {
  const { abs, ceil, hypot, min, max } = Math;
  const { sub, unit } = GameMath;
  const { frequency, scale, add, dot, effectiveMass, speedAt, turn, apply } = VehicleBody;
  const collisionPasses = 1 + 4 + 1; // CWorld: first, repeats, stuck

  function accumulate(body) {
    return { spec: body.spec, center: body.center, move: [0, 0, 0], spin: [0, 0, 0] };
  }

  function moving(body) {
    return dot(body.move, body.move) >= 0.02 || dot(body.spin, body.spin) >= 0.01;
  }

  function friction(body, point, normal, speed, limit, other) {
    const tangent = sub(speed, scale(normal, dot(speed, normal)));
    const length = hypot(...tangent);
    if (!length || !limit) return;
    const direction = scale(tangent, 1 / length);
    const mass = effectiveMass(body.spec, sub(point, body.center), direction);
    let impulse = mass * length;
    if (other) {
      const velocity = speedAt(other, other.point);
      const slip = hypot(...sub(velocity, scale(normal, dot(velocity, normal))));
      const second = effectiveMass(other.spec, other.arm, direction);
      impulse = (length - slip) / (1 / mass + 1 / second);
      if (abs(dot(speed, normal)) < 0.707 * 0.2) limit *= 0.05;
    }
    if (impulse <= 0) return;
    const force = scale(direction, min(impulse, limit));
    body.friction ??= accumulate(body);
    apply(body.friction, point, scale(force, -1));
    if (other) {
      other.friction ??= accumulate(other);
      apply(other.friction, other.point, force);
    }
  }

  function wall(body, points) {
    const { spec } = body;
    const change = accumulate(body);
    const moveFactor = dot(body.move, body.move) > 0.1 ? 1 : 1.2;
    const rub = !body.friction && (moving(body) || body.up[2] <= 0.3);
    let count = 0,
      peak = 0;
    let direction;
    for (const { point, normal, materialA, materialB } of points) {
      const speed = speedAt(body, point);
      const closing = -dot(speed, normal);
      if (closing <= 0) continue;
      const mass = effectiveMass(spec, sub(point, body.center), normal);
      const impulse = (1 + spec.restitution) * closing * mass;
      const force = scale(normal, impulse);
      change.move = add(change.move, scale(force, moveFactor / spec.mass));
      turn(change, point, scale(force, 0.8));
      const grip = rub ? body.surfaces.limit(materialA, materialB) / points.length : 0;
      const limit = dot(normal, body.up) < 0.707 ? (150 * impulse * grip) / spec.mass : grip;
      friction(body, point, normal, speed, limit);
      count++;
      if (closing > peak) {
        peak = closing;
        direction = normal;
      }
    }
    if (!count) return;
    body.move = add(body.move, scale(change.move, 1 / count));
    body.spin = add(body.spin, scale(change.spin, 1 / count));
    if (!body.retry && abs(body.move[0]) > 0.2 && abs(body.move[1]) > 0.2) {
      body.friction ??= accumulate(body);
      change.move[2] = 0;
      body.friction.move = sub(body.friction.move, scale(change.move, 0.3 / points.length));
      body.friction.spin = sub(body.friction.spin, scale(change.spin, 0.3 / points.length));
    }
    return { closing: peak * frequency, normal: direction };
  }

  function vehicleImpulse(body, point, normal, magnitude, retry) {
    const force = scale(normal, magnitude);
    if (normal[2] < 0.7) force[2] *= 0.3;
    const arm = body.npc ? point : scale(point, 0.8);
    apply(body, arm, force);
    if (retry) {
      body.friction ??= accumulate(body);
      apply(body.friction, arm, scale(force, -0.3));
    }
  }

  // Both bodies keep their 3D velocity, angular momentum and pending friction.
  // A contact can wake a vehicle that was still following a distant route.
  function traffic(body, points, origin, obstacle) {
    const { vehicle, origin: otherOrigin } = obstacle;
    VehiclePhysics.activateTraffic(vehicle, body.surfaces);
    const other = VehicleBody.read(vehicle);
    const { spec } = body;
    const restitution = (spec.restitution + other.spec.restitution) / 2;
    let peak = 0,
      direction;
    for (const { point, normal, materialA, materialB } of points) {
      const secondPoint = add(point, sub(origin, otherOrigin));
      const speed = speedAt(body, point);
      const closing = dot(sub(speedAt(other, secondPoint), speed), normal);
      if (closing <= 0) continue;
      const mass = effectiveMass(spec, sub(point, body.center), normal);
      other.point = secondPoint;
      other.arm = sub(secondPoint, other.center);
      const second = effectiveMass(other.spec, other.arm, normal);
      const impulse = ((1 + restitution) * closing) / (1 / mass + 1 / second);
      vehicleImpulse(body, point, normal, impulse, body.retry);
      vehicleImpulse(other, secondPoint, scale(normal, -1), impulse, body.retry);
      const limit =
        (body.surfaces.limit(materialA, materialB) / points.length) * (moving(body) ? impulse : 1);
      friction(body, point, normal, speedAt(body, point), limit, other);
      if (closing > peak) {
        peak = closing;
        direction = normal;
      }
    }
    if (!peak) return;
    vehicle.friction = other.friction;
    VehicleBody.write(vehicle, other);
    if (vehicle.npc) {
      vehicle.contactAge = 0;
      // Only the route planner needs nonnegative forward progress.
      const speed = add(other.move, other.friction?.move ?? [0, 0, 0]);
      vehicle.v = max(0, dot(speed, other.forward) * frequency);
    }
    return { closing: peak * frequency, normal: direction };
  }

  function shift(pose, body, points, ticks) {
    let deepest = 0,
      sum = [0, 0, 0];
    for (const { normal, depth } of points) {
      sum = add(sum, normal);
      deepest = max(deepest, depth);
    }
    const normal = hypot(...sum) > 1 ? unit(sum) : sum;
    const delta = scale(normal, deepest * (normal[2] < -0.5 ? 0.75 : 1.5));
    pose.x += delta[0];
    pose.z += delta[1];
    pose.spring += delta[2];
    normal[2] = max(0, normal[2]);
    body.move = add(body.move, scale(normal, 0.008 * ticks));
  }

  function contacts(car, pose, obstacles, roadAt) {
    const origin = VehicleHull.origin(car, pose);
    const frame = VehicleBody.axes(pose);
    const spheres = VehicleHull.transform(car.hull, frame);
    const groups = [];
    for (const obstacle of obstacles) {
      const points = VehicleHull.contacts(spheres, origin, obstacle, car.hull, frame);
      if (points.length) groups.push({ points, obstacle });
    }
    // Suspension lines support an upright car. The body can also bottom out,
    // land on its flank or strike the deck with the roof.
    if (roadAt) {
      const points = VehicleHull.ground(spheres, origin, roadAt);
      if (points.length) groups.push({ points });
    }
    return { frame, origin, groups };
  }

  function resolve(body, sample, dent, retry = false) {
    const { frame, origin, groups } = sample;
    const atContact = { ...body, ...frame, retry, center: VehicleBody.center(body.spec, frame) };
    let hit = false;
    for (const { points, obstacle } of groups) {
      const mobile = obstacle?.vehicle;
      const result = mobile ? traffic(atContact, points, origin, obstacle) : wall(atContact, points);
      if (!result) continue;
      hit = true;
      if (body.npc) body.contacted = true;
      const { closing, normal } = result;
      if (body.npc && (!mobile || mobile.npc)) continue;
      // The jump system scores upright touchdowns. Only a rollover or an
      // obstacle should register a second impact against the passenger's fare.
      if (!obstacle && frame.up[2] > 0.92 && normal[2] > 0.92) continue;
      const sign = body.npc ? -1 : 1;
      if (closing > (mobile ? 1.3 : 2.5)) dent(closing, sign * normal[0], sign * normal[1]);
    }
    body.move = atContact.move;
    body.spin = atContact.spin;
    body.friction = atContact.friction;
    return hit;
  }

  // A larger COL loaded mid-drive can put a probe inside another body. If
  // opposing face normals cancel both ordinary shifts, find the shortest
  // horizontal separation along either chassis and validate it against the scene.
  function separate(car, pose, obstacles, roadAt) {
    const sample = contacts(car, pose, obstacles, roadAt);
    const other = sample.groups.find((group) => group.obstacle?.vehicle)?.obstacle;
    if (!other) return pose;
    const { frame, origin } = sample;
    const spheres = VehicleHull.transform(car.hull, frame);
    const delta = sub(other.origin, origin);
    let best = Infinity;
    let offset;
    for (const axis of [frame.right, frame.forward, other.frame.right, other.frame.forward]) {
      let direction = unit([axis[0], axis[1], 0]);
      if (dot(direction, delta) < 0) direction = scale(direction, -1);
      const front = max(...spheres.map((s) => dot(s.center, direction) + s.radius));
      const back = min(...other.spheres.map((s) => dot(s.center, direction) - s.radius));
      const depth = front - back - dot(delta, direction);
      if (depth > 0 && depth < best) {
        best = depth;
        offset = scale(direction, depth + 0.001);
      }
    }
    if (!offset) return pose;
    const free = { ...pose, x: pose.x - offset[0], z: pose.z - offset[1] };
    return contacts(car, free, obstacles, roadAt).groups.length ? pose : free;
  }

  // A collision invalidates the trial transform, but keeps its impulse. Retry
  // from the original pose without applying engine, springs or brakes again.
  function move(car, body, ticks, obstacles, roadAt, dent) {
    const predict = (dt) => VehicleBody.predict(car, body, dt);
    for (let pass = 0; pass < collisionPasses; pass++) {
      const distance = hypot(...body.move) * ticks;
      const checks = distance >= 0.4 ? ceil(distance / 0.2) : 1;
      if (checks > 1 && !obstacles.length) {
        const end = predict(ticks);
        if (!contacts(car, end, obstacles, roadAt).groups.length) return end;
      }
      let hit = false;
      let clear;
      for (let i = 1; i <= checks; i++) {
        const pose = predict((ticks * i) / checks);
        const sample = contacts(car, pose, obstacles, roadAt);
        if (!sample.groups.length) {
          if (i === checks) return pose;
          clear = pose;
          continue;
        }
        hit = resolve(body, sample, dent, pass > 0);
        // A grazing pair can be separating in relative velocity while each
        // swept hull still meets the other's old position. Advance to the
        // tangent of the contact instead of pinning both cars on that frame.
        if (!hit && !clear && sample.groups.length === 1 && sample.groups[0].obstacle?.vehicle) {
          const points = sample.groups[0].points;
          const { normal, depth } = points.reduce((a, b) => a.depth > b.depth ? a : b);
          if (depth < 0.1 && abs(normal[2]) < 0.3) {
            const tangent = {
              ...pose,
              x: pose.x + normal[0] * (depth * 1.15 + 0.002),
              z: pose.z + normal[1] * (depth * 1.15 + 0.002),
            };
            if (!contacts(car, tangent, obstacles, roadAt).groups.length) return tangent;
          }
        }
        // The second body can still be waiting for its own step. Stop at
        // the last clear pose if the pair has already separated in velocity.
        if (
          (!hit || pass === collisionPasses - 1) &&
          sample.groups.some((group) => group.obstacle?.vehicle)
        ) {
          if (clear) return clear;
          const start = predict(0);
          if (!contacts(car, start, obstacles, roadAt).groups.length) return start;
        }
        if (hit) break;
      }
      if (!hit) break;
    }
    const damping = 0.707 ** ticks;
    for (let i = 0; i < 2; i++) {
      if (i) {
        body.move = scale(body.move, damping);
        body.spin = scale(body.spin, damping);
      }
      const pose = predict(ticks);
      const { groups } = contacts(car, pose, obstacles, roadAt);
      if (!groups.length) return pose;
      shift(
        pose,
        body,
        groups.flatMap((group) => group.points),
        ticks,
      );
      const shifted = contacts(car, pose, obstacles, roadAt);
      if (!shifted.groups.length) return pose;
      resolve(body, shifted, dent, true);
    }
    body.move = scale(body.move, damping);
    const pose = predict(ticks);
    return obstacles.some((o) => o.vehicle) ? separate(car, pose, obstacles, roadAt) : pose;
  }

  function overlaps(car, vehicle) {
    if (!VehicleHull.nearby(car, vehicle)) return false;
    const obstacle = VehicleHull.traffic(vehicle);
    const frame = VehicleBody.axes(car);
    const spheres = VehicleHull.transform(car.hull, frame);
    return VehicleHull.contacts(spheres, VehicleHull.origin(car, car), obstacle, car.hull, frame).length > 0;
  }

  function touchTraffic(car, vehicle, dent) {
    if (!VehicleHull.nearby(car, vehicle)) return;
    const sample = contacts(car, car, [VehicleHull.traffic(vehicle)]);
    if (!sample.groups.length) return;
    const body = VehicleBody.read(car);
    resolve(body, sample, dent);
    shift(car, body, sample.groups[0].points, 0);
    car.friction = body.friction;
    VehicleBody.write(car, body);
  }

  return { move, overlaps, touchTraffic };
})();
