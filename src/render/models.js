'use strict';

function createModels({ session, taxi: player }, geometry) {
  const { unit, cross, sub, lerp } = GameMath;
  const { min, max, floor, sin, cos, PI } = Math;
  const { quad, pole, box, label, mesh, data } = geometry;
  const spec = player.handling;
  const fit = taxiMeshFit(spec);
  const driver = spec.driverSeat[0] / fit.width;
  const steeringHub = fit.position(driver, 1.04, 0.45);
  const gaugeCenter = fit.position(driver, 1.174, 0.8);
  const gaugeSpacing = 0.106 * fit.width;
  function taxiMesh() {
    const buf = data();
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
  const enamel = 38;
  const stripe = 39;

  function numberPlate() {
    // MNT 217. Lay the glyphs out from the driver's side, facing rearward.
    const characters = [
      ['10001', '11011', '10101', '10001', '10001'],
      ['10001', '11001', '10101', '10011', '10001'],
      ['11111', '00100', '00100', '00100', '00100'],
      ['11111', '00001', '11111', '10000', '11111'],
      ['00100', '01100', '00100', '00100', '01110'],
      ['11111', '00001', '00010', '00100', '00100'],
    ];
    box(0, 0.615, -2.738, 0.672, 0.231, 0.036, chrome, 2);
    box(0, 0.615, -2.761, 0.641, 0.203, 0.018, ink);
    box(0, 0.615, -2.778, 0.607, 0.174, 0.016, [1.124, 0.806, 0.331], 4);
    for (const [k, glyph] of characters.entries()) {
      const start = (k - 2.5) * 0.092 - 0.027 + (k < 3 ? -0.01 : 0.01);
      for (const [row, bits] of glyph.entries()) {
        for (let j = 0; j < bits.length; j++) {
          if (bits[j] === '0') continue;
          const x = start + j * 0.014;
          const y = 0.675 - row * 0.024;
          quad([x, y, -2.79], [x + 0.014, y, -2.79], [x + 0.014, y - 0.024, -2.79],
            [x, y - 0.024, -2.79], ink, 1, [0, 0, -1]);
        }
      }
    }
  }
  function wheelTrim(hub, radius) {
    const ring = (scale, offset, angle) => {
      const [x, y, z] = hub(offset);
      return [x, y + cos(angle) * radius * scale, z + sin(angle) * radius * scale];
    };
    for (let i = 0; i < 32; i++) {
      const a = i * PI / 16;
      const b = (i + 1) * PI / 16;
      quad(ring(0.73, 0.004, a), ring(0.79, 0.004, a), ring(0.79, 0.004, b), ring(0.73, 0.004, b),
        [0.83, 0.786, 0.715], 30, [Math.sign(hub(0)[0]), 0, 0]);
      if (i % 2) {
        quad(ring(0.36, 0.029, a), ring(0.59, 0.013, a), ring(0.59, 0.013, b), ring(0.36, 0.029, b),
          ink, 30, [Math.sign(hub(0)[0]), 0, 0]);
      }
    }
    pole(hub(0.046), hub(0.051), radius * 0.16, chrome, 31, 0, 12);
  }

  // Cut the lower body around each axle in metres. Only the body gets
  // scaled by taxiMeshFit, so map the openings back to its modelling space.
  function wheelWells(rows, normals) {
    const radius = spec.wheelRadius + 0.08;
    const stations = rows.map(([z]) => z);
    for (const axle of [spec.rearAxle, spec.frontAxle]) {
      for (let i = 0; i <= 16; i++) {
        stations.push((axle - radius * cos(i * PI / 16)) / fit.depth(axle));
      }
      for (const side of [-1, 1]) stations.push((axle + side * (radius + 0.03)) / fit.depth(axle));
    }
    stations.sort((a, b) => a - b);
    const down = [0, -1, 0];
    const back = (spec.halfTrack - spec.tireHalfWidth - 0.24) / fit.width;
    const baseline = fit.position(0, 0, 0)[1];
    for (const side of [-1, 1]) {
      let prev;
      const shoulder = side < 0 ? 2 : 8;
      for (const z of stations) {
        const j = max(1, rows.findIndex(([end]) => end >= z));
        const t = (z - rows[j - 1][0]) / (rows[j][0] - rows[j - 1][0]);
        const [, width, sill, crown] = rows[j].map((v, k) => lerp(rows[j - 1][k], v, t));
        const normalAt = (index) => normals[j][index].map((v, k) => lerp(normals[j - 1][index][k], v, t));
        const axle = z < 0 ? spec.rearAxle : spec.frontAxle;
        const offset = (z * fit.depth(z) - axle) / radius;
        const arch = Math.abs(offset) <= 1.00001;
        const rise = Math.sqrt(max(0, 1 - offset * offset));
        const y = (spec.wheelRadius + 0.12 + rise * (radius - 0.04) - baseline) / fit.vertical;
        const top = [side * width, crown - 0.126, z];
        const edge = [side * width, arch ? y + 0.016 * rise : sill + 0.157, z];
        const lip = arch
          ? [side * (width + 0.04), y, z - offset * 0.018 / fit.depth(z)]
          : [side * width * 0.88, sill, z];
        const liner = [side * back, lip[1], lip[2]];
        const base = [side * back, sill, lip[2]];
        const normal = normalAt(shoulder);
        const face = normalAt(shoulder + side).map((v, k) => lerp(v, normal[k], 0.88 * rise));
        const bevel = arch ? [side, 0.45 * rise, 0.45 * offset] : normalAt(shoulder + 2 * side);
        if (prev) {
          quad(prev.top, top, edge, prev.edge, gold, enamel, null, [prev.normal, normal, face, prev.face]);
          quad(prev.edge, edge, lip, prev.lip, gold, enamel, null, [prev.face, face, bevel, prev.bevel]);
          quad(prev.lip, lip, liner, prev.liner, ink, 1, down);
          if (prev.arch || arch) quad(prev.liner, liner, base, prev.base, ink, 1, [side, 0, 0]);
          quad(prev.base, base, [0, sill, base[2]], [0, prev.base[1], prev.base[2]], ink, 1, down);
        }
        prev = { top, edge, lip, liner, base, normal, face, bevel, arch };
      }
    }
  }
  function bodyTrim(s) {
    const panel = (x, y, z, width, height, length, tint, type) =>
      box(s * x, y, z, width, height, length, tint, type);
    panel(1.047, 0.839, -0.025, 0.037, 0.036, 2.5, ink, stripe);
    panel(1.047, 0.807, -0.025, 0.037, 0.012, 2.5, chrome, 2);
    panel(1.046, 0.438, -0.025, 0.045, 0.043, 2.21, ink, stripe);
    for (const z of [-1.12, -0.28, 1.08]) panel(1.033, 0.591, z, 0.049, 0.564, 0.012, ink);
    panel(1.055, 0.711, -2.255, 0.044, 0.067, 0.195, red, 5);
    panel(1.045, 0.691, 2.273, 0.044, 0.069, 0.195, gold, 6);
    panel(0.855, 1.331, -0.252, 0.045, 0.542, 0.015, chrome, 2);
    panel(0.557, 0.699, -2.727, 0.399, 0.174, 0.042, black);
    panel(0.557, 0.696, -2.761, 0.378, 0.121, 0.045, [0.314, 0.018, 0.011]);
    panel(0.557, 0.719, -2.789, 0.349, 0.047, 0.017, red, 8);
    panel(0.429, 0.667, -2.789, 0.093, 0.039, 0.017, [1, 0.955, 0.778], 40);
    panel(0.688, 0.424, -2.833, 0.089, 0.232, 0.037, ink);
    pole([s * 0.68, 0.247, -2.54], [s * 0.68, 0.247, -2.84], 0.081, chrome, 2, 0.081, 12);
    pole([s * 0.68, 0.247, -2.842], [s * 0.68, 0.247, -2.845], 0.065, ink, 1, 0, 12);
    pole([s * 0.78, 1.063, -1.757], [s * 0.71, 1.594, -1.134], 0.021, chrome, 2);
    pole([s * 0.916, 1.058, 1.159], [s * 0.79, 1.593, 0.626], 0.049, gold, enamel);
    pole([s * 0.687, 0.982, 2.35], [s * 0.755, 1.066, 1.17], 0.012, chrome, 2);
  }
  function rearTrim() {
    box(0, 0.942, -2.699, 1.74, 0.038, 0.095, gold, enamel);
    box(0, 0.906, -2.721, 1.67, 0.023, 0.046, ink, stripe);
    box(0, 0.852, -2.745, 0.199, 0.066, 0.021, ink);
    for (const x of [-0.047, 0, 0.047])
      pole([x - 0.009, 0.828, -2.762], [x + 0.009, 0.874, -2.762], 0.009, chrome, 2);
    box(0, 1.112, -1.695, 1.55, 0.021, 0.027, nickel, 2);
    box(0, 1.139, -1.68, 0.446, 0.041, 0.026, red, 8);
    box(0.727, 1.047, -2.061, 0.087, 0.071, 0.09, black);
    pole([0.727, 1.076, -2.061], [0.759, 1.832, -2.242], 0.011, nickel, 2, 0.006);
    numberPlate();
  }
  function dashboard() {
    box(0, 1.035, 0.79, 1.94, 0.188, 0.62, ink);
    box(0, 1.132, 0.91, 1.86, 0.014, 0.024, nickel, 2);
    box(0, 1.802, 0.428, 1.93, 0.132, 0.28, ink);
    box(0, 1.731, 0.543, 1.93, 0.016, 0.049, metal, 2);
    box(driver, 1.166, 0.879, 0.511, 0.239, 0.152, black);
    box(driver, 1.29, 0.842, 0.529, 0.018, 0.239, metal, 2);
    for (const side of [-1, 1]) {
      pole([side * 0.95, 1.05, 1.13], [side * 0.831, 1.769, 0.426], 0.047, ink);
      pole([side * 0.907, 1.05, 1.13], [side * 0.788, 1.769, 0.426], 0.013, nickel, 2);
      box(side * 1.136, 1.16, 0.75, 0.217, 0.161, 0.085, metal, 2, side * 0.28);
      box(side * 1.122, 1.16, 0.699, 0.186, 0.129, 0.023, glass, 3, side * 0.28);
      pole([side * 0.94, 1.074, 0.758], [side * 1.136, 1.161, 0.75], 0.028, ink);
      pole([side * 0.687, 0.982, 2.35], [side * 0.755, 1.066, 1.17], 0.012, chrome, 2);

      const x = driver + side * 0.106;
      const dial = (z) => [x, 1.174, z];
      pole(dial(0.82), dial(0.764), 0.107, nickel, 2, 0.099, 36);
      pole(dial(0.764), dial(0.761), 0.098, ink, 1, 0, 36);
      const tint = side < 0 ? [0.514, 0.941, 0.869] : [1, 0.706, 0.349];
      for (let i = 0; i <= 32; i++) {
        const a = i * 0.132 - 2.112;
        const marker = (r) => [x + sin(a) * r, 1.174 + cos(a) * r, 0.753];
        const major = i % 4 === 0;
        pole(marker(0.088), marker(major ? 0.061 : 0.079), major ? 0.0039 : 0.002, i > 26 ? red : tint, 4);
      }
      pole(dial(0.744), [x, 1.267, 0.744], 0.0048, red, side < 0 ? 41 : 42, 0.0014);
      pole(dial(0.741), dial(0.733), 0.013, nickel, 2, 0, 12);
    }
    // Taximeter glass. The fare is supplied per frame, the panel is static.
    box(0.03, 1.207, 0.834, 0.378, 0.151, 0.125, metal, 2);
    box(0.03, 1.207, 0.768, 0.354, 0.124, 0.02, black);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]])
      geometry.vertex(-0.109 + u * 0.277, 1.171 + v * 0.077, 0.754, 0, 0, -1, 1, 1, 1, u, v, 43);
    for (const x of [-0.133, 0.193]) box(x, 1.205, 0.752, 0.013, 0.079, 0.014, gold, 4);
    for (let i = 0; i < 6; i++) box(0.029, 1.129 + i * 0.003, 0.676 + i * 0.023, 0.361, 0.009, 0.01, metal);
  }
  function auto(paint, taxi = true, hero = false, interior = false) {
    const { body, roof, cap } = Coachwork;
    const finish = hero ? enamel : 2;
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
      const cut = hero && !interior && rows === body ? 2 : 0;
      if (cut) wheelWells(rows, normals);
      for (let j = 1; j < R.length; j++)
        for (let i = cut; i < 10 - cut; i++) {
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

    loft(body, paint, finish);
    if (interior) {
      // Reuse the painted bonnet. Only the interior trim faces the driver's eye.
      dashboard();
      const rim = (angle) => [
        driver + sin(angle) * 0.218,
        1.04 + Math.cos(angle) * 0.21,
        0.45 + Math.cos(angle) * 0.045,
      ];
      for (let i = 0; i < 32; i++) {
        const band = i === 0 || i === 31;
        pole(rim((i * PI) / 16), rim(((i + 1) * PI) / 16), 0.017, band ? gold : black, 29);
      }
      const hub = [driver, 1.04, 0.45];
      for (const angle of [-1.34, 1.34, PI]) pole(hub, rim(angle), 0.021, metal, 29);
      box(...hub, 0.133, 0.085, 0.067, black, 29);
      return taxiMesh();
    }
    loft(roof, glass, 3);
    loft(cap, paint, finish);
    for (let s of [-1, 1]) {
      for (let i = 1; i < roof.length; i++) {
        let a = roof[i - 1],
          b = roof[i];
        pole([s * a[1] * 0.94, a[3] - 0.033, a[0]], [s * b[1] * 0.94, b[3] - 0.033, b[0]], 0.045, paint, finish);
      }
      pole([s * 0.931, 1.062, -1.613], [s * 0.783, 1.58, -1.167], 0.116, paint, finish, 0.073);
      pole([s * 0.907, 1.038, -0.28], [s * 0.854, 1.59, -0.28], 0.054, black);
      pole([s * 0.95, 1.043, -1.729], [s * 0.945, 1.038, 1.168], 0.022, chrome, 2);
      const mirrorExtent = (Math.cos(0.26) * 0.195 + sin(0.26) * 0.095) / 2;
      const mirror = hero ? spec.width / (2 * fit.width) - mirrorExtent : 1.061;
      if (hero) pole([s * 0.91, 1.04, 0.82], [s * mirror, 1.12, 0.835], 0.031, ink);
      box(s * mirror, 1.134, 0.835, 0.195, 0.161, 0.095, nickel, 2, s * 0.26);
      box(s * 1.052, 0.272, 0, 0.076, 0.074, hero ? 2.23 : 2.47, nickel, 2);
      const radius = hero ? spec.wheelRadius : 0.406;
      const track = hero ? spec.halfTrack : 0.972;
      const halfWidth = hero ? spec.tireHalfWidth : 0.112;
      const hubHeight = hero ? radius : 0.408;
      for (const z of hero ? [spec.rearAxle, spec.frontAxle] : [-1.72, 1.716]) {
        const hub = (outset) => [s * (track + halfWidth + outset), hubHeight, z];
        const tire = hero ? 30 : 1;
        const rim = hero ? 31 : 2;
        const segments = hero ? 32 : 18;
        pole(hub(-2 * halfWidth), hub(0), radius, ink, tire, radius, segments);
        if (hero) pole(hub(-2 * halfWidth), hub(-2 * halfWidth - 0.003), radius, ink, tire, 0, segments);
        pole(hub(0), hub(0.003), radius, hero ? black : ink, tire, 0, segments);
        pole(hub(0.007), hub(0.017), radius * (0.275 / 0.406), nickel, rim, 0, 18);
        pole(hub(0.025), hub(0.046), radius * (0.158 / 0.406), metal, rim, 0, 12);
        if (hero) wheelTrim(hub, radius);
      }
      if (hero) bodyTrim(s);
      if (taxi)
        for (let i = -8; i <= 9; i++)
          box(s * 1.042, 0.909 + (i & 1) * 0.072, i * 0.132, 0.047, 0.073, 0.131, ink, hero ? stripe : 1);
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
      for (let j = 0; j < 2; j++) box(s * 1.046, 0.732, j * 1.14 - 0.924, 0.039, 0.047, 0.212, nickel, 2);
    }
    box(0, 0.383, -2.73, 2.167, 0.165, 0.215, nickel, 2);
    box(0, 0.38, -2.846, 2.08, 0.039, 0.018, black);
    box(0, 0.825, -2.718, 1.579, 0.019, 0.032, nickel, 2);
    box(0, 0.876, -2.728, 0.144, 0.062, 0.032, nickel, 2);
    if (hero) rearTrim();
    else {
      box(0, 0.598, -2.738, 0.564, 0.199, 0.033, ink);
      box(0, 0.598, -2.762, 0.505, 0.157, 0.019, [0.864, 0.472, 0.087], 4);
    }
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
      let d = (wave ? 0.072 : sin(phase) * 0.289) * n,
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
    if (id >= 0) costume(id, coat, hat);
    return mesh();
  }
  function costume(id, coat, hair) {
    const teal = [0.084, 0.842, 0.774];
    const crimson = [0.96, 0.065, 0.064];
    const collar = (tint) => pole([0, 1.377, 0], [0, 1.522, 0], 0.247, tint, 1, 0.189, 9);
    for (const side of [-1, 1]) box(side * 0.066, 1.625, 0.123, 0.029, 0.018, 0.024, ink);
    if ([0, 1, 3, 7].includes(id))
      pole([0, 0.29, 0], [0, 0.96, 0], 0.302, coat, 1, 0.224, 10);
    if ([3, 5, 7].includes(id))
      pole([0, id === 5 ? 1.48 : 1.283, -0.109], [0, 1.737, -0.069], 0.178, hair, 1, 0.163, 9);
    switch (id) {
      case 0: // Лев
        collar(coat);
        pole([0, 0.42, 0.287], [0, 1.447, 0.224], 0.015, black);
        for (const x of [-0.112, 0, 0.112])
          pole([x, 1.69, 0.092], [x, 1.808, 0.091], 0.086, hair, 1, 0.049);
        break;
      case 1: // Ида
        collar(cream);
        for (const x of [-0.068, 0.068])
          pole([x, 1.637, 0.134], [x, 1.637, 0.153], 0.061, metal, 2, 0, 10);
        box(0, 1.634, 0.158, 0.043, 0.016, 0.014, metal);
        break;
      case 2: // Бо
        pole([-0.141, 1.665, 0.122], [0.089, 1.772, 0.101], 0.074, cream, 1, 0.093);
        pole([0.156, 1.369, 0.193], [-0.08, 0.749, 0.248], 0.014, chrome, 2);
        box(0, 1.042, -0.268, 0.464, 0.569, 0.227, metal);
        break;
      case 3: // Руби
        for (let i = 0; i < 9; i++)
          box(0.171 * sin(i), 0.724 + i * 0.073, 0.198, 0.032, 0.032, 0.119, gold, 4);
        box(0, 1.552, 0.117, 0.067, 0.018, 0.022, crimson);
        break;
      case 4: // Семён
        collar([0.319, 0.289, 0.267]);
        pole([0, 1.665, 0], [0, 1.761, 0], 0.19, hair, 1, 0.183, 12);
        pole([0, 1.752, 0], [0, 1.88, 0], 0.174, hair, 1, 0.019, 12);
        box(0, 1.572, 0.123, 0.139, 0.031, 0.031, nickel);
        break;
      case 5: // Юки
        collar(crimson);
        box(-0.066, 1.112, 0.229, 0.095, 0.618, 0.052, crimson);
        box(0.064, 1.143, 0.254, 0.22, 0.147, 0.089, ink);
        pole([0.068, 1.147, 0.293], [0.068, 1.147, 0.358], 0.054, metal, 2, 0, 8);
        break;
      case 6: // Рэн
        for (const x of [-0.171, 0.171])
          pole([x, 1.654, 0], [x * 1.39, 1.654, 0], 0.117, black, 1, 0.097, 9);
        pole([-0.209, 1.682, 0], [0, 1.893, 0], 0.028, metal);
        pole([0.209, 1.682, 0], [0, 1.893, 0], 0.028, metal);
        break;
      case 7: // Лола
        collar(teal);
        for (const x of [-0.147, 0.147]) box(x, 1.571, 0.073, 0.037, 0.084, 0.044, teal, 4);
        break;
    }
  }
  const castColors = [
    [gold, [0.182, 0.104, 0.056]],
    [[0.048, 0.342, 0.371], [0.78, 0.813, 0.827]],
    [[0.094, 0.103, 0.144], ink],
    [[0.933, 0.049, 0.077], [0.173, 0.043, 0.036]],
    [[0.116, 0.173, 0.215], [0.511, 0.089, 0.168]],
    [[0.204, 0.182, 0.257], ink],
    [[0.664, 0.453, 0.956], [1, 0.272, 0.223]],
    [[0.133, 0.302, 0.457], ink],
  ];
  const pedestrians = [],
    hailing = new Map();
  function passengerMesh(id, wave) {
    let frame = floor(session.time * (wave ? 3.7 : 8)) % 8,
      key = id * 16 + frame + (wave ? 8 : 0);
    if (!hailing.has(key)) {
      const [coat, hair] = castColors[id] || castColors[0];
      hailing.set(key, person(coat, wave, (frame * PI) / 4, hair, id));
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
  box(0, 0.792, -0.59, 0.087, 0.579, 1.193, gold, enamel);
  box(0, 1.273, -0.59, 0.057, 0.412, 1.156, glass, 3);
  box(0, 1.513, -0.59, 0.08, 0.048, 1.166, gold, enamel);
  for (let i = 0; i < 9; i++)
    box(0.043, 0.909 + (i & 1) * 0.072, -0.067 - i * 0.132, 0.022, 0.073, 0.131, ink, stripe);
  const doorPanel = taxiMesh();
  return { carmesh, cockpit, fleet, doorPanel, passengerMesh, pedestrians, steeringHub, gaugeCenter, gaugeSpacing };
}
