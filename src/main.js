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
    showError(localize(
      'Включи аппаратное ускорение и открой игру в браузере с поддержкой WebGL 2.',
      'Enable hardware acceleration and restart in a browser that supports WebGL 2.',
    ));
    return;
  }

  const state = createGameState();
  let storage;
  try { storage = window.localStorage; } catch {}
  state.career = createCareer(storage);
  loadArtSettings(state.art);
  const { taxi, session, camera } = state;
  const { climate } = createClimate(state);
  const audio = createAudio(state);
  const sunrise = state.sunrise = createSunrise(state, audio);
  const fares = createFares(state, audio);
  const rewards = createRewards(state, audio);
  const stunts = createStunts(state, audio, fares, rewards);

  const programs = createPrograms(gl);
  uploadTextures(gl);
  const geometry = createGeometry(gl);
  const models = createModels(state, geometry);
  const city = createCity(createDistrictBuilder(geometry));
  state.patrol = createPatrol(state, city);
  const street = state.street = createStreetLife(state, city, audio);
  const races = createRaces(state, audio, fares, rewards);
  const traffic = createTraffic(state, audio, races, rewards, city);
  const driving = createDriving(state, audio, rewards, city, stunts);
  const scene = { ...state, taxi: driving.view };
  const rig = createCameraRig(scene);
  const actors = createActorRenderer(scene, gl, programs, models, geometry, city);
  const particles = createParticles(scene, gl, programs, city, audio);
  const surface = createLensSurface(scene, gl, programs.surface);
  const anime = createAnimeSprites($('animation'), scene);
  const renderer = createRenderer(scene, canvas, gl, programs, city, actors, particles, surface);

  const menu = createGameMenu(state, audio, stunts);
  const lifecycle = createLifecycle(state, audio, fares, rewards, climate, particles, driving, menu);
  const finishRun = bindSunrise(state, lifecycle, audio);
  const pollPad = createGamepad(state, stunts, fares, lifecycle);
  const photoMode = createPhotoMode(state, canvas, lifecycle);
  const { mirrorImage } = createMirror(state, fares.stories);
  const { dashboard } = createDashboard(state, fares, races, mirrorImage);
  const { chart } = createAtlas(state, fares, races, lifecycle.togglePause);
  bindControls(state, canvas, lifecycle, audio, fares, races, photoMode, chart, climate, stunts);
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
    street.prepare();
    const alpha = driving.update(dt, traffic.advance, session.running, now);
    if (session.running) {
      races.sprint(dt);
      fares.jobs(dt);
    }
    traffic.render(alpha);
    street.render();
    if (session.running) {
      rewards.momentum(dt);
      if (sunrise.active) {
        sunrise.update(dt);
        $('dawn').style.opacity = sunrise.dawn;
      } else state.career.events(session.events, session.practice);
    }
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
      gamepadFeedback(session);
    }
    if (session.running && !session.hidden && !state.art.preview) dashboard();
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
    pollPad();
    $('rewindFilm').hidden = !session.rewinding || session.paused;
    $('dawn').hidden = !sunrise.active || session.paused;
    const interval = (now - previous) / 1000;
    previous = now;
    // Let the fixed-step simulation catch up on slow frames. Bound long stalls
    // so the car cannot jump across an intersection after a suspended tab.
    const dt = GameMath.clamp(interval, 0, 5 * VehiclePhysics.stepSeconds);
    if (!document.hidden && camera.showcase) {
      camera.showTime += dt;
      renderer.render(0);
    } else if (!document.hidden && camera.shooting) {
      anime.update(0);
      renderer.render(0);
      photoMode.processShot();
    } else if (!document.hidden && state.art.preview) {
      draw(dt, now);
    } else if (!document.hidden && !session.paused) {
      draw(dt, now);
      if (sunrise.over) finishRun();
      else if (session.running && !sunrise.active && state.career.finale && state.trip.leaving < 0.6)
        menu.ending(false);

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
  menu.home();
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    if (session.running && !session.paused) lifecycle.togglePause();
    showError(localize(
      'Потеряно соединение с видеокартой. Игра перезапустится после восстановления.',
      'Graphics connection lost. The game will restart when the GPU is available.',
    ));
  });
  canvas.addEventListener('webglcontextrestored', () => location.reload());
}

if (english) translateInterface();
$('language').onclick = switchLanguage;
startGame($('world'));
