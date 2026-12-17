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
  'physics/body',
  'physics/transmission',
  'physics/suspension',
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
const { createVehicle, step, resetMotion, stepSeconds } = vm.runInContext('VehiclePhysics', context);
const roads = vm.runInContext('Roads', context);
const { createDriftScore, resolveContact } = context;
const dry = { rain: 0, ice: 0, grade: 0, curb: 0 };
const wet = { ...dry, rain: 1 };

function drive(car, seconds, inputs, surface = dry, drift) {
  const controls = { throttle: 0, reverse: 0, turn: 0, nitro: false, handbrake: false, ...inputs };
  let earned = 0;
  for (let i = 0; i < Math.round(seconds / stepSeconds); i++) {
    Object.assign(car, step(car, controls, surface, stepSeconds));
    if (drift) earned += drift.update(stepSeconds, car, true);
  }
  return earned;
}

function close(actual, expected, tolerance = 1e-5) {
  assert.ok(Math.abs(actual - expected) < tolerance, `expected ${expected} ± ${tolerance}, got ${actual}`);
}

test('the taxi gearbox derives five speed bands from drag, with separate downshifts and reverse', () => {
  const car = createVehicle();
  const { ratios, speedLimit, reverseLimit } = car.handling;
  assert.equal(ratios.length, 6);
  close(speedLimit, 40.200048);
  close(reverseLimit, 10.050012);
  close(ratios[2].up, 16.0802604);
  car.speed = 16.1;
  drive(car, stepSeconds, { throttle: 1 });
  assert.equal(car.gear, 3);
  assert.equal(car.driveLoad, 0);
  assert.equal(car.revs, 0);
  car.speed = 15;
  drive(car, stepSeconds, {});
  assert.equal(car.gear, 3);
  car.speed = 14;
  drive(car, stepSeconds, {});
  assert.equal(car.gear, 2);
  drive(car, 20, { throttle: 1 });
  assert.equal(car.gear, 5);
  // The last wheel impulses can carry the car past the cutoff for one frame.
  assert.ok(Math.abs(car.speed - speedLimit) <= 2 * car.handling.wheelAcceleration * 0.4 * 50 * 2);
});

// Recorded with a standalone float C++ harness using GTA Reversed 7beed6d's
// transmission, springs, ProcessWheel and CPhysical with Midnight III's wheel rays.
test('TAXI launch follows the reference inertia and gear sequence at two ticks per frame', () => {
  const car = createVehicle();
  for (const [frames, gear, speed, distance, load] of [
    [1, 1, 0.007296, 0.000590852, 0.015],
    [9, 1, 1.95773184, 0.330395073, 0.60742116],
    [40, 2, 13.2307768, 13.2778625, 0.78011167],
    [50, 3, 22.2515163, 49.7970734, 0.827255964],
    [50, 4, 27.6512318, 100.218681, 0.892889857],
  ]) {
    drive(car, frames * stepSeconds, { throttle: 1 }, wet);
    assert.equal(car.gear, gear);
    close(car.speed, speed, 0.00005);
    close(car.z, distance, 0.0001);
    close(car.driveLoad, load);
  }
});

test('reverse input brakes above 0.5 m/s and ice extends braking distance', () => {
  function stopDistance(surface) {
    const car = createVehicle();
    car.speed = 25;
    for (let i = 0; i < 80 && car.speed >= 0.5; i++) {
      drive(car, stepSeconds, { reverse: 1 }, surface);
      assert.equal(car.brake, 1);
      assert.equal(car.pedal, 0);
    }
    assert.ok(car.speed >= 0 && car.speed < 0.5);
    const distance = car.z;
    drive(car, stepSeconds, { reverse: 1 }, surface);
    assert.equal(car.pedal, -1);
    assert.equal(car.gear, 1);
    drive(car, 0.5, { reverse: 1 }, surface);
    assert.ok(car.speed < 0 && car.gear === 0);
    drive(car, 1, { throttle: 1 }, surface);
    assert.ok(car.speed > 0 && car.gear > 0);
    return distance;
  }
  const asphalt = stopDistance(dry);
  const rain = stopDistance(wet);
  const ice = stopDistance({ ...dry, ice: 1 });
  assert.ok(asphalt < rain && rain < ice);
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
  assert.ok(slow.steerAngle > fast.steerAngle * 3);
  assert.ok(slow.yaw > fast.yaw);
  assert.equal(drift.active, false);
});

test('keyboard steering builds progressively and releases without starting a drift', () => {
  const car = createVehicle();
  car.speed = 18;
  drive(car, 0.15, { throttle: 1, turn: 1 }, wet);
  close(car.steer, 1 - 0.6 ** 4);
  assert.ok(car.yaw > 0.025);
  drive(car, 0.85, { throttle: 1, turn: 1 }, wet);
  close(car.yaw, 0.889320791);
  close(car.heading, 0.988456845);
  close(car.lean, 0.0208476614);
  close(car.pitchCar, -0.00457980623);
  drive(car, 0.45, { throttle: 1 }, wet);
  assert.ok(Math.abs(car.yawRate) < 0.08 && car.sliding < 0.01);
});

test('a keyboard nudge trims the course without carrying on into a full turn', () => {
  for (const speed of [18, 30, 39]) {
    for (const turn of [-1, 1]) {
      const car = createVehicle();
      car.speed = speed;
      drive(car, 0.125, { turn, throttle: 1 }, wet);
      drive(car, 0.5, { throttle: 1 }, wet);
      const degrees = (turn * car.heading * 180) / Math.PI;
      assert.ok(degrees > 1 && degrees < 5);
      assert.ok(Math.abs(car.yawRate) < 0.01);
    }
  }
});

test('one second of steering reproduces the wet-road C++ trajectory at speed and under nitro', () => {
  // The chase camera includes the pitch impulse on the first upshift. The cockpit skips it.
  for (const [kmh, turn, nitro, camera, x, z, yaw, heading, speed] of [
    [80, 1, false, 0, 7.69052744, 20.5206089, 0.722875237, 0.772585571, 23.20158],
    [110, 1, false, 0, 7.54777718, 29.1175365, 0.542994678, 0.566467464, 30.6739979],
    [140, 1, false, 0, 8.47584152, 37.3223038, 0.465649068, 0.476448655, 38.7619286],
    [80, 1, false, 3, 8.17545223, 20.2427483, 0.755847394, 0.805700719, 23.1651955],
    [110, 1, false, 3, 8.59519958, 28.7205353, 0.590925574, 0.614154577, 30.6460419],
    [110, -1, false, 3, -8.59434128, 28.7207546, -0.590940356, -0.614174247, 30.6460381],
    [140, 1, false, 3, 9.09265423, 37.142643, 0.486102521, 0.496843457, 38.7572784],
    [140, 1, true, 3, 8.80951881, 38.0174942, 0.440256774, 0.448569387, 40.2304497],
  ]) {
    const state = context.createGameState();
    const { taxi, session } = state;
    session.practice = roads.driftPark(0);
    taxi.speed = kmh / 3.6;
    state.camera.mode = camera;
    session.down = { KeyW: 1, KeyD: +(turn > 0), KeyA: +(turn < 0), ShiftLeft: +nitro };
    const driving = context.createDriving(state, { playFX() {} }, {}, { near: [] });
    for (let i = 0; i < 60; i++) driving.update(1 / 60);
    close(taxi.x, x, 0.00005);
    close(taxi.z, z, 0.00005);
    close(taxi.yaw, yaw);
    close(taxi.heading, heading);
    close(taxi.speed, speed, 0.00005);
  }
});

test('wet braking locks the front then the rear, with steering restored when the brake releases', () => {
  const car = createVehicle();
  car.speed = 30;
  const brake = { reverse: 1, turn: 1 };
  drive(car, stepSeconds, brake, wet);
  close(car.speed, 28.7621384);
  close(car.steerAngle, 0.0257791113);
  assert.deepEqual(
    Array.from(car.wheels, (w) => w.state),
    ['locked', 'locked', 'rolling', 'rolling'],
  );
  drive(car, stepSeconds, brake, wet);
  assert.ok(car.wheels.every((w) => w.state === 'locked'));
  drive(car, 13 * stepSeconds, brake, wet);
  close(car.speed, 15.9168377, 0.00005);
  close(car.heading, -0.0000921831);
  drive(car, 10 * stepSeconds, { throttle: 1, turn: 1 }, wet);
  close(car.heading, 0.369027764);
  close(car.yaw, 0.259898931);
});

test('front-wheel thrust, handbrake and suspension contact act on individual tires', () => {
  const car = createVehicle();
  drive(car, 0.48, { throttle: 1, nitro: true }, wet);
  const [left, right, rearLeft, rearRight] = car.wheels;
  assert.equal(left.state, 'spinning');
  assert.equal(right.state, 'spinning');
  assert.equal(rearLeft.state, 'rolling');
  assert.equal(rearRight.slip, 0);
  assert.ok(left.slip > 0.8);
  car.speed = 20;
  drive(car, 0.15, { throttle: 1, handbrake: true }, wet);
  assert.equal(rearLeft.state, 'locked');
  assert.equal(rearRight.state, 'locked');
  assert.notEqual(left.state, 'locked');
  left.ground = -0.5;
  drive(car, stepSeconds, { throttle: 1 }, wet);
  assert.equal(left.count, 2);
  assert.equal(left.load, 0);
  assert.equal(car.contacts, 4);
  drive(car, stepSeconds, { throttle: 1 }, wet);
  assert.equal(left.state, 'air');
  assert.equal(car.contacts, 3);
  assert.ok(right.load > 0);
  resetMotion(car);
  assert.ok(car.wheels.every((wheel) => wheel.state === 'rolling' && wheel.slip === 0 && wheel.ground === 0));
  assert.equal(car.tireSlip, 0);
});

test('airborne wheels lose thrust before their contact counters expire, then free-rev', () => {
  const car = createVehicle();
  car.spring = 1;
  drive(car, stepSeconds, { throttle: 1 });
  close(car.speed, 0);
  close(car.heaveV, -0.8 * (1 - 0.016 * 0.0011) ** 2);
  assert.equal(car.contacts, 4);
  assert.ok(car.wheels.every((wheel) => !wheel.load));
  const fraction = car.revs;
  drive(car, stepSeconds, { throttle: 1 });
  assert.equal(car.contacts, 0);
  close(car.speed, 0);
  close(car.driveLoad, 0.1);
  close(car.revs, fraction + 0.02);
  drive(car, 1, { throttle: 1 });
  assert.equal(car.contacts, 4);
  assert.ok(car.speed > 0);
});

test('a handbrake tap between frames is consumed once and does not latch a drift angle', () => {
  const state = context.createGameState();
  const { taxi, session } = state;
  session.practice = roads.driftPark(0);
  taxi.speed = 20;
  session.down = { KeyW: 1, KeyD: 1, handbrakeTap: true };
  const driving = context.createDriving(state, { playFX() {} }, {}, { near: [] });
  driving.update(stepSeconds / 2);
  assert.equal(session.down.handbrakeTap, true);
  driving.update(stepSeconds / 2);
  assert.equal(taxi.brake, 1);
  assert.equal(taxi.wheels[2].state, 'locked');
  for (let i = 0; i < 16; i++) driving.update(1 / 30);
  assert.equal(taxi.brake, 0);
  assert.ok(taxi.speed > 18 && taxi.sliding < 0.01);
});

test('render interpolation samples a separate pose and leaves the next suspension step intact', () => {
  const state = context.createGameState();
  const { taxi, session } = state;
  session.practice = roads.driftPark(0);
  taxi.speed = 20;
  session.down = { KeyW: 1, KeyD: 1 };
  const driving = context.createDriving(state, { playFX() {} }, {}, { near: [] });
  driving.update(1.5 * stepSeconds);
  const before = JSON.stringify(taxi);
  driving.sampleView(false);
  close(driving.view.z, taxi.z / 2);
  close(driving.view.yaw, taxi.yaw / 2);
  assert.notEqual(driving.view.wheels[0].point, taxi.wheels[0].point);
  assert.equal(JSON.stringify(taxi), before);
  driving.sampleView(true);
  assert.equal(driving.view.z, taxi.z);
});

test('a timed turn with handbrake follows the same path at 30, 60, 120 and 144 Hz', () => {
  function run(fps) {
    const state = context.createGameState();
    const { taxi, session } = state;
    session.practice = roads.driftPark(0);
    state.weather.wetRoad = 1;
    const driving = context.createDriving(state, { playFX() {} }, {}, { near: [] });
    session.down.KeyW = 1;
    for (let frame = 0; frame < 6 * fps; frame++) {
      session.down.KeyD = Number(frame >= 4 * fps && frame < 5 * fps);
      session.down.Space = frame >= (13 * fps) / 3 && frame < 5 * fps;
      driving.update(1 / fps);
    }
    return [taxi.x, taxi.z, taxi.speed, taxi.yaw, taxi.heading];
  }
  const expected = run(120);
  for (const fps of [30, 60, 144]) assert.deepEqual(run(fps), expected);
});

test('entry speed and time on the handbrake determine the slide, and front drive pulls it straight', () => {
  function corner(speed, duration) {
    const car = createVehicle();
    car.speed = speed;
    drive(car, 0.35, { throttle: 1, turn: 1 }, wet);
    drive(car, duration, { throttle: 1, turn: 1, handbrake: true }, wet);
    const angle = car.yaw - car.heading;
    drive(car, 1.8, { throttle: 1 }, wet);
    assert.ok(Math.abs(car.yaw - car.heading) < 0.02 && car.tireSlip < 0.01);
    return angle;
  }
  const wide = corner(26, 0.9);
  assert.ok(wide > 0.4);
  assert.ok(corner(26, 0.2) < wide / 2);
  assert.ok(corner(20, 0.9) < wide);
});

function driveStraight(z, yaw, offset, viaduct, dt) {
  const state = context.createGameState();
  const { taxi } = state;
  Object.assign(taxi, { x: roads.warp(z) + offset, z, yaw, heading: yaw, speed: 15, gear: 2, viaduct });
  state.session.down.KeyW = 1;
  const driving = context.createDriving(state, { playFX() {} }, { dent() {} }, { near: [] });
  driving.update(dt);
  return taxi;
}

test('throttle alone keeps the chosen course across streets, bends and the viaduct', () => {
  for (const [z, viaduct] of [
    [0, null],
    [37, null],
    [2 * roads.span + 165, 0],
  ]) {
    const yaw = (z === 0 ? Math.PI / 2 : roads.roadAngle(z, 0)) + 0.07;
    const taxi = driveStraight(z, yaw, 0, viaduct, 0.35);
    if (viaduct === null) assert.ok(taxi.speed > 15);
    else assert.ok(taxi.pitchCar > 0 && taxi.heaveV > 0 && taxi.speed < 15);
    assert.equal(taxi.steer, 0);
    assert.equal(taxi.steerAngle, 0);
    // The asymmetric wheel projection and the bridge normal can impart a small torque.
    close(taxi.yaw, yaw, viaduct === null ? 0.00002 : 0.01);
    close(taxi.heading, yaw, viaduct === null ? 0.00002 : 0.01);
  }
});

test('the front springs compress before the rear ones as the taxi climbs a curb', () => {
  const entering = driveStraight(45, Math.PI / 2, 6.65, null, 2 * stepSeconds);
  for (const wheel of entering.wheels) {
    if (wheel.front) {
      assert.ok(wheel.curb > 0.9 && wheel.compression > wheel.rest);
    } else {
      assert.equal(wheel.curb, 0);
    }
  }
  assert.ok(entering.pitchCar > 0.01 && entering.heaveV > 0);
  assert.ok(entering.spring < 0);
  const settled = driveStraight(45, Math.PI / 2, 6.65, null, 1);
  assert.ok(settled.wheels.every((wheel) => wheel.curb === 1));
  assert.ok(Math.abs(settled.spring) < 0.01 && Math.abs(settled.pitchCar) < 0.01);
});

test('a bridge rail deflects velocity without steering the body along the road', () => {
  const z = 2 * roads.span + 165;
  for (const side of [-1, 1]) {
    const yaw = roads.roadAngle(z, 0) + side * 0.4;
    const taxi = driveStraight(z, yaw, side * 6.18, 0, stepSeconds);
    assert.ok(Math.abs(taxi.x - roads.warp(taxi.z)) <= 6.18 + 1e-9);
    assert.equal(taxi.steerAngle, 0);
    close(taxi.yaw, yaw, 0.002);
    assert.ok(side * (taxi.heading - roads.roadAngle(taxi.z, 0)) < 0);
  }
});

test('two opposite handbrake turns multiply a clean drift and bank exactly once', () => {
  const car = createVehicle();
  const drift = createDriftScore();
  car.speed = 30;
  drive(car, 0.35, { throttle: 1, turn: 1 }, wet, drift);
  drive(car, 0.65, { throttle: 1, turn: 1, handbrake: true }, wet, drift);
  drive(car, 0.3, { throttle: 1 }, wet, drift);
  assert.ok(car.yaw - car.heading > 0.3);
  assert.match(drift.label, /×1$/);
  drive(car, 0.45, { throttle: 1, turn: -1 }, wet, drift);
  drive(car, 0.75, { throttle: 1, turn: -1, handbrake: true }, wet, drift);
  assert.ok(car.yaw - car.heading < -0.2);
  assert.match(drift.label, /×2$/);
  assert.ok(drive(car, 1.5, { throttle: 1 }, wet, drift) > 0);
  assert.ok(Math.abs(car.yaw - car.heading) < 0.02);
  assert.equal(drive(car, 1, { throttle: 1 }, wet, drift), 0);
});

test('a collision breaks the chain and defers the wall friction impulse to the next frame', () => {
  const car = createVehicle();
  const drift = createDriftScore();
  car.speed = 26;
  drive(car, 0.35, { throttle: 1, turn: 1 }, wet, drift);
  drive(car, 0.75, { throttle: 1, turn: 1, handbrake: true }, wet, drift);
  assert.ok(drift.active);
  const tangent = Math.cos(car.heading) * car.speed;
  const impact = resolveContact(car, -1, 0);
  assert.ok(impact > 2.5);
  assert.ok(Math.abs(Math.cos(car.heading) * car.speed - tangent) < 1e-6);
  assert.equal(resolveContact(car, -1, 0), 0);
  assert.equal(drift.update(1 / 120, car, false), 0);
  assert.equal(drift.active, false);
  assert.ok(car.friction.move[1] * tangent < 0);
  drive(car, stepSeconds, {});
  assert.equal(car.friction, null);
  assert.ok(Math.abs(Math.cos(car.heading) * car.speed) < Math.abs(tangent));
});

test('an off-centre impact transfers momentum to yaw on the struck side', () => {
  for (const side of [-1, 1]) {
    const car = createVehicle();
    car.speed = 20;
    const post = { x: 0.8 * side, z: 3, r: 0, hw: 0.25, hl: 0.25 };
    const [, nx, nz, arm] = context.penetration({ x: 0, z: 0, r: 0 }, post);
    assert.equal(resolveContact(car, nx, nz, arm), 20);
    assert.equal(Math.sign(car.yawRate), side);
    assert.ok(car.speed > 0 && car.speed < 20);
    assert.equal(resolveContact(car, nx, nz, arm), 0);
  }
});

test('a rear-end impact transfers momentum along the lane and separates the cars', () => {
  const car = createVehicle();
  car.speed = 25;
  const other = { x: 0, z: 5.5, r: 0, v: 10, id: 1 };
  const [, nx, nz, arm] = context.penetration({ x: 0, z: 0, r: 0 }, other);
  assert.equal(resolveContact(car, nx, nz, arm, other), 15);
  assert.ok(Math.abs(car.speed + other.v - 35) < 1e-6);
  const bumperArm = 0.72 - 0.25 - 0.35;
  const impulse = (1.05 * 15) / (2 / 1450 + bumperArm ** 2 / 4056.4);
  close(other.v, 10 + impulse / 1450);
  close(car.pitchV, -(impulse * (0.8 * (0.72 - 0.35) - 0.25)) / 4056.4);
  close(car.yawRate, 0);
  assert.equal(resolveContact(car, nx, nz, arm, other), 0);
});

test('an oncoming car can stop on impact without reversing into the queue', () => {
  const car = createVehicle();
  car.speed = 25;
  const other = { r: Math.PI, v: 10, id: 1 };
  assert.equal(resolveContact(car, 0, -1, 0, other), 35);
  assert.equal(other.v, 0);
  assert.ok(car.speed < 0);
  assert.equal(resolveContact(car, 0, -1, 0, other), 0);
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
