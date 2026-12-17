'use strict';

// The original procedural cab is authored in road coordinates. Fit its body
// between the bumper tips and the top of the roof sign, independently of tyres.
function taxiMeshFit(spec) {
  const width = (spec.halfTrack + spec.tireHalfWidth) / 1.094;
  const rear = spec.originHeight + spec.rearBumperZ;
  const vertical = (spec.height - rear) / (2.0215 - 0.383);
  const depth = (z) => spec.length / (2 * (z > 0 ? 2.748 : 2.855));
  const position = (x, y, z) => [x * width, rear + (y - 0.383) * vertical, z * depth(z)];
  return { width, vertical, depth, position };
}

function createModels({ session, taxi: player }, geometry) {
  const { unit, cross, sub } = GameMath;
  const { min, max, floor, sin, PI } = Math;
  const { quad, pole, box, label, mesh, buf } = geometry;
  const spec = player.handling;
  const fit = taxiMeshFit(spec);
  const driver = spec.driverSeat[0] / fit.width;
  const steeringHub = fit.position(driver, 1.096, 0.45);
  function taxiMesh() {
    for (let i = 0; i < buf.length; i += 12) {
      if (buf[i + 11] === 30 || buf[i + 11] === 31) continue;
      const z = buf[i + 2];
      [buf[i], buf[i + 1], buf[i + 2]] = fit.position(buf[i], buf[i + 1], z);
      [buf[i + 3], buf[i + 4], buf[i + 5]] = unit([
        buf[i + 3] / fit.width,
        buf[i + 4] / fit.vertical,
        buf[i + 5] / fit.depth(z),
      ]);
    }
    return mesh();
  }
  const { glass, black, chrome, nickel, ink, metal, red, gold, cream } = Materials;
  function auto(paint, taxi = true, hero = false, interior = false) {
    const body = [
      [-2.71, 0.87, 0.35, 0.947],
      [-2.627, 1.025, 0.285, 1.004],
      [-2.37, 1.071, 0.249, 1.058],
      [-1.52, 1.068, 0.224, 1.104],
      [-0.44, 1.034, 0.224, 1.056],
      [0.87, 1.026, 0.226, 1.067],
      [1.74, 1.067, 0.251, 1.032],
      [2.46, 1.021, 0.28, 0.951],
      [2.67, 0.923, 0.317, 0.876],
    ];
    function loft(rows, material, k) {
      let R = rows.map(([z, w, y, h]) => [
        [-w * 0.88, y, z],
        [-w, y + 0.157, z],
        [-w, h - 0.126, z],
        [-w * 0.93, h - 0.042, z],
        [-w * 0.75, h - 0.007, z],
        [0, h + 0.022, z],
        [w * 0.75, h - 0.007, z],
        [w * 0.93, h - 0.042, z],
        [w, h - 0.126, z],
        [w, y + 0.157, z],
        [w * 0.88, y, z],
      ]);
      let normals = R.map((row, j) =>
        row.map((p, i) =>
          unit(
            cross(
              sub(R[min(R.length - 1, j + 1)][i], R[max(0, j - 1)][i]),
              sub(row[min(10, i + 1)], row[max(0, i - 1)]),
            ),
          ),
        ),
      );
      for (let j = 1; j < R.length; j++)
        for (let i = 0; i < 10; i++) {
          let a = R[j - 1],
            b = R[j],
            u = normals[j - 1],
            v = normals[j];
          quad(a[i], b[i], b[i + 1], a[i + 1], material, k, null, [u[i], v[i], v[i + 1], u[i + 1]]);
        }
      for (let j of [0, R.length - 1]) {
        let a = R[j];
        for (let i = 0; i < 5; i++)
          quad(a[i], a[i + 1], a[9 - i], a[10 - i], material, k, [0, 0, j ? 1 : -1]);
      }
    }

    loft(body, paint, 2);
    if (interior) {
      // Reuse the painted bonnet. Only the interior trim faces the driver's eye.
      box(0, 1.035, 0.79, 1.94, 0.188, 0.62, ink);
      box(0, 1.132, 0.91, 1.86, 0.014, 0.024, nickel, 2);
      box(driver, 1.145, 0.68, 0.55, 0.09, 0.29, black);
      for (const side of [-1, 1]) {
        pole([side * 0.95, 1.05, 1.13], [side * 0.84, 1.64, 0.52], 0.052, ink);
        box(side * 1.03, 1.16, 0.75, 0.19, 0.13, 0.085, metal, 2, side * 0.28);
      }
      const rim = (angle) => [
        driver + sin(angle) * 0.218,
        1.096 + Math.cos(angle) * 0.21,
        0.45 + Math.cos(angle) * 0.045,
      ];
      for (let i = 0; i < 32; i++) {
        const band = i === 0 || i === 31;
        pole(rim((i * PI) / 16), rim(((i + 1) * PI) / 16), 0.017, band ? gold : black, 29);
      }
      const hub = [driver, 1.096, 0.45];
      for (const angle of [-1.34, 1.34, PI]) pole(hub, rim(angle), 0.021, metal, 29);
      box(...hub, 0.133, 0.085, 0.067, black, 29);
      return taxiMesh();
    }
    const roof = [
      [-1.69, 0.949, 0.928, 1.093],
      [-1.394, 0.897, 0.94, 1.398],
      [-1.107, 0.855, 0.95, 1.619],
      [-0.797, 0.861, 0.95, 1.664],
      [0.456, 0.837, 0.951, 1.644],
      [0.637, 0.857, 0.958, 1.59],
      [1.215, 0.91, 0.924, 1.065],
    ];
    loft(roof, glass, 3);
    loft(
      [
        [-1.26, 0.846, 1.49, 1.575],
        [-1.04, 0.862, 1.53, 1.66],
        [-0.67, 0.873, 1.549, 1.695],
        [0.4, 0.841, 1.532, 1.671],
        [0.653, 0.849, 1.49, 1.603],
      ],
      paint,
      2,
    );
    for (let s of [-1, 1]) {
      for (let i = 1; i < roof.length; i++) {
        let a = roof[i - 1],
          b = roof[i];
        pole([s * a[1] * 0.94, a[3] - 0.033, a[0]], [s * b[1] * 0.94, b[3] - 0.033, b[0]], 0.045, paint, 2);
      }
      pole([s * 0.931, 1.062, -1.613], [s * 0.783, 1.58, -1.167], 0.116, paint, 2, 0.073);
      pole([s * 0.907, 1.038, -0.28], [s * 0.854, 1.59, -0.28], 0.054, black);
      pole([s * 0.95, 1.043, -1.729], [s * 0.945, 1.038, 1.168], 0.022, chrome, 2);
      const mirrorExtent = (Math.cos(0.26) * 0.195 + sin(0.26) * 0.095) / 2;
      const mirror = hero ? spec.width / (2 * fit.width) - mirrorExtent : 1.061;
      if (hero) pole([s * 0.91, 1.04, 0.82], [s * mirror, 1.12, 0.835], 0.031, ink);
      box(s * mirror, 1.134, 0.835, 0.195, 0.161, 0.095, nickel, 2, s * 0.26);
      box(s * 1.052, 0.272, 0, 0.076, 0.074, 2.47, nickel, 2);
      const radius = hero ? spec.wheelRadius : 0.406;
      const track = hero ? spec.halfTrack : 0.972;
      const halfWidth = hero ? spec.tireHalfWidth : 0.112;
      const hubHeight = hero ? radius : 0.408;
      for (const z of hero ? [spec.rearAxle, spec.frontAxle] : [-1.72, 1.716]) {
        const hub = (outset) => [s * (track + halfWidth + outset), hubHeight, z];
        const tire = hero ? 30 : 1;
        const rim = hero ? 31 : 2;
        const segments = hero ? 20 : 18;
        pole(hub(-2 * halfWidth), hub(0), radius, ink, tire, radius, segments);
        pole(hub(0), hub(0.003), radius, ink, tire, 0, segments);
        pole(hub(0.007), hub(0.017), radius * (0.275 / 0.406), nickel, rim, 0, 18);
        pole(hub(0.025), hub(0.046), radius * (0.158 / 0.406), metal, rim, 0, 12);
      }
      if (taxi)
        for (let i = -8; i <= 9; i++)
          box(s * 1.042, 0.922 + (i & 1) * 0.067, i * 0.132, 0.027, 0.069, 0.131, ink);
      box(s * 0.91, 0.72, -2.686, 0.224, 0.476, 0.141, nickel, 2);
      box(s * 0.91, 0.737, -2.768, 0.173, 0.428, 0.041, [0.184, 0.021, 0.009]);
      for (let h of [0.622, 0.804]) {
        box(s * 0.907, h, -2.792, 0.151, 0.133, 0.036, red, 5);
        box(s * 0.907, h, -2.816, 0.109, 0.048, 0.018, [1.35, 0.382, 0.122], 5);
      }
      box(s * 0.681, 0.431, -2.753, 0.098, 0.219, 0.172, metal, 2);
      box(s * 0.64, 0.342, -2.714, 0.225, 0.069, 0.076, black);
      box(s * 0.743, 0.681, 2.638, 0.441, 0.255, 0.105, black);
      for (let u of [0.643, 0.831])
        pole([s * u, 0.679, 2.702], [s * u, 0.679, 2.718], 0.088, [1.4, 1.18, 0.755], 6, 0, 12);
      for (let j = 0; j < 2; j++) box(s * 1.046, 0.799, j * 1.14 - 1.06, 0.039, 0.047, 0.212, nickel, 2);
    }
    box(0, 0.383, -2.73, 2.167, 0.165, 0.215, nickel, 2);
    box(0, 0.38, -2.846, 2.08, 0.039, 0.018, black);
    box(0, 0.825, -2.718, 1.579, 0.019, 0.032, nickel, 2);
    box(0, 0.876, -2.728, 0.144, 0.062, 0.032, nickel, 2);
    box(0, 0.598, -2.738, 0.564, 0.199, 0.033, ink);
    box(0, 0.598, -2.762, 0.505, 0.157, 0.019, [0.864, 0.472, 0.087], 4);
    let plate = [
      '111101111001111',
      '101111111101101',
      '111001010010010',
      '111001111001111',
      '001010111010100',
      '111101101101111',
    ];
    plate.forEach((a, k) => {
      for (let j = 0; j < 15; j++)
        if (a[j] === '1')
          box(
            -0.201 + k * 0.075 + (j % 3) * 0.017,
            0.643 - floor(j / 3) * 0.022,
            -2.782,
            0.017,
            0.022,
            0.014,
            black,
          );
    });
    box(0, 0.552, 2.665, 1.056, 0.43, 0.079, black);
    for (let i = 0; i < 8; i++) box(0, 0.408 + i * 0.047, 2.712, 1.022, 0.015, 0.012, nickel, 2);
    const front = hero ? 0.383 + (spec.frontBumperZ - spec.rearBumperZ) / fit.vertical : 0.321;
    box(0, front, 2.673, 2.091, 0.153, 0.15, nickel, 2);
    if (taxi) {
      box(0, 1.727, -0.32, 0.913, 0.087, 0.409, ink);
      box(0, 1.884, -0.32, 0.819, 0.275, 0.302, [1, 0.64, 0.112], hero ? 19 : 4);
      for (let s of [-1, 1])
        label(
          [-s * 0.403, 2.016, -0.32 - s * 0.16],
          [s * 0.403, 2.016, -0.32 - s * 0.16],
          [s * 0.403, 1.758, -0.32 - s * 0.16],
          [-s * 0.403, 1.758, -0.32 - s * 0.16],
          [1.5, 1.04, 0.297],
          14,
          false,
          hero ? 21 : 20,
        );
    }
    return hero ? taxiMesh() : mesh();
  }
  const carmesh = auto(gold, true, true),
    cockpit = auto(gold, true, true, true),
    fleet = [
      auto(gold),
      auto([0.134, 0.186, 0.199], false),
      auto([0.43, 0.093, 0.041], false),
      auto([0.743, 0.696, 0.557], false),
    ];
  function person(coat, wave, phase, hat, id = -1) {
    let skin = [0.672, 0.443, 0.329],
      boots = [0.103, 0.098, 0.086];
    for (let n of [-1, 1]) {
      let d = sin(phase) * 0.289 * n,
        foot = [n * 0.121, 0.13, d],
        knee = [n * 0.12, 0.489, d * 0.51 + 0.06];
      pole([n * 0.096, 0.86, 0], knee, 0.102, black, 1, 0.079);
      pole(knee, foot, 0.082, black, 1, 0.061);
      box(foot[0], 0.085, d + 0.059, 0.148, 0.133, 0.303, boots);
      let el = [n * 0.315, 1.106, -d * 0.52],
        hand = [n * 0.328, 0.812, -d + 0.084];
      if (wave && n === 1) {
        el = [0.471, 1.562, 0.084];
        hand = [0.516 + sin(phase) * 0.183, 1.96, 0.116];
      }
      pole([n * 0.18, 1.411, 0], el, 0.095, coat, 1, 0.078);
      pole(el, hand, 0.078, coat, 1, 0.054);
      box(...hand, 0.086, 0.146, 0.103, skin);
    }
    pole([0, 0.628, 0], [0, 1.351, 0], 0.256, coat, 1, 0.232, 9);
    pole([0, 1.351, 0], [0, 1.486, 0], 0.236, coat, 1, 0.145, 9);
    pole([0, 1.441, 0], [0, 1.537, 0], 0.129, boots);
    pole([0, 1.5, 0], [0, 1.704, 0], 0.092, skin, 1, 0.148, 8);
    pole([0, 1.659, -0.029], [0, 1.804, -0.029], 0.164, hat, 1, 0.098, 9);
    pole([0, 1.804, -0.029], [0, 1.833, 0], 0.098, hat, 1, 0.014);
    if (id >= 0) {
      if ([7, 8, 9, 11, 13].includes(id)) pole([0, 1.32, -0.107], [0, 1.74, -0.061], 0.19, hat, 1, 0.163, 9);
      if ([0, 1, 3, 4, 13, 15, 18].includes(id)) {
        pole([0, 1.36, 0], [0, 1.53, 0], 0.249, id === 1 ? cream : coat, 1, 0.218, 9);
        pole([0, 0.31, 0], [0, 0.98, 0], 0.297, coat, 1, 0.223, 10);
      }
      if ([2, 6, 12, 19].includes(id)) {
        box(0, 1.329, 0.21, 0.149, 0.22, 0.055, [0.88, 0.842, 0.73]);
        box(0.011, 1.199, 0.24, 0.054, 0.37, 0.04, id === 19 ? red : ink);
      }
      if ([5, 9].includes(id)) {
        pole([0, 1.37, 0], [0, 1.55, 0], 0.275, chrome, 1, 0.248, 9);
        box(0, 1.08, -0.266, 0.46, 0.59, 0.21, coat);
      }
      if (id === 7) box(0, 1.81, 0.04, 0.234, 0.2, 0.17, [0.93, 0.69, 0.72]);
      if ([10, 11].includes(id)) box(0, 1.65, 0.114, 0.262, 0.058, 0.048, ink);
    }
    if ([2, 12, 15, 19].includes(id)) pole([0, 1.7, 0], [0, 1.719, 0], 0.239, hat, 1, 0.234, 12);
    return mesh();
  }
  const pedestrians = [],
    hailing = new Map();
  function passengerMesh(id, wave) {
    let frame = floor(session.time * (wave ? 3.7 : 8)) % 8,
      key = id * 16 + frame + (wave ? 8 : 0);
    if (!hailing.has(key)) {
      let tint = [
        '262441',
        '8b614c',
        '171e27',
        '9d3631',
        '786443',
        'ce432d',
        '393b4c',
        'ee889d',
        '1c363f',
        'ed7631',
        '3f3343',
        '54739f',
        '67432e',
        '4b613d',
        '28203b',
        '737352',
        '2b2225',
        '8a9a93',
        '716d42',
        '33373a',
      ][id];
      let rgb = tint.match(/../g).map((n) => parseInt(n, 16) / 255);
      let hair = [2, 15].includes(id)
        ? [0.38, 0.34, 0.29]
        : [9, 11, 13].includes(id)
          ? [0.48, 0.204, 0.079]
          : ink;
      hailing.set(key, person(rgb, wave, (frame * PI) / 4, hair, id));
    }
    return hailing.get(key);
  }
  for (let i = 0; i < 8; i++) {
    pedestrians.push(person(i % 2 ? [0.247, 0.127, 0.088] : [0.109, 0.161, 0.142], false, (i * PI) / 4, ink));
  }
  function rickshaw() {
    let sea = [0.065, 0.63, 0.54];
    box(0, 0.63, 0, 1.38, 0.56, 2.31, sea, 2);
    box(0, 1.07, -0.38, 1.24, 0.47, 1.05, ink);
    box(0, 1.51, 0.87, 1.29, 0.79, 0.11, glass, 3);
    box(0, 1.95, -0.07, 1.56, 0.19, 2.37, gold, 2);
    for (let s of [-1, 1]) {
      for (let b of [-1, 0.89]) pole([s * 0.64, 0.82, b], [s * 0.64, 1.96, b], 0.042, metal);
      box(s * 0.53, 0.68, -1.17, 0.23, 0.18, 0.06, red, 5);
      box(s * 0.47, 0.73, 1.14, 0.22, 0.22, 0.11, cream, 6);
    }
    for (let [a, b] of [
      [0, 1.08],
      [-0.67, -0.76],
      [0.67, -0.76],
    ]) {
      pole([a - 0.105, 0.299, b], [a + 0.105, 0.299, b], 0.29, ink, 1, 0.29, 12);
      for (let k of [-1, 1]) pole([a + k * 0.1, 0.299, b], [a + k * 0.12, 0.299, b], 0.29, ink, 1, 0.01, 12);
    }
    return mesh();
  }
  fleet.push(rickshaw(), auto([0.81, 0.062, 0.026], false));
  box(0, 0.792, -0.59, 0.087, 0.579, 1.193, gold, 2);
  box(0, 1.273, -0.59, 0.057, 0.412, 1.156, glass, 3);
  box(0, 1.513, -0.59, 0.08, 0.048, 1.166, gold, 2);
  const doorPanel = taxiMesh();
  return { carmesh, cockpit, fleet, doorPanel, passengerMesh, pedestrians, steeringHub };
}
