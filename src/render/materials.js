'use strict';

const Materials = (() => {
  const black = [0.039, 0.046, 0.062],
    chrome = [0.63, 0.72, 0.81],
    metal = [0.14, 0.17, 0.22],
    snow = [0.88, 0.93, 1],
    glass = [0.006, 0.014, 0.037],
    amber = [1.48, 0.92, 0.47],
    red = [1.65, 0.157, 0.058];
  const gold = [1.04, 0.564, 0.041],
    nickel = [0.49, 0.5, 0.465],
    ink = [0.018, 0.023, 0.026];
  // Enamel and contrasting pinstripe. The player's dashboard, door and
  // exterior share the same uniforms, including during garage previews.
  const liveries = [
    [gold, ink],
    [[0.071, 0.871, 0.722], [0.047, 0.081, 0.16]],
    [[0.988, 0.12, 0.071], [0.92, 0.84, 0.67]],
    [[0.965, 0.927, 0.854], [0.58, 0.055, 0.036]],
    [[0.54, 0.291, 1.074], [0.066, 0.043, 0.123]],
    [[0.045, 0.103, 0.194], gold],
  ];
  const lightRed = [1.5, 0.099, 0.036],
    jade = [0.098, 1.12, 0.811],
    lemon = [1.23, 0.793, 0.236],
    rose = [1.3, 0.133, 0.47],
    cream = [1.32, 1.08, 0.783],
    blue = [0.19, 0.574, 1.23];
  return {
    black,
    chrome,
    metal,
    snow,
    glass,
    amber,
    red,
    gold,
    liveries,
    nickel,
    ink,
    lightRed,
    jade,
    lemon,
    rose,
    cream,
    blue,
  };
})();
