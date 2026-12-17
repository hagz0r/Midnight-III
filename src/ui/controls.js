'use strict';

function bindControls(
  { session, trafficState, taxi, camera, trip, weather, art },
  cv,
  lifecycle,
  audio,
  fares,
  races,
  photoMode,
  chart,
  climate,
) {
  const { recover, togglePause, run } = lifecycle;
  const { span, warp, roadAngle } = Roads;
  const { challenge } = races;
  const { PI } = Math;
  const { musicToggle, nextDJ, mute, audioLevels, musicLevel, playFX } = audio;
  const { duty } = fares;
  const { photoKey, takeMode, album, orbitStart, orbit } = photoMode;
  const { clamp } = GameMath;
  let tap = -2;
  $('hails').onchange = (event) => {
    session.hails = event.target.checked;
  };
  session.hails = $('hails').checked;
  for (let key of ['trafficOn', 'unlimited']) {
    let input = $(key);
    try {
      let saved = localStorage.getItem('midnight.' + key);
      if (saved !== null) input.checked = saved === 'true';
    } catch {}
    session[key] = input.checked;
    input.onchange = () => {
      session[key] = input.checked;
      try {
        localStorage.setItem('midnight.' + key, String(input.checked));
      } catch {}
      if (!session.trafficOn) {
        session.race = null;
        trafficState.canChallenge = false;
        trafficState.yieldingCars.clear();
        trafficState.parkTime = 0;
        session.actionUntil = 0;
      }
      if (session.unlimited) {
        taxi.nitro = 1;
        taxi.nitroCooldown = 0;
      }
    };
  }
  $('practice').onclick = () => recover(weather.region, !session.practice);
  $('flyover').onclick = () => {
    recover(2);
    taxi.z = 2 * span + 37;
    taxi.x = warp(taxi.z) + 2.83;
    taxi.yaw = taxi.heading = camera.camYaw = roadAngle(taxi.z, 0);
    climate();
    session.hint('Мост Коулун    /    На развилке выбери левую или правую ветку', 6);
  };
  $('bridgeRace').onclick = () => {
    if (!session.trafficOn) {
      togglePause();
      session.hint('Для заезда включи машины в настройках', 4);
      return;
    }
    if (trip.riding || trip.boarding || trip.leaving) {
      togglePause();
      session.hint('Сначала высади пассажира');
      return;
    }
    $('flyover').onclick();
    challenge();
    if (session.race) session.race.duel = true;
  };
  $('bypass').onclick = () => {
    recover(weather.region);
    taxi.z = weather.region * span + 512 - 1.67;
    taxi.x = warp(taxi.z) + 128 * Math.round((taxi.x - warp(taxi.z)) / 128);
    taxi.yaw = taxi.heading = camera.camYaw = PI * 0.5;
    climate();
    session.hint(
      session.trafficOn ? 'Обходная    /    Левая полоса для обгона' : 'Обходная    /    Свободная дорога',
      4,
    );
  };
  function switchCamera() {
    camera.mode = (camera.mode + 1) % CameraModes.length;
    $('cam').title = CameraModes[camera.mode] + ' · C';
    if (session.running) session.hint(CameraModes[camera.mode], 1.1);
  }
  $('cam').onclick = switchCamera;
  $('pause').onclick = $('back').onclick = togglePause;
  $('radio').onclick = musicToggle;
  $('next').onclick = () => {
    run();
    nextDJ();
  };
  $('volume').onclick = mute;
  function restart() {
    recover(weather.region, !!session.practice);
  }
  $('reset').onclick = restart;
  $('sfx').oninput = $('music').oninput = () => {
    audioLevels();
    musicLevel();
  };
  $('pick').onclick = () => {
    togglePause();
    duty();
  };
  $('start').onclick = run;
  $('full').onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.()?.catch(() => {});
  };
  document
    .querySelectorAll('[data-region]')
    .forEach((btn) => (btn.onclick = () => recover(+btn.dataset.region)));
  const keys = {
    ArrowUp: 'KeyW',
    ArrowRight: 'KeyD',
    ArrowLeft: 'KeyA',
    ArrowDown: 'KeyS',
    ShiftRight: 'ShiftLeft',
  };
  function press(key) {
    session.down[key] = 1;
    // Keep drift inputs that begin and end between animation frames.
    if (key === 'Space') session.down.handbrakeTap = true;
    if (key === 'KeyS' && session.down.KeyW) session.down.brakeTap = true;
  }
  addEventListener('keydown', (e) => {
    if (art.preview) return;
    if (e.metaKey || e.altKey || e.ctrlKey) return;
    let k = keys[e.code] || e.code;
    if (['Space', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'ShiftLeft'].includes(k)) e.preventDefault();
    if (e.repeat) return;
    if (camera.shooting || camera.albumOpen) {
      photoKey(k);
      return;
    }
    if (k === 'KeyB') {
      takeMode();
      return;
    }
    if (k === 'KeyK') {
      album();
      return;
    }
    if (k === 'KeyV') {
      camera.mirrorOn = !camera.mirrorOn;
      $('mirrorCheck').checked = camera.mirrorOn;
      return;
    }
    if (k === 'Tab' && (!session.paused || !$('chart').hidden)) {
      e.preventDefault();
      chart();
      return;
    }
    if (!$('chart').hidden) {
      if (k === 'Escape' || k === 'KeyP') chart();
      return;
    }
    if (k === 'Escape' || k === 'KeyP') {
      togglePause();
      return;
    }
    if (k === 'KeyU') {
      restart();
      return;
    }
    if (session.paused) {
      if (/^Digit[1-8]$/.test(k)) recover(+k.slice(-1) - 1);
      return;
    }
    if (k === 'KeyG') {
      run();
      challenge();
      return;
    }
    if (k === 'KeyR') {
      run();
      playFX('horn', 0.48, 1, 0, 0.37);
      playFX('horn', 0.108, 0.818, 0.011, 0.316, -0.09, 1600);
      if (session.time - tap < 0.52 && trafficState.canChallenge && !session.race) {
        challenge();
        tap = -2;
      } else tap = session.time;
      return;
    }
    if (k === 'KeyM') mute();
    if (k === 'KeyF') {
      run();
      musicToggle();
    }
    if (k === 'KeyC') switchCamera();
    if (k === 'KeyL') taxi.lightsOn = 1 - taxi.lightsOn;
    if (k === 'KeyH') {
      $('hud').hidden = session.hidden = !session.hidden;
    }
    if (k === 'KeyT') {
      run();
      duty();
    }
    if (k === 'KeyN') {
      run();
      nextDJ();
    }
    if (['KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyQ', 'KeyE', 'Space', 'ShiftLeft', 'Enter'].includes(k)) run();
    press(k);
  });
  addEventListener('keyup', (e) => {
    session.down[keys[e.code] || e.code] = 0;
  });
  addEventListener('blur', () => {
    session.down = {};
    camera.drag = null;
    if (session.running && !session.paused && !camera.shooting && !camera.albumOpen) togglePause();
  });
  for (let b of document.querySelectorAll('[data-key]')) {
    b.onpointerdown = (e) => {
      b.setPointerCapture(e.pointerId);
      run();
      press(b.dataset.key);
      b.classList.add('pressed');
    };
    b.onlostpointercapture =
      b.onpointercancel =
      b.onpointerup =
        () => {
          session.down[b.dataset.key] = 0;
          b.classList.remove('pressed');
        };
  }
  cv.onpointerdown = (e) => {
    if (art.preview) return;
    if (camera.shooting) {
      orbitStart(e);
      return;
    }
    cv.setPointerCapture(e.pointerId);
    camera.drag = [e.clientX, e.clientY, camera.view, camera.tilt];
    run();
  };
  cv.onpointermove = (e) => {
    if (camera.shooting) {
      orbit(e);
      return;
    }
    if (camera.drag) {
      camera.view = clamp(camera.drag[2] - ((e.clientX - camera.drag[0]) * 5) / innerWidth, -PI, PI);
      camera.tilt = clamp(camera.drag[3] + ((e.clientY - camera.drag[1]) * 1.8) / innerHeight, -0.22, 0.614);
    }
  };
  cv.onpointerup = cv.onpointercancel = cv.onlostpointercapture = () => (camera.drag = null);
  $('sprint').onclick = () => {
    togglePause();
    challenge();
  };
  $('mirrorCheck').onchange = () => (camera.mirrorOn = $('mirrorCheck').checked);
}
