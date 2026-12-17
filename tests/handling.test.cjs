'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Use the same classic scripts as PLAY3.html, without the DOM or WebGL.
const context = vm.createContext({});
for (const file of [
  'core/math',
  'physics/vehicle',
  'physics/collision',
  'physics/drift',
  'world/profiles',
  'world/districts',
  'world/roads',
  'core/state',
  'game/driving',
  'game/traffic',
  'game/races',
]) {
  const filename = path.join(__dirname, '../src', file + '.js');
  vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}
const { createVehicle, step } = vm.runInContext('VehiclePhysics', context);
const roads = vm.runInContext('Roads', context);
const { createDriftScore, resolveContact } = context;
const dry = { rain: 0, ice: 0, grade: 0, curb: 0 };
const wet = { ...dry, rain: 1 };

function drive(car, seconds, inputs, surface = dry, drift) {
  const controls = { throttle: 0, reverse: 0, turn: 0, nitro: false, handbrake: false, ...inputs };
  let earned = 0;
  for (let i = 0; i < Math.round(120 * seconds); i++) {
    step(car, controls, surface, 1 / 120);
    if (drift) earned += drift.update(1 / 120, car, true);
  }
  return earned;
}

test('braking stops the car before engaging reverse, and ice extends braking distance', () => {
  const car = createVehicle();
  const iceCar = createVehicle();
  car.speed = iceCar.speed = 25;
  drive(car, 1.5, { reverse: 1 });
  drive(iceCar, 1.5, { reverse: 1 }, { ...dry, ice: 1 });
  assert.equal(car.speed, 0);
  assert.ok(iceCar.speed > 4);
  drive(car, 1, { reverse: 1 });
  assert.ok(car.speed < 0);
  drive(car, 1, { throttle: 1 });
  assert.ok(car.speed > 0);
});

test('steering scales down at speed and a normal corner earns no drift points', () => {
  const slow = createVehicle();
  const fast = createVehicle();
  const drift = createDriftScore();
  slow.speed = 14;
  fast.speed = 35;
  const inputs = { throttle: 1, turn: 1 };
  drive(slow, 1, inputs, wet, drift);
  drive(fast, 1, inputs, wet, drift);
  assert.ok(slow.yaw > fast.yaw * 2);
  assert.equal(drift.active, false);
});

test('a short steering input moves the nose promptly and releases without starting a drift', () => {
  const car = createVehicle();
  car.speed = 18;
  drive(car, 0.15, { throttle: 1, turn: 1 }, wet);
  assert.ok(car.steer > 0.8 && car.yaw > 0.025);
  drive(car, 0.85, { throttle: 1, turn: 1 }, wet);
  assert.ok(car.yaw > 0.9 && car.yaw < 1.4);
  drive(car, 0.45, { throttle: 1 }, wet);
  assert.ok(Math.abs(car.yawRate) < 0.08 && car.drift === 0);
});

test('a keyboard nudge trims the course without carrying on into a full turn', () => {
  for (const turn of [-1, 1]) {
    const car = createVehicle();
    car.speed = 18;
    drive(car, 0.125, { turn, throttle: 1 }, wet);
    drive(car, 0.5, { throttle: 1 }, wet);
    const degrees = (turn * car.heading * 180) / Math.PI;
    assert.ok(degrees > 1 && degrees < 4);
    assert.ok(Math.abs(car.yawRate) < 0.01);
  }
});

test('a brief handbrake tap sustains a wide powered drift at city speeds across surfaces', () => {
  for (const surface of [wet, dry, { ...dry, ice: 1 }]) {
    const car = createVehicle();
    car.speed = 20;
    drive(car, 0.125, { throttle: 1, turn: 1, handbrake: true }, surface);
    drive(car, 5, { throttle: 1, turn: 1 }, surface);
    assert.ok(car.speed > 16 && car.speed < 25);
    const degrees = ((car.yaw - car.heading) * 180) / Math.PI;
    assert.ok(degrees > 27 && degrees < 32);
    assert.ok(car.speed / car.yawRate > 20);
    assert.ok(car.tireSlip > 0.85);
    drive(car, 1, { throttle: 1 }, surface);
    assert.ok(Math.abs(car.yaw - car.heading) < 0.02);
    assert.ok(car.tireSlip < 0.01);
  }
});

test('a quick brake tap between frames starts a drift and is consumed just once', () => {
  for (const tap of ['handbrakeTap', 'brakeTap']) {
    const state = context.createGameState();
    const { taxi, session } = state;
    session.practice = roads.driftPark(0);
    taxi.speed = 20;
    session.down = { KeyW: 1, KeyD: 1, [tap]: true };
    const driving = context.createDriving(state, { playFX() {} }, {}, { near: [] });
    driving.update(1 / 240);
    assert.equal(session.down[tap], true);
    driving.update(1 / 240);
    assert.equal(taxi.brake, 1);
    for (let i = 0; i < 16; i++) driving.update(1 / 30);
    assert.equal(taxi.brake, 0);
    assert.ok(taxi.speed > 18 && taxi.yaw - taxi.heading > 0.45);
  }
});

test('early handbrake and a pause between opposite turns still link, then grip returns', () => {
  const car = createVehicle();
  const drift = createDriftScore();
  car.speed = 20;
  drive(car, 0.05, { throttle: 1, handbrake: true }, wet, drift);
  drive(car, 0.08, { throttle: 1 }, wet, drift);
  assert.equal(car.yaw, 0);
  drive(car, 1, { throttle: 1, turn: 1 }, wet, drift);
  assert.match(drift.label, /×1$/);
  drive(car, 0.3, { throttle: 1 }, wet, drift);
  drive(car, 0.8, { throttle: 1, turn: -1 }, wet, drift);
  assert.ok(car.yaw - car.heading < -0.45);
  assert.match(drift.label, /×2$/);
  const exitHeading = car.heading;
  drive(car, 0.65, { throttle: 1 }, wet, drift);
  assert.ok(Math.abs(car.heading - exitHeading) < 0.21);
  assert.ok(Math.abs(car.yaw - car.heading) < 0.035);
  drive(car, 1, { throttle: 1, turn: 1 }, wet);
  assert.ok(car.drift < 0.01);
});

function driveStraight(z, yaw, offset, viaduct, dt) {
  const state = context.createGameState();
  const { taxi } = state;
  Object.assign(taxi, { x: roads.warp(z) + offset, z, yaw, heading: yaw, speed: 15, viaduct });
  state.session.down.KeyW = 1;
  const driving = context.createDriving(state, { playFX() {} }, { dent() {} }, { near: [] });
  driving.update(dt);
  return taxi;
}

test('throttle alone keeps the chosen course across streets, bends and the viaduct', () => {
  for (const [z, viaduct] of [[0, null], [37, null], [2 * roads.span + 165, 0]]) {
    const yaw = (z === 0 ? Math.PI / 2 : roads.roadAngle(z, 0)) + 0.07;
    const taxi = driveStraight(z, yaw, 0, viaduct, 0.35);
    assert.ok(taxi.speed > 15);
    assert.equal(taxi.yaw, yaw);
    assert.equal(taxi.heading, yaw);
  }
});

test('a bridge rail deflects velocity without steering the body along the road', () => {
  const z = 2 * roads.span + 165;
  for (const side of [-1, 1]) {
    const yaw = roads.roadAngle(z, 0) + side * 0.4;
    const taxi = driveStraight(z, yaw, side * 6.18, 0, 1 / 120);
    assert.ok(Math.abs(taxi.x - roads.warp(taxi.z)) <= 6.18 + 1e-9);
    assert.equal(taxi.yaw, yaw);
    assert.ok(side * (taxi.heading - roads.roadAngle(taxi.z, 0)) < 0);
  }
});

test('a short handbrake tap starts a sustained slide, then a linked turn banks exactly once', () => {
  const car = createVehicle();
  const drift = createDriftScore();
  car.speed = 24;
  drive(car, 0.4, { throttle: 1, turn: 1, handbrake: true }, wet, drift);
  drive(car, 0.5, { throttle: 1, turn: 1 }, wet, drift);
  assert.ok(car.yaw - car.heading > 0.3);
  assert.match(drift.label, /×1$/);
  drive(car, 0.25, { throttle: 1, turn: -1, handbrake: true }, wet, drift);
  drive(car, 1, { throttle: 1, turn: -1 }, wet, drift);
  assert.ok(car.yaw - car.heading < -0.3);
  assert.match(drift.label, /×2$/);
  assert.ok(drive(car, 1.5, { throttle: 1 }, wet, drift) > 0);
  assert.ok(Math.abs(car.yaw - car.heading) < 0.02);
  assert.equal(drive(car, 1, { throttle: 1 }, wet, drift), 0);
});

test('a collision breaks the chain and glancing contact preserves tangential speed', () => {
  const car = createVehicle();
  const drift = createDriftScore();
  car.speed = 22;
  drive(car, 0.4, { throttle: 1, turn: 1, handbrake: true }, wet, drift);
  drive(car, 0.4, { throttle: 1, turn: 1 }, wet, drift);
  assert.ok(drift.active);
  const tangent = Math.cos(car.heading) * car.speed;
  const impact = resolveContact(car, -1, 0);
  assert.ok(impact > 2.5);
  assert.equal(car.driftWindow, 0);
  assert.ok(Math.abs(Math.cos(car.heading) * car.speed - tangent) < 1e-6);
  assert.equal(resolveContact(car, -1, 0), 0);
  assert.equal(drift.update(1 / 120, car, false), 0);
  assert.equal(drift.active, false);
});

function trafficSimulation() {
  const state = context.createGameState();
  state.session.running = true;
  const audio = { playFX() {} };
  const rewards = {
    passBonus() {},
    cancelDrift() {},
    dent() {
      assert.fail('unexpected impact');
    },
  };
  const races = context.createRaces(state, audio, {}, rewards);
  const { traffic } = context.createTraffic(state, audio, races, rewards);
  function tick() {
    state.session.time += 1 / 30;
    traffic(1 / 30);
  }
  return { ...state, tick, races };
}

test('stopping only offers a race, and enabling traffic never materializes a car nearby', () => {
  const { taxi, session, trafficState, races, tick } = trafficSimulation();
  Object.assign(taxi, { x: -46, z: -5.35, yaw: Math.PI / 2, heading: Math.PI / 2 });
  for (let i = 0; i < 30; i++) tick();
  assert.equal(trafficState.canChallenge, true);
  assert.equal(
    trafficState.cars.some((car) => car[3] === 5),
    false,
  );
  session.trafficOn = false;
  tick();
  assert.equal(trafficState.yieldingCars.size, 0);
  session.trafficOn = true;
  tick();
  assert.ok(trafficState.yieldingCars.size > 0);
  assert.equal(trafficState.cars.length, 0);
  races.challenge();
  tick();
  assert.equal(trafficState.cars.filter((car) => car[3] === 5).length, 1);
});

test('expressway traffic enters beyond view, holds its lanes and leaves passing space', () => {
  const { taxi, trafficState, tick } = trafficSimulation();
  Object.assign(taxi, { z: 512 - 1.67, yaw: Math.PI / 2, heading: Math.PI / 2, speed: 42 });
  const seen = new Map();
  let visible = 0;
  for (let i = 0; i < 450; i++) {
    taxi.x += taxi.speed / 30;
    tick();
    visible = Math.max(visible, trafficState.cars.length);
    for (const car of trafficState.yieldingCars.values()) {
      const last = seen.get(car);
      if (!last) {
        assert.ok(Math.hypot(car.x - taxi.x, car.z - taxi.z) > 166);
      } else {
        assert.equal(car.lane, last.lane);
        assert.ok((car.pos - last.pos) * car.side >= 0);
        assert.ok(Math.hypot(car.x - last.x, car.z - last.z) < 1);
      }
      if (car.dir && car.line === 4) assert.ok(Math.abs(car.z - 512) > 3.34);
      seen.set(car, { x: car.x, z: car.z, pos: car.pos, lane: car.lane });
    }
  }
  assert.ok(visible > 0);
});

test('a driver waiting on green lets the player cross before pulling out', () => {
  const { taxi, trafficState, tick } = trafficSimulation();
  Object.assign(taxi, { x: -80, z: -5, yaw: Math.PI / 2, heading: Math.PI / 2, speed: 20 });
  const car = {
    pos: -13,
    x: roads.warp(-13) + 1.88,
    z: -13,
    r: roads.slope(-13),
    h: 0,
    dir: 0,
    side: 1,
    line: 0,
    lane: 1.88,
    prefix: '0_0_1_0',
    trait: 0.1,
    id: 1,
    v: 0,
    pace: 12,
  };
  trafficState.yieldingCars.set('waiting', car);
  for (let i = 0; i < 120; i++) {
    taxi.x += taxi.speed / 30;
    tick();
    assert.equal(car.pos, -13);
  }
  for (let i = 0; i < 60; i++) {
    taxi.x += taxi.speed / 30;
    tick();
  }
  assert.ok(car.v > 2);
});

test('a slower car holds its line when approached from behind and keeps moving onto the bridge', () => {
  const { taxi, trafficState, tick } = trafficSimulation();
  const z = roads.span * 2 + 46;
  const car = {
    pos: z,
    x: roads.warp(z) + 1.88,
    z,
    r: roads.slope(z),
    h: 0,
    dir: 0,
    side: 1,
    line: 0,
    lane: 1.88,
    prefix: '0_0_1_0',
    trait: 0.1,
    id: 1,
    v: 12,
    pace: 12,
  };
  trafficState.yieldingCars.set('leader', car);
  Object.assign(taxi, {
    x: car.x - 16 * Math.sin(car.r),
    z: z - 16 * Math.cos(car.r),
    yaw: car.r,
    heading: car.r,
    speed: 22,
  });
  for (let i = 0; i < 120; i++) {
    tick();
    assert.equal(trafficState.yieldingCars.get('leader'), car);
    assert.ok(Math.abs(car.x - roads.warp(car.z) - 1.88) < 1e-6);
  }
  assert.ok(car.h > 0);
  assert.ok(car.v > 10);
});

test('practice suppresses traffic and ignores the roads and viaduct under the pad', () => {
  const state = trafficSimulation();
  const { taxi, session, trafficState, tick } = state;
  tick();
  session.practice = roads.driftPark(2);
  Object.assign(taxi, { x: 0, z: session.practice.z + 60, speed: 20 });
  session.down.KeyW = 1;
  const driving = context.createDriving(state, { playFX() {} }, {}, { near: [] });
  for (let i = 0; i < 45; i++) {
    driving.update(1 / 30);
    tick();
  }
  assert.equal(session.trafficOn, true);
  assert.equal(trafficState.yieldingCars.size, 0);
  assert.equal(trafficState.canChallenge, false);
  assert.equal(taxi.viaduct, null);
  assert.equal(taxi.elevation, 0);
  assert.ok(taxi.z > session.practice.z + 90);
});
