'use strict';

const CameraModes = ['Погоня', 'Обзор сверху', 'Низкая камера', 'За рулём'];

function createCameraRig({ camera, session, taxi, weather, art }) {
  const { abs, sin, exp, max, min, PI } = Math;
  const { clamp, lerp, smooth } = GameMath;
  const degrees = PI / 180;
  const springs = new Map();
  let hit = null;
  let age = 1;
  let enginePhase = 0;
  let travel = 0;

  // Exact critically damped spring for a constant target over this frame.
  function spring(key, target, frequency, dt) {
    if (!springs.has(key)) springs.set(key, { value: 0, speed: 0 });
    const axis = springs.get(key);
    const error = axis.value - target;
    const velocity = axis.speed + error * frequency;
    const decay = exp(-frequency * dt);
    axis.value = target + (error + velocity * dt) * decay;
    axis.speed = (axis.speed - velocity * frequency * dt) * decay;
    return axis.value;
  }

  function impact(dt, profile, options) {
    age += dt;
    for (const event of session.events) {
      if (event.type !== 'impact' || age < 0.55) continue;
      hit = event;
      age = 0;
    }
    if (!hit) return;
    const severity = smooth((hit.impulse - 4) / 18);
    const amplitude = 0.28 + 0.5 * smooth(hit.impulse / 6) + 4.82 * severity;
    const pulse = smooth(age / 0.067) * (1 - smooth((age - 0.067) / (0.25 + 0.36 * severity)));
    const eyelid = smooth(age / 0.06) * (1 - smooth((age - 0.1) / 0.2));
    const direction = Math.sign(hit.side) || 1;
    const kick = pulse * (0.14 + 0.86 * severity);
    camera.impact = (0.08 + 0.92 * severity) * (1 - smooth((age - 0.075) / 0.425));
    const closure = lerp(severity, Math.sqrt(severity), 0.7);
    camera.blink =
      options.blink && !options.reducedMotion ? min(0.91, eyelid * closure * profile.impactBlink * 0.89) : 0;
    const intensity = options.reducedMotion ? 0.06 : options.strongShake ? 1 : 0.35;
    camera.roll += degrees * direction * pulse * min(6, amplitude * profile.collisionRoll) * intensity;
    camera.sway -= hit.side * kick * 0.31 * intensity * profile.cameraInertia;
    camera.surge += hit.frontal * kick * 0.55 * intensity * profile.cameraInertia;
    camera.nod += hit.frontal * kick * 0.069 * intensity * profile.cameraInertia;
    if (age >= 0.75) hit = null;
  }

  function update(dt) {
    const { options, preview } = art;
    const profile = weather.profile;
    const speed = preview ? preview.speed : clamp(abs(taxi.speed) / taxi.handling.speedLimit);
    const boost = preview ? Number(preview.nitro) : taxi.boost;
    const acceleration = preview ? 0 : clamp(taxi.acceleration / 16, -1, 1);
    const motion = options.reducedMotion ? 0.15 : 1;
    const cut = camera.cut;
    if (cut) {
      springs.clear();
      camera.cut = false;
      camera.speed = speed;
      camera.boost = boost;
      camera.turn = camera.blink = camera.impact = 0;
      hit = null;
      age = 1;
    }
    camera.speed = lerp(camera.speed, speed, 1 - exp(-dt * (speed < camera.speed ? 4.8 : 9)));
    camera.acceleration = acceleration;
    camera.boost = lerp(camera.boost, boost, 1 - exp(-dt * (boost < camera.boost ? 5 : 12)));
    const velocity = camera.speed;
    const moving = smooth(velocity / 0.35);
    const fast = smooth((speed - 0.35) / 0.5);
    const extreme = smooth((speed - 0.65) / 0.35);
    const nitro = boost * smooth(speed / 0.35);
    const pressure = 1 + acceleration * 0.09;
    // Apply release after the speed curves so crossing a band never cuts an effect short.
    function feedback(current, target) {
      if (cut || options.reducedMotion) return target;
      return lerp(current, target, 1 - exp(-dt * (target < current ? 5.5 : 12)));
    }
    camera.rush = feedback(camera.rush, clamp((fast * 0.4 + extreme * 0.6 + nitro * 0.75) * pressure));
    camera.tunnel = feedback(
      camera.tunnel,
      clamp((0.2 * fast + 0.8 * extreme + nitro * 0.76) * pressure * profile.tunnelVision) * motion,
    );
    camera.streaks = feedback(
      camera.streaks,
      clamp((fast * 0.24 + extreme * 0.76 + nitro * 0.83) * pressure * profile.windStreaks) * motion,
    );
    camera.fov = feedback(
      camera.fov,
      min(0.32, (0.095 * fast + 0.11 * extreme + 0.155 * nitro) * profile.dynamicFov * pressure) * motion,
    );

    const driver = camera.mode === 3;
    const turn = preview ? preview.turn : clamp(taxi.yawRate * 0.79, -1, 1);
    camera.turn = lerp(camera.turn, turn, 1 - exp(-dt * (abs(turn) > abs(camera.turn) ? 15 : 7)));
    const drift = spring('slide', preview ? 0 : max(taxi.sliding, taxi.drift), 15, dt);
    const lateral = lerp(turn, camera.turn, drift) * moving;
    const inertia = profile.cameraInertia * motion * (0.28 + 0.72 * moving);
    const engine = taxi.engineRPM / 7000;
    enginePhase += dt * (33 + 54 * engine);
    travel += dt * velocity * taxi.handling.speedLimit;
    const shake = profile.cameraShake * (options.reducedMotion ? 0 : options.strongShake ? 1 : 0.26);
    const rumble = sin(enginePhase) * (0.0007 + engine * 0.002 + fast * 0.004);
    const road =
      (sin(travel * 2.8) + 0.4 * sin(travel * 4.19)) *
      moving *
      (0.0015 + weather.oldTown * 0.007 + taxi.curbLevel * 0.012 + camera.rush * 0.009);
    const gust = weather.mono * weather.gust * profile.windIntensity * 0.0025 * sin(weather.clock * 13);
    const braking = spring('brake', max(-acceleration, 0), 16, dt);
    const pull = spring('pull', max(acceleration, 0), 9, dt);
    const pullback = driver ? 0 : drift * (0.94 + 0.42 * camera.close);
    camera.surge = (0.38 * braking - 0.28 * pull - pullback) * inertia;
    camera.sway = spring('lateral', -lateral * (0.44 + 0.26 * drift), 9.5, dt) * inertia;
    camera.lift = (road + rumble + gust + (driver ? taxi.spring * 0.48 : 0)) * shake;
    camera.nod = (braking * 0.031 - pull * 0.015) * inertia + camera.lift * 0.16;
    camera.roll = spring('drift', -lateral * (0.014 + 0.048 * drift), 10, dt) * inertia;
    impact(dt, profile, options);
    camera.roll = clamp(camera.roll, -6 * degrees, 6 * degrees);

    // Keep the exit of a bend in view using the car's rotation and actual travel direction.
    const lead = spring('lookAhead', lateral * (driver ? 0.07 : 0.14), 14, dt) * inertia;
    const aim = lerp(taxi.yaw, taxi.heading, (driver ? 0.31 : 0.78) * drift) + lead;
    camera.camYaw = lerp(camera.camYaw, aim, 1 - exp(-dt * (driver ? 28 : 13 - 3 * drift)));
    if (!camera.drag) {
      const look = ((session.down.KeyE || 0) - (session.down.KeyQ || 0)) * 1.51;
      camera.view = lerp(camera.view, look, 1 - exp(-dt * 7.5));
      camera.tilt *= exp(-dt * 5);
    }
    camera.high = lerp(camera.high, Number(camera.mode === 1), 1 - exp(-dt * 6));
    camera.close = lerp(camera.close, Number(camera.mode === 2), 1 - exp(-dt * 6));
  }
  return { update };
}

function cameraView(camera, taxi, stage, clock, aspect) {
  const { sin, cos, tan, atan2 } = Math;
  const { cross, clamp, lerp } = GameMath;
  const narrow = clamp((1.26 - aspect) * 0.9);
  const driver = camera.mode === 3 && !camera.shooting;
  let angle = camera.camYaw + camera.view + (1 - stage) * (0.146 + 0.066 * sin(clock * 0.23));
  let height = lerp(2.54 + 0.94 * stage, 6.61, camera.high) - 1.15 * camera.close + camera.lift;
  let distance =
    lerp(8.48 + 0.84 * stage, 10.1, camera.high) - 2.11 * camera.close + narrow * 2.6 - camera.surge;
  let pitch = atan2(height - 0.91, distance) - (0.118 + stage * 0.026) + camera.tilt + camera.nod;
  let roll = camera.roll;
  let fov = 0.867 + narrow * 0.31 + camera.fov + camera.close * 0.043;
  if (driver) {
    height = 1.475 + camera.lift;
    distance = 0;
    pitch = 0.051 + camera.tilt + camera.nod * 1.22;
    fov = 1.05 + narrow * 0.3 + camera.fov;
  }
  if (camera.shooting) {
    angle = camera.camYaw + camera.orbitAngle;
    height = camera.orbitHeight;
    distance = camera.orbitRange;
    pitch = atan2(height - 0.95, distance) + camera.orbitTilt;
    roll = 0;
  } else pitch -= taxi.deckSlope * cos(angle) * (driver ? 1 : 0.68);
  const ox = sin(angle),
    oz = cos(angle);
  const sway = camera.shooting ? 0 : camera.sway;
  const eye = [taxi.x - ox * distance, taxi.elevation + height, taxi.z - oz * distance];
  if (driver) {
    const offset = -0.36 + sway * 0.26;
    const push = camera.surge * 0.26;
    eye[0] += offset * cos(taxi.yaw) + push * sin(taxi.yaw);
    eye[2] += -offset * sin(taxi.yaw) + push * cos(taxi.yaw);
  } else {
    eye[0] += sway * oz;
    eye[2] -= sway * ox;
  }
  const fw = [ox * cos(pitch), -sin(pitch), oz * cos(pitch)];
  const right = [oz, 0, -ox];
  const vertical = cross(fw, right);
  const rt = right.map((v, i) => v * cos(roll) + vertical[i] * sin(roll));
  const zoom = camera.shooting ? Number($('lensMM').value) / 14 : 1 / tan(fov / 2);
  return { eye, fw, rt, up: cross(fw, rt), ox, oz, pitch, zoom };
}
