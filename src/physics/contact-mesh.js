'use strict';

// Local-space sphere queries. Cache bounds and edge planes once, independent
// of pitch, roll and heading. COL faces are double-sided and may be degenerate.
const ContactMesh = (() => {
  const { cross, sub, unit, clamp } = GameMath;
  const { dot, scale, add, offset } = VehicleBody;
  const { min, max, abs, sqrt } = Math;

  function triangle(a, b, c, material) {
    const normal = unit(cross(sub(b, a), sub(c, a)));
    if (!dot(normal, normal)) return null;
    const points = [a, b, c];
    const edges = points.map((start, i) => {
      const along = sub(points[(i + 1) % 3], start);
      return { start, along, lengthSq: dot(along, along), inward: cross(normal, along) };
    });
    const low = a.map((v, i) => min(v, b[i], c[i]));
    const high = a.map((v, i) => max(v, b[i], c[i]));
    return { normal, edges, low, high, material };
  }

  // Use the rendered sedan's longitudinal stations, with a bevel on each
  // shoulder. Leave out decorative trim and the taxi sign.
  function coachwork(spec, fitted) {
    const fit = fitted ? taxiMeshFit(spec).position : (x, y, z) => [x, y, z];
    const faces = [];
    function quad(a, b, c, d) {
      faces.push(triangle(a, b, c, 'CAR_PANEL'), triangle(a, c, d, 'CAR_PANEL'));
    }
    for (const section of [Coachwork.body, Coachwork.roof, Coachwork.cap]) {
      const rows = section.map(([z, w, low, high]) => {
        const shoulder = high - min(0.126, (high - low) * 0.5);
        return [
          [-w, low],
          [-w, shoulder],
          [-0.75 * w, high],
          [0.75 * w, high],
          [w, shoulder],
          [w, low],
        ].map(([x, y]) => {
          const [right, height, forward] = fit(x, y, z);
          return [right, forward, height - spec.originHeight];
        });
      });
      for (let i = 1; i < rows.length; i++) {
        const a = rows[i - 1],
          b = rows[i];
        for (let j = 0; j < a.length; j++) {
          const k = (j + 1) % a.length;
          quad(a[j], a[k], b[k], b[j]);
        }
      }
      for (const row of [rows[0], rows[rows.length - 1]]) {
        quad(row[0], row[1], row[4], row[5]);
        quad(row[1], row[2], row[3], row[4]);
      }
    }
    return faces.filter(Boolean);
  }

  function trianglePoint(center, face, radius) {
    const distance = dot(sub(center, face.edges[0].start), face.normal);
    if (abs(distance) >= radius) return;
    let nearest;
    let best = radius * radius;
    let outside = false;
    for (const { start, along, lengthSq, inward } of face.edges) {
      const delta = sub(center, start);
      if (dot(delta, inward) >= 0) continue;
      outside = true;
      const t = clamp(dot(delta, along) / lengthSq);
      const point = add(start, scale(along, t));
      const d = sub(center, point);
      const sq = dot(d, d);
      if (sq < best) {
        best = sq;
        nearest = point;
      }
    }
    return outside ? nearest : sub(center, scale(face.normal, distance));
  }

  function contact(center, radius, hull, frame) {
    if (!hull.mesh.length) return;
    const local = [dot(center, frame.right), dot(center, frame.forward), dot(center, frame.up)];
    let closest = radius;
    let hit;
    for (const shape of hull.mesh) {
      const { low, high, edges } = shape;
      if (
        local[0] < low[0] - closest ||
        local[0] > high[0] + closest ||
        local[1] < low[1] - closest ||
        local[1] > high[1] + closest ||
        local[2] < low[2] - closest ||
        local[2] > high[2] + closest
      )
        continue;
      const point = edges
        ? trianglePoint(local, shape, closest)
        : local.map((v, i) => clamp(v, low[i], high[i]));
      if (!point) continue;
      const d = sub(local, point);
      const distance = sqrt(dot(d, d));
      if (distance >= closest) continue;
      let normal;
      if (distance) normal = scale(d, 1 / distance);
      else if (edges) normal = shape.normal;
      else {
        const inset = local.map((v, i) => min(v - low[i], high[i] - v));
        const axis = inset.indexOf(min(...inset));
        normal = [0, 0, 0];
        normal[axis] = local[axis] - low[axis] < high[axis] - local[axis] ? -1 : 1;
      }
      closest = distance;
      hit = {
        normal: offset(frame, ...normal),
        distance,
        depth: radius - distance,
        materialB: shape.material,
      };
    }
    return hit;
  }

  return { triangle, coachwork, contact };
})();
