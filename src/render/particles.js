'use strict';

function createParticles(
  { weather, taxi, session, trafficState, trip, art, camera },
  gl,
  programs,
  cityTiles,
  audio,
) {
  const { rnd, TAU, sq, clamp, mod, smooth } = GameMath;
  const { floor, sqrt, cos, sin, hypot, exp, min, max, abs } = Math;
  const { party, near } = cityTiles;
  const { playFX } = audio;
  const { warp } = Roads;
  const { particle } = programs;
  const fit = taxiMeshFit(taxi.handling);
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
  const normalDensity = 3600;
  const flakes = Array.from({ length: normalDensity * 2 }, () => [
    rnd() * 68,
    rnd() * 29,
    rnd() * 68,
    0.6 + rnd() * 0.9,
    rnd(),
  ]);
  const plumes = [];
  const emission = new Float32Array(taxi.wheels.length);
  let rockets = [],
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
    if (since < 0 && weather.vegas > 0.75 && !art.options.reducedMotion) {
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
    if (weather.vegas < 0.04 || art.options.reducedMotion) rockets = [];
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
  function atmosphere(eye) {
    const { clock, rain, snow, mono, oldTown, summer, travel, gust, wind } = weather;
    const density = ArtProfiles.quality[art.options.quality].density;
    const drizzle = rain * 0.94;
    const blizzard = snow * 0.8;
    const debris = oldTown + mono;
    const dust = (mono * (0.28 + gust) + summer * 0.54) * weather.profile.windIntensity;
    const count = min(
      flakes.length,
      Math.ceil(density * max(drizzle + blizzard, debris * 0.05, dust * 0.17) * normalDensity),
    );
    for (let i = 0; i < count; i++) {
      const [a, b, c, d, f] = flakes[i];
      const fraction = i / (density * normalDensity);
      const x = mod(a + travel[0] + sin(b + clock) * 0.36 - eye[0], 48) - 24;
      const z = mod(c + travel[1] - eye[2], 48) - 24;
      const distance = hypot(x, z);
      const fade = clamp((25 - distance) / 16) * clamp(distance - 1);
      if (fade <= 0) continue;
      const X = x + eye[0],
        Z = z + eye[2];
      if (fraction < drizzle + blizzard) {
        const snowy = fraction < blizzard;
        const fall = snowy ? 1.15 : 10;
        const y = taxi.elevation + mod(b - clock * fall * d, 19);
        const size = 0.009 + 0.013 * d + 0.00055 * distance;
        const intensity = fade * (0.39 + 0.37 * d);
        if (snowy) {
          const radius = size * (0.62 + f * 1.03);
          glow(
            X,
            y,
            Z,
            intensity * 0.92,
            intensity * 0.97,
            intensity,
            radius,
            radius * (1 + camera.speed * 0.23),
            2,
          );
        } else {
          glow(
            X,
            y,
            Z,
            intensity * 0.205,
            intensity * 0.22,
            intensity * 0.24,
            size * 0.49,
            0.082 + d * 0.127,
            3,
          );
        }
      }
      if (fraction < dust * 0.17) {
        const y = 0.15 + mod(b + clock * (0.23 + f * 0.42), 5.4);
        const light = fade * (0.09 + 0.13 * f) * min(1, dust);
        const radius = f > 0.78 ? 0.25 + f * 0.49 : 0.018 + f * 0.034;
        glow(
          X,
          y,
          Z,
          light,
          light * (0.72 + mono * 0.24),
          light * (0.39 + mono * 0.55),
          radius,
          radius * 0.72,
        );
      }
      if (fraction < debris * 0.05 && weather.profile.windIntensity > 0) {
        const lift = max(0, sin(clock * (1.9 + d) + b));
        const y = 0.18 + lift * lift * (0.29 + mono * gust * 2.7);
        glow(X, y, Z, 0.38 + f * 0.14, 0.19 + f * 0.09, 0.046, 0.16 * d, 0.069 * d, 4);
      }
    }
    const flock = weather.flock;
    if (flock && clock - flock.time < 6) {
      for (let i = 0; i < 13; i++) {
        const t = clock - flock.time - i * 0.052;
        if (t < 0) continue;
        const side = i * 0.38 + t * 2.34;
        const forward = t * 2.2 + sin(i * 38) * 2.1;
        const x = flock.x + cos(flock.angle) * side + sin(flock.angle) * forward + wind[0] * t * 0.24;
        const z = flock.z - sin(flock.angle) * side + cos(flock.angle) * forward + wind[1] * t * 0.24;
        glow(x, 0.28 + t * (2.5 + 0.65 * sin(i)), z, 0.12, 0.135, 0.15, 0.37, 0.31 * sin(t * 19 + i), 5);
      }
    }
  }

  function tireSmoke(dt) {
    const speed = abs(taxi.speed);
    const spray = max(weather.wetRoad, weather.icyRoad) * smooth((speed - 6) / 23);
    const quality = ArtProfiles.quality[art.options.quality].density;
    const reduced = art.options.reducedMotion;
    const density = (12 + 1.18 * speed) * quality * (reduced ? 0.6 : 1);
    const vx = sin(taxi.heading) * taxi.speed;
    const vz = cos(taxi.heading) * taxi.speed;
    // Sample each contact independently. The driven fronts can spin while the rear rolls.
    for (const [index, tire] of taxi.wheels.entries()) {
      const slip = tire.slip;
      const strength = max(slip, tire.front ? 0 : 0.38 * spray);
      const rate = density * smooth(strength / 0.38) * (tire.front ? 0.65 : 1);
      if (!rate || !tire.compression || art.preview) {
        emission[index] = 0;
        continue;
      }
      emission[index] += rate * dt;
      const wheel = Suspension.contact(taxi, tire);
      const side = Math.sign(tire.x);
      while (emission[index] >= 1) {
        emission[index]--;
        const age = emission[index] / rate;
        const spread = side * (0.75 + rnd() * 1.9 + slip * 1.1);
        const wake = 0.06 + 0.19 * rnd();
        const seed = rnd();
        plumes.push({
          x: wheel.x - vx * age,
          y: wheel.y + 0.13,
          z: wheel.z - vz * age,
          vx: vx * wake + cos(taxi.yaw) * spread,
          vz: vz * wake - sin(taxi.yaw) * spread,
          age: age - dt,
          life: (0.81 + 0.79 * seed) * (1 - 0.43 * spray),
          size: (0.69 + rnd() * 0.43) * (0.54 + 0.46 * strength),
          opacity: strength * (reduced ? 0.23 : 0.52) * (tire.front ? 0.48 : 1) * (1 - 0.4 * weather.anime),
          spray,
          seed,
        });
      }
    }
    let active = 0;
    for (const p of plumes) {
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) continue;
      plumes[active++] = p;
      const travel = (1 - exp(-p.age * 2.4)) / 2.4;
      const x = p.x + p.vx * travel + weather.wind[0] * p.age * 0.24;
      const z = p.z + p.vz * travel + weather.wind[1] * p.age * 0.24;
      const size = p.size * (0.24 + 1.32 * sqrt(t) + 0.97 * t);
      const height = size * (0.49 + 0.43 * t - 0.21 * p.spray);
      const y = p.y + height * 0.41 + t * (0.42 + 0.73 * p.seed) * (1 - p.spray);
      // Smoke instances carry opacity, noise seed and age instead of an additive light colour.
      glow(x, y, z, p.opacity, p.seed, t, size, height, 7);
      if (p.spray > 0 && p.age < 0.39 && !reduced) {
        const light = p.spray * (1 - p.age / 0.39) * 0.54;
        const lift = p.age * (2.5 + 2.1 * p.seed - 6.4 * p.age);
        glow(x, p.y + lift, z, light * 0.74, light * 0.85, light, 0.021, 0.046, 3);
      }
    }
    plumes.length = active;
  }

  function effects(dt, eye) {
    idx = 0;
    fireworks(dt);
    const rays = weather.profile.astigmatism;
    function highlight([x, y, z, r, g, b]) {
      const luminance = r * 0.299 + g * 0.587 + b * 0.114;
      const energy = rays * clamp((luminance - 0.32) * 4);
      if (energy <= 0) return;
      glow(x, y, z, r * energy, g * energy, b * energy, 3.8, 3.8, 6);
    }
    for (const light of trafficState.flow) {
      glow(...light);
      if (rays && light[8] === 1) highlight(light);
    }
    const frame = VehicleBody.axes(taxi);
    function local(a, Y, b, ...rest) {
      const [x, y, z] = fit.position(a, Y, b);
      glow(...VehicleBody.attachment(taxi, frame, x, z, y - taxi.handling.originHeight), ...rest);
    }
    const boost = art.preview ? camera.boost : taxi.boost;
    const pop =
      art.preview || art.options.reducedMotion ? 0 : taxi.throttle * smooth(taxi.shiftDelay / 0.09);
    const mist = weather.profile.fogDensity * (1 - 0.82 * weather.day) *
      (0.32 + 0.48 * weather.rain + 0.38 * weather.hk + 0.67 * weather.ice);
    if (mist > 0.08 && art.options.quality !== 'low') {
      for (let i = 0; i < min(10, cityTiles.lanterns.length); i++) {
        const [x, y, z] = cityTiles.lanterns[i];
        const light = mist * 0.18;
        const tint = weather.hk + weather.ice;
        glow(x, y, z, light * (1 - tint * 0.62), light * 0.87, light * (0.52 + tint * 0.44), 4.9, 7.3, 9);
      }
    }
    for (let s of [-1, 1]) {
      const rear = taxi.dents[s < 0 ? 2 : 3];
      const taillight = 1 - 0.8 * rear;
      const rx = s * 0.907 * (1 - 0.12 * rear);
      const rz = -2.845 + 0.28 * rear;
      const ry = 0.742 - 0.077 * rear;
      local(rx, ry, rz, (0.88 + taxi.brake) * taillight, 0.036, 0.019, 0.764, 0.335, 1);
      local(rx, ry, rz - 0.024, (0.129 + 0.24 * taxi.brake) * taillight, 0.007, 0.003, 1.27, 0.68);
      if (taxi.lightsOn) {
        const front = taxi.dents[s < 0 ? 0 : 1];
        const light = 0.84 * (1 - 0.78 * front);
        const x = s * 0.743 * (1 - 0.12 * front);
        const z = 2.774 - 0.26 * front;
        const y = 0.691 - 0.076 * front;
        local(x, y, z, light, 1.17 * light, 1.28 * light, 1.21, 0.84, 1);
        const beam = light * mist;
        local(x, y, z, 0.13 * beam, 0.18 * beam, 0.24 * beam, 2.95, 14.5, 10);
      }
      if (boost + pop > 0.03) {
        const flicker = art.options.reducedMotion ? 1 : 1 + 0.15 * sin(weather.clock * 41 + s);
        const length = (1.6 * boost + 0.91 * pop) * flicker;
        const r = 0.18 * boost + 1.36 * pop;
        const g = 0.89 * boost + 0.58 * pop;
        const b = 1.5 * boost + 0.14 * pop;
        local(s * 0.68, 0.32, -2.82, r, g, b, 0.95, 0.82, 1);
        for (let i = 0; i < 9; i++) {
          const u = i / 9;
          const w = 0.21 - 0.14 * u;
          const power = 0.82 * (1 - u);
          local(s * 0.68, 0.32 + u * 0.035, -2.84 - length * u, r * power, g * power, b * power, w, w);
        }
      }
    }
    tireSmoke(dt);
    for (let t of near)
      for (let l of t.lights) {
        let dx = l[0] - eye[0],
          dz = l[2] - eye[2];
        if (dx * dx + dz * dz > (session.practice ? 52000 : 19000)) continue;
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
          if (rays && l[8] === 1) highlight(l);
          glow(l[0], l[1] - 0.32, l[2], 0.114, 0.059, 0.021, 6, 6);
          const flare = 1 - weather.hk;
          glow(l[0], l[1] - 0.16, l[2], 0.42 * flare, 0.252 * flare, 0.128 * flare, 3.66, 0.114);
        }
      }
    if (!session.practice && trip.onDuty && !trip.riding && (camera.mode !== 3 || camera.shooting))
      local(0, 1.936, -0.52, 0.348, 0.177, 0.018, 1.05, 0.44, 0);
    if (trip.target && !trip.boarding && !session.hidden && !camera.shooting && !camera.showcase && !art.preview) {
      const [x, z] = trip.target;
      const distance = hypot(x - taxi.x, z - taxi.z);
      if (distance < 135) {
        const color = trip.riding ? [0.132, 1.21, 0.94] : [1.32, 0.796, 0.126];
        const size = clamp(distance * 0.024, 0.51, 2.68);
        const bob = art.options.reducedMotion ? 0 : sin(weather.clock * 2.7) * 0.083;
        const y = 2.41 + size + bob;
        glow(x, y, z, ...color, size, size, 8);
        glow(x, y, z, color[0] * 0.17, color[1] * 0.17, color[2] * 0.17, size * 1.64, size * 1.24);
        glow(x, 0.27, z, color[0] * 0.47, color[1] * 0.47, color[2] * 0.47, 1.94, 0.38);
      }
    }
    atmosphere(eye);
    for (let t of near)
      if (t.D === 0 && weather.hollywood > 0)
        for (let i = 0; i < 17; i++) {
          let a = mod(weather.clock * 0.41 + i * 0.059, 1),
            w = 1.9 * a + 0.44;
          glow(
            t.X + warp(t.Z + 13.6) - 6.32 + sin(i) * a * 1.7,
            a * 5 + 0.15,
            t.Z + 13.6 + cos(i) * 1.1,
            0.031 * weather.hollywood * (1 - a),
            0.032 * weather.hollywood * (1 - a),
            0.027 * weather.hollywood * (1 - a),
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
    plumes.length = 0;
    emission.fill(0);
    rockets = [];
    since = 3.1;
    flash = [0, 0, 0, 0];
  }
  function drawParticles() {
    gl.bindVertexArray(va);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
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
