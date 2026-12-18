'use strict';

// Arcade tyres share the four suspension contacts with classic handling.
// Resolve forces in m/s² and yaw in rad/s before returning to 50 Hz body units.
const StreetDrive = (() => {
  const { abs, sin, cos, tan, atan2, exp, hypot, min, max, tanh } = Math;
  const { clamp, lerp, smooth } = GameMath;
  const { frequency } = VehicleBody;

  function axleGrip(car, left, right, dry) {
    const load = left.load + right.load;
    if (!load) return 0;
    const grip = car.surfaces.wheelGrip(car, left, false) + car.surfaces.wheelGrip(car, right, false);
    const imbalance = (left.load - right.load) / load;
    // The loaded outside tyre recovers only part of the grip lost on the inside.
    return clamp(grip / (dry * load), 0.4, 1.15) * (1 - 0.13 * imbalance ** 2);
  }

  function corner(car, speed, slip, rate, frontGrip, rearGrip, dt) {
    const spec = car.handling;
    const front = spec.frontAxle - spec.centerForward;
    const rear = spec.centerForward - spec.rearAxle;
    const wheelbase = front + rear;
    const frontShare = rear / wheelbase;
    const lock = car.rearLock;
    const throttle = max(0, car.pedal);
    const turning = smooth((speed - 3) / 6);
    const curvature = tan(car.steerAngle) / wheelbase;
    const parkingRate = speed * curvature;
    const rolling = atan2(rear * curvature, 1);
    const yawDamping = lerp(1, frontGrip ** 2, lock);
    let angle = slip;
    let course = 0;
    // Short tyre steps keep the stiff lateral response stable at low speed.
    const step = dt / 4;
    for (let i = 0; i < 4; i++) {
      const along = max(4, speed * cos(angle));
      const across = speed * sin(angle);
      const frontSlip = car.steerAngle - atan2(across + rate * front, along);
      const rearSlip = -atan2(across - rate * rear, along);
      const lateralFront = 26 * frontShare * frontGrip * tanh(7 * frontSlip);
      const lateralRear = 30 * (1 - frontShare) * rearGrip * tanh(8.5 * rearSlip);
      const moment = front * lateralFront - rear * lateralRear;
      const sliding = smooth((abs(angle) - 0.09) / 0.38);
      // A front-drive taxi pulls into line as the rear wheels spin back up.
      const deepSlide = smooth((abs(angle) - 0.7) / 0.55);
      const caster = angle * sliding * (1.7 + 4.5 * throttle * (1 - lock) + 6 * deepSlide);
      const damping = (1.2 + 0.38 * lock + 1.4 * sliding) * yawDamping;
      const spin = moment * spec.mass / spec.turnMass + caster - damping * rate;
      rate += lerp(12 * (parkingRate - rate), spin, turning) * step;
      const turn = (lateralFront + lateralRear) / max(speed, 4);
      const change = lerp(rate + (rolling - angle) * 9, turn, turning) * step;
      course += change;
      angle += change - rate * step;
    }
    return { rate, course };
  }

  function apply(car, body, input, dt) {
    const { handbrake, nitro } = input;
    const { steeringLock, frontAxle, rearAxle, centerForward } = car.handling;
    const [fl, fr, rl, rr] = car.wheels;
    const [vx, vz] = body.move;
    const forward = vx * sin(car.yaw) + vz * cos(car.yaw);
    const side = vx * cos(car.yaw) - vz * sin(car.yaw);
    const direction = forward < 0 ? -1 : 1;
    const speed = hypot(vx, vz) * frequency;
    const slip = atan2(side * direction, abs(forward));
    const steer = car.steer * (0.57 + 0.43 * abs(car.steer));
    const counter = smooth((steer * slip - 0.015) / 0.25);
    const lockRatio = min(1, 0.18 + 140 / max(1, speed ** 2));
    car.steerAngle = steeringLock * steer * lerp(lockRatio, 1, counter);

    const dry = max(0.01, car.surfaces.limit('WHEELBASE', 'TARMAC'));
    const front = axleGrip(car, fl, fr, dry);
    const rear = axleGrip(car, rl, rr, dry);
    const bite = 0.55 * front + 0.45 * rear;
    const lock = handbrake && direction > 0 ? smooth((speed - 3) / 6) : 0;
    const airborne = car.airHeight > 0 || !bite;
    const recovery = airborne ? 9 : (2.1 + 2.7 * max(0, car.pedal) + 2 * counter) * bite;
    car.rearLock = lerp(car.rearLock, lock, 1 - exp(-dt * (lock ? 24 : recovery)));
    if (car.airHeight) return;
    if (!bite) {
      for (const wheel of car.wheels) {
        wheel.state = 'air';
        wheel.slip = 0;
      }
      return;
    }
    const staticFront = (centerForward - rearAxle) / (frontAxle - rearAxle);
    const balance = clamp((fl.load + fr.load) / 2 - 2 * staticFront, -0.5, 0.5);
    const frontGrip = front * (1 + 0.32 * balance);
    const rearGrip = rear * (1 - 0.38 * balance) * (1 - 0.91 * car.rearLock);
    const yawRate = -body.spin[2] * frequency;
    const turn = corner(car, speed * direction, slip, yawRate, frontGrip, rearGrip, dt);

    // At parking speed the centre of mass moves sideways even with perfectly rolling tyres.
    // Measure scrub at each axle, in the direction across the tyre tread.
    const rearSpeed = side * frequency + (rearAxle - centerForward) * yawRate;
    const frontSpeed = side * frequency + (frontAxle - centerForward) * yawRate;
    const frontScrub = frontSpeed * cos(car.steerAngle) - forward * frequency * sin(car.steerAngle);
    const drift = smooth((abs(rearSpeed) - 1.6) / 7);
    const frontSlip = 0.45 * smooth((abs(frontScrub) - 2.4) / 7);
    const rearSlip = max(car.rearLock * smooth(speed / 5), drift);
    let next = speed * direction;
    if (handbrake) {
      const slide = max(drift, abs(car.steer)) * car.rearLock;
      const drag = lerp(18 * bite, 8.5 - 4.5 * max(0, car.pedal), slide);
      next = direction * max(0, speed - drag * dt);
    } else if (car.brake || !car.pedal) {
      const deceleration = lerp(2.1, 18.5 * bite, car.brake);
      next = direction * max(0, speed - deceleration * dt);
    } else {
      const limit = car.pedal < 0 ? car.handling.reverseLimit : car.handling.speedLimit;
      const pull = (car.pedal < 0 ? 6.7 : 10.1) * (1 - 0.46 * clamp(speed / limit));
      const drive = nitro ? 16.8 : pull * (car.shiftDelay > 0 ? 0.7 : 1);
      const power = front ? drive * (0.44 + 0.56 * front) * clamp((limit - speed) / 5) : 0;
      next += dt * car.pedal * power;
    }
    next *= 1 - dt * (0.035 * abs(steer) + 0.13 * drift);
    const course = car.yaw + slip + turn.course;
    body.move[0] = sin(course) * next / frequency;
    body.move[1] = cos(course) * next / frequency;
    body.spin[2] = -turn.rate / frequency;

    // Apply the tyre acceleration below the centre of mass to load the wheel springs.
    const transfer = car.handling.mass / car.handling.turnMass / frequency;
    // Load the anti-roll bar progressively as the inside suspension reaches full droop.
    const antiRoll = smooth((abs(car.lean) - 0.065) / 0.12) * (34 * car.lean + 7 * car.leanV);
    const roll = clamp(next * sin(turn.course), -24 * dt, 24 * dt) * transfer * 0.49 - antiRoll * dt / frequency;
    const pitch = clamp(next - speed * direction, -19 * dt, 19 * dt) * transfer * 0.8;
    body.spin[0] += cos(car.yaw) * pitch - sin(car.yaw) * roll;
    body.spin[1] -= sin(car.yaw) * pitch + cos(car.yaw) * roll;
    for (const wheel of car.wheels) {
      const locked = !wheel.front && handbrake && speed > 1;
      wheel.state = !wheel.compression ? 'air' : locked ? 'locked' : 'rolling';
      wheel.slip = !wheel.compression ? 0 : wheel.front ? frontSlip : rearSlip;
      car.tireSlip = max(car.tireSlip, wheel.slip);
    }
  }

  return { apply };
})();
