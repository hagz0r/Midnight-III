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
  const { span, warp, slope } = Roads;
  const { resetJob } = fares;
  const { startAudio, words, regional } = audio;
  const { names, hours } = Districts;

  function spawn(index = 0) {
    taxi.z = -46 + index * span;
    taxi.x = warp(taxi.z) + 5.22;
    taxi.yaw = slope(taxi.z);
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
      session.hint('R  Сигнал     /     B  Камера     /     Esc  Меню', 5);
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
      $('pick').disabled = trip.riding || trip.boarding > 0;
      $('pick').textContent = trip.onDuty ? 'Завершить приём заказов' : 'Принимать заказы';
      $('destination').textContent = names[weather.region] + '  /  ' + hours[weather.region];
    }
    audio.setPaused(session.paused);
  }
  function recover(n = weather.region) {
    driving.resetDrive();
    rewards.resetRewards();
    session.race = null;
    session.actionUntil = 0;
    trafficState.ready = false;
    spawn(n);
    trafficState.yieldingCars.clear();
    trafficState.rival = null;
    trafficState.parkTime = 0;
    regional(true);
    particles.resetParticles();
    if (session.paused) togglePause();
    run();
    if (!trip.onDuty) trip.target = null;
    if (n === 2) session.hint('Мост Коулун   /   114 м прямо, по центральным полосам', 5);
  }
  return { run, recover, togglePause };
}
