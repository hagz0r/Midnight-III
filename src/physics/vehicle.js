'use strict';

// Distances in metres, time in seconds. Positive yaw turns right. The body angle
// and the direction of the signed velocity are independent, including in reverse.
const VehiclePhysics = (() => {
  const { abs, asin, atan2, cos, exp, hypot, max, min, sin } = Math;
  const { clamp, lerp, smooth } = GameMath;
  const degree = Math.PI / 180;

  // Base TAXI (420) parameters from MTA CHandlingManager, entry 19. Axle positions
  // match the Midnight III mesh. Cornering is calibrated for this wheelbase and map.
  const taxi = Object.freeze({
    mass: 1450,
    turnMass: 4056.4,
    centerForward: 0.3,
    centerHeight: 0.72 - 0.25,
    bumperHeight: 0.35,
    frontAxle: 1.716,
    rearAxle: -1.72,
    halfTrack: 0.97,
    drag: 2.2 / 2000,
    gears: 5,
    maxKmh: 180,
    engineAcceleration: 7.6,
    inertia: 10,
    steeringLock: 35 * degree,
    slipAllowance: 5.5 * degree,
    corneringGrip: 1.4,
    brakeForce: 9.1,
    brakeBias: 0.6,
    traction: 0.8,
    tractionLoss: 0.75,
    tractionBias: 0.45,
    springForce: 1.4,
    damping: 0.1,
    springTravel: 0.25 + 0.15,
    springBias: 0.54,
    restitution: 0.05,
    // Rubber against road, hard pavement and the low-grip winter surface.
    tarmac: 4.5,
    pavement: 3.6,
    winter: 2.8,
  });

  function stop(car) {
    car.speed = car.yawRate = car.acceleration = 0;
    car.heading = car.yaw;
    car.sliding = car.tireSlip = car.wheelSpin = 0;
    car.boost = car.throttle = 0;
    car.brake = 1;
    car.steer = car.steerAngle = 0;
    for (const wheel of car.wheels) {
      wheel.slip = 0;
      wheel.state = 'rolling';
    }
    Transmission.reset(car);
  }

  function resetMotion(car) {
    stop(car);
    Suspension.reset(car);
    car.engineRPM = 890;
    car.brake = car.nitroCooldown = 0;
  }

  function createVehicle(tuning) {
    const handling = { ...taxi, ...tuning };
    Object.assign(handling, Transmission.configure(handling));
    const car = { handling, wheels: Suspension.createWheels(handling), yaw: 0 };
    resetMotion(car);
    return car;
  }

  // Keyboard steering is filtered before the signed square. The speed limiter
  // lets go when the driver steers into the skid or pulls the handbrake.
  function steering(car, input, handbrake, forward, right, dt) {
    const { steeringLock, tarmac, traction, slipAllowance, speedLimit } = car.handling;
    const unwinding = !input || input * car.steer < 0;
    car.steer = lerp(car.steer, input, min(1, (unwinding ? 16 : 10) * dt));
    const demand = car.steer * abs(car.steer);
    const counter = demand * car.yawRate < 0 && demand * right > 0 && abs(right) > 2.5;
    let limit = steeringLock;
    if (forward > 0.5 && !counter && !handbrake) {
      const curve = (40 * tarmac * traction) / (forward * forward);
      // Allow for front tire slip at full lock. A short correction still uses
      // almost entirely the speed-dependent steering angle.
      const slip = slipAllowance * smooth((2 * forward) / speedLimit - 1) * abs(demand);
      limit = min(limit, asin(min(1, curve)) + slip);
    }
    car.steerAngle = limit * demand;
  }

  // A tire cancels local contact velocity up to its combined grip limit.
  // Reference behaviour: CAutomobile::ProcessCarWheelPair and CVehicle::ProcessWheel
  // in gta-reversed/gta-reversed@7beed6d, expressed as accelerations in m/s².
  function tire(car, wheel, motion, road, dt) {
    if (!wheel.compression) {
      wheel.state = 'air';
      wheel.slip = 0;
      return;
    }
    const spec = car.handling;
    const { front, x, arm } = wheel;
    const s = front ? motion.sin : 0;
    const c = front ? motion.cos : 1;
    const forward = motion.forward - x * car.yawRate;
    const right = motion.right + arm * car.yawRate;
    const rolling = forward * c + right * s;
    const lateral = right * c - forward * s;
    const bias = front ? spec.tractionBias : 1 - spec.tractionBias;
    const surface = road * lerp(1, spec.pavement / spec.tarmac, wheel.curb);
    // At 120 Hz a small slip can already saturate the requested correction.
    // Keep peak cornering force through small angles, then blend to sliding friction.
    const slipAngle = atan2(abs(lateral), max(4, abs(rolling)));
    const cornering = motion.cornering * (1 - smooth((slipAngle - 10 * degree) / (25 * degree)));
    let grip = 5 * spec.traction * bias * surface * wheel.load;
    if (wheel.state === 'skidding') grip *= lerp(spec.tractionLoss, 1, cornering);
    if (wheel.state === 'locked') grip *= spec.tractionLoss;
    if (wheel.state === 'spinning') grip *= spec.tractionLoss * (1 - 0.2 * abs(motion.pedal));

    const driven = front && motion.thrust !== 0;
    // Past 20 degrees of tire slip the powered fronts progressively scrub.
    // This lets the nose settle after releasing the handbrake.
    if (driven) grip *= lerp(1, spec.tractionLoss, smooth(slipAngle / (20 * degree) - 1));
    const biasBrake = front ? spec.brakeBias : 1 - spec.brakeBias;
    const brake = 2 * biasBrake * spec.brakeForce * motion.brake;
    const handbrake = !front && motion.handbrake;
    const sideGrip = handbrake ? grip : grip * lerp(1, spec.corneringGrip, cornering);
    const resistance = motion.pedal ? 0 : (0.9 * 2500) / spec.mass;
    // The service brake shares grip with steering. Only the handbrake
    // demands a complete stop at the rear contact patches.
    const slow = min(grip, max(brake, resistance));
    const stop = -rolling * motion.correction;
    let push = driven ? motion.thrust : handbrake ? stop : clamp(stop, -slow, slow);
    let turn = -lateral * motion.correction;
    if (driven || motion.brake) turn = clamp(turn, -sideGrip, sideGrip);
    const demand = grip > 0 ? hypot(push / grip, turn / sideGrip) : Infinity;
    const locked = handbrake || (brake > grip && abs(turn) < 0.1 * sideGrip);
    let state = locked && abs(rolling) > 0.25 ? 'locked' : 'rolling';
    if (demand > 1) {
      const spinning = driven && abs(push) > grip * (rolling > 7.5 ? 0.6 : 0.3);
      if (state !== 'locked') state = spinning && motion.pedal > 0 ? 'spinning' : 'skidding';
      push /= demand;
      turn /= demand;
    }
    wheel.state = state;
    const scrub = state === 'locked' ? abs(rolling) : abs(lateral);
    const spin = state === 'spinning' ? smooth((demand - 1) * 2) : 0;
    const slip = max(spin, smooth((scrub - 1.6) / 7));
    wheel.slip = lerp(wheel.slip, slip, 1 - exp(-dt * (slip > wheel.slip ? 20 : 10)));
    car.wheelSpin = max(car.wheelSpin, spin);
    car.tireSlip = max(car.tireSlip, wheel.slip);

    // All four contacts see the same pre-impulse velocity. The effective mass
    // for rotation depends on the force direction and its lever about the body.
    const sideForce = c * turn + s * push;
    const driveForce = c * push - s * turn;
    const moment = arm * sideForce - x * driveForce;
    const lever = (wheel.z * sideForce - x * driveForce) / max(1e-8, hypot(push, turn));
    const inverseInertia = 1 / (spec.turnMass / spec.mass + lever * lever + spec.centerHeight ** 2);
    motion.side += sideForce;
    motion.drive += driveForce;
    motion.yaw += moment * inverseInertia;
    car.leanV += sideForce * spec.centerHeight * inverseInertia * dt;
    car.pitchV += driveForce * spec.centerHeight * inverseInertia * dt;
  }

  function setVelocity(car, right, forward) {
    const speed = hypot(right, forward);
    const direction = forward < 0 ? -1 : 1;
    car.speed = speed * direction;
    car.heading = car.yaw + (speed ? atan2(right * direction, abs(forward)) : 0);
  }

  function step(car, controls, surface, dt) {
    if (dt <= 0) return;
    const spec = car.handling;
    const { throttle = 0, reverse = 0, turn = 0, handbrake = false, nitro = false } = controls;
    const { rain = 0, ice = 0, grade = 0 } = surface;
    const before = car.speed;
    const angle = car.heading - car.yaw;
    const forward = before * cos(angle);
    const right = before * sin(angle);
    const input = throttle - reverse;
    const opposing = input * forward < 0 && abs(forward) >= 0.5;
    const hold = throttle > 0.59 && reverse > 0.59 && abs(forward) < 0.5;
    const pedal = opposing || hold ? 0 : input;
    const brake = hold ? 1 : opposing ? abs(input) : 0;
    car.throttle = abs(pedal);
    car.brake = handbrake ? 1 : brake;
    steering(car, turn, handbrake, forward, right, dt);
    const contacts = Suspension.support(car, dt);
    const driven = car.wheels[0].compression > 0 || car.wheels[1].compression > 0;
    const motion = {
      forward,
      right,
      pedal,
      brake,
      handbrake,
      sin: sin(car.steerAngle),
      cos: cos(car.steerAngle),
      thrust: Transmission.drive(car, forward, pedal, nitro, driven, dt),
      correction: 1 / (dt * max(1, contacts)),
      cornering: smooth((forward - 7) / 18),
      drive: 0,
      side: 0,
      yaw: 0,
    };
    car.wheelSpin = car.tireSlip = 0;
    const road = lerp(spec.tarmac * (1 - 0.12 * rain), spec.winter, ice);
    for (const wheel of car.wheels) tire(car, wheel, motion, road, dt);

    const drag = (1 - (abs(before) * spec.drag) / 50) ** (dt * 50);
    const hill = contacts ? Suspension.gravity * sin(grade) * cos(car.yaw) : 0;
    const along = forward * drag + (motion.drive - hill) * dt;
    const across = right * drag + motion.side * dt;
    setVelocity(car, across, along);
    if ((!pedal && abs(car.speed) < 0.08) || (input * forward < 0 && abs(car.speed) < 0.5)) {
      car.speed = 0;
      car.heading = car.yaw;
    }
    car.yawRate = car.yawRate * 0.99 ** (50 * dt) + motion.yaw * dt;
    car.yaw += car.yawRate * dt;
    Suspension.integrate(car, dt);
    const longitudinal = (along - forward) / dt;
    car.acceleration = lerp(car.acceleration, longitudinal, 1 - exp(-dt * 9));
    const rearSlip = max(car.wheels[2].slip, car.wheels[3].slip);
    car.sliding =
      smooth((abs(car.yaw - car.heading) - 0.075) / 0.43) * rearSlip * smooth((car.speed - 3) / 6);
  }

  return { createVehicle, resetMotion, stop, step, setVelocity };
})();
