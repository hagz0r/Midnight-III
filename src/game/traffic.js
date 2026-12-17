'use strict';

function createTraffic({ taxi, trafficState, session, trip, bonus }, audio, races, rewards) {
  const { PI, hypot, max, sin, cos, abs, min, floor, exp } = Math;
  const { warp, slope, delta, avenue, offset, world, dimRoad, bridgeAxis, arch, localZ } = Roads;
  const { clamp, rng, mod, lerp } = GameMath;
  const { dent, passBonus } = rewards;
  const { isNight, racerPosition, raceCars } = races;
  const { playFX } = audio;
  let nextBeep = 0;
  function locate(t, p = t.pos, l = t.lateral) {
    let line = 128 * t.line;
    const deck=!t.dir && Roads.crossing(t.line,p);
    if(deck){
      const next=Roads.crossing(t.line,p+.5),prev=Roads.crossing(t.line,p-.5);
      return {x:deck.x+t.side*lerp(l,1.82,deck.f),z:p,h:deck.h,
        r:Math.atan((next?.x??line+warp(p+.5))-(prev?.x??line+warp(p-.5)))+(t.side<0?PI:0),id:t.id};
    }
    return t.dir
      ? { x: p, z: line - t.side * l, r: t.side * PI * 0.5, id: t.id }
      : { x: line + warp(p) + t.side * l, z: p, h:0, r: slope(p) + (t.side < 0 ? PI : 0), id: t.id };
  }
  function renderVehicle(a) {
    let { x: A, z: B, r, id } = a,
      dx = taxi.x - A,
      dz = taxi.z - B,
      d = hypot(dx, dz);
    if (d > 154) return;
    const i=Math.round((A-warp(B))/128), deck=Roads.crossing(i,B);
    const onDeck=deck && abs(A-deck.x)<deck.half;
    trafficState.cars.push([A,B,r,id,onDeck?deck.h:(a.h||0),onDeck?Math.atan((Roads.crossing(i,B+.5)?.h||0)-(Roads.crossing(i,B-.5)?.h||0))*Math.sign(cos(r)):(a.pitch||0)]);
    trafficState.rumble = max(trafficState.rumble, clamp(1 - d / 14));
    let ax = sin(r),
      az = cos(r),
      front = dx * ax + dz * az > 0,
      s = id === 4 ? (front ? 1.17 : -1.17) : front ? 2.749 : -2.829;
    let clr = front ? [1.06, 0.899, 0.537] : [a.stopping ? 1.91 : 0.954, 0.036, 0.012];
    trafficState.vehicleLights.push([[A + ax * s, 0.76, B + az * s], clr]);
    for (let m of [-1, 1])
      trafficState.flow.push([
        A + ax * s + az * m * (id === 4 ? 0.52 : 0.833),
        0.736,
        B + az * s - ax * m * (id === 4 ? 0.52 : 0.833),
        ...clr,
        front ? 1.88 : 1.13,
        front ? 1.47 : a.stopping ? 1.08 : 0.72,
        1,
      ]);
  }
  function driverContact(t) {
    if (!session.running) return;
    let p = penetration({ x: taxi.x, z: taxi.z, r: taxi.yaw, h: taxi.elevation }, t);
    if (!p) return;
    const [depth, i, j] = p;
    const otherSpeed = (t.v || 0) * (i * sin(t.r) + j * cos(t.r));
    const closing = resolveContact(taxi, i, j, otherSpeed);
    taxi.x += i * depth;
    taxi.z += j * depth;
    if (closing > 1.3) dent(closing, i, j);
  }
  function prepareRival(dt, all) {
    if (
      session.race ||
      trip.riding ||
      trip.boarding ||
      trip.leaving ||
      !isNight() ||
      taxi.viaduct !== null ||
      abs(taxi.speed) > 1.4 ||
      !session.running
    ) {
      trafficState.parkTime = 0;
      trafficState.rival = null;
      return;
    }
    trafficState.parkTime += dt;
    let u = taxi.x - warp(taxi.z),
      vert = abs(cos(taxi.yaw)) > 0.707,
      off = delta(vert ? u : taxi.z);
    if (abs(off) > 6.55 + avenue(Math.round((vert ? u : taxi.z) / 128)) || abs(sin(taxi.yaw * 2)) > 0.39) {
      trafficState.rival = null;
      return;
    }
    if (
      trafficState.rival &&
      (hypot(trafficState.rival.x - taxi.x, trafficState.rival.z - taxi.z) > 8.2 ||
        abs(
          (trafficState.rival.x - taxi.x) * sin(taxi.yaw) + (trafficState.rival.z - taxi.z) * cos(taxi.yaw),
        ) > 2)
    )
      trafficState.rival = null;
    if (trafficState.parkTime < 0.5 || trafficState.rival) return;
    let lane = off >= 0 ? -2.96 : 2.96,
      shift = lane - off;
    let a = {
      x: taxi.x + (vert ? shift : 0),
      z: taxi.z + (vert ? 0 : shift),
      r: taxi.yaw,
      id: 5,
      v: 0,
      stopping: true,
    };
    if (!all.some((t) => penetration(t, a)) && !penetration({ x: taxi.x, z: taxi.z, r: taxi.yaw }, a))
      trafficState.rival = a;
  }
  function traffic(dt) {
    trafficState.cars = [];
    trafficState.flow = [];
    trafficState.vehicleLights = [];
    trafficState.rumble = 0;
    if (!session.trafficOn) {
      trafficState.yieldingCars.clear();
      trafficState.rival = null;
      return;
    }
    let ii = Math.round((taxi.x - warp(taxi.z)) / 128),
      jj = Math.round(taxi.z / 128);
    for (let [k, t] of trafficState.yieldingCars)
      if (hypot(t.x - taxi.x, t.z - taxi.z) > 184) trafficState.yieldingCars.delete(k);
    let all = [...trafficState.yieldingCars.values()];
    prepareRival(dt, all);
    let competitive = trafficState.rival;
    if (session.race) {
      let [a, b, r, h, p] = racerPosition(session.race, session.race.meters);
      competitive = { x: a, z: b, r, h, pitch: p, v: session.race.velocity, id: 5 };
    }
    let player = { x: taxi.x, z: taxi.z, r: taxi.yaw, h: taxi.elevation };
    if (competitive) {
      driverContact(competitive);
      player.x = taxi.x;
      player.z = taxi.z;
    }
    for (let dir of [0, 1])
      for (let side of [-1, 1]) {
        let line0 = dir ? jj : ii;
        for (let line = line0 - 1; line <= line0 + 1; line++) {
          if ((!dir && offset(jj) === 4) || (dir && offset(ii) === 4)) continue;
          let axis = dir ? taxi.x : taxi.z,
            wide = avenue(line);
          if(!dir && world(line,jj)===1) wide=0;
          for (let slot = 0; slot < (wide === 6 ? 4 : wide ? 2 : 1); slot++) {
            let prefix = [dir, line, side, slot].join('_'),
              lane = wide === 6 ? 1.67 + slot * 3.34 : wide ? (slot ? 8.38 : 4.89) : 1.88;
            let mid = Math.round(axis / 96);
            for (let q = mid - 2; q <= mid + 2; q++) {
              let key = prefix + '_' + q;
              if (trafficState.yieldingCars.has(key)) continue;
              let seed = (line * 7153 + q * 65179 + dir * 1333 + side * 997 + slot * 92) | 0,
                R = rng(seed + 5381);
              let pos = q * 96 + side * (26 + R() * 34),
                tempo = R(),
                id = floor(R() * 4);
              if (wide === 6) {
                pos = q * 96 + side * (slot * 24 + 8 + R() * 8);
                if (R() < 0.46) continue;
              } else if ((wide && R() < 0.47) || (!wide && R() < 0.14)) continue;
              let t = {
                dir,
                line,
                side,
                pos,
                lane,
                lateral: lane,
                id,
                trait: tempo,
                pace: (dir ? 7.7 : 9.8) + tempo * 6.6 + 2 * slot,
                v: 8,
                wait: 0,
                beep: 0,
                shift: 0,
                slot,
                prefix,
              };
              if (wide === 6) t.v = t.pace = 20.1 - 2.3 * slot + tempo * 4;
              Object.assign(t, locate(t));
              if (
                session.race &&
                session.race.pts.some((p, j) => j % 6 === 0 && hypot(p.a - t.x, p.b - t.z) < 15)
              )
                continue;
              let d = hypot(t.x - taxi.x, t.z - taxi.z);
              if (
                d > 167 ||
                d < 16 ||
                (d < 114 && trafficState.ready) ||
                (competitive && penetration(t, competitive))
              )
                continue;
              let I = Math.round((t.x - warp(t.z)) / 128),
                J = Math.round(t.z / 128),
                D = world(I, J);
              if (((D === 4 || D === 5) && id % 2) || (wide !== 6 && dimRoad(I, J, dir) && id !== 1))
                continue;
              if (D === 2 && id % 2 === 0) t.id = 4;
              if (all.some((o) => (o.prefix === prefix && abs(o.pos - pos) < 56) || penetration(t, o)))
                continue;
              if (!dir && bridgeAxis(t.x, t.z) !== null && arch(localZ(t.z)) > 0) continue;
              trafficState.yieldingCars.set(key, t);
              all.push(t);
            }
          }
        }
      }
    trafficState.ready = true;
    for (let t of all) {
      let ax = sin(t.r),
        az = cos(t.r),
        dx = taxi.x - t.x,
        dz = taxi.z - t.z,
        long = dx * ax + dz * az,
        lat = dx * az - dz * ax;
      let cross = t.dir ? t.pos - warp(t.z) : t.pos,
        d = delta(cross) * t.side,
        redLight = mod(session.time + floor(t.x / 128 + 0.5) * 3 + floor(t.z / 128 + 0.5) * 5, 18);
      let stop = t.dir ? redLight < 9.4 : redLight > 8.55,
        goal = t.pace,
        urge = 0;
      let waitLine = false;
      let stopBar = 12 + avenue(Math.round(cross / 128));
      if (avenue(t.line) !== 6 && d <= -stopBar && d > -(27 + stopBar)) {
        let junction = t.dir ? t.pos - d * t.side : 128 * t.line + warp(t.pos - d * t.side),
          jz = t.dir ? t.line * 128 : t.pos - d * t.side;
        waitLine =
          stop ||
          (session.race && hypot(taxi.x - t.x, taxi.z - t.z) < 75) ||
          all.some(
            (o) => o.dir !== t.dir && abs(o.x - junction) < stopBar - 0.1 && abs(o.z - jz) < stopBar - 0.1,
          );
        if (waitLine) goal = min(goal, max(0, (-d - stopBar - 1.5) * 1.28));
      }
      if (taxi.elevation < 1.6 && abs(lat) < 2.58 && abs(long) < 30) {
        if (
          t.trait < 0.25 &&
          avenue(t.line) !== 6 &&
          !session.race &&
          long < 10 &&
          long > -29 &&
          taxi.speed > t.v + 2 &&
          cos(taxi.yaw - t.r) > 0.8 &&
          !t.slot
        )
          t.shift = session.time + 3.1;
        if (long > 0 && long < 22 && abs(lat) < 2.38 && (abs(cos(t.r - taxi.yaw)) > 0.67 || long < 6.4)) {
          goal = min(goal, max(0, (long - 6.3) * 1.29 + max(0, taxi.speed * cos(taxi.yaw - t.r)) * 0.65));
          urge = long < 13 && goal < t.pace - 2 ? 1 : 0;
        }
      }
      t.wait = urge ? t.wait + dt : 0;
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
      for (let o of all)
        if (t !== o) {
          let a = o.x - t.x,
            b = o.z - t.z;
          if (abs(a) > 24 || abs(b) > 24) continue;
          let f = a * ax + b * az,
            l = abs(a * az - b * ax);
          if (f > 0 && l < 2.45 && o.dir === t.dir) goal = min(goal, max(0, (f - 6.1) * 1.32));
          if (l < 4.6 && abs(f) < 9) t.shift = 0;
        }
      if (session.race && t.dir !== +session.race.vert) t.shift = 0;
      t.stopping = goal < t.v - 1 || goal < 1;
      t.v = clamp(goal, max(0, t.v - dt * 10.5), t.v + dt * (2.7 + t.trait * 2));
      let p = t.pos + t.side * t.v * dt,
        l = lerp(t.lateral, t.shift > session.time ? t.lane + 3.35 : t.lane, 1 - exp(-dt * 1.66));
      if (waitLine && d + t.v * dt > -stopBar - 0.07) {
        p = t.pos;
        t.v = 0;
      }
      let dest = locate(t, p, l);
      if (!t.dir && bridgeAxis(dest.x, dest.z) !== null && arch(localZ(dest.z)) > 0) {
        t.remove = true;
        continue;
      }
      driverContact(t);
      player.x = taxi.x;
      player.z = taxi.z;
      let reserved =
        session.race &&
        session.race.pts.some((p, j) => j % 5 === 0 && abs(p.a - dest.x) < 10 && abs(p.b - dest.z) < 10);
      let blocked =
        reserved ||
        all.some((o) => o !== t && !o.remove && penetration(dest, o)) ||
        (competitive && penetration(dest, competitive));
      if (blocked || penetration(dest, player)) {
        t.v = 0;
        t.stopping = true;
        t.stuck = (t.stuck || 0) + dt;
        if (t.stuck > 1.8 && t.dir && abs(d) < 12) {
          let back = locate(t, t.pos - t.side * dt * 2.6);
          if (
            !all.some((o) => o !== t && penetration(back, o)) &&
            !penetration(back, player) &&
            !(competitive && penetration(back, competitive))
          ) {
            Object.assign(t, back);
            t.pos -= t.side * dt * 2.6;
          }
        }
      } else {
        Object.assign(t, dest);
        t.stuck = 0;
        t.pos = p;
        t.lateral = l;
      }
      driverContact(t);
      player.x = taxi.x;
      player.z = taxi.z;
      let ahead = (t.x - taxi.x) * sin(taxi.yaw) + (t.z - taxi.z) * cos(taxi.yaw);
      if (
        session.running &&
        taxi.elevation < 2 &&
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
      renderVehicle(t);
    }
    for (let [k, t] of trafficState.yieldingCars) if (t.remove) trafficState.yieldingCars.delete(k);
    if (trafficState.rival) renderVehicle(trafficState.rival);
    raceCars();
  }
  return { traffic };
}
