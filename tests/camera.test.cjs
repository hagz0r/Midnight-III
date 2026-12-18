'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = vm.createContext({});
for (const script of [
  'core/locale',
  'core/math',
  'physics/body',
  'physics/surfaces',
  'physics/transmission',
  'physics/suspension',
  'core/coachwork',
  'physics/contact-mesh',
  'physics/hull',
  'physics/col-reader',
  'physics/vehicle',
  'physics/collision',
  'physics/drift',
  'world/profiles',
  'world/districts',
  'world/roads',
  'core/state',
  'world/climate',
  'render/camera',
  'game/rewards',
  'game/driving',
]) {
  const filename = path.join(__dirname, '../src', script + '.js');
  vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}
const profiles = vm.runInContext('ArtProfiles', context);
const roads = vm.runInContext('Roads', context);

function simulation() {
  const state = context.createGameState();
  const rig = context.createCameraRig(state);
  const { climate } = context.createClimate(state);
  const { dent } = context.createRewards(state, { playFX() {} });
  function step(dt) {
    state.session.time += dt;
    climate(dt);
    rig.update(dt);
    state.session.events.length = 0;
  }
  function advance(seconds, fps = 60) {
    for (let i = 0; i < Math.round(seconds * fps); i++) step(1 / fps);
  }
  step(0);
  return { ...state, step, advance, dent };
}

test('speed bands follow the vehicle limit, with a separate nitro boost and a smooth release', () => {
  const { taxi, camera, advance } = simulation();
  taxi.handling.speedLimit = 40;
  taxi.speed = 14;
  advance(1);
  assert.equal(camera.fov, 0);
  assert.equal(camera.streaks, 0);
  taxi.speed = 22;
  advance(1);
  assert.ok(camera.fov > 0 && camera.fov < 0.05 && camera.streaks < 0.1);
  taxi.speed = 31;
  advance(1);
  assert.ok(camera.tunnel > 0.3 && camera.tunnel < 0.6);
  taxi.speed = 40;
  advance(1);
  assert.ok(camera.tunnel > 0.99 && camera.fov > 0.19);
  const fov = camera.fov;
  taxi.boost = 1;
  advance(0.5);
  assert.ok(camera.fov > fov + 0.08);
  taxi.speed = taxi.boost = 0;
  advance(0.4);
  assert.ok(camera.tunnel > 0.05 && camera.tunnel < 0.2);
  advance(0.5);
  assert.ok(camera.tunnel < 0.01 && camera.streaks < 0.01);
});

test('spring response and FOV agree at 30, 60 and 120 fps', () => {
  const values = [30, 60, 120].map((fps) => {
    const { taxi, camera, advance } = simulation();
    taxi.speed = taxi.handling.speedLimit;
    taxi.acceleration = 10;
    advance(0.8, fps);
    taxi.yawRate = 0.9;
    taxi.acceleration = -13;
    advance(0.2, fps);
    assert.ok(camera.surge > 0 && camera.sway < 0);
    return [camera.sway, camera.surge, camera.fov, camera.roll];
  });
  for (const sample of values.slice(1)) {
    sample.forEach((v, i) => assert.ok(Math.abs(v - values[0][i]) < 0.001));
  }
});

test('chase follows the travelled arc, settles on exit and resets after teleporting', () => {
  function corner(fps, direction, mode) {
    const { taxi, camera, advance, step } = simulation();
    camera.mode = mode;
    taxi.speed = 25;
    const yawRate = direction * 0.65;
    for (let i = 1; i <= fps; i++) {
      taxi.yaw = taxi.heading = (yawRate * i) / fps;
      taxi.x = ((1 - Math.cos(taxi.yaw)) * taxi.speed) / yawRate;
      taxi.z = (Math.sin(taxi.yaw) * taxi.speed) / yawRate;
      step(1 / fps);
    }
    const lag = direction * (taxi.yaw - camera.camYaw);
    for (let i = 0; i < 2 * fps; i++) {
      taxi.x += (Math.sin(taxi.yaw) * taxi.speed) / fps;
      taxi.z += (Math.cos(taxi.yaw) * taxi.speed) / fps;
      step(1 / fps);
    }
    assert.ok(Math.abs(camera.camYaw - taxi.yaw) < 0.012);
    taxi.x += 2000;
    taxi.yaw = taxi.heading = -1;
    camera.cut = true;
    advance(0.1, fps);
    assert.equal(camera.camYaw, -1);
    return lag;
  }
  const lag = corner(60, 1, 0);
  assert.ok(lag > 0.25 && lag < 0.42);
  for (const fps of [30, 120, 144]) assert.ok(Math.abs(corner(fps, -1, 0) - lag) < 0.01);
  assert.ok(corner(60, 1, 2) < lag);
  assert.equal(corner(60, 1, 3), 0);
});

test('all chase views clear angled walls and keep the rear bumper in frame', () => {
  for (const mode of [0, 1, 2]) {
    const { camera, taxi, advance } = simulation();
    camera.mode = mode;
    const angle = 0.67;
    const s = Math.sin(angle), c = Math.cos(angle);
    taxi.yaw = taxi.heading = angle;
    camera.cut = true;
    advance(2);
    const wall = { x: taxi.x - 5 * s, z: taxi.z - 5 * c, r: angle, hw: 12, hl: 1.5 };
    for (const aspect of [16 / 9, 9 / 16]) {
      const { eye, fw, rt, up, zoom } = context.cameraView(camera, taxi, 1, 0, aspect, [{ fixtures: [wall] }]);
      assert.ok((taxi.x - eye[0]) * s + (taxi.z - eye[2]) * c < 3.5);
      for (const side of [-1, 1]) {
        const x = side * taxi.handling.width / 2;
        const z = -taxi.handling.length / 2;
        const bumper = [taxi.x + c * x + s * z - eye[0], 0.3 - eye[1], taxi.z - s * x + c * z - eye[2]];
        const dot = (axis) => bumper.reduce((sum, value, i) => sum + value * axis[i], 0);
        assert.ok(Math.abs(dot(up)) * zoom < dot(fw));
        assert.ok(Math.abs(dot(rt)) * zoom < dot(fw) * aspect);
      }
    }
  }
});

test('the camera slides along an alley wall and recovers gradually until a camera cut', () => {
  const { camera, taxi, step } = simulation();
  const wall = { x: taxi.x - 2.2, z: taxi.z, r: 0, hw: 1, hl: 16 };
  const view = (fixtures) => context.cameraView(camera, taxi, 1, 0, 16 / 9, [{ fixtures }]);
  const initial = view([]);
  assert.deepEqual(view([wall]), initial);
  camera.drag = true;
  let previous = initial;
  for (let frame = 1; frame <= 45; frame++) {
    camera.view = frame / 30;
    step(1 / 60);
    const current = view([wall]);
    assert.ok(current.eye[0] > wall.x + wall.hw);
    assert.ok(Math.abs(current.pitch - previous.pitch) < 0.06);
    previous = current;
  }
  step(1 / 60);
  const recovery = view([]);
  const open = context.cameraView(camera, taxi, 1, 0, 16 / 9);
  assert.ok(open.pitch < recovery.pitch && recovery.pitch < previous.pitch);
  camera.cut = true;
  step(0);
  assert.deepEqual(view([]), open);
});

test('posts and low rails keep chase steady, and wall avoidance only affects external driving views', () => {
  const { camera, taxi } = simulation();
  const view = (fixtures) => context.cameraView(camera, taxi, 1, 0, 16 / 9, [{ fixtures }]);
  const wall = { x: taxi.x, z: taxi.z - 5, r: 0, hw: 7, hl: 1 };
  const initial = view([]);
  assert.deepEqual(view([{ ...wall, top: 1.2 }, { ...wall, hw: 0.16 }]), initial);
  camera.mode = 3;
  const cockpit = view([]);
  assert.deepEqual(view([wall]), cockpit);
  context.$ = () => ({ value: '38' });
  camera.shooting = true;
  try {
    const photo = view([]);
    assert.deepEqual(view([wall]), photo);
  } finally {
    delete context.$;
  }
});

test('strong shake uses contact direction, severity, blink timing and cooldown', () => {
  function peak(speed, x, z) {
    const sim = simulation();
    sim.art.options.strongShake = true;
    sim.dent(speed, x, z);
    sim.step(0);
    sim.step(0.067);
    return sim;
  }
  const degrees = 180 / Math.PI;
  const left = peak(23, 1, 0),
    right = peak(23, -1, 0);
  assert.ok(left.camera.roll * degrees > 4 && left.camera.roll * degrees <= 6);
  assert.equal(left.camera.roll, -right.camera.roll);
  assert.equal(left.camera.sway, -right.camera.sway);
  assert.ok(peak(4, 1, 0).camera.roll * degrees <= 0.8);
  const medium = peak(11, 1, 0).camera;
  assert.ok(medium.roll * degrees > 1.5 && medium.roll * degrees < 3);
  assert.ok(medium.blink > 0 && medium.blink < 0.5);
  const front = peak(22, 0, -1);
  assert.ok(front.camera.nod > 0.05 && front.camera.surge > 0.4 && front.camera.blink > 0.8);
  front.dent(27, -1, 0);
  assert.equal(front.session.events.length, 0);
  front.advance(0.25);
  assert.equal(front.camera.blink, 0);
  front.advance(0.45);
  assert.equal(front.camera.impact, 0);
  assert.equal(Math.abs(front.camera.roll), 0);
  front.dent(10, -1, 0);
  assert.equal(front.session.events.length, 1);
});

test('a head-on crash and glancing contacts reach the camera through the driving loop', () => {
  for (const side of [-1, 0, 1]) {
    const sim = simulation();
    const { taxi, session } = sim;
    taxi.speed = 32;
    taxi.heading = side * 0.51;
    const wall = side ? { x: side * 2.15, z: 0, r: 0, hw: 1, hl: 9 } : { x: 0, z: 4, r: 0, hw: 9, hl: 1 };
    const city = { near: [{ X: 0, Z: 0, fixtures: [wall] }] };
    const driving = context.createDriving(sim, { playFX() {} }, sim, city);
    driving.update(1 / 25);
    assert.equal(session.events.length, 1);
    const contact = session.events[0];
    assert.equal(contact.type, 'impact');
    assert.ok(contact.impulse > 10);
    sim.step(0);
    sim.step(0.067);
    if (side) {
      assert.equal(Math.sign(sim.camera.roll), -side);
      assert.equal(Math.sign(taxi.leanV), -side);
      assert.ok(taxi.speed > 20);
    } else {
      assert.ok(sim.camera.surge > 0.1 && sim.camera.surge < 0.25 && sim.camera.blink > 0.75);
      assert.ok(taxi.pitchV < 0);
      assert.ok(Math.abs(taxi.speed) < 1);
      driving.update(1 / 25);
      assert.ok(taxi.speed < 0);
      assert.equal(session.events.length, 0);
    }
  }
});

test('reduced motion limits speed effects and removes shake and blink independently of blood', () => {
  const { art, camera, taxi, dent, advance } = simulation();
  assert.equal(art.options.blood, false);
  art.options.reducedMotion = true;
  taxi.speed = taxi.handling.speedLimit;
  taxi.boost = 1;
  dent(24, 1, 0);
  advance(0.1);
  assert.equal(camera.blink, 0);
  assert.equal(Math.abs(camera.lift), 0);
  assert.ok(camera.tunnel <= 0.15 && camera.fov < 0.05 && Math.abs(camera.roll) < 0.01);
  art.options.reducedMotion = false;
  art.options.strongShake = true;
  art.options.blink = false;
  advance(0.7);
  dent(24, 1, 0);
  advance(0.1);
  assert.equal(camera.blink, 0);
  assert.ok(Math.abs(camera.roll) > 0.08);
});

test('a steady road keeps the horizon stable, including saved strong-shake profiles', () => {
  for (const mode of [0, 1, 2, 3]) {
    const { art, camera, taxi, step, advance } = simulation();
    assert.equal(art.options.strongShake, false);
    camera.mode = mode;
    taxi.speed = taxi.handling.speedLimit;
    taxi.engineRPM = 6400;
    taxi.curbLevel = 1;
    for (const strong of [false, true]) {
      art.options.strongShake = strong;
      advance(2);
      let previous;
      for (let frame = 0; frame < 120; frame++) {
        taxi.pitchCar = 0.025 * Math.sin(frame * 1.2);
        step(1 / 60);
        const { pitch, zoom } = context.cameraView(camera, taxi, 1, 0, 16 / 9);
        const horizon = 540 * Math.tan(pitch) * zoom;
        if (previous !== undefined) assert.ok(Math.abs(horizon - previous) < 1);
        previous = horizon;
      }
    }
  }
});

test('each district reaches its own profile in 1.5 s, including interrupted transitions', () => {
  const { art, weather, taxi, advance, step } = simulation();
  for (let i = 1; i <= 8; i++) {
    taxi.z = i * roads.span;
    taxi.x = roads.warp(taxi.z);
    const index = i % 8;
    advance(0.75);
    assert.ok(Math.abs(weather.weights[index] - 0.5) < 0.00001);
    advance(0.75);
    assert.equal(weather.weights[index], 1);
    for (const [key, owner] of Object.entries(profiles.exclusive)) {
      assert.equal(weather.profile[key], owner === index ? art.profiles[index][key] : 0);
    }
  }
  for (let i = 0; i < 180; i++) {
    step(0.25);
    assert.ok(weather.rain > 0 && weather.snow === 0);
  }
  art.preview = { region: 4, speed: 0, turn: 0, nitro: false };
  advance(0.5);
  art.preview.region = 5;
  advance(0.45);
  assert.ok(Math.abs(weather.weights.reduce((a, b) => a + b) - 1) < 1e-6);
  advance(1.1);
  assert.equal(weather.mono, 1);
  assert.equal(weather.snow + weather.rain, 0);
  assert.equal(weather.region, 0);
  assert.equal(weather.wetRoad, roads.wetness[0]);
  assert.equal(weather.icyRoad, 0);
});

test('JSON round-trip preserves settings and rejects malformed profiles before replacement', () => {
  const art = profiles.create();
  art.profiles[2].astigmatism = 1.65;
  art.options.quality = 'low';
  art.preview = { region: 2 };
  const json = profiles.encode(art);
  const saved = profiles.decode(json);
  assert.equal(saved.preview, null);
  assert.equal(profiles.encode(saved), json);
  for (const invalid of [
    'null',
    '{}',
    json.replace('1.65', '-1'),
    json.replace('"low"', '"constructor"'),
    json.replace('"blur": true', '"blur": 1'),
  ]) {
    assert.throws(() => profiles.decode(invalid));
  }
});
