'use strict';

function createClimate({ taxi, weather, art, session, bonus }) {
  const { warp, span, districtNo } = Roads;
  const { smooth, lerp } = GameMath;
  const { sin, cos } = Math;
  const keys = Object.keys(ArtProfiles.labels);
  const weights = weather.weights;
  let previous = weights.slice();
  let elapsed = 0;
  let destination = -1;
  let nextFlock = 5;

  function climate(dt = 0, immediate = false) {
    const column = Math.round((taxi.x - warp(taxi.z)) / span);
    const row = Math.round(taxi.z / span);
    weather.region = districtNo(column, row);
    const target = art.preview?.region ?? weather.region;
    if (target !== destination) {
      previous = weights.slice();
      elapsed = destination < 0 ? 1.5 : 0;
      destination = target;
    }
    elapsed = immediate ? 1.5 : Math.min(1.5, elapsed + dt);
    const blend = smooth(elapsed / 1.5);
    for (let i = 0; i < weights.length; i++) weights[i] = lerp(previous[i], Number(i === target), blend);

    const profile = weather.profile;
    for (const key of keys) {
      const owner = ArtProfiles.exclusive[key];
      if (owner !== undefined) profile[key] = weights[owner] * art.profiles[owner][key];
      else profile[key] = weights.reduce((sum, w, i) => sum + w * art.profiles[i][key], 0);
    }
    weather.fog = Districts.haze[0].map((_, k) =>
      weights.reduce((sum, w, i) => sum + w * Districts.haze[i][k], 0),
    );
    const [hollywood, bruges, hk, vegas, ice, mono, anime, summer] = weights;
    Object.assign(weather, { hollywood, oldTown: bruges, hk, vegas, ice, mono, anime, summer });
    weather.day = summer + bruges + mono * 0.87 + ice * 0.62;
    weather.clock += dt;
    const t = weather.clock;
    const gust = smooth((sin(t * 0.57) + 0.5 * sin(t * 1.17) + 0.22 * sin(t * 2.71) + 0.02) / 1.38);
    weather.gust = gust;
    const strength =
      profile.windIntensity * (0.65 + 1.1 * gust + mono * (2.1 + 6.4 * gust) + ice * (1 + 4.8 * gust));
    const angle = 0.32 + sin(t * 0.21) * 0.36;
    weather.wind[0] = strength * cos(angle);
    weather.wind[1] = strength * sin(angle);
    weather.travel[0] += weather.wind[0] * dt;
    weather.travel[1] += weather.wind[1] * dt;
    weather.rain = profile.rainDensity * (0.83 + 0.14 * sin(t * 0.29) + 0.08 * sin(t * 0.74));
    weather.snow = profile.snowDensity * (0.59 + 0.8 * gust);
    if (bruges < 0.4) {
      weather.flock = null;
      nextFlock = 5;
    } else if ((nextFlock -= dt) <= 0) {
      weather.flock = {
        time: t,
        x: taxi.x + sin(taxi.yaw) * 24 - cos(taxi.yaw) * 6,
        z: taxi.z + cos(taxi.yaw) * 24 + sin(taxi.yaw) * 6,
        angle: taxi.yaw,
      };
      nextFlock = 15 + Math.random() * 18;
      session.events.push({ type: 'birds' });
    }
    bonus.glare *= Math.exp(-dt * 2.4);
    if (
      vegas > 0.5 &&
      session.events.some((e) => e.type === 'victory' || (e.type === 'fare' && e.amount > 32))
    ) {
      bonus.glare = 0.75;
    }
    // The preview and artistic controls must never change braking distances.
    weather.wetRoad = [1, 0, 0.75, 0, 0, 0, 0, 0][weather.region];
    weather.icyRoad = Number(weather.region === 4);
  }
  return { climate };
}
