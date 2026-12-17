'use strict';

// Player TAXI (420), GTA Reversed @ 7beed6d, CAutomobile::ProcessControl,
// ProcessCarWheelPair and CVehicle::ProcessWheel. The game uses positive yaw to the right.
const VehiclePhysics = (() => {
  const { abs, asin, cos, exp, hypot, max, min, sin } = Math;
  const { clamp, lerp, smooth, cross, sub, unit } = GameMath;
  const { frequency, scale, add, dot, effectiveMass } = VehicleBody;
  const stepSeconds = 1 / 25; // PC frame limiter. Some contact and inertia terms are per frame.

  // Handling values from MTA CHandlingManager, entry 19. The acceleration
  // already includes the handling file's 0.4 conversion.
  const taxi = Object.freeze({
    mass: 1450,
    turnMass: 4056.4,
    centerForward: 0.3,
    centerUp: -0.25,
    drag: 2.2 / 2000,
    gears: 5,
    maxKmh: 180,
    engineAcceleration: 7.6,
    inertia: 10,
    steeringLock: (35 * Math.PI) / 180,
    brakeForce: 9.1,
    brakeBias: 0.6,
    traction: 0.8,
    tractionLoss: 0.75,
    tractionBias: 0.45,
    springForce: 1.4,
    damping: 0.1,
    upperLimit: 0.25,
    lowerLimit: -0.15,
    springBias: 0.54,
    restitution: 0.05,
    // open.mp SDK VehicleModels[420 - 400], metres relative to the model origin.
    // vehicles.ide lists the tyre diameter for each axle.
    width: 2.41,
    length: 5.91,
    height: 1.77,
    frontAxle: 1.64,
    rearAxle: -1.64,
    halfTrack: 0.92,
    wheelZ: -0.35,
    wheelRadius: 0.7 / 2,
    tireHalfWidth: 0.112, // Procedural taxi tread
    frontBumperZ: -0.28,
    rearBumperZ: -0.32,
    driverSeat: Object.freeze([-0.52, 0.06, -0.14]),
    rearSeat: Object.freeze([0.52, -1.03, -0.11]),
    // Surface groups used by the Midnight III map.
    bodyFriction: 2,
    tarmac: 4.5,
    winter: 2.8,
    offRoadAbility2: true, // TAXI handling flag 0x200000
    wetGrip: -0.12,
  });

  function stop(car) {
    car.speed = car.yawRate = car.acceleration = 0;
    car.friction = null;
    car.heading = car.yaw;
    car.sliding = car.tireSlip = car.wheelSpin = 0;
    car.boost = car.throttle = car.pedal = 0;
    car.brake = 1;
    car.steer = car.steerAngle = 0;
    for (const wheel of car.wheels) {
      wheel.slip = 0;
      wheel.angularSpeed = wheel.rotation = 0;
      wheel.state = 'rolling';
      wheel.beforeLift = 'rolling';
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
    Object.assign(handling, Suspension.configure(handling), Transmission.configure(handling));
    const car = {
      handling,
      hull: VehicleHull.taxi(handling),
      boundRadius: hypot(handling.width, handling.length, handling.height) / 2,
      alreadySkidding: false,
      wheels: Suspension.createWheels(handling),
      x: 0,
      z: 0,
      yaw: 0,
      elevation: 0,
      deckSlope: 0,
    };
    resetMotion(car);
    return car;
  }

  function controls(car, input, forward, ticks) {
    const { turn = 0, throttle = 0, reverse = 0, handbrake = false } = input;
    car.steer = clamp(car.steer + ((turn - car.steer) * ticks) / 5, -1, 1);
    const demand = throttle - reverse;
    const stopped = abs(forward) < 0.01;
    const burnout = stopped && throttle * 255 > 150 && reverse * 255 > 150;
    const braking =
      !stopped && (forward > 0 ? demand < 0 : demand >= 0 && (car.pedal <= 0.5 || forward <= -0.15));
    car.pedal = burnout ? throttle : braking ? 0 : demand;
    car.throttle = abs(car.pedal);
    const brake = burnout ? reverse : braking ? abs(demand) : 0;
    car.brake = handbrake ? 1 : brake;
    return (brake * car.handling.brakeForce * ticks) / frequency ** 2;
  }

  function steering(car, body, forward, traction, handbrake) {
    const { steeringLock, tarmac } = body.spec;
    let limit = steeringLock;
    const side = dot(body.move, body.right);
    const counter = car.steer * side > 0 && abs(side) > 0.05;
    const leftContact = car.wheels[0].count > 0 || car.wheels[2].count > 0;
    if (forward > 0.01 && leftContact && !counter && !handbrake) {
      limit = min(limit, asin(min(1, (16 * tarmac * traction) / (forward * forward))));
    }
    car.steerAngle = car.steer * abs(car.steer) * limit;
  }

  function airControl(body, input, ticks) {
    const { turn, throttle, handbrake } = input;
    if (!turn || (throttle && !handbrake)) return;
    const axis = handbrake ? body.up : body.forward;
    if (Math.sign(turn) * dot(body.spin, axis) <= -0.02) return;
    const force = scale(body.right, 0.0007 * min(3000, body.spec.turnMass) * turn * ticks);
    const center = [0, body.spec.centerForward, body.spec.centerUp];
    const point = add(center, handbrake ? body.forward : body.up);
    VehicleBody.turn(body, point, force);
  }

  // The shift sound triggers a short pitch impulse after contact speeds have
  // been sampled. ProcessControl skips it in the first-person camera.
  function gearChange(car, body, forward) {
    if (car.pedal <= 0.4 || forward <= 0.15) return;
    const [fl, fr, rl, rr] = car.wheels;
    if (!(fl.compression || fr.compression) || !(rl.compression || rr.compression)) return;
    const impulse = scale(body.up, -0.008 * min(body.spec.turnMass, 2500));
    VehicleBody.turn(body, scale(body.forward, -1), impulse);
  }

  function wheelFeedback(car, wheel, lateral, rolling, demand, dt) {
    const scrub = wheel.state === 'locked' ? abs(rolling) : abs(lateral);
    const spin = wheel.state === 'spinning' ? smooth((demand - 1) * 2) : 0;
    const slip = max(spin, smooth((scrub * frequency - 1.6) / 7));
    wheel.slip = lerp(wheel.slip, slip, 1 - exp(-dt * (slip > wheel.slip ? 20 : 10)));
    car.tireSlip = max(car.tireSlip, wheel.slip);
  }

  // ProcessWheelRotation is evaluated after movement. It drives the hub and
  // engine sound independently of the friction calculation at the contact.
  function rotateWheels(car, motion) {
    const body = VehicleBody.read(car);
    const front = add(scale(body.forward, motion.cos), scale(body.right, motion.sin));
    let spin = 0;
    for (const wheel of car.wheels) {
      if (!wheel.count) {
        if (wheel.front && car.throttle > 0.5) spin += 10;
        if (!wheel.front || !motion.thrust) wheel.angularSpeed *= 0.95;
        else if (motion.thrust > 0 && wheel.angularSpeed < 1) wheel.angularSpeed -= 0.1;
        else if (motion.thrust < 0 && wheel.angularSpeed > -1) wheel.angularSpeed += 0.05;
      } else if (wheel.state === 'spinning') {
        wheel.angularSpeed = -1.1;
        spin++;
      } else if (wheel.state === 'locked') {
        wheel.angularSpeed = 0;
      } else {
        const speed = VehicleBody.speedAt(body, wheel.point);
        wheel.angularSpeed = -dot(speed, wheel.front ? front : body.forward) / body.spec.wheelRadius;
      }
      wheel.rotation += wheel.angularSpeed * motion.ticks;
    }
    const target = spin / 2;
    const decay = target < car.wheelSpin ? 0.7 : 0.95;
    car.wheelSpin = lerp(target, car.wheelSpin, decay ** motion.ticks);
  }

  function tire(car, body, wheel, motion) {
    if (!wheel.count) {
      if (wheel.state !== 'air') wheel.beforeLift = wheel.state;
      wheel.state = 'air';
      wheel.slip = 0;
      return;
    }
    const { spec } = body;
    const { front, velocity, normal } = wheel;
    const { handbrake, ticks } = motion;
    const forward = unit(sub(body.forward, scale(normal, dot(body.forward, normal))));
    const right = unit(cross(forward, normal));
    const along = front ? add(scale(forward, motion.cos), scale(right, motion.sin)) : forward;
    const across = front ? sub(scale(right, motion.cos), scale(forward, motion.sin)) : right;
    const rolling = dot(velocity, along);
    const lateral = dot(velocity, across);
    const bias = front ? spec.tractionBias : 1 - spec.tractionBias;
    // Both pavement and tarmac belong to ROAD. The curb changes the normal and load.
    let adhesion = motion.road * motion.traction * wheel.load * 2 * bias * ticks;
    const previous = wheel.state === 'air' ? wheel.beforeLift : wheel.state;
    if (previous !== 'rolling') {
      // ProcessWheel's static latch lasts for the simulation, including later launches.
      car.alreadySkidding = true;
      adhesion *= spec.tractionLoss;
    }
    if (previous === 'spinning') adhesion *= 1 - 0.2 * car.throttle;

    const brakeBias = front ? spec.brakeBias : 1 - spec.brakeBias;
    let brake = (!front && handbrake ? 20000 : motion.brake) * 2 * brakeBias;
    const driven = front && !brake && motion.thrust !== 0;
    let push = 0;
    let side = -lateral / car.contacts;
    let state = 'rolling';
    if (driven) {
      push = motion.thrust;
      side = clamp(side, -adhesion, adhesion);
    } else if (rolling !== 0) {
      push = -rolling / car.contacts;
      if (!brake && car.throttle < 0.01) brake = 0.9 / spec.mass;
      if (brake > adhesion) {
        if (abs(rolling) > 0.005) state = 'locked';
      } else {
        push = clamp(push, -brake, brake);
      }
    }

    const requested = hypot(push, side);
    if (requested > adhesion) {
      if (state !== 'locked') {
        const threshold = front && rolling > 0.15 ? 0.6 : 0.3;
        state = driven && abs(push) > threshold * adhesion ? 'spinning' : 'skidding';
      }
      let fraction = adhesion / requested;
      if (!car.alreadySkidding) {
        fraction *= spec.tractionLoss;
        if (state === 'spinning') fraction *= 1 - 0.2 * car.throttle;
      }
      push *= fraction;
      side *= fraction;
    }
    wheel.state = state === 'spinning' && car.pedal < 0 ? 'rolling' : state;
    wheelFeedback(car, wheel, lateral, rolling, adhesion ? requested / adhesion : 0, ticks / frequency);
    if (!push && !side) return;

    // GetMass uses the contact relative to the model origin, while ApplyTurnForce
    // uses the lever about the centre of mass. They differ on both axles.
    const impulse = add(scale(along, push), scale(across, side));
    body.move = add(body.move, impulse);
    const mass = effectiveMass(spec, wheel.point, unit(impulse));
    VehicleBody.turn(body, wheel.point, scale(impulse, mass));
  }

  function step(car, input, surface, dt) {
    if (dt <= 0) return;
    const { rain = 0, ice = 0 } = surface;
    const ticks = min(3, dt * frequency);
    const body = VehicleBody.read(car);
    const { spec } = body;
    const before = dot(body.move, body.forward);
    const brake = controls(car, input, before, ticks);
    if (!car.contacts) airControl(body, input, ticks);
    VehicleBody.gravityAndDrag(body, ticks);
    car.friction = null;
    Suspension.support(car, body, surface, ticks);
    const forward = dot(body.move, body.forward);
    if (input.gearChange && !brake) gearChange(car, body, forward);
    const driven = car.wheels[0].count > 0 || car.wheels[1].count > 0;
    const thrust = Transmission.drive(car, forward, car.pedal, input.nitro, driven, ticks);
    const traction = (spec.traction / 250) * 0.25;
    steering(car, body, forward, traction, input.handbrake);
    // The winter surface maps to the WET adhesion group, above ROAD.
    const winterGrip = spec.winter * (spec.offRoadAbility2 ? 1.4 : 1);
    const motion = {
      ticks,
      brake,
      thrust,
      traction,
      handbrake: input.handbrake,
      sin: sin(car.steerAngle),
      cos: cos(car.steerAngle),
      road: lerp(spec.tarmac * (1 + spec.wetGrip * rain), winterGrip, ice),
    };
    car.tireSlip = 0;
    for (const wheel of car.wheels) tire(car, body, wheel, motion);
    if (
      !car.pedal &&
      body.move.every((v) => abs(v) < 0.005) &&
      car.wheels.some((wheel) => wheel.compression)
    ) {
      body.move.fill(0);
      body.spin[2] = 0;
    }

    const next = VehicleBody.integrate(car, body, ticks, surface.collide);
    rotateWheels(car, motion);
    const longitudinal = ((dot(body.move, body.forward) - before) * frequency) / dt;
    car.acceleration = lerp(car.acceleration, longitudinal, 1 - exp(-dt * 9));
    const rearSlip = max(car.wheels[2].slip, car.wheels[3].slip);
    car.sliding =
      smooth((abs(car.yaw - car.heading) - 0.075) / 0.43) * rearSlip * smooth((car.speed - 3) / 6);
    Transmission.updateRPM(car, driven, dt);
    return next;
  }

  return { createVehicle, resetMotion, stop, step, stepSeconds };
})();
