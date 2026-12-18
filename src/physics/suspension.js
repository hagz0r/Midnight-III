'use strict';

// CAutomobile::SetupSuspensionLines and CPhysical::ApplySpringDampening.
const Suspension = (() => {
  const { clamp, sub } = GameMath;
  const { add, scale, dot, speedAt, effectiveMass, apply } = VehicleBody;
  const { min, max, sin, cos, tan } = Math;
  // PC 1.0, Physical.cpp (gtasa-pc-matching d896c64, lines 57–58).
  const dampingLimitInFrame = 0.25;
  const dampingLimitOfSpringForce = 0.999;

  function configure({ wheelZ, wheelRadius, upperLimit, lowerLimit, springForce }) {
    const lineStart = wheelZ + upperLimit;
    const lineEnd = wheelZ + lowerLimit - wheelRadius;
    const springTravel = upperLimit - lowerLimit;
    const originHeight = -lineEnd - springTravel / (4 * springForce);
    return { lineStart, lineEnd, springTravel, originHeight };
  }

  function createWheels(spec) {
    const wheels = [];
    const rest = 1 / (4 * spec.springForce);
    for (const front of [true, false]) {
      const z = front ? spec.frontAxle : spec.rearAxle;
      const bias = front ? spec.springBias : 1 - spec.springBias;
      for (const side of [-1, 1]) {
        wheels.push({ front, driven: front === spec.frontDrive, x: side * spec.halfTrack, z, rest, bias });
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
      wheel.material = 'TARMAC';
      wheel.rain = 0;
      wheel.compression = wheel.rest;
      wheel.load = 2 * wheel.bias;
      wheel.count = 4;
      wheel.point = [wheel.x, wheel.z, -car.handling.originHeight];
    }
  }

  function endPoint(spec, frame, wheel) {
    const axle = add(scale(frame.right, wheel.x), scale(frame.forward, wheel.z));
    return add(axle, scale(frame.up, spec.lineEnd));
  }

  function contact(car, wheel) {
    const point = wheel.point;
    return {
      x: car.x + point[0],
      z: car.z + point[1],
      y: car.elevation + car.spring + car.handling.originHeight + point[2],
    };
  }

  // DoBurstAndSoftGroundRatios modifies the line ratio before it is converted
  // into spring compression. In metres the adjustment scales with tyre radius.
  function adjustStroke(car, wheel, stroke, ticks) {
    const sand = car.surfaces.isSand(wheel.material);
    if (!stroke || (!sand && wheel.material !== 'RAILTRACK')) return stroke;
    const spec = car.handling;
    const speed = Math.abs(VehicleBody.forwardSpeed(car)) / VehicleBody.frequency;
    if (sand) {
      const sink = spec.offRoadAbility2 ? 0.15 : 0.3;
      const fraction = max(0.4, 1 - (speed / 0.3 + wheel.rain) * 0.7);
      return max(0, stroke - spec.wheelRadius * sink * fraction);
    }
    const span = (1.5 / spec.wheelRadius) * max(1, speed / 0.3);
    const current = Math.floor(wheel.rotation / span);
    const next = Math.floor((wheel.rotation + wheel.angularSpeed * ticks) / span);
    if (current === next) return stroke;
    return min(stroke + spec.wheelRadius * 0.3, (spec.lineStart - spec.lineEnd) * 0.8);
  }

  // Intersect each suspension line with the tangent plane at its own road sample.
  // The draw pass also traces the interpolated pose so the tyres stay on the deck.
  function trace(car, frame, roadAt, grade = 0, surface = {}, ticks = 0) {
    const spec = car.handling;
    for (const wheel of car.wheels) {
      const end = endPoint(spec, frame, wheel);
      let ground;
      if (roadAt) {
        const sample = roadAt(car.x + end[0], car.z + end[1]);
        wheel.curb = sample.curb;
        wheel.material = sample.material ?? 'TARMAC';
        wheel.rain = sample.rain ?? surface.rain ?? 0;
        wheel.normal = sample.normal;
        wheel.ground = sample.height - car.elevation;
        ground = wheel.ground;
      } else {
        wheel.material = surface.material ?? (surface.ice ? 'SNOW' : 'TARMAC');
        wheel.rain = surface.rain ?? 0;
        wheel.normal = [0, -sin(grade), cos(grade)];
        ground = wheel.ground + end[1] * tan(grade);
      }
      const distance = (spec.originHeight + car.spring + end[2] - ground) * wheel.normal[2];
      const vertical = dot(frame.up, wheel.normal);
      const travel = vertical > 0 ? -distance / vertical : 0;
      const stroke = adjustStroke(car, wheel, clamp(travel, 0, spec.lineStart - spec.lineEnd), ticks);
      wheel.point = add(end, scale(frame.up, stroke));
      wheel.compression = stroke / spec.springTravel;
    }
  }

  function spring(body, wheel, ticks, arcade) {
    const spec = body.spec;
    let compression = wheel.compression;
    if (arcade) {
      // Softer around ride height, progressive near the bump stop. Keep the same static sag.
      const deflection = compression - wheel.rest;
      const travel = clamp(Math.abs(deflection) / wheel.rest);
      compression -= 0.32 * deflection * (1 - travel);
      compression += 2.4 * max(0, compression - 0.55) ** 2;
    }
    const stress = compression * wheel.bias * spec.springForce;
    wheel.load = min(2, 8 * stress);
    wheel.count = wheel.compression > 0 ? 4 : max(0, wheel.count - ticks);
    wheel.support = stress * spec.mass * 0.016 * ticks;
    if (wheel.compression) apply(body, wheel.point, scale(wheel.normal, wheel.support));
  }

  function damp(body, wheel, ticks, arcade) {
    const { normal } = wheel;
    const speed = dot(speedAt(body, wheel.point), normal);
    const response = arcade ? (wheel.normalSpeed < 0 ? 0.66 : 1.14) : 1;
    const damping = clamp(ticks * body.spec.damping * response, -dampingLimitInFrame, dampingLimitInFrame);
    const target = wheel.normalSpeed * damping;
    // Previous dampers may already have removed part or all of this wheel's speed.
    const delta = clamp(target, min(0, speed), max(0, speed));
    const mass = effectiveMass(body.spec, sub(wheel.point, body.center), normal);
    const impulse = min(mass * delta, wheel.support * dampingLimitOfSpringForce);
    apply(body, wheel.point, scale(normal, -impulse));
  }

  function support(car, body, surface, ticks, arcade = false) {
    trace(car, body, surface.roadAt, surface.grade, surface, ticks);
    const { wheels } = car;
    // The shader indexes wheels by axle. The original suspension iterates by side.
    const order = [wheels[0], wheels[2], wheels[1], wheels[3]];
    for (const wheel of order) spring(body, wheel, ticks, arcade);
    for (const wheel of order) wheel.normalSpeed = dot(speedAt(body, wheel.point), wheel.normal);
    for (const wheel of order) {
      if (wheel.compression) damp(body, wheel, ticks, arcade);
    }

    // Snapshot every contact before the first tyre changes the body's velocity.
    car.contacts = 0;
    for (const wheel of wheels) {
      wheel.velocity = speedAt(body, wheel.point);
      if (wheel.count > 0) car.contacts++;
    }
  }

  return { configure, createWheels, reset, trace, contact, support };
})();
