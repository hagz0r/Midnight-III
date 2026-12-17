'use strict';

const $ = (id) => document.getElementById(id);

function showError(message) {
  const panel = $('err');
  panel.hidden = false;
  panel.textContent = message;
}
window.addEventListener('error', (event) => showError(event.message + ' · ' + event.lineno));

function startGame(canvas) {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: true,
    premultipliedAlpha: false,
    powerPreference: 'high-performance',
  });
  if (!gl) {
    showError('Включи аппаратное ускорение и открой игру в браузере с поддержкой WebGL 2.');
    return;
  }

  const state = createGameState();
  loadArtSettings(state.art);
  const { taxi, session, camera } = state;
  const { climate } = createClimate(state);
  const audio = createAudio(state);
  const fares = createFares(state, audio);
  const rewards = createRewards(state, audio);
  const races = createRaces(state, audio, fares, rewards);

  const programs = createPrograms(gl);
  uploadTextures(gl);
  const geometry = createGeometry(gl);
  const models = createModels(state, geometry);
  const city = createCity(createDistrictBuilder(geometry));
  const traffic = createTraffic(state, audio, races, rewards, city);
  const driving = createDriving(state, audio, rewards, city);
  const scene = { ...state, taxi: driving.view };
  const rig = createCameraRig(scene);
  const { drawActors } = createActorRenderer(scene, gl, programs, models, geometry, city);
  const particles = createParticles(scene, gl, programs, city, audio);
  const surface = createLensSurface(scene, gl, programs.surface);
  const anime = createAnimeSprites($('animation'), scene);
  const renderer = createRenderer(scene, canvas, gl, programs, city, drawActors, particles, surface);

  const lifecycle = createLifecycle(state, audio, fares, rewards, climate, particles, driving);
  const photoMode = createPhotoMode(state, canvas, lifecycle);
  const { mirrorImage } = createMirror(state, fares.stories);
  const { dashboard } = createDashboard(state, fares, races, mirrorImage);
  const { chart } = createAtlas(state, fares, races, lifecycle.togglePause);
  bindControls(state, canvas, lifecycle, audio, fares, races, photoMode, chart, climate);
  bindPhysicsFiles(state);
  bindDirector(state, audio, () => {
    climate(0, true);
    rig.update(0);
    surface.clear();
    particles.resetParticles();
    anime.reset();
    renderer.render(0);
  });

  function simulate(dt, now) {
    session.time += dt;
    city.update(taxi.x, taxi.z, session.practice);
    const alpha = driving.update(dt, traffic.advance, session.running, now);
    if (session.running) {
      races.sprint(dt);
      fares.jobs(dt);
    }
    traffic.render(alpha);
    if (session.running) rewards.momentum(dt);
  }

  function draw(dt, now) {
    if (!state.art.preview) simulate(dt, now);
    driving.sampleView(camera.cut);
    climate(dt);
    rig.update(dt);
    if (state.art.preview) audio.preview(dt);
    else if (session.running) {
      audio.regional();
      audio.sound(dt, taxi.throttle, taxi.sliding, taxi.boost);
    }
    renderer.render(dt);
    anime.update(dt);
    session.events.length = 0;
  }

  let previous = performance.now();
  let elapsed = 0;
  let frames = 0;

  document.addEventListener('visibilitychange', () => {
    previous = performance.now();
  });

  function frame(now) {
    const interval = (now - previous) / 1000;
    previous = now;
    // Let the fixed-step simulation catch up on slow frames. Bound long stalls
    // so the car cannot jump across an intersection after a suspended tab.
    const dt = GameMath.clamp(interval, 0, 5 * VehiclePhysics.stepSeconds);
    if (!document.hidden && camera.shooting) {
      anime.update(0);
      renderer.render(0);
      photoMode.processShot();
    } else if (!document.hidden && state.art.preview) {
      draw(dt, now);
    } else if (!document.hidden && !session.paused) {
      draw(dt, now);
      if (!session.hidden) dashboard();

      if (interval > 0 && interval < 0.4) {
        elapsed += interval;
        frames++;
      }
      if (elapsed > 2) {
        renderer.adaptResolution(frames / elapsed);
        frames = elapsed = 0;
      }
    }
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
  $('start').disabled = false;
  $('start').innerHTML = '<kbd>W</kbd>Начать смену';
}

startGame($('world'));
