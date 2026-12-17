'use strict';

function createDriving({ taxi, session, trip, bonus, weather, camera }, audio, rewards, cityTiles) {
  const { abs, exp, max, min, cos, sin } = Math;
  const { lerp, smooth, unit } = GameMath;
  const { playFX } = audio;
  const { roadAngle, delta, warp, avenue, bridgeAxis, localZ, fork, arch, incline } = Roads;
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
  function updateNitro(dt, braking) {
    if (session.unlimited) {
      taxi.nitro = 1;
      taxi.nitroCooldown = 0;
    }
    const active = Boolean(
      session.down.ShiftLeft && !braking && taxi.nitro > 0.001 && taxi.speed >= 0 && taxi.nitroCooldown <= 0,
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

  function curbHeight(x, z) {
    const u = x - warp(z);
    const dx = abs(delta(u)) - avenue(Math.round(u / 128));
    const dz = abs(delta(z)) - avenue(Math.round(z / 128));
    return smooth((min(dx, dz) - 6.61) / 1.94);
  }

  const asphalt = { height: 0, normal: [0, 0, 1], curb: 0 };
  function roadAt(x, z) {
    if (session.practice) return asphalt;
    if (taxi.viaduct !== null) {
      const angle = incline(z);
      return { height: arch(localZ(z)), normal: [0, -sin(angle), cos(angle)], curb: 0 };
    }
    const curb = curbHeight(x, z);
    if (!curb) return asphalt;
    const height = 0.151 + 0.108 * weather.icyRoad;
    if (curb === 1) return { height, normal: asphalt.normal, curb };
    const dx = height * (curbHeight(x + 0.01, z) - curbHeight(x - 0.01, z));
    const dz = height * (curbHeight(x, z + 0.01) - curbHeight(x, z - 0.01));
    return { height: height * curb, normal: unit([-dx, -dz, 0.02]), curb };
  }

  function drive(dt) {
    const { KeyW, KeyS, KeyD, KeyA, Space, handbrakeTap } = session.down;
    session.down.handbrakeTap = false;
    if (taxi.viaduct !== null) {
      taxi.elevation = arch(localZ(taxi.z));
      taxi.deckSlope = incline(taxi.z);
    }
    const surface = { rain: weather.wetRoad, ice: weather.icyRoad, roadAt };
    if (trip.boarding > 0 || trip.leaving > 3.05 || (session.race && session.time < session.race.go)) {
      shifted = false;
      const rpm = taxi.engineRPM;
      VehiclePhysics.step(taxi, {}, surface, dt);
      VehiclePhysics.stop(taxi);
      taxi.engineRPM = lerp(rpm, KeyW ? 3600 : 910, 1 - exp(-dt * 6));
      taxi.throttle = KeyW ? 0.48 : 0;
      return;
    }
    const handbrake = Boolean(Space || handbrakeTap);
    const nitro = updateNitro(dt, handbrake || KeyS);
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
    moveCar(next.x, next.z);
  }
  function hitBarrier(nx, nz, contact) {
    const closing = resolveContact(taxi, nx, nz, contact);
    if (closing > 2.5) dent(closing, nx, nz);
  }
  function moveOnGround(nx, nz) {
    for (const tile of near) {
      if (!session.practice && (abs(tile.Z - nz) > 79 || abs(tile.X + warp(nz) - nx) > 91)) continue;
      for (const ob of tile.fixtures) {
        const hit = penetration({ x: nx, z: nz, r: taxi.yaw }, ob);
        if (!hit) continue;
        const [push, i, j, contact] = hit;
        nx += push * i;
        nz += push * j;
        hitBarrier(i, j, contact);
      }
    }
    taxi.x = nx;
    taxi.z = nz;
  }
  function moveCar(nx, nz) {
    if (session.practice) return moveOnGround(nx, nz);
    let base = bridgeAxis(nx, nz),
      t = localZ(nz),
      old = localZ(taxi.z);
    if (
      taxi.viaduct === null &&
      base !== null &&
      abs(nx - warp(nz) - base) < 7.53 &&
      ((old <= 68 && t > 68) || (old >= 700 && t < 700))
    )
      taxi.viaduct = base;
    if (taxi.viaduct !== null && (t <= 68 || t >= 700)) {
      taxi.viaduct = null;
      taxi.branch = 0;
    }
    if (taxi.viaduct !== null) {
      let lateral = nx - warp(nz) - taxi.viaduct,
        f = fork(t);
      if (!taxi.branch && f > 0) taxi.branch = lateral < 0 ? -1 : 1;
      if (!f) taxi.branch = 0;
      let off = taxi.branch * f;
      if (abs(lateral - off) > 6.18) {
        const side = Math.sign(lateral - off);
        nx = warp(nz) + taxi.viaduct + off + side * 6.18;
        const angle = roadAngle(nz, taxi.branch);
        hitBarrier(-side * cos(angle), side * sin(angle));
      }
      const height = arch(t);
      taxi.spring += taxi.elevation - height;
      taxi.elevation = height;
      taxi.deckSlope = incline(nz);
    } else {
      taxi.deckSlope = 0;
      const rise = curbHeight(nx, nz);
      if (rise > 0.48 !== taxi.curbLevel > 0.48 && session.time - taxi.curbTimer > 0.37) {
        taxi.curbTimer = session.time;
        playFX('door', 0.113, 0.69, 0, 0.19);
      }
      taxi.curbLevel = rise;
      const height = (0.151 + 0.108 * weather.icyRoad) * rise;
      // Changing the ground reference must not teleport the suspended body.
      taxi.spring += taxi.elevation - height;
      taxi.elevation = height;
      return moveOnGround(nx, nz);
    }
    taxi.x = nx;
    taxi.z = nz;
  }
  function update(dt) {
    remainder += dt;
    const steps = Math.floor(remainder / step + 1e-9);
    if (!steps) return;
    remainder -= steps * step;
    for (let i = 1; i < steps; i++) drive(step);
    for (const key of pose) previous[key] = taxi[key];
    hasPrevious = true;
    drive(step);
  }

  // Only the renderer and camera see the interpolated transform. Never feed an
  // intermediate pose back into contact geometry, traffic or game rules.
  function sampleView(cut) {
    if (cut) hasPrevious = false;
    const alpha = max(0, remainder / step);
    for (const key of pose) view[key] = hasPrevious ? lerp(previous[key], taxi[key], alpha) : taxi[key];
    Suspension.trace(view, VehicleBody.axes(view), roadAt);
  }

  return { update, resetDrive, view, sampleView };
}
