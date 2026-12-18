'use strict';

// cHandlingDataMgr::ConvertDataToGameUnits and cTransmission, GTA Reversed @ 7beed6d.
// Gear thresholds are in m/s for the HUD. Drive returns a velocity impulse per wheel in ticks.
const Transmission = (() => {
  const { clamp, lerp } = GameMath;
  const { frequency } = VehicleBody;
  const { abs, max, min } = Math;
  const changeUpRatio = 0.6667;

  function configure(spec) {
    const acceleration = spec.engineAcceleration / frequency ** 2;
    let flat = (spec.maxKmh * 0.277778) / frequency;
    do {
      flat -= 0.01;
    } while (flat > 0 && spec.drag * flat * flat > acceleration / 6);
    const limit = flat * 1.2 * frequency;
    const reverse = max(0.2, flat * 0.3) * frequency;
    const count = spec.gears;
    const offset = limit / (2 * count);
    const ratios = [{ down: -reverse, up: -0.5, gain: 4.5 }];
    let start = 0;
    let down = -0.5;
    for (let gear = 1; gear <= count; gear++) {
      const end = lerp(offset, limit, gear / count);
      const up = gear === count ? limit : lerp(start, end, changeUpRatio);
      const lowGear = count > 1 ? (count - gear) / (count - 1) : 0;
      ratios.push({ down, up, end, gain: 1 + spec.gearBoost * lowGear ** 2 });
      down = lerp(start, end, 0.42);
      start = end;
    }
    const idleRange = ((1 - changeUpRatio) * limit) / count;
    return {
      ratios,
      speedLimit: limit,
      reverseLimit: reverse,
      wheelAcceleration: acceleration / 2,
      idleRange,
    };
  }

  function reset(car, idling) {
    const { ratios, idleRange } = car.handling;
    car.gear = 1;
    car.shiftDelay = 0;
    // At rest the rev fraction is constant and the inertia filter converges
    // to unity. A parked player taxi has already reached that state.
    car.revs = idling ? idleRange / (ratios[1].up + idleRange) : 0;
    car.driveLoad = idling ? 1 : 0;
  }

  function drive(car, velocity, pedal, nitro, grounded, ticks) {
    const { ratios, idleRange, speedLimit, reverseLimit, wheelAcceleration, inertia } = car.handling;
    const speed = velocity * frequency;
    car.shiftDelay = max(0, car.shiftDelay - ticks / frequency);
    if (speed > speedLimit || speed < -reverseLimit) return 0;

    const last = car.gear;
    while (speed > ratios[car.gear].up && (car.gear !== 0 || pedal > 0)) car.gear++;
    while (car.gear > 0 && speed < ratios[car.gear].down && (car.gear !== 1 || pedal < 0)) car.gear--;
    const gear = car.gear;
    const { down, up, gain } = ratios[gear];
    const impulse = wheelAcceleration * 0.4 * gain * pedal * ticks;
    // On the shift frame the transmission retries without inertia pointers or nitro.
    if (gear !== last) {
      if (gear > last && last > 0) car.shiftDelay = 0.095;
      return impulse;
    }

    const thrust = impulse * (nitro ? 2 : 1);
    if (!grounded) {
      car.revs = min(1, car.revs + (abs(pedal) * ticks * 0.1) / inertia);
      car.driveLoad = 0.1;
      return thrust;
    }
    const start = gear > 1 ? down : -idleRange;
    const end = gear ? up : reverseLimit;
    const fraction = ((gear ? speed : -speed) - start) / (end - start);
    const change = (fraction - car.revs) * (nitro ? 0.5 : 1);
    car.driveLoad = lerp(clamp(1 - change * inertia, 0.1, 1), car.driveLoad, 0.85);
    car.revs = fraction;
    return thrust * car.driveLoad;
  }

  function updateRPM(car, grounded, dt, arcade) {
    const { ratios, reverseLimit } = car.handling;
    const { down, up, end } = ratios[car.gear];
    const speed = abs(VehicleBody.forwardSpeed(car));
    if (arcade) {
      // The converter can slip at launch. Once coupled, RPM follows the gear
      // ratio all the way through an upshift, including the drop in revs.
      const coupled = 5480 * speed / (car.gear ? up : reverseLimit);
      const launch = 890 + 1260 * car.throttle;
      const rpm = grounded ? max(launch, coupled + 460 * car.throttle) : 890 + 5710 * car.throttle;
      car.engineRPM = lerp(car.engineRPM, min(7040, rpm), 1 - Math.exp(-dt * (grounded ? 15 : 6)));
      return;
    }
    // Classic AEVehicleAudioEntity uses the full range of the current gear.
    const ratio = car.gear ? (speed - down) / (end - down) : speed / reverseLimit;
    const revs = grounded ? clamp(ratio) : clamp(car.revs);
    const rpm = 890 + 5180 * revs + car.throttle * (310 + 1080 * car.wheelSpin);
    car.engineRPM = lerp(car.engineRPM, min(7040, rpm), 1 - Math.exp(-dt * 13));
  }

  return { configure, reset, drive, updateRPM };
})();
