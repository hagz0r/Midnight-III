'use strict';

// CCarCtrl (PC d896c64). Cruise speed is in units of 60 times a physics
// velocity. Along a lane the host world stores metres per second instead.
const TrafficDriver = (() => {
  const { clamp, mod, TAU } = GameMath;
  const { abs, sin, cos, atan2, hypot, min, max, PI, floor } = Math;
  const speedScale = 60 / VehicleBody.frequency;
  const angle = (a) => mod(a + PI, TAU) - PI;

  function cruise(speed, target, dt) {
    const ticks = dt * VehicleBody.frequency;
    if (speed > target && speed * speedScale < 0.1) return 0;
    return clamp(target, speed - (0.7 * ticks) / speedScale, speed + (0.05 * ticks) / speedScale);
  }

  function multiplier(change, start) {
    return 1 - 0.6 * clamp((abs(angle(change)) - start) / (1.2 - start));
  }

  // Use real displacement after contact: the solver can reject an attempted
  // move while the wheels keep driving. A queue alone never triggers reverse.
  function reversing(t, dt, rearClear) {
    t.contactAge += dt;
    if (t.reverseTime > 0) {
      if (!rearClear()) {
        t.reverseTime = 0;
        return false;
      }
      t.reverseTime -= dt;
      return true;
    }
    if (t.contactAge > 0.5 || t.travelSpeed > 0.56) t.stuckTime = 0;
    else t.stuckTime = max(0, t.stuckTime) + dt;
    if (t.stuckTime < 1.2 + t.trait * 1.4) return false;
    t.stuckTime = 0;
    if (!rearClear()) return false;
    t.reverseTime = 0.91 - dt;
    return true;
  }

  function follow(t, target, locate, dt, rearClear) {
    // The local path has no stored links. Sample the assigned lane every
    // eight metres, advancing to the next link five metres before a node.
    const link = (floor((t.side * t.pos + 5) / 8) + 1) * 8 * t.side;
    const node = locate(t, link);
    const next = locate(t, link + 8 * t.side);
    const dx = node.x - t.x,
      dz = node.z - t.z;
    const distance = hypot(dx, dz);
    const pull = distance > 40 ? 0 : 0.35 * distance;
    const desired = atan2(dx - sin(node.r) * pull, dz - cos(node.r) * pull);
    const lock = clamp(0.9 - hypot(t.speed, t.heaveV) / VehicleBody.frequency, 0.2, 0.7);
    const steerAngle = clamp(angle(desired - t.yaw), -lock, lock);
    const cruise = t.pace * speedScale;
    const heading = multiplier(atan2(dx, dz) - t.yaw, 0.4);
    let bend = 1;
    if (distance < 40 && cruise >= 12) bend -= (1 - multiplier(node.r - next.r, 0.1)) * (1 - distance / 40);
    const requested = min(target * speedScale, cruise * min(heading, bend));
    const forward = VehicleBody.forwardSpeed(t);
    if (reversing(t, dt, rearClear)) {
      if (forward > 0.04 * VehicleBody.frequency) return { steerAngle: -steerAngle, throttle: 0, brake: 1 };
      return { steerAngle: -steerAngle, throttle: -0.5, brake: 0 };
    }
    const speed = forward * speedScale;
    const diff = requested - speed;
    if (requested < 0.05 && diff < 0.03) return { steerAngle, throttle: 0, brake: 1 };
    if (diff > 0) return { steerAngle, throttle: min(1, diff * (speed < 2 ? 0.25 : 0.125)), brake: 0 };
    return { steerAngle, throttle: 0, brake: min(0.5, -diff / 12) };
  }

  function interval(start, change, half) {
    if (!change) return abs(start) <= half ? [0, 1] : [1, 0];
    const a = (-half - start) / change,
      b = (half - start) / change;
    return [min(a, b), max(a, b)];
  }

  // Test both corners of our front bumper against the moving rectangle,
  // then all four of its corners against the moving front bumper.
  function avoid(t, other) {
    const dx = other.x - t.x,
      dz = other.z - t.z;
    if (abs(dx) >= 14 || abs(dz) >= 14) return t.pace;
    const s = sin(t.r),
      c = cos(t.r);
    const ahead = dx * s + dz * c;
    const height = (other.h ?? other.elevation) - t.h;
    if (ahead < 0 || abs(height - ahead * sin(t.pitch || 0)) >= 3) return t.pace;
    const yaw = other.r ?? other.yaw;
    const u = sin(yaw),
      v = cos(yaw);
    const speed = (other.speed ?? other.v) * speedScale;
    const cruise = t.pace * speedScale;
    const vx = s * cruise - sin(other.heading ?? yaw) * speed;
    const vz = c * cruise - cos(other.heading ?? yaw) * speed;
    const ours = t.handling ?? VehiclePhysics.trafficModel(t.id).handling;
    const theirs = other.handling ?? VehiclePhysics.trafficModel(other.id).handling;
    const closing = vx * s + vz * c;
    let time = 1;
    for (const sign of [-1, 1]) {
      const x = (ours.length * s + sign * ours.width * c) / 2 - dx;
      const z = (ours.length * c - sign * ours.width * s) / 2 - dz;
      const [enterX, exitX] = interval(x * v - z * u, vx * v - vz * u, theirs.width / 2);
      const [enterZ, exitZ] = interval(x * u + z * v, vx * u + vz * v, theirs.length / 2);
      const entry = max(0, enterX, enterZ);
      if (entry < min(exitX, exitZ)) time = min(time, entry);
      if (closing <= 0) continue;
      for (const end of [-1, 1]) {
        const px = dx + (end * theirs.length * u + sign * theirs.width * v) / 2;
        const pz = dz + (end * theirs.length * v - sign * theirs.width * u) / 2;
        const cross = (px * s + pz * c - ours.length / 2) / closing;
        if (cross > 0 && cross < time && abs((px - vx * cross) * c - (pz - vz * cross) * s) < ours.width / 2)
          time = cross;
      }
    }
    if (time === 1) return t.pace;
    if (time * cruise < 1) return 0;
    if (time * cruise < 3) return 1 / speedScale;
    return t.pace * max(0, (time - 0.2) / 1.3);
  }

  return { cruise, follow, avoid, reversing };
})();
