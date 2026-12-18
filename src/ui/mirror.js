'use strict';

function createMirror({ camera, session, trip, taxi, weather }, stories) {
  const { sin, abs } = Math;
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
  function reflection(guest, blink, speaking) {
    const key = guest * 3 + (blink ? 1 : speaking ? 2 : 0);
    if (!faces.has(key)) {
      const tile = document.createElement('canvas');
      tile.width = tile.height = 272;
      drawPassenger(tile, guest, { mirror: true, blink, speaking: speaking && !blink });
      faces.set(key, tile);
    }
    return faces.get(key);
  }
  function mirrorImage() {
    if (!camera.mirrorOn || session.hidden || innerWidth <= 690) return;
    let g = portrait,
      k = trip.riding ? trip.guest : -1,
      t = session.time - trip.seatAt,
      phase = k < 0 ? 0 : smooth((t - 0.08) * 1.8),
      active = k >= 0 && (t < 2 || session.time < trip.subtitleTime);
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
    box(0, 0, 960, 220, ramp(0, 0, 960, 0, '#050604', '#100a08ed', '#10091345', '#0b131229', '#100b09af'));
    g.save();
    g.translate(211 + look * 0.9, jitter + 16);
    g.scale(0.9, 0.9);
    let lit = ramp(
      -200,
      -50,
      175,
      109,
      '#21140e',
      weather.day > 0.6 ? '#d3925e' : '#95543f',
      '#4f2730',
      '#130e1a',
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
    } else {
      path('M-194 34 L-130 -9 L-60 6 L-36 37 L-87 24 L-159 54 L-176 133Z', '#351828');
      path('M-165 109 L-94 141 L-48 141 L-137 178 L-164 218 L-190 166Z', '#c47646');
      path('M-171 125 L-121 144 L-156 150Z M-129 43 L-81 17 L-42 34 L-90 31Z', '#f9ba6c');
      path('M-36 65 L-10 89 L-17 150 L-56 239 L-96 182 L-59 190Z', '#c68053');
      path('M-23 96 L-20 142 L-55 208 L-52 167Z', '#e69c65');
      path('M31 159 L114 132 L161 126 L102 171 L70 233Z M-51 49 L1 58 L80 23 L155 66 L114 103 L5 82Z', '#321727');
      path('M164 125 L190 109 L171 166 L129 210Z', '#14111e');
      path('M-53 23 L5 31 L33 19 L-3 36Z M-19 38 L1 57 L6 73 L-7 54Z M36 38 L11 61 L27 38Z', '#391929');
    }
    path('M-218 240 L-179 61 L-145 5 L-132 22 L-113 4 L-94 10 L-6 -14 L91 7 L161 42 L205 239 L218 -40 L-237 -75Z', '#100e1a');
    path('M-12 55 Q42 82 29 128 L73 222 L-9 249 Q9 186 -12 55', '#1d0e1ad4');
    for (let m of [-1, 1]) {
      g.save();
      g.translate(79 * m, 98);
      g.scale(m, 1);
      path('M-61 -25 L6 -48 L75 -37 L80 -8 L50 24 L-9 39 L-48 25Z', '#29132ac7');
      path('M-61 -33 L15 -57 L51 -53 L81 -37 L42 -43 L26 -39 L57 -41 L-54 -12Z', '#100c16');
      path('M-53 -14 Q-1 -43 58 -4 Q0 -31 -53 -14', '#100807');
      g.save();
      g.scale(1, blink);
      let shape = 'M-46 7 Q-14 -18 13 -11 L48 -2 Q13 20 -46 7';
      if (jp) {
        path('M-58 9 L-31 -17 L29 -23 L65 -6 L52 4 L33 -11 L-5 -10Z', '#0d091d');
        shape = 'M-50 9 L-26 -12 L26 -18 L54 -3 L19 16 L-17 15 Z';
      }
      path(shape, jp ? '#fff1d8' : m < 0 ? '#d6a177' : '#986c57');
      g.clip(new Path2D(shape));
      oval(look * m, -2, 21, 21, jp ? '#28375d' : '#362023');
      if (jp) oval(look * m, 8, 16, 9, '#32b8d2');
      oval(look * m, -2, 14, 17, '#090b14');
      oval(look * m - 7 * m, -4, jp ? 6 : 4.1, jp ? 5 : 3.3, '#fff3d4');
      oval(look * m + 9 * m, 5, 1.7, 1.6, '#91ffdc');
      g.restore();
      path('M-49 9 Q-11 -24 22 -15 L59 -1 L8 -9 Q-18 -9 -49 9', '#100b17');
      path('M-29 20 Q4 33 50 11 Q7 38 -29 20 M-43 25 L-9 34 L-25 34Z M38 8 L70 1 L50 8Z', '#160e1a');
      g.restore();
    }
    g.restore();
    if (k >= 0 && phase > 0) {
      const elapsed = t - trip.sayAt;
      const talking = elapsed > 0 && elapsed < stories[k].text.length * 0.067 && active;
      const speaking = talking && sin(elapsed * 19 + 1.6 * sin(elapsed * 7.3)) > -0.07;
      const closed = mod(session.time + k * 0.68, 4.12) < 0.105;
      const tile = reflection(k, closed, speaking);
      const sway = sin(session.time * 0.67) * 3;
      const nod = talking ? 1.55 * sin(elapsed * 7.3) : 0;
      g.save();
      g.translate(741 + sway + taxi.lean * 65, 107 + jitter + nod + (1 - phase) * 42);
      g.rotate(taxi.lean * 0.42 + 0.015 * sin(session.time * 1.3));
      g.globalAlpha = phase;
      box(
        -197,
        -154,
        394,
        314,
        ramp(-197, 0, 197, 0, '#0000', '#060608da', '#10121e', '#060608da', '#0000'),
      );
      g.globalAlpha = phase * (0.83 + glint * 0.1 + (talking ? 0.06 : 0));
      g.drawImage(tile, -132, -120, 264, 264);
      g.globalCompositeOperation = 'screen';
      g.globalAlpha = phase * (0.12 + 0.08 * glint);
      box(-156, -130, 312, 270, ramp(-156, 0, 156, 0, '#0000', keyLight, '#0000', '#0000', shadow, '#0000'));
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
