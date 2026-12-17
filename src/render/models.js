'use strict';

function createModels({ session }, geometry) {
  const { unit, cross, sub } = GameMath;
  const { min, max, floor, sin, PI } = Math;
  const { quad, pole, box, label, mesh } = geometry;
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
      box(-0.36, 1.145, 0.68, 0.55, 0.09, 0.29, black);
      for (const side of [-1, 1]) {
        pole([side * 0.95, 1.05, 1.13], [side * 0.84, 1.64, 0.52], 0.052, ink);
        box(side * 1.03, 1.16, 0.75, 0.19, 0.13, 0.085, metal, 2, side * 0.28);
      }
      // Recessed gauges, vents, wood rail and the two resting wiper blades.
      box(0,1.079,.505,1.86,.074,.038,[.32,.142,.064]);
      box(0,1.12,.498,1.86,.007,.019,nickel,2);
      for (const x of [-.76,.02,.23,.695]) {
        box(x,1.087,.476,.155,.056,.026,ink);
        for (let j=-2;j<=2;j++) box(x,1.087+j*.01,.46,.144,.003,.006,metal,2);
      }
      for(const x of [-.45,-.27]) {
        pole([x,1.16,.55],[x,1.16,.53],.082,nickel,2,.082,32);
        pole([x,1.16,.53],[x,1.16,.522],.077,ink,1,.077,32);
        for(let k=-10;k<=10;k++) {
          const a=k*.22;
          const point=r=>[x+sin(a)*r,1.16+Math.cos(a)*r,.519];
          pole(point(k%2?.064:.055),point(.071),.0017,k>7?red:Materials.amber,4);
        }
      }
      for(const x of [-.65,.17]) {
        pole([x,1.16,1.15],[x+.29,1.185,1.18],.007,metal);
        pole([x-.05,1.18,1.18],[x+.64,1.191,1.18],.009,ink);
      }
      return mesh();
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
      box(s * 1.061, 1.134, 0.835, 0.195, 0.161, 0.095, nickel, 2, s * 0.26);
      box(s * 1.052, 0.272, 0, 0.076, 0.074, 2.47, nickel, 2);
      for (let z of [-1.72, 1.716]) {
        let p = [s * 0.86, 0.408, z],
          q = [s * 1.084, 0.408, z];
        pole(p, q, 0.406, ink, 1, 0.406, 18);
        pole(q, [s * 1.087, 0.408, z], 0.406, ink, 1, 0, 18);
        pole([s * 1.091, 0.408, z], [s * 1.101, 0.408, z], 0.275, nickel, 2, 0, 18);
        pole([s * 1.109, 0.408, z], [s * 1.13, 0.408, z], 0.158, metal, 2, 0, 12);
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
    box(0, 0.321, 2.673, 2.091, 0.153, 0.15, nickel, 2);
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
    return mesh();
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
      if ([0,2,7,8,14,16,18,19,20,24,26,27].includes(id))
        pole([0,1.32,-.12],[0,1.74,-.06],.19,hat,1,.163,9);
      if ([0,2,7,8,12,14,15,17,18,19,20,21,26,27].includes(id))
        pole([0,.29,0],[0,.98,0],id===18?.43:.295,coat,1,.223,10);
      if ([1,3,6,9,13,21,22].includes(id)) {
        box(0,1.329,.21,.149,.22,.055,cream);
        box(.011,1.199,.24,.054,.37,.04,id===3?red:ink);
      }
      if ([8,11,13,19,23,25,27].includes(id)) box(0,1.65,.132,.275,.068,.048,ink);
      if ([4,10,15,17,22,27].includes(id)) pole([0,1.7,0],[0,1.73,0],.224,hat,1,.211,12);
      if (id===4) box(0,1.77,.15,.06,.06,.04,[.97,.64,.11]);
      if (id===18) box(0,1.45,-.22,.43,.84,.072,cream);
      if (id===0) pole([0,1.34,0],[0,1.5,0],.31,cream,1,.24,10);
      if (id===1) {
        pole([-.32,.75,.1],[-.47,1.2,.15],.025,[.18,.39,.1]);
        for(let j=-1;j<=1;j++) box(-.47+.084*j,1.2-.032*j*j,.15,.095,.12,.12,red);
      }
      if ([7,8,24].includes(id)) box(-.36,.59,.1,.21,.41,.35,boots);
    }
    return mesh();
  }
  // Local coordinates rotate around the steering column in the vertex shader.
  function steeringWheel() {
    const point=(a,r)=>[sin(a)*r,Math.cos(a)*r,0];
    for(let i=0;i<64;i++) {
      const a=i*PI/32,b=(i+1)*PI/32;
      pole(point(a,.207),point(b,.207),.019,i===0||i===63?gold:[.094,.068,.047],1,.019,10);
      pole(point(a,.192),point(b,.192),.002,nickel,2);
    }
    for (const a of [1.36,-1.36,PI]) {
      pole(point(a,.05),point(a,.198),.031,metal,2,.015);
      pole(point(a,.056),point(a,.175),.022,black,1,.009);
    }
    pole([0,0,.04],[0,0,-.023],.075,nickel,2,.069,32);
    pole([0,0,-.023],[0,0,-.035],.065,ink,1,.063,32);
    box(0,0,-.037,.065,.015,.006,gold,2);
    return mesh();
  }
  const wheel = steeringWheel();
  const pedestrians = [],
    hailing = new Map();
  function passengerMesh(id, wave) {
    let frame = floor(session.time * (wave ? 3.7 : 8)) % 8,
      key = id * 16 + frame + (wave ? 8 : 0);
    if (!hailing.has(key)) {
      const tint = [
        'd6ad8a','292024','122724','371f25','293049','84532c','462a26',
        '68343c','a2836f','443432','443f48','733044','21171d','956441',
        'cbafa3','332f2c','54363c','322725','fff1db','472827','ad8161',
        '4f3830','262632','736149','b36232','402b37','3d3331','201f29',
      ][id];
      let rgb = tint.match(/../g).map((n) => parseInt(n, 16) / 255);
      let hair = [7,15,20,25].includes(id)
        ? [0.38, 0.34, 0.29]
        : [12,16,26].includes(id)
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
  const doorPanel = mesh();
  return { carmesh, cockpit, wheel, fleet, doorPanel, passengerMesh, pedestrians };
}
