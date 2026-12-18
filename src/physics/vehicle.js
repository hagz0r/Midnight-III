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
    frontDrive: true,
    gearBoost: 3,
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
    offRoadAbility2: true, // TAXI handling flag 0x200000
  });

  function stop(car) {
    car.speed = car.yawRate = car.acceleration = car.lateralAcceleration = 0;
    car.friction = null;
    car.heading = car.yaw;
    car.sliding = car.tireSlip = car.wheelSpin = car.rearLock = 0;
    car.boost = car.throttle = car.pedal = 0;
    car.brake = 1;
    car.steer = car.steerAngle = 0;
    for (const wheel of car.wheels) {
      wheel.slip = 0;
      wheel.angularSpeed = wheel.rotation = 0;
      wheel.state = 'rolling';
      wheel.beforeLift = 'rolling';
    }
  }

  function resetMotion(car, idling = true) {
    stop(car);
    car.airHeight = 0;
    Transmission.reset(car, idling);
    Suspension.reset(car);
    car.engineRPM = 890;
    car.brake = car.nitroCooldown = 0;
  }

  function model(tuning, type) {
    const handling = { ...taxi, ...tuning };
    Object.assign(handling, Suspension.configure(handling), Transmission.configure(handling));
    const hull = VehicleHull.create(handling, type);
    return { handling, hull, boundRadius: hull.boundRadius };
  }

  // The fleet has one sedan mesh. Match its wheel locations while using
  // separate PC handling entries for each civilian variant (MTA indices).
  const sedan = {
    width: 2.188,
    length: 5.64,
    height: 1.72,
    frontAxle: 1.716,
    rearAxle: -1.72,
    halfTrack: 0.972,
    tireHalfWidth: 0.122,
    wheelRadius: 0.406,
    frontBumperZ: -0.34,
    rearBumperZ: -0.34,
  };
  const civilian = {
    ...sedan,
    maxKmh: 160,
    brakeForce: 5.4,
    steeringLock: Math.PI / 6,
    traction: 0.7,
    tractionLoss: 0.8,
    offRoadAbility2: false,
    centerUp: 0,
    drag: 2 / 2000,
    springForce: 1,
    damping: 0.09,
  };
  const fleet = [
    model(sedan, 'sedan'), // TAXI 19
    model(
      {
        // VINCENT 100
        ...civilian,
        mass: 1800,
        turnMass: 3000,
        gears: 4,
        gearBoost: 4,
        engineAcceleration: 7.2,
        inertia: 20,
        tractionBias: 0.5,
        upperLimit: 0.32,
        lowerLimit: -0.16,
        springBias: 0.56,
      },
      'sedan',
    ),
    model(
      {
        // PRIMO 107
        ...civilian,
        mass: 1600,
        turnMass: 3300,
        centerForward: 0,
        drag: 2.2 / 2000,
        frontDrive: false,
        gears: 4,
        engineAcceleration: 7.2,
        inertia: 7,
        tractionBias: 0.54,
        springForce: 1.1,
        damping: 0.14,
        upperLimit: 0.32,
        lowerLimit: -0.14,
        springBias: 0.5,
      },
      'sedan',
    ),
    model(
      {
        // SUNRISE 109
        ...civilian,
        mass: 1600,
        turnMass: 3550,
        gearBoost: 5,
        engineAcceleration: 6.8,
        inertia: 5,
        tractionBias: 0.52,
        upperLimit: 0.3,
        lowerLimit: -0.12,
        springBias: 0.55,
      },
      'sedan',
    ),
  ];
  const rickshaw = model(
    {
      width: 1.56,
      length: 2.5,
      height: 1.8,
      frontAxle: 0.82,
      rearAxle: -0.82,
      halfTrack: 0.67,
      tireHalfWidth: 0.11,
      wheelRadius: 0.29,
      frontBumperZ: -0.25,
      rearBumperZ: -0.25,
      mass: 250,
      turnMass: (250 * taxi.turnMass) / taxi.mass,
      centerForward: 0.1,
    },
    'rickshaw',
  );

  function trafficModel(id) {
    return id === 4 ? rickshaw : (fleet[id] ?? fleet[0]);
  }

  function createVehicle(tuning) {
    return createBody(model(tuning, 'taxi'));
  }

  function createBody(chassis) {
    const car = {
      ...chassis,
      surfaces: VehicleSurfaces.standard,
      alreadySkidding: false,
      wheels: Suspension.createWheels(chassis.handling),
      x: 0,
      z: 0,
      yaw: 0,
      elevation: 0,
      deckSlope: 0,
    };
    resetMotion(car, false);
    return car;
  }

  function activateTraffic(t, surfaces) {
    if (t.handling) return;
    const pitch = t.pitch || 0;
    const car = createBody(trafficModel(t.id));
    Object.assign(t, car, {
      npc: true,
      surfaces,
      x: t.x,
      z: t.z,
      yaw: t.r,
      heading: t.r,
      pitchCar: pitch,
      elevation: t.h || 0,
      speed: t.v * cos(pitch),
      heaveV: t.v * sin(pitch),
      viaduct: t.h ? Roads.bridgeAxis(t.x, t.z) : null,
      contactAge: Infinity,
      stuckTime: -2,
      reverseTime: 0,
    });
  }

  function controls(car, input, forward, ticks) {
    if (car.npc) {
      car.steerAngle = input.steerAngle ?? 0;
      car.pedal = input.throttle ?? 0;
      car.throttle = abs(car.pedal);
      car.brake = input.brake ?? 0;
      return (car.brake * car.handling.brakeForce * ticks) / frequency ** 2;
    }
    if (input.arcade) {
      StreetDrive.controls(car, input, ticks / frequency);
      return 0;
    }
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
    const { steeringLock } = body.spec;
    const tarmac = car.surfaces.limit('WHEELBASE', 'TARMAC');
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
        if (wheel.driven && car.throttle > 0.5) spin += 10;
        if (!wheel.driven || !motion.thrust) wheel.angularSpeed *= 0.95;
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
    const grip = car.surfaces.wheelGrip(car, wheel);
    let adhesion = grip * motion.traction * 2 * bias * ticks;
    const previous = wheel.state === 'air' ? wheel.beforeLift : wheel.state;
    if (previous !== 'rolling') {
      // ProcessWheel's static latch lasts for the simulation, including later launches.
      car.alreadySkidding = true;
      adhesion *= spec.tractionLoss;
    }
    if (previous === 'spinning') adhesion *= 1 - 0.2 * car.throttle;

    const brakeBias = front ? spec.brakeBias : 1 - spec.brakeBias;
    let brake = (!front && handbrake ? 20000 : motion.brake) * 2 * brakeBias;
    const driven = wheel.driven && !brake && motion.thrust !== 0;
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

  // DoSoftGroundResistance acts on the last completed suspension contacts.
  function sandResistance(car, body, ticks) {
    const sand = car.wheels.find((w) => w.compression && car.surfaces.isSand(w.material));
    if (!sand) return;
    if (car.npc) {
      body.move = scale(body.move, 1 - 0.005 * (1 - sand.rain) * ticks);
      return;
    }
    let horizontal = sub(body.move, scale(body.up, dot(body.move, body.up)));
    const speed = hypot(...horizontal);
    let resistance = 0.005;
    if (speed > 0.3) {
      horizontal = scale(horizontal, 0.3 / speed);
      resistance *= max(0.2, 1 - 2 * speed);
    }
    if (body.spec.offRoadAbility2) resistance *= 0.3;
    if (sand.rain > 0.2) resistance *= 1.2 - sand.rain;
    body.move = sub(body.move, scale(horizontal, resistance * ticks));
  }

  function step(car, input, surface, dt) {
    if (dt <= 0) return;
    const ticks = min(3, dt * frequency);
    const body = VehicleBody.read(car);
    const { spec } = body;
    const before = dot(body.move, body.forward);
    const sideBefore = dot(body.move, body.right);
    const brake = controls(car, input, before, ticks);
    if (!car.npc && !car.contacts && !car.airHeight) airControl(body, input, ticks);
    sandResistance(car, body, ticks);
    VehicleBody.gravityAndDrag(body, ticks);
    car.friction = null;
    Suspension.support(car, body, surface, ticks, input.arcade);
    const forward = dot(body.move, body.forward);
    if (input.gearChange && !input.arcade && !brake) gearChange(car, body, forward);
    const driven = car.wheels.some((w) => w.driven && w.count > 0);
    const thrust = Transmission.drive(car, forward, car.pedal, input.nitro, driven, ticks);
    const traction = (spec.traction / 250) * 0.25;
    car.tireSlip = 0;
    if (input.arcade) StreetDrive.apply(car, body, input, dt);
    else {
      car.rearLock = 0;
      if (!car.npc) steering(car, body, forward, traction, input.handbrake);
    }
    const motion = {
      ticks,
      brake,
      thrust,
      traction,
      handbrake: input.handbrake,
      sin: sin(car.steerAngle),
      cos: cos(car.steerAngle),
    };
    if (car.airHeight) {
      // The hydraulic rams level the chassis in flight. Momentum still carries it
      // over the road and the collision solver still sees the entire vehicle.
      const pitchRate = (car.heaveV * 0.012 - car.pitchCar) * 6;
      const rollRate = (-0.19 * (input.turn || 0) - car.lean) * 6;
      body.spin[0] = (cos(car.yaw) * pitchRate - sin(car.yaw) * rollRate) / frequency;
      body.spin[1] = (-sin(car.yaw) * pitchRate - cos(car.yaw) * rollRate) / frequency;
      body.spin[2] *= 0.77;
      const floorSpeed = sin(car.deckSlope) * cos(car.heading) * car.speed;
      const above = car.spring - max(0, ...car.wheels.map((wheel) => wheel.ground));
      if (above < 0.55 && body.move[2] * frequency < floorSpeed - 3) {
        body.move[2] = (floorSpeed - 3) / frequency;
      }
      for (const wheel of car.wheels) {
        wheel.state = 'air';
        wheel.slip = 0;
      }
    } else if (!input.arcade) {
      for (const wheel of car.wheels) tire(car, body, wheel, motion);
    }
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
    // Both samples use the same axes. A spinning car in the air changes its
    // orientation without applying a cornering force to the driver.
    const longitudinal = ((dot(body.move, body.forward) - before) * frequency) / dt;
    const lateral = ((dot(body.move, body.right) - sideBefore) * frequency) / dt;
    const response = 1 - exp(-dt * 9);
    car.acceleration = lerp(car.acceleration, longitudinal, response);
    car.lateralAcceleration = lerp(car.lateralAcceleration, lateral, response);
    const rearSlip = max(car.wheels[2].slip, car.wheels[3].slip);
    car.sliding =
      smooth((abs(car.yaw - car.heading) - 0.075) / 0.43) * rearSlip * smooth((car.speed - 3) / 6);
    Transmission.updateRPM(car, driven, dt, input.arcade);
    return next;
  }

  return { createVehicle, trafficModel, activateTraffic, resetMotion, stop, step, stepSeconds };
})();
