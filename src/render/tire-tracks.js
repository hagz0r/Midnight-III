'use strict';

function createTireTracks(gl, { mesh, quad }) {
  const { sin, cos, abs, hypot } = Math;
  const tracks = mesh(1024 * 12);
  const previous = [];
  let lastPark = null;

  function record(taxi, park) {
    if (lastPark !== park) {
      lastPark = park;
      previous.length = 0;
      tracks.clear();
    }
    for (const [i, wheel] of taxi.wheels.entries()) {
      if (!wheel.compression || wheel.slip < 0.27 || wheel.curb > 0.1 || abs(taxi.speed) < 2) {
        previous[i] = null;
        continue;
      }
      const { x, y, z } = Suspension.contact(taxi, wheel);
      const last = previous[i];
      const distance = last ? hypot(x - last.x, z - last.z) : Infinity;
      if (distance < 0.52) continue;
      const angle = taxi.yaw + (wheel.front ? taxi.steerAngle : 0);
      const dx = 0.12 * cos(angle);
      const dz = 0.12 * sin(angle);
      const height = y + (taxi.viaduct === null ? 0.018 : 0.043);
      const left = [x - dx, height, z + dz];
      const right = [x + dx, height, z - dz];
      if (distance < 5) {
        quad(last.left, last.right, right, left, [wheel.slip, 0, 0], 28, [0, 1, 0]);
        tracks.append();
      }
      previous[i] = { x, z, left, right };
    }
  }

  function draw() {
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    tracks.draw();
    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }
  return { record, draw };
}
