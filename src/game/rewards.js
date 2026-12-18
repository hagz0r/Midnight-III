'use strict';

function createRewards({ bonus, taxi, session }, audio) {
  const { clamp, rnd, lerp } = GameMath;
  const { min, abs, max, exp } = Math;
  const { playFX } = audio;

  let clean = 0,
    flowCool = 0;
  let chain = 0,
    lastSide = 0,
    corner = 0,
    cornerSign = 0,
    chainAt = -30;
  const drift = createDriftScore();
  function cancelDrift() {
    drift.reset();
    bonus.driftText = '';
  }
  function resetRewards() {
    bonus.flowFX = bonus.streak = clean = bonus.flowTime = flowCool = chain = corner = bonus.noteEnd = 0;
    chainAt = -30;
    bonus.lastPass = bonus.bump = -20;
    cancelDrift();
  }

  function chargeBy(n, caption) {
    if (!bonus.flowTime) bonus.streak = clamp(bonus.streak + n * 0.72);
    if (!session.unlimited) {
      taxi.nitro = clamp(taxi.nitro + n);
      taxi.nitroCooldown = 0;
      bonus.noteEnd = session.time + 1.37;
      bonus.noteBonus = caption + '   +' + Math.round(n * 100) + '%';
    }
  }
  function passBonus(side) {
    chain = session.time - chainAt < 4.5 ? min(5, chain + (side === lastSide ? 0 : 1)) : 1;
    lastSide = side;
    chainAt = session.time;
    bonus.lastPass = session.time;
    const caption = chain > 1 ? localize('СЕРИЯ ×', 'STREAK ×') + chain : localize('ОБГОН', 'OVERTAKE');
    chargeBy(0.102 + 0.037 * chain, caption);
  }
  function dent(f, nx, nz, contact) {
    if (f < 1.3) return;
    cancelDrift();
    if (session.time - bonus.bump < 0.55) return;
    const side = nx * Math.cos(taxi.yaw) - nz * Math.sin(taxi.yaw);
    const frontal = -nx * Math.sin(taxi.yaw) - nz * Math.cos(taxi.yaw);
    session.events.push({ type: 'impact', impulse: f, side, frontal, contact });
    if (f > 3 && contact) {
      const [x, z] = contact;
      const c = Math.cos(taxi.yaw), s = Math.sin(taxi.yaw);
      const across = clamp((x * c - z * s) * 0.85 - side * 0.32, -1, 1);
      const along = clamp((x * s + z * c) * 0.36 + frontal * 0.32, -1, 1);
      const crush = clamp((f - 3) / 22);
      // Rewind frames retain the preceding array until the next impact.
      taxi.dents = taxi.dents.map((before, i) => {
        const lateral = i % 2 ? across : -across;
        const end = i < 2 ? along : -along;
        return clamp(before + crush * clamp(0.82 + lateral * 0.72) * clamp(0.61 + end * 0.6));
      });
    }
    chain = corner = 0;
    chainAt = -30;
    bonus.bump = session.time;
    clean = 0;
    bonus.flowTime = 0;
    bonus.streak *= 0.25;
    let force = clamp((f - 1.5) / 23),
      pan = clamp(-side * 0.72, -1, 1);
    playFX(
      'door',
      0.21 + 0.58 * force,
      1.23 - 0.58 * force,
      0,
      0.19 + force * 0.29,
      pan,
      1200 + force * 1300,
    );
    playFX(
      'metal',
      0.126 + 0.63 * force,
      1.21 - 0.48 * force + rnd() * 0.18,
      0.011,
      0.22 + 0.41 * force,
      pan,
      3450 + 4400 * force,
    );
    if (f > 8) {
      playFX('metal', force * 0.31, 1.41 + rnd() * 0.23, 0.086, 0.39, -pan, 5200);
      playFX('door', force * 0.29, 0.61, 0.151, 0.33, 0, 650);
    }
    if (f > 17) playFX('rubber', 0.12, 0.85, 0.045, 0.24, pan, 2400);
  }
  function momentum(dt) {
    if (session.rewinding || taxi.airHeight > 0) return;
    let v = abs(taxi.speed);
    const banked = drift.update(dt, taxi, session.time - bonus.bump > 0.55);
    bonus.driftText = drift.label;
    if (banked > 0) {
      session.events.push({ type: 'drift', points: banked });
      bonus.driftPoints += banked;
      const label = localize('ДРИФТ ', 'DRIFT ');
      chargeBy(min(0.36, banked / 2000), label + banked);
      bonus.noteEnd = session.time + 1.6;
      bonus.noteBonus = label + '+' + banked;
    }

    if (
      !drift.active &&
      v > 8 &&
      taxi.speed > 0 &&
      session.time - bonus.bump > 0.5 &&
      abs(taxi.yawRate) > 0.26 &&
      abs(taxi.steer) > 0.18
    ) {
      if (Math.sign(taxi.yawRate) !== cornerSign) corner = 0;
      cornerSign = Math.sign(taxi.yawRate);
      corner += abs(taxi.yawRate) * dt;
      if (corner > 0.72) {
        chargeBy(0.138, localize('ВИРАЖ', 'CORNERING'));
        corner = 0;
      }
    } else corner = max(0, corner - dt * 1.9);
    if (bonus.flowTime > 0) {
      bonus.flowTime = max(0, bonus.flowTime - dt);
      bonus.streak = bonus.flowTime / 12;
      if (bonus.flowTime === 0) {
        flowCool = 2;
        clean = 0;
      }
    } else if (flowCool > 0) flowCool -= dt;
    else {
      clean = v > 11 ? clean + dt : max(0, clean - 2 * dt);
      let good = taxi.speed > 12 && session.time - bonus.bump > 1;
      let rate = good
        ? 0.012 +
          0.024 * clamp((v - 12) / 17) +
          0.094 * abs(taxi.steer) * taxi.sliding +
          (clean > 7 ? 0.017 : 0)
        : -0.037;
      bonus.streak = clamp(bonus.streak + dt * rate);
      if (bonus.streak >= 1) {
        bonus.flowTime = 12;
        taxi.nitro = 1;
        taxi.nitroCooldown = 0;
        const key = session.padActive ? 'B' : 'Shift';
        const phantom = session.trafficOn && !session.practice && !session.race;
        const prompt = localize(key + ' — сквозь машины', 'Hold ' + key + ' to phase through traffic');
        session.hint(phantom ? 'FLOW   ·   ' + prompt : 'F L O W', 2.6);
      }
    }
    bonus.flowFX = lerp(bonus.flowFX, bonus.flowTime > 0 ? 1 : 0, 1 - exp(-dt * 3.6));
  }
  return { passBonus, dent, momentum, cancelDrift, resetRewards };
}
