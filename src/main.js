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
  const rig = createCameraRig(state);
  const audio = createAudio(state);
  const fares = createFares(state, audio);
  const rewards = createRewards(state, audio);
  const races = createRaces(state, audio, fares, rewards);
  const { traffic } = createTraffic(state, audio, races, rewards);

  const programs = createPrograms(gl);
  uploadTextures(gl);
  const geometry = createGeometry(gl);
  const models = createModels(state, geometry);
  const { district } = createDistrictBuilder(geometry);
  const city = createCity(district);
  const { drawActors } = createActorRenderer(state, gl, programs, models, geometry, city);
  const particles = createParticles(state, gl, programs, city, audio);
  const surface = createLensSurface(state, gl, programs.surface);
  const anime = createAnimeSprites($('animation'), state);
  const renderer = createRenderer(state, canvas, gl, programs, city, drawActors, particles, surface);
  const driving = createDriving(state, audio, rewards, city);

  const lifecycle = createLifecycle(state, audio, fares, rewards, climate, particles, driving);
  const photoMode = createPhotoMode(state, canvas, lifecycle);
  const { mirrorImage } = createMirror(state, fares.stories);
  const { dashboard } = createDashboard(state, fares, races, mirrorImage);
  const { chart } = createAtlas(state, fares, races, lifecycle.togglePause);
  bindControls(state, canvas, lifecycle, audio, fares, races, photoMode, chart, climate);
  bindDirector(state, audio, () => {
    climate(0, true);
    rig.update(0);
    surface.clear();
    particles.resetParticles();
    anime.reset();
    renderer.render(0);
  });

  function simulate(dt) {
    session.time += dt;
    if (session.running) {
      driving.update(dt);
      races.sprint(dt);
      fares.jobs(dt);
    }
    city.update(taxi.x, taxi.z);
    traffic(dt);
    if (session.running) rewards.momentum(dt);
  }

  function draw(dt) {
    if (!state.art.preview) simulate(dt);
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

  function frame(now) {
    const interval = (now - previous) / 1000;
    previous = now;
    const dt = GameMath.clamp(interval, 0, 0.066);
    if (!document.hidden && camera.shooting) {
      anime.update(0);
      renderer.render(0);
      photoMode.processShot();
    } else if (!document.hidden && state.art.preview) {
      draw(dt);
    } else if (!document.hidden && !session.paused) {
      draw(dt);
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
