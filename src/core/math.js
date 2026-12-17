'use strict';

const GameMath = (() => {
  const { min, max, floor, hypot, PI } = Math,
    TAU = PI * 2,
    clamp = (x, a = 0, b = 1) => max(a, min(b, x)),
    lerp = (x, y, a) => x + (y - x) * a,
    mod = (x, d) => x - d * floor(x / d),
    rnd = Math.random;
  function rng(seed) {
    let a = seed | 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const sub = (a, b) => a.map((v, i) => v - b[i]),
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    unit = (a) => {
      let d = hypot(...a) || 1;
      return a.map((x) => x / d);
    };
  function sq(x) {
    return x * x;
  }
  const smooth = (u) => ((u = clamp(u)), u * u * (3 - 2 * u));
  return { TAU, clamp, mod, lerp, rng, rnd, sub, cross, unit, sq, smooth };
})();
