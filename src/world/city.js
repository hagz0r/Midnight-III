'use strict';

function createCity({ district, practiceTile }) {
  const { warp } = Roads;
  let tiles = new Map(),
    near = [],
    lanterns = [],
    party = [];
  let lastColumn, lastRow;
  function update(x, z, practice) {
    const i = practice ? 'park' : Math.round((x - warp(z)) / 128);
    const j = practice ? practice.region : Math.round(z / 128);
    if (lastColumn === i && lastRow === j) return;
    lastColumn = i;
    lastRow = j;
    let current = new Map();
    near.length = 0;
    lanterns.length = 0;
    party.length = 0;
    if (practice) current.set('park_' + j, practiceTile(practice));
    else {
      for (let a = i - 1; a <= i + 1; a++)
        for (let b = j - 1; b <= j + 1; b++) {
          const key = a + '_' + b;
          current.set(key, tiles.get(key) || district(a, b));
        }
    }
    for (const t of current.values()) {
      near.push(t);
      lanterns.push(...t.poles);
      party.push(...t.crowds);
    }
    for (let [k, t] of tiles) if (!current.has(k)) t.mesh.free();
    tiles = current;
  }
  return { update, near, lanterns, party };
}
