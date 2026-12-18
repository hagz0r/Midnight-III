'use strict';

const Roads = (() => {
  const { mod, clamp, sq, smooth, unit } = GameMath;
  const { floor, sin, cos, PI, abs, round, min, max } = Math;
  const camber = [15, -21, 0, 11, 0, 0, -14, 22, 0, 0, 0, 15, 0, -22, 14, 0, 0];
  function bend(z) {
    return camber[mod(floor(z / 128), 17)];
  }
  function warp(z) {
    let p = clamp((mod(z, 128) - 16) / 96);
    return 2.4 * sin(z * 0.018) + 1.2 * cos(z * 0.033) + bend(z) * sq(sin(PI * p));
  }
  const delta = (x) => mod(x + 64, 128) - 64;
  const width = 17,
    span = 128 * width;
  const districtNo = (i, j) => mod(j + 2 * i, 8),
    world = (i, j) => districtNo(Math.round(i / width), Math.round(j / width));
  const offset = (n) => Math.abs(n - width * Math.round(n / width));
  function dimRoad(i, j, dir) {
    let road = offset(dir ? j : i),
      crossing = offset(dir ? i : j);
    return road === 0 || road === 4 ? crossing >= 5 && crossing <= 6 : road % 4 !== 1 || crossing > 5;
  }
  const avenue = (n) => (offset(n) === 4 ? 6 : offset(n) % 4 === 2 ? 3 : 0);
  // A city tile is centred on an intersection. The four tiles around a
  // courtyard agree on its passages, even when generated in a different order.
  function courtyard(i, j) {
    const south = j * 128;
    const north = south + 128;
    const column = localZ(i * 128) / 128;
    const row = localZ(south) / 128;
    if (column === 8 || row === 8 || mod(column + row * 2, 5) > 1) return null;
    const district = world(i, j);
    // Keep waterfronts, bridge approaches and the broadcast mast intact.
    if ((district === 1 || district === 3) && (column + 1) % 3 === 0) return null;
    if (district === 2 && (column === -1 || column === 0) && row >= 0 && row <= 6) return null;
    if (district === 6 && ((!column && !row) || (column === 4 && row === -2))) return null;
    // Resort wings and factory chimneys reach much farther into the block.
    const resort = district === 3;
    if (abs(bend(south)) > (resort || district === 4 ? 0 : 15)) return null;
    const start = warp(south);
    const end = warp(north);
    if (abs(start - end) > (resort ? 4 : 5)) return null;
    const slot = resort ? 64 : 57.58;
    const x = i * 128 + slot + (start + end) / 2;
    const z = south + slot;
    const west = i * 128 + warp(z);
    return { x, z, west, east: west + 128, south, north };
  }
  const alleyWidth = 8.4;
  const lotWidth = 34;
  // The central Kowloon viaduct crosses five streets, with two separate carriageways.
  function localZ(b) {
    return b - span * Math.round(b / span);
  }
  function arch(t) {
    return 14.2 * smooth((t - 68) / 131) * smooth((700 - t) / 131);
  }
  function fork(t) {
    return 23 * smooth((t - 202) / 126) * smooth((566 - t) / 126);
  }
  function bridgeAxis(a, b) {
    let u = Math.round((a - warp(b)) / span),
      v = Math.round(b / span);
    return districtNo(u, v) === 2 && abs(a - warp(b) - u * span) < 38 ? u * span : null;
  }
  function routePoint(B, t, lane) {
    return B + warp(t) + lane * fork(localZ(t));
  }
  // Match the four-metre strips drawn by district-builder, including the
  // central divider only where the two decks have actually separated.
  function bridgeRails(base, z, travel) {
    const rails = [];
    const local = localZ(z);
    const start = Math.max(68, 4 * floor((local - 4 - travel) / 4));
    for (let t = start; t < Math.min(700, local + 4 + travel); t += 4) {
      const b = z - local + t;
      for (const lane of [-1, 1]) {
        const x = routePoint(base, b, lane);
        const dx = routePoint(base, b + 4, lane) - x;
        const slab = {
          z: b + 2,
          r: Math.atan2(dx, 4),
          hw: 0.01,
          hl: Math.hypot(dx, 4) / 2,
          h: arch(t + 2),
          bottom: -0.76,
          material: 'GIRDER',
        };
        rails.push({ ...slab, x: x + dx / 2 + lane * 7.35, top: 0.81 });
        if (fork(t) >= 7.34) rails.push({ ...slab, x: x + dx / 2 - lane * 7.34, top: 0.68 });
      }
    }
    return rails;
  }
  function roadAngle(t, lane) {
    return Math.atan(routePoint(0, t + 0.5, lane) - routePoint(0, t - 0.5, lane));
  }
  function incline(t) {
    return Math.atan(arch(localZ(t + 0.5)) - arch(localZ(t - 0.5)));
  }
  const snapRoad = (v) => 128 * Math.round(v / 128);
  function driftPark(region) {
    return { region, z: region * span, halfSize: 128, radius: 30, rain: wetness[region] };
  }
  function slope(z) {
    return Math.atan((warp(z + 0.1) - warp(z - 0.1)) * 5);
  }

  // Physical WetRoads fraction, independent of the director's rain density.
  // Light rain in Hollywood, residual moisture in Kowloon. 1 is fully saturated.
  const wetness = [0.35, 0, 0.2, 0, 0, 0, 0, 0];
  const level = [0, 0, 1];
  function streetEdge(x, z, u, dx, dz, edge) {
    if (edge < 6.61 || max(dx, dz) < 32) return edge;
    const yard = courtyard(floor(u / 128), floor(z / 128));
    if (!yard) return edge;
    const a = abs(x - yard.x);
    const b = abs(z - yard.z);
    const inset = min(min(a, b) - alleyWidth / 2, max(a, b) - lotWidth / 2);
    return min(edge, 7.39 + inset);
  }
  function curbHeight(x, z) {
    const u = x - warp(z);
    const dx = abs(delta(u));
    const dz = abs(delta(z));
    const edge = min(dx - avenue(round(u / 128)), dz - avenue(round(z / 128)));
    return smooth((streetEdge(x, z, u, dx, dz, edge) - 6.61) / 1.94);
  }

  // Match the markings and paved areas in the road shader in world space.
  function painted(across, along, extra, crossing) {
    if (crossing >= 8.1 && crossing <= 10.18 && mod(across * 1.15, 1) >= 0.44 && across <= 6.88 + extra)
      return true;
    if (crossing < 11.5) return false;
    if (abs(across - 0.114) < 0.055 || abs(across - 6.99 - extra) < 0.061) return true;
    if (mod(along, 6.2) < 3.54) return false;
    const spacing = extra === 6 ? 3.34 : extra === 3 ? 3.43 : 3.72;
    return across > 1 && abs(across - spacing * round(across / spacing)) < 0.047;
  }

  function sample(x, z, viaduct, practice) {
    const u = x - warp(z);
    const region = practice ? practice.region : districtNo(round(u / span), round(z / span));
    const rain = practice?.rain ?? wetness[region];
    const winter = region === 4;
    let material = winter ? 'SNOW' : 'TARMAC';
    if (practice) return { height: 0, normal: level, curb: 0, material, rain };
    if (viaduct != null) {
      const angle = incline(z);
      return { height: arch(localZ(z)), normal: [0, -sin(angle), cos(angle)], curb: 0, material, rain };
    }
    const dx = abs(delta(u)),
      dz = abs(delta(z));
    const ex = avenue(round(u / 128)),
      ez = avenue(round(z / 128));
    const mainEdge = min(dx - ex, dz - ez);
    const edge = streetEdge(x, z, u, dx, dz, mainEdge);
    const curb = smooth((edge - 6.61) / 1.94);
    if (!winter) {
      const longitudinal = dx - ex < dz - ez;
      if (edge >= 7.39 || region === 1) material = 'PAVEMENT';
      else if (
        edge === mainEdge &&
        painted(longitudinal ? dx : dz, longitudinal ? z : u, longitudinal ? ex : ez, max(dx - ex, dz - ez))
      )
        material = 'PAINTED_GROUND';
    }
    const rise = winter ? 0.259 : 0.151;
    let normal = level;
    if (curb > 0 && curb < 1) {
      const sx = rise * (curbHeight(x + 0.01, z) - curbHeight(x - 0.01, z));
      const sz = rise * (curbHeight(x, z + 0.01) - curbHeight(x, z - 0.01));
      normal = unit([-sx, -sz, 0.02]);
    }
    return { height: rise * curb, normal, curb, material, rain };
  }

  function obstacles(car, travel, near, practice) {
    if (car.viaduct != null) return bridgeRails(car.viaduct, car.z, travel);
    const result = [];
    for (const tile of near) {
      if (!practice && (abs(tile.Z - car.z) > 79 || abs(tile.X + warp(car.z) - car.x) > 91)) continue;
      for (const fixture of tile.fixtures) {
        if (VehicleHull.nearby(car, fixture, travel)) result.push(fixture);
      }
    }
    return result;
  }

  function place(car, x, z, practice) {
    if (!practice) {
      const t = localZ(z);
      const old = localZ(car.z);
      if (car.viaduct == null && ((old <= 68 && t > 68) || (old >= 700 && t < 700))) {
        const base = bridgeAxis(x, z);
        if (base !== null && abs(x - warp(z) - base) < 7.53) car.viaduct = base;
      }
      if (t <= 68 || t >= 700) car.viaduct = null;
      const deck = car.viaduct != null;
      car.branch = deck && fork(t) ? Math.sign(x - warp(z) - car.viaduct) : 0;
      car.deckSlope = deck ? incline(z) : 0;
      const { height, curb } = sample(x, z, car.viaduct);
      // Move the ground reference without moving the suspended chassis.
      car.spring += car.elevation - height;
      car.elevation = height;
      car.curbLevel = curb;
    }
    car.x = x;
    car.z = z;
  }
  return {
    courtyard,
    alleyWidth,
    lotWidth,
    wetness,
    sample,
    obstacles,
    place,
    world,
    offset,
    dimRoad,
    avenue,
    span,
    districtNo,
    bend,
    warp,
    delta,
    localZ,
    arch,
    fork,
    bridgeAxis,
    bridgeRails,
    routePoint,
    roadAngle,
    incline,
    slope,
    snapRoad,
    driftPark,
  };
})();
