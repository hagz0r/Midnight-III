'use strict';

function createDashboard(
  { session, taxi, trafficState, bonus, camera, trip, weather, career, sunrise, patrol },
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
  const metersUnit = localize(' м', ' m');
  const secondsUnit = localize(' с', ' s');
  let awardUntil = 0;
  let previousGuest = -1;
  function text(target, value) {
    const element = typeof target === 'string' ? $(target) : target;
    if (element.textContent !== String(value)) element.textContent = value;
  }

  function distanceLabel(meters) {
    return meters > 1000
      ? (meters / 1000).toFixed(1) + localize(' км', ' km')
      : Math.round(meters) + metersUnit;
  }

  function pursuitStatus() {
    const alert = $('pursuit');
    alert.hidden = !patrol || (!patrol.car && patrol.warning < 0.6);
    if (alert.hidden) return;
    let message = localize('РАДАР  ·  Сбавь до 115', 'RADAR  ·  Slow to 115');
    let progress = patrol.warning / 3;
    if (patrol.car) {
      message = localize('ПОГОНЯ  ·  ', 'PURSUIT  ·  ') + distanceLabel(patrol.distance);
      progress = 1 - clamp(patrol.distance / 95);
      if (patrol.escaping) {
        message = localize('УХОДИШЬ  ·  ', 'ESCAPING  ·  ') + Math.ceil(3 - patrol.escaping) + secondsUnit;
        progress = patrol.escaping / 3;
      } else if (patrol.stopped) {
        message = localize('ОСТАНОВКА  ·  ', 'PULLING OVER  ·  ') + Math.ceil(2.4 - patrol.stopped) + secondsUnit;
        progress = patrol.stopped / 2.4;
      }
    }
    text(alert.firstElementChild, message);
    alert.classList.toggle('escaping', patrol.escaping > 0);
    alert.lastElementChild.style.transform = 'scaleX(' + progress + ')';
  }

  function tools() {
    pursuitStatus();
    $('stopwatch').hidden = !sunrise.active;
    if (sunrise.active) {
      const left = Math.ceil(sunrise.remaining);
      text('countdown', Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'));
      text('points', sunrise.score + '  ·  ' + localize('Очки', 'Points'));
      $('stopwatch').classList.toggle('urgent', left <= 15);
    }
    const active = session.rewinding;
    const jump = $('jumpCar');
    const tape = $('rewind');
    const delay = max(0, Math.ceil(session.jumpReady - session.time));
    const remaining = max(0, Math.ceil(session.tapeReady - session.time));
    jump.classList.toggle('charging', delay > 0 && !session.canBoostJump);
    tape.classList.toggle('charging', remaining > 0 && !active);
    tape.hidden = !!session.race;
    const jumpLabel = delay ? delay + secondsUnit : localize('Прыжок', 'Jump');
    const tapeLabel = remaining ? remaining + secondsUnit : localize('Отмотка', 'Rewind');
    text(jump.lastElementChild, session.canBoostJump ? localize('Ещё раз', 'Jump again') : jumpLabel);
    text(tape.lastElementChild, active ? '◀◀' : tapeLabel);
    text(tape.firstElementChild, session.padActive ? 'Y' : 'Z');
    $('rev').firstElementChild.style.transform = 'scaleX(' + clamp(taxi.engineRPM / 6800) + ')';
    if (awardUntil < session.time && !sunrise.active) {
      const award = career.notify();
      if (award) {
        awardUntil = session.time + 3.8;
        text('award', award);
      }
    }
    $('award').hidden = sunrise.active || awardUntil <= session.time;
  }

  function guidance(route, meters) {
    trip.turn = null;
    const icon = $('guidance');
    icon.hidden = true;
    if (session.rewinding || trip.boarding || trip.leaving || session.practice) return;
    let distance = meters;
    let turn = '↑';
    let instruction = localize('Прямо', 'Straight');
    let brake = false;
    const race = session.race;
    if (race) {
      const corner = race.turns.find((s) => s > race.progress + 1);
      if (corner !== undefined) {
        const before = racerPosition(race, max(0, corner - 14))[2];
        const after = racerPosition(race, min(race.dist, corner + 14))[2];
        turn = Math.sin(after - before) > 0 ? '↱' : '↰';
      }
      distance = (corner ?? race.dist) - race.progress;
    } else {
      if (route.length < 2) return;
      const speed = abs(taxi.speed);
      const braking = session.arcade ? weather.region === 4 ? 25 : 35 : 16;
      const safeStop = speed * speed / braking + speed * 0.32 + 3;
      if (canStop() || meters < min(126, safeStop)) {
        brake = true;
        turn = '■';
        instruction = speed < 2.4
          ? localize('Стоп', 'Stop')
          : localize('Тормози', 'Brake') + ' · ' + (session.padActive ? 'LT' : 'S');
      } else {
        const [u, v] = route[0];
        const [a, b] = route[1];
        const forward = Math.atan2(a - u, b - v);
        if (hypot(a - u, b - v) > 5 && Math.cos(forward - taxi.yaw) < -0.5) {
          turn = '↶';
          instruction = localize('Развернись', 'Turn around');
        } else {
          // Ignore the short curb segment and the small changes of tangent on the viaduct.
          let travelled = 0;
          for (let i = 1; i < route.length - 2; i++) {
            const [x, z] = route[i - 1];
            const [p, q] = route[i];
            const [r, s] = route[i + 1];
            travelled += hypot(p - x, q - z);
            const angle = Math.atan2(r - p, s - q) - Math.atan2(p - x, q - z);
            if (abs(Math.sin(angle)) < 0.68) continue;
            turn = Math.sin(angle) > 0 ? '↱' : '↰';
            distance = travelled;
            if (distance < 110 && (p === r || q === s)) {
              trip.turn = [p, q, Math.sign(r - p), Math.sign(s - q)];
            }
            break;
          }
        }
      }
    }
    if (turn === '↱') instruction = localize('Направо', 'Turn right');
    if (turn === '↰') instruction = localize('Налево', 'Turn left');
    if (race && turn === '↑') instruction = localize('Финиш', 'Finish');
    icon.hidden = false;
    icon.classList.toggle('ride', trip.riding);
    icon.classList.toggle('brake', brake);
    text('turn', turn);
    text('direction', instruction + (brake || turn === '↶' ? '' : ' · ' + distanceLabel(distance)));
  }

  function conversation() {
    const order = trip.order;
    const show = trip.riding && order?.question && order.choice === null && !session.rewinding;
    $('dialogue').hidden = !show;
    if (show) {
      text('question', order.question);
      text('choiceA', (session.padActive ? 'LB' : '1') + '   ' + order.options[0]);
      text('choiceB', (session.padActive ? 'RB' : '2') + '   ' + order.options[1]);
    }
    $('caption').hidden = !trip.subtitle || !!show || session.rewinding;
    if (!$('caption').hidden) {
      const guest = trip.riding ? trip.guest : -1;
      $('speaking').hidden = guest < 0;
      if (guest >= 0 && guest !== previousGuest) drawPassenger($('speaking'), guest);
      previousGuest = guest;
      text('line', trip.subtitle);
    }
  }

  function instruments() {
    tools();
    conversation();
    let a = session.race,
      local = localZ(taxi.z);
    let note = a
      ? a.go > session.time
        ? localize('СТАРТ', 'START') + '   ' + Math.ceil(a.go - session.time)
        : session.time - a.go < 0.8
          ? localize('ГАЗ', 'GO')
          : Math.round(a.left || 0) + metersUnit + '  /  ' + (a.lead >= 0 ? '+' : '−') +
            Math.round(abs(a.lead)) + metersUnit
      : session.time < session.actionUntil
        ? session.actionText
        : taxi.viaduct !== null && local > 124 && local < 204
          ? localize('↖   ВЫБЕРИ ВЕТКУ   ↗', '↖   PICK A SIDE   ↗')
          : '';
    let invite = trafficState.canChallenge && !trip.onDuty && !note;
    if (a?.duel && local > 98 && local < 204)
      note = localize('Выбери любую ветку  ·  Встретимся у съезда', 'Take either side  ·  See you at the exit');
    if (invite) note = 'R  R   ·   ' + localize('Вызвать соперника', 'Challenge a rival');
    if (session.rewinding) {
      note = '◀◀   ' + session.tapeSeconds.toFixed(1) + secondsUnit;
      invite = false;
    }
    else if (!note && session.time - bonus.bump < 1.5 && session.time >= session.tapeReady &&
        session.tapeSeconds >= 0.6 && !session.race && !trip.boarding && !trip.leaving)
      note = (session.padActive ? 'Y' : 'Z') + '   ·   ' + localize('Отмотать удар', 'Undo crash');
    $('prompt').style.top = invite ? 'auto' : '16vh';
    $('prompt').style.bottom = invite ? '16vh' : 'auto';
    $('prompt').hidden = !note;
    text('prompt', note);
    $('heat').style.transform = 'scaleX(' + clamp(bonus.streak) + ')';
    $('heat').style.background = bonus.flowTime ? '#9dfff1' : '#ff7245';
    $('flowBar').classList.toggle('phantom', session.phantom);
    const flow = session.phantom ? localize('ФАНТОМ', 'PHANTOM') : 'FLOW';
    const timer = bonus.flowTime ? flow + '  ' + Math.ceil(bonus.flowTime) : flow;
    const reward = session.time < bonus.noteEnd && !session.phantom ? bonus.noteBonus : '';
    text('flowLabel', bonus.driftText || reward || timer);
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
    if (d < 110 && route.length <= 3) meters = d;
    const dist = distanceLabel(meters);
    guidance(route, meters);
    text('speed', Math.round(abs(taxi.speed) * 3.6));
    text('gear', abs(taxi.speed) < 0.25 ? 'N' : taxi.speed < 0 ? 'R' : taxi.gear);
    $('charge').style.transform = 'scaleX(' + taxi.nitro + ')';
    text('district', names[weather.region]);
    text('time', sunrise.active
      ? localize('Побег от рассвета', 'Beat the Dawn')
      : hours[weather.region] + '  /  $' + career.cash);
    const order = trip.order;
    const goal = $('objective');
    goal.hidden = true;
    if (session.practice) {
      const slip = Math.round(abs(taxi.yaw - taxi.heading) * 180 / Math.PI);
      text('state', localize('ДРИФТ', 'DRIFT'));
      $('state').style.opacity = 1;
      text('notice', slip + '°  ·  ' + localize('Банк ', 'Banked ') + bonus.driftPoints);
      text('address', localize('U  ·  На старт', 'U  ·  Reset'));
      $('caption').hidden = true;
      return drawPracticeMap(g, session.practice, taxi, true);
    }
    let badge = trip.onDuty ? 'TAXI' : localize('ВНЕ ЛИНИИ', 'OFF DUTY');
    if (trip.riding && !sunrise.active) badge = '$' + trip.fare;
    if (sunrise.active && sunrise.streak) badge = '×' + sunrise.streak;
    text('state', badge);
    $('state').style.opacity = trip.onDuty ? 1 : 0.76;
    let notice, address;
    if (session.race) {
      notice = localize('Ночной заезд · $100', 'Night race · $100');
      address = localize('G  ·  Выйти из заезда', 'G  ·  Quit race');
    } else if (trip.leaving && trip.receipt) {
      const receipt = trip.receipt;
      notice = receipt.name + '  ·  ' + localize('Оплачено $', 'Paid $') + receipt.amount;
      address = localize('Тариф $', 'Fare $') + receipt.base + '   ·   ' + localize('Чаевые $', 'Tip $') + receipt.tip;
      if (sunrise.active) {
        notice = receipt.name + '  ·  +' + receipt.points + localize(' очков', ' points');
        address = localize('До рассвета +', 'Time bonus +') + receipt.secondsAdded + secondsUnit;
      }
    } else if (order && trip.target) {
      const place = order.episode < 8 ? (order.episode + 1) + '/8  ·  ' : '';
      notice = place + order.name + '  ·  ' + (trip.boarding ? localize('Посадка', 'Boarding') : dist);
      address = trip.riding ? trip.stopName :
        trip.boarding ? order.title : localize('Забрать у обочины', 'Pick up at the curb');
      goal.hidden = false;
      goal.classList.toggle('failed', order.failed);
      goal.classList.toggle('done', order.completed && !order.failed);
      const tip = sunrise.active ? '+150' : '+$' + order.tip;
      const prefix = order.failed ? localize('Без бонуса', 'No bonus') : (order.completed ? '✓ ' : '') + tip;
      const job = sunrise.active ? order.title : order.title + '  ·  ' + localize('от $', 'from $') + order.base;
      text('objective', trip.riding ? prefix + ' · ' + order.objective : job);
    } else {
      notice = trip.onDuty ? localize('На линии', 'On duty') : localize('Свободная поездка', 'Free drive');
      address = !trip.onDuty
        ? localize('T  ·  На линию', 'T  ·  Go on duty')
        : isNight() && session.trafficOn
          ? localize('G  ·  Ночной заезд', 'G  ·  Night race')
          : localize('B  ·  Снять кадр', 'B  ·  Photo mode');
    }
    text('notice', notice);
    text('address', address);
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
    let sc = session.race || patrol?.car ? 0.97 : lerp(2.42, 1.06, clamp(d / 290));
    g.scale(sc, -sc);
    g.translate(-taxi.x, -taxi.z);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    const blockX = Math.floor((taxi.x - warp(taxi.z)) / 128);
    const blockZ = Math.floor(taxi.z / 128);
    g.beginPath();
    for (let i = blockX - 2; i <= blockX + 2; i++) {
      for (let j = blockZ - 2; j <= blockZ + 2; j++) {
        const yard = Roads.courtyard(i, j);
        if (!yard) continue;
        g.moveTo(yard.west, yard.z);
        g.lineTo(yard.east, yard.z);
        g.moveTo(yard.x, yard.south);
        g.lineTo(yard.x, yard.north);
        g.fillStyle = '#37485b';
        g.fillRect(yard.x - 12, yard.z - 12, 24, 24);
      }
    }
    g.lineWidth = 6;
    g.strokeStyle = '#7798b4';
    g.stroke();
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
      g.strokeStyle = trip.riding ? '#78f3cd' : '#ffbc39';
      g.stroke();
      let f = min(1, 146 / sc / max(0.1, d));
      g.beginPath();
      g.arc(taxi.x + (trip.target[0] - taxi.x) * f, taxi.z + (trip.target[1] - taxi.z) * f, 12 / sc, 0, TAU);
      g.fillStyle = trip.riding ? '#78f3cd' : '#ffc439';
      g.fill();
      g.lineWidth = 3 / sc;
      g.strokeStyle = '#fff0db';
      g.stroke();
    }
    if (patrol?.car) {
      const { x, z, yaw } = patrol.car;
      g.translate(x, z);
      g.rotate(-yaw);
      g.fillStyle = '#0c101c';
      g.fillRect(-8, -9, 16, 20);
      g.fillStyle = '#ff5345';
      g.fillRect(-6, -7, 6, 15);
      g.fillStyle = '#5cafff';
      g.fillRect(0, -7, 6, 15);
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
