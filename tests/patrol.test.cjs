'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');

const game = require('./load-game.cjs')();
const { Roads, VehicleCollision } = vm.runInContext('({ Roads, VehicleCollision })', game);
const gas = { gas: 1 };
const boost = { gas: 1, nitro: true };
const park = { handbrake: true };

// Drive the inside lane of the expressway. The ordinary traffic scheduler
// populates the other lanes and cross streets while both vehicles move.
function highway(fixtures = []) {
  const state = game.createGameState();
  const { taxi, session, trip, trafficState } = state;
  state.career = { episode: 0 };
  state.sunrise = { active: false };
  session.running = session.arcade = true;
  taxi.z = 512 - 1.67;
  taxi.x = Roads.warp(taxi.z);
  taxi.yaw = taxi.heading = Math.PI / 2;
  trip.onDuty = false;
  const audio = { playFX() {} };
  const city = { near: [{ X: 256, Z: 512, fixtures }] };
  const rewards = game.createRewards(state, audio);
  const stunts = game.createStunts(state, audio, { rewind() {} }, rewards);
  state.patrol = game.createPatrol(state, city);
  const races = game.createRaces(state, audio, {}, rewards);
  const traffic = game.createTraffic(state, audio, races, rewards, city);
  const driving = game.createDriving(state, audio, rewards, city, stunts);

  function step(frames, pad = gas) {
    session.pad = pad;
    for (let i = 0; i < frames; i++) {
      session.time += 0.04;
      driving.update(0.04, traffic.advance);
      rewards.momentum(0.04);
    }
  }
  function until(condition, pad = gas) {
    for (let i = 0; i < 750 && !condition(); i++) step(1, pad);
    assert.ok(condition(), 'Timed out driving until ' + condition);
  }
  return { ...state, fleet: trafficState.yieldingCars, step, until, stunts, races };
}

test('dispatch needs three consecutive seconds above 115 km/h outside the introductory ride', () => {
  const { taxi, trip, session, patrol, step, until, fleet, races } = highway();
  trip.onDuty = true;
  step(200);
  assert.ok(taxi.speed * 3.6 > 115);
  assert.equal(patrol.warning, 0);
  assert.equal(patrol.car, null);
  trip.onDuty = false;
  step(45);
  assert.ok(patrol.warning > 1.7);
  until(() => taxi.speed * 3.6 < 115, { brake: 1 });
  assert.equal(patrol.warning, 0);
  until(() => taxi.speed * 3.6 > 115);
  step(73);
  assert.equal(patrol.car, null);
  step(1);
  const car = patrol.car;
  assert.ok(car?.npc && car.patrol);
  assert.equal(car, fleet.get('patrol'));
  assert.ok(fleet.size > 1 && taxi.x - car.x > 50);
  for (const other of fleet.values()) {
    if (other !== car) assert.equal(VehicleCollision.overlaps(car, other), false);
  }
  step(15);
  assert.ok(session.siren > 0);
  races.challenge();
  assert.equal(session.race, null);
  session.patrols = false;
  step(1);
  assert.equal(patrol.car, null);
  assert.equal(fleet.has('patrol'), false);
  assert.equal(session.siren, 0);
});

test('patrol warnings stay off with traffic disabled, in practice, in Sunrise and during a race', () => {
  const { taxi, session, patrol, step, sunrise, races } = highway();
  taxi.speed = 35;
  session.trafficOn = false;
  step(20);
  assert.equal(patrol.warning, 0);
  session.trafficOn = true;
  session.practice = Roads.driftPark(0);
  step(20);
  assert.equal(patrol.warning, 0);
  session.practice = null;
  sunrise.active = true;
  step(20);
  assert.equal(patrol.warning, 0);
  sunrise.active = false;
  races.challenge();
  assert.ok(session.race);
  step(280);
  assert.ok(taxi.speed * 3.6 > 115);
  assert.equal(patrol.warning, 0);
  assert.equal(patrol.car, null);
});

test('a close patrol brakes without ramming, waits for the stop, and clears FLOW', () => {
  const { taxi, session, trafficState, patrol, bonus, fleet, step, until } = highway();
  until(() => patrol.car && patrol.distance < 16);
  const car = patrol.car;
  assert.ok(bonus.flowTime > 5);
  until(() => taxi.speed < 0.6, { brake: 1 });
  until(() => patrol.stopped > 2.3, park);
  assert.equal(trafficState.canChallenge, false);
  assert.ok(taxi.x - car.x > 6 && Math.abs(car.speed) < 1);
  assert.ok(bonus.flowTime > 0 && bonus.streak > 0);
  assert.equal(session.events.some((event) => event.type === 'impact'), false);
  step(3, park);
  assert.equal(patrol.car, null);
  assert.ok(car.retiring);
  assert.equal(session.siren, 0);
  assert.equal(bonus.flowTime, 0);
  assert.equal(bonus.streak, 0);
  step(105, park);
  assert.equal(fleet.has('patrol'), false);
  assert.ok(trafficState.canChallenge);
});

test('a patrol follows a right-angle turn and regains sight past a building, ignoring a low wall', () => {
  for (const top of [1, 8]) {
    const block = { x: 238, z: 532, hw: 12, hl: 10, r: 0.1, bottom: 0, top, material: 'CONCRETE' };
    const { taxi, patrol, step, until, session } = highway([block]);
    until(() => taxi.x >= 195);
    const car = patrol.car;
    until(() => taxi.speed <= 17, { brake: 1 });
    until(() => taxi.x >= 238, { gas: 0.2 });
    let hiddenTime = 0;
    for (let i = 0; i < 110; i++) {
      const pad = taxi.yaw > 0.19 ? { gas: 0.25, turn: -1 } : { gas: 1, turn: -4 * taxi.yaw };
      step(1, pad);
      assert.ok(patrol.distance < 95);
      hiddenTime = Math.max(hiddenTime, patrol.escaping);
    }
    if (top === 1) assert.equal(hiddenTime, 0);
    else assert.ok(hiddenTime > 0.5);
    assert.equal(patrol.car, car);
    assert.ok(car.z > 540 && Math.abs(car.yaw) < 0.35);
    assert.equal(patrol.escaping, 0);
    assert.equal(session.events.some((event) => event.type === 'impact'), false);
  }
});

test('a full nitro bottle can outrun the patrol in traffic and refills after three seconds clear', () => {
  const { taxi, session, patrol, step, until, fleet } = highway();
  until(() => patrol.car);
  const car = patrol.car;
  assert.ok(car && fleet.size > 1);
  until(() => patrol.escaping > 0, boost);
  assert.ok(taxi.speed * 3.6 > 180 && patrol.distance > 95);
  const clearSince = session.time - 0.04;
  until(() => taxi.nitroCooldown > 0, boost);
  until(() => session.time - clearSince > 2.95);
  assert.equal(patrol.car, car);
  assert.ok(patrol.escaping > 2.9 && taxi.nitro < 0.2);
  step(1);
  assert.equal(patrol.car, null);
  assert.equal(session.siren, 0);
  assert.equal(taxi.nitro, 1);
  assert.equal(taxi.nitroCooldown, 0);
  step(125);
  assert.equal(fleet.has('patrol'), false);
  assert.equal(patrol.warning, 0);
});

test('rewinding past the patrol freezes traffic and requires a fresh escape from the restored position', () => {
  const { taxi, session, patrol, fleet, stunts, step, until } = highway();
  until(() => patrol.car);
  until(() => patrol.escaping >= 2.78, boost);
  const car = patrol.car;
  const frozen = [car.x, car.z, car.speed, patrol.escaping];
  assert.ok(taxi.x > car.x);
  stunts.rewind();
  assert.ok(session.rewinding);
  until(() => !session.rewinding);
  assert.deepEqual([car.x, car.z, car.speed, patrol.escaping], frozen);
  assert.ok(taxi.x < car.x);
  for (const other of fleet.values()) assert.equal(VehicleCollision.overlaps(taxi, other), false);
  step(1);
  assert.equal(patrol.escaping, 0.04);
  assert.ok(patrol.distance > 95);
  step(70);
  assert.equal(patrol.car, car);
  assert.ok(car.speed < frozen[2] && session.siren > 0);
  assert.equal(patrol.escaping, 0);
  assert.ok(taxi.nitro < 0.4);
});
