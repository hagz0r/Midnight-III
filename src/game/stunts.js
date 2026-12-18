'use strict';

function createStunts({ taxi, session, trip, trafficState, bonus, career, sunrise }, audio, fares, rewards) {
  const { abs, sin, cos, hypot, max, min } = Math;
  const { stepSeconds } = VehiclePhysics;
  const capacity = Math.round(5 / stepSeconds);
  const fields = [
    'x', 'z', 'yaw', 'heading', 'speed', 'yawRate', 'pitchCar', 'pitchV', 'lean', 'leanV',
    'spring', 'heaveV', 'elevation', 'viaduct', 'branch', 'deckSlope', 'curbLevel', 'steer',
    'steerAngle', 'gear', 'shiftDelay', 'engineRPM', 'revs', 'driveLoad', 'airHeight', 'sliding', 'brake', 'rearLock',
    'dents',
  ];
  const tape = Array.from({ length: capacity }, () => ({}));
  let head = 0;
  let frames = 0;
  let remaining = 0;
  let jump = null;
  let launch = false;
  let phase;
  let chain = 0;
  let phasing = false;
  const hasKit = (id) => !sunrise?.active && career?.kit === id;

  function clearTape() {
    frames = remaining = 0;
    session.rewinding = false;
    session.tapeSeconds = 0;
  }

  function reset() {
    clearTape();
    jump = null;
    launch = false;
    chain = 0;
    phasing = session.phantom = false;
    session.canBoostJump = false;
    taxi.airHeight = 0;
    session.jumpReady = session.tapeReady = 0;
  }

  function phantom(nitro) {
    if (!bonus.flowTime) chain = 0;
    session.phantom = !!(bonus.flowTime && nitro && session.trafficOn && !session.practice && !session.race);
    if (!session.phantom && !phasing) return;
    phasing = session.phantom;
    for (const other of trafficState.yieldingCars.values()) {
      // When the boost ends inside traffic, only the cars already touching the
      // cab stay intangible, and only until their collision hulls separate.
      other.phased = session.phantom || (other.phased && VehicleCollision.overlaps(taxi, other));
      if (!other.phased) continue;
      phasing = true;
      if (!session.phantom || other.crossed || taxi.speed < 8 || taxi.airHeight > 0) continue;
      if (hypot(taxi.x - other.x, taxi.z - other.z) > 2.25 || !VehicleCollision.overlaps(taxi, other)) continue;
      other.crossed = true;
      chain++;
      const amount = min(9, 1 + 2 * chain);
      session.events.push({ type: 'phasePass', chain, amount });
      const reward = sunrise?.active ? localize('+50 очков', '+50 pts') : '+$' + amount;
      session.hint(localize('Фантом ×', 'Phantom ×') + chain + '  ·  ' + reward, 1.35);
    }
  }

  function syncPhase() {
    // Money, mission choices, deadlines and the outside world run in one direction.
    // A cassette can only restore poses from the current leg of the trip.
    const current = session.race || (trip.boarding || trip.leaving ? 'door' : trip.riding);
    if (phase !== current) {
      phase = current;
      clearTape();
    }
  }

  function record() {
    if (session.race || trip.boarding || trip.leaving) return;
    const frame = tape[head];
    for (const key of fields) frame[key] = taxi[key];
    head = (head + 1) % capacity;
    frames = min(capacity, frames + 1);
    session.tapeSeconds = frames * stepSeconds;
  }

  function available(pose) {
    if (pose.airHeight > 0) return false;
    const test = Object.assign(Object.create(taxi), pose);
    for (const vehicle of trafficState.yieldingCars.values()) {
      if (VehicleCollision.overlaps(test, vehicle)) return false;
    }
    return true;
  }

  function rewind() {
    if (session.rewinding) return;
    syncPhase();
    if (trip.boarding || trip.leaving) return;
    if (session.race)
      return session.hint(localize('В заезде перемотка отключена', 'Rewind disabled during races'), 2);
    if (session.time < session.tapeReady)
      return session.hint(localize('Кассета ещё перематывается', 'Tape still rewinding'), 1.4);
    // Keep traffic frozen until the last frame. Choose a safe landing BEFORE
    // starting so a moving car can't occupy the restored pose during playback.
    let count = frames;
    while (count >= 15 && !available(tape[(head - count + capacity) % capacity])) count--;
    if (count < 15)
      return session.hint(localize('На плёнке пока нет свободного участка', 'No safe spot to rewind to yet'), 1.7);
    remaining = count;
    session.rewinding = true;
    session.phantom = false;
    session.tapeReady = session.time + (hasKit('tape') ? 8 : 16);
    session.actionUntil = 0;
    session.canBoostJump = false;
    launch = false;
    jump = null;
    rewards.cancelDrift();
    fares.rewind();
    audio.playFX('rubber', 0.21, 1.9, 0, 0.7);
    session.events.push({ type: 'rewind' });
  }

  function playback() {
    const stride = min(remaining, 4);
    remaining -= stride;
    head = (head - stride + capacity) % capacity;
    Object.assign(taxi, tape[head]);
    taxi.friction = null;
    taxi.boost = taxi.pedal = taxi.throttle = taxi.acceleration = taxi.lateralAcceleration = 0;
    session.tapeSeconds = remaining * stepSeconds;
    if (remaining > 0) return;
    for (const wheel of taxi.wheels) {
      wheel.state = wheel.beforeLift = 'rolling';
      wheel.count = 0;
      wheel.slip = 0;
    }
    taxi.tireSlip = taxi.wheelSpin = 0;
    if (!hasKit('tape')) taxi.speed *= 0.76;
    bonus.bump = -20;
    clearTape();
    session.hint(localize('Снова в эфире', 'Back on the air'), 1.2);
  }

  function jumpRequest() {
    if (session.rewinding || trip.boarding || trip.leaving) return;
    if (jump) {
      if (session.canBoostJump && hasKit('boost')) {
        jump.boosted = true;
        session.canBoostJump = false;
        taxi.heaveV = 8.3;
        if (!session.unlimited) taxi.nitro = max(0, taxi.nitro - 0.25);
        audio.playFX('drive', 0.35, 2, 0, 0.65);
        session.hint(localize('Вторая ступень', 'Second stage'), 0.9);
      }
      return;
    }
    if (session.race && session.time < session.race.go) return;
    if (session.time < session.jumpReady)
      return session.hint(localize('Подвеска набирает давление', 'Suspension charging'), 1.2);
    if (taxi.speed < 6)
      return session.hint(localize('Для прыжка разгонись до 22 км/ч', 'Reach 22 km/h to jump'), 2);
    launch = true;
  }

  function beforeStep() {
    syncPhase();
    if (session.rewinding) {
      playback();
      return true;
    }
    record();
    if (!launch) return false;
    launch = false;
    if (taxi.speed < 6 || !taxi.contacts || trip.boarding || trip.leaving) return false;
    jump = { x: taxi.x, z: taxi.z, cars: new Set(), age: 0, hitAt: bonus.bump };
    taxi.heaveV = 12.35 + sin(taxi.deckSlope) * cos(taxi.heading) * taxi.speed;
    taxi.airHeight = 0.01;
    session.jumpReady = session.time + 5;
    rewards.cancelDrift();
    audio.playFX('door', 0.32, 1.6, 0, 0.25);
    audio.playFX('drive', 0.21, 1.75, 0.06, 0.65);
    return false;
  }

  function afterStep() {
    if (!jump) return;
    jump.age += stepSeconds;
    taxi.airHeight = max(0.01, taxi.spring);
    session.canBoostJump = hasKit('boost') && !jump.boosted && jump.age >= 0.32 &&
      taxi.airHeight > 0.65 && taxi.nitro >= 0.25;
    if (taxi.airHeight > 1.7) {
      for (const [id, other] of trafficState.yieldingCars) {
        const height = taxi.elevation + taxi.spring - other.h;
        if (height > 1.7 && height < 5 && hypot(other.x - taxi.x, other.z - taxi.z) < 2.45)
          jump.cars.add(id);
      }
    }
    if (jump.age < 0.24 || (taxi.spring > 0.12 + taxi.curbLevel * 0.2 && !taxi.contacts)) return;
    if (taxi.heaveV > 1 && jump.age < 0.6) return;
    taxi.airHeight = 0;
    session.canBoostJump = false;
    const distance = Math.round(hypot(taxi.x - jump.x, taxi.z - jump.z));
    const cars = jump.cars.size;
    const clean = jump.hitAt === bonus.bump && abs(taxi.lean) < 0.31 && abs(taxi.yaw - taxi.heading) < 0.55;
    session.events.push({ type: 'landing', clean, cars, distance });
    if (clean) {
      const gain = min(0.65, 0.12 + distance * 0.002 + cars * 0.2);
      taxi.nitro = min(1, taxi.nitro + gain);
      if (!bonus.flowTime) bonus.streak = min(1, bonus.streak + gain);
      const label = cars
        ? localize('Над потоком ×', 'Cars cleared ×') + cars
        : localize('Мягкая посадка', 'Soft landing');
      const reward = localize(' м  ·  Нитро +', ' m  ·  Nitro +') + Math.round(gain * 100) + '%';
      session.hint(label + '  ·  ' + distance + reward, 2);
    } else {
      session.hint(localize(`Жёсткая посадка  ·  ${distance} м`, `Hard landing  ·  ${distance} m`), 1.6);
    }
    audio.playFX('door', 0.37, 0.73, 0, 0.38);
    jump = null;
  }

  function repair() {
    taxi.dents = [0, 0, 0, 0];
    for (const frame of tape) frame.dents = taxi.dents;
  }

  reset();
  return { beforeStep, afterStep, phantom, rewind, jumpRequest, repair, reset };
}
