'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function controller() {
  const session = { running: true };
  const trip = {};
  const camera = {};
  const events = [];
  const listeners = {};
  const pad = {
    index: 1, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 16 }, () => ({ value: 0, pressed: false })),
  };
  const document = {
    body: { classList: { toggle() {} } },
    hasFocus: () => true,
  };
  const elements = {};
  function button(id) {
    return elements[id] = {
      id,
      dataset: {},
      querySelector: () => null,
      querySelectorAll: () => [],
      getClientRects: () => [{}],
      scrollIntoView() {},
      focus() { document.activeElement = this; },
      click() { events.push(id); },
    };
  }
  for (const id of ['splash', 'start', 'free', 'menu', 'chart', 'director', 'ending', 'afterEnding']) button(id);
  elements.menu.hidden = elements.chart.hidden = true;
  elements.splash.querySelectorAll = () => [elements.start, elements.free];
  elements.ending.querySelectorAll = () => [elements.afterEnding];
  const navigator = { getGamepads: () => [null, pad.connected ? pad : null] };
  const context = vm.createContext({
    navigator, performance, document, Event,
    $: (id) => elements[id],
    addEventListener(type, handler) { listeners[type] = handler; },
    KeyboardEvent: class {
      constructor(type, { code }) { this.code = code; this.type = type; }
    },
    dispatchEvent(event) {
      if (event.type !== 'keydown') return;
      listeners.keydown(event);
      events.push(event.code);
    },
  });
  for (const script of ['core/math', 'ui/gamepad']) {
    const filename = path.resolve(__dirname, '../src', script + '.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
  }
  const poll = context.createGamepad(
    { session, trip, camera },
    { jumpRequest: () => events.push('jump'), rewind: () => events.push('rewind') },
    { choose: (choice) => events.push(choice) },
    { run: () => events.push('run'), togglePause: () => events.push('pause') },
  );
  function hold(...held) {
    pad.buttons.forEach((value, i) => { value.pressed = held.includes(i); });
    poll();
  }
  const feedback = (...queue) => context.gamepadFeedback({ ...session, events: queue });
  return { pad, poll, hold, session, trip, events, document, elements, listeners, navigator, button, feedback };
}

test('haptics use the strongest cue per frame and respect the vibration setting', () => {
  const { pad, hold, button, feedback } = controller();
  const setting = button('rumble');
  setting.checked = true;
  const pulses = [];
  pad.vibrationActuator = {
    async playEffect(name, options) { pulses.push([name, options]); },
  };
  hold(0);
  const landing = { type: 'landing', clean: true };
  feedback(landing, { type: 'impact', impulse: 45 });
  assert.equal(pulses.length, 1);
  assert.equal(pulses[0][0], 'dual-rumble');
  assert.equal(pulses[0][1].strongMagnitude, 1);
  setting.checked = false;
  feedback(landing);
  assert.equal(pulses.length, 1);
  setting.checked = true;
  pad.vibrationActuator.playEffect = () => { throw Error('Unsupported device'); };
  assert.doesNotThrow(() => feedback(landing));
});

test('analogue sticks and triggers observe dead zones while actions fire on rising edges', () => {
  const { pad, hold, poll, events, session } = controller();
  pad.axes[0] = 0.1;
  pad.buttons[7].value = 0.01;
  poll();
  assert.equal(session.pad.turn, 0);
  assert.equal(session.pad.gas, 0);
  assert.equal(session.padActive, false);
  pad.axes[0] = -0.58;
  pad.axes[2] = 1;
  pad.buttons[7].value = 0.52;
  hold(0, 2, 3);
  poll();
  assert.equal(session.pad.handbrake, true);
  assert.equal(session.pad.nitro, false);
  assert.ok(Math.abs(session.pad.turn + 0.5) < 1e-6);
  assert.equal(session.pad.look, 1);
  assert.ok(Math.abs(session.pad.gas - 0.5) < 1e-6);
  assert.deepEqual(events, ['jump', 'rewind']);
  hold(1);
  assert.equal(session.pad.handbrake, false);
  assert.equal(session.pad.nitro, true);
});

test('dialogue takes priority over camera and radio without repeating held choices', () => {
  const { hold, poll, trip, session, events, listeners } = controller();
  trip.riding = true;
  trip.order = { question: 'Кому?', choice: null };
  hold(4);
  trip.order.choice = 0;
  poll();
  hold();
  hold(4);
  hold(5);
  hold(8);
  hold(9);
  assert.deepEqual(events, [0, 'KeyC', 'KeyN', 'Tab', 'Escape']);
  assert.equal(session.padActive, true);
  listeners.keydown({ isTrusted: true });
  assert.equal(session.padActive, false);
});

test('menu input is isolated from driving across focus and screen transitions', () => {
  const { session, hold, poll, events, elements, document } = controller();
  session.running = false;
  hold(13);
  assert.equal(document.activeElement.id, 'free');
  hold(0);
  assert.deepEqual(events, ['free']);
  session.running = true;
  poll();
  assert.equal(session.pad.handbrake, false);
  elements.ending.open = true;
  hold(1);
  assert.equal(session.pad, null);
  assert.deepEqual(events, ['free', 'Escape']);
  elements.ending.open = false;
  poll();
  assert.equal(session.pad.nitro, false);
  document.hasFocus = () => false;
  hold(2);
  assert.equal(session.pad, null);
  document.hasFocus = () => true;
  poll();
  assert.deepEqual(events, ['free', 'Escape']);
});

test('analogue pedals held below the button threshold stay blocked until released after a menu', () => {
  const { session, elements, pad, poll } = controller();
  elements.menu.hidden = false;
  pad.buttons[6].value = 0.3;
  pad.buttons[7].value = 0.28;
  poll();
  elements.menu.hidden = true;
  poll();
  assert.equal(session.pad.gas, 0);
  assert.equal(session.pad.brake, 0);
  pad.buttons[6].value = pad.buttons[7].value = 0;
  poll();
  pad.buttons[6].value = pad.buttons[7].value = 0.3;
  poll();
  assert.ok(session.pad.gas > 0 && session.pad.brake > 0);
});

test('panel navigation skips disabled items and dispatches input and change when adjusting values', () => {
  const { session, elements, hold, button, events } = controller();
  elements.menu.hidden = false;
  session.paused = true;
  const disabled = button('disabled');
  disabled.disabled = true;
  const level = button('level');
  level.type = 'range';
  level.stepUp = () => events.push('up');
  level.dispatchEvent = (e) => events.push(e.type);
  elements.menu.querySelectorAll = () => [disabled, level];
  hold(15);
  assert.deepEqual(events, ['up', 'input', 'change']);
  assert.equal(session.pad, null);
});

test('disconnect clears controls and pauses exactly once, API denial leaves keyboard input usable', () => {
  const { session, events, hold, pad, navigator, poll } = controller();
  hold(1);
  pad.connected = false;
  poll();
  poll();
  assert.equal(session.padActive, false);
  assert.equal(session.pad, null);
  assert.deepEqual(events, ['pause']);
  navigator.getGamepads = () => { throw new Error('denied'); };
  poll();
  assert.equal(session.pad, null);
});
