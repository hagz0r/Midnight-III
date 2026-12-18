'use strict';

// Short mono sounds are synthesised once, then reused by every emitter.
// The sample rate is fixed so their pitch and timbre do not depend on the device.
function createSampleBank(ac) {
  const { TAU, rng } = GameMath;
  const { sin, cos, exp, abs, max, floor } = Math;
  const random = rng(217);
  const noise = () => 2 * random() - 1;
  const rate = 24000;
  const bank = {};
  function make(name, duration, render, level = 0.86) {
    const data = ac.createBuffer(1, Math.round(rate * duration), rate);
    const channel = data.getChannelData(0);
    let peak = 0;
    for (let i = 0; i < channel.length; i++) {
      const value = render(i / rate);
      channel[i] = value;
      peak = max(peak, abs(value));
    }
    const scale = level / max(peak, 0.001);
    for (let i = 0; i < channel.length; i++) channel[i] *= scale;
    bank[name] = data;
  }

  // Four cylinders at 2400 rpm fire 80 times per second. Vary their
  // amplitudes and valve timing slightly over an integer number of cycles.
  const cylinders = [1, 0.84, 0.95, 0.71];
  function combustionCycles(t) {
    return 80 * t + 0.026 * sin(TAU * 3 * t) + 0.012 * sin(TAU * 9.5 * t);
  }
  make('engine', 2, (t) => {
    const cycles = combustionCycles(t);
    const phase = TAU * cycles;
    const pulse = cycles - floor(cycles);
    const firing = cylinders[floor(cycles) % 4];
    const exhaust = sin(phase) + 0.42 * sin(2 * phase) + 0.22 * sin(3 * phase);
    const valve = exp(-7 * pulse) * (0.32 * sin(9 * phase) + 0.15 * noise());
    return firing * (exhaust + valve) + 0.42 * sin(phase / 2) + 0.21 * sin(phase / 4);
  });
  // The intake opens a fraction of a firing interval after each exhaust pulse.
  // Keep the crank speed identical so the two layers stay locked as revs change.
  make('intake', 2, (t) => {
    const cycles = combustionCycles(t) + 0.78;
    const phase = TAU * cycles;
    const breath = 0.5 - 0.5 * cos(phase);
    const throat = sin(2 * phase) + 0.64 * sin(3 * phase) + 0.42 * sin(5 * phase);
    return cylinders[floor(cycles) % 4] * breath * (throat + 0.68 * noise());
  });
  make('shift', 0.22, (t) => {
    const latch = exp(-124 * abs(t - 0.012)) * (0.62 * noise() + sin(TAU * 415 * t));
    const clutch = max(0, t - 0.052);
    return latch + exp(-28 * clutch) * sin(TAU * (107 * clutch - 122 * clutch ** 2));
  });
  make('damper', 0.34, (t) => {
    const travel = sin(TAU * (95 * t - 109 * t * t)) + 0.38 * sin(TAU * 154 * t);
    return exp(-16 * t) * travel + 0.54 * noise() * exp(-62 * t);
  });
  make('break', 0.68, (t) => {
    const snap = exp(-48 * t) * (noise() + 0.47 * sin(TAU * 132 * t));
    const ring = exp(-7.5 * t) * (sin(TAU * 773 * t) + 0.53 * sin(TAU * 1967 * t));
    const pieces = exp(-61 * abs(t - 0.12)) + 0.54 * exp(-71 * abs(t - 0.31));
    return snap + 0.45 * ring + pieces * (0.67 * noise() + 0.26 * sin(TAU * 2624 * t));
  });
  make('siren', 2, (t) => {
    // Integrate a 620–1180 Hz sweep over a complete, seamless two-second cycle.
    const phase = TAU * (900 * t - 89 * sin(Math.PI * t));
    return sin(phase) + 0.26 * sin(2 * phase) + 0.08 * sin(3 * phase);
  });
  let tyre = 0;
  let road = 0;
  make('drive', 2.4, () => {
    const grain = noise();
    tyre += 0.18 * (grain - tyre);
    road += 0.034 * (tyre - road);
    return 3.5 * road + tyre + 0.18 * grain;
  });
  make('rubber', 2, (t) => {
    const phase = TAU * (814 * t + 0.82 * sin(TAU * 16 * t) + 0.28 * sin(TAU * 48 * t));
    const shoulder = TAU * (926 * t + 0.71 * sin(TAU * 21 * t));
    const grip = 0.5 + 0.21 * sin(TAU * 8 * t) + 0.26 * sin(TAU * 6.5 * t);
    return grip * (sin(phase) + 0.55 * sin(shoulder)) + 1.15 * noise();
  });
  let mist = 0;
  make('rain', 3, () => {
    mist += 0.42 * (noise() - mist);
    return mist + (random() < 0.014 ? 0.65 * noise() : 0);
  });
  make('horn', 0.65, (t) => {
    const phase = TAU * (t + 0.00029 * exp(-54 * t));
    return sin(361 * phase) + 0.77 * sin(438 * phase) + 0.28 * sin(722 * phase) + 0.19 * sin(1314 * phase);
  });
  make('door', 0.53, (t) => {
    const body = exp(-18 * t) * (sin(TAU * 84 * t) + 0.43 * sin(TAU * 162 * t));
    const latch = max(0, t - 0.041);
    return body + 0.6 * noise() * exp(-109 * t) +
      (latch ? exp(-75 * latch) * (0.46 * noise() + 0.3 * sin(TAU * 490 * latch)) : 0);
  });
  make('metal', 0.64, (t) => {
    const ring = sin(TAU * 296 * t) + 0.66 * sin(TAU * 587 * t) + 0.39 * sin(TAU * 1386 * t);
    return exp(-16 * t) * (ring + 1.35 * noise()) + exp(-5 * t) * 0.24 * sin(TAU * 2214 * t);
  });
  let rumble = 0;
  make('boom', 1.89, (t) => {
    rumble += (noise() - rumble) * 0.034;
    return exp(-4 * t) * (4 * rumble + 0.35 * sin(TAU * (47 * t - exp(-44 * t)))) + exp(-17 * t) * noise();
  });
  make('clap', 1.8, (t) => noise() * (0.26 + exp(-125 * (t % 0.19))) * exp(-0.88 * t));
  make('bell', 3.3, (t) => {
    const phase = TAU * t;
    return exp(-1.3 * t) * (sin(262 * phase) + 0.6 * sin(523 * phase)) +
      exp(-3 * t) * (0.71 * sin(626 * phase) + 0.28 * sin(1087 * phase));
  });
  make('relay', 0.35, (t) => {
    const contact = exp(-118 * abs(t - 0.015)) + 0.72 * exp(-155 * abs(t - 0.177));
    return contact * (sin(TAU * 486 * t) + noise()) + exp(-12 * t) * (0.76 * noise() + 0.16 * sin(TAU * 1180 * t));
  });
  make('rewind', 1.28, (t) => {
    const reels = TAU * (94 * t - 375 * exp(-2.14 * t));
    const flutter = 0.67 + 0.33 * sin(reels / 14);
    return flutter * (sin(reels) + 0.43 * sin(1.47 * reels)) + 0.38 * noise();
  });
  make('chime', 0.84, (t) => {
    const phase = TAU * 523.25 * t;
    return exp(-5 * t) * sin(phase) + exp(-11 * t) * 0.24 * sin(2.01 * phase);
  });

  // Heartbeat during the sunrise countdown.
  make('kick', 0.51, (t) =>
    exp(-9 * t) * sin(TAU * (48 * t - 1.67 * exp(-55 * t))) + 0.24 * noise() * exp(-230 * t));

  // An FM tuner losing lock.
  make('dive', 0.48, (t) => {
    const sweep = TAU * (82 * t - 39 * exp(-18 * t));
    const hiss = noise() * (0.48 + 0.41 * sin(TAU * 17 * t));
    return exp(-6 * t) * (sin(sweep) + 0.42 * sin(0.5 * sweep) + hiss);
  });
  return bank;
}
