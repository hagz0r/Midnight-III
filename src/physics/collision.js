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

// A traffic car can exchange momentum along its lane. Walls and rails are fixed.
function resolveContact(car, nx, nz, contact, other) {
  const { sin, cos } = Math;
  const { mass, turnMass, restitution, centerForward, centerHeight, bumperHeight } = car.handling;
  const side = nx * cos(car.yaw) - nz * sin(car.yaw);
  const nose = nx * sin(car.yaw) + nz * cos(car.yaw);
  const arm = contact === undefined ? 0 : contact - centerForward * side;
  const right = car.speed * sin(car.heading - car.yaw);
  const forward = car.speed * cos(car.heading - car.yaw);
  const along = other ? nx * sin(other.r) + nz * cos(other.r) : 0;
  const otherSpeed = other ? other.v * along : 0;
  const closing = otherSpeed - (right * side + forward * nose + car.yawRate * arm);
  if (closing <= 0) return 0;

  const inverseMass = 1 / mass + (arm * arm) / turnMass;
  const otherMass = other?.id === 4 ? 250 : mass;
  let impulse = ((1 + restitution) * closing) / (inverseMass + (along * along) / otherMass);
  if (other) {
    const next = other.v - (along * impulse) / otherMass;
    // A lane follower can stop but cannot reverse through the queue behind it.
    if (next < 0) impulse = ((1 + restitution) * closing - otherSpeed) / inverseMass;
    other.v = Math.max(0, next);
  }
  VehiclePhysics.setVelocity(car, right + (side * impulse) / mass, forward + (nose * impulse) / mass);
  car.yawRate += (arm * impulse) / turnMass;
  // The bumper sits below the centre of mass. Excite the springs on the struck axis.
  const tilt = ((centerHeight - bumperHeight) * impulse) / turnMass;
  car.pitchV += nose * tilt;
  car.leanV += side * tilt;
  return closing;
}
