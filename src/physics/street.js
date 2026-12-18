'use strict';

// Arcade handling uses the same suspension, chassis, road samples and swept collisions as classic.
// Velocities below are in m/s until the final conversion back to the body's 50 Hz units.
const StreetDrive = (() => {
  const { abs, sin, cos, atan2, exp, hypot, min, max, sign } = Math;
  const { clamp, lerp, smooth } = GameMath;
  const { frequency } = VehicleBody;

  function apply(car, body, input, dt) {
    const { turn = 0, handbrake, nitro } = input;
    const { speedLimit, reverseLimit, steeringLock } = car.handling;
    const contact = car.wheels.filter((wheel) => wheel.compression > 0);
    if (!contact.length || car.airHeight > 0) return;

    // Normalise the tyre loads so a landing can't double the acceleration.
    let load = 0;
    let grip = 0;
    for (const wheel of contact) {
      load += wheel.load;
      grip += car.surfaces.wheelGrip(car, wheel);
    }
    const dry = car.surfaces.limit('WHEELBASE', 'TARMAC');
    const traction = clamp(grip / max(0.01, dry * load), 0.44, 1.12);
    const bite = traction * min(1, contact.length * 0.43);
    const [vx, vz] = body.move;
    const forward = vx * sin(car.yaw) + vz * cos(car.yaw);
    const side = vx * cos(car.yaw) - vz * sin(car.yaw);
    const direction = forward < 0 ? -1 : 1;
    const speed = hypot(vx, vz) * frequency;
    const slip = atan2(side * direction, abs(forward));
    const steer = car.steer * (0.44 + 0.56 * abs(car.steer));
    const slide = handbrake && direction > 0 && speed > 6 && (abs(turn) > 0.1 || abs(slip) > 0.14);
    const counter = turn * slip > 0.025;
    const drift = smooth((abs(slip) - 0.09) / 0.24);
    const turnLimit = min(speed * 0.19, 1.95, (27 + 0.18 * speed) / max(speed, 1));
    const yawTarget = direction * steer * turnLimit * (slide ? 1.47 : 0.78 + 0.22 * bite);
    const align = slide ? 0 : slip * (counter ? 2.7 : 1.4) * drift;
    const yawRate = lerp(-body.spin[2] * frequency, yawTarget + align, 1 - exp(-dt * (counter ? 15 : 10)));
    car.steerAngle = steeringLock * steer * clamp(11 / max(speed, 1), 0.28, 1);
    const desiredSlip = -steer * smooth(speed / 10) * (slide ? 0.78 : 0.044 + 0.14 * (1 - bite));
    const response = slide ? 3.9 : (counter ? 12 : 7.4) * bite;
    const nextSlip = lerp(slip, desiredSlip, 1 - exp(-dt * response));
    const course = car.yaw + yawRate * dt + nextSlip;

    const limit = car.pedal < 0 ? reverseLimit : speedLimit;
    const pull = (car.pedal < 0 ? 6.7 : 10.1) * (1 - 0.46 * clamp(speed / limit));
    const drive = nitro ? 16.8 : pull * (car.shiftDelay > 0 ? 0.7 : 1);
    let next = speed * direction;
    if (car.brake || !car.pedal) {
      const deceleration = slide ? 4.7 : handbrake ? 18 * bite : lerp(2.35, 20 * bite, car.brake);
      next = direction * max(0, speed - deceleration * dt);
    } else {
      const power = drive * (0.44 + 0.56 * bite) * clamp((limit - speed) / 5);
      next += dt * car.pedal * power;
    }
    next *= 1 - dt * (0.035 * abs(steer) + 0.12 * drift);
    body.move[0] = sin(course) * next / frequency;
    body.move[1] = cos(course) * next / frequency;
    body.spin[2] = -yawRate / frequency;

    // Weight transfer feeds the actual wheel springs, including when a kerb lifts one side.
    const roll = clamp((yawRate * next) / 32, -1, 1) * 0.002 - car.lean * 0.012;
    const pitch = clamp((next - speed * direction) / dt / 15, -1, 1) * 0.003;
    body.spin[0] += cos(car.yaw) * pitch - sin(car.yaw) * roll;
    body.spin[1] -= sin(car.yaw) * pitch + cos(car.yaw) * roll;
    for (const wheel of car.wheels) {
      const lock = !wheel.front && handbrake && speed > 1;
      wheel.state = !wheel.compression ? 'air' : lock ? 'locked' : 'rolling';
      wheel.slip = !wheel.compression ? 0 : lock ? 1 : drift * (wheel.front ? 0.45 : 1);
      car.tireSlip = max(car.tireSlip, wheel.slip);
    }
  }

  return { apply };
})();
