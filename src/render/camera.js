'use strict';

const CameraModes = english
  ? ['Chase', 'Overhead', 'Low angle', 'Cockpit']
  : ['Погоня', 'Обзор сверху', 'Низкая камера', 'За рулём'];

function createCameraRig({ camera, session, taxi, weather, art }) {
  const { abs, atan2, cos, sin, exp, max, min, PI } = Math;
  const { clamp, lerp, smooth } = GameMath;
  const degrees = PI / 180;
  const springs = new Map();
  let hit = null;
  let age = 1;
  let travel = 0;
  let lastX = taxi.x;
  let lastZ = taxi.z;
  let orbitSpeed = 0;

  // FollowCar_SA, PC Camera.cpp d896c64. The horizontal arm follows the
  // previous target position. Body yaw is free to rotate inside that orbit.
  function followPath(dt, reset, reduced) {
    const dx = taxi.x - lastX;
    const dz = taxi.z - lastZ;
    lastX = taxi.x;
    lastZ = taxi.z;
    if (reset) {
      orbitSpeed = 0;
      camera.camYaw = taxi.yaw;
      return;
    }
    if (!dt) return;
    const ticks = dt * VehicleBody.frequency;
    const yaw = camera.camYaw;
    const arm = 15 * (1 - 0.35 * camera.close);
    // Mirror travel in reverse so a three-point turn doesn't leave the
    // camera facing the grille when the player pulls away again.
    const direction = taxi.gear === 0 ? -1 : 1;
    const side = direction * (dx * cos(yaw) - dz * sin(yaw));
    const along = direction * (dx * sin(yaw) + dz * cos(yaw));
    const turn = atan2(side, arm + along);
    const course = taxi.heading + (taxi.speed * direction < 0 ? PI : 0);
    const error = course - yaw - turn;
    const crossing = abs(taxi.speed * sin(error)) / VehicleBody.frequency;
    const swing = abs(taxi.speed) > 1 ? atan2(sin(error), cos(error)) * min(1, 0.075 * ticks * crossing) : 0;
    const target = turn + clamp(swing, -0.05 * ticks, 0.05 * ticks);
    const rate = clamp(target / ticks, -0.2, 0.2);
    orbitSpeed = lerp(rate, orbitSpeed, 0.85 ** ticks);
    if (abs(orbitSpeed) < 0.0001) orbitSpeed = 0;
    camera.camYaw += orbitSpeed * ticks;
    const settle = reduced ? 10 : 3 * (1 - smooth(abs(taxi.speed) / 5));
    if (settle) {
      const gap = taxi.yaw - camera.camYaw;
      camera.camYaw += atan2(sin(gap), cos(gap)) * (1 - exp(-dt * settle));
    }
  }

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
    const intensity = options.reducedMotion ? 0 : options.strongShake ? 1 : 0.24;
    camera.roll += degrees * direction * pulse * min(6, amplitude * profile.collisionRoll) * intensity;
    camera.sway -= hit.side * kick * 0.31 * intensity * profile.cameraInertia;
    camera.surge += hit.frontal * kick * 0.55 * intensity * profile.cameraInertia;
    camera.nod += hit.frontal * kick * 0.069 * intensity * profile.cameraInertia;
    if (age >= 0.75) hit = null;
  }

  function update(dt) {
    const { options, preview } = art;
    camera.still = options.reducedMotion;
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
    // Pull in as soon as the rendered view meets a wall. Extend the arm
    // gradually on the way out so a row of doorways cannot pump the view.
    const release = cut || driver ? 1 : 1 - exp(-dt * 4.8);
    camera.armX = lerp(camera.armX ?? 1, 1, release);
    camera.armZ = lerp(camera.armZ ?? 1, 1, release);
    const turn = preview ? preview.turn : clamp(taxi.yawRate * 0.79, -1, 1);
    camera.turn = lerp(camera.turn, turn, 1 - exp(-dt * (abs(turn) > abs(camera.turn) ? 15 : 7)));
    const drift = spring('slide', preview ? 0 : taxi.sliding, 15, dt);
    const load = preview ? turn : clamp(taxi.lateralAcceleration / 19, -1, 1);
    const lateral = lerp(load, turn, 0.16 + 0.24 * drift) * smooth(velocity / 0.16);
    const inertia = profile.cameraInertia * motion * (options.strongShake ? 0.85 : 0.6);
    // Keep road texture below 5 Hz at top speed, with no added pitch or idle vibration.
    travel += dt * velocity * taxi.handling.speedLimit;
    const shake = options.reducedMotion ? 0 : profile.cameraShake * (options.strongShake ? 1 : 0.18);
    const road = (sin(travel * 0.49) + 0.4 * sin(travel * 0.73)) * moving *
      (weather.oldTown * 0.003 + taxi.curbLevel * 0.004 + camera.rush * 0.0035);
    const braking = spring('brake', max(-acceleration, 0), 16, dt);
    const pull = spring('pull', max(acceleration, 0), 9, dt);
    const pullback = driver ? 0 : drift * (0.94 + 0.42 * camera.close);
    camera.surge = (0.48 * braking - 0.5 * pull - pullback) * inertia;
    camera.sway = spring('lateral', -lateral * (0.34 + 0.19 * drift), 12, dt) * inertia;
    camera.ground = cut || taxi.viaduct !== null
      ? taxi.elevation
      : lerp(camera.ground, taxi.elevation, 1 - exp(-dt * 10));
    camera.lift = road * shake;
    camera.nod = (braking * 0.031 - pull * 0.015) * inertia;
    if (!driver && taxi.airHeight > 0) camera.lift += taxi.airHeight * (options.reducedMotion ? 0.73 : 0.6);
    camera.roll = spring('drift', -lateral * (0.018 + 0.044 * drift), 10, dt) * inertia;
    if (driver) {
      // Follow the grade directly, but isolate the driver's head from short suspension strokes.
      const slope = taxi.deckSlope * cos(taxi.yaw);
      const pitch = spring('pitch', clamp(taxi.pitchCar - slope, -0.15, 0.15), 14, dt);
      const lean = spring('lean', clamp(taxi.lean, -0.18, 0.18), 14, dt);
      camera.nod -= slope + pitch * shake * 0.38;
      camera.roll += lean * shake * 0.42;
    }
    impact(dt, profile, options);
    camera.roll = clamp(camera.roll, -6 * degrees, 6 * degrees);

    followPath(dt, cut || driver || preview, options.reducedMotion);
    if (driver || preview) {
      const lead = spring('lookAhead', lateral * (driver ? 0.07 : 0.14), 14, dt) * inertia;
      const slip = spring('slip', (taxi.heading - taxi.yaw) * drift, 14, dt);
      camera.camYaw += lead + slip * 0.31 * motion;
    }
    if (!camera.drag) {
      const look = ((session.down.KeyE || 0) - (session.down.KeyQ || 0) || session.pad?.look || 0) * 1.51;
      camera.view = lerp(camera.view, look, 1 - exp(-dt * 7.5));
      camera.tilt *= exp(-dt * 5);
    }
    camera.high = lerp(camera.high, Number(camera.mode === 1), 1 - exp(-dt * 6));
    camera.close = lerp(camera.close, Number(camera.mode === 2), 1 - exp(-dt * 6));
  }
  return { update };
}

// Clip the segment from the roof to the intended eye against the same
// oriented walls as the taxi. A soft margin starts the move before a corner
// reaches the centre of the frame. Low rails and narrow poles do not zoom it.
function chaseClearance(taxi, dx, dz, near, slide) {
  const { abs, sin, cos, max, min, hypot } = Math;
  const { smooth, lerp } = GameMath;
  const length = max(1e-6, hypot(dx, dz));
  const margin = slide ? 2.2 : 0.26;
  let armX = 1, armZ = 1;
  for (const tile of near) {
    for (const wall of tile.fixtures) {
      if (wall.top < taxi.elevation + 1.8 || min(wall.hw, wall.hl) < 0.25) continue;
      const x = wall.x - taxi.x;
      const z = wall.z - taxi.z;
      if (max(abs(x), abs(z)) > length + wall.hw + wall.hl + margin) continue;
      const c = cos(wall.r), s = sin(wall.r);
      const u = c * x - s * z, v = s * x + c * z;
      const a = c * dx - s * dz, b = s * dx + c * dz;
      const gapU = abs(u) - wall.hw, gapV = abs(v) - wall.hl;
      if (gapU <= 0 && gapV <= 0) return [0, 0];
      const towardU = gapU > 0 && u * a > 0;
      const towardV = gapV > 0 && v * b > 0;
      if (!towardU && !towardV) continue;
      // Separation along both wall axes and the segment's normal. Tighten
      // the margin along a parallel facade to avoid zooming at every doorway.
      const gap = max(
        abs(u - a / 2) - abs(a) / 2 - wall.hw,
        abs(v - b / 2) - abs(b) / 2 - wall.hl,
        (abs(u * b - v * a) - wall.hw * abs(b) - wall.hl * abs(a)) / length,
        u * a <= 0 ? gapU * margin * (1 - abs(a) / length) : 0,
        v * b <= 0 ? gapV * margin * (1 - abs(b) / length) : 0,
      );
      if (gap >= margin) continue;
      const hitU = towardU ? (gapU - 0.52) / abs(a) : -Infinity;
      const hitV = towardV ? (gapV - 0.52) / abs(b) : -Infinity;
      const entry = max(0, hitU, hitV);
      if (entry >= 1) continue;
      const arm = lerp(entry, 1, smooth((gap - 0.24) / (margin - 0.24)));
      // Slide parallel to a facade as the taxi turns under an arch. On an
      // angled wall, shorten the whole arm along the original line of sight.
      const normalX = hitU > hitV ? abs(c) : abs(s);
      if (!slide || normalX > 1e-6) armX = min(armX, arm);
      if (!slide || normalX < 1 - 1e-6) armZ = min(armZ, arm);
    }
  }
  return [armX, armZ];
}

function cameraView(camera, taxi, stage, clock, aspect, near) {
  const { sin, cos, tan, atan2, abs, max, min } = Math;
  const { cross, clamp, lerp, smooth } = GameMath;
  const narrow = clamp((1.26 - aspect) * 0.9);
  const driver = camera.mode === 3 && !camera.shooting;
  const feature = camera.shooting || driver ? 0 : camera.showcase ? 1 : (1 - stage) ** 2;
  const time = camera.showcase ? camera.showTime : clock;
  const sweep = camera.still ? 0 : sin(time * 0.18);
  const orbit = camera.showcase ? 0.82 + 0.27 * sweep : 0.53 + 0.1 * sweep;
  let angle = lerp(camera.camYaw + camera.view, taxi.yaw + orbit, feature);
  let height = lerp(2.54 + 0.94 * stage, 6.61, camera.high) - 1.15 * camera.close + camera.lift;
  let distance =
    lerp(8.48 + 0.84 * stage, 10.1, camera.high) - 2.11 * camera.close + narrow * 2.6 - camera.surge;
  const airborne = taxi.airHeight || 0;
  let pitch = atan2(height - 0.91 - airborne * 0.84, distance) - (0.118 + stage * 0.026) + camera.tilt + camera.nod;
  distance += airborne * 0.35;
  let roll = camera.roll;
  let fov = 0.867 + narrow * 0.31 + camera.fov + camera.close * 0.043;
  if (feature) {
    height = lerp(height, 1.73 + 0.13 * sweep + (taxi.airHeight || 0), feature);
    distance = lerp(distance, 7.8 + clamp(1.7 - aspect) * 4.5 + narrow * 3.2 + 0.19 * sweep, feature);
    pitch = lerp(pitch, 0.008 - 0.077 * narrow, feature);
    roll *= 1 - feature;
    fov = lerp(fov, 0.78 + narrow * 0.35, feature);
  }
  if (driver) {
    pitch = 0.051 + camera.tilt + camera.nod;
    fov = 1.05 + narrow * 0.3 + camera.fov;
  }
  if (camera.shooting) {
    angle = camera.camYaw + camera.orbitAngle;
    height = camera.orbitHeight;
    distance = camera.orbitRange;
    pitch = atan2(height - 0.95, distance) + camera.orbitTilt;
    roll = 0;
  } else if (!driver) pitch -= taxi.deckSlope * cos(angle) * 0.68;
  let ox = sin(angle),
    oz = cos(angle);
  const sway = camera.shooting ? 0 : lerp(camera.sway, -1.54 * (1 - narrow), feature);
  let eye;
  if (driver) {
    const [x, z, up] = taxi.handling.driverSeat;
    eye = VehicleBody.attachment(
      taxi,
      VehicleBody.axes(taxi),
      x + sway * 0.26,
      z + camera.surge * 0.26,
      up + 0.72 + camera.lift,
    );
  } else {
    const ground = camera.shooting ? taxi.elevation : camera.ground;
    let dx = -ox * distance + sway * oz;
    let dz = -oz * distance - sway * ox;
    if (near && !camera.shooting && !camera.showcase && taxi.viaduct == null) {
      const [limitX, limitZ] = chaseClearance(taxi, dx, dz, near, true);
      camera.armX = min(camera.armX ?? 1, limitX);
      camera.armZ = min(camera.armZ ?? 1, limitZ);
      if (min(camera.armX, camera.armZ) < 0.99999) {
        const x = dx * camera.armX, z = dz * camera.armZ;
        // Sliding past one corner can uncover a second wall across the alley.
        const [clear] = chaseClearance(taxi, x, z, near, false);
        const arm = Math.hypot(x, z) * clear / Math.hypot(dx, dz);
        const range = distance * arm;
        angle += atan2(x * dz - z * dx, x * dx + z * dz) * smooth(range / 2);
        ox = sin(angle);
        oz = cos(angle);
        dx = x * clear;
        dz = z * clear;
        // Swing up over the roof when the wall is closer than the boot.
        // Keep the rear bumper visible even if the cab turns across the view.
        const { width, length } = taxi.handling;
        const along = abs(cos(angle - taxi.yaw));
        const across = abs(sin(angle - taxi.yaw));
        const reach = (along * length + across * width) / 2;
        const focus = 0.91 + airborne * 0.84;
        const lift = smooth((1 - arm) / 0.86);
        const rise = lerp(height, 6.68 + airborne, lift);
        pitch += atan2(rise - focus, range) - atan2(height - focus, distance);
        fov = min(1.9, fov + 0.32 * lift + narrow * 1.24 * across * smooth((1 - arm) * 4));
        const lower = atan2(rise - airborne - 0.22, range - reach) - fov * 0.46;
        pitch = lerp(pitch, max(pitch, lower), smooth((1 - arm) * 8));
        height = rise;
      }
    }
    eye = [taxi.x + dx, ground + height, taxi.z + dz];
  }
  const fw = [ox * cos(pitch), -sin(pitch), oz * cos(pitch)];
  const right = [oz, 0, -ox];
  const vertical = cross(fw, right);
  const rt = right.map((v, i) => v * cos(roll) + vertical[i] * sin(roll));
  const zoom = camera.shooting ? Number($('lensMM').value) / 14 : 1 / tan(fov / 2);
  return { eye, fw, rt, up: cross(fw, rt), ox, oz, pitch, zoom };
}
