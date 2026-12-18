'use strict';

function createRaces({ weather, session, trip, taxi, trafficState, camera, sunrise, patrol }, audio, fares, rewards) {
  const { restHail } = fares;
  const { warp, delta, avenue, slope, bridgeAxis, localZ, span, arch, fork } = Roads;
  const { abs, cos, sin, hypot, PI, floor, max, min, sqrt } = Math;
  const { mod, lerp, clamp } = GameMath;
  const { playFX } = audio;
  let raceWins = 0;
  function isNight() {
    return [0, 2, 3, 6].includes(weather.region);
  }
  function challenge() {
    if (session.rewinding || taxi.airHeight > 0 || sunrise?.active) return;
    if (patrol?.car) {
      session.hint(localize('Сначала закончи погоню', 'End the pursuit first'));
      return;
    }
    if (session.practice) {
      session.hint(localize('Для заезда вернись в город через Esc', 'Press Esc and return to the city to race'));
      return;
    }
    if (!session.trafficOn) {
      session.hint(localize('Для заезда включи машины в настройках', 'Enable traffic in settings to race'));
      return;
    }
    if (session.race) {
      session.race = null;
      restHail(2);
      session.hint(localize('Заезд отменён', 'Race cancelled'));
      return;
    }
    if (trip.riding || trip.boarding || trip.leaving) {
      session.hint(localize('Сначала высади пассажира', 'Drop off your passenger first'));
      return;
    }
    if (!isNight()) {
      session.hint(localize(
        'Заезды проходят ночью  ·  Голливуд, Гонконг, Вегас, Япония',
        'Night races  ·  New Hollywood, Hong Kong, Las Vegas, Japan',
      ), 4);
      return;
    }
    if (taxi.viaduct !== null) {
      session.hint(localize('Съедь с моста для старта', 'Drive off the bridge to start'));
      return;
    }
    let u = taxi.x - warp(taxi.z),
      v = taxi.z,
      vert = abs(cos(taxi.yaw)) > 0.707;
    if (abs(delta(vert ? u : v)) > 6.58 + avenue(Math.round((vert ? u : v) / 128))) {
      session.hint(localize('Сначала выровняй машину вдоль улицы', 'Line up with the street first'));
      return;
    }
    let axis = 128 * Math.round((vert ? u : v) / 128),
      start = vert ? v : u,
      d = Math.sign(vert ? cos(taxi.yaw) : sin(taxi.yaw)),
      lateral = (vert ? u : v) - axis;
    let lane = lateral >= 0 ? -2.96 : 2.96;
    let end = start + d * (weather.region === 2 && vert ? 840 : 670);
    trafficState.canChallenge = false;
    trafficState.parkTime = 0;
    session.race = {
      axis,
      start,
      d,
      vert,
      lane,
      end,
      dist: abs(end - start),
      go: session.time + 3,
      meters: 0,
      velocity: 0,
      lead: 0,
      last: 4,
    };
    makeCourse(session.race);
    for (let [key, c] of trafficState.yieldingCars)
      if (session.race.pts.some((p, j) => j % 4 === 0 && hypot(c.x - p.a, c.z - p.b) < 11))
        trafficState.yieldingCars.delete(key);
    VehiclePhysics.resetMotion(taxi);
    camera.cut = true;
    rewards.cancelDrift();
    taxi.nitro = 1;
    taxi.nitroCooldown = 0;
    trip.target = null;
    trip.order = null;
    trip.subtitleTime = 0;
    taxi.yaw = camera.camYaw = taxi.heading = vert ? slope(taxi.z) + (d < 0 ? PI : 0) : PI * 0.5 * d;
    session.hint(localize('Ночной заезд', 'Night race') + '  /  ' + session.race.dist + localize(' м', ' m'), 1);
  }
  function makeCourse(r) {
    let { axis, start, vert, d } = r,
      side = (mod(weather.region + raceWins, 2) ? -1 : 1) * d;
    let bendStart = (d > 0 ? Math.ceil((start + 132) / 128) : floor((start - 132) / 128)) * 128;
    if (vert && bridgeAxis(taxi.x, taxi.z) !== null) {
      let u = localZ(start);
      if (u < 68 && u > -340 && d > 0) bendStart = start - u + 768;
      if (u > 700 && u < 1010 && d < 0) bendStart = start - u;
    }
    let n = mod(weather.region + raceWins, 3),
      cross = side * 128 * (n === 1 ? 1 : 2),
      back = n === 0 ? -side * 128 : side * 128,
      run = d * (n === 2 ? 128 : 256);
    let corners = [
      [start, 0],
      [bendStart, 0],
      [bendStart, cross],
      [bendStart + run, cross],
      [bendStart + run, cross + back],
      [bendStart + run + 230 * d, cross + back],
    ];
    let nodes = corners.map(([a, b]) => (vert ? [axis + b, a] : [a, axis + b])),
      pts = [],
      turns = [],
      total = 0;
    function add(u, v) {
      let a = u + warp(v),
        h = 0;
      if (bridgeAxis(a, v) !== null && abs(u - span * Math.round(u / span)) < 4) {
        h = arch(localZ(v));
        if (h > 0) a += Math.sign(r.lane) * fork(localZ(v));
      }
      let last = pts.at(-1);
      if (last) {
        let delta = hypot(a - last.a, v - last.b, h - last.h);
        if (delta < 0.001) return;
        total += delta;
      }
      pts.push({ a, b: v, h, m: total });
    }
    let prev = nodes[0];
    add(...prev);
    function to(A, B, r) {
      let t = r / hypot(A[0] - B[0], A[1] - B[1]);
      return A.map((v, i) => lerp(v, B[i], t));
    }
    for (let i = 1; i < nodes.length; i++) {
      let pt = nodes[i],
        last = i === nodes.length - 1,
        end = last ? pt : to(pt, nodes[i - 1], 13);
      let count = Math.ceil(hypot(prev[0] - end[0], prev[1] - end[1]) / 2);
      for (let j = 1; j <= count; j++)
        add(lerp(prev[0], end[0], j / count), lerp(prev[1], end[1], j / count));
      if (last) break;
      prev = to(pt, nodes[i + 1], 13);
      for (let j = 1; j <= 14; j++) {
        let t = j / 14;
        add(...pt.map((v, h) => lerp(lerp(end[h], v, t), lerp(v, prev[h], t), t)));
        if (j === 7) turns.push(total);
      }
    }
    for (let i = 0; i < pts.length; i++) {
      let p = pts[i],
        lo = pts[max(i - 1, 0)],
        hi = pts[min(pts.length - 1, i + 1)];
      p.r = Math.atan2(hi.a - lo.a, hi.b - lo.b);
      p.pitch = Math.atan2(hi.h - lo.h, hi.m - lo.m);
    }
    Object.assign(r, { pts, turns, dist: Math.round(total), left: Math.round(total), index: 0, progress: 0 });
  }
  function racerPosition(r, m) {
    let P = r.pts,
      lo = 0,
      hi = P.length - 1;
    while (hi - lo > 1) {
      let n = (lo + hi) >> 1;
      if (P[n].m < m) lo = n;
      else hi = n;
    }
    let A = P[lo],
      B = P[hi],
      t = clamp((m - A.m) / (B.m - A.m)),
      l = r.lane * r.d * (r.vert ? 1 : -1),
      angle = A.r + Math.atan2(sin(B.r - A.r), cos(B.r - A.r)) * t;
    return [
      lerp(A.a, B.a, t) + l * cos(angle),
      lerp(A.b, B.b, t) - l * sin(angle),
      angle,
      lerp(A.h, B.h, t),
      A.pitch,
    ];
  }
  function sprint(dt) {
    if (!session.race) return;
    let r = session.race,
      t = session.time - r.go;
    let count = max(0, Math.ceil(-t));
    if (count !== r.last) {
      r.last = count;
      playFX('horn', count ? 0.18 : 0.35, count ? 1.27 : 1.62, 0, count ? 0.102 : 0.29);
    }
    if (t < 0) {
      taxi.speed = 0;
      return;
    }
    let until = min(...r.turns.map((v) => v - r.meters).filter((v) => v > -9), 999);
    let aim = min(31 + min(6, raceWins * 1.4), sqrt(9 * 9 + 2 * 9.7 * max(0, until - 9)));
    let car = racerPosition(r, r.meters);
    for (let c of trafficState.yieldingCars.values()) {
      let dx = c.x - car[0],
        dz = c.z - car[1],
        gap = dx * sin(car[2]) + dz * cos(car[2]);
      if (car[3] < 1.4 && gap > 0 && gap < 19 && abs(dx * cos(car[2]) - dz * sin(car[2])) < 2.2)
        aim = min(aim, max(0, (gap - 5.9) * 1.9));
    }
    r.velocity = clamp(aim, max(0, r.velocity - 14 * dt), r.velocity + (7.6 - 0.004 * r.velocity ** 2) * dt);
    let next = r.meters + r.velocity * dt,
      [ax, az, ar, ah] = racerPosition(r, next);
    if ([...trafficState.yieldingCars.values()].some((c) => penetration({ x: ax, z: az, r: ar, h: ah }, c)))
      r.velocity = 0;
    else r.meters = next;
    let dist = Infinity,
      k = r.index;
    for (let j = max(0, r.index - 14); j < min(r.index + 16, r.pts.length); j++) {
      let p = r.pts[j],
        d = hypot(p.a - taxi.x, p.b - taxi.z);
      if (r.duel && taxi.branch && taxi.branch !== Math.sign(r.lane) && taxi.viaduct !== null) {
        let alt = hypot(p.a - 2 * Math.sign(r.lane) * fork(localZ(p.b)) - taxi.x, p.b - taxi.z);
        d = min(d, alt);
      }
      if (d < dist) {
        k = j;
        dist = d;
      }
    }
    r.index = k;
    r.progress = r.pts[k].m;
    r.lead = r.progress - r.meters;
    r.left = max(0, r.dist - r.progress);
    let missed = dist > 64,
      won = !missed && r.left <= 1.8 && dist < 13;
    if (won || r.meters >= r.dist || missed || t > 135) {
      if (won) {
        raceWins++;
        trip.earned += 100;
        session.events.push({ type: 'victory' });
        playFX('clap', 0.26, 1.09, 0, 1.58);
      }
      const result = won
        ? localize('Победа  +$100', 'You win  +$100')
        : localize('Соперник быстрее', 'Your rival wins');
      session.hint(
        missed
          ? localize('Маршрут потерян', 'Off course')
          : result + '  /  ' + t.toFixed(2) + localize(' с', ' s'),
        5,
      );
      session.race = null;
      restHail(3);
    }
  }
  function raceCars() {
    if (!session.race) return;
    let [a, b, r, h, p] = racerPosition(session.race, session.race.meters);
    if (hypot(taxi.x - a, taxi.z - b) < 142) {
      trafficState.cars.push([a, b, r, 5, h, p]);
      for (let q of [-1, 1])
        trafficState.flow.push([
          a - sin(r) * 2.82 + q * 0.91 * cos(r),
          h + 0.72,
          b - cos(r) * 2.82 - q * 0.91 * sin(r),
          1,
          0.057,
          0.014,
          1.61,
          0.62,
          1,
        ]);
    }
    let [A, B, R] = racerPosition({ ...session.race, lane: 0 }, session.race.dist);
    if (hypot(A - taxi.x, B - taxi.z) < 132)
      for (let s of [-1, 1])
        for (let i = 0; i < 10; i++)
          trafficState.flow.push([
            A + s * 6.79 * cos(R),
            0.27 + i * 0.44,
            B - s * 6.79 * sin(R),
            0.25,
            0.92,
            0.72,
            1.15,
            1.24,
            1,
          ]);
  }
  function raceLine(a, b) {
    const alternate = session.race.duel && taxi.branch && taxi.branch !== Math.sign(session.race.lane);
    if (!alternate || taxi.viaduct === null) return a;
    return a - 2 * Math.sign(session.race.lane) * fork(localZ(b));
  }
  return { sprint, challenge, racerPosition, isNight, raceCars, raceLine };
}
