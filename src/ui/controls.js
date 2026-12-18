'use strict';

function bindControls(
  { session, trafficState, taxi, camera, trip, weather, art, career, sunrise, patrol },
  cv,
  lifecycle,
  audio,
  fares,
  races,
  photoMode,
  chart,
  climate,
  stunts,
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
  for (const id of ['handling', 'grain', 'mirrorCheck', 'rumble']) {
    const input = $(id);
    const checked = input.type === 'checkbox';
    try {
      const saved = localStorage.getItem('midnight.' + id);
      if (saved !== null) {
        if (checked) input.checked = saved === 'true';
        else input.value = saved;
      }
    } catch {}
    input.addEventListener('change', () => {
      session.arcade = $('handling').value !== 'classic';
      camera.mirrorOn = $('mirrorCheck').checked;
      try {
        localStorage.setItem('midnight.' + id, checked ? input.checked : input.value);
      } catch {}
    });
  }
  session.arcade = $('handling').value !== 'classic';
  camera.mirrorOn = $('mirrorCheck').checked;
  $('hails').onchange = (event) => {
    session.hails = event.target.checked;
  };
  session.hails = $('hails').checked;
  for (let key of ['trafficOn', 'unlimited', 'patrols']) {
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
      if (key === 'trafficOn') $('patrols').disabled = !session.trafficOn;
      if (!session.patrols || !session.trafficOn) patrol.reset();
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
    session.hint(localize(
      'Мост Коулун    /    На развилке выбери левую или правую ветку',
      'Kowloon Bridge    /    Take either side at the fork',
    ), 6);
  };
  $('bridgeRace').onclick = () => {
    if (!session.trafficOn) {
      togglePause();
      session.hint(localize('Для заезда включи машины в настройках', 'Enable traffic in settings to race'), 4);
      return;
    }
    if (trip.riding || trip.boarding || trip.leaving) {
      togglePause();
      session.hint(localize('Сначала высади пассажира', 'Drop off your passenger first'));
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
      session.trafficOn
        ? localize('Обходная    /    Левая полоса для обгона', 'Expressway    /    Pass on the left')
        : localize('Обходная    /    Свободная дорога', 'Expressway    /    Open road'),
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
    if (sunrise.active)
      return session.hint(localize('Повторить попытку можно в меню · Esc', 'Esc · Restart from the menu'));
    recover(weather.region, !!session.practice);
  }
  $('reset').onclick = restart;
  $('sfx').oninput = $('music').oninput = () => {
    audioLevels();
    musicLevel();
  };
  $('pick').onclick = () => {
    togglePause();
    run();
    duty();
  };
  $('start').onclick = run;
  $('home').onclick = lifecycle.home;
  if (location.protocol === 'midnight:') {
    $('quitGame').hidden = false;
    $('quitGame').onclick = () => window.close();
  }
  $('openGarage').onclick = () => togglePause('garage');
  $('openSunrise').onclick = () => togglePause('againstTime');
  $('openOptions').onclick = () => togglePause('options');
  $('free').onclick = () => {
    trip.onDuty = false;
    run();
  };
  $('choiceA').onclick = () => fares.choose(0);
  $('choiceB').onclick = () => fares.choose(1);
  $('jumpCar').onclick = stunts.jumpRequest;
  $('rewind').onclick = stunts.rewind;
  $('replay').onclick = () => {
    career.replay();
    trip.onDuty = true;
    recover(0);
  };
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
  addEventListener('keydown', (e) => {
    if (art.preview) return;
    if (e.metaKey || e.altKey || e.ctrlKey) return;
    if ($('sunriseFinish').open) {
      if (e.code === 'Escape') {
        e.preventDefault();
        $('leaveRun').click();
      }
      return;
    }
    if ($('ending').open) {
      if (e.code === 'Escape') {
        e.preventDefault();
        $('ending').close();
      }
      return;
    }
    let k = keys[e.code] || e.code;
    if (session.paused && !$('menu').hidden) {
      if (e.repeat || e.target.matches?.('input, select, textarea') && k !== 'Escape') return;
      if (k === 'Escape' || k === 'KeyP') togglePause();
      else if (!$('travel').hidden && /^Digit[1-8]$/.test(k)) recover(+k.slice(-1) - 1);
      else if (k === 'Tab' && !e.shiftKey && !$('shift').hidden && e.target === document.body) {
        e.preventDefault();
        chart();
      }
      return;
    }
    if (!session.running && (e.code === 'Enter' || e.code === 'Space') && e.target.closest?.('button')) return;
    if (driveKeys.has(k) || k === 'Enter') e.preventDefault();
    if (e.repeat) return;
    if (camera.shooting || camera.albumOpen) {
      photoKey(k);
      return;
    }
    if (!$('chart').hidden) {
      if (k === 'Tab') e.preventDefault();
      if (k === 'Tab' || k === 'Escape' || k === 'KeyP') chart();
      return;
    }
    if (!session.running && ['ArrowDown', 'ArrowUp'].includes(e.code)) {
      const buttons = Array.from(document.querySelectorAll('#splash button:not([hidden])'));
      buttons.push($('language'));
      const index = buttons.indexOf(document.activeElement);
      const step = e.code === 'ArrowDown' ? 1 : -1;
      buttons[index < 0 ? 0 : (index + step + buttons.length) % buttons.length].focus();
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
      $('mirrorCheck').dispatchEvent(new Event('change'));
      return;
    }
    if (k === 'Tab' && session.running) {
      e.preventDefault();
      chart();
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
    if (session.paused) return;
    if (session.running && k === 'KeyX') return stunts.jumpRequest();
    if (session.running && k === 'KeyZ') return stunts.rewind();
    if (k === 'Digit1' || k === 'Digit2') return fares.choose(k === 'Digit1' ? 0 : 1);
    if (k === 'KeyG') {
      run();
      challenge();
      return;
    }
    if (k === 'KeyR') {
      run();
      session.hornAt = session.time;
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
    if (k === 'KeyH' && session.running) {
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
    if (driveKeys.has(k) || ['KeyQ', 'KeyE', 'Enter'].includes(k)) run();
    setControl(session.down, k, 1, e.timeStamp);
  });
  addEventListener('keyup', (e) => {
    setControl(session.down, keys[e.code] || e.code, 0, e.timeStamp);
  });
  addEventListener('blur', () => {
    session.down = {};
    session.pad = null;
    camera.drag = null;
    if (session.running && !session.paused && !camera.shooting && !camera.albumOpen) togglePause();
  });
  for (let b of document.querySelectorAll('[data-key]')) {
    b.onpointerdown = (e) => {
      b.setPointerCapture(e.pointerId);
      run();
      setControl(session.down, b.dataset.key, 1, e.timeStamp);
      b.classList.add('pressed');
    };
    b.onlostpointercapture =
      b.onpointercancel =
      b.onpointerup =
        (e) => {
          setControl(session.down, b.dataset.key, 0, e.timeStamp);
          b.classList.remove('pressed');
        };
  }
  cv.onpointerdown = (e) => {
    if (art.preview || !session.running) return;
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
    run();
    challenge();
  };
}
