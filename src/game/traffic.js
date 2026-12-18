'use strict';

// Junctions share one clock with the overhead signals. Hold a green wave on
// the introductory movie-strip ride while the driver learns the controls.
function greenWave(i, j, firstRide) {
  return firstRide && Roads.world(i, j) === 0 && Roads.offset(j) === 0 && Roads.offset(i) <= 3;
}

function greenSignal(time, i, j, horizontal, firstRide) {
  if (greenWave(i, j, firstRide)) return !!horizontal;
  const phase = GameMath.mod(time + i * 3 + j * 5, 18);
  // Give the expressway three extra seconds while keeping both all-red gaps.
  const priority = Number(Roads.avenue(i) === 6) - Number(Roads.avenue(j) === 6);
  const change = 8.55 + 3 * priority;
  return horizontal ? phase >= change + 0.85 && phase <= 17.2 : phase <= change;
}

function createTraffic(
  { taxi, trafficState, session, trip, bonus, career, sunrise, patrol, art },
  audio,
  races,
  rewards,
  city = { near: [] },
) {
  const { PI, hypot, max, sin, cos, abs, min, floor, round, sqrt } = Math;
  const { warp, slope, delta, avenue, world, dimRoad, bridgeAxis, arch, localZ, fork, roadAngle, incline } =
    Roads;
  const { clamp, rng, smooth, lerp } = GameMath;
  const { dent, passBonus } = rewards;
  const { isNight, racerPosition, raceCars } = races;
  const { playFX } = audio;
  const fleet = trafficState.yieldingCars;
  const drawDistance = 166;
  let nextBeep = 0;
  let nextScan = 0;

  // Route coordinates for distant cars and target nodes for physical drivers.
  function locate(t, pos = t.pos) {
    const line = 128 * t.line;
    const offset = t.side * t.lane;
    if (t.dir) return { x: pos, z: line - offset, r: t.side * PI * 0.5, id: t.id, h: 0 };
    const x = line + warp(pos) + offset;
    const local = localZ(pos);
    const h = bridgeAxis(x, pos) === null ? 0 : arch(local);
    const angle = h ? roadAngle(pos, t.side) : slope(pos);
    return {
      x: x + (h ? t.side * fork(local) : 0),
      z: pos,
      id: t.id,
      h,
      r: angle + (t.side < 0 ? PI : 0),
      pitch: h ? incline(pos) * t.side : 0,
    };
  }
  function renderVehicle(a, alpha) {
    const prev = a.previous;
    const A = lerp(prev.x, a.x, alpha),
      B = lerp(prev.z, a.z, alpha);
    const dx = taxi.x - A,
      dz = taxi.z - B,
      d = hypot(dx, dz);
    if (d >= drawDistance) return;
    const r = lerp(prev.r, a.r, alpha),
      id = a.id;
    const visibility = smooth((drawDistance - d) / 36) * (a.visibility ?? 1);
    const h = lerp(prev.h, a.h + (a.spring || 0), alpha);
    const pitch = lerp(prev.pitch, a.pitch || 0, alpha);
    const lean = lerp(prev.lean, a.lean || 0, alpha);
    const height = h + 0.74;
    const ghost = a.phased ? 1 - smooth((d - 6) / 42) : 0;
    trafficState.cars.push([A, B, r, id, h, pitch, a.stopping, visibility, lean, a.handling?.originHeight, ghost]);
    trafficState.rumble = max(trafficState.rumble, clamp(1 - d / 14));
    let ax = sin(r),
      az = cos(r),
      front = dx * ax + dz * az > 0,
      s = id === 4 ? (front ? 1.17 : -1.17) : front ? 2.749 : -2.829;
    let clr = (front ? [1.06, 0.899, 0.537] : [a.stopping ? 1.91 : 0.954, 0.036, 0.012]).map(
      (c) => c * visibility,
    );
    trafficState.vehicleLights.push([[A + ax * s, height, B + az * s], clr]);
    if (a.patrol && !a.retiring) {
      const pulse = art.options.reducedMotion ? 0 : sin(session.time * 12);
      for (const side of [-1, 1]) {
        const x = A + az * side * 0.52 - ax * 0.26;
        const z = B - ax * side * 0.52 - az * 0.26;
        const lamp = (0.55 + side * pulse * 0.45) * visibility;
        const color = side < 0 ? [2.4 * lamp, 0.053 * lamp, 0.034 * lamp] : [0.086 * lamp, 0.56 * lamp, 2.8 * lamp];
        trafficState.flow.push([x, h + 1.88, z, ...color, 2.1, 1.14, 1]);
        trafficState.vehicleLights.push([[x, h + 1.88, z], color]);
      }
    }
    for (let m of [-1, 1])
      trafficState.flow.push([
        A + ax * s + az * m * (id === 4 ? 0.52 : 0.833),
        height,
        B + az * s - ax * m * (id === 4 ? 0.52 : 0.833),
        ...clr,
        front ? 1.88 : 1.13,
        front ? 1.47 : a.stopping ? 1.08 : 0.72,
        1,
      ]);
  }
  function updateInvitation(dt) {
    const vertical = abs(cos(taxi.yaw)) > 0.707;
    const axis = vertical ? taxi.x - warp(taxi.z) : taxi.z;
    const eligible =
      session.running &&
      !session.race &&
      !patrol?.car &&
      !trip.riding &&
      !trip.boarding &&
      !trip.leaving &&
      isNight() &&
      taxi.viaduct === null &&
      abs(taxi.speed) <= 1.4 &&
      abs(delta(axis)) <= 6.55 + avenue(round(axis / 128)) &&
      abs(sin(taxi.yaw * 2)) <= 0.39;
    trafficState.parkTime = eligible ? trafficState.parkTime + dt : 0;
    trafficState.canChallenge = trafficState.parkTime >= 0.5;
  }

  function onCourse(x, z) {
    return session.race && session.race.pts.some((p, j) => j % 5 === 0 && hypot(p.a - x, p.b - z) < 14);
  }

  function junctionAhead(t) {
    const axis = t.dir ? t.pos - warp(t.z) : t.pos;
    const index = round(axis / 128);
    const distance = -delta(axis) * t.side;
    const stopBar = 12 + avenue(index);
    return { index, distance, stopBar, gap: distance - stopBar };
  }

  function populateLane(all, dir, line, side, slot, wide) {
    const prefix = [dir, line, side, slot].join('_');
    const lane = wide === 6 ? 1.67 + slot * 3.34 : wide ? (slot ? 8.38 : 4.89) : 1.88;
    const mid = round((dir ? taxi.x : taxi.z) / 96);
    for (let q = mid - 3; q <= mid + 3; q++) {
      const key = prefix + '_' + q;
      if (fleet.has(key)) continue;
      const random = rng(line * 7153 + q * 65179 + dir * 1333 + side * 997 + slot * 92 + 5381);
      const pos = q * 96 + side * (wide === 6 ? slot * 24 + 8 + random() * 8 : 26 + random() * 34);
      const trait = random();
      const id = floor(random() * 4);
      if (random() < (wide ? 0.59 : 0.34)) continue;
      const pace = wide === 6 ? 20.1 - 2.3 * slot + trait * 4 : (dir ? 8 : 10) + trait * 5 + 2 * slot;
      const t = { dir, line, side, pos, lane, id, trait, pace, v: pace, wait: 0, beep: 0, prefix };
      Object.assign(t, locate(t));
      const distance = hypot(t.x - taxi.x, t.z - taxi.z);
      if (distance < drawDistance + 18 || distance > 256 || onCourse(t.x, t.z)) continue;
      const { distance: crossing, stopBar, gap } = junctionAhead(t);
      if (!t.h && crossing > -stopBar && gap < 2 + (pace * pace) / 16) continue;
      const i = round((t.x - warp(t.z)) / 128),
        j = round(t.z / 128);
      const district = world(i, j);
      if (((district === 4 || district === 5) && id % 2) || (wide !== 6 && dimRoad(i, j, dir) && id !== 1))
        continue;
      if (district === 2 && id % 2 === 0) t.id = 4;
      if (all.some((o) => (o.prefix === prefix && abs(o.pos - pos) < 76) || penetration(t, o))) continue;
      fleet.set(key, t);
      all.push(t);
    }
  }

  function populate(all) {
    // Even on the first frame or when traffic is re-enabled, cars enter from beyond the draw radius.
    for (const dir of [0, 1]) {
      const center = round((dir ? taxi.z : taxi.x - warp(taxi.z)) / 128);
      for (let line = center - 2; line <= center + 2; line++) {
        const wide = avenue(line);
        const lanes = wide === 6 ? 4 : wide ? 2 : 1;
        // Keep the inside passing lane of the expressway clear in both directions.
        const firstLane = wide === 6 ? 1 : 0;
        for (const side of [-1, 1])
          for (let slot = firstLane; slot < lanes; slot++) populateLane(all, dir, line, side, slot, wide);
      }
    }
  }

  function playerCrossing(t, x, z, distance) {
    if (t.phased || taxi.elevation + (taxi.airHeight || 0) > 1.6 || abs(taxi.speed) < 3) return false;
    const vx = sin(taxi.heading) * taxi.speed,
      vz = cos(taxi.heading) * taxi.speed;
    const across = t.dir ? vz : vx;
    if (abs(across) < abs(taxi.speed) * 0.55) return false;
    const arrival = (t.dir ? z - taxi.z : x - taxi.x) / across;
    // A car starting from a red light needs longer to clear the crossing than a rolling one.
    const horizon = max(3.4, 5.3 - 0.18 * t.v);
    if (arrival < -0.25 || arrival > horizon) return false;
    const along = t.dir ? taxi.x + vx * arrival - x : taxi.z + vz * arrival - z;
    if (abs(along) > 18 + avenue(t.dir ? round(x / 128) : round(z / 128))) return false;
    const clearTime = (distance + along * t.side + 7) / max(3, t.v);
    return arrival < clearTime + 0.85;
  }

  function junctionSpeed(t, all) {
    if (t.h > 0) return t.pace;
    const { distance, index, stopBar, gap } = junctionAhead(t);
    // Once committed, clear the intersection even if the signal changes.
    if (gap < 0 || gap > 45 || gap < (t.v * t.v) / 18) return t.pace;
    const z = t.dir ? t.z : index * 128;
    const x = (t.dir ? index : t.line) * 128 + warp(z) + (t.dir ? 0 : t.side * t.lane);
    const highway = avenue(t.line) === 6;
    const crossingHighway = avenue(index) === 6;
    const red = !greenSignal(
      trafficState.signalTime, t.dir ? index : t.line, t.dir ? t.line : index, t.dir, trafficState.firstRide,
    );
    const occupied = all.some((other) => {
      if (other.dir === t.dir) {
        const ahead = (other.pos - t.pos) * t.side;
        return other.prefix === t.prefix && other.v < 2 && ahead > 0 && ahead < distance + stopBar + 6;
      }
      if (other.line !== index || other.h > 1.6) return false;
      // Measure from the junction centre, so a car waiting at its own line cannot lock the crossing.
      const center = 128 * t.line + (other.dir ? warp(other.z) : 0);
      const approach = other.side * (center - other.pos);
      const clearance = 10 + avenue(t.line);
      if (approach < -clearance) return false;
      // Include vehicles already too close to brake. Give the expressway priority over side streets.
      if (crossingHighway && !highway && approach < other.v * 3.4 + clearance) return true;
      return approach < clearance + (other.v * other.v) / 18;
    });
    if (red || occupied || playerCrossing(t, x, z, distance) || onCourse(x, z)) {
      return min(t.pace, sqrt(2 * 5.2 * max(0, gap - 1)));
    }
    return t.pace;
  }

  function followingSpeed(gap, speed) {
    const space = max(0, gap - 7);
    return min(space / 1.15, sqrt(speed * speed + 10 * max(0, space - speed)));
  }

  function physical(t, goal, all, competitive, dt) {
    const roadAt = (x, z) => Roads.sample(x, z, t.viaduct);
    function collide(car, body, ticks) {
      const travel = hypot(...body.move) * ticks;
      const obstacles = Roads.obstacles(car, travel, city.near);
      function add(other) {
        if (other !== car && VehicleHull.nearby(car, other, travel))
          obstacles.push(VehicleHull.traffic(other));
      }
      if (session.running && !t.phased) add(taxi);
      for (const other of all) add(other);
      if (competitive) add(competitive);
      const pose = VehicleCollision.move(car, body, ticks, obstacles, roadAt, dent);
      const blocked = obstacles.length && abs(car.speed) > 1 && hypot(pose.x - car.x, pose.z - car.z) < 0.002;
      if (body.contacted || blocked) car.contactAge = 0;
      return pose;
    }
    function rearClear() {
      const test = Object.create(t);
      test.x -= 2.25 * sin(t.r);
      test.z -= 2.25 * cos(t.r);
      if (session.running && !t.phased && VehicleCollision.overlaps(test, taxi)) return false;
      if (competitive && VehicleCollision.overlaps(test, competitive)) return false;
      return !all.some((other) => other !== t && VehicleCollision.overlaps(test, other));
    }
    const input = t.patrol
      ? patrol.controls(t, all, dt, rearClear)
      : TrafficDriver.follow(t, goal, locate, dt, rearClear);
    const next = VehiclePhysics.step(t, input, { roadAt, collide }, dt);
    t.travelSpeed = hypot(next.x - t.x, next.z - t.z) / dt;
    Roads.place(t, next.x, next.z);
    t.r = t.yaw;
    t.h = t.elevation;
    t.pitch = t.pitchCar;
    t.v = max(0, VehicleBody.forwardSpeed(t));
    t.pos = t.dir ? t.x : t.z;
    t.stopping = input.brake > 0;
  }

  function advance(dt) {
    trafficState.signalTime = session.time;
    trafficState.firstRide = career?.episode === 0 && trip.onDuty && !session.race && !sunrise?.active;
    patrol?.update(dt, trafficState.firstRide);
    if (!session.trafficOn || session.practice) {
      fleet.clear();
      trafficState.canChallenge = false;
      trafficState.parkTime = 0;
      return;
    }
    for (const [k, t] of fleet) {
      if (!t.patrol && hypot(t.x - taxi.x, t.z - taxi.z) > 272) fleet.delete(k);
    }
    const all = [...fleet.values()];
    if (session.time >= nextScan || !fleet.size) {
      populate(all);
      nextScan = session.time + 0.24;
    }
    updateInvitation(dt);
    let competitive = null;
    if (session.race) {
      const [x, z, r, h, pitch] = racerPosition(session.race, session.race.meters);
      competitive = { x, z, r, h, pitch, v: session.race.velocity, id: 5 };
      if (session.running) VehicleCollision.touchTraffic(taxi, competitive, dent);
    }
    for (const t of all) {
      t.previous = {
        x: t.x,
        z: t.z,
        r: t.r,
        h: t.h + (t.spring || 0),
        pitch: t.pitch || 0,
        lean: t.lean || 0,
      };
      if (t.patrol) {
        physical(t, t.pace, all, competitive, dt);
        continue;
      }
      const ax = sin(t.r),
        az = cos(t.r);
      const dx = taxi.x - t.x,
        dz = taxi.z - t.z;
      const long = dx * ax + dz * az,
        lat = dx * az - dz * ax;
      const sameLevel = !t.phased && abs(taxi.elevation + (taxi.airHeight || 0) - t.h) < 1.6;
      let goal = junctionSpeed(t, all);
      if (sameLevel) goal = min(goal, TrafficDriver.avoid(t, taxi));
      if (competitive) goal = min(goal, TrafficDriver.avoid(t, competitive));
      for (const other of all) {
        if (other === t) continue;
        goal = min(goal, TrafficDriver.avoid(t, other));
        if (other.prefix !== t.prefix) continue;
        const gap = (other.pos - t.pos) * t.side;
        if (gap > 0) goal = min(goal, followingSpeed(gap, other.v));
      }
      const behindPlayer =
        sameLevel &&
        long > 0 &&
        long < 54 &&
        abs(lat) < 2.5 &&
        (abs(cos(taxi.heading - t.r)) > 0.6 || abs(taxi.speed) < 3);
      if (behindPlayer) {
        const speed = max(0, taxi.speed * cos(taxi.heading - t.r));
        goal = min(goal, followingSpeed(long, speed));
      }
      const urge = behindPlayer && long < 13 && goal < t.pace - 2;
      t.wait = urge ? (t.wait || 0) + dt : 0;
      if (
        t.trait > 0.61 &&
        session.time > nextBeep &&
        session.time > t.beep &&
        session.running &&
        urge &&
        (t.wait > 1.18 || (long < 8 && t.v > 5))
      ) {
        playFX('horn', 0.18 + 0.08 * t.trait, 0.79 + t.trait * 0.41, 0, 0.27, clamp(-lat / 7, -1, 1), 3200);
        nextBeep = session.time + 4.8;
        t.beep = session.time + 13;
      }

      // Switch once. A car that was hit keeps its pose and velocities even
      // when the player pulls away. Its link is a steering target only.
      if (!t.npc && hypot(dx, dz) < 48) VehiclePhysics.activateTraffic(t, taxi.surfaces);
      if (!t.npc) {
        t.stopping = goal < t.v - 1 || goal < 1;
        const speed = TrafficDriver.cruise(t.v, goal, dt);
        const pos = t.pos + t.side * speed * dt * (t.dir ? 1 : abs(az));
        const dest = locate(t, pos);
        if (all.some((o) => o !== t && penetration(dest, o))) {
          VehiclePhysics.activateTraffic(t, taxi.surfaces);
        } else if (onCourse(dest.x, dest.z)) {
          t.stopping = true;
          t.v = 0;
        } else {
          Object.assign(t, dest, { v: speed, pos });
        }
      }
      if (t.npc) physical(t, goal, all, competitive, dt);
      const ahead = (t.x - taxi.x) * sin(taxi.yaw) + (t.z - taxi.z) * cos(taxi.yaw);
      if (
        session.running &&
        sameLevel &&
        taxi.speed > t.v + 2 &&
        taxi.speed > 12 &&
        t.wasAhead > 0 &&
        ahead <= 0 &&
        abs(lat) > 2.18 &&
        abs(lat) < 4.85 &&
        cos(t.r - taxi.yaw) > 0.67 &&
        session.time - bonus.bump > 0.9 &&
        session.time - bonus.lastPass > 0.37 &&
        !t.passed
      ) {
        passBonus(Math.sign(lat));
        playFX(
          'drive',
          0.13 + 0.095 * clamp((taxi.speed - t.v) / 25),
          1.06 + taxi.speed * 0.009,
          0,
          0.42,
          clamp(-lat / 4, -1, 1),
          1850,
        );
        t.passed = true;
      }
      t.wasAhead = ahead;
    }
    if (competitive && session.race) session.race.velocity = competitive.v;
  }

  function render(alpha) {
    trafficState.cars = [];
    trafficState.flow = [];
    trafficState.vehicleLights = [];
    trafficState.rumble = 0;
    if (!session.trafficOn || session.practice) {
      fleet.clear();
      trafficState.canChallenge = false;
      trafficState.parkTime = 0;
      return;
    }
    for (const t of fleet.values()) if (t.previous) renderVehicle(t, session.rewinding ? 1 : alpha);
    raceCars();
  }
  return { advance, render };
}
