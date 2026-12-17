'use strict';

// The original procedural cab is authored in road coordinates. Fit its body
// between the bumper tips and the top of the roof sign, independently of tyres.
function taxiMeshFit(spec) {
  const width = (spec.halfTrack + spec.tireHalfWidth) / 1.094;
  const rear = spec.originHeight + spec.rearBumperZ;
  const vertical = (spec.height - rear) / (2.0215 - 0.383);
  const depth = (z) => spec.length / (2 * (z > 0 ? 2.748 : 2.855));
  const position = (x, y, z) => [x * width, rear + (y - 0.383) * vertical, z * depth(z)];
  return { width, vertical, depth, position };
}

// Cross-sections in model space: longitudinal position, half-width, sill and crown.
const Coachwork = (() => {
  const body = [
    [-2.71, 0.87, 0.35, 0.947],
    [-2.627, 1.025, 0.285, 1.004],
    [-2.37, 1.071, 0.249, 1.058],
    [-1.52, 1.068, 0.224, 1.104],
    [-0.44, 1.034, 0.224, 1.056],
    [0.87, 1.026, 0.226, 1.067],
    [1.74, 1.067, 0.251, 1.032],
    [2.46, 1.021, 0.28, 0.951],
    [2.67, 0.923, 0.317, 0.876],
  ];
  const roof = [
    [-1.69, 0.949, 0.928, 1.093],
    [-1.394, 0.897, 0.94, 1.398],
    [-1.107, 0.855, 0.95, 1.619],
    [-0.797, 0.861, 0.95, 1.664],
    [0.456, 0.837, 0.951, 1.644],
    [0.637, 0.857, 0.958, 1.59],
    [1.215, 0.91, 0.924, 1.065],
  ];
  const cap = [
    [-1.26, 0.846, 1.49, 1.575],
    [-1.04, 0.862, 1.53, 1.66],
    [-0.67, 0.873, 1.549, 1.695],
    [0.4, 0.841, 1.532, 1.671],
    [0.653, 0.849, 1.49, 1.603],
  ];
  return { body, roof, cap };
})();
