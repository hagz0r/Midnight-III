'use strict';

// Lane planning for traffic only. Both agents follow the road centreline.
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
    if (other) other.delta += dot(force, other.forward) / other.spec.mass;
  }

  function wall(body, points) {
    const { spec } = body;
    const change = accumulate(body);
    const moveFactor = dot(body.move, body.move) > 0.1 ? 1 : 1.2;
    const rub = !body.friction && (moving(body) || body.up[2] <= 0.3);
    const grip = rub ? spec.bodyFriction / points.length : 0;
    let count = 0,
      peak = 0;
    let direction;
    for (const { point, normal } of points) {
      const speed = speedAt(body, point);
      const closing = -dot(speed, normal);
      if (closing <= 0) continue;
      const mass = effectiveMass(spec, sub(point, body.center), normal);
      const impulse = (1 + spec.restitution) * closing * mass;
      const force = scale(normal, impulse);
      change.move = add(change.move, scale(force, moveFactor / spec.mass));
      turn(change, point, scale(force, 0.8));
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

  // The other vehicle exchanges linear and angular impulse at the same world point.
  // Its lane controller retains the longitudinal velocity between simulation steps.
  function traffic(body, points, origin, obstacle) {
    const { vehicle, frame } = obstacle;
    const { spec } = body;
    const otherSpec =
      vehicle.id === 4 ? { ...spec, mass: 250, turnMass: (250 * spec.turnMass) / spec.mass } : spec;
    const otherOrigin = [vehicle.x, vehicle.z, (vehicle.h || 0) + otherSpec.originHeight];
    const other = {
      spec: otherSpec,
      forward: frame.forward,
      center: VehicleBody.center(otherSpec, frame),
      move: scale(frame.forward, vehicle.v / frequency),
      spin: [0, 0, 0],
      delta: 0,
    };
    let peak = 0,
      direction;
    for (const { point, normal } of points) {
      const secondPoint = add(point, sub(origin, otherOrigin));
      const speed = speedAt(body, point);
      const closing = dot(sub(speedAt(other, secondPoint), speed), normal);
      if (closing <= 0) continue;
      const mass = effectiveMass(spec, sub(point, body.center), normal);
      other.point = secondPoint;
      other.arm = sub(secondPoint, other.center);
      const second = effectiveMass(otherSpec, other.arm, normal);
      const impulse = ((1 + spec.restitution) * closing) / (1 / mass + 1 / second);
      const a = scale(normal, impulse);
      const b = scale(normal, -impulse);
      if (normal[2] < 0.7) a[2] *= 0.3;
      if (-normal[2] < 0.7) b[2] *= 0.3;
      apply(body, scale(point, 0.8), a);
      apply(other, secondPoint, b);
      if (body.retry) {
        body.friction ??= accumulate(body);
        apply(body.friction, scale(point, 0.8), scale(a, -0.3));
        other.delta -= (0.3 * dot(b, frame.forward)) / otherSpec.mass;
      }
      const limit = (spec.bodyFriction / points.length) * (moving(body) ? impulse : 1);
      friction(body, point, normal, speedAt(body, point), limit, other);
      if (closing > peak) {
        peak = closing;
        direction = normal;
      }
    }
    if (!peak) return;
    vehicle.v = max(0, (dot(other.move, frame.forward) + other.delta) * frequency);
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
      const points = VehicleHull.contacts(spheres, origin, obstacle);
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
      const { closing, normal } = result;
      if (closing > (mobile ? 1.3 : 2.5)) dent(closing, normal[0], normal[1]);
    }
    body.move = atContact.move;
    body.spin = atContact.spin;
    body.friction = atContact.friction;
    return hit;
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
        // A lane vehicle has yet to advance this frame. Keep the last clear
        // transform if it is already pulling away, instead of climbing its boot.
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
    return predict(ticks);
  }

  function overlaps(car, vehicle) {
    if (!VehicleHull.nearby(car, vehicle)) return false;
    const obstacle = VehicleHull.traffic(vehicle);
    const spheres = VehicleHull.transform(car.hull, VehicleBody.axes(car));
    return VehicleHull.contacts(spheres, VehicleHull.origin(car, car), obstacle).length > 0;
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
