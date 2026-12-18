'use strict';

function gamepadFeedback({ pad, padActive, events }) {
  if (!padActive || !pad?.actuator?.playEffect || !events.length || !$('rumble').checked) return;
  let strength = 0;
  for (const event of events) {
    if (event.type === 'impact') strength = Math.max(strength, Math.min(1, event.impulse / 17));
    if (event.type === 'landing') strength = Math.max(strength, event.clean ? 0.32 : 0.62);
    if (event.type === 'phasePass') strength = Math.max(strength, 0.18);
  }
  if (!strength) return;
  try {
    pad.actuator.playEffect('dual-rumble', {
      duration: Math.round(45 + strength * 140),
      strongMagnitude: strength,
      weakMagnitude: 0.45 * strength,
    })?.catch(() => {});
  } catch {
    // Some devices expose an actuator but support only a different effect.
  }
}

// Standard Gamepad API mapping. Sample once per animation frame, even when the
// simulation is paused. Driving consumes analogue values on each physics tick.
function createGamepad({ session, camera, trip }, stunts, fares, lifecycle) {
  const { clamp } = GameMath;
  const A = 0, B = 1, X = 2, Y = 3, LB = 4, RB = 5, LT = 6, RT = 7;
  const view = 8, start = 9, leftStick = 10, rightStick = 11;
  const up = 12, down = 13, left = 14, right = 15;
  let index = null;
  let previous = 0;
  let blocked = 0;
  let repeatKey = null;
  let repeatAt = 0;
  let previousPanel;
  let previousTime = performance.now();
  session.pad = null;
  session.padActive = false;

  function active(enabled) {
    if (session.padActive === enabled) return;
    session.padActive = enabled;
    document.body.classList.toggle('pad', enabled);
    if (!session.running) {
      const key = $('start').querySelector('kbd');
      if (key) key.textContent = enabled ? 'A' : 'W';
    }
  }

  function keyboard(event) {
    if (event.isTrusted) active(false);
  }
  addEventListener('keydown', keyboard);
  addEventListener('pointerdown', keyboard);
  addEventListener('pointermove', (event) => {
    if (event.movementX || event.movementY) keyboard(event);
  });

  function tap(code) {
    for (const type of ['keydown', 'keyup']) {
      dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
    }
  }

  function panel() {
    if ($('sunriseFinish')?.open) return $('sunriseFinish');
    if ($('ending').open) return $('ending');
    if ($('director').open) return $('director');
    if (camera.albumOpen) return $('contactSheet');
    if (camera.shooting) return $('camTools');
    if (!$('chart').hidden) return $('chart');
    if (!$('menu').hidden) return $('menu');
    if (!session.running) return $('splash');
    return null;
  }

  function focus(element) {
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function items(container) {
    const selector = 'button, input:not([type=file]), select, summary, a[href]';
    return Array.from(container.querySelectorAll(selector)).filter(
      (item) => !item.disabled && item.getClientRects().length,
    );
  }

  function adjust(input, direction) {
    if (input.tagName === 'SELECT') {
      if (!input.options.length) return;
      input.selectedIndex = GameMath.mod(input.selectedIndex + direction, input.options.length);
    } else if (input.type === 'range') {
      if (direction > 0) input.stepUp();
      else input.stepDown();
    } else {
      return false;
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  function navigate(root, key) {
    const controls = items(root);
    if (root.id === 'splash' && $('language')) controls.push($('language'));
    if (!controls.length) return;
    const tab = root.querySelector('[data-tab][aria-pressed="true"]');
    const current = controls.includes(document.activeElement)
      ? document.activeElement
      : tab || controls.find((button) => ['snap', 'zoomAtlas'].includes(button.id)) || controls[0];
    if (document.activeElement !== current) focus(current);
    if (key === null) return;
    const direction = key === left || key === up || key === LB ? -1 : 1;
    if ((key === left || key === right) && adjust(current, direction)) return;
    if (tab) {
      if (key === LB || key === RB) {
        const tabs = controls.filter((item) => item.dataset.tab);
        const next = tabs[GameMath.mod(tabs.indexOf(tab) + direction, tabs.length)];
        next.click();
        focus(next);
        return;
      }
      if ((key === A || key === right) && current.dataset.tab) {
        current.click();
        focus(items($('panel'))[0] || current);
        return;
      }
      if (key === left && !current.dataset.tab) return focus(tab);
    }
    if (key === A) {
      if (!adjust(current, 1)) current.click();
      return;
    }
    focus(controls[GameMath.mod(controls.indexOf(current) + direction, controls.length)]);
  }

  function disconnect() {
    if (index === null) return;
    if (session.padActive && session.running && !session.paused) lifecycle.togglePause();
    active(false);
    previous = blocked = 0;
    index = repeatKey = null;
  }

  function axis(value, deadZone = 0.16) {
    if (!value || Math.abs(value) <= deadZone) return 0;
    return Math.sign(value) * clamp((Math.abs(value) - deadZone) / (1 - deadZone));
  }

  return function pollPad() {
    session.pad = null;
    let pads;
    try {
      pads = navigator.getGamepads?.();
    } catch {
      // Some browser permissions policies disable the API for embedded games.
      return disconnect();
    }
    if (!pads) return disconnect();
    if (index === null) {
      const controller = Array.from(pads).find((pad) => pad?.connected && pad.mapping === 'standard');
      if (!controller) return;
      index = controller.index;
    }
    const pad = pads[index];
    if (!pad?.connected) return disconnect();
    const now = performance.now();
    const dt = clamp((now - previousTime) / 1000, 0, 0.1);
    previousTime = now;
    let held = 0;
    for (let i = 0; i < 16; i++) {
      if (pad.buttons[i]?.pressed) held |= 1 << i;
    }
    const pressed = held & ~previous;
    previous = held;
    if (document.hidden || !document.hasFocus()) {
      blocked = held;
      repeatKey = null;
      return;
    }
    const root = panel();
    const changed = root !== previousPanel;
    previousPanel = root;
    // Holding Back to close a panel must not fire nitro, nor should confirming
    // a selection engage the handbrake when the driving view comes back.
    const pedalMask = (pad.buttons[RT]?.value > 0.04 ? 1 << RT : 0) |
      (pad.buttons[LT]?.value > 0.04 ? 1 << LT : 0);
    if (root) blocked = held | pedalMask;
    else blocked &= held | pedalMask;
    const hit = (button) => Boolean(pressed & (1 << button));
    const driving = (button) => Boolean(held & ~blocked & (1 << button));
    const turn = axis(pad.axes[0]);
    const vertical = axis(pad.axes[1]);
    const look = axis(pad.axes[2]);
    const scroll = axis(pad.axes[3]);
    const gas = axis(pad.buttons[RT]?.value, 0.04);
    const brake = axis(pad.buttons[LT]?.value, 0.04);
    const input = pressed || turn || vertical || look || scroll || gas || brake;
    const firstInput = input && !session.padActive;
    if (input) active(true);

    if (root) {
      if (hit(B) || hit(start) || (root.id === 'chart' && hit(view))) {
        if (root.id === 'director') $('closeDirector').click();
        else if (root.id !== 'splash') tap('Escape');
        else if (hit(start)) lifecycle.run();
        return;
      }
      if (root.id === 'camTools') {
        camera.orbitAngle += look * dt * 2.4;
        camera.orbitHeight = clamp(camera.orbitHeight + scroll * dt * 6, 0.44, 13);
        camera.orbitRange = clamp(camera.orbitRange + (brake - gas) * dt * 7, 3.45, 15);
        if (hit(X)) $('snap').click();
        if (hit(Y)) return $('openRoll').click();
      } else if (scroll) {
        const area = { menu: 'panel', director: 'directorBody', contactSheet: 'contactSheet' }[root.id];
        if (area) {
          const target = $(area);
          const scroller = target.scrollHeight > target.clientHeight ? target : root;
          scroller.scrollTop += scroll * dt * 650;
        }
      }
      let direction = [up, down, left, right].find((button) => held & (1 << button)) ?? null;
      if (direction === null && Math.abs(vertical) > 0.45) direction = vertical < 0 ? up : down;
      if (direction === null && Math.abs(turn) > 0.45) direction = turn < 0 ? left : right;
      const step = direction !== null && (repeatKey !== direction || now >= repeatAt);
      if (step) repeatAt = now + (repeatKey === direction ? 90 : 350);
      repeatKey = direction;
      const action = [A, LB, RB].find(hit);
      if (action !== undefined || step || ((changed || firstInput) && session.padActive)) {
        navigate(root, action ?? (step ? direction : null));
      }
      return;
    }

    repeatKey = null;
    if (session.paused) return;
    if (hit(start)) return tap('Escape');
    if (hit(view)) return tap('Tab');
    session.pad = {
      actuator: pad.vibrationActuator,
      gas: blocked & (1 << RT) ? 0 : gas,
      brake: blocked & (1 << LT) ? 0 : brake,
      turn, look, handbrake: driving(A), nitro: driving(B),
    };
    if (hit(X)) stunts.jumpRequest();
    if (hit(Y)) stunts.rewind();
    if (hit(LB) || hit(RB)) {
      if (trip.riding && trip.order?.question && trip.order.choice === null) fares.choose(hit(LB) ? 0 : 1);
      else tap(hit(LB) ? 'KeyC' : 'KeyN');
    }
    if (hit(leftStick)) tap('KeyL');
    if (hit(rightStick)) tap('KeyV');
    if (hit(up)) tap('KeyR');
    if (hit(down)) tap('KeyG');
    if (hit(left)) tap('KeyT');
    if (hit(right)) tap('KeyF');
  };
}
