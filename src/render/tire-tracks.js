'use strict';

function rearWheelContact(taxi, side) {
  const { sin, cos } = Math;
  const x = taxi.x - 1.72 * sin(taxi.yaw) + side * 0.94 * cos(taxi.yaw);
  const z = taxi.z - 1.72 * cos(taxi.yaw) - side * 0.94 * sin(taxi.yaw);
  const y = taxi.viaduct === null ? taxi.elevation : Roads.arch(Roads.localZ(z)) + 0.025;
  return { x, y, z };
}

function createTireTracks(gl, { mesh, quad }) {
  const { sin, cos, abs, hypot } = Math;
  const tracks = mesh(1024 * 12);
  let previous = null;
  let lastPark = null;

  function record(taxi, park) {
    if (lastPark !== park) {
      lastPark = park;
      previous = null;
      tracks.clear();
    }
    if (taxi.tireSlip < 0.27 || taxi.curbLevel > 0.1 || abs(taxi.speed) < 2) {
      previous = null;
      return;
    }
    const { x, z } = taxi;
    const distance = previous ? hypot(x - previous.x, z - previous.z) : Infinity;
    if (distance < 0.52) return;
    const tires = [-1, 1].map((side) => {
      const wheel = rearWheelContact(taxi, side);
      return [-0.12, 0.12].map((edge) => [
        wheel.x + edge * cos(taxi.yaw),
        wheel.y + 0.018,
        wheel.z - edge * sin(taxi.yaw),
      ]);
    });
    if (distance < 5) {
      const tint = [taxi.tireSlip, 0, 0];
      for (let i = 0; i < tires.length; i++) {
        const [a, b] = previous.tires[i];
        quad(a, b, tires[i][1], tires[i][0], tint, 28, [0, 1, 0]);
      }
      tracks.append();
    }
    previous = { x, z, tires };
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
