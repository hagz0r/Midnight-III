'use strict';

function createDistrictBuilder(geometry) {
  const { vertex, pole, box, label, quad, mesh } = geometry;
  const { sin, cos, PI, floor, abs, min, hypot, max } = Math;
  const { metal, black, amber, ink, lightRed, cream, lemon, jade, rose, blue, snow } = Materials;
  const { rng, TAU, clamp } = GameMath;
  const { world, offset, localZ, dimRoad, avenue, warp, bend, fork, arch, courtyard, alleyWidth, lotWidth } = Roads;
  let lights, poles, crowds, lamps, actors, fixtures, parked;
  function grass(x, z) {
    // Separate seed keeps the neighbourhood layout independent of detail level.
    const random = rng(Math.round(x * 823 + z * 173));
    for (let i = 0; i < 13; i++) {
      const a = x + random() * 1.7;
      const b = z + random() * 1.7;
      const top = 0.46 + random() * 0.54;
      for (const [dx, y, dz] of [
        [-0.052, 0.12, 0],
        [0.06, 0.12, 0.035],
        [0.12, top, 0.13],
        [0.105, top, 0.13],
      ]) {
        vertex(a + dx, y, b + dz, 0, 1, 0, 0.39, 0.33, 0.16, 0, (y - 0.12) * 3, 27);
      }
    }
  }
  function shadow(x, z, w, d) {
    for (let i = 0; i < 4; i++) {
      let a = i === 1 || i === 2 ? 1 : -1,
        b = i > 1 ? 1 : -1;
      vertex(x + a * w, 0.015, z + b * d, 0, 1, 0, 1, 1, 1, a, b, 10);
    }
  }
  function tree(x, z, h) {
    shadow(x, z, h * 0.38, h * 0.42);
    let w = h * 0.538;
    for (let i = 0; i < 4; i++)
      vertex(x, i > 1 ? h : 0, z, w, 0, 0, 1, 1, 1, (i == 0 || i == 3 ? -0.5 : 0.5) * w, i > 1 ? 0 : 1, 7);
  }
  function lamp(x, z, a) {
    fixtures.push({ x, z, r: 0, hw: 0.16, hl: 0.16, material: 'LAMP_POST' });
    shadow(x, z, 0.92, 0.92);
    let u = sin(a),
      v = cos(a);
    pole([x, 0, z], [x, 6.83, z], 0.098, metal, 1, 0.056);
    pole([x, 0, z], [x, 0.87, z], 0.19, black, 1, 0.128);
    pole([x, 6.53, z], [x + u * 1.57, 7.35, z + v * 1.57], 0.062, metal);
    x += u * 1.67;
    z += v * 1.67;
    box(x, 7.34, z, 0.51, 0.16, 1.04, black, 1, a);
    box(x, 7.236, z, 0.39, 0.073, 0.84, amber, 4, a);
    lights.push([x, 7.17, z, 0.512, 0.465, 0.256, 4.5, 4.5, 1]);
    poles.push([x, 7.17, z]);
  }
  function signals(i, j) {
    const z = j * 128;
    const x = i * 128 + warp(z);
    for (const side of [-1, 1]) {
      const dx = side * (13.8 + avenue(i));
      const dz = -side * (13.8 + avenue(j));
      const head = [x + 3.2 * side, 7.22, z - 3.2 * side];
      pole([x + dx, 9.18, z + dz], head, 0.036, metal, 1, 0.036, 4);
      pole(head, [x, 7.09, z], 0.036, metal, 1, 0.036, 4);
      box(head[0], 6.473, head[2], 0.56, 1.503, 0.56, black);
      for (const horizontal of [false, true]) {
        const xFace = head[0] + (horizontal ? -side * 0.304 : 0);
        const zFace = head[2] + (horizontal ? 0 : side * 0.304);
        for (const y of [5.994, 6.445, 6.896]) {
          pole([xFace, y, zFace], [head[0], y, head[2]], 0.207, metal, 1, 0.212, 8);
          box(xFace, y + 0.218, zFace, 0.52, 0.045, 0.52, ink);
        }
        actors.push({ x: xFace, z: zFace, horizontal, side: horizontal ? side : -side, i, j });
      }
    }
  }
  function sign(x, y, z, angle, w, h, id, col) {
    let u = cos(angle),
      v = -sin(angle),
      P = (a, b, c) => [x + u * a - v * c, y + b, z + v * a + u * c],
      vert = h > w;
    box(x, y, z, w + 0.082, h + 0.094, 0.21, ink, 1, angle);
    for (let k of [-1, 1]) {
      let a = k * w * 0.5,
        b = h * 0.5,
        d = k * 0.119;
      label(P(a, b, d), P(-a, b, d), P(-a, -b, d), P(a, -b, d), col, id, vert);
    }
    lights.push([
      x,
      y,
      z,
      col[0] * 0.147,
      col[1] * 0.147,
      col[2] * 0.147,
      w * 0.68 + 0.55,
      h * 0.65 + 0.55,
      0,
    ]);
    lamps.push([[x, y, z], col.map((c) => c * 0.62), [angle, w, h, id + 1]]);
  }
  function marquee(at, angle, palace) {
    const trim = palace ? rose : amber;
    const panel = (y, d, w, h, depth, tint, kind = 1) =>
      box(...at(0, y, d), w, h, depth, tint, kind, angle);
    panel(3.21, 1.53, 12.35, 0.39, 3.28, ink);
    panel(3.35, 3.19, 12.42, 0.069, 0.17, trim, 4);
    panel(3.068, 3.19, 12.42, 0.044, 0.17, cream, 4);
    for (let k = -12; k <= 12; k++) {
      const bulb = at(k * 0.482, 3.216, 3.19);
      box(...bulb, 0.124, 0.121, 0.133, cream, 4, angle);
      lights.push([...bulb, 0.77, 0.557, 0.231, 0.53, 0.53, 1]);
    }
    for (const side of [-1, 1]) {
      for (const t of [0, 0.287, 0.588])
        box(...at((5.75 - t) * side, 5.19, 0.52), 0.116, 4.71 - t * 1.91, 0.119, trim, 4, angle);
      box(...at(4.611 * side, 1.438, 0.38), 0.42, 2.88, 0.45, metal, 2, angle);
      box(...at(4.611 * side, 1.438, 0.62), 0.095, 2.88, 0.19, trim, 4, angle);
      for (const d of [1, 2.1]) {
        const lamp = at(side * 2.43, 2.995, d);
        box(...lamp, 1.21, 0.034, 0.19, cream, 4, angle);
        lights.push([...lamp, 0.33, 0.205, 0.098, 2.34, 1.21, 0]);
      }
    }
    if (palace) {
      for (let i = 0; i < 4; i++) {
        panel(5.47 + i * 0.34, 0.46, 9.02 - i * 1.29, 0.101, 0.18, i % 2 ? trim : cream, 4);
      }
      sign(...at(0, 8.19, 1.69), angle, 10.77, 2.37, 6, cream);
      for (const x of [-4.3, 4.3]) pole(at(x, 6.99, 0.018), at(x, 6.99, 1.71), 0.126, ink);
    }
  }
  function block(X, Z, dir, s, r, D, k, dark, stop) {
    if (!(D === 7 && k === 5 && s === 1 && !dir))
      fixtures.push({
        x: X + (dir ? 0 : s * 6),
        z: Z + (dir ? s * 6 : 0),
        r: dir ? 0 : PI / 2,
        hl: 5.97,
        hw: 6.17,
      });
    if (D === 7) return tashkent(X, Z, dir, s, r, k);
    if (D === 6) return tokyo(X, Z, dir, s, r, k);
    let a = dir ? (s > 0 ? PI : 0) : (-s * PI) / 2;
    let u = cos(a),
      v = -sin(a),
      W = 12.67,
      deep = 12,
      H = [12, 9.1, 34, 19, 18, 5.88][D] + floor(r() * [4, 2, 6, 5, 3, 1][D]) * 3.29;
    let C = [
      [0.35, 0.231, 0.182],
      [0.68, 0.383, 0.244],
      [0.22, 0.31, 0.282],
      [0.497, 0.318, 0.213],
      [0.475, 0.52, 0.493],
      [0.364, 0.31, 0.27],
    ][D].map((c) => c * (0.75 + r() * 0.56));
    if (D === 1 && r() < 0.44) C = [0.78, 0.737, 0.622];
    let at = (b, h, d) => [X + u * b - v * d, h, Z + v * b + u * d],
      B = (b, h, d, w, ht, z, c, k = 1) => box(...at(b, h, d), w, ht, z, c, k, a),
      P = (b, h, d, e, f, g, m, c) => pole(at(b, h, d), at(e, f, g), m, c, 1, m, 4);
    B(0, H / 2, -deep / 2, W, H, deep, C, dark ? 32 + D : 12 + D);
    if (dark && (D === 0 || D === 2 || D === 3)) {
      B(0, H, -6, W + 0.3, 0.37, deep + 0.32, ink);
      B(0, 3.41, 0.39, W, 0.32, 0.83, metal);
      for (let b of [-5, -1.68, 1.68, 5]) {
        B(b, 1.63, 0.19, 3.1, 3.2, 0.33, ink);
        for (let n = 0; n < 5; n++) B(b, 0.38 + n * 0.58, 0.38, 3, 0.052, 0.09, metal);
      }
      if (k === 6)
        sign(...at(2, 3.92, 0.48), a, 5.21, 0.94, D === 2 ? 19 : D === 3 ? 47 : 7, [0.54, 0.276, 0.12]);
      return;
    }
    B(0, H, -6, W + 0.39, 0.45, deep + 0.42, metal);
    B(0, 3.42, 0.1, W + 0.27, 0.236, 0.47, C);
    for (let b of [-6, 6]) B(b, H / 2, 0.073, 0.243, H, 0.285, C);
    if (D == 0 || D == 2 || D == 3) {
      let col = [lightRed, cream, lemon, jade, blue][floor(r() * 5)],
        id = floor(r() * 8);
      if (D == 2) {
        id += 16;
        col = [jade, lightRed, lemon, jade, rose][k % 5];
      }
      if (D == 3) {
        id += 32;
        col = [rose, lemon, cream, lightRed][k % 4];
      }
      if (D == 0 && k === 1 && s > 0) {
        col = lightRed;
        id = 0;
      }
      if (D === 0 && k == 2 && s > 0) {
        col = jade;
        id = 2;
      }
      if (D === 0 && dir) {
        col = [blue, rose, cream, jade, rose, cream, blue, lemon][k];
      }
      if (stop) id = D === 0 ? 5 : D === 2 ? 19 : 33;
      if (stop && D === 0) col = lemon;
      let h = D == 3 ? 2.29 : 1.59;
      sign(...at(0, 3.79 + h * 0.47, 0.484), a, D == 3 ? 11.44 : 9.37, h, id, col);
      B(0, 3.11, 0.832, W, 0.256, 1.77, ink);
      B(0, 3.17, 1.746, W, 0.099, 0.086, col, 4);
      for (let b of [-4.4, -1.57, 1.57, 4.4]) B(b, 1.623, 0.141, 0.139, 2.89, 0.31, metal);
      if (k % 2 || D == 2 || D == 3) {
        let high = D == 2 ? 8 : 6.17,
          txt = D == 2 ? 24 + floor(r() * 8) : D == 3 ? 40 + floor(r() * 4) : 8 + floor(r() * 6);
        let clr =
          D == 2
            ? [jade, lightRed, cream, lemon][floor(r() * 4)]
            : D == 3
              ? [lemon, rose, blue][floor(r() * 3)]
              : k === 1
                ? lightRed
                : [rose, jade, blue][floor(r() * 3)];
        if (D === 0 && dir && s < 0 && k === 1) clr = jade;
        sign(...at(-3.79, 7.88, 1.91), a + PI / 2, 1.66, high, txt, clr);
        for (let h of [5.6, 10]) B(-3.79, h, 1, 0.116, 0.105, 2, metal);
      }
      if (D == 0) {
        const theatre = stop || (dir && k === 2 && s < 0);
        if (theatre) marquee(at, a, stop);
        else if ((floor(abs(X + Z) / 17) + k) % 3 === 1) {
          for (let n = -3; n <= 3; n++)
            B(n * 1.65, 2.93, 1.04, 1.61, 0.47, 1.99, n % 2 ? ink : [0.52, 0.21, 0.11]);
          B(0, H + 0.29, -6, 13.57, 0.48, 13.54, C);
          B(0, H + 0.78, -6, 13.99, 0.52, 13.89, metal);
        }
        if (k === 4 || k === 7) {
          B(0, H + 2, -6, 7.71, 3.8, 6.21, metal);
          for (let b of [-4, 4]) B(b, H + 2, -3, 0.22, 4, 0.24, ink);
        }
        if (k === 1 || k === 6)
          for (let h = 6.65; h < H - 1; h += 3.29) {
            B(2, h, 0.57, 4.18, 0.138, 1.25, ink);
            B(2, h + 0.96, 1.14, 4.18, 0.082, 0.079, metal);
            for (let b of [0.05, 1.4, 2.76, 4]) B(b, h + 0.47, 1.14, 0.061, 0.94, 0.074, metal);
            P(0.19, h, 0.92, 3.8, h + 3.29, 0.92, 0.084, metal);
          }
        if (k % 3 == 0) {
          pole(at(0, H + 1, -3.6), at(0, H + 4.86, -3.6), 2.08, [0.258, 0.129, 0.062], 1, 2.08, 12);
          pole(at(0, H + 4.86, -3.6), at(0, H + 6.67, -3.6), 2.39, ink, 1, 0, 12);
        }
      }
      if (D == 2) {
        for (let n = 0; n < 5; n++) {
          let y = 6.7 + 3.29 * n;
          B(0, y, 0.26, W, 0.143, 0.78, metal);
          for (let b of [-0.26, 4.32]) {
            B(b, y + 0.64, 0.53, 0.99, 0.67, 0.58, [0.38, 0.43, 0.42]);
            B(b, y + 0.65, 0.84, 0.55, 0.42, 0.047, black);
          }
        }
        if (k % 3 == 0) sign(...at(1.88, 9.37, 2.33), a + 0.08, 5.74, 1.33, 16 + floor(r() * 8), jade);
      }
      if (D == 3) {
        for (let j = 0; j < 3; j++) B(0, 6.59 + j * 0.257, 0.33, W, 0.104, 0.14, j == 1 ? rose : lemon, 4);
        for (let b of [-5.72, 5.72]) B(b, H * 0.53, 0.267, 0.214, H * 0.89, 0.23, lemon, 4);
        for (let i = -7; i <= 7; i++) {
          let p = at(i * 0.828, 2.84, 1.74);
          lights.push([...p, 1, 0.578, 0.15, 0.488, 0.49, 1]);
        }
      }
    }
    if (D == 1) {
      for (let j = 0; j < 7; j++) {
        B(0, H + 0.49 + 0.873 * j, 0.11, W - 0.6 - j * 1.732, 0.91, 0.39, C);
        B(0, H + 0.94 + 0.873 * j, 0.14, W - 0.45 - j * 1.732, 0.105, 0.46, metal);
      }
      for (let side of [-1, 1])
        quad(
          at(-6.4 * side, H, -12),
          at(0, H + 6, -12),
          at(0, H + 6, 0),
          at(-6.4 * side, H, 0),
          [0.28, 0.183, 0.158],
          1,
          [u * side * 0.65, 0.71, v * side * 0.65],
        );
      B(0, H + 2.34, 0.35, 1.23, 2.4, 0.12, black);
      for (let b of [-4.26, 0, 4.26]) {
        B(b, 1.45, 0.12, 2.27, 2.9, 0.216, metal);
        B(b, 1.56, 0.259, 1.83, 2.29, 0.12, [0.49, 0.332, 0.198], 4);
        B(b, 1.51, 0.333, 0.137, 2.51, 0.081, black);
      }
      sign(...at(0, 3.64, 0.33), a, 4.24, 0.84, 48 + (k % 4), [0.741, 0.651, 0.426]);
    }
    if (D == 4) {
      B(0, H + 0.306, -6, 12.9, 0.262, 12.6, snow);
      for (let y = 3.42; y < H - 0.4; y += 3.29) {
        B(0, y, 0.177, W, 0.183, 0.156, snow);
        B(-2.4, y + 0.512, 0.73, 3.1, 0.96, 1.43, C);
        B(-2.4, y + 1.055, 0.74, 3.3, 0.155, 1.59, snow);
      }
      B(1.86, 1.454, 0.111, 2.46, 2.83, 0.391, ink);
      if (stop || k % 3 == 0)
        sign(...at(0.2, 3.52, 0.9), a, 6.5, 1.05, stop ? 54 : 52 + (k % 4), [0.815, 0.276, 0.138]);
      if (k == 1 || k == 5) {
        let p = at(0, 0, -17);
        pole(p, at(0, 42, -17), 2.31, [0.473, 0.211, 0.145], 1, 1.2, 12);
        for (let h of [30, 36, 40])
          pole(at(0, h, -17), at(0, h + 1.4, -17), 2.42 - h * 0.028, snow, 1, 2.4 - h * 0.028, 12);
        lights.push([...at(0, 42.1, -17), 1, 0.01, 0.004, 1, 1, 1]);
      }
    }
    if (D == 5) {
      for (let y of [3.36, H + 0.25])
        for (let b of [-1, 1]) {
          quad(
            at(-7.17, y, b * 7 - 6),
            at(7.17, y, b * 7 - 6),
            at(6.07, y + 2.37, -6),
            at(-6.07, y + 2.37, -6),
            ink,
            1,
            [0, 0.85, 0],
          );
          B(0, y, b * 7 - 6, 14.52, 0.253, 0.259, black);
          for (let p of [-1, 1]) P(p * 6.83, y, b * 7 - 6, p * 7.58, y + 0.53, b * 7 - 6, 0.141, ink);
        }
      for (let i = -6; i <= 6; i++) B(i, 1.63, 0.23, 0.171, 3.27, 0.33, ink);
      sign(...at(-4, 2.12, 0.66), a, 0.68, 2.41, 56 + (k % 8), cream);
      for (let p of [-2, 2]) {
        pole(at(p, 2, 0.862), at(p, 2.87, 0.862), 0.342, cream, 4, 0.31);
        lights.push([...at(p, 2.33, 0.865), 0.23, 0.21, 0.15, 1.62, 1.61]);
      }
    }
  }
  function tower(X, Z) {
    fixtures.push({ x: X, z: Z, r: 0, hl: 5, hw: 5 });
    let stone = [0.655, 0.509, 0.327];
    for (let i = 0; i < 3; i++) {
      let w = 10 - i * 1.49,
        H = 13 + i * 10;
      box(X, H * 0.5, Z, w, H, w, stone, 13);
      box(X, H, Z, w + 0.65, 0.67, w + 0.65, metal);
      for (let s of [-1, 1])
        for (let t of [-1, 1]) {
          box(X + s * w * 0.48, H - 3, Z + t * w * 0.48, 0.86, 8, 0.86, stone);
          pole(
            [X + s * w * 0.48, H + 1, Z + t * w * 0.48],
            [X + s * w * 0.48, H + 4, Z + t * w * 0.48],
            0.74,
            metal,
            1,
            0,
            6,
          );
        }
    }
    pole([X, 33, Z], [X, 39, Z], 3.54, stone, 13, 3.54, 8);
    pole([X, 39, Z], [X, 47, Z], 3.84, metal, 1, 0.05, 8);
    // At every approach the hands are stopped at the frequency on the tape.
    for (let side = 0; side < 4; side++) {
      const a = PI * side / 2;
      const face = (angle, distance, depth = 4) => [
        X + sin(a) * depth - cos(a) * distance * sin(angle),
        28 + distance * cos(angle),
        Z + cos(a) * depth + sin(a) * distance * sin(angle),
      ];
      pole(face(0, 0, 3.45), face(0, 0, 3.91), 1.99, ink, 1, 1.99, 24);
      pole(face(0, 0, 3.91), face(0, 0, 3.94), 1.93, lemon, 4, 0, 24);
      pole(face(0, 0, 3.94), face(0, 0, 3.96), 1.74, cream, 4, 0, 24);
      for (let mark = 0; mark < 12; mark++)
        pole(face(PI * mark / 6, 1.39), face(PI * mark / 6, 1.609), 0.059, ink);
      pole(face(0, 0), face(TAU * (2 + 17 / 60) / 12, 1.112), 0.091, ink);
      pole(face(0, 0), face(TAU * 17 / 60, 1.463), 0.069, ink);
    }
  }
  function palm(X, Z, r) {
    let H = 8 + r() * 6;
    pole([X, 0, Z], [X, H, Z], 0.272, [0.336, 0.218, 0.122], 1, 0.134);
    for (let j = 0; j < 13; j++) {
      let a = j * 2.4,
        pt = (l, h, w) => [X + sin(a) * l + cos(a) * w, H + h, Z + cos(a) * l - sin(a) * w],
        d = 1 + r() * 1.42;
      quad(
        pt(0, 0, 0),
        pt(1.78, d - 0.84, 0.55),
        pt(3.2, d - 2.12, 0),
        pt(1.78, d - 0.84, -0.55),
        [0.141, 0.347, 0.097],
        1,
        [0, 1, 0],
      );
    }
  }
  function gate(X, Z) {
    for (let s of [-1, 1]) {
      pole([X + 8.21 * s, 0, Z], [X + 7.96 * s, 8, Z], 0.33, [0.322, 0.128, 0.083], 1, 0.29);
      pole([X + 9 * s, 8, Z], [X + s * 11, 8.58, Z], 0.242, ink);
    }
    box(X, 7.99, Z, 18.72, 0.513, 0.779, ink);
    box(X, 6.59, Z, 19.47, 0.37, 0.54, metal);
    box(X, 7.37, Z, 1.36, 1.49, 0.47, black);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const x = X + (4.38 + i * 0.85) * side;
        const height = 0.52 + i * 0.177;
        pole([x, 6.56, Z], [x, 6.35, Z], 0.044, ink);
        pole([x, 6.35, Z], [x, 6.35 - height, Z], 0.245, cream, 4, 0.263, 9);
        box(x, 6.35 - height, Z, 0.41, 0.1, 0.416, black);
      }
    }
  }
  function garland(x, z, width, district) {
    const point = (t) => [x, 7.51 + t * t * 1.58, z + width * t];
    for (let k = -10; k < 10; k++) {
      const p = point(k * 0.1);
      pole(p, point((k + 1) * 0.1), 0.023, ink, 1, 0.023, 4);
      if (district === 1) {
        box(p[0], p[1] - 0.139, p[2], 0.123, 0.227, 0.139, amber, 4);
        lights.push([p[0], p[1] - 0.12, p[2], 1.014, 0.673, 0.367, 1.26, 1.26, 1]);
      } else if (district === 2 && k % 2) {
        pole(p, [x, p[1] - 0.715, p[2]], 0.358, lightRed, 4, 0.373, 10);
        box(x, p[1] - 0.725, p[2], 0.534, 0.099, 0.546, amber, 4);
        box(x, p[1] - 0.937, p[2], 0.069, 0.423, 0.069, lightRed, 4);
        lights.push([x, p[1] - 0.39, p[2], 1.08, 0.154, 0.041, 1.533, 1.503, 0]);
      } else if (district === 7) {
        const end = point((k + 1) * 0.1);
        const tip = [x + 0.39, p[1] - 1.27, p[2] + width * 0.05];
        quad(p, end, tip, tip, [jade, lemon, cream, lightRed][Math.abs(k) % 4], 4);
      }
    }
  }
  function ferryCrane(x, z) {
    const steel = [0.307, 0.455, 0.493];
    for (const side of [-1, 1]) {
      box(x + side * 4, 28, z, 1.216, 56, 1.37, steel, 2);
      pole([x + side * 4, 56, z], [x, 68, z], 0.506, steel, 2);
      pole([x, 68, z], [x, 56, z + side * 24], 0.148, steel, 2);
    }
    box(x, 56, z, 10, 1.526, 5, steel);
    box(x, 56, z, 1.513, 1.38, 51, steel);
    box(x, 56.74, z, 1.55, 0.195, 50.84, jade, 4);
    box(x, 54, z + 4, 2.814, 2.88, 3.5, amber, 4);
    lights.push([x, 68, z, 1.21, 0.085, 0.013, 1.83, 1.83, 1]);
  }
  function bigWheel(x, z) {
    const hub = [x, 22, z];
    const point = (angle, r) => [x, 22 + cos(angle) * r, z + sin(angle) * r];
    for (const side of [-1, 1]) {
      pole([x, 0, z + 7 * side], hub, 0.47, lemon, 4, 0.36);
      pole([x + 0.091, 0, z + 7 * side], hub, 0.194, cream, 4, 0.12);
    }
    for (let i = 0; i < 48; i++) {
      const a = TAU * i / 48, b = TAU * (i + 1) / 48;
      pole(point(a, 18.5), point(b, 18.5), 0.174, rose, 4);
      pole(point(a, 17.4), point(b, 17.4), 0.077, cream, 4);
      if (i % 3) continue;
      pole(hub, point(a, 18.43), 0.086, lemon, 4);
      box(...point(a, 18.64), 1.71, 1.66, 1.72, i % 2 ? lightRed : amber, 4);
      lights.push([...point(a, 18.92), 0.85, 0.33, 0.047, 2.2, 2.2, 1]);
    }
    pole([x - 1.16, 22, z], [x + 1.16, 22, z], 2.318, lightRed, 4, 2.318, 24);
    pole([x + 1.16, 22, z], [x + 1.19, 22, z], 2.318, cream, 4, 0, 24);
  }
  function broadcastTower(x, z) {
    const corner = (side, y, w) => [x + sin(side * PI / 2) * w, y, z + cos(side * PI / 2) * w];
    for (let side = 0; side < 4; side++) pole(corner(side, 0, 12), corner(side, 16, 12), 0.598, ink);
    for (let tier = 0; tier < 7; tier++) {
      const w = 12 - tier * 1.57;
      const h = 16 + tier * 8;
      const tint = tier % 2 ? cream : lightRed;
      for (let side = 0; side < 4; side++) {
        const a = corner(side, h, w);
        pole(a, corner(side, h + 8, w - 1.57), 0.42, tint, 4, 0.39, 4);
        pole(a, corner(side + 1, h + 8, w - 1.57), 0.173, tint, 4, 0.171, 4);
      }
    }
    for (const y of [45, 68]) {
      const w = y === 45 ? 9.11 : 4.65;
      pole([x, y, z], [x, y + 3.7, z], w, ink, 1, w, 9);
      pole([x, y + 1, z], [x, y + 2.3, z], w + 0.14, jade, 4, w + 0.14, 9);
    }
    pole([x, 70, z], [x, 86, z], 1.37, rose, 4, 0.151);
    lights.push([x, 86, z, 1.49, 0.23, 0.068, 3.2, 3.2, 1]);
  }
  function stationArch(x, z, width, id, tint) {
    const stone = [0.514, 0.496, 0.457];
    for (const side of [-1, 1]) {
      const end = x + side * width;
      box(end, 4.17, z, 0.559, 8.34, 0.586, stone);
      box(end, 4.11, z - 0.315, 0.148, 8.22, 0.07, tint, 4);
      pole([end, 5.79, z], [end - side * 2.118, 7.93, z], 0.171, stone);
    }
    box(x, 8.03, z, 2 * width, 0.558, 0.92, metal);
    box(x, 8.371, z, 2 * width + 0.283, 0.147, 1.193, tint, 4);
    sign(x, 7.782, z - 0.58, PI, 9.193, 1.733, id, tint);
  }
  function beginTile() {
    lights = [];
    poles = [];
    crowds = [];
    lamps = [];
    actors = [];
    fixtures = [];
    parked = [];
  }
  function practiceTile({ region, z, halfSize }) {
    beginTile();
    const random = rng(region + 897);
    const accent = [amber, cream, jade, lemon, blue, cream, rose, lemon][region];
    const walls = [];
    for (const side of [-1, 1]) {
      for (const dir of [0, 1]) {
        const angle = dir ? (side > 0 ? PI : 0) : (-side * PI) / 2;
        const point = (t, d) => (dir ? [t, z + side * d] : [side * d, z + t]);
        const [x, b] = point(0, halfSize + 0.4);
        walls.push({ x, z: b, r: angle, hw: halfSize + 0.5, hl: 0.4, top: 1.02 });
        box(x, 0.51, b, halfSize * 2 + 1, 1.02, 0.8, metal, 1, angle);
        for (let t = -halfSize + 4; t < halfSize; t += 8) {
          const [a, c] = point(t, halfSize - 0.02);
          box(a, 0.8, c, 5.85, 0.17, 0.06, accent, 4, angle);
        }
        for (let t = -112; t <= 112; t += 32) {
          lamp(...point(t, halfSize + 2), angle);
          if ((t + 112) % 64 === 0) {
            const [px, pz] = point(t, halfSize + 1);
            pole([px, 0, pz], [px, 17, pz], 0.23, metal, 1, 0.13);
            box(px, 16, pz, 6, 2.4, 0.8, black, 1, angle);
            for (const k of [-2, 0, 2]) {
              const [lx, lz] = point(t + k, halfSize + 0.52);
              box(lx, 16, lz, 1.72, 1.96, 0.21, cream, 4, angle);
              lights.push([lx, 16, lz, 1, 0.86, 0.67, 6, 5, 1]);
            }
          }
          const [a, c] = point(t, halfSize + 9 + random() * 6);
          block(a, c, dir, side, random, region, floor(random() * 8), false, false);
          block(a + (dir ? 12.8 : 0), c + (dir ? 0 : 12.8), dir, side, random, region, 1, true, false);
        }
      }
    }
    return { fixtures: walls, mesh: mesh(), lights, poles, crowds, X: 0, Z: z, lamps, actors, parked };
  }
  // The curb drops to street level across each driveway. Split exactly at
  // the two ends of the slope so even a cut spanning two tiles is seamless.
  function sidewalk(loc, junction, winter, entrance) {
    const start = 8 + junction;
    const cuts = [];
    for (let t = start; t < 64; t += 4) cuts.push(t);
    cuts.push(64);
    if (entrance !== null) {
      for (const sign of [-1, 1]) {
        for (const slope of [0, 1.15]) {
          const t = entrance + sign * (alleyWidth / 2 + slope);
          if (t > start && t < 64) cuts.push(t);
        }
      }
      cuts.sort((a, b) => a - b);
    }
    const level = (t) => entrance === null ? 1 : clamp((abs(t - entrance) - alleyWidth / 2) / 1.15);
    const edge = winter ? 0.26 : 0.152;
    for (let k = 1; k < cuts.length; k++) {
      const a = cuts[k - 1], b = cuts[k];
      const from = level(a), to = level(b);
      if (max(from, to) < 0.001 || b - a < 0.001) continue;
      quad(
        loc(a, 7.52, 0), loc(b, 7.52, 0), loc(b, 7.67, edge * to), loc(a, 7.67, edge * from),
        winter ? snow : [0.531, 0.507, 0.433], 1, [0, 1, 0],
      );
      quad(
        loc(a, 7.67, edge * from), loc(b, 7.67, edge * to), loc(b, 12, 0.094 * to), loc(a, 12, 0.094 * from),
        winter ? snow : [0.32, 0.326, 0.296], 11, [0, 1, 0],
      );
    }
  }

  // Each corner owns a quarter of the lot and its parked cars. Shortcuts
  // stay loaded independently of which street the player entered from.
  function parking(yard, sx, sz, district) {
    const half = lotWidth / 2;
    const at = (u, v, y) => [yard.x + u * sx, y, yard.z + v * sz];
    const slab = (x, z, w, d, y, tint, material) =>
      quad(at(x, z, y), at(x + w, z, y), at(x + w, z + d, y), at(x, z + d, y), tint, material, [0, 1, 0]);
    slab(0, 0, half, half, 0.008, metal, 44);
    // Inside a sharp bend the back of a building can occupy the western row.
    if (sx < 0 && bend(yard.south)) return;
    const paint = district === 4 ? [0.91, 0.52, 0.12] : [0.96, 0.89, 0.68];
    const random = rng(Math.round(yard.x * 17 + yard.z * 41) + sx * 7 + sz);
    const first = 5.6;
    const spacing = 3.64;
    const back = half - 0.45;
    slab(back, first, 0.127, 3 * spacing, 0.021, paint, 11);
    for (let n = 0; n <= 3; n++) {
      slab(back - 6.53, first + n * spacing, 6.53, 0.123, 0.021, paint, 11);
    }
    const space = floor(random() * 3);
    const [x, , z] = at(back - 3.26, first + (space + 0.5) * spacing, 0);
    const angle = sx * (random() < 0.68 ? -1 : 1) * PI / 2;
    const model = sz < 0 ? 1 + floor(random() * 3) : floor(random() * 4);
    parked.push([x, z, angle, model]);
    fixtures.push({ x, z, r: angle, hw: 1.08, hl: 2.8, top: 1.56, material: 'CAR' });
  }

  function passage(yard, horizontal, side, extra, district) {
    const x = horizontal ? yard.x : side > 0 ? yard.west : yard.east;
    const z = horizontal ? side > 0 ? yard.south : yard.north : yard.z;
    const a = horizontal ? (side === 1 ? 0 : PI) : side * PI / 2;
    const c = cos(a), s = sin(a);
    const at = (u, y, d) => [x + c * u + s * d, y, z - s * u + c * d];
    const panel = (u, y, d, w, h, depth, tint, kind = 1) =>
      box(...at(u, y, d), w, h, depth, tint, kind, a);
    const half = alleyWidth / 2;
    const end = abs(horizontal ? z - yard.z : x - yard.x) - lotWidth / 2;
    const gate = extra + 12.21;
    const accent = [jade, cream, lightRed, rose, blue, amber, rose, jade][district];
    const stone = [0.4, 0.35, 0.323];
    const wall = [12, 13, 14, 15, 16, 17, 14, 13][district];
    const start = extra + 6.47;
    quad(
      at(-half, 0.008, start), at(half, 0.008, start), at(half, 0.008, end), at(-half, 0.008, end),
      metal, 44, [0, 1, 0],
    );
    for (const sign of [-1, 1]) {
      const u = sign * (half + 0.41);
      const depth = gate + 6;
      const [px, , pz] = at(u, 0, depth);
      fixtures.push({ x: px, z: pz, r: a, hw: 0.41, hl: 6 });
      panel(u, 4.41, depth, 0.82, 8.82, 12, stone, wall);
      panel(u, 4.32, gate, 0.91, 8.64, 0.54, metal);
      panel(u, 3.93, gate - 0.29, 0.119, 7.32, 0.08, accent, 4);
      panel(sign * (half - 0.06), 0.61, depth, 0.17, 0.37, 12, ink);
      for (const d of [gate + 1.7, gate + 9.83]) {
        const lamp = at(sign * (half - 0.18), 3.36, d);
        panel(sign * (half - 0.18), 3.36, d, 0.23, 0.11, 1.62, cream, 4);
        poles.push(lamp);
        lights.push([...lamp, 0.64, 0.44, 0.26, 1.41, 1.41, 1]);
      }
      const line = sign * (half - 0.54);
      quad(
        at(line, 0.021, gate), at(line + 0.133, 0.021, gate),
        at(line + 0.133, 0.021, end), at(line, 0.021, end), cream, 11, [0, 1, 0],
      );
    }
    // A projecting, double-sided P is readable from either direction.
    const blade = half + 0.41;
    panel(blade, 4.72, gate - 1.18, 0.3, 2.22, 1.94, ink);
    panel(blade, 4.72, gate - 1.18, 0.32, 2.087, 1.79, [0.027, 0.17, 0.55], 4);
    for (const sign of [-1, 1]) {
      const face = blade + sign * 0.17;
      panel(face, 4.72, gate - 1.18 - sign * 0.38, 0.04, 1.49, 0.209, cream, 4);
      panel(face, 5.04, gate - 1.18 + sign * 0.38, 0.04, 0.77, 0.209, cream, 4);
      for (const y of [5.36, 4.72]) panel(face, y, gate - 1.18, 0.04, 0.21, 0.83, cream, 4);
    }
    lamps.push([at(blade, 4.72, gate - 1.18), [0.134, 0.42, 0.93]]);
    panel(0, 8.39, gate, 10.77, 1.13, 1.06, metal);
    panel(0, 7.86, gate - 0.52, 10.77, 0.093, 0.14, accent, 4);
    if (district === 0 || district === 3) {
      for (let n = 0; n < 4; n++)
        panel(0, 8.87 + 0.27 * n, gate - 0.55, 9.89 - n * 2.05, 0.098, 0.15, n % 2 ? accent : amber, 4);
      for (let n = -7; n <= 7; n++) panel(n * 0.62, 8.324, gate - 0.56, 0.143, 0.148, 0.14, cream, 4);
    } else if (district === 1 || district === 7) {
      for (let n = 0; n < 4; n++)
        panel(0, 9.12 + 0.6 * n, gate, 8.56 - 2.04 * n, 0.645, 0.98, stone, wall);
      for (const sign of [-1, 1]) pole(at(sign * 4.23, 5.87, gate), at(sign * 2.31, 7.89, gate), 0.19, stone);
    } else if (district === 4) {
      panel(0, 8.99, gate, 11.12, 0.21, 1.32, snow);
      for (let n = -4; n <= 4; n++)
        pole(at(n - 0.23, 8.09, gate - 0.54), at(n + 0.23, 8.67, gate - 0.54), 0.075, cream, 1, 0.075, 4);
    } else {
      panel(0, 8.91, gate, 12.32, 0.29, 2.56, ink);
      for (let n = -3; n <= 3; n++) {
        const d = gate - 0.86;
        pole(at(n * 1.28, 7.23, d), at(n * 1.28, 7.92, d), 0.27, accent, 4, 0.28, 8);
        panel(n * 1.28, 7.19, d, 0.42, 0.087, 0.42, ink);
      }
    }
  }

  function district(i, j) {
    let r = rng(72363 + Math.imul(i, 678671) + Math.imul(j, 100077)),
      X = i * 128,
      Z = j * 128,
      D = world(i, j),
      center = offset(j) === 0 && offset(i) <= 2;
    beginTile();
    let highway = D === 2 && offset(i) === 0 && localZ(Z) >= 128 && localZ(Z) <= 640;
    let beach = D === 3 && offset(i) % 3 === 0;
    if (highway) bridge(X, Z);
    if (beach) shore(X, Z, -1);
    if (!highway && D !== 1 && D !== 5 && (!dimRoad(i, j, 0) || !dimRoad(i, j, 1)))
      signals(i, j);
    const column = localZ(X) / 128;
    const row = localZ(Z) / 128;
    const landmark = (x, z) => column === x && row === z;
    if ((D === 1 || D === 2 || D === 7) && !highway && !dimRoad(i, j, 1)) {
      for (const t of [-31, 31]) garland(X + warp(Z) + t, Z, 13 + avenue(j), D);
    }
    if (D === 2 && landmark(0, 6)) {
      for (const side of [-1, 1]) ferryCrane(X + 34 * side, Z + 28);
      stationArch(X + warp(Z + 31), Z + 31, 11.61, 19, jade);
    }
    if (D === 3 && landmark(0, 0)) bigWheel(X + 53, Z - 36);
    if (D === 4 && landmark(-3, 5)) stationArch(X + warp(Z + 35), Z + 35, 10.77, 54, amber);
    if (D === 6 && (landmark(0, 0) || landmark(4, -2))) broadcastTower(X + 48, Z + 39);
    if (D === 7 && landmark(-4, 1)) stationArch(X + warp(Z + 39), Z + 39, 16.89, 14, jade);
    if (D === 6 && offset(i) % 3 === 1) wires(X, Z);
    for (let s of [-1, 1]) {
      for (let dir of [0, 1]) {
        let dark = dimRoad(i, j, dir),
          extra = avenue(dir ? j : i),
          junction = avenue(dir ? i : j);
        let pos = (t, b, h = 0) => (
          (b += extra),
          dir ? [X + warp(Z) + t, h, Z + s * b] : [X + warp(Z + t) + s * b, h, Z + t]
        );
        if (highway && !dir) {
          for (let n of [-52, -22, 22, 52]) {
            let v = pos(n, 44),
              H = 21 + r() * 37;
            fixtures.push({ x: v[0], z: v[2], r: 0, hl: 9.5, hw: 8 });
            box(v[0], H / 2, v[2], 16, H, 19, [0.18, 0.27, 0.34], 14);
            if (n === 22) sign(v[0], 18, v[2] - 9.67, PI, 11, 3, 19, jade);
          }
          continue;
        }
        const bank = D === 1 && s === -1 && dir === 0 && offset(i) % 3 === 0;
        const waterfront = bank || (beach && !dir && s === -1);
        for (let t of [-47, -25, 25, 47]) {
          let [a, _, c] = pos(t, waterfront ? 8.48 : 10.36);
          if (!dark || t === 25 * s) lamp(a, c, dir ? (s > 0 ? PI : 0) : (-s * PI) / 2);
          if (D == 3 && !dir) palm(...[a + s * 1.96, c + 5], r);
          if (D == 5 || D == 4) {
            for (let q = 0; q < 2; q++) {
              let [p, _, w] = pos(t + q * 4, 10.1 + r() * 1.45);
              tree(p, w, 6 + r() * 8);
              if (D === 5) grass(p - 1, w - 1);
            }
          }
        }
        for (let tr of [-1, 1]) {
          const loc = (t, b, h) => pos(tr * t, b, h);
          const yard = courtyard(i + min(0, dir ? tr : s), j + min(0, dir ? s : tr));
          const entry = yard && tr * (dir ? yard.x - X - warp(Z) : yard.z - Z);
          sidewalk(loc, junction, D === 4, entry);
          if (yard) {
            if (dir) parking(yard, -tr, -s, D);
            if (tr > 0) passage(yard, dir, s, extra, D);
          }
          if (D === 3) {
            if (dir) {
              const visitors = rng(1561 + i * 2927 + j * 5413 + tr * 127 + s * 31);
              for (let n = 0; n < 3; n++) {
                const [x, , z] = pos(tr * (28 + 9 * n), 8.68);
                crowds.push([x, z, dir, tr, visitors() * TAU, visitors()]);
              }
            }
            if (!(beach && ((!dir && s === -1) || (dir && tr === -1)))) {
              let v = pos(tr * 37, !dir && bend(Z + tr * 37) ? 25.5 : 13.44);
              const resortId = center && !dir && s > 0 && tr > 0 ? 1 : floor(r() * 8);
              const royal = !dir && tr > 0 && landmark(5, -2);
              resort(v[0], v[2], s, dir, r, royal ? 1 : resortId);
            }
            continue;
          }
          if (bank) {
            for (let t = 11; t < 64; t += 3) {
              quad(
                loc(t, 9.33, 0.19),
                loc(t + 3, 9.33, 0.19),
                loc(t + 3, 21, 0.19),
                loc(t, 21, 0.19),
                [0.09, 0.216, 0.245],
                22,
                [0, 1, 0],
              );
              let p = loc(t, 9.18, 0.12),
                b = loc(t + 3, 9.18, 0.12);
              fixtures.push({
                x: (p[0] + b[0]) / 2,
                z: (p[2] + b[2]) / 2,
                r: Math.atan2(p[0] - b[0], p[2] - b[2]),
                hw: 0.07,
                top: 1.16,
                hl: hypot(p[0] - b[0], p[2] - b[2]) / 2,
              });
              pole(p, loc(t, 9.18, 1.16), 0.062, metal, 1, 0.06, 4);
              pole(loc(t, 9.18, 1.076), loc(t + 3, 9.18, 1.076), 0.059, metal, 1, 0.059, 4);
            }
          }
          for (let q = dir ? 1 : 0; q < 4; q++) {
            if (yard && tr > 0 && q === 3) continue;
            let t = tr * (19.24 + 12.78 * q);
            if (highway && abs(t) < 43) continue;
            let sweep = !dir && bend(Z + t) !== 0 && q > 0;
            let [a, _, c] = pos(t, (bank ? 21.2 : 12.21 + r() * 0.27) + (sweep && q !== 3 ? 3.65 : 0));
            if (sweep && q === 2 && D !== 6) {
              if (D !== 4) {
                tree(a, c, 8);
                continue;
              }
            }
            if (dir && junction > 0 && q === 1) continue;
            if (dir && highway && abs(t) < 44) continue;
            if (D == 2 && !dir && q === 1 && !highway) {
              for (let p of [-6, 0, 6]) box(a - s * 4.89, 0.38, c + p, 1, 0.75, 5.76, metal);
            }
            if (D == 4 && q % 3 == 2) {
              if (!dir && tr > 0 && offset(j) % 2 === 0) winterFair(a, c);
              continue;
            }
            let stop = center && !dir && s > 0 && tr > 0 && q === 1;
            if (D === 0 && landmark(3, 0) && dir && s < 0 && tr > 0 && q === 2) stop = true;
            if (D === 1 && center && !dir && s > 0 && tr > 0 && q < 2) continue;
            if (dark && !stop && ((q === 1 && r() < 0.45) || D === 5 || (D === 4 && q !== 0))) {
              for (let m of [-4, 0, 4]) tree(a + (dir ? m : 0), c + (dir ? 0 : m), 6 + r() * 11);
              continue;
            }
            block(a, c, dir, s, r, D, q + (tr > 0 ? 4 : 0), dark && !stop, stop);
          }
          if (D == 1 && center && s == 1 && tr == 1 && !dir) tower(X + warp(Z + 26) + 22, Z + 26);
          for (let n = 0; n < (dark ? 1 : D == 4 ? 1 : 3); n++) {
            let [a, _, c] = pos(tr * (27 + r() * 22), 8.49 + r() * 0.47);
            crowds.push([a, c, dir, tr, r() * TAU, r()]);
          }
        }
      }
    }
    if (D == 5 && offset(i) !== 4 && (center || offset(j) % 5 === 3)) gate(X + warp(Z + 34), Z + 34);
    if (D == 2 && !highway && offset(j) % 3 === 1) {
      for (let s of [-1, 1]) {
        box(X + warp(Z) + s * 10, 4, Z, 1.1, 8, 1.18, metal);
      }
      box(X + warp(Z), 8.07, Z, 128, 1.12, 6.1, metal);
      for (let a of [-2.78, 2.78]) box(X + warp(Z), 7.53, Z + a, 128, 0.071, 0.127, jade, 4);
    }
    return { fixtures, mesh: mesh(), lights, poles, crowds, X, Z, lamps, actors, parked, D };
  }
  function bridge(X, Z) {
    let t0 = localZ(Z),
      slab = [0.148, 0.167, 0.19],
      iron = [0.33, 0.324, 0.31],
      red = [1.4, 0.08, 0.03];
    for (let t = max(68, t0 - 64); t < min(700, t0 + 64); t += 4) {
      let b = Z + t - t0;
      for (let k of [-1, 1]) {
        let l = k === 1 ? jade : rose;
        let L = (m, d, h) => [X + warp(b + m) + k * fork(t + m) + d, arch(t + m) + h, b + m];
        let edge = (m) => min(fork(t + m), 7.35);
        function strip(a, c, h, j, tint, kind = 1) {
          quad(L(0, a, h), L(4, a, h), L(4, c, j), L(0, c, j), tint, kind, [0, 1, 0]);
        }
        quad(
          L(0, -k * edge(0), 0.018),
          L(4, -k * edge(4), 0.018),
          L(4, k * 7.4, 0.018),
          L(0, k * 7.4, 0.018),
          slab,
          23,
          [0, 1, 0],
        );
        strip(0, k * 7.4, -0.72, -0.72, ink);
        strip(k * 7.35, k * 7.36, -0.76, 0.81, iron);
        strip(k * 6.91, k * 7, 0.025, 0.025, cream, 4);
        strip(k * 7.32, k * 7.34, 0.65, 0.759, l, 4);
        if (t % 8 === 0) strip(k * 3.43, k * 3.53, 0.026, 0.026, cream, 4);
        if (edge(0) >= 7.34) {
          strip(-k * 7.34, -k * 7.33, -0.76, 0.68, metal);
          strip(-k * 7.31, -k * 7.29, 0.55, 0.66, lemon, 4);
          strip(0, -k * 7.33, -0.72, -0.72, ink);
        }
        if (t % 24 === 0) {
          pole(L(0, k * 7.34, 0), L(0, k * 7.34, 6), 0.083, metal);
          pole(L(0, k * 7.34, 5.98), L(0, k * 4.75, 6), 0.083, metal);
          lights.push([...L(0, k * 4.76, 5.89), 0.323, 0.681, 0.6, 3, 3, 1]);
          poles.push(L(0, k * 4.76, 5.89));
        }
        if (t % 64 === 32 && arch(t) > 2) {
          let v = L(0, k * 4, 0);
          box(v[0], v[1] / 2, v[2], 1.83, v[1], 2.34, iron);
        }
        if (t === 344 || t === 424) {
          for (let s of [-1, 1]) {
            let d = s * 7.69,
              v = L(0, d, 0);
            box(v[0], v[1] + 14, v[2], 1.15, 33, 2, iron);
            box(v[0], v[1] + 14, v[2] - 0.995, 0.32, 32, 0.14, l, 4);
            for (let n = -5; n <= 5; n++)
              if (n)
                pole(
                  L(0, d, 28.4 - abs(n) * 1.47),
                  L(8 * n, d, 0.72),
                  0.074,
                  [0.84, 0.68, 0.48],
                  4,
                  0.067,
                  3,
                );
          }
          let v = L(0, 0, 0);
          box(v[0], v[1] + 23, v[2], 16, 1.32, 1.83, iron);
          sign(...L(0, 0, 9.5), PI, 8.22, 1.45, k === 1 ? 17 : 22, l);
        }
        if (t === 84 || t === 668) {
          let R = t === 84 ? 1 : -1;
          pole(L(0, k * 7.2, 0), L(0, k * 7.2, 9.1), 0.27, iron);
          pole(L(0, k * 7.2, 9.1), L(0, 0, 9.1), 0.25, metal);
          pole(L(-0.3 * R, k * 7.2, 0.85), L(-0.3 * R, k * 7.2, 8.99), 0.077, l, 4);
          sign(...L(0, k * 3.55, 7.97), R === 1 ? PI : 0, 6.77, 1.61, k === 1 ? 19 : 16, l);
        }
        if (t === 180) sign(...L(0, k * 4, 6.86), PI, 6.8, 1.53, k === 1 ? 19 : 16, l);
      }
    }
  }
  function shore(X, Z, side) {
    const extra = avenue(Math.round(X / 128));
    const crossing = avenue(Math.round(Z / 128));
    const pt = (u, v, y) => [X + warp(Z + v) + side * (u + extra), y, Z + v];
    // The promenade joins both sidewalks. Keep the lamp posts on dry land.
    const waterEdge = 4 * Math.ceil((13 + crossing) / 4);
    for (const sign of [-1, 1]) {
      const z = sign * waterEdge;
      const rail = pt(37.5, z, 0.7);
      fixtures.push({ x: rail[0], z: rail[2], r: 0, hw: 18.5, hl: 0.08, top: 1.1 });
      for (let i = 0; i <= 10; i++) {
        const x = 19 + i * 3.7;
        pole(pt(x, z, 0.18), pt(x, z, 1.1), 0.068, metal);
        lights.push([...pt(x, z, 1.05), 0.49, 0.175, 0.052, 0.93, 0.93, 1]);
      }
      pole(pt(19, z, 1.04), pt(56, z, 1.04), 0.053, cream, 4);
      pole(pt(19, z, 0.51), pt(56, z, 0.51), 0.034, metal);
    }
    for (let t = -64; t < 64; t += 4) {
      if (abs(t + 2) < 10 + crossing) continue;
      const dry = abs(t + 2) < waterEdge;
      for (let [a, b, h, k, c] of [
        [10, 19, 0.2, 1, [0.7, 0.49, 0.31]],
        dry ? [19, 56, 0.18, 11, [0.39, 0.35, 0.31]] : [19, 56, 0.18, 24, [0.04, 0.16, 0.2]],
      ])
        quad(pt(a, t, h), pt(a, t + 4, h), pt(b, t + 4, h), pt(b, t, h), c, k, [0, 1, 0]);
      let m = pt(9.84, t, 0),
        n = pt(9.84, t + 4, 0);
      fixtures.push({
        x: (m[0] + n[0]) / 2,
        z: (m[2] + n[2]) / 2,
        r: Math.atan2(n[0] - m[0], 4),
        hl: hypot(n[0] - m[0], 4) / 2,
        hw: 0.055,
        top: 1.1,
      });
      pole(pt(9.84, t, 0.2), pt(9.84, t, 1.1), 0.052, metal);
      pole(pt(9.84, t, 1), pt(9.84, t + 4, 1), 0.048, cream, 4);
      if (t % 16 == 0) {
        let v = pt(16, t, 0.22);
        pole(v, pt(16, t, 2.66), 0.052, metal);
        pole(pt(16, t, 2.3), pt(16, t, 2.98), 1.63, t % 32 ? rose : lemon, 4, 0.05, 8);
        for (let n = 0; n < 2; n++) {
          let [a, y, b] = pt(14 + n * 2, t + 2, 0.47);
          box(a, y, b, 1, 0.18, 2.16, cream);
        }
      }
      if (t % 8 === 0) {
        lights.push([...pt(10, t, 1.09), 0.37, 0.14, 0.041, 1, 1]);
        lights.push([...pt(42, t, 0.26), 0.12, 0.034, 0.142, 1.5, 1]);
      }
    }
  }
  function resort(X, Z, s, dir, r, id) {
    let a = dir ? (s > 0 ? PI : 0) : (-s * PI) / 2,
      u = cos(a),
      v = -sin(a);
    let P = (w, y, d) => [X + u * w - v * d, y, Z + v * w + u * d],
      B = (w, y, d, l, h, z, c, k = 1) => box(...P(w, y, d), l, h, z, c, k, a);
    let round = r() > 0.49,
      H = 6.9 + r() * 4.6,
      tint = [0.66, 0.37, 0.23],
      accent = [lemon, rose, jade, lightRed][id % 4];
    let center = P(0, 0, -12);
    fixtures.push({ x: center[0], z: center[2], r: a, hw: 21.48, hl: 9.46 });
    B(0, H * 0.5, -12, 43, H, 19, tint, 15);
    if (round) {
      pole(P(0, 0, -11), P(0, H + 2, -11), 12.8, tint, 15, 12.8, 28);
      for (let i = 0; i < 4; i++)
        pole(
          P(0, H + i * 0.53, -11),
          P(0, H + i * 0.53 + 0.18, -11),
          13.01,
          i % 2 ? lemon : accent,
          4,
          13.02,
          32,
        );
      for (let i = -6; i <= 6; i++) {
        let q = i * 0.218;
        B(12.97 * sin(q), 2.87, 12.97 * cos(q) - 11, 0.26, 5.74, 0.23, lemon, 4);
      }
    } else {
      for (let i = 0; i < 5; i++)
        B(0, H + i * 0.42, -10, 44 - i * 0.89, 0.16, 20 - i * 0.5, i % 2 ? accent : lemon, 4);
      for (let i = -5; i <= 5; i++) {
        B(i * 4, H * 0.5, -1.4, 0.7, H, 2.8, tint);
        B(i * 4, H * 0.5, 0.04, 0.16, H, 0.13, accent, 4);
      }
    }
    B(0, 3.54, 0, 21, 0.52, 6, ink);
    B(0, 3.51, 3.1, 21, 0.18, 0.23, lemon, 4);
    sign(...P(0, 5.83, 2.34), a, 18.8, 3.53, 32 + (id % 8), accent);
    for (let i = -10; i <= 10; i++) lights.push([...P(i, 3.32, 3.15), 1, 0.55, 0.112, 0.69, 0.54, 1]);
    if (id % 2 === 0) {
      let v = P(13, 0, -4);
      pole(v, P(13, H + 8, -4), 0.29, ink);
      for (let i = 0; i < 12; i++) {
        let q = (TAU * i) / 12;
        pole(
          P(13, H + 7, -4),
          P(13 + 3.83 * sin(q), H + 7 + 3.83 * cos(q), -4),
          0.082,
          i % 2 ? lemon : rose,
          4,
          0.028,
          4,
        );
      }
      sign(...P(13, H + 7, -3.42), a, 4.89, 2.12, 37, cream);
    }
  }
  function tokyo(X, Z, dir, s, r, k) {
    let a = dir ? (s > 0 ? PI : 0) : (-s * PI) / 2,
      u = cos(a),
      v = -sin(a),
      h = !dir && k === 5 ? 7.15 : [7.15, 10.42, 13.8, 23.4, 40][floor(r() * 5)],
      t = [0.31, 0.41, 0.61];
    let P = (w, y, d) => [X + u * w - v * d, y, Z + v * w + u * d],
      B = (w, y, d, l, h, z, c, k = 1) => box(...P(w, y, d), l, h, z, c, k, a);
    let light = [rose, jade, cream, lightRed][(k + (s > 0 ? 1 : 0)) % 4];
    t = [
      [0.55, 0.62, 0.74],
      [0.73, 0.33, 0.27],
      [0.42, 0.51, 0.81],
      [0.26, 0.31, 0.53],
    ][(k + dir) % 4];
    if (k % 3 !== 1) {
      B(0, 2.98, 0.76, 10.6, 0.29, 1.76, ink);
      B(0, 2.76, 1.61, 10.6, 0.38, 0.09, k % 2 ? lightRed : jade, 4);
      for (let z = -4; z <= 4; z += 2) {
        B(z, 1.34, 0.09, 0.113, 2.73, 0.14, ink);
        if (k % 2 === 0) {
          pole(P(z, 1.89, 1.36), P(z, 2.56, 1.36), 0.264, lightRed, 4, 0.26, 8);
          B(z, 1.86, 1.36, 0.36, 0.13, 0.37, ink);
          B(z, 2.2, 1.64, 0.07, 0.27, 0.065, ink);
        }
      }
    }
    if (k === 6 || k === 1) {
      let t0 = P(0, 0, 2);
      pole(t0, P(-0.21, 3.41, 2), 0.19, ink, 1, 0.12);
      fixtures.push({ x: t0[0], z: t0[2], hl: 0.14, hw: 0.14, r: 0 });
      for (let i = 0; i < 7; i++) {
        let w = sin(2.2 * i) * 2.34,
          y = 3.4 + 1.65 * cos(i * 1.85),
          d = 2.9 + cos(2.2 * i);
        pole(P(-0.16, 2.54, 2), P(w, y + 0.39, d), 0.11, ink, 1, 0.047);
        for (let j = 0; j < 5; j++) {
          let q = i * 3.11 + j * 2.38,
            center = P(w + 0.73 * cos(q), y + 0.8 + 0.46 * sin(q), d + 0.65 * sin(q * 3.1));
          for (let [u, v] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ])
            vertex(...center, 0, 1, 0, 1.44 + 0.22 * sin(q), 1.22 + 0.25 * cos(q), q, u, v, 26);
        }
      }
    }
    B(0, h / 2, -6, 12.36, h, 12, t, 14);
    B(0, h, -6, 12.8, 0.35, 12.6, ink);
    for (let j = 3.45; j < h; j += 3.29) {
      B(0, j, 0.4, 12.7, 0.28, 1.6, ink);
      if (k % 2) B(0.34, j + 0.3, 0.99, 11.7, 0.46, 0.16, [0.48, 0.36, 0.4]);
      else B(0, j + 0.14, 1.24, 12, 0.08, 0.08, light, 4);
    }
    if (!dir && k === 5) return;
    if (k % 3 === 0) {
      let H = h + 3.28;
      B(0, H, -4.3, 11, 5.2, 0.51, ink);
      sign(...P(0, H, -3.9), a, 10.86, 4.87, 16 + k, light);
      for (let i of [-4, 4]) B(i, h + 1, -4.4, 0.17, 2, 0.19, ink);
    }
    B(0, h + 1.4, -4, 5, 2.83, 5, metal);
    pole(P(0, h + 2, -4), P(0, h + 7, -4), 0.055, ink);
    B(0, h + 6, -4, 3, 0.08, 0.08, ink);
    sign(...P(-4.1, 6.21, 1.61), a + PI * 0.5, 1.41, 5.47, 56 + k, light);
    if (k % 2) sign(...P(1, 3.97, 0.87), a, 7.5, 1.66, 16 + k, light);
    if (k % 3 === 1) {
      B(3.1, 1.51, 1.12, 1.89, 2.78, 1.18, [0.93, 0.08, 0.12]);
      B(3.1, 1.86, 1.75, 1.55, 1.35, 0.13, cream, 4);
      for (let j = 0; j < 5; j++) B(2.5 + j * 0.3, 1.98, 1.85, 0.15, 0.64, 0.12, j % 2 ? lightRed : blue, 4);
    }
  }
  function wires(X, Z) {
    for (let s of [-1, 1]) {
      let V = (b, h, w = 0) => [X + s * (9.72 + avenue(Math.round(X / 128))) + warp(Z + b) + w, h, Z + b];
      for (let q = -48; q < 48; q += 32) {
        fixtures.push({ x: V(q, 0)[0], z: V(q, 0)[2], r: 0, hl: 0.16, hw: 0.16 });
        pole(V(q, 0), V(q, 12.66), 0.17, ink, 1, 0.11);
        for (let y of [8.6, 10.5]) {
          pole(V(q, y, -1.54), V(q, y, 1.54), 0.082, ink);
          for (let w of [-1.33, -0.65, 0.52, 1.3])
            for (let n = 0; n < 4; n++) {
              if (abs(q + n * 8 + 4) < 12) continue;
              let pt = (j) => V(q + j * 8, y + 0.22 - sin((j * PI) / 4) * (0.66 + 0.1 * w), w);
              pole(pt(n), pt(n + 1), 0.033, ink, 1, 0.033, 3);
            }
        }
      }
      fixtures.push({ x: V(48, 0)[0], z: V(48, 0)[2], r: 0, hl: 0.16, hw: 0.16 });
      pole(V(48, 0), V(48, 12), 0.13, ink);
    }
  }

  function winterFair(X, Z) {
    tree(X, Z, 13);
    for (let n = 0; n < 42; n++) {
      let u = n / 42,
        a = u * 31,
        d = (1 - u) * 2.63 + 0.26;
      lights.push([
        X + sin(a) * d,
        1.34 + 10.7 * u,
        Z + d * cos(a),
        ...(n % 3 ? [0.96, 0.49, 0.11] : [0.09, 0.35, 0.9]),
        0.63,
        0.62,
        1,
      ]);
    }
    for (let s of [-1, 1]) {
      box(X, 0.7, Z + s * 4, 3.2, 1.42, 2.33, [0.33, 0.154, 0.08]);
      box(X, 2.63, Z + s * 4, 3.83, 0.31, 2.78, snow);
      for (let k of [-1, 1]) box(X + k * 1.36, 1.92, Z + s * 4, 0.14, 1.34, 2.31, metal);
      box(X, 2.39, Z + s * 4, 3.32, 0.12, 2.54, lemon, 4);
    }
  }
  function tashkent(X, Z, dir, s, r, k) {
    const a = dir ? (s > 0 ? PI : 0) : (-s * PI) / 2,
      u = cos(a),
      v = -sin(a),
      P = (w, y, d) => [X + u * w - v * d, y, Z + v * w + u * d],
      B = (w, y, d, l, h, z, c, t = 1) => box(...P(w, y, d), l, h, z, c, t, a);
    let lime = [0.95, 0.834, 0.62],
      clay = [0.75, 0.49, 0.26],
      tile = [0.032, 0.489, 0.509],
      shade = [0.13, 0.205, 0.187],
      h = 6.48 + 3.29 * floor(r() * 4);
    if (k === 5 && s === 1 && !dir) {
      for (let i = 0; i < 15; i++) {
        let q = (i * TAU) / 15,
          col = P(5.7 * sin(q), 0, 5.7 * cos(q) - 5.9);
        fixtures.push({ x: col[0], z: col[2], hl: 0.19, hw: 0.19, r: 0 });
        pole(P(5.7 * sin(q), 0, 5.7 * cos(q) - 5.9), P(5.7 * sin(q), 4.47, 5.7 * cos(q) - 5.9), 0.21, lime);
      }
      for (let i = 0; i < 7; i++) {
        let q = (i * PI) / 14,
          b = q + PI / 14;
        pole(
          P(0, 4.45 + 5.31 * sin(q), -5.9),
          P(0, 4.45 + 5.31 * sin(b), -5.9),
          6.52 * cos(q),
          i % 2 ? tile : [0.053, 0.348, 0.428],
          1,
          6.52 * cos(b),
          24,
        );
      }
      pole(P(0, 4.05, -5.9), P(0, 4.52, -5.9), 6.6, lime, 1, 6.6, 24);
      for (let i of [-5.43, 5.43]) {
        pole(P(i, 0, -0.85), P(i, 10.5, -0.85), 0.76, lime, 1, 0.59, 10);
        pole(P(i, 10.47, -0.85), P(i, 10.98, -0.85), 0.91, clay, 1, 0.91, 10);
        pole(P(i, 10.95, -0.85), P(i, 12.94, -0.85), 0.9, tile, 1, 0.03, 10);
      }
      return;
    }
    B(0, h * 0.5, -6, 12.58, h, 12, k % 3 ? lime : clay, 13);
    for (let y = 3.24; y < h + 0.5; y += 3.29) {
      B(0, y, 0.49, 12.83, 0.3, 1.35, lime);
      if (y < h - 1) {
        B(-0.23, y + 1.57, 0.08, 10.81, 2.16, 0.15, shade);
        for (let b of [-5.5, -2.8, 0, 2.8, 5.5]) B(b, y + 1.71, 0.61, 0.22, 3.1, 1.27, lime);
        B(0, y + 0.64, 1.18, 11.38, 0.816, 0.18, k % 2 ? lime : tile);
      }
    }
    B(0, 1.62, 0.12, 11, 3, 0.23, shade);
    for (let b = -5; b <= 5; b++) B(b, 2.91, 1, 1, 0.32, 2.15, b % 2 ? lime : k % 2 ? tile : clay);
    if (k % 2 === 0) {
      pole(P(-3, 0, 2), P(-3, 6, 2), 0.33, [0.33, 0.225, 0.107], 1, 0.14);
      for (let n = 0; n < 5; n++) {
        let c = [0.184 + r() * 0.14, 0.346 + r() * 0.18, 0.08],
          t = n * 2.4,
          b = -3 + sin(t) * 1.67,
          d = 2 + cos(t) * 1.6,
          y = 5.32 + r() * 2.65;
        pole(P(-3, 3.1, 2), P(b, y, d), 0.13, shade, 1, 0.08, 4);
        pole(P(b, y - 1.78, d), P(b, y, d), 0.51, c, 1, 2.37, 7);
        pole(P(b, y, d), P(b, y + 2.45, d), 2.37, c, 1, 0.068, 7);
      }
      shadow(...[P(-3, 0, 3)[0], P(-3, 0, 3)[2], 8.6, 8.6]);
    }
  }
  return { district, practiceTile };
}
