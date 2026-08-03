import { clamp, type Vec2 } from "../core/math";

export interface ZguegIndicatorLayoutInput {
  position: Vec2;
  parachuteDeployed: boolean;
  cameraScroll: Vec2;
  cameraZoom: number;
  viewportWidth: number;
  viewportHeight: number;
  indicatorWidth: number;
  indicatorHeight: number;
  topSafeArea: number;
  bottomSafeArea: number;
}

export interface ZguegIndicatorLayout {
  visible: boolean;
  x: number;
  y: number;
  placement: "above" | "below";
}

export const resolveZguegIndicatorLayout = (
  input: ZguegIndicatorLayoutInput,
): ZguegIndicatorLayout => {
  const zoom = Math.max(0.01, input.cameraZoom);
  const screenX = (input.position.x - input.cameraScroll.x) * zoom;
  const screenY = (input.position.y - input.cameraScroll.y) * zoom;
  const visualHalfWidth = (input.parachuteDeployed ? 31 : 18) * zoom;
  const visualTop = screenY - (input.parachuteDeployed ? 64 : 35) * zoom;
  const visualBottom = screenY + 18 * zoom;
  const visible =
    screenX + visualHalfWidth >= 0 &&
    screenX - visualHalfWidth <= input.viewportWidth &&
    visualBottom >= 0 &&
    visualTop <= input.viewportHeight;

  const maximumX = Math.max(4, input.viewportWidth - input.indicatorWidth - 4);
  const x = clamp(screenX - input.indicatorWidth / 2, 4, maximumX);
  const aboveY = visualTop - input.indicatorHeight - 5;
  if (aboveY >= input.topSafeArea) {
    return { visible, x, y: aboveY, placement: "above" };
  }

  const maximumY = Math.max(
    input.topSafeArea,
    input.viewportHeight - input.bottomSafeArea - input.indicatorHeight,
  );
  return {
    visible,
    x,
    y: clamp(screenY + 22 * zoom, input.topSafeArea, maximumY),
    placement: "below",
  };
};
