'use strict';

function createGeometry(gl) {
  const { unit, cross, sub, TAU } = GameMath;
  const { cos, sin, abs, floor } = Math;
  const buf = [];
  function quad(a, b, c, d, t, k = 1, N, ns) {
    let n = N || unit(cross(sub(b, a), sub(c, a)));
    for (let i of [0, 1, 2, 0, 2, 3]) buf.push(...[a, b, c, d][i], ...(ns ? ns[i] : n), ...t, 0, 0, k);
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
    quad(A, F, C, B, t, k);
    quad(a, b, c, f, t, k);
    quad(a, A, B, b, t, k);
    quad(c, C, F, f, t, k);
    quad(f, F, A, a, t, k);
    quad(b, B, C, c, t, k);
  }
  function pole(a, b, r, t, k = 1, r2 = r, count = 6) {
    let v = unit(sub(b, a)),
      u = unit(cross(v, abs(v[1]) > 0.94 ? [1, 0, 0] : [0, 1, 0])),
      g = cross(v, u);
    function ring(p, s, i) {
      return p.map((x, j) => x + s * (u[j] * cos((TAU * i) / count) + g[j] * sin((TAU * i) / count)));
    }
    for (let i = 0; i < count; i++)
      quad(ring(a, r, i), ring(a, r, i + 1), ring(b, r2, i + 1), ring(b, r2, i), t, k);
  }
  function mesh(capacity = 0) {
    let vao = gl.createVertexArray(),
      vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    let n = buf.length / 12;
    if (capacity) gl.bufferData(gl.ARRAY_BUFFER, capacity * 48, gl.DYNAMIC_DRAW);
    else gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(buf), gl.STATIC_DRAW);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 48, 12 * i);
    }
    buf.length = 0;
    const result = {
      draw() {
        gl.bindVertexArray(vao);
        gl.drawArrays(gl.TRIANGLES, 0, n);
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
        gl.bufferSubData(gl.ARRAY_BUFFER, cursor * 48, new Float32Array(buf));
        cursor += buf.length / 12;
        n = Math.max(n, cursor);
        if (cursor === capacity) cursor = 0;
        buf.length = 0;
      };
    }
    return result;
  }
  function label(a, b, c, d, t, id, vertical = false, kind = 20) {
    for (let i of [0, 1, 2, 0, 2, 3]) {
      let u = i == 1 || i == 2 ? 0.995 : 0.005,
        v = i > 1 ? 0.982 : 0.018;
      if (vertical) [u, v] = [v, u];
      buf.push(...[a, b, c, d][i], 0, 1, 0, ...t, ((id % 8) + u) / 8, (floor(id / 8) + v) / 8, kind);
    }
  }
  return { buf, quad, box, pole, mesh, label };
}
