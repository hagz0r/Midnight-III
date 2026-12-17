'use strict';

// Collision shapes for the procedural meshes. Coordinates are [right, forward, up].
// CCollision keeps the nearest surface point for each sphere on the moving model.
const VehicleHull = (() => {
  const { abs, sin, cos, max, min, sqrt, ceil } = Math;
  const { clamp, lerp, sub } = GameMath;
  const { offset, scale } = VehicleBody;

  function shell(halfWidth, halfLength, radius, front, rear) {
    const spheres = [];
    const side = halfWidth - radius;
    const end = halfLength - radius;
    for (const sign of [-1, 1]) {
      for (const i of [0, -1, 1, -2, 2]) {
        spheres.push({ x: (side * i) / 2, z: sign * end, up: sign > 0 ? front : rear, radius });
      }
      const spans = ceil(end / radius);
      for (let i = 1; i < spans; i++) {
        const t = i / spans;
        spheres.push({ x: sign * side, z: lerp(-end, end, t), up: lerp(rear, front, t), radius });
      }
    }
    return spheres;
  }

  function taxi(spec) {
    const spheres = shell(
      spec.halfTrack + spec.tireHalfWidth,
      spec.length / 2,
      spec.wheelRadius,
      spec.frontBumperZ,
      spec.rearBumperZ,
    );
    // The cabin follows the two seat rows. Mirrors and the roof sign are trim.
    for (const [x, z] of [spec.driverSeat, spec.rearSeat]) {
      const radius = spec.wheelRadius;
      const up = spec.height - spec.originHeight - radius - 0.24;
      for (const sign of [-1, 1]) spheres.push({ x: sign * x, z, up, radius });
    }
    return spheres;
  }

  const sedan = shell(1.094, 2.82, 0.35, 0.321, 0.383);
  const rickshaw = shell(0.78, 1.25, 0.29, 0.42, 0.42);

  function transform(spheres, frame) {
    return spheres.map(({ x, z, up, radius }) => ({ center: offset(frame, x, z, up), radius }));
  }

  function traffic(vehicle) {
    const frame = VehicleBody.axes({ yaw: vehicle.r, lean: 0, pitchCar: vehicle.pitch || 0 });
    const spheres = transform(vehicle.id === 4 ? rickshaw : sedan, frame);
    return { vehicle, frame, spheres };
  }

  function sphereContact(center, radius, obstacle) {
    let point;
    let closest = radius;
    for (const other of obstacle.spheres) {
      const dx = center[0] - other.center[0];
      const dz = center[1] - other.center[1];
      const dy = center[2] - other.center[2];
      const squared = dx * dx + dz * dz + dy * dy;
      if (squared >= (closest + other.radius) ** 2) continue;
      const distance = sqrt(squared);
      const normal = distance ? [dx / distance, dz / distance, dy / distance] : [0, -1, 0];
      closest = distance - other.radius;
      point = { normal, depth: radius - closest, distance: max(0, closest) };
    }
    return point;
  }

  function boxContact(center, radius, box) {
    const { hw, hl, bottom = 0, top = Infinity, r } = box;
    const c = cos(r),
      s = sin(r);
    const x = c * center[0] - s * center[1];
    const z = s * center[0] + c * center[1];
    const y = center[2];
    const dx = x - clamp(x, -hw, hw);
    const dz = z - clamp(z, -hl, hl);
    const dy = y - clamp(y, bottom, top);
    const squared = dx * dx + dz * dz + dy * dy;
    if (squared >= radius * radius) return;
    if (squared > 0) {
      const distance = sqrt(squared);
      const normal = scale([c * dx + s * dz, c * dz - s * dx, dy], 1 / distance);
      return { normal, depth: radius - distance, distance };
    }

    // A deeply embedded centre has no closest-point direction. Use its nearest face.
    const inset = min(hw - abs(x), hl - abs(z), y - bottom, top - y);
    let normal;
    if (inset === hw - abs(x)) normal = scale([c, -s, 0], x < 0 ? -1 : 1);
    else if (inset === hl - abs(z)) normal = scale([s, c, 0], z < 0 ? -1 : 1);
    else normal = [0, 0, inset === y - bottom ? -1 : 1];
    return { normal, depth: radius + inset, distance: radius };
  }

  function contacts(spheres, origin, obstacle) {
    const target = obstacle.vehicle || obstacle;
    const delta = [origin[0] - target.x, origin[1] - target.z, origin[2] - (target.h || 0)];
    const points = [];
    for (const { center, radius } of spheres) {
      const relative = VehicleBody.add(center, delta);
      const hit = obstacle.vehicle
        ? sphereContact(relative, radius, obstacle)
        : boxContact(relative, radius, obstacle);
      if (!hit) continue;
      hit.point = sub(center, scale(hit.normal, hit.distance));
      points.push(hit);
    }
    return points;
  }

  function ground(spheres, origin, roadAt) {
    const points = [];
    for (const { center, radius } of spheres) {
      const sample = roadAt(origin[0] + center[0], origin[1] + center[1]);
      const { normal } = sample;
      const distance = (origin[2] + center[2] - sample.height) * normal[2];
      if (distance < radius) {
        points.push({ normal, depth: radius - distance, point: sub(center, scale(normal, distance)) });
      }
    }
    return points;
  }

  // Conservative bounds include all orientations of the model, plus travel this frame.
  function nearby(car, target, travel = 0) {
    const reach = car.boundRadius + travel;
    const dx = car.x - target.x,
      dz = car.z - target.z;
    if (!target.hw) return abs(dx) < reach + 3.2 && abs(dz) < reach + 3.2;
    const bound = reach + target.hw + target.hl;
    if (abs(dx) > bound || abs(dz) > bound) return false;
    const c = cos(target.r),
      s = sin(target.r);
    return abs(c * dx - s * dz) < reach + target.hw && abs(s * dx + c * dz) < reach + target.hl;
  }

  function origin(car, pose) {
    return [pose.x, pose.z, car.elevation + pose.spring + car.handling.originHeight];
  }

  return { taxi, transform, traffic, contacts, ground, nearby, origin };
})();
