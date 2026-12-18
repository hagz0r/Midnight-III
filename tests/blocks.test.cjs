'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const game = require('./load-game.cjs')();
const roads = vm.runInContext('Roads', game);

test('courtyards connect both streets across streamed tile boundaries without a curb or hidden collision', () => {
  const gl = new Proxy({}, { get: () => () => {} });
  const city = game.createCity(game.createDistrictBuilder(game.createGeometry(gl)));
  const yard = roads.courtyard(0, 0);
  for (const horizontal of [false, true]) {
    const state = game.createGameState();
    const { taxi, session } = state;
    session.running = session.arcade = true;
    session.trafficOn = false;
    session.down.KeyW = 1;
    taxi.x = horizontal ? yard.west : yard.x;
    taxi.z = horizontal ? yard.z : yard.south;
    taxi.yaw = taxi.heading = horizontal ? Math.PI / 2 : 0;
    taxi.speed = 20;
    const driving = game.createDriving(state, { playFX() {} }, { dent: () => assert.fail('blocked alley') }, city);
    const exited = () => horizontal ? taxi.x >= yard.east : taxi.z >= yard.north;
    for (let frame = 0; frame < 150 && !exited(); frame++) {
      session.time += 0.04;
      city.update(taxi.x, taxi.z, null);
      driving.update(0.04);
      assert.ok(taxi.wheels.every((wheel) => !wheel.curb));
    }
    assert.ok(exited());
  }
});

test('shortcuts leave canals and bridge approaches clear and parked cars have matching bodies', () => {
  assert.equal(roads.courtyard(-1, 15), null);
  assert.equal(roads.courtyard(0, 34), null);
  const gl = new Proxy({}, { get: () => () => {} });
  const { district } = game.createDistrictBuilder(game.createGeometry(gl));
  const tile = district(1, 0);
  assert.ok(tile.parked.length);
  for (const [x, z, r] of tile.parked) {
    assert.equal(roads.sample(x, z).height, 0);
    assert.ok(tile.fixtures.some((f) => f.material === 'CAR' && f.x === x && f.z === z && f.r === r));
  }
});
