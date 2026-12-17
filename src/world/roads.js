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
    // Two decisions with a shared straight for changing sides.
    return 16 * smooth((t-148)/90)*smooth((354-t)/84)
      + 21 * smooth((t-414)/92)*smooth((636-t)/94);
  }
  // A canal runs halfway between intersections. Each crossing has its own
  // centreline, width and crown, shared by mesh, vehicles and navigation.
  function canalRow(i,j) {
    return world(i,j)===1 && world(i,j+1)===1 && [0,2,5,8,10,13,15].includes(mod(j,width));
  }
  function crossing(i,z) {
    const j=floor(z/128), d=z-j*128-64;
    if(abs(d)>40 || !canalRow(i,j)) return null;
    const k=mod(i*7+j*3,5), f=smooth((40-abs(d))/30);
    const drift=(k%2 ? -1:1)*(k===0?2:5.4);
    const shift=f*(drift+3.4*sin(d*.089));
    return {x:i*128+warp(z)+shift, shift, f, h:2.12*f,
      half: (8+avenue(i))*(1-f)+(k===0?6.6:4.15+.32*k)*f};
  }
  function bridgeAxis(a, b) {
    let u = Math.round((a - warp(b)) / span),
      v = Math.round(b / span);
    return districtNo(u, v) === 2 && abs(a - warp(b) - u * span) < 38 ? u * span : null;
  }
  function routePoint(B, t, lane) {
    return B + warp(t) + lane * fork(localZ(t));
  }
  function roadAngle(t, lane) {
    return Math.atan(routePoint(0, t + 0.5, lane) - routePoint(0, t - 0.5, lane));
  }
  function incline(t) {
    return Math.atan(arch(localZ(t + 0.5)) - arch(localZ(t - 0.5)));
  }
  const snapRoad = (v) => 128 * Math.round(v / 128);
  function slope(z) {
    return Math.atan((warp(z + 0.1) - warp(z - 0.1)) * 5);
  }
  return {
    canalRow, crossing, world,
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
    routePoint,
    roadAngle,
    incline,
    slope,
    snapRoad,
  };
})();
