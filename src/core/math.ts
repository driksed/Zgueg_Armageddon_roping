export interface Vec2 {
  x: number;
  y: number;
}

export const add = (a: Vec2, b: Vec2): Vec2 => ({
  x: a.x + b.x,
  y: a.y + b.y,
});

export const subtract = (a: Vec2, b: Vec2): Vec2 => ({
  x: a.x - b.x,
  y: a.y - b.y,
});

export const scale = (value: Vec2, amount: number): Vec2 => ({
  x: value.x * amount,
  y: value.y * amount,
});

export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;

export const length = (value: Vec2): number => Math.hypot(value.x, value.y);

export const normalize = (value: Vec2): Vec2 => {
  const magnitude = length(value);
  if (magnitude < 1e-8) {
    return { x: 0, y: 0 };
  }

  return scale(value, 1 / magnitude);
};

export const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export const moveToward = (
  current: number,
  target: number,
  maxDelta: number,
): number => {
  if (Math.abs(target - current) <= maxDelta) {
    return target;
  }

  return current + Math.sign(target - current) * maxDelta;
};

export const distanceSquared = (a: Vec2, b: Vec2): number => {
  const x = a.x - b.x;
  const y = a.y - b.y;
  return x * x + y * y;
};

export const directionFromElevation = (
  facing: -1 | 1,
  elevationDegrees: number,
): Vec2 => {
  const radians = (elevationDegrees * Math.PI) / 180;
  return {
    x: facing * Math.cos(radians),
    y: -Math.sin(radians),
  };
};
