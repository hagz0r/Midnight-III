'use strict';

function createClimate({ taxi, weather }) {
  const { warp, span } = Roads;
  const { clamp, mod } = GameMath;
  const { abs } = Math;
  const { haze } = Districts;
  function climate() {
    let a = (taxi.x - warp(taxi.z)) / span,
      b = taxi.z / span,
      i = Math.round(a),
      j = Math.round(b),
      w = Array(8).fill(0);
    function blend(a) {
      let v = clamp((abs(a) - 0.465) / 0.07);
      return v * v * (3 - 2 * v);
    }
    let u = blend(a - i),
      v = blend(b - j);
    for (let r of [0, 1])
      for (let t of [0, 1])
        w[mod((i + r * Math.sign(a - i)) * 2 + j + t * Math.sign(b - j), 8)] +=
          (r ? u : 1 - u) * (t ? v : 1 - v);
    weather.region = mod(i * 2 + j, 8);
    weather.fog = haze[0].map((_, k) => haze.reduce((val, c, l) => val + w[l] * c[k], 0));
    weather.anime = w[6];
    weather.oldTown = w[1];
    weather.hk = w[2];
    weather.vegas = w[3];
    weather.ice = w[4];
    weather.mono = w[5];
    weather.summer = w[7];
    weather.day = weather.summer + w[1] + w[5] * 0.86 + weather.ice * 0.62;
    weather.rain = w[0] + weather.hk * 0.75 + weather.mono * 0.94;
    let edge = clamp((Math.max(abs(i - a), abs(j - b)) - 0.096) * 3.8);
    weather.day -= weather.ice * 0.31 * edge;
    weather.fog = weather.fog.map((c) => c * (1 - weather.ice * edge * 0.61));
  }
  return { climate };
}
