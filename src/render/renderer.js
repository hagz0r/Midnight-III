'use strict';

function createRenderer(
  { weather, bonus, session, taxi, camera, trafficState, trip },
  cv,
  gl,
  programs,
  cityTiles,
  drawActors,
  particles,
) {
  const { film, post, sky, solid, particle, loc } = programs;
  const { clamp, lerp, cross, sq } = GameMath;
  const { abs, min, max, exp, sin, cos } = Math;
  const { lanterns, near } = cityTiles;
  let stage = 0,
    baseLights = 0;
  function develop() {
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, film);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, cv.width, cv.height);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
    gl.useProgram(post);
    gl.uniform1f(loc(post, 'sunHeat'), weather.summer);
    gl.uniform2f(loc(post, 'styling'), weather.anime, bonus.flowFX);
    gl.uniform1i(loc(post, 'film'), 3);
    gl.uniform4f(loc(post, 'grade'), weather.day, weather.mono, weather.ice, weather.hk);
    gl.uniform4f(
      loc(post, 'settings'),
      session.time,
      +$('grain').value / 100,
      Math.min(1, 1150 / cv.height),
      clamp(bonus.flowFX * 0.5 + taxi.boost * 0.86 + abs(taxi.speed) * weather.hk * 0.009),
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  let pRatio = 1;
  function resize() {
    let d = min(devicePixelRatio || 1, 1.5, 1920 / max(innerWidth, innerHeight)) * pRatio;
    cv.width = Math.round(innerWidth * d);
    cv.height = Math.round(innerHeight * d);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, film);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cv.width, cv.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }
  resize();
  addEventListener('resize', resize);
  function render(dt) {
    if (camera.shooting) trafficState.flow = trafficState.flow.slice(0, baseLights);
    baseLights = trafficState.flow.length;
    stage = lerp(stage, session.running ? 1 : 0, 1 - exp(-dt * 2.8));
    let ang = camera.camYaw + camera.view + (1 - stage) * (0.146 + 0.066 * sin(session.time * 0.23)),
      ox = sin(ang),
      oz = cos(ang),
      narrow = clamp((1.26 - innerWidth / innerHeight) * 0.9);
    let height = lerp(2.54 + 0.94 * stage, 6.61, camera.high),
      distance =
        lerp(8.48 + 0.84 * stage, 10.1, camera.high) + narrow * 2.6 + taxi.boost * 0.54 + bonus.flowFX * 0.85;
    let pitch =
      Math.atan2(height - 0.91, distance) -
      (0.118 + stage * 0.026) +
      camera.tilt -
      taxi.deckSlope * oz * 0.68;
    if (camera.shooting) {
      ang = camera.camYaw + camera.orbitAngle;
      ox = sin(ang);
      oz = cos(ang);
      distance = camera.orbitRange;
      height = camera.orbitHeight;
      pitch = Math.atan2(height - 0.95, distance) + camera.orbitTilt;
    }
    let eye = [
        taxi.x - ox * distance,
        taxi.elevation + height + 0.017 * sin(session.time * 18) * taxi.boost,
        taxi.z - oz * distance,
      ],
      rt = [oz, 0, -ox],
      fw = [ox * cos(pitch), -sin(pitch), oz * cos(pitch)],
      up = cross(fw, rt);
    let zoom =
      1 /
      Math.tan(
        (0.867 +
          weather.hk * 0.1 +
          abs(taxi.speed) * 0.0018 +
          bonus.flowFX * 0.119 +
          taxi.boost * 0.174 +
          narrow * 0.31) /
          2,
      );
    if (camera.shooting) zoom = Number($('lensMM').value) / 14;
    let aspect = cv.height / cv.width;
    function setup(p) {
      gl.useProgram(p);
      gl.uniform4f(loc(p, 'modeFX'), weather.anime, bonus.flowFX, taxi.elevation, taxi.deckSlope);
      gl.uniform3fv(loc(p, 'fogCol'), weather.fog);
      gl.uniform4f(loc(p, 'weather'), weather.day, weather.ice, weather.vegas, weather.hk);
      gl.uniform1f(loc(p, 'oldTown'), weather.oldTown);
      for (let [n, v] of Object.entries({ eye, rt, fw, up })) gl.uniform3fv(loc(p, n), v);
      gl.uniform2f(loc(p, 'lens'), zoom * aspect, zoom);
      gl.uniform1f(loc(p, 'clock'), session.time);
      gl.uniform4f(loc(p, 'car'), taxi.x, taxi.z, sin(taxi.yaw), cos(taxi.yaw));
      gl.uniform4f(loc(p, 'fx'), taxi.lightsOn, taxi.brake, taxi.boost, taxi.speed);
    }
    function scene(rear) {
      gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      setup(sky);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
      setup(solid);
      let dd = (p) => sq(p[0] - taxi.x - ox * 18) + sq(p[2] - taxi.z - oz * 18);
      lanterns.sort((a, b) => dd(a) - dd(b));
      gl.uniform3fv(loc(solid, 'lamps[0]'), lanterns.slice(0, 10).flat());
      let choices = near
        .flatMap((t) => t.lamps)
        .concat(trafficState.vehicleLights)
        .sort((a, b) => dd(a[0]) - dd(b[0]))
        .slice(0, 12);
      while (choices.length < 12)
        choices.push([
          [0, -922, 0],
          [0, 0, 0],
        ]);
      gl.uniform3fv(
        loc(solid, 'beacons[0]'),
        choices.flatMap((v) => v[0]),
      );
      gl.uniform3fv(
        loc(solid, 'neons[0]'),
        choices.flatMap((v) => v[1]),
      );
      gl.uniform1f(loc(solid, 'available'), trip.onDuty && !trip.riding ? 1 : 0);
      gl.uniform1i(loc(solid, 'signs'), 2);
      gl.uniform1i(loc(solid, 'role'), 0);

      gl.uniform1i(loc(solid, 'pine'), 1);
      gl.uniform4fv(loc(solid, 'flash'), particles.flash);
      gl.uniform1i(loc(solid, 'vehicle'), 0);
      gl.uniform1i(loc(solid, 'ground'), 1);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.uniform1i(loc(solid, 'ground'), 0);
      for (let t of near) if ((t.X - eye[0]) * ox + (t.Z - eye[2]) * oz > -91) t.mesh.draw();
      drawActors(rear);
      setup(particle);
      if (rear) particles.drawParticles();
      else {
        particles.effects(dt, eye);
        develop();
      }
    }
    scene(false);
    if (session.running && !session.hidden && !camera.shooting && camera.mirrorOn && innerWidth > 690) {
      let W = cv.width,
        H = cv.height,
        w = Math.round(W * 0.34),
        h = Math.round(min(H * 0.12, w * 0.238)),
        l = Math.round((W - w) / 2),
        b = H - Math.round(H * 0.027) - h;
      ox = -sin(taxi.yaw);
      oz = -cos(taxi.yaw);
      pitch = 0.052 - taxi.deckSlope * oz;
      eye = [taxi.x + ox * 2.43, taxi.elevation + 1.46, taxi.z + oz * 2.43];
      rt = [-oz, 0, ox];
      fw = [ox * cos(pitch), -sin(pitch), oz * cos(pitch)];
      up = cross(rt, fw);
      aspect = h / w;
      zoom = 0.91 / aspect;
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(l, b, w, h);
      gl.viewport(l, b, w, h);
      scene(true);
      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, W, H);
    }
  }
  return {
    render,
    get scale() {
      return pRatio;
    },
    reduceResolution() {
      pRatio *= 0.84;
      resize();
    },
  };
}
