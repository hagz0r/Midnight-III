'use strict';

function createLifecycle(
  { taxi, camera, session, trip, weather, trafficState, bonus },
  audio,
  fares,
  rewards,
  climate,
  particles,
  driving,
) {
  const { span, warp, slope, driftPark } = Roads;
  const { resetJob } = fares;
  const { startAudio, words, regional } = audio;
  const { names, hours } = Districts;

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
    VehiclePhysics.resetMotion(taxi);
    camera.view = camera.tilt = 0;
    taxi.nitro = 1;
    session.down = {};
    climate();
    resetJob();
  }

  spawn();
  function run() {
    if (session.paused) return;
    if (!session.running) {
      session.running = true;
      $('hud').classList.remove('intro');
      $('start').hidden = true;
      $('splash').hidden = true;
      startAudio();
      session.hint('C  Камера     /     Esc  Меню и дрифт-площадка', 5);
      if (!trip.onDuty) words('Свободная поездка', 2, false);
    } else audio.resume();
  }
  function togglePause() {
    if (!session.running) run();
    session.paused = !session.paused;
    session.down = {};
    camera.drag = null;
    $('menu').hidden = !session.paused;
    $('hud').hidden = session.paused || session.hidden;
    if (session.paused) {
      $('result').textContent =
        trip.rides + ' поездок   ·   $' + trip.earned.toFixed(2) + '   ·   Дрифт ' + bonus.driftPoints;
      const practice = Boolean(session.practice);
      $('practice').textContent = practice ? 'Вернуться в город' : 'Дрифт-площадка';
      $('practice').disabled = trip.riding || trip.boarding > 0 || trip.leaving > 0 || !!session.race;
      if ($('practice').disabled)
        $('practice').textContent = session.race
          ? 'Дрифт-площадка · Заверши заезд'
          : 'Дрифт-площадка · Высади пассажира';
      $('reset').textContent = practice ? 'На старт площадки · U' : 'В начало района · U';
      $('showAtlas').textContent = practice ? 'Схема площадки · Tab' : 'Карта города · Tab';
      $('sprint').disabled = $('trafficOn').disabled = practice;
      $('pick').disabled = practice || trip.riding || trip.boarding > 0;
      $('pick').textContent = trip.onDuty ? 'Завершить приём заказов' : 'Принимать заказы';
      $('destination').textContent = names[weather.region] + '  /  ' + hours[weather.region];
    }
    audio.setPaused(session.paused);
  }
  function recover(n = weather.region, practice = false) {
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
    if (session.paused) togglePause();
    run();
    if (!trip.onDuty) trip.target = null;
    if (practice) session.hint('60–80 км/ч · Держи газ и поворот, коротко нажми пробел или S', 5);
    else if (n === 2) session.hint('Мост Коулун   /   114 м прямо, по центральным полосам', 5);
  }
  return { run, recover, togglePause };
}
