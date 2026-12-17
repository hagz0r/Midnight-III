'use strict';

// Distances in metres, time in seconds, angles in radians. Positive yaw turns right.
// Speed is signed along heading. Keeping heading separate from body yaw also lets
// the collision solver redirect momentum without rotating the car.
const VehiclePhysics = (() => {
  const { abs, atan2, cos, exp, max, min, sign, sin, sqrt, tan } = Math;
  const { clamp, lerp, smooth } = GameMath;
  const sedan = Object.freeze({
    wheelbase: 3.22,
    frontWeight: 0.54,
    centreHeight: 0.49,
    yawInertiaPerMass: 2.85,
    steeringLock: 0.59,
    grip: 21.5,
    brakeForce: 19.7,
    brakeBias: 0.63,
    tractionLoss: 0.76,
    reverseLimit: 11,
    speedLimit: 58,
    acceleration: Object.freeze([0, 10.4, 9.5, 8.6, 7.6, 6.7, 6.3]),
    rpmPerSpeed: Object.freeze([0, 548, 351, 247, 185, 149, 123]),
  });

  function stop(car) {
    car.speed = 0;
    car.heading = car.yaw;
    car.yawRate = 0;
    car.sliding = 0;
    car.drift = 0;
    car.acceleration = 0;
    car.boost = 0;
    car.brake = 1;
  }

  function resetMotion(car) {
    stop(car);
    car.brake = 0;
    car.steer = 0;
    car.gear = 1;
    car.engineRPM = 890;
    car.shiftDelay = 0;
    car.hold = 0;
    car.nitroCooldown = 0;
  }

  function createVehicle(tuning) {
    const car = { handling: { ...sedan, ...tuning }, yaw: 0 };
    resetMotion(car);
    return car;
  }

  function transmission(car, throttle, dt) {
    const { rpmPerSpeed } = car.handling;
    const speed = abs(car.speed);
    const rpm = speed * rpmPerSpeed[car.gear];
    car.shiftDelay = max(0, car.shiftDelay - dt);
    if (rpm > 5920 && car.gear < rpmPerSpeed.length - 1) {
      car.gear++;
      car.shiftDelay = 0.134;
    } else if (rpm < 2780 && car.gear > 1) {
      car.gear--;
    }
    const rev = max(865 + throttle * 920, speed * rpmPerSpeed[car.gear]);
    const target = clamp(rev + car.sliding * 940 + car.boost * 422 + throttle * 330, 820, 7040);
    car.engineRPM = lerp(car.engineRPM, target, 1 - exp(-dt * (car.shiftDelay ? 20 : 10)));
  }

  function steering(car, controls, speed, slip, dt) {
    const { turn = 0, handbrake } = controls;
    const counter = turn * slip < -0.1;
    const response = counter || !turn ? 32 : 14 - min(speed * 0.11, 5);
    car.steer = lerp(car.steer, turn, 1 - exp(-response * dt));
    // A nudge should trim the line. Holding the key progressively unlocks full steering.
    const input = car.steer * (0.38 + 0.62 * car.steer * car.steer);
    const lock = car.handling.steeringLock;
    const sensitivity = lerp(445, 295, smooth((speed - 18) / 20));
    const limit = lock / (1 + (speed * speed) / sensitivity);
    const extra = handbrake ? 0.55 : counter ? 0.42 : car.drift * 0.21;
    return input * lerp(limit, lock, extra);
  }

  // The drive and lateral forces at an axle share one contact patch budget.
  // Forces below are per unit vehicle mass (m/s²).
  function cornerForce(slipSpeed, forward, stiffness, grip, drive) {
    const available = sqrt(max(0, grip * grip - drive * drive));
    const slipAngle = atan2(-slipSpeed, max(4, abs(forward)));
    return clamp(stiffness * slipAngle, -available, available);
  }

  function axleForces(car, steerAngle, slip, pedal, braking, handbrake, surface) {
    const spec = car.handling;
    const { rain = 0, ice = 0, curb = 0 } = surface;
    const roadGrip = 1 - 0.11 * rain - 0.36 * ice - 0.14 * curb;
    const grip = spec.grip * roadGrip * lerp(1.43, 0.91, handbrake ? 1 : car.drift);
    const frontArm = spec.wheelbase * (1 - spec.frontWeight);
    const rearArm = spec.wheelbase * spec.frontWeight;
    const transfer = (spec.centreHeight * car.acceleration) / (9.81 * spec.wheelbase);
    const frontLoad = clamp(spec.frontWeight - transfer, 0.37, 0.72);
    const frontGrip = grip * frontLoad;
    const rearGrip = grip * (1 - frontLoad) * lerp(1, spec.tractionLoss, car.drift);
    const brake = braking ? -sign(car.speed) * spec.brakeForce * roadGrip * (1 - 0.07 * ice) : 0;
    const frontDrive = clamp(brake * spec.brakeBias, -frontGrip, frontGrip);
    const torque = spec.acceleration[car.gear] * (car.shiftDelay ? 0.46 : 1);
    const cornering = smooth((abs(car.steer) - 0.48) / 0.52) * (1 - car.drift);
    const pull = pedal * (pedal > 0 ? torque * (1 - 0.63 * cornering) : 5.8);
    const request = braking ? brake * (1 - spec.brakeBias) : pull;
    const rearDrive = handbrake
      ? -sign(car.speed) * rearGrip * 0.93
      : clamp(request, -rearGrip * 0.92, rearGrip * 0.84);

    const forward = car.speed * cos(slip);
    const sideways = -car.speed * sin(slip);
    const frontSlip = sideways + frontArm * car.yawRate - forward * tan(steerAngle);
    const rearSlip = sideways - rearArm * car.yawRate;
    const front = cornerForce(frontSlip, forward, frontLoad * 112, frontGrip, frontDrive);
    const rear = cornerForce(rearSlip, forward, (1 - frontLoad) * 142, rearGrip, rearDrive);
    return {
      lateral: front + rear,
      longitudinal: frontDrive + rearDrive,
      yawTorque: frontArm * front - rearArm * rear,
    };
  }

  function step(car, controls, surface, dt) {
    const spec = car.handling;
    const { throttle = 0, reverse = 0, handbrake = false, nitro = false } = controls;
    const speed = abs(car.speed);
    const slip = car.yaw - car.heading;
    const pedal = throttle - reverse;
    const braking = pedal * car.speed < 0 || (throttle > 0 && reverse > 0);
    car.brake = Number(handbrake || braking);
    transmission(car, throttle, dt);
    if (!reverse) car.hold = 0;
    if (car.hold > 0) {
      car.hold -= dt;
      stop(car);
      return;
    }

    const steerAngle = steering(car, controls, speed, slip, dt);
    const fast = smooth((car.speed - 5) / 6);
    // Only the handbrake breaks rear traction. Power can sustain it through a brief direction change.
    const sustain = throttle * smooth((car.drift - 0.15) / 0.4) * smooth(abs(car.steer) / 0.65);
    const breakingLoose = fast * (handbrake ? 1 : sustain);
    const response = breakingLoose > car.drift ? 16 : 6;
    car.drift = lerp(car.drift, breakingLoose, 1 - exp(-response * dt));

    const { lateral, longitudinal, yawTorque } = axleForces(
      car,
      steerAngle,
      slip,
      pedal,
      braking,
      handbrake,
      surface,
    );
    const thrust = longitudinal + (nitro ? 14 : 0);
    const overrun = !pedal && !handbrake ? smooth(speed / 10) * 1.65 : 0;
    const drag = 0.56 + speed * speed * (throttle ? 0.0039 : 0.0056) + overrun;
    const hill = speed > 0.4 ? 9.81 * sin(surface.grade ?? 0) * cos(car.heading) : 0;
    const slidePower = !braking && !handbrake ? car.drift * throttle : 0;
    const scrub = lateral * sin(slip);
    const acceleration = thrust * cos(slip) - scrub + max(0, scrub) * 0.55 * slidePower - hill;
    const previousSpeed = car.speed;
    const nextSpeed = previousSpeed + acceleration * dt;
    if ((braking || handbrake) && speed <= abs(acceleration) * dt + 0.15) {
      stop(car);
      if (reverse && !throttle && !handbrake) car.hold = 0.35;
      return;
    }
    const rolling = sign(nextSpeed) * max(0, abs(nextSpeed) - drag * dt);
    car.speed = clamp(rolling, -spec.reverseLimit, spec.speedLimit);
    const actual = (car.speed - previousSpeed) / dt;
    car.acceleration = lerp(car.acceleration, actual, 1 - exp(-9 * dt));

    // At walking speed the geometric steering model avoids dividing by very
    // small velocities. Above it the front and rear moments steer the body.
    const dynamic = smooth((speed - 3) / 5);
    const yawAcceleration = yawTorque / spec.yawInertiaPerMass;
    const bicycleRate = (car.speed * tan(steerAngle)) / spec.wheelbase;
    const transverse = thrust * sin(slip) + lateral * cos(slip);
    const releasing = 1 - smooth(abs(car.steer) / 0.55);
    const turnRate =
      (transverse / (sign(car.speed || 1) * max(3, speed))) *
      (1 - releasing * smooth(abs(slip) / 0.24) * 0.72);
    // Help the driver hold a slide on digital controls. Lifting restores grip,
    // countersteering can carry the rotation through into the next corner.
    const desiredSlip = 0.34 * car.steer * car.drift;
    const stability = max(car.drift, smooth((abs(slip) - 0.09) / 0.24));
    const correction =
      (desiredSlip - slip) * (10 + 22 * stability) + (turnRate - car.yawRate) * (3.7 + 4 * stability);
    const damping = 0.55 + 7 * releasing * (1 - stability);
    const freeYaw = car.yawRate + (yawAcceleration + correction - damping * car.yawRate) * dt;
    car.yawRate = lerp(bicycleRate, freeYaw, dynamic);
    car.yaw += car.yawRate * dt;
    car.heading = lerp(car.yaw, car.heading + turnRate * dt, dynamic);
    car.sliding = smooth((abs(car.yaw - car.heading) - 0.055) / 0.34) * fast;
  }

  return { createVehicle, resetMotion, stop, step };
})();
