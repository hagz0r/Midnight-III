'use strict';

// Minimum translation along the separating axes of two oriented rectangles.
function penetration(a, b) {
  const { abs, sin, cos } = Math;
  let dx = a.x - b.x,
    dz = a.z - b.z;
  if (
    abs(dx) > (b.hw ? b.hw + b.hl + 3.1 : 6.3) ||
    abs(dz) > (b.hw ? b.hw + b.hl + 3.1 : 6.3) ||
    abs((a.h || 0) - (b.h || 0)) > 1.6
  )
    return;
  let u = sin(a.r),
    v = cos(a.r),
    s = sin(b.r),
    c = cos(b.r),
    d = abs(u * s + v * c),
    e = abs(u * c - v * s);
  let l = a.id === 4 ? 1.25 : 2.82,
    w = a.id === 4 ? 0.78 : 1.094,
    m = b.hl || (b.id === 4 ? 1.25 : 2.82),
    n = b.hw || (b.id === 4 ? 0.78 : 1.094);
  let best = 9,
    nx = 0,
    nz = 0;
  for (let [i, j, k] of [
    [v, -u, w + n * d + m * e],
    [u, v, l + m * d + n * e],
    [c, -s, n + w * d + l * e],
    [s, c, m + l * d + w * e],
  ]) {
    let p = i * dx + j * dz,
      q = k - abs(p);
    if (q <= 0) return;
    if (q < best) {
      best = q;
      nx = p < 0 ? -i : i;
      nz = p < 0 ? -j : j;
    }
  }
  // Project the supporting corner onto the tangent. For parallel faces use
  // the midpoint of the overlap, so a square impact does not spin the car.
  const side = nx * v - nz * u;
  const nose = nx * u + nz * v;
  const otherSide = nx * c - nz * s;
  const otherNose = nx * s + nz * c;
  const center = dx * nz - dz * nx;
  let arm;
  if (abs(side) > 1e-6 && abs(nose) > 1e-6) {
    arm = w * Math.sign(side) * nose - l * Math.sign(nose) * side;
  } else if (abs(otherSide) > 1e-6 && abs(otherNose) > 1e-6) {
    arm = center + m * Math.sign(otherNose) * otherSide - n * Math.sign(otherSide) * otherNose;
  } else {
    const span = abs(side) * l + abs(nose) * w;
    const extent = abs(otherSide) * m + abs(otherNose) * n;
    arm = (Math.max(-span, center - extent) + Math.min(span, center + extent)) / 2;
  }
  return [best + 0.004, nx, nz, arm];
}

// CPhysical::ApplyCollisionAlt and ApplyFriction, for one static hard surface.
// Friction contributes to contact speeds immediately and to motion next frame.
function hitWall(car, body, point, normal, contactSpeed, impulse) {
  const { dot, scale, add, effectiveMass, apply, turn } = VehicleBody;
  const { sub, unit } = GameMath;
  const { mass, bodyFriction } = body.spec;
  const speedSq = dot(body.move, body.move);
  const force = scale(normal, impulse);
  const change = scale(force, (speedSq <= 0.1 ? 1.2 : 1) / mass);
  const torque = scale(force, 0.8);
  const friction = car.friction ?? {
    spec: body.spec,
    center: body.center,
    move: [0, 0, 0],
    spin: [0, 0, 0],
  };
  if (speedSq >= 0.02 || dot(body.spin, body.spin) >= 0.01 || body.up[2] <= 0.3) {
    const tangent = sub(contactSpeed, scale(normal, dot(contactSpeed, normal)));
    const direction = unit(tangent);
    const limit = (150 / mass) * bodyFriction * impulse;
    const required = effectiveMass(body.spec, sub(point, body.center), direction) * Math.hypot(...tangent);
    apply(friction, point, scale(direction, -Math.min(required, limit)));
  }
  body.move = add(body.move, change);
  turn(body, point, torque);
  if (Math.abs(body.move[0]) > 0.2 && Math.abs(body.move[1]) > 0.2) {
    friction.move = sub(friction.move, scale(change, 0.3));
    turn(friction, point, scale(torque, -0.3));
  }
  car.friction = friction;
}

// A traffic car exchanges momentum along its lane. Walls and rails are fixed.
function resolveContact(car, nx, nz, contact, other) {
  const { sin, cos, max } = Math;
  const { frequency, scale, add, dot, speedAt, effectiveMass } = VehicleBody;
  const body = VehicleBody.read(car);
  const { mass, restitution, originHeight, bumperHeight } = body.spec;
  const normal = [nx, nz, 0];
  const tangent = [-nz, nx, 0];
  const offset = contact ?? dot(body.center, tangent);
  // SAT supplies the coordinate along the face. Its support distance is also
  // needed for the angular component of friction along a wall.
  const extent = 1.094 * Math.abs(dot(normal, body.right)) + 2.82 * Math.abs(dot(normal, body.forward));
  const point = add(scale(tangent, offset), scale(normal, -extent));
  point[2] = bumperHeight - originHeight;
  const along = other ? nx * sin(other.r) + nz * cos(other.r) : 0;
  const otherSpeed = other ? other.v * along : 0;
  const speed = speedAt(body, point);
  const closing = otherSpeed - dot(speed, normal) * frequency;
  if (closing <= 0) return 0;

  const collisionMass = effectiveMass(body.spec, GameMath.sub(point, body.center), normal);
  const response = (1 + restitution) * closing;
  if (other) {
    const otherMass = other.id === 4 ? 250 : mass;
    let impulse = response / (1 / collisionMass + (along * along) / otherMass);
    const next = other.v - (along * impulse) / otherMass;
    // Traffic can stop but cannot reverse through the queue behind it.
    if (next < 0) impulse = (response - otherSpeed) * collisionMass;
    other.v = max(0, next);
    VehicleBody.apply(body, scale(point, 0.8), scale(normal, impulse / frequency));
  } else {
    hitWall(car, body, point, normal, speed, (response * collisionMass) / frequency);
  }
  VehicleBody.write(car, body);
  return closing;
}
