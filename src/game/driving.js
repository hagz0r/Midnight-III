'use strict';

function createDriving({ taxi, session, trip, bonus, weather }, audio, rewards, cityTiles) {
  const { abs, exp, max, min, cos, sin } = Math;
  const { lerp, clamp, smooth } = GameMath;
  const { playFX } = audio;
  const { roadAngle, delta, warp, avenue, bridgeAxis, localZ, fork, arch, incline } = Roads;
  const { dent } = rewards;
  const { near } = cityTiles;
  const step = 1 / 120;
  let remainder = 0;

  function resetDrive() {
    remainder = 0;
    taxi.curbLevel = 0;
    taxi.elevation = taxi.deckSlope = taxi.branch = 0;
    taxi.lean = taxi.leanV = 0;
    taxi.pitchCar = taxi.pitchV = 0;
    taxi.spring = 0;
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

  function drive(dt) {
    const { KeyW, KeyS, KeyD, KeyA, Space, handbrakeTap, brakeTap } = session.down;
    session.down.handbrakeTap = session.down.brakeTap = false;
    if (trip.boarding > 0 || trip.leaving > 3.05 || (session.race && session.time < session.race.go)) {
      VehiclePhysics.stop(taxi);
      taxi.engineRPM = lerp(taxi.engineRPM, KeyW ? 3600 : 910, 1 - exp(-dt * 6));
      return KeyW ? 0.48 : 0;
    }
    const handbrake = Boolean(Space || handbrakeTap);
    const reverse = Boolean(KeyS || (KeyW && brakeTap));
    const nitro = updateNitro(dt, handbrake || reverse);
    const gas = nitro || KeyW ? 1 : 0;
    const v = abs(taxi.speed);
    const previousGear = taxi.gear;
    VehiclePhysics.step(
      taxi,
      {
        throttle: gas,
        reverse: Number(reverse),
        turn: (KeyD || 0) - (KeyA || 0),
        handbrake,
        nitro,
      },
      { rain: weather.wetRoad, ice: weather.icyRoad, grade: taxi.deckSlope, curb: taxi.curbLevel },
      dt,
    );
    if (taxi.gear > previousGear) playFX('door', 0.115, 1.72, 0, 0.127, 0, 970);
    moveCar(dt);
    updateSuspension(dt, v);
    return gas;
  }
  function hitBarrier(nx, nz) {
    const closing = resolveContact(taxi, nx, nz);
    if (closing > 2.5) dent(closing, nx, nz);
  }
  function moveOnGround(nx, nz) {
    for (const tile of near) {
      if (!session.practice && (abs(tile.Z - nz) > 79 || abs(tile.X + warp(nz) - nx) > 91)) continue;
      for (const ob of tile.fixtures) {
        const hit = penetration({ x: nx, z: nz, r: taxi.yaw }, ob);
        if (!hit) continue;
        const [push, i, j] = hit;
        nx += push * i;
        nz += push * j;
        hitBarrier(i, j);
      }
    }
    taxi.x = nx;
    taxi.z = nz;
  }
  function moveCar(dt) {
    let nx = taxi.x + sin(taxi.heading) * taxi.speed * dt,
      nz = taxi.z + cos(taxi.heading) * taxi.speed * dt;
    if (session.practice) return moveOnGround(nx, nz);
    let dx = delta(nx - warp(nz)),
      dz = delta(nz);
    let extX = avenue(Math.round((nx - warp(nz)) / 128)),
      extZ = avenue(Math.round(nz / 128));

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
      taxi.elevation = arch(t);
      taxi.deckSlope = incline(nz);
    } else {
      taxi.elevation = taxi.deckSlope = 0;
      let sidewalk = min(abs(dx) - extX, abs(dz) - extZ);
      let rise = smooth((sidewalk - 6.61) / 1.94);
      if (rise > 0.48 !== taxi.curbLevel > 0.48 && session.time - taxi.curbTimer > 0.37) {
        taxi.curbTimer = session.time;
        taxi.pitchV += rise > taxi.curbLevel ? 0.41 : -0.25;
        taxi.leanV += taxi.steer * 0.76;
        taxi.speed *= 0.978;
        playFX('door', 0.113, 0.69, 0, 0.19);
      }
      taxi.curbLevel = rise;
      taxi.elevation = (0.151 + 0.108 * weather.icyRoad) * rise;
      taxi.speed *= exp(-rise * 0.123 * dt);
      return moveOnGround(nx, nz);
    }
    taxi.x = nx;
    taxi.z = nz;
  }
  function updateSuspension(dt, v) {
    let rollTarget = clamp(taxi.yawRate * taxi.speed * 0.0037, -0.093, 0.093),
      dive = clamp(((abs(taxi.speed) - v) / dt) * 0.0035, -0.064, 0.061);
    taxi.leanV += ((rollTarget - taxi.lean) * 93 - taxi.leanV * 13) * dt;
    taxi.lean += taxi.leanV * dt;
    taxi.pitchV += ((dive - taxi.pitchCar) * 124 - taxi.pitchV * 15) * dt;
    taxi.pitchCar += taxi.pitchV * dt;
    taxi.spring =
      taxi.curbLevel * sin((taxi.x + taxi.z) * 5) * 0.013 +
      (sin(taxi.z * 1.73 + taxi.x * 0.63) * 0.006 + sin(taxi.z * 0.43 + taxi.x) * 0.009) * clamp(v / 19) +
      0.011 * sin(session.time * 30) * taxi.boost;
  }
  function update(dt) {
    remainder += dt;
    const steps = Math.floor(remainder / step);
    if (!steps) return;
    remainder -= steps * step;
    for (let i = 0; i < steps; i++) taxi.throttle = drive(step);
  }

  return { update, resetDrive };
}
