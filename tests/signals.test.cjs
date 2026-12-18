'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = vm.createContext({});
for (const script of ['core/math', 'world/roads', 'physics/body', 'game/traffic-driver', 'game/traffic']) {
  const filename = path.resolve(__dirname, '../src', script + '.js');
  vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}
const { greenSignal, TrafficDriver } = vm.runInContext('({ greenSignal, TrafficDriver })', context);

test('the first fare holds the cross traffic at every crossing on the movie strip', () => {
  for (let time = 0; time < 18; time += 0.1) {
    for (let i = 0; i <= 3; i++) {
      assert.equal(greenSignal(time, i, 0, true, true), true);
      assert.equal(greenSignal(time, i, 0, false, true), false);
    }
  }
  assert.equal(greenSignal(1, 0, 0, true, false), false);
  assert.equal(greenSignal(10, 0, 0, true, false), true);
  assert.equal(greenSignal(8, 0, 17, true, true), false);
});

test('highway priority lengthens the green phase without giving crossing traffic a simultaneous green', () => {
  for (const [i, j] of [[4, 0], [0, 4], [4, 4], [0, 0]]) {
    let vertical = 0, horizontal = 0, clear = 0;
    for (let tick = 0; tick < 180; tick++) {
      const north = greenSignal(tick / 10, i, j, false, false);
      const east = greenSignal(tick / 10, i, j, true, false);
      assert.ok(!(north && east));
      vertical += Number(north);
      horizontal += Number(east);
      clear += Number(!north && !east);
    }
    assert.ok(clear >= 14);
    assert.ok(Math.min(vertical, horizontal) >= 45);
    if (i === j) assert.ok(Math.abs(horizontal - vertical) < 10);
    else if (i === 4) assert.ok(vertical > horizontal);
    else assert.ok(horizontal > vertical);
  }
});

test('repeated contact triggers a short reverse only with clearance, even with stale wheel speed', () => {
  const car = {
    x: 0, z: 0, yaw: 0, pos: 0, side: 1, pitchCar: 0, heaveV: 0,
    pace: 10, speed: 0, travelSpeed: 0, trait: 0.1,
    contactAge: Infinity, stuckTime: 0, reverseTime: 0,
  };
  const lane = (_, pos) => ({ x: 0, z: pos, r: 0 });
  const follow = (clear) => TrafficDriver.follow(car, 0, lane, 0.04, () => clear);
  for (let i = 0; i < 80; i++) assert.ok(follow(true).throttle >= 0);
  for (let i = 0; i < 80; i++) {
    car.contactAge = 0;
    assert.ok(follow(false).throttle >= 0);
  }
  car.speed = 14;
  for (let i = 0; i < 48 && car.reverseTime <= 0; i++) {
    car.contactAge = 0;
    follow(true);
  }
  assert.ok(car.reverseTime > 0);
  car.speed = 0;
  assert.ok(follow(true).throttle < 0);
  assert.ok(follow(false).throttle >= 0);
});
