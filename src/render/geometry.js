'use strict';

function createGeometry(gl) {
  const { unit, cross, sub, TAU } = GameMath;
  const { cos, sin, abs, floor } = Math;
  // Tiles, actors and tyre marks all use the same quad topology. Reuse staging
  // memory across streamed blocks, and keep just four vertices per face on GPU.
  const stride = 12;
  let staging = new Float32Array(32768 * stride);
  let length = 0;
  const data = () => staging.subarray(0, length);
  function vertex(x, y, z, nx, ny, nz, r, g, b, u, v, material) {
    if (length === staging.length) {
      const larger = new Float32Array(length * 2);
      larger.set(staging);
      staging = larger;
    }
    staging[length++] = x;
    staging[length++] = y;
    staging[length++] = z;
    staging[length++] = nx;
    staging[length++] = ny;
    staging[length++] = nz;
    staging[length++] = r;
    staging[length++] = g;
    staging[length++] = b;
    staging[length++] = u;
    staging[length++] = v;
    staging[length++] = material;
  }
  function corner(p, n, t, k) {
    vertex(p[0], p[1], p[2], n[0], n[1], n[2], t[0], t[1], t[2], 0, 0, k);
  }
  function quad(a, b, c, d, t, k = 1, N, ns) {
    const n = N || unit(cross(sub(b, a), sub(c, a)));
    corner(a, ns ? ns[0] : n, t, k);
    corner(b, ns ? ns[1] : n, t, k);
    corner(c, ns ? ns[2] : n, t, k);
    corner(d, ns ? ns[3] : n, t, k);
  }
  function box(x, y, z, w, h, d, t, k = 1, ang = 0) {
    let X = (cos(ang) * w) / 2,
      Z = (-sin(ang) * w) / 2,
      U = (sin(ang) * d) / 2,
      W = (cos(ang) * d) / 2;
    let a = [x - X - U, y - h / 2, z - Z - W],
      b = [x + X - U, a[1], z + Z - W],
      c = [x + X + U, a[1], z + Z + W],
      f = [x - X + U, a[1], z - Z + W];
    let [A, B, C, F] = [a, b, c, f].map((p) => [p[0], p[1] + h, p[2]]);
    const u = sin(ang), v = cos(ang);
    quad(A, F, C, B, t, k, [0, 1, 0]);
    quad(a, b, c, f, t, k, [0, -1, 0]);
    quad(a, A, B, b, t, k, [-u, 0, -v]);
    quad(c, C, F, f, t, k, [u, 0, v]);
    quad(f, F, A, a, t, k, [-v, 0, u]);
    quad(b, B, C, c, t, k, [v, 0, -u]);
  }
  function pole(a, b, r, t, k = 1, r2 = r, count = 6) {
    let v = unit(sub(b, a)),
      u = unit(cross(v, abs(v[1]) > 0.94 ? [1, 0, 0] : [0, 1, 0])),
      g = cross(v, u);
    function ring(p, s, i) {
      return p.map((x, j) => x + s * (u[j] * cos((TAU * i) / count) + g[j] * sin((TAU * i) / count)));
    }
    let start = ring(a, r, 0), end = ring(b, r2, 0);
    for (let i = 1; i <= count; i++) {
      const nextStart = ring(a, r, i), nextEnd = ring(b, r2, i);
      quad(start, nextStart, nextEnd, end, t, k);
      start = nextStart;
      end = nextEnd;
    }
  }
  const indices = gl.createBuffer();
  let indexCapacity = 0;
  function bindIndices(vertices) {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    if (vertices <= indexCapacity) return;
    indexCapacity = Math.max(vertices, 32768);
    const faces = new Uint32Array(indexCapacity / 4 * 6);
    for (let i = 0, j = 0; i < indexCapacity; i += 4) {
      faces[j++] = i;
      faces[j++] = i + 1;
      faces[j++] = i + 2;
      faces[j++] = i;
      faces[j++] = i + 2;
      faces[j++] = i + 3;
    }
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces, gl.STATIC_DRAW);
  }
  function mesh(capacity = 0) {
    let vao = gl.createVertexArray(),
      vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    let n = length / stride;
    bindIndices(capacity || n);
    if (capacity) gl.bufferData(gl.ARRAY_BUFFER, capacity * 48, gl.DYNAMIC_DRAW);
    else gl.bufferData(gl.ARRAY_BUFFER, data(), gl.STATIC_DRAW);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 48, 12 * i);
    }
    length = 0;
    const result = {
      draw() {
        gl.bindVertexArray(vao);
        gl.drawElements(gl.TRIANGLES, n / 4 * 6, gl.UNSIGNED_INT, 0);
      },
      free() {
        gl.deleteVertexArray(vao);
        gl.deleteBuffer(vbo);
      },
    };
    if (capacity) {
      let cursor = 0;
      result.clear = () => {
        n = cursor = 0;
      };
      // Append equal-sized groups of triangles, replacing the oldest group when full.
      result.append = () => {
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, cursor * 48, data());
        cursor += length / stride;
        n = Math.max(n, cursor);
        if (cursor === capacity) cursor = 0;
        length = 0;
      };
    }
    return result;
  }
  function label(a, b, c, d, t, id, vertical = false, kind = 20) {
    for (let i = 0; i < 4; i++) {
      let u = i == 1 || i == 2 ? 0.995 : 0.005,
        v = i > 1 ? 0.982 : 0.018;
      if (vertical) [u, v] = [v, u];
      vertex(...[a, b, c, d][i], 0, 1, 0, ...t, ((id % 8) + u) / 8, (floor(id / 8) + v) / 8, kind);
    }
  }
  return { vertex, data, quad, box, pole, mesh, label };
}
