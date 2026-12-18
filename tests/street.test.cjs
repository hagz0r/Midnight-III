'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const game = require('./load-game.cjs')();

function setup() {
  const state = game.createGameState();
  const { taxi, session } = state;
  session.running = session.arcade = true;
  session.trafficOn = false;
  const sounds = [];
  const audio = { playFX: (name) => sounds.push(name) };
  const gl = new Proxy({}, { get: () => () => {} });
  const city = game.createCity(game.createDistrictBuilder(game.createGeometry(gl)));
  const street = state.street = game.createStreetLife(state, city, audio);
  const rewards = game.createRewards(state, audio);
  const stunts = game.createStunts(state, audio, { rewind() {} }, rewards);
  const driving = game.createDriving(state, audio, rewards, city, stunts);
  function load(x, z) {
    city.update(x, z, null);
    street.prepare();
  }
  load(0, 0);
  const tile = city.near.find((t) => t.X === 0 && t.Z === 0);
  function tick() {
    session.time += 0.04;
    session.events.length = 0;
    state.trafficState.flow.length = 0;
    driving.update(0.04);
    street.render();
  }
  return { taxi, session, street, traffic: state.trafficState, tile, sounds, load, tick, rewards, stunts };
}

test('a jump clears a hydrant, a hit breaks it once and the fountain survives reloading the block', () => {
  const { taxi, session, street, tile, sounds, traffic, load } = setup();
  const hydrant = tile.props.find((item) => item.kind === 'hydrant');
  Object.assign(taxi, { x: hydrant.x, z: hydrant.z, speed: 20, spring: 2, airHeight: 2 });
  street.advance();
  assert.equal(street.broken.size, 0);
  taxi.spring = taxi.airHeight = 0;
  street.advance();
  assert.ok(taxi.speed < 20 && taxi.speed > 18);
  const after = taxi.speed;
  load(512, 0);
  load(0, 0);
  street.advance();
  assert.equal(taxi.speed, after);
  assert.equal(street.broken.size, 1);
  assert.deepEqual(sounds, ['break']);
  session.time += 2;
  street.render();
  assert.ok(traffic.flow.some(([x, y, z]) => Math.hypot(x - hydrant.x, z - hydrant.z) < 2 && y > 2));
  session.time += 50;
  taxi.x += 120;
  street.render();
  assert.equal(street.broken.size, 0);
});

test('a physical frontal collision dents the nose, generates sparks and rewinds to the original body', () => {
  const { taxi, session, stunts, tick, traffic } = setup();
  Object.assign(taxi, { x: 23, z: 0, speed: 21, yaw: 0, heading: 0 });
  let hits = 0;
  for (let i = 0; i < 40; i++) {
    tick();
    for (const event of session.events) {
      if (event.type !== 'impact') continue;
      hits++;
      assert.ok(event.contact[1] > 2);
      assert.ok(traffic.flow.some((spark) => spark[3] > 2));
    }
  }
  assert.equal(hits, 1);
  const [left, right, rearLeft, rearRight] = taxi.dents;
  assert.ok(Math.min(left, right) > 0.4 && Math.max(rearLeft, rearRight) < 0.05);
  stunts.rewind();
  assert.ok(session.rewinding);
  for (let i = 0; i < 12 && session.rewinding; i++) tick();
  assert.equal(session.rewinding, false);
  assert.ok(taxi.z < 1 && taxi.dents.every((d) => d === 0));
});

test('repair clears the recorded damage without erasing the drive from the cassette', () => {
  const { taxi, session, stunts, rewards, tick } = setup();
  Object.assign(taxi, { x: 0, z: 0, speed: 10, yaw: 0, heading: 0 });
  rewards.dent(18, -1, 0, [1, -2.6, 0]);
  assert.ok(taxi.dents[3] > 0.6 && taxi.dents[2] < 0.1);
  for (let i = 0; i < 24; i++) tick();
  stunts.repair();
  assert.ok(taxi.dents.every((d) => d === 0));
  stunts.rewind();
  assert.ok(session.rewinding);
  tick();
  assert.ok(taxi.dents.every((d) => d === 0));
});

test('crosswalks follow the traffic signal and keep the first fare on a green wave', () => {
  const state = game.createGameState();
  const { taxi, trafficState } = state;
  taxi.x = -20;
  const gl = new Proxy({}, { get: () => () => {} });
  const models = { walker: (style, step) => ({ style, walking: step !== null }) };
  const street = game.createStreetRenderer(state, game.createGeometry(gl), models, (x, z) => [x, z]);
  const tile = { X: 0, Z: 0, actors: [{}], crowds: [], props: [] };
  function walkers(time, firstRide) {
    trafficState.signalTime = time;
    trafficState.firstRide = firstRide;
    const active = [];
    street(tile, (model, x, z) => {
      if (model.walking) active.push({ x, z });
    });
    return active;
  }
  const north = walkers(3.6, false);
  assert.equal(north.length, 1);
  assert.ok(Math.abs(north[0].z) < 1);
  assert.equal(walkers(3.6, true).length, 0);
  assert.equal(walkers(8.9, false).length, 0);
  const east = walkers(13.2, false);
  assert.equal(east.length, 2);
  assert.ok(east.every((person) => Math.abs(person.x) < 3));
  assert.equal(walkers(17.6, false).length, 0);
});
