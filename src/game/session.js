'use strict';

function createLifecycle(
  { taxi, camera, session, trip, weather, trafficState, career, sunrise, patrol, street },
  audio,
  fares,
  rewards,
  climate,
  particles,
  driving,
  menu,
) {
  const { span, warp, slope, driftPark } = Roads;
  const { resetJob } = fares;
  const { startAudio, words, regional } = audio;

  function spawn(index = 0) {
    if (session.practice) {
      taxi.z = session.practice.z - 64;
      taxi.x = taxi.yaw = 0;
    } else if (index === 2) {
      taxi.z = index * span - 46;
      taxi.x = warp(taxi.z) + 3.7;
      taxi.yaw = slope(taxi.z);
    } else {
      // Start on the straight outer lane with room to accelerate before the first turn.
      taxi.z = index * span - 5.35;
      taxi.x = warp(taxi.z) - 46;
      taxi.yaw = Math.PI / 2;
    }
    camera.camYaw = taxi.yaw;
    camera.cut = true;
    session.events.length = 0;
    session.hornAt = -10;
    taxi.dents.fill(0);
    patrol?.reset();
    street?.reset();
    VehiclePhysics.resetMotion(taxi);
    camera.view = camera.tilt = 0;
    taxi.nitro = 1;
    session.down = {};
    climate();
    resetJob();
  }

  spawn(career?.region ?? 0);
  function run() {
    if (session.paused) return;
    if (!session.running) {
      session.running = true;
      $('hud').classList.remove('intro');
      $('start').hidden = true;
      $('splash').hidden = true;
      $('marquee').hidden = true;
      document.activeElement?.blur();
      startAudio();
      if (trip.onDuty && !career.rides)
        session.hint(localize('Подбери пассажира у жёлтой метки', 'Pick up the passenger at the yellow marker'), 3.2);
      if (!trip.onDuty) words(localize('Свободная поездка', 'Free drive'), 2, false);
    } else audio.resume();
  }
  function togglePause(tab = 'shift') {
    session.paused = !session.paused;
    session.down = {};
    session.pad = null;
    camera.drag = null;
    $('menu').hidden = !session.paused;
    $('hud').hidden = session.paused || session.hidden;
    if (session.paused) {
      const practice = Boolean(session.practice);
      $('practice').textContent = practice
        ? localize('Вернуться в город', 'Return to the city')
        : localize('Дрифт-площадка', 'Drift park');
      $('practice').disabled = trip.riding || trip.boarding > 0 || trip.leaving > 0 || !!session.race;
      if ($('practice').disabled)
        $('practice').textContent = session.race
          ? localize('Дрифт-площадка · Заверши заезд', 'Drift park · Finish the race first')
          : localize('Дрифт-площадка · Высади пассажира', 'Drift park · Drop off your passenger');
      $('reset').textContent = practice
        ? localize('На старт площадки · U', 'Return to park start · U')
        : localize('В начало района · U', 'Return to district start · U');
      $('showAtlas').textContent = practice
        ? localize('Схема площадки · Tab', 'Drift park map · Tab')
        : localize('Карта города · Tab', 'City map · Tab');
      $('home').hidden = !session.running;
      $('homeNote').hidden = !trip.riding && !trip.boarding;
      $('sprint').disabled = practice || trip.riding || !!trip.boarding || !!trip.leaving || session.rewinding;
      $('sprint').textContent = session.race
        ? localize('Отменить заезд · G', 'Cancel race · G')
        : localize('Ночной заезд · G', 'Night race · G');
      $('trafficOn').disabled = practice || sunrise.active;
      $('patrols').disabled = practice || sunrise.active || !session.trafficOn;
      $('unlimited').disabled = $('reset').disabled = sunrise.active;
      $('pick').disabled = practice || !!session.race || trip.riding || !!trip.boarding || !!trip.leaving || session.rewinding || sunrise.active;
      $('pick').textContent = trip.onDuty
        ? localize('Завершить приём заказов', 'Go off duty')
        : localize('Принимать заказы', 'Go on duty');
      menu.open(sunrise.active ? 'againstTime' : typeof tab === 'string' ? tab : 'shift');
    } else menu.close();
    if (session.running) audio.setPaused(session.paused);
  }
  function resetCity(n, practice) {
    session.practice = practice ? driftPark(n) : null;
    driving.resetDrive();
    rewards.resetRewards();
    session.race = null;
    session.actionUntil = 0;
    spawn(n);
    trafficState.yieldingCars.clear();
    trafficState.canChallenge = false;
    trafficState.parkTime = 0;
    regional(true);
    particles.resetParticles();
  }
  function recover(n = weather.region, practice = false) {
    if (session.paused) togglePause();
    resetCity(n, practice);
    run();
    if (!trip.onDuty) trip.target = null;
    if (practice) session.hint(localize(
      '90 км/ч · Начни поворот, зажми пробел и отпусти при заносе',
      '90 km/h · Turn in, hold Space, then release as you slide',
    ), 5);
    else if (n === 2) session.hint(localize(
      'Мост Коулун   /   114 м прямо, по центральным полосам',
      'Kowloon Bridge   /   114 m ahead, stay in the centre lanes',
    ), 5);
  }
  function home() {
    session.running = session.hidden = false;
    trip.onDuty = true;
    camera.mode = 0;
    $('cam').title = localize('Сменить камеру · C', 'Change camera · C');
    togglePause();
    $('hud').classList.add('intro');
    $('start').hidden = $('splash').hidden = $('marquee').hidden = false;
    for (const id of ['dialogue', 'guidance', 'caption', 'prompt', 'award']) $(id).hidden = true;
    resetCity(career.region, false);
  }
  return { run, recover, togglePause, home };
}
