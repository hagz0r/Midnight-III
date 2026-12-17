'use strict';

function createDriving({ taxi, session, trip, bonus, weather }, audio, rewards, cityTiles) {
  const { abs, exp, max, min, cos, PI, sin } = Math;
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
  function updateNitro(dt) {
    if (session.unlimited) {
      taxi.nitro = 1;
      taxi.nitroCooldown = 0;
    }
    const { ShiftLeft, KeyS, Space } = session.down;
    const active = Boolean(
      ShiftLeft && !KeyS && !Space && taxi.nitro > 0.001 && taxi.speed >= 0 && taxi.nitroCooldown <= 0,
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
    const { KeyW, KeyS, KeyD, KeyA, Space } = session.down;
    if (trip.boarding > 0 || trip.leaving > 3.05 || (session.race && session.time < session.race.go)) {
      VehiclePhysics.stop(taxi);
      taxi.engineRPM = lerp(taxi.engineRPM, KeyW ? 3600 : 910, 1 - exp(-dt * 6));
      return KeyW ? 0.48 : 0;
    }
    const nitro = updateNitro(dt);
    const gas = nitro || KeyW ? 1 : 0;
    const v = abs(taxi.speed);
    const previousGear = taxi.gear;
    VehiclePhysics.step(
      taxi,
      {
        throttle: gas,
        reverse: KeyS || 0,
        turn: (KeyD || 0) - (KeyA || 0),
        handbrake: Boolean(Space),
        nitro,
      },
      { rain: weather.wetRoad, ice: weather.icyRoad, grade: taxi.deckSlope, curb: taxi.curbLevel },
      dt,
    );
    if (taxi.gear > previousGear) playFX('door', 0.115, 1.72, 0, 0.127, 0, 970);
    followRoad(dt);
    moveCar(dt, v);
    updateSuspension(dt, v);
    return gas;
  }
  function followRoad(dt) {
    const v = abs(taxi.speed);
    if (
      abs(taxi.steer) > 0.06 ||
      session.down.Space ||
      v < 1 ||
      taxi.sliding > 0.1 ||
      abs(taxi.yawRate) > 0.18
    )
      return;

    let vert = abs(cos(taxi.yaw)) > 0.707;
    let laneYaw = vert ? roadAngle(taxi.z, taxi.branch) : PI * 0.5;
    let err = taxi.yaw - laneYaw;
    err -= Math.round(err / PI) * PI;

    if (abs(err) > 0.15 || session.down.KeyA || session.down.KeyD) return;
    const curve = vert ? roadAngle(taxi.z + cos(taxi.yaw) * taxi.speed * dt, taxi.branch) - laneYaw : 0;
    const assist = taxi.viaduct !== null ? 1 : lerp(0.96, 0.65, clamp((v - 11) / 26));
    const alignment = taxi.viaduct !== null ? 3.6 : 1.65 * (1 - smooth(abs(err) / 0.15));
    const correction = curve * assist - err * (1 - exp(-dt * alignment));
    taxi.yaw += correction;
    taxi.heading += correction;
  }
  function moveCar(dt, v) {
    let nx = taxi.x + sin(taxi.heading) * taxi.speed * dt,
      nz = taxi.z + cos(taxi.heading) * taxi.speed * dt;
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
        let side = Math.sign(lateral - off);
        nx = warp(nz) + taxi.viaduct + off + side * 6.18;
        let aim = roadAngle(nz, taxi.branch);
        aim += Math.round((taxi.yaw - aim) / PI) * PI;
        if (abs(taxi.yaw - aim) > 0.29) {
          const normal = side * Math.sign(cos(aim) || 1);
          dent(abs(taxi.speed * sin(taxi.heading - aim)), -normal * cos(aim), normal * sin(aim));
          taxi.speed *= exp(-dt * 2.6);
        }
        taxi.heading = aim;
        taxi.yaw = lerp(taxi.yaw, aim, 1 - exp(-dt * 12));
        taxi.yawRate *= 0.64;
      }
      taxi.elevation = arch(t);
      taxi.deckSlope = incline(nz);
    } else {
      taxi.elevation = taxi.deckSlope = 0;
      const deck=Roads.crossing(Math.round((nx-warp(nz))/128),nz);
      let sidewalk = deck && abs(nx-deck.x)<deck.half ? 0 : min(abs(dx) - extX, abs(dz) - extZ);
      let rise = smooth((sidewalk - 6.61) / 1.94);
      if (rise > 0.48 !== taxi.curbLevel > 0.48 && session.time - taxi.curbTimer > 0.37) {
        taxi.curbTimer = session.time;
        taxi.pitchV += rise > taxi.curbLevel ? 0.41 : -0.25;
        taxi.leanV += taxi.steer * 0.76;
        taxi.speed *= 0.932;
        playFX('door', 0.113, 0.69, 0, 0.19);
      }
      taxi.curbLevel = rise;
      taxi.elevation = (0.151 + 0.108 * weather.icyRoad) * rise;
      taxi.speed *= exp(-rise * 0.123 * dt);
      for (let tile of near) {
        if (abs(tile.Z - nz) > 108 || abs(tile.X + warp(nz) - nx) > 91) continue;
        for (let ob of tile.fixtures) {
          let hit = penetration({ x: nx, z: nz, r: taxi.yaw }, ob);
          if (!hit) continue;
          const [push, i, j] = hit;
          nx += push * i;
          nz += push * j;
          const closing = resolveContact(taxi, i, j);
          if (closing > 2.5) dent(closing, i, j);
        }
      }
    }
    if (taxi.viaduct===null) {
      const i=Math.round((nx-warp(nz))/128), bridge=Roads.crossing(i,nz);
      if(bridge && abs(nx-bridge.x)<bridge.half){
        taxi.elevation=bridge.h;
        taxi.deckSlope=Math.atan((Roads.crossing(i,nz+.5)?.h||0)-(Roads.crossing(i,nz-.5)?.h||0));
      }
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
