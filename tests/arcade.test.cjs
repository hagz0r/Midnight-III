'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const game = require('./load-game.cjs')();

function drive(kit = 'stock', rain = 0) {
  const state = game.createGameState();
  const { taxi, session, trip } = state;
  state.career = { kit };
  session.arcade = true;
  session.running = true;
  session.practice = { rain };
  const audio = { playFX() {} };
  const rewards = game.createRewards(state, audio);
  const fares = { rewind() {} };
  const stunts = game.createStunts(state, audio, fares, rewards);
  const driving = game.createDriving(state, audio, rewards, { near: [] }, stunts);
  const events = [];
  function step(frames, keys = 'W') {
    session.down = {};
    for (const key of keys) {
      const code = { ' ': 'Space', '+': 'ShiftLeft' }[key] || 'Key' + key;
      session.down[code] = 1;
    }
    for (let i = 0; i < frames; i++) {
      session.time += 0.04;
      driving.update(0.04);
      rewards.momentum(0.04);
      events.push(...session.events);
      session.events.length = 0;
      assert.ok(Number.isFinite(taxi.x + taxi.z + taxi.speed + taxi.spring));
    }
  }
  return { taxi, trip, session, stunts, events, step, state };
}

test('arcade steering releases a handbrake drift without rolling over and pays once', () => {
  const { taxi, step, events } = drive();
  step(75);
  assert.ok(taxi.speed > 22);
  step(18, 'WD ');
  assert.ok(taxi.sliding > 0.6 && taxi.yaw - taxi.heading > 0.5);
  assert.ok(Math.abs(taxi.lean) < 0.18);
  step(50);
  assert.ok(Math.abs(taxi.heading - taxi.yaw) < 0.02);
  assert.equal(events.filter((e) => e.type === 'drift').length, 1);
});

test('grip, entry speed and countersteering change the slide without snapping the velocity vector', () => {
  function slide(speed, rain, exit) {
    const { taxi, step } = drive('stock', rain);
    taxi.speed = speed;
    step(6, 'WD');
    step(8, 'WD ');
    const entry = taxi.yaw - taxi.heading;
    let peak = entry;
    for (let frame = 0; frame < 12; frame++) {
      const heading = taxi.heading;
      step(1, exit);
      peak = Math.max(peak, taxi.yaw - taxi.heading);
      const lateral = taxi.speed * Math.sin(taxi.heading - heading) / 0.04;
      assert.ok(Math.abs(lateral) < 30);
    }
    return { entry, peak, end: taxi.yaw - taxi.heading };
  }
  const dry = slide(25, 0, 'W');
  assert.ok(dry.peak > dry.entry + 0.05);
  assert.ok(slide(25, 1, 'W').peak > dry.peak);
  assert.ok(slide(15, 0, 'W').peak < dry.peak);
  assert.ok(slide(25, 0, '').end > dry.end);
  assert.ok(slide(25, 0, 'WA').end < dry.end * 0.5);
});

test('fully steered tyres roll quietly at parking speed in both directions', () => {
  for (const speed of [-4, 4]) {
    const { taxi, session, step } = drive();
    taxi.speed = speed;
    session.pad = speed < 0 ? { brake: 0.08 } : { gas: 0.06 };
    step(36, 'D');
    assert.ok(taxi.yaw * speed > 0);
    assert.ok(taxi.tireSlip < 0.02);
    assert.equal(taxi.sliding, 0);
  }
});

test('arcade pedals build and release progressively, including overlapping analogue triggers', () => {
  const { taxi, step, session } = drive();
  taxi.speed = 18;
  step(1);
  assert.ok(taxi.throttle > 0.25 && taxi.throttle < 0.8);
  step(10);
  assert.ok(taxi.throttle > 0.95);
  session.pad = { brake: 0.08 };
  step(5);
  assert.ok(taxi.throttle > 0.6 && taxi.throttle < 0.95);
  session.pad = null;
  step(1, 'S');
  assert.equal(taxi.throttle, 0);
  assert.ok(taxi.brake > 0.4 && taxi.brake < 0.85);
  step(6, 'S');
  assert.ok(taxi.brake > 0.97);
  step(1, '');
  assert.ok(taxi.brake > 0 && taxi.brake < 0.5);
  step(6, '');
  assert.equal(taxi.brake, 0);
  assert.equal(taxi.throttle, 0);
});

test('steering weights up at speed and pavement grip is shared between power and cornering', () => {
  function corner(speed, keys) {
    const { taxi, step } = drive();
    taxi.speed = speed;
    step(1, keys);
    const initial = taxi.steer;
    step(8, keys);
    return { initial, rate: taxi.yawRate };
  }
  const cruise = corner(25, 'D');
  assert.ok(cruise.initial < corner(9, 'D').initial);
  assert.ok(corner(25, 'WD').rate < cruise.rate);
  assert.ok(corner(25, 'W+D').rate < corner(25, 'WD').rate);
});

test('arcade gear shifts drop revs under load and move the chassis identically in all views', () => {
  function launch(mode) {
    const { state, taxi, step } = drive();
    state.camera.mode = mode;
    let before;
    for (let frame = 0; frame < 60 && taxi.gear === 1; frame++) {
      before = taxi.engineRPM;
      step(1);
    }
    assert.equal(taxi.gear, 2);
    step(3);
    assert.ok(taxi.engineRPM > 2400 && taxi.engineRPM < before - 600);
    return [taxi.speed, taxi.pitchCar, taxi.spring, taxi.z];
  }
  assert.deepEqual(launch(0), launch(3));
});

test('load transfers between wheels and a turning landing settles back onto all four', () => {
  const { taxi, step, stunts, events } = drive();
  taxi.speed = 120 / 3.6;
  step(8, 'WD ');
  const [left, right] = taxi.wheels;
  assert.ok(left.compression > right.compression && taxi.lean > 0.025);
  stunts.jumpRequest();
  step(16, 'WD');
  assert.ok(taxi.airHeight > 2 && taxi.rearLock < 0.01);
  for (let i = 0; i < 84; i++) {
    step(1, 'WD');
    assert.ok(Math.abs(taxi.lean) < 0.25);
  }
  assert.equal(events.filter((e) => e.type === 'landing').length, 1);
  step(50);
  assert.ok(taxi.wheels.every((wheel) => wheel.compression > 0));
  assert.ok(Math.abs(taxi.lean) < 0.01);
});

test('wet tyres increase stopping distance and regenerative braking needs the installed kit', () => {
  function stop(rain, kit) {
    const { step, taxi } = drive(kit, rain);
    taxi.speed = 25;
    taxi.nitro = 0;
    step(30, 'S');
    return taxi;
  }
  const dry = stop(0);
  assert.ok(stop(1).z > dry.z + 2);
  assert.ok(stop(0, 'regen').nitro > dry.nitro + 0.18);
});

test('a hydraulic jump clears traffic, lands once and never triggers a phantom crash', () => {
  const { step, events, stunts, state, taxi } = drive();
  state.session.practice = null;
  taxi.yaw = taxi.heading = Math.PI / 2;
  step(75);
  const car = { id: 1, x: taxi.x + 15, z: taxi.z, r: taxi.yaw, h: 0, v: 0 };
  state.trafficState.yieldingCars.set('other', car);
  stunts.jumpRequest();
  step(15);
  assert.ok(taxi.airHeight > 3 && !taxi.contacts);
  step(40);
  assert.equal(taxi.airHeight, 0);
  const landings = events.filter((e) => e.type === 'landing');
  assert.equal(landings.length, 1);
  assert.ok(landings[0].clean && landings[0].distance >= 26 && landings[0].cars === 1);
  assert.equal(events.some((e) => e.type === 'impact'), false);
  stunts.jumpRequest();
  step(2);
  assert.equal(taxi.airHeight, 0);
});

test('phantom passes once per car and can lose power inside traffic without a crash', () => {
  const { step, events, state, taxi } = drive();
  state.session.practice = null;
  taxi.yaw = taxi.heading = Math.PI / 2;
  step(75);
  state.bonus.flowTime = 6;
  const first = { id: 1, x: taxi.x + 7, z: taxi.z, r: taxi.yaw, h: 0, v: 0 };
  const second = { ...first, x: taxi.x + 26 };
  const fleet = state.trafficState.yieldingCars;
  fleet.set('first', first);
  fleet.set('second', second);
  step(6, '+');
  assert.equal(state.session.phantom, true);
  assert.ok(Math.abs(taxi.x - first.x) < 1.5);
  step(1);
  assert.equal(state.session.phantom, false);
  assert.equal(first.phased, true);
  assert.equal(second.phased, false);
  step(7);
  assert.equal(first.phased, false);
  step(18, '+');
  assert.ok(taxi.x > second.x + 5);
  assert.deepEqual(events.filter((e) => e.type === 'phasePass').map((e) => e.amount), [3, 5]);
  assert.equal(events.some((e) => e.type === 'impact'), false);
  const career = game.createCareer();
  career.events(events);
  assert.equal(career.cash, 8);
  state.bonus.flowTime = 0;
  step(2, '+');
  assert.equal(state.session.phantom, false);
  assert.equal(second.phased, false);
});

test('a second stage consumes nitro once and extends the jump', () => {
  const { step, stunts, taxi, events } = drive('boost');
  step(75);
  stunts.jumpRequest();
  step(15);
  stunts.jumpRequest();
  stunts.jumpRequest();
  assert.equal(taxi.nitro, 0.75);
  step(18);
  assert.ok(taxi.airHeight > 1);
  step(50);
  const [landing] = events.filter((e) => e.type === 'landing');
  assert.ok(landing.clean && landing.distance > 37);
});

test('rewind is bounded by the current passenger, never restores money or nitro, and has a cooldown', () => {
  const { step, stunts, taxi, session, trip } = drive('tape');
  step(70);
  trip.riding = true;
  const start = taxi.z;
  step(48);
  const end = taxi.z;
  trip.earned = 62;
  taxi.nitro = 0.13;
  stunts.rewind();
  assert.equal(session.rewinding, true);
  step(12, '');
  assert.equal(session.rewinding, false);
  assert.ok(taxi.z >= start && taxi.z < end - 25);
  assert.equal(taxi.nitro, 0.13);
  assert.equal(trip.earned, 62);
  assert.ok(session.tapeReady - session.time < 8);
  step(20);
  stunts.rewind();
  assert.equal(session.rewinding, false);
});

test('garage spending and midnight rollover survive relaunch without duplicating awards', () => {
  let slot = null;
  const storage = { getItem: () => slot, setItem: (_, value) => { slot = value; } };
  const date = new Date(2026, 11, 18, 23, 55);
  const c = game.createCareer(storage, date);
  c.equip(5);
  c.install('boost');
  assert.equal(c.paint, 0);
  assert.equal(c.kit, 'stock');
  for (let episode = 0; episode < 3; episode++) {
    const receipt = { episode, choice: 1, amount: 35, region: episode, clean: true, distance: 340 };
    c.settle(receipt);
    c.settle(receipt);
  }
  const landing = { type: 'landing', clean: true, cars: 0 };
  c.events([landing, landing, landing], false);
  assert.equal(c.cash, 165);
  c.install('boost');
  c.equip(1);
  c.install('stock');
  c.install('boost');
  const next = game.createCareer(storage, date);
  assert.equal(next.cash, 75);
  assert.equal(next.earned, 165);
  assert.equal(next.paint, 1);
  assert.equal(next.kit, 'boost');
  assert.equal(next.episode, 3);
  assert.equal(next.daily.paid, true);
  date.setDate(19);
  assert.equal(next.dailyPlan().fares, 0);
  assert.equal(next.daily.paid, false);
  next.settle({ episode: 3, choice: 0, amount: 28, distance: 450 });
  assert.equal(game.createCareer(storage, date).daily.fares, 1);
  c.equip(0);
  assert.ok(c.status);
  assert.equal(game.createCareer(storage, date).paint, 1);
});

test('corrupt data and unavailable storage keep a playable in-memory shift', () => {
  const storage = { getItem: () => '{', setItem() { throw Error('Full'); } };
  const c = game.createCareer(storage);
  c.settle({ episode: 0, amount: 50, distance: 300 });
  assert.equal(c.episode, 1);
  assert.equal(c.cash, 50);
  assert.ok(c.status);
});
