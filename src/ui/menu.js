'use strict';

function createGameMenu({ session, camera, career, trip, weather, bonus, sunrise, taxi }, audio, stunts) {
  const tabs = Array.from(document.querySelectorAll('[data-tab]'));
  const paints = [];
  const earnedAtLaunch = career.earned;
  let selection = career.paint;
  let previousView = null;
  let fromJournal = false;

  function home() {
    const label = career.rides
      ? localize('Продолжить смену', 'Continue shift')
      : localize('Начать смену', 'Start shift');
    $('start').textContent = label;
    const key = document.createElement('kbd');
    key.textContent = session.padActive ? 'A' : 'W';
    $('start').appendChild(key);
    $('start').disabled = false;
    $('marquee').textContent = Districts.names[career.region] + '   /   ' + Districts.hours[career.region];
    $('saveStatus').textContent = career.status;
  }

  function purchaseLabel(installed, price) {
    if (installed) return localize('Установлено', 'Equipped');
    return price ? localize('Купить за $', 'Buy for $') + price : localize('Установить', 'Equip');
  }

  function shortfall(price) {
    const amount = price - career.cash;
    return localize('Ещё $' + amount + ' до покупки', 'You need $' + amount + ' more');
  }

  function showPaint(index) {
    selection = index;
    camera.previewPaint = index;
    const paint = Paints[index];
    const owned = career.owned.includes(index);
    const current = index === career.paint;
    const price = owned ? 0 : paint.cost;
    for (const [i, button] of paints.entries()) button.setAttribute('aria-pressed', i === index);
    $('balance').textContent = '$' + career.cash;
    $('paintTitle').textContent = paint.title;
    $('buyPaint').disabled = current || price > career.cash;
    $('buyPaint').textContent = purchaseLabel(current, price);
    $('paintInfo').textContent = price > career.cash
      ? shortfall(price)
      : localize('Окрасок в гараже', 'Paint jobs owned') + '  ·  ' + career.owned.length + ' / ' + Paints.length;
  }

  for (const [i, paint] of Paints.entries()) {
    const button = document.createElement('button');
    button.title = paint.title;
    button.setAttribute('aria-label', paint.title);
    button.style.setProperty('--swatch', paint.color);
    button.onclick = () => showPaint(i);
    paints.push(button);
    $('swatches').appendChild(button);
  }
  $('buyPaint').onclick = () => {
    career.equip(selection);
    showPaint(selection);
    showKit();
    paints[selection].focus();
  };

  for (const item of Equipment) $('equipment').add(new Option(item.title, item.id));
  function showKit() {
    const item = Equipment[$('equipment').selectedIndex];
    const price = career.kits.includes(item.id) ? 0 : item.cost;
    const installed = career.kit === item.id;
    $('equipmentInfo').textContent = item.info;
    $('buyKit').disabled = installed || price > career.cash || session.rewinding || !!trip.boarding;
    $('buyKit').textContent = purchaseLabel(installed, price);
    $('kitStatus').textContent = price > career.cash ? shortfall(price) : '';
  }
  $('equipment').onchange = showKit;
  $('buyKit').onclick = () => {
    career.install($('equipment').value);
    showKit();
    showPaint(selection);
    $('equipment').focus();
  };

  $('repair').onclick = () => {
    stunts.repair();
    $('repair').hidden = true;
    paints[selection].focus();
  };

  function garage(enabled) {
    if (enabled === camera.showcase) return;
    if (enabled) {
      previousView = { mode: camera.mode, mirrorOn: camera.mirrorOn };
      camera.mode = 0;
      camera.mirrorOn = false;
      $('repair').hidden = session.rewinding || !taxi.dents.some(Boolean);
      showPaint(career.paint);
      $('equipment').value = career.kit;
      showKit();
    } else {
      camera.previewPaint = null;
      Object.assign(camera, previousView);
      previousView = null;
    }
    camera.showcase = enabled;
    $('menu').classList.toggle('showcase', enabled);
  }

  function shift() {
    const chapter = Dispatch.chapters[career.episode];
    const passenger = trip.riding ? trip.order : chapter || Dispatch.request(career);
    const chapterLabel = chapter
      ? localize('Глава ', 'Chapter ') + (career.episode + 1) + ' / 8'
      : localize('После эфира', 'Off the air');
    $('chapter').textContent = chapterLabel + '   ·   ' + passenger.name;
    $('chapterTitle').textContent = passenger.title;
    $('orderInfo').textContent = trip.riding
      ? trip.stopName + '  ·  ' + trip.order.objective
      : chapter ? chapter.stop : localize('Новые заказы на линии', 'New fares available');
    drawPassenger($('guestFace'), passenger.guest);
    $('progress').replaceChildren();
    for (let i = 0; i < Dispatch.chapters.length; i++) {
      const segment = document.createElement('i');
      segment.className = i < career.episode ? 'done' : i === career.episode ? 'current' : '';
      $('progress').append(segment);
    }
    const rideCount = localize('Поездки ', 'Rides ') + trip.rides;
    $('result').textContent = localize('За смену', 'This shift') + '  ·  ' + rideCount +
      '  ·  $' + (career.earned - earnedAtLaunch) + '  ·  ' + localize('Дрифт ', 'Drift ') + bonus.driftPoints;
    const plan = career.dailyPlan();
    $('daily').textContent = plan.paid
      ? localize('Выполнен  ·  $60 на счету', 'Complete  ·  $60 added')
      : localize('Заказы ', 'Fares ') + plan.fares + '/3     ·     ' +
        localize('Мягкие посадки после прыжка ', 'Soft landings ') + plan.jumps + '/2';
    $('saveWarning').textContent = career.status;
  }

  function journal() {
    $('record').textContent = localize('Поездки ', 'Rides ') + career.rides + '   ·   ' +
      (career.meters / 1000).toFixed(1) + localize(' км   ·   Заработано $', ' km   ·   Earned $') + career.earned +
      '   ·   ' + localize('Лучший дрифт ', 'Best drift ') + career.bestDrift;
    $('badges').replaceChildren();
    for (const [label, info, unlocked] of Badges) {
      const row = document.createElement('div');
      row.classList.toggle('done', unlocked(career));
      const title = document.createElement('strong');
      title.textContent = label;
      const description = document.createElement('small');
      description.textContent = info;
      row.append(title, description);
      $('badges').append(row);
    }
    $('finales').textContent = localize('Финалы ', 'Endings ') + career.endings.length + ' / 4   ' +
      career.endings.join(' · ');
    $('replay').hidden = $('readEnding').hidden = $('replayInfo').hidden = career.episode !== 8;
    $('replay').disabled = trip.riding || !!trip.boarding || !!session.race;
  }

  function open(id) {
    garage(id === 'garage');
    if (id === 'shift') shift();
    if (id === 'journal') journal();
    if (id === 'againstTime') {
      $('personalBest').textContent = localize('Рекорд', 'Personal best') + '  ·  ' + sunrise.best;
      $('beginRun').textContent = sunrise.active
        ? localize('Начать заново', 'Restart run')
        : localize('Выехать в Голливуд', 'Drive to Hollywood');
      $('beginRun').disabled = !sunrise.active && (trip.riding || !!trip.boarding);
      $('abandonRun').hidden = !sunrise.active;
      $('runRules').textContent = $('beginRun').disabled
        ? localize('Сначала довези пассажира.', 'Drop off your passenger first.')
        : localize(
          'В этом режиме включён трафик и ограничен запас нитро. Лучший результат сохраняется отдельно.',
          'Traffic is on and nitro is limited. This mode has its own personal best.',
        );
    }
    $('destination').textContent = Districts.names[weather.region] + '  /  $' + career.cash;
    $('back').textContent = session.running
      ? localize('Продолжить', 'Resume')
      : localize('К заставке', 'Back to title');
    for (const tab of tabs) {
      tab.hidden = sunrise.active && ['shift', 'travel', 'journal', 'garage'].includes(tab.dataset.tab);
      const selected = tab.dataset.tab === id;
      tab.setAttribute('aria-pressed', selected);
      $(tab.dataset.tab).hidden = !selected;
    }
    $('panel').scrollTop = 0;
    $('menu').scrollTop = 0;
  }
  function close() {
    garage(false);
    document.activeElement?.blur();
    if (!session.running) home();
  }
  for (const tab of tabs) tab.onclick = () => open(tab.dataset.tab);

  function ending(inJournal) {
    fromJournal = inJournal;
    if (!inJournal) {
      session.paused = true;
      session.down = {};
      session.pad = null;
      camera.drag = null;
      $('hud').hidden = true;
      audio.setPaused(true);
    }
    const result = Dispatch.ending(career.choices);
    $('endingTitle').textContent = result.title;
    $('endingText').textContent = result.text;
    $('endingScore').textContent = localize('Финалы ', 'Endings ') + career.endings.length +
      '/4  ·  ' + localize('На счету $', 'Balance $') + career.cash;
    $('afterEnding').textContent = inJournal
      ? localize('В журнал', 'Back to logbook')
      : localize('За следующим пассажиром', 'Find the next passenger');
    $('ending').showModal();
    audio.narrate(result.text);
  }
  $('readEnding').onclick = () => ending(true);
  $('afterEnding').onclick = () => $('ending').close();
  $('ending').onclose = () => {
    audio.silenceVoice();
    if (fromJournal) return;
    career.acknowledge();
    session.paused = false;
    $('hud').hidden = session.hidden;
    audio.setPaused(false);
  };
  return { home, open, close, ending };
}

function bindSunrise({ session, camera, sunrise, weather }, lifecycle, audio) {
  const dialog = $('sunriseFinish');
  let original;
  function start() {
    if (dialog.open) dialog.close();
    if (!sunrise.active) {
      original = { region: weather.region, unlimited: session.unlimited, trafficOn: session.trafficOn };
    }
    session.unlimited = $('unlimited').checked = false;
    session.trafficOn = $('trafficOn').checked = true;
    session.hidden = false;
    sunrise.start();
    lifecycle.recover(0);
    session.hint('02:17  ·  ' + localize('Каждый заказ продлевает ночь', 'Every fare extends the night'), 3);
  }
  function leave() {
    if (dialog.open) dialog.close();
    $('dawn').hidden = true;
    session.unlimited = $('unlimited').checked = original.unlimited;
    session.trafficOn = $('trafficOn').checked = original.trafficOn;
    sunrise.cancel();
    lifecycle.recover(original.region);
  }
  $('beginRun').onclick = $('retryRun').onclick = start;
  $('leaveRun').onclick = $('abandonRun').onclick = leave;
  dialog.oncancel = (event) => {
    event.preventDefault();
    leave();
  };
  return function finishRun() {
    session.paused = true;
    session.down = {};
    session.pad = null;
    camera.drag = null;
    $('hud').hidden = $('rewindFilm').hidden = true;
    audio.setPaused(true);
    $('scoreTitle').textContent = sunrise.newBest
      ? localize('Новый рекорд', 'New personal best')
      : localize('Рассвет', 'Daybreak');
    $('runResult').textContent = localize('Очки ', 'Score ') + sunrise.score + '  ·  ' +
      localize('Заказы ', 'Fares ') + sunrise.rides + '  ·  ' + localize('Рекорд ', 'Best ') + sunrise.best;
    dialog.showModal();
  };
}
