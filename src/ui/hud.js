'use strict';

function createDashboard(
  { session, taxi, trafficState, bonus, camera, trip, weather },
  fares,
  races,
  mirrorImage,
) {
  const { localZ, warp, avenue, span, routePoint } = Roads;
  const { abs, hypot, min, max } = Math;
  const { clamp, TAU, lerp } = GameMath;
  const { pathTo, canStop } = fares;
  const { names, hours } = Districts;
  const { isNight, racerPosition, raceLine } = races;
  function instruments() {
    let a = session.race,
      local = localZ(taxi.z);
    let note = a
      ? a.go > session.time
        ? 'СТАРТ   ' + Math.ceil(a.go - session.time)
        : session.time - a.go < 0.8
          ? 'ГАЗ'
          : Math.round(a.left || 0) + ' м  /  ' + (a.lead >= 0 ? '+' : '−') + Math.round(abs(a.lead)) + ' м'
      : session.time < session.actionUntil
        ? session.actionText
        : taxi.viaduct !== null && local > 124 && local < 204
          ? '↖   ВЫБЕРИ ВЕТКУ   ↗'
          : '';
    let invite = trafficState.canChallenge && !note;
    if (a?.duel && local > 98 && local < 204) note = 'Выбери любую ветку  ·  Встретимся у съезда';
    if (invite) note = 'R  R   ·   Вызвать соперника';
    $('prompt').style.top = invite ? 'auto' : '16vh';
    $('prompt').style.bottom = invite ? '16vh' : 'auto';
    $('prompt').hidden = !note;
    $('prompt').textContent = note;
    $('heat').style.transform = 'scaleX(' + clamp(bonus.streak) + ')';
    $('heat').style.background = bonus.flowTime ? '#9dfff1' : '#ff7245';
    $('flowLabel').textContent =
      bonus.driftText ||
      (session.time < bonus.noteEnd
        ? bonus.noteBonus
        : bonus.flowTime
          ? 'FLOW  ' + Math.ceil(bonus.flowTime)
          : 'FLOW');
    $('boxMirror').hidden = !camera.mirrorOn || !session.running;
    mirrorImage();
  }
  const map = $('map').getContext('2d');
  function dashboard() {
    if (!session.running) return;
    instruments();
    let g = map,
      route = pathTo(),
      d = trip.target ? hypot(trip.target[0] - taxi.x, trip.target[1] - taxi.z) : 0;
    let crumbs = route.map(([a, b]) => [a + warp(b), b]);
    let meters = crumbs.reduce(
      (s, v, i) => s + (i ? hypot(v[0] - crumbs[i - 1][0], v[1] - crumbs[i - 1][1]) : 0),
      0,
    );
    let dist = meters > 1000 ? (meters * 0.001).toFixed(1) + ' км' : Math.round(meters) + ' м';
    if (d < 39) dist = Math.round(d) + ' м';
    $('speed').textContent = Math.round(abs(taxi.speed) * 3.6);
    $('gear').textContent = abs(taxi.speed) < 0.25 ? 'N' : taxi.speed < 0 ? 'R' : taxi.gear;
    $('charge').style.transform = 'scaleX(' + taxi.nitro + ')';
    $('district').textContent = names[weather.region];
    $('time').textContent = hours[weather.region] + '  /  $' + trip.earned.toFixed(2);
    if (session.practice) {
      const slip = Math.round(abs(taxi.yaw - taxi.heading) * 180 / Math.PI);
      $('state').textContent = 'ДРИФТ';
      $('state').style.opacity = 1;
      $('notice').textContent = slip + '°  ·  Банк ' + bonus.driftPoints;
      $('address').textContent = 'U  ·  На старт';
      $('caption').hidden = true;
      return drawPracticeMap(g, session.practice, taxi, true);
    }
    $('state').textContent =
      trip.riding && trip.guest === 5 && session.time - trip.seatAt < 8
        ? 'ПАССАЖИРОВ  2'
        : trip.riding
          ? '$' + trip.fare.toFixed(2)
          : trip.onDuty
            ? 'TAXI'
            : 'ВНЕ ЛИНИИ';
    $('state').style.opacity = trip.onDuty ? 1 : 0.68;
    $('notice').textContent = trip.onDuty
      ? trip.riding
        ? 'В пути  ·  ' + dist
        : trip.leaving > 0
          ? 'Оплачено  ·  $' + trip.fare.toFixed(2)
          : trip.boarding > 0
            ? 'Посадка'
            : dist + '  ·  На линии'
      : 'Без заказов';
    $('address').textContent = !trip.onDuty
      ? 'T  ·  На линию'
      : trip.leaving > 0
        ? trip.stopName
        : trip.boarding > 0
          ? 'Открывается дверь'
          : canStop()
            ? 'Остановись  ·  Пробел'
            : trip.riding
              ? trip.stopName
              : 'Пассажир';
    $('caption').hidden = !trip.subtitle;
    $('caption').textContent = trip.subtitle;
    if (session.race || (!trip.target && !trip.leaving)) {
      $('notice').textContent = session.race
        ? '4 поворота   /   $100'
        : trip.onDuty
          ? 'На линии'
          : 'Свободная поездка';
      $('address').textContent = session.race
        ? 'G  ·  Выйти из заезда'
        : isNight() && session.trafficOn
          ? 'G  ·  Ночной заезд'
          : 'B  ·  Снять кадр';
    }
    g.save();
    g.clearRect(0, 0, 340, 340);
    g.translate(170, 170);
    function circle(r) {
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
    }
    circle(167);
    g.fillStyle = 'rgba(16,17,15,.88)';
    g.fill();
    g.strokeStyle = '#efd19e9c';
    g.lineWidth = 3;
    g.stroke();
    g.clip();
    g.rotate(-taxi.yaw);
    let sc = session.race ? 0.97 : lerp(2.42, 1.06, clamp(d / 290));
    g.scale(sc, -sc);
    g.translate(-taxi.x, -taxi.z);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      let u = (Math.round((taxi.x - warp(taxi.z)) / 128) + i) * 128,
        v = (Math.round(taxi.z / 128) + i) * 128;
      g.beginPath();
      for (let k = -194; k <= 194; k += 4) g.lineTo(u + warp(taxi.z + k), taxi.z + k);
      g.lineWidth = 15 + 2 * avenue(Math.round(u / 128));
      g.strokeStyle = '#766f61';
      g.stroke();
      g.beginPath();
      g.moveTo(taxi.x - 194, v);
      g.lineTo(taxi.x + 194, v);
      g.lineWidth = 15 + 2 * avenue(Math.round(v / 128));
      g.stroke();
      g.lineWidth = 1;
      g.strokeStyle = '#998e79';
      g.stroke();
    }
    if (weather.region === 2) {
      let X = Math.round((taxi.x - warp(taxi.z)) / span) * span,
        Z = Math.round(taxi.z / span) * span;
      for (let s of [-1, 1]) {
        g.beginPath();
        for (let n = 68; n <= 700; n += 4) g.lineTo(routePoint(X, Z + n, s), Z + n);
        g.lineWidth = 10;
        g.strokeStyle = s < 0 ? '#ff7486' : '#83f5dc';
        g.stroke();
      }
      for (let t of [68, 700]) {
        g.beginPath();
        g.arc(X + warp(Z + t), Z + t, 7 / sc, 0, TAU);
        g.strokeStyle = '#f4f7dd';
        g.lineWidth = 2 / sc;
        g.stroke();
      }
    }
    if (session.race) {
      g.beginPath();
      g.moveTo(taxi.x, taxi.z);
      for (let j = session.race.index; j < min(session.race.pts.length, session.race.index + 138); j++) {
        let { a, b } = session.race.pts[j];
        g.lineTo(raceLine(a, b), b);
      }
      g.lineWidth = 6 / sc;
      g.strokeStyle = '#ff643c';
      g.stroke();
      let [a, b] = racerPosition(session.race, session.race.meters);
      g.fillStyle = '#68ffff';
      g.beginPath();
      g.arc(a, b, 9, 0, TAU);
      g.fill();
      for (let t of session.race.turns)
        if (t > session.race.progress) {
          let [a, b] = racerPosition({ ...session.race, lane: 0 }, t);
          g.beginPath();
          g.arc(a, b, 7, 0, TAU);
          g.fillStyle = '#ffd077';
          g.fill();
        }
    }
    if (route.length) {
      g.beginPath();
      for (let j = 0; j < route.length; j++) {
        let [a, b] = route[j];
        if (j) {
          let [u, v] = route[j - 1];
          for (let k = 1, N = max(1, Math.ceil(abs(v - b) / 5)); k <= N; k++) {
            let t = k / N,
              B = lerp(v, b, t);
            g.lineTo(lerp(u, a, t) + warp(B), B);
          }
        } else g.moveTo(a + warp(b), b);
      }
      g.lineWidth = 7 / sc;
      g.strokeStyle = '#ffbc39';
      g.stroke();
      let f = min(1, 146 / sc / max(0.1, d));
      g.beginPath();
      g.arc(taxi.x + (trip.target[0] - taxi.x) * f, taxi.z + (trip.target[1] - taxi.z) * f, 12 / sc, 0, TAU);
      g.fillStyle = trip.riding ? '#ff7048' : '#ffc439';
      g.fill();
      g.lineWidth = 3 / sc;
      g.strokeStyle = '#fff0db';
      g.stroke();
    }
    g.restore();
    g.save();
    g.translate(170, 170);
    g.beginPath();
    g.moveTo(0, -22);
    g.lineTo(15, 15);
    g.lineTo(0, 9);
    g.lineTo(-15, 15);
    g.closePath();
    g.strokeStyle = '#15120a';
    g.lineWidth = 5;
    g.stroke();
    g.fillStyle = '#fff9de';
    g.fill();
    g.restore();
  }
  return { dashboard };
}
