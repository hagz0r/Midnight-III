'use strict';

// Suspension lines run down the vehicle's up axis. The mesh in Midnight III
// already has its wheels at ride height, so add the static sag to the ray length.
const Suspension = (() => {
  const { clamp, sub } = GameMath;
  const { add, scale, dot, speedAt, effectiveMass, apply } = VehicleBody;
  const { min, max, sin, cos, tan } = Math;

  function createWheels(spec) {
    const wheels = [];
    const rest = 1 / (4 * spec.springForce);
    for (const front of [true, false]) {
      const z = front ? spec.frontAxle : spec.rearAxle;
      const bias = front ? spec.springBias : 1 - spec.springBias;
      for (const side of [-1, 1]) {
        wheels.push({ front, x: side * spec.halfTrack, z, rest, bias });
      }
    }
    return wheels;
  }

  function reset(car) {
    car.heaveV = car.spring = 0;
    car.lean = car.leanV = car.pitchCar = car.pitchV = 0;
    car.contacts = 4;
    for (const wheel of car.wheels) {
      wheel.ground = wheel.curb = 0;
      wheel.compression = wheel.rest;
      wheel.load = 2 * wheel.bias;
      wheel.count = 4;
      wheel.point = [wheel.x, wheel.z, -car.handling.originHeight];
    }
  }

  function endPoint(spec, frame, wheel) {
    const axle = add(scale(frame.right, wheel.x), scale(frame.forward, wheel.z));
    return sub(axle, scale(frame.up, spec.originHeight + wheel.rest * spec.springTravel));
  }

  function contact(car, wheel) {
    const point = wheel.point;
    return {
      x: car.x + point[0],
      z: car.z + point[1],
      y: car.elevation + car.spring + car.handling.originHeight + point[2],
    };
  }

  // Intersect each suspension line with the tangent plane at its own road sample.
  // The draw pass also traces the interpolated pose so the tyres stay on the deck.
  function trace(car, frame, roadAt, grade = 0) {
    const spec = car.handling;
    for (const wheel of car.wheels) {
      const end = endPoint(spec, frame, wheel);
      let ground;
      if (roadAt) {
        const sample = roadAt(car.x + end[0], car.z + end[1]);
        wheel.curb = sample.curb;
        wheel.normal = sample.normal;
        wheel.ground = sample.height - car.elevation;
        ground = wheel.ground;
      } else {
        wheel.normal = [0, -sin(grade), cos(grade)];
        ground = wheel.ground + end[1] * tan(grade);
      }
      const distance = (spec.originHeight + car.spring + end[2] - ground) * wheel.normal[2];
      const travel = -distance / max(0.001, dot(frame.up, wheel.normal));
      const stroke = clamp(travel, 0, spec.springTravel + spec.wheelRadius);
      wheel.point = add(end, scale(frame.up, stroke));
      wheel.compression = stroke / spec.springTravel;
    }
  }

  function spring(body, wheel, ticks) {
    const spec = body.spec;
    const stress = wheel.compression * wheel.bias * spec.springForce;
    wheel.load = min(2, 8 * stress);
    wheel.count = wheel.compression > 0 ? 4 : max(0, wheel.count - ticks);
    wheel.support = stress * spec.mass * 0.016 * ticks;
    if (wheel.compression) apply(body, wheel.point, scale(wheel.normal, wheel.support));
  }

  function damp(body, wheel, ticks) {
    const { normal } = wheel;
    const speed = dot(speedAt(body, wheel.point), normal);
    const target = wheel.normalSpeed * min(1, ticks * body.spec.damping);
    // Previous dampers may already have removed part or all of this wheel's speed.
    const delta = clamp(target, min(0, speed), max(0, speed));
    const mass = effectiveMass(body.spec, sub(wheel.point, body.center), normal);
    // The executable's spring damping cap is an external variable in GTA Reversed.
    // Limit rebound to the supporting impulse so the spring cannot pull on the road.
    const impulse = min(mass * delta, wheel.support);
    apply(body, wheel.point, scale(normal, -impulse));
  }

  function support(car, body, surface, ticks) {
    trace(car, body, surface.roadAt, surface.grade);
    const { wheels } = car;
    // The shader indexes wheels by axle. The original suspension iterates by side.
    const order = [wheels[0], wheels[2], wheels[1], wheels[3]];
    for (const wheel of order) spring(body, wheel, ticks);
    for (const wheel of order) wheel.normalSpeed = dot(speedAt(body, wheel.point), wheel.normal);
    for (const wheel of order) {
      if (wheel.compression) damp(body, wheel, ticks);
    }

    // Snapshot every contact before the first tyre changes the body's velocity.
    car.contacts = 0;
    for (const wheel of wheels) {
      wheel.velocity = speedAt(body, wheel.point);
      if (wheel.count > 0) car.contacts++;
    }
  }

  return { createWheels, reset, trace, contact, support };
})();
