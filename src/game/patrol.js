'use strict';

// A patrol follows the actual streets taken by the cab. The breadcrumb queue
// supplies steering targets only. Tyres, walls and civilian traffic move the car.
function createPatrol({ session, taxi, trafficState, trip, bonus, sunrise }, city) {
  const { abs, sin, cos, atan2, hypot, min, max, sqrt } = Math;
  const { clamp } = GameMath;
  const fleet = trafficState.yieldingCars;
  const trail = [];
  const pursuit = { car: null, warning: 0, distance: 0, escaping: 0, stopped: 0 };
  let cooldown = 0;
  let sightCheck = 0;
  let hidden = false;
  let lastRewind = 0;
  let retired = 0;

  function reset() {
    fleet.delete('patrol');
    pursuit.car = null;
    pursuit.warning = pursuit.escaping = pursuit.stopped = session.siren = 0;
    cooldown = sightCheck = retired = 0;
    hidden = false;
    trail.length = 0;
  }

  function record() {
    const last = trail.at(-1);
    if (last && hypot(taxi.x - last.x, taxi.z - last.z) < 3) return;
    trail.push({
      x: taxi.x, z: taxi.z, r: taxi.heading, h: taxi.elevation, bridge: taxi.viaduct,
      airborne: taxi.airHeight > 0, speed: max(0, taxi.speed),
    });
    if (trail.length > 84) trail.shift();
  }

  function dispatch() {
    for (let i = trail.length - 1; i >= 0; i--) {
      const p = trail[i];
      if (p.airborne || p.bridge !== null || p.speed < 12 || p.h > 0.05) continue;
      const gap = hypot(taxi.x - p.x, taxi.z - p.z);
      if (gap < 55 || gap > 90) continue;
      const car = {
        id: 6, x: p.x, z: p.z, r: p.r, h: 0, v: min(p.speed, 34),
        pace: 44, trait: 0.1, patrol: true,
      };
      VehiclePhysics.activateTraffic(car, taxi.surfaces);
      if (Roads.obstacles(car, 0, city.near).length) continue;
      let occupied = false;
      for (const other of fleet.values()) {
        if (hypot(other.x - p.x, other.z - p.z) < 9) {
          occupied = true;
          break;
        }
      }
      if (occupied) continue;
      const spec = { ...car.handling, maxKmh: 210, engineAcceleration: 11.6, drag: 0.00094 };
      car.handling = Object.assign(spec, Transmission.configure(spec));
      car.gear = spec.ratios.findIndex((gear) => gear.up > car.speed);
      car.driveLoad = 1;
      car.arrival = session.time;
      fleet.set('patrol', car);
      trail.splice(0, i);
      pursuit.car = car;
      pursuit.warning = 0;
      pursuit.distance = gap;
      session.hint(localize('Погоня  ·  Скройся за поворотом или остановись', 'Police  ·  Break line of sight or pull over'), 3);
      return;
    }
  }

  // Clip the line between the two cars against the solid blocks in the loaded
  // neighbourhood. Poles and low rails should never hide the taxi.
  function occluded(car) {
    if (abs(taxi.elevation - car.elevation) > 4) return true;
    if (taxi.viaduct !== null || car.viaduct !== null) return false;
    const dx = taxi.x - car.x;
    const dz = taxi.z - car.z;
    for (const tile of city.near) {
      for (const box of tile.fixtures) {
        if (min(box.hw, box.hl) < 1.4 || box.top < 1.6 || box.bottom > 1.6) continue;
        const x = box.x - car.x;
        const z = box.z - car.z;
        if (abs(x) > abs(dx) + box.hw + box.hl || abs(z) > abs(dz) + box.hw + box.hl) continue;
        const c = cos(box.r), s = sin(box.r);
        const across = c * dx - s * dz || 1e-8;
        const along = c * dz + s * dx || 1e-8;
        const u = (c * x - s * z) / across;
        const v = (s * x + c * z) / along;
        const w = box.hw / abs(across), l = box.hl / abs(along);
        if (max(0, u - w, v - l) < min(1, u + w, v + l)) return true;
      }
    }
    return false;
  }

  function finish(escaped) {
    pursuit.car.retiring = true;
    retired = 0;
    pursuit.car = null;
    pursuit.escaping = pursuit.stopped = session.siren = 0;
    cooldown = 45;
    sightCheck = 0;
    trail.length = 0;
    if (escaped) {
      taxi.nitro = 1;
      taxi.nitroCooldown = 0;
      session.hint(localize('Ушёл от погони  ·  Нитро 100%', 'Lost the patrol  ·  Nitro 100%'));
    } else {
      bonus.streak = bonus.flowTime = 0;
      session.hint(localize('Патруль отпустил  ·  Серия FLOW сброшена', 'Released with a warning  ·  FLOW reset'));
    }
  }

  function update(dt, firstRide) {
    if (!session.running || !session.trafficOn || !session.patrols || session.practice || session.race ||
        sunrise?.active || firstRide && !pursuit.car) {
      reset();
      return;
    }
    // A cassette rewinds only the cab. Do not send the officer up a now
    // obsolete trail through intersections that the driver has just undone.
    if (lastRewind !== session.tapeReady) {
      lastRewind = session.tapeReady;
      trail.length = 0;
      pursuit.warning = pursuit.escaping = pursuit.stopped = sightCheck = 0;
    }
    if (cooldown > 0) {
      cooldown -= dt;
      const car = fleet.get('patrol');
      if (car) {
        retired += dt;
        car.visibility = clamp(4 - retired);
        if (retired >= 4) fleet.delete('patrol');
      }
      return;
    }
    record();
    const car = pursuit.car;
    if (!car) {
      const speeding = taxi.speed * 3.6 > 115 && !trip.boarding && !trip.leaving;
      pursuit.warning = speeding ? min(3, pursuit.warning + dt) : 0;
      if (pursuit.warning >= 3 && taxi.viaduct === null) dispatch();
      return;
    }
    const distance = hypot(car.x - taxi.x, car.z - taxi.z);
    pursuit.distance = distance;
    car.visibility = clamp((session.time - car.arrival) * 2);
    session.siren = clamp(1 - distance / 125) * car.visibility;
    sightCheck -= dt;
    if (sightCheck <= 0) {
      hidden = occluded(car);
      sightCheck = 0.16;
    }
    const lost = distance > 95 || (distance > 26 && hidden);
    const pulledOver = !lost && distance < 20 && abs(taxi.speed) < 1.4 && !taxi.airHeight;
    pursuit.escaping = lost ? pursuit.escaping + dt : 0;
    pursuit.stopped = pulledOver ? pursuit.stopped + dt : 0;
    if (pursuit.escaping >= 3) finish(true);
    else if (pursuit.stopped >= 2.4) finish(false);
  }

  function controls(car, all, dt, rearClear) {
    if (car.retiring) return { steerAngle: 0, throttle: 0, brake: 0.48 };
    const speed = max(0, VehicleBody.forwardSpeed(car));
    let closest = Infinity;
    let start = 0;
    for (let i = 0; i < min(trail.length, 14); i++) {
      const p = trail[i];
      const distance = hypot(car.x - p.x, car.z - p.z);
      if (distance < closest && abs(p.h - car.elevation) < 4) {
        start = i;
        closest = distance;
      }
    }
    trail.splice(0, start);
    const lead = 5 + speed * 0.42;
    const aim = trail.find((p) => hypot(p.x - car.x, p.z - car.z) >= lead) || taxi;
    const bearing = atan2(aim.x - car.x, aim.z - car.z) - car.yaw;
    const error = atan2(sin(bearing), cos(bearing));
    const lock = clamp(0.61 - speed * 0.012, 0.15, 0.58);
    const steerAngle = clamp(error * 0.92 - car.yawRate * 0.12, -lock, lock);
    const distance = pursuit.distance;
    const targetSpeed = max(0, taxi.speed * cos(taxi.heading - car.yaw));
    const brakingRoom = max(0, distance - 8);
    let goal = min(car.pace, sqrt(targetSpeed ** 2 + 13 * brakingRoom), 7 + 11 / (abs(error) + 0.06));
    if (distance < 12) goal = min(goal, max(0, targetSpeed + distance - 11));
    for (const other of all) {
      if (other !== car) goal = min(goal, TrafficDriver.avoid(car, other));
    }
    if (TrafficDriver.reversing(car, dt, rearClear)) {
      return { steerAngle: -steerAngle, throttle: -0.5, brake: 0 };
    }
    return { steerAngle, throttle: clamp((goal - speed) * 0.5), brake: clamp((speed - goal) * 0.24) };
  }

  return Object.assign(pursuit, { update, controls, reset });
}
