'use strict';

function createMirror({ camera, session, trip, taxi, weather }, stories) {
  const { floor, sin, abs, PI, cos } = Math;
  const { smooth, clamp, mod, TAU } = GameMath;
  const portrait = $('mirrorFilm').getContext('2d');
  const glassStyles = [
    ['#f4a741', '#1c574f', 'sepia(.24) contrast(1.1)'],
    ['#ffe3c1', '#576876', 'saturate(.7) contrast(1.03)'],
    ['#35f7ca', '#a50944', 'contrast(1.13) saturate(1.25)'],
    ['#ff438c', '#6b2876', 'saturate(1.28)'],
    ['#bbd4fb', '#123246', 'saturate(.52) brightness(.96)'],
    ['#ffffff', '#252525', 'grayscale(1) contrast(1.22)'],
    ['#ff607c', '#282971', 'contrast(1.12) saturate(1.08)'],
    ['#ffd142', '#925632', 'sepia(.34) brightness(1.14)'],
  ];
  let oldGlass = -1;
  const faces = new Map();
  function reflection(k, jp) {
    let id = k + (jp ? 20 : 0);
    if (faces.has(id)) return faces.get(id);
    let sheet = $(jp ? 'castJP' : 'cast');
    if (!sheet.naturalWidth || !sheet.complete) return null;
    let w = sheet.naturalWidth / 5,
      h = sheet.naturalHeight / 4;
    let f = document.createElement('canvas');
    f.width = f.height = 272;
    let ctx = f.getContext('2d');
    ctx.drawImage(sheet, (k % 5) * w, floor(k / 5) * h, w, h, 0, 0, 272, 272);
    ctx.globalCompositeOperation = 'destination-in';
    let mask = ctx.createLinearGradient(0, 0, 272, 0);
    for (let [i, a] of [
      [0, 0],
      [0.165, 1],
      [0.835, 1],
      [1, 0],
    ])
      mask.addColorStop(i, 'rgba(0,0,0,' + a + ')');
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, 272, 272);
    faces.set(id, f);
    return f;
  }
  function mirrorImage() {
    if (!camera.mirrorOn || session.hidden || innerWidth <= 690) return;
    let g = portrait,
      k = trip.riding ? trip.guest : -1,
      t = session.time - trip.seatAt,
      phase = k < 0 ? 0 : smooth((t - 0.41) * 0.7),
      active = k >= 0 && t < trip.sayAt + 9;
    let jitter = sin(session.time * 2.31) + taxi.lean * 33,
      glint = 0.5 + 0.5 * sin(session.time * 1.1 + (taxi.x + taxi.z) * 0.132);
    let blink = clamp(abs(mod(session.time + 0.2, 4.83) - 0.15) * 9, 0.023, 1),
      look = clamp(
        -taxi.steer * 6 - camera.view * 4 + (active ? 4 : 0) + sin(session.time * 1.43) * 0.86,
        -7,
        7,
      );
    function path(d, c) {
      g.fillStyle = c;
      g.fill(new Path2D(d));
    }
    function oval(a, b, w, h, c) {
      g.beginPath();
      g.ellipse(a, b, w, h, 0, 0, TAU);
      g.fillStyle = c;
      g.fill();
    }
    function box(a, b, w, h, c) {
      g.fillStyle = c;
      g.fillRect(a, b, w, h);
    }
    function line(a, b, c, d, w, f) {
      g.strokeStyle = f;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(a, b);
      g.lineTo(c, d);
      g.stroke();
    }
    function ramp(a, b, w, h, ...colors) {
      let v = g.createLinearGradient(a, b, w, h);
      colors.forEach((c, i) => v.addColorStop(i / (colors.length - 1), c));
      return v;
    }
    let [keyLight, shadow, grade] = glassStyles[weather.region],
      jp = weather.region === 6;
    if (oldGlass !== weather.region) {
      oldGlass = weather.region;
      let frame = $('boxMirror').style;
      frame.backdropFilter = frame.webkitBackdropFilter = grade;
      frame.filter = weather.region === 5 ? 'grayscale(1)' : 'none';
      $('mirrorFilm').style.filter = grade;
    }
    g.clearRect(0, 0, 960, 220);
    box(0, 0, 960, 220, ramp(0, 0, 960, 0, '#050604', '#100a08ed', '#130909b9', '#0b13123d', '#100b09af'));
    g.save();
    g.translate(246 + look * 0.9, jitter + 4);
    let lit = ramp(
      -200,
      -50,
      175,
      109,
      '#21140e',
      weather.day > 0.6 ? '#be8750' : '#805032',
      '#402115',
      '#110e0b',
    );
    oval(-6, 77, 203, 301, jp ? '#e79168' : lit);
    if (jp) {
      path(
        'M-187 -5 L-168 161 L-104 213 L-151 244 L-223 200 L-238 0 Z M-19 -12 L24 92 L72 144 L198 107 L215 -10 L201 269 L39 235 L-8 109Z',
        '#622d4b',
      );
      path(
        'M-173 -6 L-155 45 L-103 10 L-126 47 L-49 4 L-46 58 L-3 8 L49 56 L21 3 L98 37 L84 11 L170 88 L212 -7Z',
        '#110d26',
      );
      path('M-159 27 L-86 4 L-146 33 L-138 54 L-179 36Z', '#f64945');
    }
    path('M-218 240 Q-177 61 -154 10 L-6 -14 L91 10 L161 42 L208 217 L218 -40 L-237 -75Z', '#0b0907');
    path('M-12 55 Q42 82 29 128 L73 222 L-9 235 Q9 186 -12 55', '#200f0ab8');
    for (let m of [-1, 1]) {
      g.save();
      g.translate(79 * m, 98);
      g.scale(m, 1);
      oval(5, 3, 71, 33, '#1c0d09a8');
      path('M-60 -30 Q-28 -46 1 -55 Q47 -61 80 -39 Q27 -44 8 -35 L-38 -19Z', '#120d08');
      path('M-53 -14 Q-1 -43 58 -4 Q0 -31 -53 -14', '#100807');
      g.save();
      g.scale(1, blink);
      let shape = 'M-48 7 Q-16 -21 19 -14 Q37 -13 54 0 Q7 27 -48 7';
      if (jp) {
        path('M-58 9 L-31 -17 L29 -23 L65 -6 L52 4 L33 -11 L-5 -10Z', '#0d091d');
        shape = 'M-50 9 L-26 -12 L26 -18 L54 -3 L19 16 L-17 15 Z';
      }
      path(shape, jp ? '#fff1d8' : m < 0 ? '#8d8058' : '#696144');
      g.clip(new Path2D(shape));
      oval(look * m, -2, 24, 23, jp ? '#28375d' : '#24160f');
      if (jp) oval(look * m, 8, 16, 9, '#32b8d2');
      oval(look * m, -2, 15, 18, '#040808');
      oval(look * m - 7 * m, -4, jp ? 6 : 3.3, jp ? 5 : 2.4, '#ecfec8');
      oval(look * m + 9 * m, 5, 1.7, 1.6, '#91ffdc');
      g.restore();
      path('M-49 9 Q-2 -30 59 -1 Q10 -40 -49 9', '#100806');
      path('M-29 24 Q4 33 50 11 Q7 38 -29 24', '#1b100abb');
      g.restore();
    }
    g.restore();
    if (k >= 0) {
      g.save();
      let q = smooth((t - 1) * 0.7),
        turn = sin(session.time * 0.67) * 3;
      g.translate(706 + (k === 13 ? q * 38 : 0) + taxi.lean * 65, 107 + jitter + (1 - phase) * 42);
      g.globalAlpha = phase;
      let skin = ramp(-50, -50, 45, 5, '#e2a071', '#a76243', '#5b3027', '#201512'),
        black = '#120f11',
        fabric = [
          '#111619',
          '#65422b',
          '#141316',
          '#70242c',
          '#423330',
          '#bd3620',
          '#191727',
          '#e27389',
          '#454458',
          '#dc6a17',
          '#131713',
          '#597686',
          '#4b3827',
          '#3a4338',
          '#20303b',
          '#595844',
          '#101016',
          '#354450',
          '#555339',
          '#332130',
        ][k];
      let vanish = k === 7 && t > 3 && t < 4.13;
      let tile = reflection(k, jp),
        speaks = t - trip.sayAt,
        talk = speaks > 0 && speaks < stories[k].text.length * 0.067;
      if (tile && !vanish) {
        let key = glint * 0.15 + (talk ? 0.1 : 0);
        g.save();
        g.translate(turn, 2 * sin(session.time * 0.83 + k) + (k === 12 ? 12 * sin(PI * q) : 0));
        box(
          -203,
          -160,
          406,
          332,
          ramp(-203, 0, 203, 0, '#0000', '#060608fa', '#050709', '#060608fa', '#0000'),
        );
        g.globalAlpha = phase * (0.79 + key);
        let size = k === 16 ? 316 : 274;
        g.drawImage(tile, -size * 0.5, -size * 0.5 + 19, size, size);
        g.globalCompositeOperation = 'screen';
        g.globalAlpha = phase * (0.14 + 0.09 * glint);
        box(
          -156,
          -130,
          312,
          270,
          ramp(-156, 0, 156, 0, '#0000', keyLight, '#0000', '#0000', shadow, '#0000'),
        );
        g.restore();
      }
      if (k === 13) {
        oval(-162, 9, 58 + q * 11, 44, '#d1e3de48');
        oval(-175, 13, 42, 29, '#e4f9ef33');
      }
      if (k === 4) oval(-169, 114 + q * 22, 112, 29, '#392b23');
      g.save();
      g.translate(-65, 24 + smooth((t - trip.sayAt - 1) * 0.6) * 120);
      g.scale(0.82, 0.82);
      let handX = -67,
        handY = 98 - 52 * q;
      if (k === 1) handY -= 50 * q;
      if (k === 2) {
        handX += sin(4 * t) * 20;
        oval(-70, 83, 38, 29, '#9b8164');
        path('M-106 74 L-101 42 L-75 65 L-50 42 L-34 80Z', '#92715a');
        for (let a of [-85, -56]) oval(a, 78, 5, 2, '#e8d367');
      }
      if (k === 9) {
        let a = q * 6.28;
        handX = -117 + 42 * cos(a);
        handY = 7 + 42 * sin(a);
        g.beginPath();
        g.arc(-117, 7, 42, 0, a);
        g.strokeStyle = '#0d0c0af0';
        g.lineWidth = 7;
        g.stroke();
      }
      if (k === 12 || k === 13) handY += 47 * q;
      if ([3, 7, 14, 18, 19].includes(k)) {
        g.save();
        g.translate(-82, handY - 7);
        g.rotate(-0.25);
        box(-30, -35, 70, 74, k === 7 ? '#bdb692' : '#dbccae');
        if (k === 14 && t < 3.22) path('M-16 28 L-16 -7 L-7 -9 L2 -30 L13 -9 L22 -9 L22 28Z', '#604331');
        if (k === 18) oval(4, 1, 14, 23, '#64594c');
        g.fillStyle = '#222';
        g.font = 'bold 14px monospace';
        g.fillText({ 3: 'NY 237', 7: '荻野', 19: 'LIVE' }[k] || '', -21, -4);
        if (k === 3 || k === 19) line(-21, 14, 26, 14, 2, '#50483b');
        g.restore();
      }
      if (k === 5 || k === 9) {
        oval(51, 98, 45, 48, '#c9b49a');
        oval(50, 97, 40, 29, '#100e18');
      }
      if (k === 5) {
        let l = smooth((t - 1) / 2);
        oval(56 - l * 145, 85 - l * 83, 6, 6, '#ff1606');
        if (t > 3) handY = 1;
      }
      if (k === 16) handX = -105;
      line(-104, 116, handX, handY, 29, fabric);
      oval(handX, handY, 16, 19, [5, 9, 12].includes(k) ? '#282322' : '#9e6144');
      if (k === 1 || k === 17) {
        box(handX - 17, handY + 10, 33, 12, k === 1 ? '#40271c' : '#eae5cd');
        if (k === 1) oval(handX, handY + 14, 11, 11, '#e4ce97');
      }
      if (k === 4) {
        line(handX, handY, handX, handY + 33, 4, '#c1984f');
        oval(handX, handY + 3, 8, 9, '#e5c878');
      }
      if (k === 10 && t < 4) {
        oval(handX, handY, 15, 11, '#25b5ac');
        g.fillStyle = '#fdeeab';
        g.fillText(Math.floor(trip.fare * 100 + 1), handX - 11, handY + 3);
      }
      if (k === 15 && t < 3) {
        oval(handX, handY, 10, 10, '#b4b49f');
        oval(handX, handY, 4, 4, black);
      }
      if (k === 11 && t > 2.1) for (let d of [-1, 1]) oval(handX + d * 15, handY, 15, 10, black);
      if (k === 16 || k === 13)
        for (let n = 0; n < (k === 16 ? 1 : 7); n++)
          line(handX - 23, handY + n, handX + 23, handY - 11 + n * 3, 1, '#ffe868');
      if (k === 0)
        for (let n = 0; n < 45; n++) oval(-71 + (n % 17), 42 + mod(t * 53 + n * 17, 64), 1.3, 1.3, '#eec277');
      g.restore();
      g.restore();
    }
    g.globalCompositeOperation = 'screen';
    g.globalAlpha = 0.15 + 0.08 * glint;
    box(0, 0, 960, 220, ramp(0, 20, 960, 0, '#0000', shadow, '#0000', shadow, '#0000'));
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    box(0, 0, 960, 220, ramp(0, 0, 0, 220, '#060707dc', '#0d110f12', '#12141225', '#0e0708c2'));
    g.globalCompositeOperation = 'screen';
    g.globalAlpha = 0.07 + 0.21 * glint;
    let light = mod((taxi.x + taxi.z) * 18 + session.time * 45, 1450) - 250;
    box(light - 177, 0, 354, 220, ramp(light - 177, 0, light + 177, 0, '#0000', keyLight, '#0000'));
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
  return { mirrorImage };
}
