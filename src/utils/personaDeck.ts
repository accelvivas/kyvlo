export function wrapPersona(index: number, count: number) {
  return ((index % count) + count) % count;
}

export function personaSwipeDirection(distance: number, velocity: number) {
  'worklet';
  if (Math.abs(distance) >= 46 || (Math.abs(distance) >= 18 && Math.abs(velocity) >= 575 && distance * velocity > 0)) {
    return distance < 0 ? 1 : -1;
  }
  return 0;
}
