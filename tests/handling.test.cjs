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
  assert.ok(Math.abs(Math.cos(car.heading) * car.speed - tangent) < 1e-6);
  assert.equal(resolveContact(car, -1, 0), 0);
  assert.equal(drift.update(1 / 120, car, false), 0);
  assert.equal(drift.active, false);
});
