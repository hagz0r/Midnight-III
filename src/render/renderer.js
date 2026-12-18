'use strict';

function createRenderer(
  { weather, bonus, session, taxi, camera, trafficState, trip, art },
  cv,
  gl,
  programs,
  cityTiles,
  actors,
  particles,
  surface,
) {
  const { film, post, sky, solid, particle, rays, loc } = programs;
  const light = createRenderTarget(gl, 5);
  const { lerp, cross, sq } = GameMath;
  const { min, max, exp, sin, cos } = Math;
  const { lanterns, near } = cityTiles;
  const lampPositions = new Float32Array(10 * 3);
  const beacons = new Float32Array(12 * 3);
  const neons = new Float32Array(12 * 3);
  const signPlanes = new Float32Array(12 * 4);
  const signTiles = new Float32Array(12 * 2);
  const rearImage = gl.createTexture();
  gl.activeTexture(gl.TEXTURE7);
  gl.bindTexture(gl.TEXTURE_2D, rearImage);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  let rearAvailable = false;
  let mirrorWidth, mirrorHeight;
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
  // Keep the measured pixel budget when the player resizes the window.
  // A smaller window can then use its full resolution again.
  let pixelBudget = Infinity;
  let slowSamples = 0;
  let resolutionScale = 0;
  let previewing = false;
  function resize() {
    const width = cv.clientWidth,
      height = cv.clientHeight;
    const density = min(devicePixelRatio || 1, 1.5, 1920 / max(width, height));
    const pixels = max(1, width * height * density * density);
    const initialized = resolutionScale > 0;
    resolutionScale = lastQuality === 'auto'
      ? min(1, max(0.55, Math.sqrt(pixelBudget / pixels)))
      : ArtProfiles.quality[lastQuality].scale;
    const scale = density * resolutionScale;
    const w = max(1, Math.round(width * scale));
    const h = max(1, Math.round(height * scale));
    slowSamples = 0;
    if (initialized && cv.width === w && cv.height === h) return;
    cv.width = w;
    cv.height = h;
    gl.viewport(0, 0, cv.width, cv.height);
    surface.resize(cv.width, cv.height);
    light.resize(cv.width / 2, cv.height / 2);
    mirrorWidth = max(1, Math.round(cv.width * 0.34));
    mirrorHeight = max(1, Math.round(min(cv.height * 0.12, mirrorWidth * 0.238)));
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, rearImage);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, mirrorWidth, mirrorHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    rearAvailable = false;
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
      if (qualityChanged) pixelBudget = Infinity;
      resize();
    }
    if (camera.shooting || session.paused) trafficState.flow = trafficState.flow.slice(0, baseLights);
    baseLights = trafficState.flow.length;
    stage = lerp(stage, session.running ? 1 : 0, 1 - exp(-dt * 2.8));
    let aspect = cv.height / cv.width;
    const view = cameraView(camera, taxi, stage, session.time, 1 / aspect, near);
    const hasSurface = surface.render(dt, view);
    let { eye, fw, rt, up, ox, oz, pitch, zoom } = view;
    let rearView = false;
    function setup(p) {
      gl.useProgram(p);
      gl.uniform4f(loc(p, 'modeFX'), weather.anime, bonus.flowFX, taxi.elevation, taxi.deckSlope);
      // Cool backlight behind the sodium-vapour practicals on the movie strip.
      const mist = weather.hollywood;
      gl.uniform3f(
        loc(p, 'fogCol'),
        weather.fog[0] - 0.063 * mist,
        weather.fog[1] + 0.017 * mist,
        weather.fog[2] + 0.119 * mist,
      );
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
    function lighting() {
      const dd = (p) => sq(p[0] - taxi.x - ox * 10) + sq(p[2] - taxi.z - oz * 10);
      lanterns.sort((a, b) => dd(a) - dd(b));
      lampPositions.fill(-922);
      for (let i = 0; i < min(10, lanterns.length); i++) lampPositions.set(lanterns[i], i * 3);
      gl.uniform3fv(loc(solid, 'lamps[0]'), lampPositions);
      const choices = near
        .flatMap((t) => t.lamps)
        .concat(trafficState.vehicleLights)
        .sort((a, b) => dd(a[0]) - dd(b[0]));
      beacons.fill(-922);
      signPlanes.fill(0);
      for (let i = 0; i < min(12, choices.length); i++) {
        const [position, color, sign] = choices[i];
        beacons.set(position, i * 3);
        neons.set(color, i * 3);
        if (!sign || rearView || art.options.quality === 'low') continue;
        const [angle, width, height, index] = sign;
        signPlanes.set([cos(angle), -sin(angle), 1 / width, 1 / height], 4 * i);
        signTiles.set([(index - 1) % 8, Math.floor((index - 1) / 8)], 2 * i);
      }
      gl.uniform3fv(loc(solid, 'beacons[0]'), beacons);
      gl.uniform3fv(loc(solid, 'neons[0]'), neons);
      gl.uniform4fv(loc(solid, 'signPlane[0]'), signPlanes);
      gl.uniform2fv(loc(solid, 'signTile[0]'), signTiles);
      gl.uniform1f(loc(solid, 'rain'), rearView || art.options.reducedMotion ? 0 : weather.rain);
    }
    function scene(rear) {
      rearView = rear;
      gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      setup(solid);
      lighting();
      const park = session.practice;
      gl.uniform3f(loc(solid, 'practice'), park?.z ?? 0, park?.radius ?? 0, park?.halfSize ?? 0);
      gl.uniform1f(loc(solid, 'steer'), taxi.steer);
      if (camera.mode === 3 && !rear) gl.uniform4fv(loc(solid, 'wiperAxis'), surface.blade);
      gl.uniform1f(loc(solid, 'airHeight'), taxi.airHeight || 0);
      gl.uniform1i(loc(solid, 'phantom'), session.phantom && !camera.showcase && !art.preview ? 1 : 0);
      gl.uniform1f(loc(solid, 'available'), !park && trip.onDuty && !trip.riding ? 1 : 0);
      const guide = trip.target && !rear && !camera.shooting && !camera.showcase && !session.hidden && !art.preview && !trip.boarding;
      if (guide && trip.turn) gl.uniform4fv(loc(solid, 'nextTurn'), trip.turn);
      else gl.uniform4f(loc(solid, 'nextTurn'), 0, 0, 0, 0);
      if (guide) {
        const [x, z] = trip.target;
        const u = x - Roads.warp(z);
        const vertical = Math.abs(Roads.delta(u)) < Math.abs(Roads.delta(z));
        const inset = Math.sign(Roads.delta(vertical ? u : z)) * 2.92;
        gl.uniform4f(
          loc(solid, 'stopPoint'),
          vertical ? u - inset : u,
          vertical ? z : z - inset,
          Number(vertical),
          trip.riding ? 1 : -1,
        );
      } else gl.uniform4f(loc(solid, 'stopPoint'), 0, 0, 0, 0);
      gl.uniform1i(loc(solid, 'signs'), 2);
      gl.uniform1i(loc(solid, 'role'), 0);

      gl.uniform1i(loc(solid, 'pine'), 1);
      gl.uniform1i(loc(solid, 'gauges'), 6);
      gl.uniform1i(loc(solid, 'rearImage'), 7);
      gl.uniform1i(loc(solid, 'rearAvailable'), rearAvailable && camera.mirrorOn);
      gl.uniform4fv(loc(solid, 'flash'), particles.flash);
      gl.uniform1i(loc(solid, 'vehicle'), 0);
      const visible = near.filter((t) => park || (t.X - eye[0]) * ox + (t.Z - eye[2]) * oz > -91);
      // Sphere against the side planes of the current view, including mirror
      // and portrait aspect ratios. The cab itself always gets drawn.
      const lensX = zoom * aspect;
      const margin = Math.hypot(lensX, 1);
      function inView(x, y, z, radius) {
        const dx = x - eye[0], dy = y - eye[1], dz = z - eye[2];
        const depth = dx * fw[0] + dy * fw[1] + dz * fw[2];
        const side = dx * rt[0] + dy * rt[1] + dz * rt[2];
        return depth > -radius && Math.abs(side * lensX) < depth + radius * margin;
      }
      const distance = (t) => sq(t.X - eye[0]) + sq(t.Z - eye[2]);
      visible.sort((a, b) => distance(a) - distance(b));
      // Occlude hidden streets before running the expensive material and light loops.
      if (!rear) {
        gl.colorMask(false, false, false, false);
        gl.uniform1i(loc(solid, 'depthOnly'), 1);
        for (const tile of visible) tile.mesh.draw();
        gl.uniform1i(loc(solid, 'depthOnly'), 0);
        gl.colorMask(true, true, true, true);
      }
      // The cab and dashboard cover much of the near road. Fill their depth
      // before shading wet asphalt and the reflected lights behind them.
      actors.drawActors(rear, inView);
      gl.uniform1i(loc(solid, 'vehicle'), 0);
      gl.uniform1i(loc(solid, 'role'), 0);
      if (!rear) gl.depthFunc(gl.LEQUAL);
      gl.uniform1i(loc(solid, 'ground'), 1);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.uniform1i(loc(solid, 'ground'), 0);
      for (const tile of visible) tile.mesh.draw();
      gl.depthFunc(gl.LESS);
      actors.drawTracks();
      // The sky sits at the far clipping plane. Draw it after all opaque
      // geometry so the GPU skips clouds and skyline behind buildings.
      gl.depthFunc(gl.LEQUAL);
      setup(sky);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthFunc(gl.LESS);
      setup(particle);
      if (rear) particles.drawParticles();
      else {
        particles.effects(dt, eye);
        develop(hasSurface, Math.tan(pitch) * zoom);
      }
    }
    scene(false);
    rearAvailable = false;
    if (
      session.running &&
      !session.hidden &&
      !camera.shooting &&
      camera.mirrorOn &&
      !art.preview &&
      innerWidth > 690
    ) {
      const left = Math.round((cv.width - mirrorWidth) / 2);
      const bottom = cv.height - Math.round(cv.height * 0.027) - mirrorHeight;
      ox = -sin(taxi.yaw);
      oz = -cos(taxi.yaw);
      pitch = 0.052 - taxi.deckSlope * oz;
      eye = [taxi.x + ox * 2.43, taxi.elevation + taxi.spring + 1.46, taxi.z + oz * 2.43];
      rt = [-oz, 0, ox];
      fw = [ox * cos(pitch), -sin(pitch), oz * cos(pitch)];
      up = cross(rt, fw);
      aspect = mirrorHeight / mirrorWidth;
      zoom = 0.91 / aspect;
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(left, bottom, mirrorWidth, mirrorHeight);
      gl.viewport(left, bottom, mirrorWidth, mirrorHeight);
      scene(true);
      if (camera.mode === 3) {
        // Reuse the completed rear view in the next frame's wing mirrors.
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, rearImage);
        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, left, bottom, mirrorWidth, mirrorHeight);
        rearAvailable = true;
      }
      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, cv.width, cv.height);
    }
  }
  return {
    render,
    adaptResolution(fps) {
      if (lastQuality !== 'auto' || resolutionScale <= 0.55 || fps >= 54) {
        slowSamples = 0;
        return;
      }
      // Allow a brief stall during streaming or a camera switch. Two slow
      // samples are enough to recover during the same chase.
      slowSamples++;
      if (slowSamples < 2 && (fps >= 43 || resolutionScale < 1)) return;
      // About 3 ms of frame time is independent of the number of pixels.
      // Aim for 58 fps in a single step and limit the cut on a cold start.
      const ratio = max(0.7, Math.sqrt((1000 / 58 - 3) / (1000 / fps - 3)));
      pixelBudget = cv.width * cv.height * ratio * ratio;
      resize();
    },
  };
}
