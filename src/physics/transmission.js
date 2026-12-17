'use strict';

// Gear ranges and inertia follow cHandlingDataMgr and cTransmission in
// gta-reversed/gta-reversed@7beed6d. Velocities here are metres per second.
const Transmission = (() => {
  const { clamp, lerp } = GameMath;
  const { abs, max, min } = Math;

  function configure(spec) {
    // At 50 reference ticks/s the search for the drag-limited speed steps by 0.5 m/s.
    let flat = spec.maxKmh / 3.6;
    do {
      flat -= 0.5;
    } while (flat > 0 && spec.drag * flat * flat > spec.engineAcceleration / 6);
    const limit = flat * 1.2;
    const reverse = max(10, flat * 0.3);
    const count = spec.gears;
    const offset = limit / (2 * count);
    const ratios = [{ down: -reverse, up: -0.5, gain: 4.5 }];
    let start = 0;
    let down = -0.5;
    for (let gear = 1; gear <= count; gear++) {
      const end = lerp(offset, limit, gear / count);
      const up = gear === count ? limit : lerp(start, end, 2 / 3);
      const lowGear = count > 1 ? (count - gear) / (count - 1) : 0;
      ratios.push({ down, up, gain: 1 + 3 * lowGear ** 2 });
      down = lerp(start, end, 0.42);
      start = end;
    }
    return { ratios, speedLimit: limit, reverseLimit: reverse };
  }

  function reset(car) {
    car.gear = 1;
    car.shiftDelay = 0;
    car.revs = 0;
    car.driveLoad = 0;
  }

  // Return acceleration per driven wheel. Gear 0 is reverse.
  function drive(car, speed, pedal, nitro, grounded, dt) {
    const { ratios, gears, speedLimit, reverseLimit, engineAcceleration, inertia } = car.handling;
    const last = car.gear;
    let gear = last;
    if (pedal < 0 && speed <= 0.5) gear = 0;
    if (pedal > 0 && gear === 0) gear = 1;
    while (gear > 0 && gear < gears && speed > ratios[gear].up) gear++;
    while (gear > 1 && speed < ratios[gear].down) gear--;
    car.gear = gear;
    car.shiftDelay = gear > last && last > 0 ? 0.095 : max(0, car.shiftDelay - dt);

    const { down, up, gain } = ratios[gear];
    const idleRange = speedLimit / (3 * gears);
    const start = gear > 1 ? down : -idleRange;
    const end = gear ? up : reverseLimit;
    const ticks = dt * 50;
    if (grounded) {
      const fraction = clamp(((gear ? speed : -speed) - start) / (end - start));
      const change = (fraction - car.revs) / ticks;
      const load = clamp(1 - change * inertia * (nitro ? 0.5 : 1), 0.1, 1);
      car.driveLoad = lerp(load, car.driveLoad, 0.85 ** ticks);
      car.revs = fraction;
    } else {
      car.revs = min(1, car.revs + (abs(pedal) * ticks * 0.1) / inertia);
      car.driveLoad = 0.1;
    }
    // The first and reverse gears include an idle range for the inertia model.
    // At rest the engine idles with the clutch open.
    const engagement = grounded ? min(1, abs(speed) / idleRange) : 1;
    const rpm = 890 + 5180 * car.revs * engagement + abs(pedal) * (310 + 1080 * car.wheelSpin);
    car.engineRPM = lerp(car.engineRPM, min(7040, rpm), 1 - Math.exp(-dt * 13));
    if (speed >= speedLimit || speed <= -reverseLimit) return 0;
    const push = last === gear ? car.driveLoad * (nitro ? 2 : 1) : 1;
    return (engineAcceleration * 0.4 * gain * pedal * push) / 2;
  }

  return { configure, reset, drive };
})();
