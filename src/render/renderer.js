'use strict';

function createRenderer(
  { weather, bonus, session, taxi, camera, trafficState, trip, art },
  cv,
  gl,
  programs,
  cityTiles,
  drawActors,
  particles,
  surface,
) {
  const { film, post, sky, solid, particle, rays, loc } = programs;
  // Capture the rear pass in its own clipped DOM layer before drawing the street.
  const rearGlass = $('rearGlass').getContext('2d');
  const light = createRenderTarget(gl, 5);
  const { lerp, cross, sq } = GameMath;
  const { min, max, exp, sin, cos } = Math;
  const { lanterns, near } = cityTiles;
  let stage = 0,
    baseLights = 0;
  let lastQuality = art.options.quality;
  function develop(hasSurface, horizon) {
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, film);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, cv.width, cv.height);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
    const { profile, weights } = weather;
    const { options } = art;
    const zooming = camera.shooting ? 0 : 1;
    const shake = options.reducedMotion ? 0 : zooming;
    const grain = Number($('grain').value) / 100;
    if (profile.astigmatism > 0.001) {
      light.begin();
      gl.useProgram(rays);
      gl.uniform1i(loc(rays, 'film'), 3);
      gl.uniform1i(loc(rays, 'samples'), ArtProfiles.quality[options.quality].rays);
      gl.uniform1f(loc(rays, 'turn'), camera.turn * shake);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      light.end();
    }
    gl.useProgram(post);
    gl.uniform1i(loc(post, 'film'), 3);
    gl.uniform1i(loc(post, 'surface'), 4);
    gl.uniform1i(loc(post, 'streakLight'), 5);
    gl.uniform1i(loc(post, 'hasSurface'), hasSurface);
    gl.uniform1i(loc(post, 'allowBlur'), options.blur && !options.reducedMotion);
    gl.uniform4fv(loc(post, 'cityA'), weights.subarray(0, 4));
    gl.uniform4fv(loc(post, 'cityB'), weights.subarray(4));
    gl.uniform4f(
      loc(post, 'glass'),
      profile.bloom,
      profile.halation,
      profile.astigmatism,
      options.reducedMotion ? 0 : profile.heatHaze,
    );
    gl.uniform3f(loc(post, 'motion'), camera.tunnel * zooming, camera.streaks * zooming, horizon);
    gl.uniform3f(loc(post, 'shock'), camera.impact * shake, camera.blink * shake, bonus.glare * shake);
    gl.uniform4f(
      loc(post, 'finish'),
      weather.clock,
      profile.filmGrain * grain,
      profile.colorGrading,
      bonus.flowFX,
    );
    gl.uniform2f(loc(post, 'air'), weather.gust * profile.windIntensity, weather.travel[0]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  let pRatio = ArtProfiles.quality[lastQuality].scale;
  let previewing = false;
  function resize() {
    const width = cv.clientWidth,
      height = cv.clientHeight;
    const d = min(devicePixelRatio || 1, 1.5, 1920 / max(width, height)) * pRatio;
    cv.width = max(1, Math.round(width * d));
    cv.height = max(1, Math.round(height * d));
    gl.viewport(0, 0, cv.width, cv.height);
    surface.resize(cv.width, cv.height);
    light.resize(cv.width / 2, cv.height / 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, film);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cv.width, cv.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }
  resize();
  addEventListener('resize', resize);
  function render(dt) {
    const qualityChanged = lastQuality !== art.options.quality;
    if (qualityChanged || previewing !== Boolean(art.preview)) {
      previewing = Boolean(art.preview);
      lastQuality = art.options.quality;
      if (qualityChanged) pRatio = ArtProfiles.quality[lastQuality].scale;
      resize();
    }
    const hasSurface = surface.render(dt);
    if (camera.shooting || session.paused) trafficState.flow = trafficState.flow.slice(0, baseLights);
    baseLights = trafficState.flow.length;
    stage = lerp(stage, session.running ? 1 : 0, 1 - exp(-dt * 2.8));
    let aspect = cv.height / cv.width;
    camera.peek=!!(session.running && !camera.shooting && !art.preview &&
      (session.down.KeyC || session.time<camera.peekUntil));
    $('glassTrim').hidden=camera.mode!==3 || camera.peek || camera.shooting || !session.running;
    let { eye, fw, rt, up, ox, oz, pitch, zoom } = cameraView(camera, taxi, stage, session.time, 1 / aspect);
    let rearView = false;
    function setup(p) {
      gl.useProgram(p);
      gl.uniform4f(loc(p, 'modeFX'), weather.anime, bonus.flowFX, taxi.elevation, taxi.deckSlope);
      gl.uniform3fv(loc(p, 'fogCol'), weather.fog);
      gl.uniform4f(loc(p, 'weather'), weather.day, weather.ice, weather.vegas, weather.hk);
      gl.uniform1f(loc(p, 'oldTown'), weather.oldTown);
      gl.uniform4f(loc(p, 'climateFX'), weather.wind[0], weather.wind[1], weather.mono, weather.summer);
      gl.uniform4f(
        loc(p, 'hazeFX'),
        weather.profile.fogDensity,
        weather.hollywood,
        rearView ? weather.mono : 0,
        weather.snow,
      );
      for (let [n, v] of Object.entries({ eye, rt, fw, up })) gl.uniform3fv(loc(p, n), v);
      gl.uniform2f(loc(p, 'lens'), zoom * aspect, zoom);
      gl.uniform1f(loc(p, 'clock'), weather.clock);
      gl.uniform4f(loc(p, 'car'), taxi.x, taxi.z, sin(taxi.yaw), cos(taxi.yaw));
      gl.uniform4f(
        loc(p, 'fx'),
        taxi.lightsOn,
        taxi.brake,
        art.preview ? camera.boost : taxi.boost,
        art.preview ? camera.speed * taxi.handling.speedLimit : taxi.speed,
      );
    }
    function scene(rear) {
      rearView = rear;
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
      const visible = near.filter((t) => (t.X - eye[0]) * ox + (t.Z - eye[2]) * oz > -91);
      const distance = (t) => sq(t.X - eye[0]) + sq(t.Z - eye[2]);
      visible.sort((a, b) => distance(a) - distance(b));
      // Occlude hidden streets before running the expensive material and light loops.
      if (!rear) {
        gl.colorMask(false, false, false, false);
        gl.uniform1i(loc(solid, 'depthOnly'), 1);
        for (const tile of visible) tile.mesh.draw();
        gl.uniform1i(loc(solid, 'depthOnly'), 0);
        gl.colorMask(true, true, true, true);
        gl.depthFunc(gl.LEQUAL);
      }
      gl.uniform1i(loc(solid, 'ground'), 1);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.uniform1i(loc(solid, 'ground'), 0);
      for (const tile of visible) tile.mesh.draw();
      gl.depthFunc(gl.LESS);
      drawActors(rear);
      setup(particle);
      if (rear) particles.drawParticles();
      else {
        particles.effects(dt, eye);
        develop(hasSurface, Math.tan(pitch) * zoom);
      }
    }

    if (
      session.running &&
      !session.hidden &&
      !camera.shooting &&
      camera.mirrorOn &&
      !art.preview &&
      innerWidth > 690
    ) {
      const front = {eye,fw,rt,up,ox,oz,pitch,zoom,aspect};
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
      rearGlass.drawImage(cv,l,H-b-h,w,h,0,0,960,220);
      ({eye,fw,rt,up,ox,oz,pitch,zoom,aspect}=front);
      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, W, H);
    }
    scene(false);
  }
  return {
    render,
    adaptResolution(fps) {
      if (lastQuality !== 'auto' || fps >= 38 || pRatio <= 0.55) return;
      pRatio = max(0.55, pRatio * max(0.73, Math.sqrt(fps / 42)));
      resize();
    },
  };
}
