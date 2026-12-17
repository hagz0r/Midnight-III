'use strict';

// Key poses drawn in a 64-unit cel, with a second ink contour on alternate frames.
function createAnimeSprites(canvas, { weather, camera, session, art, taxi }) {
  const { rnd, smooth, clamp } = GameMath;
  const g = canvas.getContext('2d');
  const shapes = {
    star: ['M0 -31 Q3 -6 22 0 Q4 3 0 31 Q-3 5 -22 0 Q-3 -4 0 -31Z', '#fff9b4'],
    heart: ['M0 25 C-3 17 -31 1 -24 -15 Q-16 -32 1 -14 Q14 -31 24 -17 C35 0 9 15 0 25Z', '#ff727d'],
    petal: ['M-16 20 Q-25 -9 3 -23 L9 -16 L17 -21 Q30 2 -16 20Z', '#ffbbcc'],
    spark: ['M-30 3 L-4 -5 L32 -2 L-10 5Z', '#ffbd52'],
    smoke: [
      'M-25 11 Q-36 -9 -19 -12 Q-11 -33 6 -21 Q26 -24 22 -6 Q36 1 22 14 Q18 28 -4 20 Q-19 27 -25 11Z',
      '#eedbec',
    ],
    impact: [
      'M-31 -3 L-19 -9 L-27 -25 L-9 -16 L-7 -32 L5 -15 L21 -26 L15 -7 L32 -3 L15 4 L24 23 L5 13 L0 30 L-10 13 L-29 22 L-18 5Z',
      '#ffe4a0',
    ],
    speed: ['M-32 0 L28 -2 L32 1 L7 2Z', '#fff1be'],
  };
  const sprites = {};
  for (const [name, [outline, color]] of Object.entries(shapes)) {
    sprites[name] = [0, 1].map((pose) => {
      const cel = document.createElement('canvas');
      cel.width = cel.height = 144;
      const pen = cel.getContext('2d');
      pen.translate(72, 72);
      pen.scale(2, 2);
      pen.transform(1, pose * 0.048, -pose * 0.054, 1, 0, 0);
      const path = new Path2D(outline);
      pen.strokeStyle = '#391c46';
      pen.lineWidth = name === 'speed' ? 1 : 3.4;
      pen.lineJoin = 'round';
      pen.stroke(path);
      pen.fillStyle = color;
      pen.fill(path);
      pen.clip(path);
      pen.fillStyle = '#8b39684a';
      pen.fill(new Path2D('M-34 2 Q-6 22 28 -10 L36 32 H-36 Z'));
      pen.fillStyle = '#fffcea';
      pen.fill(new Path2D('M-18 -9 Q-13 -21 -7 -16 L-16 -6Z'));
      if (name === 'smoke') {
        pen.strokeStyle = '#815481';
        pen.lineWidth = 1.3;
        pen.stroke(new Path2D('M-19 12 Q-10 -4 -2 6 M-10 -12 Q0 -21 11 -9'));
      }
      return cel;
    });
  }

  let cells = [];
  let quiet = 15 + rnd() * 30;
  let delay = 0;
  let smokeDelay = 0, heartDelay = 0;
  function burst(kind, count, size, side = 0) {
    for (let i = 0; i < count && cells.length < 90; i++) {
      const edge = side || (i % 2 ? -1 : 1);
      const x = kind === 'smoke' ? 0.5 + edge * 0.18 : 0.5 + edge * (0.25 + rnd() * 0.16);
      const y = kind === 'smoke' ? 0.78 : 0.29 + 0.39 * rnd();
      cells.push({
        kind,
        x,
        y,
        angle: rnd() - 0.5,
        size: size * (0.57 + 0.65 * rnd()),
        dx: edge * (0.055 + 0.065 * rnd()),
        dy: kind === 'petal' ? 0.16 : -0.075 - rnd() * 0.126,
        age: -i * 0.024,
        life: kind === 'impact' ? 0.42 : 0.57 + rnd() * 0.84,
      });
    }
  }
  function line() {
    const side = rnd() > 0.5 ? 1 : -1;
    const dx = side * (0.53 + rnd() * 0.18);
    const dy = (rnd() - 0.5) * 1.1;
    cells.push({
      kind: 'speed',
      x: 0.5,
      y: 0.43,
      dx,
      dy,
      size: 0.13 + rnd() * 0.29,
      angle: 0,
      age: 0,
      life: 0.4 + rnd() * 0.31,
    });
  }
  function reset() {
    canvas.hidden = true;
    cells = [];
    delay = smokeDelay = 0;
    quiet = 15 + rnd() * 30;
  }
  function update(dt) {
    const power = weather.profile.animeParticles;
    if (power < 0.01 || camera.shooting) {
      if (!canvas.hidden) reset();
      return;
    }
    canvas.hidden = false;
    const ratio = Math.min(1.5, devicePixelRatio);
    const w = Math.round(canvas.clientWidth * ratio),
      h = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    g.clearRect(0, 0, w, h);
    const reduced = art.options.reducedMotion;
    const density = power * (reduced ? 0.32 : 1);
    const count = (n) => Math.ceil(n * density);
    for (const cue of session.events) {
      if (cue.type === 'fare') burst('heart', count(4), 0.065);
      if (cue.type === 'victory') {
        burst('star', count(8), 0.12);
        burst('petal', count(9), 0.064);
      }
      if (cue.type === 'drift') {
        burst('star', count(5), 0.084);
        burst('spark', count(7), 0.058);
      }
      if (cue.type === 'impact' && !reduced)
        burst('impact', 1, 0.11 + 0.07 * clamp(cue.impulse / 20), -Math.sign(cue.side));
    }
    if (camera.speed < 0.35 && (quiet -= dt) <= 0) {
      burst(rnd() > 0.3 ? 'petal' : 'star', count(2), 0.04);
      quiet = 15 + rnd() * 30;
    }
    if (!reduced && taxi.sliding > 0.48 && (smokeDelay -= dt) <= 0) {
      burst('smoke', 2, 0.117);
      smokeDelay = 0.15;
    }
    heartDelay = Math.max(0,heartDelay-dt);
    if (!heartDelay && (camera.boost>.25 || camera.acceleration>.34) && camera.speed>.04) {
      burst('heart',count(2),.079);
      burst('star',count(3),.097);
      heartDelay = reduced ? 2.8 : camera.boost>.25 ? .43 : .93;
    }
    const rush = clamp(
      camera.streaks + Math.max(0, camera.acceleration) * camera.speed * 0.72 * weather.profile.windStreaks,
    );
    delay += dt * 65 * density * rush;
    while (delay >= 1) {
      if (cells.length < 90) line();
      delay--;
    }
    cells = cells.filter((p) => (p.age += dt) < p.life);
    for (const p of cells) {
      if (p.age < 0) continue;
      const frame = Math.floor(p.age * 14);
      const t = frame / (14 * p.life);
      const streak = p.kind === 'speed';
      const progress = streak ? 0.51 + 0.64 * t : t;
      const x = (p.x + p.dx * progress) * w,
        y = (p.y + p.dy * progress) * h;
      const size = p.size * h;
      g.save();
      g.translate(x, y);
      g.rotate(streak ? Math.atan2(p.dy * h, p.dx * w) : p.angle + 0.32 * t);
      const alpha = smooth(p.age / 0.085) * smooth((p.life - p.age) / 0.24) * clamp(power);
      g.globalAlpha = alpha * (streak ? 0.68 * rush : p.kind === 'smoke' ? 0.57 : 0.95);
      const width = size * (streak ? 1 : 0.64 + 0.5 * t);
      const height = streak ? size * 0.15 : width;
      g.drawImage(sprites[p.kind][frame % 2], -width / 2, -height / 2, width, height);
      g.restore();
    }
  }
  return { update, reset };
}
