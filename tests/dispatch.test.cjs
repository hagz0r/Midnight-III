'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadGame(hash = '') {
  const context = vm.createContext({ location: { hash }, VehiclePhysics: { stop(taxi) { taxi.speed = 0; } } });
  const scripts = [
    'core/locale', 'core/math', 'world/roads', 'world/districts', 'game/dispatch', 'game/career', 'game/taxi',
  ];
  for (const script of scripts) {
    const filename = path.resolve(__dirname, '../src', script + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
  }
  return vm.runInContext('({ Roads, Dispatch, createCareer, createFares })', context);
}
const { Roads, Dispatch, createCareer, createFares } = loadGame();
const { warp, span, localZ, bridgeAxis, arch, delta } = Roads;

function game(episode = 0) {
  let saved = JSON.stringify({ choices: Array(episode).fill(0), rides: episode });
  const career = createCareer({ getItem: () => saved, setItem: (_, data) => { saved = data; } });
  const session = { time: 0, events: [] };
  const taxi = { x: warp(-5.35) - 46, z: -5.35, speed: 0, yaw: Math.PI / 2, viaduct: null, boost: 0 };
  const trip = { onDuty: true, rides: 0, earned: 0 };
  const bonus = { driftPoints: 0, flowTime: 0 };
  const fares = createFares({ session, taxi, trip, bonus, career }, {
    playFX() {},
    words(text, duration) {
      trip.subtitle = text;
      trip.subtitleTime = session.time + duration;
    },
  });
  fares.resetJob();
  function tick(dt = 0.1, ...events) {
    session.events = events;
    session.time += dt;
    fares.jobs(dt);
  }
  function stop() {
    const path = fares.pathTo();
    const [u, v] = path.at(-3);
    const [x, z] = path.at(-2);
    taxi.yaw = Math.atan2(x - u, z - v);
    taxi.x = x + warp(z);
    taxi.z = z;
    taxi.speed = 0;
    tick(0.25);
  }
  function board() {
    tick();
    assert.ok(trip.target);
    stop();
    assert.ok(trip.boarding > 0);
    tick(1.5);
    assert.ok(trip.riding);
  }
  return { taxi, session, trip, bonus, career, fares, tick, stop, board };
}

test('the first hail is visible immediately and reachable on the starting lane', () => {
  const { taxi, trip, fares, tick, board } = game();
  tick();
  assert.ok(trip.target[0] - taxi.x >= 80 && trip.target[0] - taxi.x <= 100);
  assert.equal(fares.pathTo().length, 3);
  board();
  assert.equal(fares.pathTo().length, 3);
  assert.ok(trip.target[0] - taxi.x > 350 && trip.target[0] - taxi.x < 400);
});

test('the eight destinations are on streets in the scripted districts and each choice settles once', () => {
  const { trip, fares, tick, career, board, stop } = game();
  const voices = new Set();
  for (let episode = 0; episode < 8; episode++) {
    board();
    const [x, z] = trip.target;
    assert.equal(Roads.districtNo(Math.round((x - warp(z)) / span), Math.round(z / span)), episode);
    assert.ok(Math.min(Math.abs(delta(x - warp(z))), Math.abs(delta(z))) <= 14.13);
    assert.ok(bridgeAxis(x, z) === null || !arch(localZ(z)));
    assert.equal(trip.order.episode, episode);
    voices.add(trip.guest);
    if (episode === 2) {
      assert.ok(fares.pathTo().some(([a, b]) => Math.abs(a) === 23 && arch(localZ(b)) > 14));
    }
    tick(1);
    assert.ok(trip.subtitle);
    tick(10);
    assert.ok(trip.order.question);
    assert.equal(fares.choose(episode % 2), true);
    assert.equal(fares.choose(1 - episode % 2), false);
    stop();
    assert.equal(trip.receipt.choice, episode % 2);
    assert.equal(trip.receipt.amount, trip.receipt.base + trip.receipt.tip);
    assert.equal(career.rides, episode + 1);
    assert.equal(career.earned, trip.earned);
    tick(4.1);
    assert.equal(career.rides, episode + 1);
    assert.equal(trip.receipt, null);
  }
  assert.equal(voices.size, 8);
  assert.equal(career.finale, true);
  const endings = new Set();
  for (const previous of [0, 1]) {
    for (const last of [0, 1]) endings.add(Dispatch.ending([...Array(7).fill(previous), last]).title);
  }
  assert.equal(endings.size, 4);
  career.acknowledge();
  for (let i = 0; i < 8; i++) {
    board();
    assert.notEqual(trip.order.title, Dispatch.chapters[trip.guest].title);
    stop();
    tick(4.1);
  }
  assert.equal(career.rides, 16);
  assert.equal(career.choices.length, 8);
  assert.equal(career.finale, false);
});

test('passengers recall the previous decision once, then identify their stop on approach', () => {
  for (const previous of [0, 1]) {
    const { board, tick, trip, career, fares, taxi } = game(1);
    career.choices[0] = previous;
    board();
    tick(1);
    tick(10);
    assert.ok(fares.choose(0));
    tick(18);
    assert.equal(trip.subtitle, Dispatch.chapters[1].memory[previous]);
    tick(15);
    assert.equal(trip.subtitle, '');
    taxi.x = trip.target[0];
    taxi.z = trip.target[1] - 200;
    tick();
    assert.equal(trip.subtitle, Dispatch.chapters[1].arrival);
    tick(15);
    assert.equal(trip.subtitle, '');
  }
});

test('switching languages keeps all endings, decisions, purchases and single award counts', () => {
  const en = loadGame('#en');
  let saved = null;
  const storage = { getItem: () => saved, setItem: (_, data) => { saved = data; } };
  const driver = createCareer(storage);
  for (const answer of [0, 1]) {
    for (const last of [0, 1]) {
      driver.replay();
      for (let episode = 0; episode < 8; episode++) {
        driver.settle({ episode, choice: episode === 7 ? last : answer, amount: 10 });
      }
    }
  }
  const translated = en.createCareer(storage);
  assert.equal(translated.endings.length, 4);
  assert.doesNotMatch(JSON.stringify([translated.endings, en.Dispatch.chapters]), /[а-яё]/i);
  assert.equal(translated.endings.at(-1), en.Dispatch.ending(translated.choices).title);
  translated.equip(1);
  translated.install('tape');
  const restored = createCareer(storage);
  assert.deepEqual(restored.endings, driver.endings);
  assert.deepEqual(restored.choices, driver.choices);
  assert.equal(restored.rides, 32);
  assert.equal(restored.cash, 320 - 25 - 110);
  assert.equal(restored.kit, 'tape');
  assert.equal(restored.paint, 1);
});

test('a late stop counts only after passing the marker, and rewind clears the grace zone', () => {
  const { trip, taxi, fares, tick } = game();
  tick();
  taxi.speed = 25;
  taxi.x = trip.target[0] - 18;
  tick();
  assert.equal(fares.canStop(), false);
  taxi.x += 50;
  tick();
  assert.equal(fares.canStop(), true);
  fares.rewind();
  assert.equal(fares.canStop(), false);
  taxi.x += 200;
  tick();
  assert.equal(trip.target, null);
  tick(1.6);
  assert.ok(trip.target[0] > taxi.x);
  assert.equal(trip.order.episode, 0);
});

test('a detour never inflates a quote, rewind forgives only the latest recent crash and cannot settle', () => {
  const { taxi, session, trip, career, fares, tick, board, stop } = game();
  board();
  const { base, tip } = trip.order;
  taxi.speed = 20;
  tick(20);
  tick(0.1, { type: 'impact', impulse: 8 });
  assert.equal(trip.fare, base);
  fares.rewind();
  assert.equal(trip.fare, base + tip);
  tick(0.1, { type: 'impact', impulse: 8 });
  tick(2);
  fares.rewind();
  session.rewinding = true;
  stop();
  assert.equal(career.earned, 0);
  assert.equal(trip.riding, true);
  session.rewinding = false;
  tick(0.25);
  assert.equal(trip.receipt.amount, base);
  assert.equal(trip.receipt.clean, false);
  assert.equal(trip.receipt.distance, 444);
});

test('bonus objectives track the passenger leg, including jump landings and a running deadline', () => {
  const { board, taxi, session, trip, tick, stop } = game(2);
  board();
  session.rewinding = true;
  tick(1, { type: 'landing', clean: true });
  assert.equal(trip.order.completed, false);
  session.rewinding = false;
  taxi.airHeight = 1;
  stop();
  assert.equal(trip.riding, true);
  taxi.airHeight = 0;
  tick(0.25, { type: 'landing', clean: true });
  assert.ok(trip.receipt.tip > 0);
  tick(4.1);
  board();
  session.rewinding = true;
  tick(trip.order.deadline + 1);
  session.rewinding = false;
  stop();
  assert.equal(trip.receipt.tip, 0);
  assert.equal(trip.receipt.choice, 0);
});

test('free driving, practice, racing and a restart cannot advance or duplicate an order', () => {
  const { trip, session, career, fares, tick, board } = game();
  tick();
  fares.duty();
  tick();
  assert.equal(trip.order, null);
  fares.duty();
  for (const mode of ['practice', 'race']) {
    session[mode] = {};
    tick();
    assert.equal(trip.target, null);
    session[mode] = null;
  }
  board();
  fares.resetJob();
  tick();
  assert.equal(trip.riding, false);
  assert.equal(trip.order.episode, 0);
  assert.equal(career.rides, 0);
});
