'use strict';

// CPhysical, gta-reversed @ 7beed6d. The solver uses a right-handed [x, z, height]
// frame, metres and 1/50 s ticks. The game exposes metres/s and clockwise yaw.
const VehicleBody = (() => {
  const { cross, sub, unit } = GameMath;
  const { sin, cos, atan2, hypot } = Math;
  const frequency = 50;
  const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  function axes(car) {
    const s = sin(car.yaw);
    const c = cos(car.yaw);
    const pitch = car.pitchCar;
    const forward = [s * cos(pitch), c * cos(pitch), sin(pitch)];
    const horizontal = [c, -s, 0];
    const right = add(scale(horizontal, cos(car.lean)), scale(cross(horizontal, forward), sin(car.lean)));
    return { right, forward, up: cross(right, forward) };
  }

  function center(spec, frame) {
    return add(scale(frame.forward, spec.centerForward), scale(frame.up, spec.centerUp));
  }

  function read(car) {
    const frame = axes(car);
    const speed = car.speed / frequency;
    const s = sin(car.yaw);
    const c = cos(car.yaw);
    return {
      ...frame,
      spec: car.handling,
      center: center(car.handling, frame),
      friction: car.friction,
      move: [speed * sin(car.heading), speed * cos(car.heading), car.heaveV / frequency],
      spin: scale(
        [c * car.pitchV - s * car.leanV, -s * car.pitchV - c * car.leanV, -car.yawRate],
        1 / frequency,
      ),
    };
  }

  function write(car, body) {
    const [vx, vz, vy] = body.move;
    const [wx, wz, wy] = body.spin;
    const s = sin(car.yaw);
    const c = cos(car.yaw);
    const forward = vx * s + vz * c;
    const direction = forward < 0 ? -1 : 1;
    car.speed = direction * hypot(vx, vz) * frequency;
    car.heading = car.yaw + (car.speed ? atan2((vx * c - vz * s) * direction, Math.abs(forward)) : 0);
    car.heaveV = vy * frequency;
    car.yawRate = -wy * frequency;
    car.pitchV = (wx * c - wz * s) * frequency;
    car.leanV = -(wx * s + wz * c) * frequency;
  }

  function speedAt(body, point) {
    const arm = sub(point, body.center);
    const speed = add(body.move, cross(body.spin, arm));
    if (!body.friction) return speed;
    return add(speed, add(body.friction.move, cross(body.friction.spin, arm)));
  }

  function effectiveMass(spec, arm, direction) {
    const lever = cross(arm, direction);
    return 1 / (1 / spec.mass + dot(lever, lever) / spec.turnMass);
  }

  function turn(body, point, impulse) {
    const torque = cross(sub(point, body.center), impulse);
    body.spin = add(body.spin, scale(torque, 1 / body.spec.turnMass));
  }

  function apply(body, point, impulse) {
    body.move = add(body.move, scale(impulse, 1 / body.spec.mass));
    turn(body, point, impulse);
  }

  function gravityAndDrag(body, ticks) {
    if (body.friction) {
      body.move = add(body.move, body.friction.move);
      body.spin = add(body.spin, body.friction.spin);
      body.friction = null;
    }
    body.move[2] -= 0.008 * ticks;
    body.move = scale(body.move, (1 - hypot(...body.move) * body.spec.drag) ** ticks);
    body.spin = scale(body.spin, 0.99);
  }

  function integrate(car, body, ticks) {
    const rotation = scale(body.spin, ticks);
    const rotate = (axis) => add(axis, cross(rotation, axis));
    const rotated = { right: rotate(body.right), forward: rotate(body.forward), up: rotate(body.up) };
    // ApplyTurnSpeed shifts the model origin about the COM before Reorthogonalise.
    const delta = sub(scale(body.move, ticks), cross(rotation, center(body.spec, rotated)));
    const up = unit(cross(rotated.right, rotated.forward));
    const right = unit(cross(rotated.forward, up));
    const forward = cross(up, right);
    const s = sin(car.yaw);
    const c = cos(car.yaw);
    car.yaw += atan2(forward[0] * c - forward[1] * s, forward[0] * s + forward[1] * c);
    car.pitchCar = atan2(forward[2], hypot(forward[0], forward[1]));
    car.lean = atan2(right[2], up[2]);
    car.spring += delta[2];
    write(car, body);
    return { x: car.x + delta[0], z: car.z + delta[1] };
  }

  return {
    frequency,
    scale,
    add,
    dot,
    axes,
    read,
    write,
    speedAt,
    effectiveMass,
    turn,
    apply,
    gravityAndDrag,
    integrate,
  };
})();
