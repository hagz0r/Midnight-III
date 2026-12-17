'use strict';

function createFares({ trip, session, taxi }, audio) {
  const { playFX, words } = audio;
  const { rnd, clamp } = GameMath;
  const { warp, delta, avenue, span, districtNo, bridgeAxis, arch, localZ, snapRoad, fork } = Roads;
  const { cos, abs, sin, max, min, hypot, floor } = Math;
  const { names } = Districts;

  let hailed = false,
    waitTime = 0,
    distRide = 0,
    story = -1,
    quietTill = 0,
    waitingDist = 0,
    callAt = -99;
  let passTarget = null,
    passSign = 0,
    passUntil = 0,
    passRange = 0,
    lastCue = -1;

  const stops = [
    'Кинотеатр «Палас»',
    'Старая площадь',
    'Чайный дом',
    'Казино «Роял»',
    'Проходная',
    'Деревянные ворота',
    'Кинотеатр «Луна»',
    'Купол',
  ];
  function door() {
    playFX('door', 0.48, 1.07 + rnd() * 0.11, 0, 0.49, 0.42, 2750);
    playFX('metal', 0.094, 1.75, 0.037, 0.119, 0.39, 4700);
  }
  function restHail(t = 27 + rnd() * 18) {
    trip.target = null;
    hailed = false;
    quietTill = session.time + t;
    waitingDist = 0;
    waitTime = 0;
  }
  function resetJob() {
    hailed = trip.riding = false;
    trip.guest = -1;
    trip.boarding = trip.leaving = trip.doorOpen = waitTime = 0;
    trip.stopName = 'Пассажир';
    trip.subtitleTime = 0;
    trip.fare = distRide = 0;
    restHail(19 + rnd() * 11);
  }
  function newHail() {
    let dir = Math.sign(cos(taxi.yaw)) || 1;
    let a = Math.round((taxi.x - warp(taxi.z)) / 128) * 128,
      b = taxi.z + dir * 72;
    if (abs(delta(b)) < 17) b += dir * 27;
    if (abs(sin(taxi.yaw)) > 0.71) {
      dir = Math.sign(sin(taxi.yaw));
      b = Math.round(taxi.z / 128) * 128 - dir * (8.12 + avenue(Math.round(taxi.z / 128)));
      a = taxi.x - warp(b) + dir * 72;
      if (abs(delta(a)) < 17) a += dir * 28;
    } else a += dir * (8.12 + avenue(Math.round(a / 128)));
    trip.target = [a + warp(b), b];
    hailed = false;
    trip.stopName = 'Пассажир';
    waitTime = 0;
  }
  function destination() {
    let i = Math.round((taxi.x - warp(taxi.z)) / span),
      j = Math.round(taxi.z / span);
    let sx = taxi.x - warp(taxi.z);
    let q = [3, -2, 4, -4, 2, -3, 5, -5][trip.rides % 8];
    if (abs(i * span + q * 128 - sx) < 180) q = -q;
    let X = i * span + q * 128,
      Z = (j + 1) * span + 32;
    trip.target = [X + warp(Z) + 5.64 + avenue(Math.round(X / 128)), Z];
    story = districtNo(i, j + 1);
    trip.stopName = stops[story] + ' · ' + names[story];
    trip.fare = 3.5;
    distRide = 0;
    trip.riding = true;
    waitTime = 0;
    seatPassenger();
  }
  function jobs(dt) {
    if (trip.subtitleTime <= session.time) trip.subtitle = '';
    if (!trip.onDuty || session.race || session.practice) return;
    if (trip.leaving > 0) {
      trip.leaving = max(0, trip.leaving - dt);
      trip.doorOpen = clamp(min(4 - trip.leaving, trip.leaving - 3.03) * 4.5);
      if (trip.leaving <= 3.05 && trip.leaving + dt > 3.05) door();
      if (!trip.leaving) restHail();
      return;
    }
    if (trip.boarding > 0) {
      trip.boarding = max(0, trip.boarding - dt);
      trip.doorOpen = clamp(min(1.47 - trip.boarding, trip.boarding) * 4.15);
      if (trip.boarding === 0) {
        door();
        destination();
      }
      return;
    }
    if (!trip.riding && taxi.viaduct !== null) {
      if (trip.target) restHail(11);
      return;
    }
    if (!trip.target) {
      waitingDist += abs(taxi.speed) * dt;
      if (session.time >= quietTill && waitingDist > 85) {
        newHail();
        if (bridgeAxis(...trip.target) !== null && arch(localZ(trip.target[1])) > 0) restHail(8);
      }
      return;
    }
    let d = hypot(trip.target[0] - taxi.x, trip.target[1] - taxi.z);
    if (d < 24 && taxi.speed > 2) {
      let c = trip.target[0] - warp(trip.target[1]),
        v = abs(delta(c)) < abs(delta(trip.target[1]));
      passSign = Math.sign(v ? cos(taxi.yaw) : sin(taxi.yaw));
      passTarget = trip.target;
      passRange = min(94, max(trip.riding ? 56 : 44, (taxi.speed * taxi.speed) / 45 + taxi.speed * 0.54));
      passUntil = session.time + 6;
    }
    if (!trip.riding) {
      if (d < 30 && !hailed) {
        hailed = true;
        if (session.time - callAt > 110 && session.hails) {
          callAt = session.time;
          words('Такси!', 1.5);
        }
      }
      if (d > 125 || (hailed && d > 82 && !(trip.target === passTarget && session.time < passUntil))) {
        restHail();
        return;
      }
    } else {
      distRide += abs(taxi.speed) * dt;
      trip.fare = 3.5 + distRide * 0.015;
      playScene();
    }
    waitTime = canStop() && abs(taxi.speed) < 2.4 ? waitTime + dt : 0;
    if (waitTime > 0.23) {
      taxi.speed = 0;
      waitTime = 0;
      taxi.hold = 0.2;
      if (!trip.riding) {
        // A late stop brings the pickup to the same curb beside the stopped cab.
        if (d > 9) {
          let [u, w] = trip.target,
            c = u - warp(w);
          if (abs(delta(c)) < abs(delta(w))) {
            w = taxi.z;
            u = c + warp(w);
          } else u = taxi.x;
          trip.target = [u, w];
        }
        trip.boarding = 1.47;
        trip.subtitleTime = 0;
      } else {
        trip.leaving = 4;
        trip.exitPt = [taxi.x + cos(taxi.yaw) * 1.66, taxi.z - sin(taxi.yaw) * 1.66];
        trip.target = null;
        trip.earned += Math.round(trip.fare * 100) / 100;
        session.events.push({ type: 'fare', amount: trip.fare });
        trip.rides++;
        trip.riding = false;
        door();
        trip.subtitleTime = 0;
        trip.stopName = 'Поездка завершена';
      }
    }
  }
  function duty() {
    if (session.race || session.practice) return;
    if (trip.riding || trip.boarding || trip.leaving) {
      words('Сначала довези пассажира', 2, false);
      return;
    }
    trip.onDuty = !trip.onDuty;
    if (trip.onDuty) restHail(4);
    else trip.target = null;
    words(trip.onDuty ? 'На линии' : 'Свободная поездка', 1.6, false);
  }

  // In grid coordinates north-south streets are straight. Transform back only for drawing.
  function canStop() {
    if (!trip.target || taxi.viaduct !== null) return false;
    let d = trip.target[1],
      c = trip.target[0] - warp(d),
      a = taxi.x - warp(taxi.z),
      vertical = abs(delta(c)) < abs(delta(d));
    let along = vertical ? taxi.z - d : a - c,
      perp = vertical ? abs(a - snapRoad(c)) : abs(taxi.z - snapRoad(d));
    let facing = vertical ? cos(taxi.yaw) : sin(taxi.yaw);
    if (hypot(trip.target[0] - taxi.x, d - taxi.z) < 12) return true;
    if (perp > 11.7 + avenue(Math.round((vertical ? c : d) / 128))) return false;
    if (
      trip.target === passTarget &&
      session.time < passUntil &&
      along * passSign >= 0 &&
      abs(along) < passRange
    )
      return true;
    return (
      abs(along) < 13 || (abs(facing) > 0.5 && along * facing >= 0 && abs(along) < (trip.riding ? 56 : 44))
    );
  }
  function pathTo() {
    if (!trip.target || !trip.onDuty) return [];
    let a = taxi.x - warp(taxi.z),
      b = taxi.z,
      c = trip.target[0] - warp(trip.target[1]),
      d = trip.target[1];
    let u = snapRoad(c),
      v = snapRoad(d),
      i = snapRoad(a),
      j = snapRoad(b);
    let vert = abs(a - i) < 17 && abs(b - j) < 17 ? abs(cos(taxi.yaw)) > 0.707 : abs(a - i) < abs(b - j);
    let goalV = abs(c - u) < abs(d - v),
      end = goalV ? [u, d] : [c, v],
      out = [];
    if (canStop())
      return [
        [a, b],
        [c, d],
      ];
    let sign = Math.sign(vert ? cos(taxi.yaw) : sin(taxi.yaw)) || 1;
    if (taxi.viaduct !== null) {
      let t = localZ(b),
        exit = sign > 0 ? 768 : 0,
        origin = b - t;
      for (let n = t; sign * (exit - n) > 0; n += sign * 7)
        out.push([taxi.viaduct + (taxi.branch || Math.sign(a - taxi.viaduct) || 1) * fork(n), origin + n]);
      a = i = taxi.viaduct;
      b = j = origin + exit;
      vert = true;
    }
    let start = vert ? [i, b] : [a, j];
    out.push(start);
    if (vert === goalV && (vert ? i === u : j === v)) return out.concat([end, [c, d]]);
    let next = (n) => sign * 128 * Math.ceil((n * sign - 9) / 128);
    let A = vert ? i : next(a),
      B = vert ? next(b) : j;
    if (
      vert &&
      bridgeAxis(i + warp(b), b) !== null &&
      abs(a - i) < 7.53 &&
      localZ(B) > 68 &&
      localZ(B) < 700
    ) {
      let entrance = sign > 0 ? 68 : 700;
      if (sign * (entrance - localZ(b)) >= 0) {
        let lane = Math.sign(a - i) || 1;
        for (let t = entrance; sign * (t - (sign > 0 ? 700 : 68)) < 0; t += sign * 8)
          out.push([i + lane * fork(t), b - localZ(b) + t]);
        B = b - localZ(b) + (sign > 0 ? 768 : 0);
      }
    }
    out.push([A, B]);
    // Re-evaluate the remaining legs on each map frame. Never require skipped checkpoints.
    if (goalV) {
      if (B === v || A === u || ((d - B) * sign <= 0 && vert)) out.push([u, B]);
      else {
        let L = B;
        if (vert && abs(d - B) > 468 && abs(A - u) > 128)
          L += sign * 128 * max(1, floor((abs(d - B) - 340) / 128));
        if (L !== B) out.push([A, L]);
        out.push([u, L]);
      }
    } else out.push([A, v]);
    out.push(end, [c, d]);
    return out;
  }

  // A miniature animated insert sits over the live, reversed road.
  const stories = [
    { text: 'По песку я хожу без ритма. А твой мотор слышно за километр.', id: 'PAUL' },
    { text: 'Мёрф, я слышу. Ты только часы не выбрасывай.', id: 'COOPER' },
    { text: 'Не бери. Майкл до сих пор думает, что я ему верю.', id: 'VITO' },
    { text: 'Из двести тридцать седьмого не звонили? Я оставил там последнюю страницу.', id: 'JACK' },
    { text: 'Я заплатил за двоих. Мама не любит, когда её считают багажом.', id: 'NORMAN' },
    { text: 'Хэл, ты в прошлый раз тоже сказал, что это неисправность.', id: 'DAVE' },
    { text: 'Генри смеялся, ещё когда я только открывал рот. А ты даже не моргнул.', id: 'TOMMY' },
    { text: 'Запомни: Тихиро. Сэн пусть остаётся у Юбабы.', id: 'CHIHIRO' },
    {
      text: 'Если она попросит включить песню CHAM!, не включай. Там мой голос, и она это знает.',
      id: 'MIMA',
    },
    {
      text: 'Я назвала её Ханной. С любой стороны читается одинаково. Жаль, время так не читается.',
      id: 'LOUISE',
    },
    { text: 'Я поставил на Гарнетта. Камень, видимо, поставил на тебя.', id: 'HOWARD' },
    { text: 'Рик всегда говорил, что дублёра не видно. А ты, похоже, видишь нас обоих.', id: 'CLIFF' },
    { text: 'Элай говорил, что слышит Бога. Пусть теперь скажет, что стучит под полом.', id: 'DANIEL' },
    { text: 'Дженни рядом можно? Она на сиденье не полезет. Ну, если не позвать.', id: 'PADRAIC' },
    { text: 'Кен, я же сказал: в башню я не полезу.', id: 'RAY' },
    { text: 'Про Комнату забудь. Она исполняет то, чего ты хочешь, а не то, что ты скажешь.', id: 'STALKER' },
    { text: 'Я Голди после той ночи нигде не видел. Почему у тебя в салоне её духи?', id: 'MARV' },
    { text: 'В больнице было так же тихо. Худшее началось, когда мне ответили.', id: 'JIM' },
    { text: 'Курц знал моё имя до того, как я представился. Ты тоже?', id: 'WILLARD' },
    { text: 'Джерри считал, что мне рано в эфир. Слышишь? Они уже не согласны.', id: 'RUPERT' },
  ];
  function seatPassenger() {
    trip.guest = trip.rides % stories.length;
    trip.seatAt = session.time;
    lastCue = -1;
    trip.sayAt = [4, 4, 4.8, 3.4, 4.6, 4.5, 4.2, 4, 4.6, 5.2, 3.5, 4.7, 5, 4.75, 4.35, 4.2, 4, 5.5, 4.6, 5.8][
      trip.guest
    ];
  }
  function playScene() {
    if (trip.guest < 0 || !trip.riding) return;
    let t = session.time - trip.seatAt;
    let cues = {
      2: [[2.46, 'ring']],
      3: [[0.48, 'door']],
      4: [[1.73, 'door']],
      9: [
        [1, 'rubber'],
        [3.93, 'rubber'],
      ],
      14: [[3.4, 'bell']],
      15: [[3.1, 'metal']],
      17: [[3.36, 'breath']],
      19: [
        [0.81, 'clap'],
        [4.7, 'clap'],
      ],
    };
    for (let [at, k] of cues[trip.guest] || [])
      if (lastCue < at && t >= at)
        playFX(
          k,
          k === 'rubber' ? 0.08 : 0.3,
          k === 'bell' ? 0.79 : 1,
          0,
          k === 'clap' ? (at > 4 ? 0.17 : 3.37) : k === 'breath' ? 2.1 : k === 'bell' ? 2.2 : 0.59,
        );
    if (lastCue < trip.sayAt && t >= trip.sayAt) {
      let s = stories[trip.guest].text;
      words(s, max(6, s.length * 0.094), true);
    }
    lastCue = t;
  }
  return { duty, jobs, canStop, restHail, resetJob, pathTo, stories };
}
