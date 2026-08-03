import type { Vec2 } from "../core/math";
import { WA_REFERENCE } from "./WaReference";

export const WA_FIXED_SCALE = 65_536;

export const toWaFixed = (value: number): number =>
  Math.round(value * WA_FIXED_SCALE);

export const fromWaFixed = (value: number): number =>
  value / WA_FIXED_SCALE;

export const quantizeWaPosition = (value: number): number =>
  fromWaFixed(toWaFixed(value));

export const quantizeWaVelocity = (pixelsPerSecond: number): number =>
  fromWaFixed(
    toWaFixed(pixelsPerSecond / WA_REFERENCE.tickRate),
  ) * WA_REFERENCE.tickRate;

export const quantizeWaAcceleration = (pixelsPerSecondSquared: number): number =>
  fromWaFixed(
    toWaFixed(pixelsPerSecondSquared / WA_REFERENCE.tickRate ** 2),
  ) * WA_REFERENCE.tickRate ** 2;

export const quantizeWaPositionVector = (vector: Vec2): void => {
  vector.x = quantizeWaPosition(vector.x);
  vector.y = quantizeWaPosition(vector.y);
};

export const quantizeWaVelocityVector = (vector: Vec2): void => {
  vector.x = quantizeWaVelocity(vector.x);
  vector.y = quantizeWaVelocity(vector.y);
};
