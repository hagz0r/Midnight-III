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

    callAt = -99;
  let passTarget = null,
    passSign = 0,
    passUntil = 0,
    passRange = 0;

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
  function restHail(t = 2.5) {
    trip.waiting = [];
    trip.target = null;
    hailed = false;
    quietTill = session.time + t;

    waitTime = 0;
  }
  function resetJob() {
    hailed = trip.riding = false;
    trip.guest = -1;
    trip.boarding = trip.leaving = trip.doorOpen = waitTime = 0;
    trip.stopName = 'Пассажир';
    trip.subtitleTime = 0;
    trip.fare = distRide = 0;
    restHail(0.5);
  }
  // Reserve a story per curb. Only boarding consumes it from the shuffled cycle.
  let deck = [], refresh = 0;
  const reserved = new Map();
  function nearby() {
    if (trip.target && session.time < refresh) return;
    refresh = session.time + .22;
    if (!deck.length) {
      deck = stories.flatMap((story,i)=>story.v5 ? [i] : []);
      for (let i = deck.length-1; i > 0; i--) {
        const j = floor(Math.random() * (i+1));
        [deck[i],deck[j]] = [deck[j],deck[i]];
      }
      if (deck[0] === trip.guest) deck.reverse();
    }
    const x = Math.round((taxi.x-warp(taxi.z))/128), z = Math.round(taxi.z/128);
    const points = [];
    function add(u,v) {
      const a = u+warp(v), dx = a-taxi.x, dz = v-taxi.z;
      if(Roads.crossing(Math.round(u/128),v)) return;
      if (bridgeAxis(a,v) !== null && arch(localZ(v)) > 0) return;
      const key = u+','+v;
      const pos = trip.target?.[0] === a && trip.target[1] === v ? trip.target : [a,v];
      const d = hypot(dx,dz);
      if (trip.exitPt && hypot(a-trip.exitPt[0],v-trip.exitPt[1])<26) return;
      const behind = dx*sin(taxi.yaw)+dz*cos(taxi.yaw) < -8;
      const held = pos === passTarget && session.time < passUntil && d < passRange;
      points.push({key,pos,score:held ? -1 : d+(behind ? 38 : 0)-(pos===trip.target ? 9 : 0)});
    }
    for(let i=x-1;i<=x+1;i++) for(let j=z-1;j<=z+1;j++) {
      const sign = (i+j)&1 ? 1 : -1;
      add(i*128+sign*(8.12+avenue(i)),j*128+sign*43);
      add(i*128-sign*46,j*128+sign*(8.12+avenue(j)));
    }
    const pool = points.sort((a,b)=>a.score-b.score).slice(0,min(deck.length,7));
    for(const key of reserved.keys()) if(!pool.some(p=>p.key===key)) reserved.delete(key);
    const free = deck.filter(id=>![...reserved.values()].includes(id));
    trip.waiting = pool.map(p=>{
      if (!reserved.has(p.key)) reserved.set(p.key,free.shift());
      const id = reserved.get(p.key);
      return {...p,id,cast:stories[id].cast};
    });
    const first = trip.waiting[0];
    if (trip.target !== first?.pos) { waitTime = 0; hailed = false; }
    trip.target = first?.pos || null;
    trip.stopName = 'Пассажир';
  }
  function destination() {
    let i = Math.round((taxi.x - warp(taxi.z)) / span),
      j = Math.round(taxi.z / span);
    let sx = taxi.x - warp(taxi.z);
    let q = [3, -2, 4, -4, 2, -3, 5, -5][trip.rides % 8];
    if (abs(i * span + q * 128 - sx) < 180) q = -q;
    let X = i * span + q * 128,
      Z = (j + 1) * span + (districtNo(i,j+1)===1?18:32);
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
    if (!trip.onDuty || session.race) return;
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
      if (trip.target) restHail(.3);
      return;
    }
    if (!trip.riding && session.time >= quietTill) nearby();
    if (!trip.target) return;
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
    } else {
      distRide += abs(taxi.speed) * dt;
      trip.fare = 3.5 + distRide * 0.015;
      playScene();
    }
    const called=trip.call===trip.target && session.time>=trip.callTime && session.time<trip.callTime+4;
    waitTime = (trip.riding || called) && canStop() && abs(taxi.speed) < 2.4 ? waitTime + dt : 0;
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
        const pick = trip.waiting[0];
        trip.guest = pick.id;
        trip.cast = pick.cast;
        deck.splice(deck.indexOf(pick.id),1);
        reserved.delete(pick.key);
        trip.waiting = [];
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
    if (session.race) return;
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
      abs(along) < 13 || (trip.riding && abs(facing) > 0.5 && along * facing >= 0 && abs(along) < (trip.riding ? 56 : 44))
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

  const stories = [
    {"id": "NIKA", "cast": [0], "lines": [[0, 0, "Можно музыку потише?"], [1, 0, "Да. Еду уже"], [1, 0, "Нет, всё нормально"], [2, 0, "Спасибо"]], "v5": true, "sheetIndex": 0},
    {"id": "ANTON", "cast": [1], "lines": [[0, 1, "Там недалеко, да? Я просто на сорок минут раньше вышел"], [1, 1, "Привет. Это тебе. Нет... Привет, хорошо выглядишь"], [1, 1, "Мам, я доехал почти. Мам, ну не сейчас"], [2, 1, "Слушайте, а цветы сразу дать или когда сядем?"], [2, 1, "Ладно. Сразу"]], "v5": true, "sheetIndex": 1},
    {"id": "MARA", "cast": [2, 3], "lines": [[0, 3, "Да ладно тебе. Хорошо же сидели"], [0, 2, "Вить, просто домой"], [1, 2, "Не надо"], [1, 3, "Да что с тобой?"], [1, 2, "Убери руку"], [1, 3, "О господи"], [2, 2, "Остановите здесь, пожалуйста"], [2, 3, "Мы же не приехали"], [2, 2, "Я приехала"]]},
    {"id": "ILYA", "cast": [4], "lines": [[0, 4, "Доброй ночи"], [1, 4, "Да, я выехал. Не буди её. Утром поздравлю"], [1, 4, "У дочки день рождения. Восемь уже"], [2, 4, "Спасибо, командир. Спокойной смены"]], "v5": true, "sheetIndex": 2},
    {"id": "GRISHA", "cast": [5], "lines": [[0, 5, "Брат, я абсолютно нормальный. Сразу говорю"], [1, 5, "У тебя пакет есть?.. Нет, нет, просто спрашиваю"], [1, 5, "А окно можно? Вообще прекрасная машина у тебя"], [1, 5, "Всё. Победили"], [2, 5, "Тебе пять звёзд. Машине — отдельно пять"]], "v5": true, "sheetIndex": 3},
    {"id": "LEV", "cast": [6], "lines": [[0, 6, "Салон не испачкаю. Не переживайте"], [1, 6, "Я? Упал"], [1, 6, "На лестнице. Да, несколько раз"], [2, 6, "Удачной ночи. У меня она, в принципе, уже закончилась"]]},
    {"id": "TAMARA", "cast": [7], "lines": [[0, 7, "Добрый вечер. Вы не спите ещё?"], [1, 7, "Два взяла опять"], [1, 7, "Молодой человек, хлеб едите?"], [1, 7, "Ладно, оставлю вам"], [2, 7, "Спасибо, сынок. Поешьте чего-нибудь горячего"]], "v5": true, "sheetIndex": 4},
    {"id": "DINA", "cast": [8], "lines": [[0, 8, "Извините, что долго. Тяжёлый чемодан"], [1, 8, "Ключи в прихожей"], [1, 8, "Нет. Не жди"], [1, 8, "Можно музыку чуть громче?"], [2, 8, "Спасибо"]]},
    {"id": "ARTUR", "cast": [9, 10], "lines": [[0, 9, "Я же сказал, не надо было трогать ничью!"], [0, 10, "Ты мне телефон из рук вырвал"], [1, 9, "Зато какой был гол"], [1, 10, "Нам забили"], [1, 9, "Ну так всё равно красивый"], [2, 10, "Ты за такси платишь"], [2, 9, "А вот это уже спорно"]]},
    {"id": "EMIL", "cast": [11], "lines": [[0, 11, "Вы когда-нибудь видели, как восемь человек одновременно жалеют, что пришли?"], [1, 11, "Я сегодня видел"], [1, 11, "Микрофон, кстати, работал прекрасно"], [1, 11, "Да, мам. Хорошо прошло. Полный зал"], [2, 11, "Спасибо. Завтра ещё раз попробую"]], "v5": true, "sheetIndex": 5},
    {"id": "LORA", "cast": [12], "lines": [[0, 12, "Вы в театр ходите?"], [0, 12, "Правильно. Поздно заканчивается"], [1, 12, "Нет, не жду никого. Уже домой"], [1, 12, "Две минуты. Из двух часов — две минуты"], [2, 12, "Спасибо, дорогой"]], "v5": true, "sheetIndex": 6},
    {"id": "ROMAN", "cast": [13], "lines": [[0, 13, "Зарядки нет случайно? Два процента"], [1, 13, "Я не пропал. Я в машине. Слушай, завтра к обеду..."], [1, 13, "Да понял я!"], [1, 13, "Ну вот. Хоть поговорить перестанут"], [2, 13, "Сколько? Сейчас, сейчас. Наличными можно?"]], "v5": true, "sheetIndex": 7},
    {"id": "MILA", "cast": [14], "lines": [[0, 14, "Если усну, разбудите, пожалуйста"], [2, 14, "Ой. Уже? Простите. Спасибо вам"]]},
    {"id": "BORIS", "cast": [15], "lines": [[0, 15, "Давайте по навигатору. Я давно здесь не был"], [1, 15, "Да, забрал документы"], [1, 15, "А костюм мне оставить или отвезти обратно?"], [1, 15, "Хорошо"]]},
    {"id": "ALISA", "cast": [16], "lines": [[0, 16, "Здравствуйте. Простите, сейчас"], [1, 16, "Слушай, я не хотела при всех. Я просто..."], [1, 16, "Фотографии скинь мне, пожалуйста. Только не удаляй пока"], [2, 16, "Спасибо. Спокойной ночи"]]},
    {"id": "EDGAR", "cast": [17], "lines": [[0, 17, "Коллега, получается. Тоже ночами?"], [1, 17, "Я двадцать лет ночью работаю. Днём дома все разговаривают, а мне спать надо"], [1, 17, "В отпуске, кстати, тоже ночью не сплю. Сижу на кухне"], [2, 17, "Ну, держись. Увидимся на смене"]]},
    {"id": "SONYA", "cast": [18], "lines": [[0, 18, "Не спрашивайте. Я не сбежала"], [1, 18, "Я за картошкой. Да, в платье. А в чём мне ещё ехать?"], [1, 18, "Там восемь часов кормят, а я вообще ничего не ела!"], [2, 18, "Вы первый, кому я сегодня сказала спасибо не по очереди"]], "v5": true, "sheetIndex": 8},
    {"id": "HAN", "cast": [19], "lines": [[0, 19, "Ох. Всё, домой"], [1, 19, "Блин"], [1, 19, "Слушай, а мы его вообще не показываем. Только её лицо. Он говорит за кадром. Да, всё выкидываем, что сегодня сняли"], [1, 19, "Убей меня завтра"], [2, 19, "Спасибо. Хорошая поездка получилась"]]},
    {"id": "EVA", "cast": [20], "lines": [[0, 20, "Я не опоздаю?"], [1, 20, "Это мама. Да, это я с другого номера"], [1, 20, "Ну, конечно. Работа есть работа"], [1, 20, "Я всё равно приеду. Передам гостинцы"], [2, 20, "Здесь хорошо. Спасибо, что не торопили"]]},
    {"id": "MARK", "cast": [21], "lines": [[0, 21, "Добрый вечер. Как в заказе"], [1, 21, "Нет. Я ничего не знаю"], [1, 21, "Не звони сюда больше"], [2, 21, "Сдачи не надо"]]},
    {"id": "PAVEL", "cast": [22], "lines": [[0, 22, "Добрый вечер"], [1, 22, "Это динозавр. Я съел твоего папу и теперь еду к тебе"], [1, 22, "Спокойной ночи, дружок. Завтра увидимся. Люблю тебя"], [2, 22, "Спасибо большое"]]},
    {"id": "YUN", "cast": [23, 24], "lines": [[0, 24, "Ты точно не замёрз?"], [0, 23, "Нет"], [1, 24, "Ты вообще домой хочешь?"], [1, 23, "Не особо"], [1, 24, "Я тоже"], [2, 23, "Спасибо"], [2, 24, "Пошли"]]},
    {"id": "ADAM", "cast": [25], "lines": [[0, 25, "Добрый вечер. О, Midnight FM"], [1, 25, "Я эту песню два года в эфир ставил. Первый раз дослушаю, наверное"], [2, 25, "Спасибо. Хороший у вас эфир"]]},
    {"id": "RAYA", "cast": [26], "lines": [[0, 26, "Здравствуйте. Я впереди сяду? А, ладно"], [1, 26, "Вставай через час. Завтрак на столе"], [1, 26, "Нет, я не забыла. Тебе за экзамен сегодня переведу"], [1, 26, "У них сейчас экзамены. Я уже нервничаю больше неё"], [2, 26, "Хорошего вам дня. Ну, или ночи ещё"]]},
    {"id": "STRANGER", "cast": [27], "lines": [], "v5": true, "sheetIndex": 9},
  ];
  function seatPassenger() {
    trip.seatAt = session.time;
    trip.spokeAt = -Infinity;
    trip.mouthUntil = 0;
    trip.speaker = trip.cast[0];
    trip.nextLine = session.time + 1.6;
    trip.line = 0;
    trip.length = hypot(taxi.x-trip.target[0], taxi.z-trip.target[1]);
  }
  function playScene() {
    const cue = stories[trip.guest].lines[trip.line];
    if (!cue || session.time < trip.nextLine) return;
    const [phase, speaker, text] = cue;
    const remaining = hypot(taxi.x-trip.target[0], taxi.z-trip.target[1]);
    if (phase === 1 && distRide < trip.length * .18 && session.time-trip.seatAt < 12) return;
    if (phase === 2 && remaining > Math.min(280,trip.length*.35)) return;
    trip.speaker = speaker;
    trip.line++;
    const duration = max(1.5, text.length * .083 + .62);
    trip.spokeAt = session.time;
    trip.mouthUntil = session.time + duration - .32;
    trip.nextLine = session.time + duration + (phase === 1 ? 1.6 : .45);
    words(text, duration);
  }
  return { duty, jobs, canStop, restHail, resetJob, pathTo, stories };
}
