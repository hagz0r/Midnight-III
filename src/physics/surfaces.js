'use strict';

// SurfaceTable.cpp (PC d896c64). Pair coefficients are symmetric. The six
// rows are also reproduced in star-andreas, sa-physics/surface.rs @ 47a1b6a.
const VehicleSurfaces = (() => {
  const groups = ['RUBBER', 'HARD', 'ROAD', 'LOOSE', 'SAND', 'WET'];
  const limits = [[6], [3.6, 2], [4.5, 3, 6], [3.2, 3.5, 2, 1], [3, 4, 2, 1, 1], [2.8, 2, 1, 1, 1, 0.5]];
  // Adhesion group and signed wet percentage, checked against web-gta
  // 458e481, native-surface-grip.test.ts and surface-info.test.ts. Snow is
  // the local winter road, mapped to WET without a second rain penalty.
  const defaults = {
    DEFAULT: [2, -25],
    TARMAC: [2, -25],
    TARMAC_FUCKED: [2, 0],
    TARMAC_REALLYFUCKED: [2, 0],
    PAVEMENT: [2, -25],
    PAVEMENT_FUCKED: [2, 0],
    FUCKED_CONCRETE: [2, -25],
    PAINTED_GROUND: [2, 0],
    GRAVEL: [3, 0],
    GRASS_SHORT_LUSH: [3, -40],
    MUD_WET: [4, -25],
    DIRT: [2, 0],
    SAND_DEEP: [4, 50],
    WATER_SHALLOW: [5, 0],
    RAILTRACK: [2, 0],
    GLASS: [1, -40],
    GLASS_WINDOWS_LARGE: [1, 0],
    GLASS_WINDOWS_SMALL: [1, 0],
    SNOW: [5, 0],
    WHEELBASE: [0, -40],
    RUBBER: [0, -40],
    CAR: [1, -40],
    CAR_PANEL: [1, -40],
    CAR_MOVINGCOMPONENT: [1, 0],
    LAMP_POST: [1, -40],
    METAL_GATE: [1, -40],
    GIRDER: [1, -40],
  };
  // eSurfaceType ids carried by vehicle COL primitives.
  const names = {
    0: 'DEFAULT',
    1: 'TARMAC',
    2: 'TARMAC_FUCKED',
    3: 'TARMAC_REALLYFUCKED',
    4: 'PAVEMENT',
    5: 'PAVEMENT_FUCKED',
    6: 'GRAVEL',
    7: 'FUCKED_CONCRETE',
    8: 'PAINTED_GROUND',
    9: 'GRASS_SHORT_LUSH',
    24: 'MUD_WET',
    26: 'DIRT',
    28: 'SAND_DEEP',
    39: 'WATER_SHALLOW',
    45: 'GLASS',
    46: 'GLASS_WINDOWS_LARGE',
    47: 'GLASS_WINDOWS_SMALL',
    53: 'LAMP_POST',
    54: 'METAL_GATE',
    56: 'GIRDER',
    60: 'WHEELBASE',
    63: 'CAR',
    64: 'CAR_PANEL',
    65: 'CAR_MOVINGCOMPONENT',
    67: 'RUBBER',
    178: 'RAILTRACK',
  };

  function rows(text) {
    return text
      .toUpperCase()
      .split(/\r?\n/)
      .map((line) => line.split(/[;#]/, 1)[0].trim())
      .filter(Boolean)
      .map((line) => line.split(/[\s,]+/));
  }

  function readLimits(text) {
    const data = rows(text);
    if (data.length !== groups.length)
      throw Error(localize('В surface.dat нужны шесть групп.', 'surface.dat must contain six groups.'));
    return data.map(([name, ...values], i) => {
      const row = values.map((value) => (/^-+$/.test(value) ? 0 : Number(value)));
      if (name !== groups[i] || row.length !== i + 1 || row.some((x) => !(x >= 0 && x <= 100)))
        throw Error(localize(
          `Ошибка строки ${groups[i]} в surface.dat.`,
          `Invalid ${groups[i]} row in surface.dat.`,
        ));
      return row;
    });
  }

  function readInfo(text) {
    const data = Object.create(null);
    for (const [name, group, grip, wet] of rows(text)) {
      const index = groups.indexOf(group);
      const percent = Math.trunc(Math.fround(Math.fround(Number(wet)) * 100));
      if (index < 0 || !Number.isFinite(Number(grip)) || !(percent >= -100 && percent < 128))
        throw Error(localize(
          `Ошибка материала ${name} в surfinfo.dat.`,
          `Invalid material ${name} in surfinfo.dat.`,
        ));
      // ProcessCarWheelPair uses the group and wet multiplier, not GetTyreGrip.
      data[name] = [index, percent];
    }
    if (!data.TARMAC || !data.WHEELBASE || !data.CAR)
      throw Error(localize(
        'В surfinfo.dat нужны TARMAC, WHEELBASE и CAR.',
        'surfinfo.dat must include TARMAC, WHEELBASE and CAR.',
      ));
    return data;
  }

  function create(matrix = limits, materials = defaults) {
    function info(id) {
      const key = typeof id === 'number' ? names[id] : id;
      return materials[key] ?? defaults[key] ?? defaults.CAR;
    }
    function limit(a, b) {
      const [i] = info(a);
      const [j] = info(b);
      return i >= j ? matrix[i][j] : matrix[j][i];
    }
    function wheelGrip(car, wheel, offRoad = car.handling.offRoadAbility2) {
      const { material, rain } = wheel;
      let grip = limit('WHEELBASE', material);
      if (car.npc) return grip;
      const [group, wet] = info(material);
      grip *= (1 + (rain * wet) / 100) * wheel.load;
      if (group > 2 && offRoad) grip *= 1.4;
      return grip;
    }
    return { limit, wheelGrip, isSand: (id) => info(id)[0] === 4 };
  }

  return { standard: create(), create, readLimits, readInfo };
})();
