'use strict';

// Binary COL2/3 offsets are relative to the file-size field, including when
// the block is inside a RenderWare clump's Rockstar Collision Model plugin.
const ColReader = (() => {
  function check(condition) {
    if (!condition)
      throw Error(localize('Некорректная модель столкновений COL2/COL3.', 'Invalid COL2/COL3 collision model.'));
  }

  function clump(data, start, end, depth = 0) {
    if (depth > 3) return;
    for (let at = start; at + 12 <= end;) {
      const type = data.getUint32(at, true);
      const size = data.getUint32(at + 4, true);
      const next = at + 12 + size;
      check(next <= end);
      if (type === 0x0253f2fa) return [at + 12, next];
      if (type === 0x10 || type === 0x03) {
        const match = clump(data, at + 12, next, depth + 1);
        if (match) return match;
      }
      at = next;
    }
  }

  function read(buffer) {
    const data = new DataView(buffer);
    const string = (at, len) => String.fromCharCode(...new Uint8Array(buffer, at, len)).split('\0')[0];
    check(data.byteLength >= 8);
    const range = string(0, 3) === 'COL' ? [0, data.byteLength] : clump(data, 0, data.byteLength);
    if (!range)
      throw Error(localize('В DFF не найден блок столкновений.', 'The DFF file has no collision block.'));
    const [start, end] = range;
    let selected;
    for (let at = start; at + 32 <= end;) {
      const version = string(at, 4);
      const length = data.getUint32(at + 4, true) + 8;
      check(length >= 32 && at + length <= end);
      const name = string(at + 8, 22)
        .trim()
        .toLowerCase();
      if (
        name === 'taxi' ||
        (!name && data.getUint16(at + 30, true) === 420) ||
        (at === start && end - at === length)
      ) {
        selected = { at, length, version };
        break;
      }
      at += length;
    }
    if (!selected)
      throw Error(localize('В сборнике COL не найдено такси.', 'The COL archive has no taxi model.'));
    const { at, length, version } = selected;
    check(version === 'COL2' || version === 'COL3');
    const header = version === 'COL3' ? 120 : 108;
    check(length >= header);
    const model = new DataView(buffer, at, length);
    const u16 = (i) => model.getUint16(i, true);
    const f32 = (i) => model.getFloat32(i, true);
    const vector = (i) => [f32(i), f32(i + 4), f32(i + 8)];
    const section = (i, count, stride) => {
      const offset = 4 + model.getUint32(i, true);
      if (count) check(offset >= header && offset + count * stride <= length);
      return offset;
    };
    const sphereCount = u16(72),
      boxCount = u16(74),
      faceCount = u16(76);
    // Dynamic models need spheres for body vs. road and scenery contacts.
    if (!sphereCount)
      throw Error(localize('Для автомобиля нужны контактные сферы.', 'The vehicle needs collision spheres.'));
    check(sphereCount <= 128 && boxCount <= 128 && faceCount <= 4096);
    const spheres = [],
      mesh = [];
    let boundRadius = 0;
    function include(point, radius = 0) {
      const extent = Math.hypot(...point) + radius;
      check(extent <= 8);
      boundRadius = Math.max(boundRadius, extent);
    }
    const sphereStart = section(84, sphereCount, 20);
    for (let i = 0; i < sphereCount; i++) {
      const p = sphereStart + i * 20;
      const center = vector(p),
        radius = f32(p + 12);
      check(radius > 0);
      include(center, radius);
      const [x, z, up] = center;
      spheres.push({ x, z, up, radius, material: model.getUint8(p + 16) });
    }
    const boxStart = section(88, boxCount, 28);
    for (let i = 0; i < boxCount; i++) {
      const p = boxStart + i * 28;
      const low = vector(p),
        high = vector(p + 12);
      check(low.every((v, k) => v <= high[k]));
      include(low.map((v, k) => Math.max(Math.abs(v), Math.abs(high[k]))));
      mesh.push({ low, high, material: model.getUint8(p + 24) });
    }
    const faceStart = section(100, faceCount, 8);
    const vertexStart = section(96, faceCount ? 1 : 0, 6);
    function vertex(index) {
      const p = vertexStart + index * 6;
      check(p + 6 <= faceStart);
      const point = [0, 2, 4].map((n) => model.getInt16(p + n, true) / 128);
      include(point);
      return point;
    }
    for (let i = 0; i < faceCount; i++) {
      const p = faceStart + i * 8;
      const face = ContactMesh.triangle(
        vertex(u16(p)),
        vertex(u16(p + 2)),
        vertex(u16(p + 4)),
        model.getUint8(p + 6),
      );
      if (face) mesh.push(face);
    }
    return { spheres, mesh, boundRadius };
  }
  return { read };
})();
