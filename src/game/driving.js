'use strict';

// Browser event times and requestAnimationFrame use the same millisecond clock.
// Keep transitions until the matching physics step, including taps shorter than 40 ms.
const driveKeys = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space', 'ShiftLeft']);

function setControl(down, key, value, time) {
  if (!driveKeys.has(key)) {
    down[key] = value;
    return;
  }
  down.events ??= [];
  down.events.push({ key, value, time });
}

function sampleControls(down, until) {
  const queue = down.events;
  if (!queue?.length) return down;
  const pressed = {};
  while (queue.length && queue[0].time <= until + 1e-6) {
    const { key, value } = queue.shift();
    down[key] = value;
    if (value) pressed[key] = 1;
  }
  return { ...down, ...pressed };
}

function createDriving(
  { taxi, session, trip, bonus, weather, camera, trafficState },
  audio,
  rewards,
  cityTiles,
) {
  const { exp, max, min } = Math;
  const { lerp } = GameMath;
  const { playFX } = audio;
  const { arch, incline, localZ } = Roads;
  const { dent } = rewards;
  const { near } = cityTiles;
  const step = VehiclePhysics.stepSeconds;
  const pose = [
    'x',
    'z',
    'yaw',
    'heading',
    'pitchCar',
    'lean',
    'spring',
    'elevation',
    'deckSlope',
    'steer',
    'steerAngle',
  ];
  const previous = {};
  const wheelRotation = [];
  const view = Object.create(taxi);
  view.wheels = taxi.wheels.map((wheel) => Object.create(wheel));
  let hasPrevious = false;
  let shifted = false;
  let remainder = 0;

  function resetDrive() {
    remainder = 0;
    hasPrevious = false;
    shifted = false;
    taxi.curbLevel = 0;
    taxi.elevation = taxi.deckSlope = taxi.branch = 0;
    taxi.curbTimer = -10;
    taxi.viaduct = null;
  }
  function updateNitro(dt, requested, braking) {
    if (session.unlimited) {
      taxi.nitro = 1;
      taxi.nitroCooldown = 0;
    }
    const active = Boolean(
      requested && !braking && taxi.nitro > 0.001 && taxi.speed >= 0 && taxi.nitroCooldown <= 0,
    );
    if (active && taxi.boost < 0.025) {
      playFX('drive', 0.33, 1.66, 0, 0.71, 0, 4500);
      playFX('engine', 0.24, 1.08, 0.017, 0.36, 0, 800);
    }
    if (active && !session.unlimited) {
      taxi.nitro = max(0, taxi.nitro - dt * 0.204);
      if (taxi.nitro < 0.002) taxi.nitroCooldown = 1.35;
    } else {
      taxi.nitroCooldown = max(0, taxi.nitroCooldown - dt);
      taxi.nitro = min(1, taxi.nitro + dt * (0.046 + 0.148 * bonus.flowFX));
    }
    taxi.boost = lerp(taxi.boost, Number(active), 1 - exp(-dt * 7.8));
    return active;
  }

  function roadAt(x, z) {
    return Roads.sample(x, z, taxi.viaduct, session.practice);
  }

  function drive(dt, until, time) {
    const { KeyW, KeyS, KeyD, KeyA, Space, ShiftLeft } = sampleControls(session.down, until);
    if (taxi.viaduct !== null) {
      taxi.elevation = arch(localZ(taxi.z));
      taxi.deckSlope = incline(taxi.z);
    }
    const surface = { rain: weather.wetRoad, ice: weather.icyRoad, roadAt };
    if (trip.boarding > 0 || trip.leaving > 3.05 || (session.race && time < session.race.go)) {
      shifted = false;
      const rpm = taxi.engineRPM;
      VehiclePhysics.step(taxi, {}, surface, dt);
      VehiclePhysics.stop(taxi);
      taxi.engineRPM = lerp(rpm, KeyW ? 3600 : 910, 1 - exp(-dt * 6));
      taxi.throttle = KeyW ? 0.48 : 0;
      return;
    }
    surface.collide = collide;
    const handbrake = Boolean(Space);
    const nitro = updateNitro(dt, ShiftLeft, handbrake || KeyS);
    const gas = nitro || KeyW ? 1 : 0;
    const previousGear = taxi.gear;
    const next = VehiclePhysics.step(
      taxi,
      {
        throttle: gas,
        reverse: KeyS || 0,
        turn: (KeyD || 0) - (KeyA || 0),
        handbrake,
        nitro,
        gearChange: shifted && camera.mode !== 3,
      },
      surface,
      dt,
    );
    shifted = previousGear > 0 && taxi.gear > previousGear;
    if (shifted) playFX('door', 0.115, 1.72, 0, 0.127, 0, 970);
    const wasRaised = taxi.curbLevel > 0.48;
    Roads.place(taxi, next.x, next.z, session.practice);
    const isRaised = taxi.curbLevel > 0.48;
    if (wasRaised !== isRaised && time - taxi.curbTimer > 0.37) {
      taxi.curbTimer = time;
      playFX('door', 0.113, 0.69, 0, 0.19);
    }
  }
  function collide(car, body, ticks) {
    const travel = Math.hypot(...body.move) * ticks;
    const obstacles = Roads.obstacles(car, travel, near, session.practice);
    if (session.trafficOn && !session.practice) {
      for (const other of trafficState.yieldingCars.values()) {
        if (VehicleHull.nearby(car, other, travel)) obstacles.push(VehicleHull.traffic(other));
      }
    }
    return VehicleCollision.move(car, body, ticks, obstacles, roadAt, dent);
  }

  function update(dt, advanceTraffic, drivePlayer = true, frameTime = Infinity) {
    remainder += dt;
    const steps = Math.floor(remainder / step + 1e-9);
    remainder -= steps * step;
    for (let i = 0; i < steps; i++) {
      if (i === steps - 1) {
        for (const key of pose) previous[key] = taxi[key];
        for (const [j, wheel] of taxi.wheels.entries()) wheelRotation[j] = wheel.rotation;
        hasPrevious = true;
      }
      const age = remainder + (steps - 1 - i) * step;
      if (drivePlayer) drive(step, frameTime - age * 1000, session.time - age);
      advanceTraffic?.(step);
    }
    return max(0, remainder / step);
  }

  // Only the renderer and camera see the interpolated transform. Never feed an
  // intermediate pose back into contact geometry, traffic or game rules.
  function sampleView(cut) {
    if (cut) hasPrevious = false;
    const alpha = max(0, remainder / step);
    for (const key of pose) view[key] = hasPrevious ? lerp(previous[key], taxi[key], alpha) : taxi[key];
    for (const [i, wheel] of taxi.wheels.entries()) {
      view.wheels[i].rotation = hasPrevious ? lerp(wheelRotation[i], wheel.rotation, alpha) : wheel.rotation;
    }
    Suspension.trace(view, VehicleBody.axes(view), roadAt);
  }

  return { update, resetDrive, view, sampleView };
}
