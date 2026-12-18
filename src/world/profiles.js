'use strict';

// Values are multipliers. Each district owns its copy; the director can edit
// and exchange them without changing game state or the road's physical grip.
const ArtProfiles = (() => {
  const labels = {
    cameraShake: localize('Вибрация камеры', 'Camera shake'),
    cameraInertia: localize('Инерция', 'Camera inertia'),
    dynamicFov: localize('Динамический FOV', 'Dynamic FOV'),
    collisionRoll: localize('Крен от удара', 'Impact roll'),
    impactBlink: localize('Глубина моргания', 'Blink intensity'),
    tunnelVision: localize('Туннельное зрение', 'Tunnel vision'),
    windStreaks: localize('Линии потока', 'Speed lines'),
    rainDensity: localize('Плотность дождя', 'Rain density'),
    lensDroplets: localize('Следы на объективе', 'Lens droplets'),
    snowDensity: localize('Плотность снега', 'Snow density'),
    fogDensity: localize('Туман', 'Fog density'),
    windIntensity: localize('Сила ветра', 'Wind strength'),
    heatHaze: localize('Марево', 'Heat haze'),
    astigmatism: localize('Лучевые ореолы', 'Light streaks'),
    bloom: localize('Свечение', 'Bloom'),
    halation: localize('Красное гало', 'Red halation'),
    filmGrain: localize('Зерно плёнки', 'Film grain'),
    animeParticles: localize('Рисованные эффекты', 'Anime effects'),
    colorGrading: localize('Цветокоррекция', 'Colour grading'),
    ambientSound: localize('Окружение', 'Ambient sound'),
  };
  const shared = {
    cameraShake: 1,
    cameraInertia: 1,
    dynamicFov: 1,
    collisionRoll: 1,
    impactBlink: 1,
    tunnelVision: 1,
    windStreaks: 1,
    rainDensity: 0,
    lensDroplets: 1,
    snowDensity: 0,
    fogDensity: 1,
    windIntensity: 1,
    heatHaze: 0,
    astigmatism: 0,
    bloom: 0.6,
    halation: 0,
    filmGrain: 0.7,
    animeParticles: 0,
    colorGrading: 1,
    ambientSound: 1,
  };
  const districts = {
    hollywood: { rainDensity: 1, lensDroplets: 1.15, bloom: 0.84, halation: 1, filmGrain: 1.1 },
    bruges: {
      cameraShake: 0.85,
      dynamicFov: 0.82,
      windStreaks: 0.55,
      fogDensity: 1.38,
      bloom: 0.15,
      filmGrain: 0.48,
    },
    hongKong: { astigmatism: 1, bloom: 1.1, lensDroplets: 0.16, filmGrain: 0.78, dynamicFov: 1.14 },
    vegas: { bloom: 1.32, filmGrain: 0.55, fogDensity: 0.77, windStreaks: 1.08 },
    russia: { snowDensity: 1, fogDensity: 1.09, windIntensity: 1.12, bloom: 0.4, ambientSound: 0.78 },
    kurosawa: { windIntensity: 1.3, cameraInertia: 1.08, filmGrain: 1.45, windStreaks: 0.68, bloom: 0.12 },
    japan: { animeParticles: 1, windStreaks: 1.25, filmGrain: 0.11, bloom: 0.72, dynamicFov: 1.12 },
    tashkent: { heatHaze: 1, fogDensity: 0.83, bloom: 0.48, filmGrain: 0.56, windIntensity: 0.72 },
  };
  const ids = Object.keys(districts);
  const exclusive = {
    rainDensity: 0,
    snowDensity: 4,
    heatHaze: 7,
    astigmatism: 2,
    animeParticles: 6,
    halation: 0,
  };
  const quality = {
    auto: { scale: 1, density: 1, rays: 6 },
    low: { scale: 0.56, density: 0.56, rays: 3 },
    medium: { scale: 0.76, density: 0.8, rays: 5 },
    high: { scale: 1, density: 1, rays: 8 },
  };
  function defaults(index) {
    return { ...shared, ...districts[ids[index]] };
  }
  function minimum(index, key) {
    const permanent = (index === 0 && key === 'rainDensity') || (index === 4 && key === 'snowDensity');
    return permanent ? 0.15 : 0;
  }
  function create(reducedMotion = false) {
    return {
      profiles: ids.map((_, i) => defaults(i)),
      options: { quality: 'auto', reducedMotion, blood: false, blink: true, blur: true, strongShake: false },
      preview: null,
    };
  }
  function encode(art) {
    const profiles = Object.fromEntries(ids.map((id, i) => [id, art.profiles[i]]));
    return JSON.stringify({ version: 2, profiles, options: art.options }, null, 2);
  }
  function decode(text) {
    const parsed = JSON.parse(text);
    const result = create();
    if (parsed?.version !== 2 || !parsed.profiles || !parsed.options)
      throw Error(localize('Нужен файл профилей V2', 'Select a V2 profile file'));
    for (const [i, id] of ids.entries()) {
      for (const key of Object.keys(labels)) {
        const value = parsed.profiles[id]?.[key];
        if (!Number.isFinite(value) || value < minimum(i, key) || value > 2)
          throw Error(id + ' · ' + labels[key]);
        result.profiles[i][key] = value;
      }
    }
    for (const key of Object.keys(result.options)) {
      const value = parsed.options[key];
      const valid =
        key === 'quality'
          ? typeof value === 'string' && Object.hasOwn(quality, value)
          : typeof value === 'boolean';
      if (!valid) throw Error(localize('Ошибка настройки ', 'Invalid setting · ') + key);
      result.options[key] = value;
    }
    return result;
  }
  return { labels, exclusive, ids, quality, create, defaults, minimum, encode, decode };
})();
