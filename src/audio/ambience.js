'use strict';

// All loops share a noise buffer. Short envelopes model individual roof taps,
// flapping fabric and the uneven rhythm of tyres on stone.
function createAmbience(ac, { weather, camera, session }, bus, gain, bed, playFX) {
  const { rnd, clamp } = GameMath;
  const noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
  const channel = noise.getChannelData(0);
  for (let i = 0; i < channel.length; i++) channel[i] = 2 * rnd() - 1;

  function airBand(type, offset) {
    const source = ac.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = ac.createBiquadFilter();
    filter.type = type;
    filter.Q.value = 0.7;
    const out = gain(0, bus);
    source.connect(filter).connect(out);
    source.start(0, offset);
    return (level, hz) => {
      filter.frequency.setTargetAtTime(hz, ac.currentTime, 0.12);
      out.gain.setTargetAtTime(level, ac.currentTime, 0.07);
    };
  }
  const wind = airBand('lowpass', 0);
  const texture = airBand('bandpass', 1.33);

  function accent(hz, endHz, level, duration, delay = 0, noisy = false) {
    const at = ac.currentTime + delay;
    const out = gain(0.00001, bus);
    const source = noisy ? ac.createBufferSource() : ac.createOscillator();
    const tone = noisy ? ac.createBiquadFilter() : source;
    if (noisy) {
      source.buffer = noise;
      tone.type = 'bandpass';
      tone.Q.value = 1.6;
      source.connect(tone);
    }
    tone.frequency.setValueAtTime(hz, at);
    tone.frequency.exponentialRampToValueAtTime(endHz, at + duration);
    tone.connect(out);
    out.gain.setValueAtTime(0.00001, at);
    out.gain.linearRampToValueAtTime(level, at + 0.008);
    out.gain.exponentialRampToValueAtTime(0.00001, at + duration);
    if (noisy) source.start(at, rnd());
    else source.start(at);
    source.stop(at + duration);
    source.onended = () => out.disconnect();
  }
  let drops = 0,
    flap = 0,
    city = 2,
    bells = 8,
    stone = 0;
  function update(dt, level) {
    const { oldTown, rain, ice, mono, summer, vegas, anime, hk, wind: vector, profile } = weather;
    bus.gain.setTargetAtTime(level * profile.ambientSound, ac.currentTime, 0.045);
    const gale = clamp(Math.hypot(...vector) / 11);
    const speed = camera.speed;
    const rush = camera.rush;
    wind(
      0.08 * speed + 0.39 * rush + gale * (0.24 + 0.32 * mono) + 0.09 * (summer + vegas + hk),
      (315 + 1680 * rush + 460 * gale) * (1 - 0.48 * ice),
    );
    texture(
      0.052 * rain + 0.19 * rush + 0.17 * gale * (oldTown + mono) + 0.021 * (summer + vegas + hk),
      890 + 1400 * rush + 740 * oldTown + 850 * rain,
    );
    bed(
      'rain',
      rain * (0.15 + 0.09 * speed),
      0.95 + speed * 0.08,
      1070 + 1150 * speed,
      0.05,
      0.96,
      'rain',
      'lowpass',
      bus,
    );
    if (rain > 0 && (drops -= dt * rain * (6 + speed * 8)) <= 0) {
      drops = 0.34 + rnd() * 1.34;
      accent(650 + rnd() * 1700, 320, 0.24 * rain, 0.036 + rnd() * 0.07, 0, true);
    }
    if (oldTown > 0) {
      stone += dt * speed * 68;
      if (stone >= 1) {
        stone %= 1;
        accent(155 + rnd() * 70, 88, 0.59 * oldTown * speed, 0.085, 0, true);
      }
      if ((bells -= dt) <= 0) {
        playFX('bell', 0.25 * oldTown, 0.81, 0, 3.8, -0.4, 1350, bus);
        bells = 29 + rnd() * 25;
      }
    }
    if (mono * gale > 0.19 && (flap -= dt * gale) <= 0) {
      flap = 0.19 + rnd() * 0.59;
      accent(510, 130, 0.41 * mono * gale, 0.18, 0, true);
      accent(740, 190, 0.25 * mono * gale, 0.13, 0.09, true);
    }
    if ((city -= dt) <= 0) {
      city = 5 + rnd() * 9;
      if (summer + hk + vegas > 0.35)
        playFX('horn', 0.094 * (summer + hk + vegas), 0.79 + rnd() * 0.4, 0, 0.33, rnd() - 0.5, 860, bus);
      if (summer > 0.3) accent(2800, 3400, 0.013 * summer, 0.31);
      if (vegas > 0.3) [740, 988, 1109].forEach((hz, i) => accent(hz, hz, 0.024 * vegas, 0.48, i * 0.115));
    }
    for (const cue of session.events) {
      if (cue.type === 'birds') {
        for (let i = 0; i < 5; i++) {
          accent(820, 410, 0.13 * oldTown, 0.19, i * 0.082, true);
          accent(560 + i * 56, 380, 0.026 * oldTown, 0.32, i * 0.14);
        }
      }
      if (anime > 0.2 && ['drift', 'fare', 'victory', 'impact'].includes(cue.type)) {
        const pitch = { drift: 880, fare: 660, victory: 1175, impact: 330 }[cue.type];
        accent(pitch, pitch * 1.52, 0.053 * anime, 0.155);
        accent(pitch * 1.5, pitch * 2, 0.037 * anime, 0.23, 0.09);
      }
    }
  }
  return update;
}
