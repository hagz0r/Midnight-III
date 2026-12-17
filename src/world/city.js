'use strict';

function createCity(district) {
  const { warp } = Roads;
  let tiles = new Map(),
    near = [],
    lanterns = [],
    party = [];
  let lastColumn, lastRow;
  function update(x, z) {
    let i = Math.round((x - warp(z)) / 128),
      j = Math.round(z / 128);
    if (lastColumn === i && lastRow === j) return;
    lastColumn = i;
    lastRow = j;
    let current = new Map();
    near.length = 0;
    lanterns.length = 0;
    party.length = 0;
    for (let a = i - 1; a <= i + 1; a++)
      for (let b = j - 1; b <= j + 1; b++) {
        let key = a + '_' + b,
          t = tiles.get(key) || district(a, b);
        current.set(key, t);
        near.push(t);
        lanterns.push(...t.poles);
        party.push(...t.crowds);
      }
    for (let [k, t] of tiles) if (!current.has(k)) t.mesh.free();
    tiles = current;
  }
  return { update, near, lanterns, party };
}
