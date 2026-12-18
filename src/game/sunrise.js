'use strict';

function createSunrise({ session, trip, taxi, bonus }, audio) {
  const { abs, ceil, min, max, floor } = Math;
  const { clamp, smooth } = GameMath;
  const { warp, avenue, bridgeAxis, arch, localZ } = Roads;
  const duration = 137;
  const recordKey = 'midnight.sunrise.v1';
  const jobs = [
    {
      goal: 'deadline',
      ...(english
        ? { title: 'Take One', stop: 'Projection Booth', opening: 'Last tape of the night. Start the meter while the city’s still asleep!' }
        : { title: 'Первый дубль', stop: 'Кинобудка', opening: 'Последняя кассета. Включай счётчик, пока город спит!' }),
    },
    {
      goal: 'clean',
      ...(english
        ? { title: 'Keep It Ticking', stop: 'Clock Shop', opening: 'One gear in this box. My last one. Think we can get there without a bump?' }
        : { title: 'Не сбей ход', stop: 'Часовая лавка', opening: 'Шестерёнка в коробке одна. Доедем без ударов?' }),
    },
    {
      goal: 'jump',
      ...(english
        ? { title: 'High Road', stop: 'Sorting Office', opening: 'This tape’s going up to the roof. Let’s see how you land.' }
        : { title: 'Верхний путь', stop: 'Сортировочная', opening: 'Плёнку надо подкинуть на крышу. Покажи, как ты приземляешься.' }),
    },
    {
      goal: 'drift',
      ...(english
        ? { title: 'Encore', stop: 'Side Entrance', opening: 'I’ve been singing all night. Let the tires sing on this turn!' }
        : { title: 'На бис', stop: 'Боковой вход', opening: 'Всю ночь пела я. На этом повороте пусть споют шины!' }),
    },
    {
      goal: 'speed',
      ...(english
        ? { title: 'Full Signal', stop: 'Relay Tower', opening: 'Get that needle past a hundred and five. That’s when the signal comes through.' }
        : { title: 'Полная частота', stop: 'Ретранслятор', opening: 'Стрелка за сто пять. Только тогда поймаем сигнал.' }),
    },
    {
      goal: 'pace',
      ...(english
        ? { title: 'Close-Up', stop: 'Film Lab', opening: 'I’m filming the city out the window. Give me twelve seconds at a steady speed.' }
        : { title: 'Крупный план', stop: 'Лаборатория', opening: 'Я снимаю город из окна. Держи ровный ход двенадцать секунд.' }),
    },
    {
      goal: 'flow',
      ...(english
        ? { title: 'Last Track', stop: 'Control Room', opening: 'Pick up the beat! Let’s hit FLOW before the sun comes up.' }
        : { title: 'Последний трек', stop: 'Аппаратная', opening: 'Поддай ритма! Включим волну до первого луча.' }),
    },
    {
      goal: 'quiet',
      ...(english
        ? { title: 'Early Birds', stop: 'Dispatch', opening: 'Easy on the throttle. No nitro. Hear that? The next shift’s calling back.' }
        : { title: 'Первые птицы', stop: 'Диспетчерская', opening: 'Тише, без нитро. Слышишь? Нам отвечает ещё одна смена.' }),
    },
  ];
  let shift;
  let leg;
  let lastReceipt;
  let heartbeat = 0;

  function readBest() {
    try {
      const best = Number(localStorage.getItem(recordKey));
      return Number.isSafeInteger(best) && best > 0 ? best : 0;
    } catch {
      return 0;
    }
  }

  const run = {
    active: false, over: false, episode: 8, remaining: duration,
    rides: 0, score: 0, streak: 0, dawn: 0, newBest: false, best: readBest(),
    start, cancel, request, destination, settle, update,
  };

  function start() {
    if (!run.active) {
      shift = { onDuty: trip.onDuty, rides: trip.rides, earned: trip.earned, driftPoints: bonus.driftPoints };
    }
    trip.onDuty = true;
    trip.rides = trip.earned = bonus.driftPoints = 0;
    run.active = true;
    run.over = run.newBest = false;
    run.score = run.rides = run.streak = run.dawn = heartbeat = 0;
    run.remaining = duration;
    leg = lastReceipt = null;
  }

  function cancel() {
    if (!run.active) return;
    run.active = run.over = false;
    run.dawn = 0;
    trip.onDuty = shift.onDuty;
    trip.rides = shift.rides;
    trip.earned = shift.earned;
    bonus.driftPoints = shift.driftPoints;
    shift = leg = lastReceipt = null;
  }

  function finish() {
    run.over = true;
    run.remaining = 0;
    run.dawn = 1;
    run.best = max(run.best, readBest());
    run.newBest = run.score > run.best;
    if (!run.newBest) return;
    run.best = run.score;
    try {
      localStorage.setItem(recordKey, String(run.best));
    } catch {
      // A private window still keeps the best result across retries.
    }
  }

  function request() {
    const guest = run.rides % jobs.length;
    return { ...jobs[guest], guest, name: Dispatch.chapters[guest].name };
  }

  // The target length and turn sequence repeat on every attempt. Prefer the
  // inside streets of Hollywood, even after an overshoot at the previous stop.
  function destination(line, [x, z]) {
    const index = run.rides % jobs.length;
    const meters = [384, 440, 510, 489, 512, 609, 548, 585][index];
    const turn = [0, 1, -1, 1, 0, -1, -1, 1][index];
    const along = line.vertical ? z : x - warp(z);
    const first = line.dir * ceil(line.dir * along / 128) * 128;
    const curb = (axis) => 8.12 + avenue(axis / 128);
    const onBridge = (u, v) => bridgeAxis(u + warp(v), v) !== null && arch(localZ(v)) > 0;
    let best;
    let penalty = Infinity;
    function consider([u, v], bend) {
      const distance = abs(u + warp(v) - x) + abs(v - z);
      if (distance < 310 || distance > 680 || onBridge(u, v)) return;
      const edge = max(0, max(abs(u), abs(v)) - 740);
      const cost = abs(distance - meters) + (turn === bend ? 0 : 155) + edge * 1.8;
      if (cost < penalty) {
        best = [u + warp(v), v];
        penalty = cost;
      }
    }
    for (const distance of [384, 512, 640]) {
      consider(line.point(along + line.dir * distance, line.dir * curb(line.axis)), 0);
    }
    for (const blocks of [1, 2]) {
      const junction = first + blocks * 128 * line.dir;
      if (onBridge(...line.point(junction))) continue;
      for (const direction of [-1, 1]) {
        const side = direction * line.dir;
        for (const distance of [172, 300, 428]) {
          consider(line.point(junction - side * curb(junction), side * distance), direction);
        }
      }
    }
    if (best) return best;
    // At the foot of the split bridge every forward stop can be on a deck.
    const [u, v] = line.point(along - line.dir * 384, -line.dir * curb(line.axis));
    return [u + warp(v), v];
  }

  function settle(receipt) {
    if (!run.active || run.over || receipt === lastReceipt) return;
    lastReceipt = receipt;
    run.streak = receipt.clean ? min(5, run.streak + 1) : 0;
    receipt.points = 1000 + run.streak * 50 + (receipt.tip > 0 ? 150 : 0);
    receipt.secondsAdded = max(5, 9 - floor(run.rides / 2)) + (receipt.clean ? 2 : 0);
    run.rides++;
    run.score += receipt.points;
    run.remaining = min(duration, run.remaining + receipt.secondsAdded);
    const chain = run.streak > 1 ? '  ·  ' + localize('Чистая серия', 'Clean streak') + ' ×' + run.streak : '';
    const gain = localize('Заказ', 'Fare') + ' +' + receipt.points + '  ·  +' + receipt.secondsAdded;
    session.hint(gain + localize(' с', ' s') + chain, 2.4);
    leg = null;
  }

  function tricks() {
    if (!trip.riding || !trip.target || session.rewinding) return;
    const distance = abs(trip.target[0] - taxi.x) + abs(trip.target[1] - taxi.z);
    if (!leg || trip.target !== leg.target) {
      leg = { target: trip.target, checkpoint: distance, jump: false, drift: false };
    }
    // Require fresh progress towards this passenger's stop. Rewinding an
    // earlier landing, circling a block or missing a pickup never refills time.
    if (leg.checkpoint - distance < 75) return;
    for (const event of session.events) {
      const jump = event.type === 'landing' && event.clean && event.distance >= 20 && !leg.jump;
      const drift = event.type === 'drift' && event.points >= 120 && !leg.drift;
      if (!jump && !drift) continue;
      if (jump) leg.jump = true;
      else leg.drift = true;
      leg.checkpoint = distance;
      run.score += 100;
      run.remaining = min(duration, run.remaining + 2);
      const trick = jump ? localize('Прыжок', 'Jump') : localize('Дрифт', 'Drift');
      session.hint(trick + ' +100  ·  +2 ' + localize('с', 's'), 1.55);
      break;
    }
  }

  function update(dt) {
    if (!run.active || run.over || session.paused || dt <= 0) return;
    const previous = run.remaining;
    run.remaining -= dt;
    if (run.remaining <= 0.000001) {
      finish();
      return;
    }
    for (const event of session.events) {
      if (event.type === 'phasePass') run.score += 50;
    }
    tricks();
    const urgency = smooth(1 - run.remaining / 45);
    run.dawn = 0.2 * (1 - run.remaining / duration) + 0.8 * urgency;
    if (run.remaining > 45) return;
    heartbeat -= dt;
    if (heartbeat <= 0) {
      audio.playFX('kick', 0.18 + urgency * 0.23, 0.97, 0, 0.27, 0, 218);
      audio.playFX('kick', 0.15 + urgency * 0.12, 1.16, 0.137, 0.18, 0, 260);
      heartbeat = 1.02 - 0.54 * urgency;
    }
    if (run.remaining <= 10 && ceil(previous) > ceil(run.remaining)) {
      audio.playFX('chime', 0.13, run.remaining <= 3 ? 1.5 : 1, 0, 0.22, 0, 1800);
    }
  }
  return run;
}
