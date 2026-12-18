'use strict';

const Paints = [
  { title: localize('Янтарь', 'Amber'), color: '#ffab21', cost: 0 },
  { title: localize('Лагуна', 'Lagoon'), color: '#35dfbf', cost: 25 },
  { title: localize('Киноварь', 'Vermilion'), color: '#ed4139', cost: 60 },
  { title: localize('Фарфор', 'Porcelain'), color: '#f5ede1', cost: 90 },
  { title: localize('Ультрафиолет', 'Ultraviolet'), color: '#946bff', cost: 140 },
  { title: localize('Полночь', 'Midnight'), color: '#172538', cost: 200 },
];

const Equipment = [
  {
    id: 'stock', title: localize('Заводская', 'Stock'), cost: 0,
    info: localize('Стандартная подвеска, нитро и кассетная дека.', 'Standard suspension, nitro and cassette deck.'),
  },
  {
    id: 'boost', title: localize('Вторая ступень', 'Second Stage'), cost: 65,
    info: localize(
      'Нажми X ещё раз в воздухе для второго прыжка. Расходует 25% нитро.',
      'Press X again in midair to jump twice. Costs 25% of your nitro.',
    ),
  },
  {
    id: 'regen', title: localize('Рекуператор', 'Regenerative Brakes'), cost: 80,
    info: localize(
      'Торможение со скорости выше 40 км/ч заряжает нитро.',
      'Braking from above 40 km/h recharges nitro.',
    ),
  },
  {
    id: 'tape', title: localize('Двойная дека', 'Double Deck'), cost: 110,
    info: localize(
      'Перемотка готова через 8 секунд. На выходе сохраняешь всю скорость.',
      'Rewind recharges in 8 seconds. Keep your full speed on return.',
    ),
  },
];

const Badges = [
  [
    localize('Первый вызов', 'First Call'),
    localize('Довези первого пассажира', 'Drop off your first passenger'),
    (c) => c.rides >= 1,
  ],
  [
    localize('Фарфоровый сервиз', 'Fine China'),
    localize('Закончи три поездки без аварий', 'Finish three fares without crashing'),
    (c) => c.clean >= 3,
  ],
  [
    localize('Над крышами', 'Over the Rooftops'),
    localize('Перепрыгни машину и мягко приземлись', 'Jump over a car and land softly'),
    (c) => c.vaults > 0,
  ],
  [
    localize('Стерео', 'Stereo'),
    localize('Сохрани 250 очков за один дрифт', 'Bank 250 points in a single drift'),
    (c) => c.bestDrift >= 250,
  ],
  [
    localize('Поймай волну', 'Catch the Wave'),
    localize('Выиграй ночной заезд', 'Win a night race'),
    (c) => c.wins > 0,
  ],
  [
    localize('Последний эфир', 'Last Broadcast'),
    localize('Узнай судьбу Семнадцатого', 'Find out what happened to Seventeen'),
    (c) => c.endings.length > 0,
  ],
  [
    localize('Парк собран', 'Full House'),
    localize('Собери все шесть окрасок', 'Collect all six paint jobs'),
    (c) => c.owned.length === Paints.length,
  ],
  [
    localize('Обе стороны кассеты', 'Both Sides of the Tape'),
    localize('Открой четыре финала', 'Unlock all four endings'),
    (c) => c.endings.length >= 4,
  ],
];

function createCareer(storage, date) {
  const key = 'midnight.frequency.v1';
  function localDay() {
    const now = date || new Date();
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()].join('-');
  }
  const day = localDay();
  let saved = null;
  let loaded = {};
  let status = '';
  try {
    saved = storage.getItem(key);
    loaded = JSON.parse(saved) || {};
  } catch {
    status = saved
      ? localize('Повреждённое сохранение. Начата новая смена.', 'Damaged save. A new shift has started.')
      : localize('Сохранение недоступно', 'Saving unavailable');
  }
  const int = (value, limit = 1e9) =>
    Number.isSafeInteger(value) && value >= 0 && value <= limit ? value : 0;
  const list = (items) => Array.isArray(items) ? items : [];
  const choices = list(loaded.choices).slice(0, 8).map((value) => int(value, 1));
  const owned = Array.from(new Set([0, ...list(loaded.owned).map((id) => int(id, Paints.length - 1))]));
  const titles = list(loaded.endings).filter((title) => typeof title === 'string').map(Dispatch.endingTitle);
  const endings = [...new Set(titles)].slice(0, 4);
  const kits = Equipment.filter(({ id }) => id === 'stock' || list(loaded.kits).includes(id)).map(({ id }) => id);
  const c = {
    choices, owned, endings, kits,
    kit: kits.includes(loaded.kit) ? loaded.kit : 'stock',
    paint: owned.includes(loaded.paint) ? loaded.paint : 0,
    region: int(loaded.region, 7),
    rides: int(loaded.rides),
    cash: int(loaded.cash),
    earned: int(loaded.earned),
    clean: int(loaded.clean),
    wins: int(loaded.wins),
    meters: int(loaded.meters),
    vaults: int(loaded.vaults),
    bestDrift: int(loaded.bestDrift),
    daily: {
      day,
      fares: loaded.daily?.day === day ? int(loaded.daily.fares, 3) : 0,
      jumps: loaded.daily?.day === day ? int(loaded.daily.jumps, 2) : 0,
      paid: loaded.daily?.day === day && loaded.daily.paid === true,
    },
  };
  const notices = [];
  let unclaimed = !loaded.finaleSeen && choices.length === 8;
  const unlocked = new Set(Badges.filter((badge) => badge[2](c)));

  function save() {
    try {
      if (storage.getItem(key) !== saved) {
        status = localize('Сохранение изменено в другом окне. Открой игру заново.', 'Your save changed in another window. Reopen the game.');
        return;
      }
      const next = JSON.stringify({ ...c, finaleSeen: !unclaimed });
      storage.setItem(key, next);
      saved = next;
      status = '';
    } catch {
      status = localize('Прогресс доступен только до закрытия игры', 'Progress is available until you close the game');
    }
  }

  function award(amount) {
    c.cash += amount;
    c.earned += amount;
  }

  function dailyPlan() {
    const day = localDay();
    if (day !== c.daily.day) c.daily = { day, fares: 0, jumps: 0, paid: false };
    return c.daily;
  }

  function finish() {
    if (!c.daily.paid && c.daily.fares === 3 && c.daily.jumps === 2) {
      c.daily.paid = true;
      award(60);
      notices.push(localize('План дня выполнен  ·  +$60', 'Daily goal met  ·  +$60'));
    }
    for (const badge of Badges) {
      if (unlocked.has(badge) || !badge[2](c)) continue;
      unlocked.add(badge);
      notices.push(localize('Достижение  ·  ', 'Achievement  ·  ') + badge[0]);
    }
    save();
  }

  let lastReceipt;
  function settle(result) {
    if (result === lastReceipt || result.episode !== c.choices.length) return;
    lastReceipt = result;
    if (c.choices.length < 8) {
      c.choices.push(int(result.choice, 1));
      if (c.choices.length === 8) {
        unclaimed = true;
        const { title } = Dispatch.ending(c.choices);
        if (!c.endings.includes(title)) c.endings.push(title);
      }
    }
    award(int(result.amount));
    c.rides++;
    c.region = int(result.region, 7);
    c.meters += int(Math.round(result.distance));
    if (result.clean) c.clean++;
    const daily = dailyPlan();
    daily.fares = Math.min(3, daily.fares + 1);
    finish();
  }

  function events(queue, practice) {
    for (const event of queue) {
      if (event.type === 'victory') {
        c.wins++;
        award(100);
      } else if (event.type === 'phasePass') {
        award(event.amount);
      } else if (event.type === 'drift' && event.points > c.bestDrift) {
        c.bestDrift = event.points;
      } else if (event.type === 'landing' && event.clean && !practice) {
        const daily = dailyPlan();
        daily.jumps = Math.min(2, daily.jumps + 1);
        if (event.cars > 0) {
          const reward = 10 * event.cars;
          c.vaults += event.cars;
          award(reward);
          notices.push(localize('Прыжок над трафиком  ·  +$', 'Vaulted traffic  ·  +$') + reward);
        } else if (c.daily.paid) continue;
      } else continue;
      finish();
    }
  }

  function purchase(item, id, collection, slot) {
    if (!item) return;
    if (!collection.includes(id)) {
      if (c.cash < item.cost) return;
      c.cash -= item.cost;
      collection.push(id);
    }
    c[slot] = id;
    finish();
  }

  function equip(index) {
    if (Number.isInteger(index)) purchase(Paints[index], index, c.owned, 'paint');
  }

  function install(id) {
    purchase(Equipment.find((part) => part.id === id), id, c.kits, 'kit');
  }

  function replay() {
    if (c.choices.length !== 8) return;
    c.choices.length = 0;
    c.region = 0;
    unclaimed = false;
    save();
  }

  Object.assign(c, {
    settle, equip, install, events, replay, dailyPlan,
    notify() { return notices.shift(); },
    acknowledge() {
      unclaimed = false;
      save();
    },
  });
  return Object.defineProperties(c, {
    episode: { get: () => c.choices.length },
    finale: { get: () => unclaimed },
    status: { get: () => status },
  });
}
