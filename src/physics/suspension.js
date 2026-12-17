'use strict';

// The four springs support one body. Positive pitch raises the nose,
// positive roll raises the right side. Ground heights are relative to the deck.
const Suspension = (() => {
  const { clamp } = GameMath;
  const { cos, sin, min, max } = Math;
  const gravity = 20; // 0.008 metres per reference tick squared

  function createWheels(spec) {
    const wheels = [];
    for (const front of [true, false]) {
      const z = front ? spec.frontAxle : spec.rearAxle;
      const arm = z - spec.centerForward;
      const bias = front ? spec.springBias : 1 - spec.springBias;
      const support = front ? spec.centerForward - spec.rearAxle : spec.frontAxle - spec.centerForward;
      const weight = (gravity * support) / (2 * (spec.frontAxle - spec.rearAxle));
      const stiffness = 40 * spec.springForce * bias;
      for (const side of [-1, 1]) {
        const x = side * spec.halfTrack;
        const damping = (50 * spec.damping) / (1 + ((x * x + arm * arm) * spec.mass) / spec.turnMass);
        wheels.push({ front, x, z, arm, stiffness, damping, rest: weight / stiffness });
      }
    }
    return wheels;
  }

  function reset(car) {
    car.heave = car.heaveV = car.spring = 0;
    car.lean = car.leanV = car.pitchCar = car.pitchV = 0;
    for (const wheel of car.wheels) {
      wheel.ground = wheel.curb = 0;
      wheel.compression = wheel.rest;
      wheel.load = (4 * wheel.rest * wheel.stiffness) / gravity;
    }
  }

  function contact(car, wheel) {
    const c = cos(car.yaw);
    const s = sin(car.yaw);
    const dz = c * wheel.z - s * wheel.x;
    const droop =
      car.heave + car.lean * wheel.x + car.pitchCar * wheel.arm - wheel.rest * car.handling.springTravel;
    return {
      x: car.x + s * wheel.z + c * wheel.x,
      z: car.z + dz,
      y: car.elevation + max(wheel.ground, droop) + dz * Math.tan(car.deckSlope),
    };
  }

  function support(car, dt) {
    const { springTravel, mass, turnMass } = car.handling;
    let lift = -gravity;
    let roll = 0;
    let pitch = 0;
    let grounded = 0;
    for (const wheel of car.wheels) {
      const { x, arm, rest, stiffness, damping } = wheel;
      const height = car.heave + car.lean * x + car.pitchCar * arm - wheel.ground;
      const velocity = car.heaveV + car.leanV * x + car.pitchV * arm;
      wheel.compression = clamp(rest - height / springTravel);
      const spring = wheel.compression * stiffness;
      wheel.load = min(2, (4 * spring) / gravity);
      if (!wheel.compression) continue;
      grounded++;
      const bottom = max(0, -height - (1 - rest) * springTravel);
      const force = max(0, spring - damping * velocity) + bottom * 250;
      lift += force;
      roll += force * x;
      pitch += force * arm;
    }
    car.heaveV += lift * dt;
    car.leanV += (roll * mass * dt) / turnMass;
    car.pitchV += (pitch * mass * dt) / turnMass;
    return grounded;
  }

  function integrate(car, dt) {
    const drag = 0.99 ** (50 * dt);
    car.leanV *= drag;
    car.pitchV *= drag;
    car.heave += car.heaveV * dt;
    car.lean += car.leanV * dt;
    car.pitchCar += car.pitchV * dt;
    car.spring = car.heave - car.pitchCar * car.handling.centerForward;
  }

  return { gravity, createWheels, reset, contact, support, integrate };
})();
