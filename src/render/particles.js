'use strict';

function createParticles({ weather, taxi, session, trafficState, trip }, gl, programs, cityTiles, audio) {
  const { rnd, TAU, sq, clamp, mod } = GameMath;
  const { floor, sqrt, cos, sin, hypot, exp, max, abs } = Math;
  const { party, near } = cityTiles;
  const { playFX } = audio;
  const { warp } = Roads;
  const { particle } = programs;
  let va = gl.createVertexArray(),
    vb = gl.createBuffer();
  gl.bindVertexArray(va);
  gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12);
    gl.vertexAttribDivisor(i, 1);
  }
  const corners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 8, 0);
  const sparks = new Float32Array(9 * 14800);
  let idx = 0;
  function glow(X, Y, Z, r, g, b, w, h, style = 0) {
    if (idx >= sparks.length) return;
    sparks[idx++] = X;
    sparks[idx++] = Y;
    sparks[idx++] = Z;
    sparks[idx++] = r;
    sparks[idx++] = g;
    sparks[idx++] = b;
    sparks[idx++] = w;
    sparks[idx++] = h;
    sparks[idx++] = style;
  }
  const flakes = Array.from({ length: 3600 }, () => [
    rnd() * 68,
    rnd() * 29,
    rnd() * 68,
    0.6 + rnd() * 0.9,
    rnd(),
  ]);
  let plumes = [],
    rockets = [],
    since = 1.83,
    flash = [0, 0, 0, 0];
  function salvo(X, Z, h, age = -1.3) {
    let palette = [
      [0.284, 0.433, 1],
      [0.419, 0.196, 1],
      [0.657, 0.287, 1],
    ];
    let color = palette[floor(rnd() * palette.length)];
    let dots = Array.from({ length: 117 }, () => {
      let a = rnd() * TAU,
        b = 2 * rnd() - 1,
        l = sqrt(1 - b * b),
        w = 3.9 + rnd() * 5.1;
      return [cos(a) * l * w, b * w, sin(a) * l * w, 0.65 + rnd() * 0.35];
    });
    rockets.push({ X, Z, h, age, color, dots });
  }

  function fireworks(dt) {
    since -= dt;
    if (since < 0 && weather.day < 0.25) {
      let source = party.filter(
        ([X, Z]) =>
          (X - taxi.x) * sin(taxi.yaw) + (Z - taxi.z) * cos(taxi.yaw) > 26 &&
          hypot(X - taxi.x, Z - taxi.z) < 112,
      );
      let [X, Z] =
        source.length && rnd() < 0.61
          ? source[floor(rnd() * source.length)]
          : [
              taxi.x + sin(taxi.yaw) * 84 + cos(taxi.yaw) * (rnd() - 0.5) * 55,
              taxi.z + cos(taxi.yaw) * 84 - sin(taxi.yaw) * (rnd() - 0.5) * 55,
            ];
      salvo(X, Z, 11 + rnd() * 8);
      if (rnd() > 0.4) salvo(X + rnd() * 12 - 6, Z + 2, 14 + rnd() * 5, -1.78);
      since = 1.5 + rnd() * 2.3;
    }
    flash[3] *= exp(-dt * 4);
    rockets = rockets.filter((o) => o.age < 2.75);
    for (let o of rockets) {
      let { X, Z, h, color: c } = o,
        prev = o.age,
        t = (o.age += dt);
      if (t < -1.3) continue;
      if (t < 0) {
        for (let j = 0; j < 17; j++) {
          let f = j / 17;
          glow(X, sq(1 + t / 1.3) * h - f * 3, Z, 1 - f, 0.62 * (1 - f), 0.21, 0.095, 0.265);
        }
        continue;
      }
      if (prev < 0) {
        flash = [X, h, Z, 1];
        let d = hypot(X - taxi.x, Z - taxi.z),
          k = clamp(45 / (d + 1), 0.13, 0.92);
        playFX('boom', k * 0.36, 0.87 + rnd() * 0.25, d / 343, 1.45);
      }
      let bf = exp(-t * 2.7);
      glow(X, h, Z, c[0] * bf, c[1] * bf, c[2] * bf, 14, 14);
      for (let [a, b, d, k] of o.dots) {
        let l = clamp((2.6 * k - t) * 1.8);
        if (!l) continue;
        for (let i = 0; i < 6; i++) {
          let q = max(0, t - i * 0.045),
            p = 1.49 * (1 - exp(-q * 0.98)),
            v =
              l * (1 - i * 0.147) * (i === 0 ? 1.9 : 0.71) * (0.94 + 0.16 * sin(session.time * 43 + a * 13));
          let w = i === 0 ? 0.397 : 0.206;
          glow(X + a * p, h + b * p - 1.36 * q * q, Z + d * p, c[0] * v, c[1] * v, c[2] * v, w, w, 0);
        }
      }
    }
  }
  function effects(dt, eye) {
    idx = 0;
    fireworks(dt);
    for (let l of trafficState.flow) glow(...l);
    let ux = sin(taxi.yaw),
      uz = cos(taxi.yaw);
    function local(a, Y, b, ...rest) {
      glow(
        taxi.x + a * uz + b * ux,
        Y + taxi.elevation + taxi.deckSlope * b * cos(taxi.yaw),
        taxi.z - a * ux + b * uz,
        ...rest,
      );
    }
    for (let s of [-1, 1]) {
      local(s * 0.907, 0.742, -2.845, 1.01 + taxi.brake, 0.044, 0.017, 1.19, 0.399, 1);
      local(s * 0.907, 0.744, -2.869, 0.217 + 0.24 * taxi.brake, 0.007, 0.003, 1.58, 0.83);
      if (taxi.lightsOn) {
        local(s * 0.743, 0.691, 2.774, 1, 1.31, 1.5, 1.47, 0.991, 1);
        for (let i = 0; i < 9; i++)
          local(
            s * (0.69 + i * 0.12),
            0.62,
            3 + i * 1.36,
            0.022,
            0.031,
            0.041,
            0.94 + i * 0.32,
            0.65 + i * 0.161,
          );
      }
      if (taxi.boost > 0.03) {
        local(
          s * 0.703,
          0.311,
          -2.699,
          0.16 * taxi.boost,
          1.04 * taxi.boost,
          1.54 * taxi.boost,
          1.19,
          1.18,
          1,
        );
        for (let i = 0; i < 8; i++)
          local(
            s * 0.703,
            0.29,
            -2.7 - i * 0.181,
            0.09 * taxi.boost,
            0.364 * taxi.boost,
            0.66 * taxi.boost,
            0.28,
            0.114,
          );
      }
      if (rnd() < dt * (13 + abs(taxi.speed) * 2.44))
        plumes.push([
          taxi.x + s * 0.72 * uz - 2.56 * ux,
          taxi.z - s * 0.72 * ux - 2.56 * uz,
          0,
          rnd(),
          s,
          taxi.sliding + 0.25,
          ux,
          uz,
          taxi.elevation,
        ]);
    }
    plumes = plumes.filter((p) => p[2] < 1.21);
    for (let p of plumes) {
      let a = (p[2] += dt),
        u = a * (1 + p[3]),
        f = 0.129 * p[5] * clamp(1 - a);
      glow(
        p[0] + u * (p[4] * p[5] - p[6]),
        p[8] + 0.25 + 0.61 * u,
        p[1] - u * p[7],
        f * 0.82,
        f * 0.89,
        f,
        0.37 + u,
        0.322 + u * 0.51,
      );
    }
    for (let t of near)
      for (let l of t.lights) {
        let dx = l[0] - eye[0],
          dz = l[2] - eye[2];
        if (dx * dx + dz * dz > 19000) continue;
        glow(
          l[0],
          l[1],
          l[2],
          l[3] * (1 - 0.61 * weather.day),
          l[4] * (1 - 0.61 * weather.day),
          l[5] * (1 - 0.61 * weather.day),
          l[6],
          l[7],
          l[8],
        );
        if (l[6] > 4 && weather.day < 0.48) {
          glow(l[0], l[1] - 0.32, l[2], 0.114, 0.059, 0.021, 6, 6);
          glow(l[0], l[1] - 0.16, l[2], 0.42, 0.252, 0.128, 3.66, 0.114);
        }
      }
    if (trip.onDuty && !trip.riding) local(0, 1.936, -0.52, 0.348, 0.177, 0.018, 1.05, 0.44, 0);
    for (let [a, b, c, d, f] of flakes) {
      let snowing = f < weather.ice;
      if (!snowing && f > weather.ice + weather.rain) continue;
      let X = mod(a + session.time * (snowing ? 1.79 : 2.6) + sin(b + session.time) * 0.36 - eye[0], 48) - 24,
        Z = mod(c - eye[2], 48) - 24,
        Y = taxi.elevation + mod(b - session.time * (snowing ? 1.26 : 10) * d, 19);
      let dist = hypot(X, Y - eye[1], Z);
      if (dist < 1.69) continue;
      let w = 0.012 + 0.014 * d + 0.0006 * dist,
        br = (0.45 + 0.29 * d) * clamp((25 - dist) / 16);
      if (snowing)
        glow(X + eye[0], Y, Z + eye[2], br * 0.91, br * 0.958, br, w, w * (1.27 + taxi.boost * 0.64), 2);
      else if (weather.rain > 0.02)
        glow(X + eye[0], Y, Z + eye[2], br * 0.108, br * 0.129, br * 0.144, w * 0.34, 0.072 + d * 0.095, 3);
    }
    for (let t of near)
      if (t.D === 0 || t.D === 4)
        for (let i = 0; i < 17; i++) {
          let a = mod(session.time * 0.41 + i * 0.059, 1),
            w = 1.9 * a + 0.44;
          glow(
            t.X + warp(t.Z + 13.6) - 6.32 + sin(i) * a * 1.7,
            a * 5 + 0.15,
            t.Z + 13.6 + cos(i) * 1.1,
            0.031 * (1 - a),
            0.032 * (1 - a),
            0.027 * (1 - a),
            w,
            w * 1.14,
          );
        }
    gl.useProgram(particle);
    gl.bindVertexArray(va);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, sparks.subarray(0, idx), gl.DYNAMIC_DRAW);
    drawParticles();
  }

  function resetParticles() {
    plumes = [];
    rockets = [];
    since = 3.1;
    flash = [0, 0, 0, 0];
  }
  function drawParticles() {
    gl.bindVertexArray(va);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, idx / 9);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  return {
    effects,
    resetParticles,
    drawParticles,
    get flash() {
      return flash;
    },
  };
}
