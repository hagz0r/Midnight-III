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

  function create(spec, model = 'taxi') {
    const fitted = model === 'taxi';
    const small = model === 'rickshaw';
    const halfWidth = spec.halfTrack + spec.tireHalfWidth;
    const spheres = shell(
      halfWidth,
      spec.length / 2,
      small ? 0.29 : 0.35,
      spec.frontBumperZ,
      spec.rearBumperZ,
    );
    const mesh = small ? [] : ContactMesh.coachwork(spec, fitted);
    if (!small) {
      const fit = fitted ? taxiMeshFit(spec).position : (x, y, z) => [x, y, z];
      for (const [station, width, , height] of Coachwork.cap) {
        const [edge, roof, z] = fit(width, height, station);
        const radius = 0.32;
        for (const x of [0, edge - radius, radius - edge]) {
          spheres.push({ x, z, up: roof - spec.originHeight - radius, radius });
        }
      }
    } else {
      for (const z of [-0.71, 0.2]) {
        for (const x of [-0.42, 0.42]) spheres.push({ x, z, up: 1.26 - spec.originHeight, radius: 0.34 });
      }
    }
    const boundRadius = Math.hypot(spec.width, spec.length, spec.height) / 2;
    return { spheres, mesh, boundRadius };
  }

  function transform(hull, frame) {
    return hull.spheres.map(({ x, z, up, radius, material = 'CAR' }) => ({
      center: offset(frame, x, z, up),
      radius,
      material,
    }));
  }

  function traffic(vehicle) {
    const active = !!vehicle.handling;
    const { hull, handling } = active ? vehicle : VehiclePhysics.trafficModel(vehicle.id);
    const frame = VehicleBody.axes(
      active ? vehicle : { yaw: vehicle.r, lean: 0, pitchCar: vehicle.pitch || 0 },
    );
    const position = active
      ? origin(vehicle, vehicle)
      : [vehicle.x, vehicle.z, (vehicle.h || 0) + handling.originHeight];
    return { vehicle, frame, origin: position, hull, spheres: transform(hull, frame) };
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
      point = { normal, depth: radius - closest, distance: max(0, closest), materialB: other.material };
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

  function contacts(spheres, origin, obstacle, hull, frame) {
    const target = obstacle.origin ?? [obstacle.x, obstacle.z, obstacle.h || 0];
    const delta = sub(origin, target);
    const points = [];
    for (const { center, radius, material } of spheres) {
      const relative = VehicleBody.add(center, delta);
      let hit;
      if (obstacle.vehicle) {
        hit = sphereContact(relative, radius, obstacle);
        const face = ContactMesh.contact(relative, radius, obstacle.hull, obstacle.frame);
        if (face && (!hit || face.distance < hit.distance)) hit = face;
      } else {
        hit = boxContact(relative, radius, obstacle);
      }
      if (!hit) continue;
      hit.materialA = material;
      hit.materialB ??= obstacle.material;
      hit.point = sub(center, scale(hit.normal, hit.distance));
      points.push(hit);
    }
    // ProcessColModels also queries B's spheres against A's faces. The point
    // stays relative to A's origin and the impulse normal must be reversed.
    if (obstacle.vehicle && hull?.mesh.length) {
      for (const { center, radius, material } of obstacle.spheres) {
        const relative = sub(center, delta);
        const hit = ContactMesh.contact(relative, radius, hull, frame);
        if (!hit) continue;
        hit.point = sub(relative, scale(hit.normal, hit.distance));
        hit.normal = scale(hit.normal, -1);
        hit.materialA = hit.materialB;
        hit.materialB = material;
        points.push(hit);
      }
    }
    return points;
  }

  function ground(spheres, origin, roadAt) {
    const points = [];
    for (const { center, radius, material } of spheres) {
      const sample = roadAt(origin[0] + center[0], origin[1] + center[1]);
      const { normal } = sample;
      const distance = (origin[2] + center[2] - sample.height) * normal[2];
      if (distance < radius) {
        points.push({
          normal,
          depth: radius - distance,
          point: sub(center, scale(normal, distance)),
          materialA: material,
          materialB: sample.material,
        });
      }
    }
    return points;
  }

  // Conservative bounds include all orientations of the model, plus travel this frame.
  function nearby(car, target, travel = 0) {
    const reach = car.boundRadius + travel;
    const dx = car.x - target.x,
      dz = car.z - target.z;
    if (!target.hw) {
      const total = reach + (target.boundRadius ?? 3.2);
      return dx * dx + dz * dz < total * total;
    }
    const bound = reach + target.hw + target.hl;
    if (abs(dx) > bound || abs(dz) > bound) return false;
    const c = cos(target.r),
      s = sin(target.r);
    return abs(c * dx - s * dz) < reach + target.hw && abs(s * dx + c * dz) < reach + target.hl;
  }

  function origin(car, pose) {
    return [pose.x, pose.z, car.elevation + pose.spring + car.handling.originHeight];
  }

  return { create, transform, traffic, contacts, ground, nearby, origin };
})();
