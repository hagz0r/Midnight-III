'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fixture(storage = {}) {
  const context = vm.createContext({
    localStorage: storage,
    VehiclePhysics: { stop(taxi) { taxi.speed = 0; } },
  });
  for (const script of ['core/locale', 'core/math', 'world/roads', 'world/districts', 'game/dispatch', 'game/career', 'game/sunrise', 'game/taxi']) {
    const filename = path.resolve(__dirname, '../src', script + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
  }
  const roads = vm.runInContext('Roads', context);
  const session = { time: 0, events: [], hint() {} };
  const taxi = { x: roads.warp(-5.35) - 46, z: -5.35, speed: 0, yaw: Math.PI / 2, viaduct: null, boost: 0 };
  const trip = { onDuty: false, rides: 7, earned: 219 };
  const bonus = { driftPoints: 250, flowTime: 0 };
  const sounds = [];
  const audio = { playFX(key) { sounds.push(key); }, words() {} };
  const career = context.createCareer(storage);
  const state = { session, taxi, trip, bonus, career };
  const run = state.sunrise = context.createSunrise(state, audio);
  const fares = context.createFares(state, audio);
  return { run, session, trip, taxi, bonus, sounds, fares, roads, career };
}

test('sunrise countdown ignores pauses, keeps ticking during rewind and ends just once', () => {
  const { run, session, sounds } = fixture();
  run.start();
  assert.equal(run.remaining, 137);
  session.paused = true;
  run.update(10);
  assert.equal(run.remaining, 137);
  session.paused = false;
  session.rewinding = true;
  run.update(100);
  assert.equal(run.remaining, 37);
  assert.ok(sounds.includes('kick'));
  const early = run.dawn;
  run.update(27);
  assert.ok(run.dawn > early);
  assert.ok(sounds.includes('chime'));
  for (let i = 0; i < 600; i++) run.update(1 / 60);
  assert.equal(run.over, true);
  assert.equal(run.remaining, 0);
  assert.equal(run.dawn, 1);
  run.settle({ clean: true, tip: 10 });
  run.update(1);
  assert.equal(run.score, 0);
});

test('a jump and a drift each buy time once, with new forward progress on the same fare', () => {
  const { run, session, taxi, trip } = fixture();
  run.start();
  trip.target = [500, 0];
  taxi.x = taxi.z = 0;
  const jump = { type: 'landing', clean: true, distance: 45 };
  const drift = { type: 'drift', points: 240 };
  session.events = [jump];
  run.update(25);
  trip.riding = true;
  run.update(1);
  taxi.x = 68;
  run.update(1);
  assert.equal(run.score, 0);
  taxi.x = 90;
  session.events = [{ ...jump, clean: false }, { ...jump, distance: 15 }, { ...drift, points: 10 }];
  run.update(1);
  assert.equal(run.score, 0);
  session.events = [jump, drift];
  run.update(1);
  assert.equal(run.score, 100);
  assert.equal(run.remaining, 110);
  taxi.x = 0;
  run.update(1);
  taxi.x = 151;
  run.update(1);
  assert.equal(run.score, 100);
  taxi.x = 201;
  run.update(1);
  assert.equal(run.score, 200);
  taxi.x = 329;
  run.update(1);
  assert.equal(run.score, 200);
  assert.equal(run.remaining, 108);
});

test('personal best survives retries and closing the mode restores the original shift', () => {
  const data = new Map();
  const storage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const { run, trip, bonus } = fixture(storage);
  run.start();
  run.update(45);
  const first = { clean: true, tip: 7 };
  run.settle(first);
  run.settle(first);
  assert.equal(run.rides, 1);
  assert.equal(run.score, 1200);
  assert.equal(run.remaining, 103);
  run.settle({ clean: false, tip: 0 });
  assert.equal(run.streak, 0);
  assert.equal(run.score, 2200);
  run.update(140);
  assert.ok(run.over && run.newBest);
  assert.equal(fixture(storage).run.best, 2200);
  assert.deepEqual([...data.keys()], ['midnight.sunrise.v1']);
  run.start();
  assert.equal(run.score, 0);
  assert.equal(run.rides, 0);
  assert.equal(run.best, 2200);
  run.update(137);
  assert.equal(run.newBest, false);
  run.cancel();
  assert.equal(run.active, false);
  assert.equal(run.dawn, 0);
  assert.deepEqual(trip, { onDuty: false, rides: 7, earned: 219 });
  assert.equal(bonus.driftPoints, 250);
});

test('short routes avoid bridge decks, including a pickup at the Kowloon entrance', () => {
  const { roads, run } = fixture();
  const { warp, avenue, delta, span, localZ, bridgeAxis, arch } = roads;
  run.start();
  for (const axis of [-512, 0, 128, 512]) {
    for (const vertical of [false, true]) {
      for (const dir of [-1, 1]) {
        const line = {
          axis, vertical, dir,
          point: (along, side = 0) => vertical ? [axis + side, along] : [along, axis - side],
        };
        for (const along of [-301, 44, 830, 2 * span + 38, 2 * span + 724]) {
          const [u, v] = line.point(along, dir * (8.12 + avenue(axis / 128)));
          const pickup = [u + warp(v), v];
          for (let order = 0; order < 8; order++) {
            run.rides = order;
            const [x, z] = run.destination(line, pickup);
            const distance = Math.abs(pickup[0] - x) + Math.abs(v - z);
            assert.ok(distance >= 300 && distance <= 700);
            assert.ok(bridgeAxis(x, z) === null || arch(localZ(z)) === 0);
            const dx = Math.abs(delta(x - warp(z))), dz = Math.abs(delta(z));
            assert.ok(Math.min(dx, dz) <= 14.13 && Math.max(dx, dz) >= 27);
          }
        }
      }
    }
  }
});

test('eight timed fares use the regular pickup and drop-off rules without touching the campaign', () => {
  const { taxi, session, trip, run, fares, roads, career } = fixture();
  function tick(dt) {
    session.time += dt;
    fares.jobs(dt);
    run.update(dt);
    session.events.length = 0;
  }
  function stop() {
    const route = fares.pathTo();
    const [u, v] = route.at(-3);
    const [x, z] = route.at(-2);
    taxi.yaw = Math.atan2(x - u, z - v);
    taxi.x = x + roads.warp(z);
    taxi.z = z;
    tick(0.3);
  }
  run.start();
  fares.resetJob();
  const names = new Set();
  for (let i = 0; i < 8; i++) {
    tick(0.1);
    assert.equal(trip.order.episode, 8);
    assert.equal(trip.order.region, 0);
    names.add(trip.order.name);
    stop();
    tick(1.5);
    assert.ok(trip.riding);
    tick(8);
    stop();
    assert.ok(trip.receipt.points >= 1000 && trip.receipt.secondsAdded >= 5);
    assert.equal(run.rides, i + 1);
    tick(4.1);
  }
  assert.equal(names.size, 8);
  assert.equal(career.rides, 0);
  assert.equal(career.cash, 0);
  assert.equal(career.episode, 0);
  run.cancel();
  fares.resetJob();
  fares.duty();
  tick(0.1);
  assert.equal(trip.order.episode, 0);
  assert.equal(trip.rides, 7);
  assert.equal(trip.earned, 219);
});
