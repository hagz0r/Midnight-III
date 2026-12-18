'use strict';

// Accumulate points for distance travelled sideways. A short straight between
// bends keeps the chain alive, so a clean change of direction can multiply it.
function createDriftScore() {
  const minimumAngle = (10 * Math.PI) / 180;
  const maximumAngle = (55 * Math.PI) / 180;
  const linkWindow = 0.95;
  let points = 0;
  let duration = 0;
  let gap = 0;
  let direction = 0;
  let multiplier = 1;

  function reset() {
    points = duration = gap = direction = 0;
    multiplier = 1;
  }

  function update(dt, car, clean) {
    const slip = car.yaw - car.heading;
    const angle = Math.abs(slip);
    if (!clean || car.speed < 4 || angle > maximumAngle) {
      reset();
      return 0;
    }

    // Countersteering can arrest yaw while the rear tyres are still sliding.
    const side = Math.sign(slip);
    const holding = direction === side && car.sliding > 0.15;
    if (car.speed >= 8 && angle >= minimumAngle && (car.yawRate * side > 0.13 || holding)) {
      if (direction && direction !== side && duration >= 0.25) {
        multiplier = Math.min(5, multiplier + 1);
      }
      direction = side;
      duration += dt;
      gap = 0;
      points += car.speed * Math.sin(angle) * dt * 24 * multiplier;
      return 0;
    }

    if (!points) return 0;
    gap += dt;
    if (gap < linkWindow) return 0;
    const award = duration >= 0.25 && angle < minimumAngle ? Math.round(points) : 0;
    reset();
    return award;
  }

  return {
    reset,
    update,
    get active() {
      return points > 0;
    },
    get label() {
      return duration >= 0.25 ? `${localize('ДРИФТ', 'DRIFT')} ${Math.round(points)} ×${multiplier}` : '';
    },
  };
}
