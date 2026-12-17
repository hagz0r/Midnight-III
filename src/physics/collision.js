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
  return [best + 0.004, nx, nz];
}

// Resolve only the closing velocity. A glancing impact retains motion along
// the wall, while the car body can still be pointing into the obstacle.
function resolveContact(car, nx, nz, otherSpeed = 0) {
  const { sin, cos, abs, atan2, hypot, sign } = Math;
  const { clamp } = GameMath;
  let vx = sin(car.heading) * car.speed;
  let vz = cos(car.heading) * car.speed;
  const closing = otherSpeed - (vx * nx + vz * nz);
  if (closing <= 0) return 0;

  const impulse = closing * 1.16;
  vx += nx * impulse;
  vz += nz * impulse;
  const forward = vx * sin(car.yaw) + vz * cos(car.yaw);
  const right = vx * cos(car.yaw) - vz * sin(car.yaw);
  const direction = sign(forward) || sign(car.speed) || 1;
  const speed = hypot(vx, vz);
  const limit = direction > 0 ? car.handling.speedLimit : car.handling.reverseLimit;
  car.speed = speed < 0.22 ? 0 : direction * Math.min(limit, speed);
  car.heading = car.yaw + (car.speed ? atan2(right * direction, abs(forward)) : 0);
  const side = nx * cos(car.yaw) - nz * sin(car.yaw);
  car.yawRate *= 1 - 0.8 * (1 - abs(side));
  car.yawRate += clamp(side * closing * 0.014, -0.38, 0.38);
  car.drift = 0;
  car.driftWindow = 0;
  return closing;
}
