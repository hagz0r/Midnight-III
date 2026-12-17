'use strict';

const Roads = (() => {
  const { mod, clamp, sq, smooth } = GameMath;
  const { floor, sin, cos, PI, abs } = Math;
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
    return { region, z: region * span, halfSize: 128, radius: 30 };
  }
  function slope(z) {
    return Math.atan((warp(z + 0.1) - warp(z - 0.1)) * 5);
  }
  return {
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
